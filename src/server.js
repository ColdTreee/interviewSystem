import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import {
  CHARACTERS_AVATAR_DIR,
  DEFAULT_CRITERIA,
  MAX_REGRET_PILLS,
  MAX_TURN_AROUNDS,
  PUBLIC_DIR,
  SCORE_SCALES,
  SERVER_CONFIG,
  SIX_DIM_CRITERIA,
  getPaths
} from './config.js';
import { createAuthManager, extractBearerToken } from './auth.js';
import { createStore } from './store.js';
import { attachWebSocketServer } from './ws.js';
import { HttpError } from './utils.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = SERVER_CONFIG.MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new HttpError(413, '请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, '无效的 JSON 请求体'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const list of Object.values(interfaces)) {
    if (!Array.isArray(list)) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

export function createAppServer({ dataDir, host = SERVER_CONFIG.HOST, port = SERVER_CONFIG.PORT } = {}) {
  const paths = getPaths(dataDir);
  const auth = createAuthManager(paths);
  const store = createStore(paths);

  /** @type {Map<string, Set<object>>} */
  const roomSockets = new Map();

  function getRoomClientSet(roomCode) {
    let set = roomSockets.get(roomCode);
    if (!set) {
      set = new Set();
      roomSockets.set(roomCode, set);
    }
    return set;
  }

  function buildOnlineMap(roomCode) {
    const onlineMap = new Map();
    const set = roomSockets.get(roomCode);
    if (!set) return onlineMap;
    for (const client of set) {
      if (client.ws.isOpen && client.interviewerId) {
        onlineMap.set(client.interviewerId, {
          online: true,
          viewingCandidateId: client.viewingCandidateId || null,
          isScoring: Boolean(client.isScoring)
        });
      }
    }
    return onlineMap;
  }

  function broadcastRoomState(roomCode, extraEvent = null) {
    const set = roomSockets.get(roomCode);
    if (!set || set.size === 0) return;

    let room;
    try {
      room = store.getRoom(roomCode);
    } catch {
      return;
    }

    const onlineMap = buildOnlineMap(roomCode);

    for (const client of set) {
      if (!client.ws.isOpen) continue;
      const view = store.computeRoomView(room, {
        viewerRole: client.role,
        viewerInterviewerId: client.interviewerId,
        onlineMap
      });
      client.ws.sendJson({
        type: 'room_state',
        payload: view
      });

      if (extraEvent) {
        const isBlindTarget =
          (extraEvent.type === 'score_event' ||
            extraEvent.type === 'turn_around_event' ||
            extraEvent.type === 'regret_event') &&
          room.blindMode &&
          client.role !== 'admin';

        if (isBlindTarget) {
          const candId = extraEvent.payload.candidateId;
          const viewerScored = Boolean(view.myScores?.[candId]?.status === 'submitted');
          const isSelf = client.interviewerId && client.interviewerId === extraEvent.payload.interviewerId;
          if (!viewerScored && !isSelf) {
            const { turnedAt: _omitTurn, createdAt: _omitCreated, ...restPayload } = extraEvent.payload;
            client.ws.sendJson({
              type: extraEvent.type,
              payload: {
                ...restPayload,
                weightedTotal: null,
                masked: true
              }
            });
            continue;
          }
        }
        if (
          client.role !== 'admin' &&
          (extraEvent.type === 'turn_around_event' || extraEvent.type === 'regret_event')
        ) {
          const { turnedAt: _omitTurn, createdAt: _omitCreated, ...safePayload } = extraEvent.payload;
          client.ws.sendJson({
            type: extraEvent.type,
            payload: safePayload
          });
        } else {
          client.ws.sendJson(extraEvent);
        }
      }
    }
  }

  function broadcastPresence(roomCode) {
    const set = roomSockets.get(roomCode);
    if (!set || set.size === 0) return;

    let room;
    try {
      room = store.getRoom(roomCode);
    } catch {
      return;
    }

    const onlineMap = buildOnlineMap(roomCode);
    const view = store.computeRoomView(room, {
      viewerRole: 'interviewer',
      viewerInterviewerId: null,
      onlineMap
    });

    const msg = JSON.stringify({
      type: 'presence_update',
      payload: {
        interviewers: view.interviewers
      }
    });

    for (const client of set) {
      if (client.ws.isOpen) {
        client.ws.sendText(msg);
      }
    }
  }

  function closeRoomSockets(roomCode, reason = '房间已被管理员删除') {
    const set = roomSockets.get(roomCode);
    if (!set) return;
    for (const client of set) {
      if (client.ws.isOpen) {
        client.ws.sendJson({ type: 'room_deleted', message: reason });
        client.ws.close(1000, reason);
      }
    }
    roomSockets.delete(roomCode);
  }

  function requireAdmin(req) {
    const token = extractBearerToken(req);
    const user = auth.verifyToken(token);
    if (!user) {
      throw new HttpError(401, '管理员未登录或登录已过期');
    }
    return user;
  }

  function serveCharacterAvatar(reqPath, res) {
    const rawRel = reqPath.slice('/headpic/characters/'.length);
    if (!rawRel || rawRel.includes('/') || rawRel.includes('\\') || rawRel.includes('..')) {
      sendJson(res, 403, { error: '非法头像路径' });
      return true;
    }
    const filename = path.basename(rawRel);
    const fullPath = path.resolve(CHARACTERS_AVATAR_DIR, filename);
    const dirPrefix = CHARACTERS_AVATAR_DIR.endsWith(path.sep)
      ? CHARACTERS_AVATAR_DIR
      : CHARACTERS_AVATAR_DIR + path.sep;

    if (!fullPath.startsWith(dirPrefix)) {
      sendJson(res, 403, { error: '禁止访问该路径' });
      return true;
    }
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      sendJson(res, 404, { error: '角色头像不存在' });
      return true;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext];
    if (!contentType || !contentType.startsWith('image/')) {
      sendJson(res, 403, { error: '不支持的头像文件格式' });
      return true;
    }
    const content = fs.readFileSync(fullPath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': 'public, max-age=3600'
    });
    res.end(content);
    return true;
  }

  function serveStatic(reqPath, res) {
    const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
    const relativePath = cleanPath.replace(/^\/+/, '');
    const fullPath = path.resolve(PUBLIC_DIR, relativePath);
    const publicPrefix = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : PUBLIC_DIR + path.sep;

    if (fullPath !== PUBLIC_DIR && !fullPath.startsWith(publicPrefix)) {
      sendJson(res, 403, { error: '禁止访问该路径' });
      return true;
    }

    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      return false;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(fullPath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': 'no-cache'
    });
    res.end(content);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      const method = (req.method || 'GET').toUpperCase();

      if (pathname.startsWith('/headpic/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { error: '不支持的请求方法' });
          return;
        }
        if (pathname.startsWith('/headpic/characters/')) {
          serveCharacterAvatar(pathname, res);
          return;
        }
        sendJson(res, 403, { error: '仅允许访问角色头像目录' });
        return;
      }

      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { error: '不支持的请求方法' });
          return;
        }
        const served = serveStatic(pathname, res);
        if (!served) {
          if (!path.extname(pathname)) {
            serveStatic('/index.html', res);
          } else {
            sendJson(res, 404, { error: '资源不存在' });
          }
        }
        return;
      }

      // API Routes
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          time: new Date().toISOString(),
          defaultCriteria: DEFAULT_CRITERIA,
          sixDimCriteria: SIX_DIM_CRITERIA,
          maxTurnArounds: MAX_TURN_AROUNDS,
          maxRegretPills: MAX_REGRET_PILLS,
          scoreScales: SCORE_SCALES
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/login') {
        const body = await readJsonBody(req);
        const result = auth.login(body.username, body.password);
        if (!result) {
          throw new HttpError(401, '账号或密码错误');
        }
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/me') {
        const user = requireAdmin(req);
        sendJson(res, 200, user);
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/password') {
        const user = requireAdmin(req);
        const body = await readJsonBody(req);
        const updated = auth.changePassword(user.username, body.oldPassword, body.newPassword);
        sendJson(res, 200, updated);
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/rooms') {
        requireAdmin(req);
        sendJson(res, 200, { rooms: store.listRooms() });
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/rooms') {
        const user = requireAdmin(req);
        const body = await readJsonBody(req);
        const room = store.createRoom({
          title: body.title,
          position: body.position,
          criteria: body.criteria,
          candidates: body.candidates,
          csvText: body.csvText,
          dedupeByName: body.dedupeByName,
          blindMode: body.blindMode,
          createdBy: user.username
        });
        const view = store.computeRoomView(room, {
          viewerRole: 'admin',
          onlineMap: buildOnlineMap(room.code)
        });
        sendJson(res, 201, { room, view });
        return;
      }

      // /api/admin/rooms/:code
      let match = pathname.match(/^\/api\/admin\/rooms\/([A-Za-z0-9]+)$/);
      if (match) {
        requireAdmin(req);
        const code = match[1].toUpperCase();
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const room = store.updateRoom(code, body);
          broadcastRoomState(
            room.code,
            body.activeCandidateId !== undefined
              ? { type: 'active_candidate_changed', payload: { candidateId: room.activeCandidateId } }
              : null
          );
          const view = store.computeRoomView(room, {
            viewerRole: 'admin',
            onlineMap: buildOnlineMap(room.code)
          });
          sendJson(res, 200, { room, view });
          return;
        }
        if (method === 'DELETE') {
          const result = store.deleteRoom(code);
          closeRoomSockets(code);
          sendJson(res, 200, result);
          return;
        }
      }

      // /api/admin/rooms/:code/candidates
      match = pathname.match(/^\/api\/admin\/rooms\/([A-Za-z0-9]+)\/candidates$/);
      if (match && method === 'POST') {
        requireAdmin(req);
        const code = match[1].toUpperCase();
        const body = await readJsonBody(req);
        const payload =
          body &&
          typeof body === 'object' &&
          !Array.isArray(body) &&
          (body.csvText !== undefined || body.mergeExisting !== undefined || body.dedupeByName !== undefined)
            ? body
            : (body.candidates ?? body);
        const added = store.addCandidates(code, payload);
        broadcastRoomState(code);
        const view = store.computeRoomView(code, {
          viewerRole: 'admin',
          onlineMap: buildOnlineMap(code)
        });
        sendJson(res, 201, { added, view });
        return;
      }

      // /api/admin/rooms/:code/candidates/:candId
      match = pathname.match(/^\/api\/admin\/rooms\/([A-Za-z0-9]+)\/candidates\/([A-Za-z0-9_-]+)$/);
      if (match) {
        requireAdmin(req);
        const code = match[1].toUpperCase();
        const candId = match[2];
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const candidate = store.updateCandidate(code, candId, body);
          broadcastRoomState(code);
          const view = store.computeRoomView(code, {
            viewerRole: 'admin',
            onlineMap: buildOnlineMap(code)
          });
          sendJson(res, 200, { candidate, view });
          return;
        }
        if (method === 'DELETE') {
          const result = store.deleteCandidate(code, candId);
          broadcastRoomState(code);
          const view = store.computeRoomView(code, {
            viewerRole: 'admin',
            onlineMap: buildOnlineMap(code)
          });
          sendJson(res, 200, { ...result, view });
          return;
        }
      }

      // /api/rooms/:code/avatars
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/avatars$/);
      if (match && method === 'GET') {
        const code = match[1].toUpperCase();
        const name = url.searchParams.get('name') || '';
        const info = store.getRoomAvatars(code, { name });
        sendJson(res, 200, info);
        return;
      }

      // /api/rooms/:code/join
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/join$/);
      if (match && method === 'POST') {
        const code = match[1].toUpperCase();
        const body = await readJsonBody(req);
        const { interviewer, isReturning } = store.joinInterviewer(code, {
          name: body.name,
          title: body.title,
          avatar: body.avatar,
          scoreScale: body.scoreScale
        });
        const view = store.computeRoomView(code, {
          viewerRole: 'interviewer',
          viewerInterviewerId: interviewer.id,
          onlineMap: buildOnlineMap(code)
        });
        broadcastRoomState(code);
        sendJson(res, 200, { interviewer, isReturning, view });
        return;
      }

      // /api/rooms/:code
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)$/);
      if (match && method === 'GET') {
        const code = match[1].toUpperCase();
        const roleParam = url.searchParams.get('role');
        const interviewerId = url.searchParams.get('interviewerId') || null;
        let viewerRole = 'interviewer';

        if (roleParam === 'admin') {
          requireAdmin(req);
          viewerRole = 'admin';
        } else {
          const token = extractBearerToken(req);
          if (token && auth.verifyToken(token)) {
            viewerRole = 'admin';
          }
        }

        const room = store.getRoom(code);
        if (viewerRole !== 'admin' && interviewerId && !room.interviewers[interviewerId]) {
          throw new HttpError(403, '未加入该面试房间，请先通过房间码加入');
        }
        if (viewerRole !== 'admin' && !interviewerId) {
          throw new HttpError(403, '请提供面试官 ID 或管理员令牌');
        }

        const view = store.computeRoomView(room, {
          viewerRole,
          viewerInterviewerId: interviewerId,
          onlineMap: buildOnlineMap(code)
        });
        sendJson(res, 200, { view });
        return;
      }

      // /api/rooms/:code/scores
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/scores$/);
      if (match && method === 'POST') {
        const code = match[1].toUpperCase();
        const body = await readJsonBody(req);
        const result = store.upsertScore(code, {
          candidateId: body.candidateId,
          interviewerId: body.interviewerId,
          dimensions: body.dimensions,
          scoreScale: body.scoreScale,
          comment: body.comment,
          status: body.status
        });

        broadcastRoomState(code, {
          type: 'score_event',
          payload: {
            candidateId: result.candidate.id,
            candidateName: result.candidate.name,
            interviewerId: result.interviewer.id,
            interviewerName: result.interviewer.name,
            weightedTotal: result.record.weightedTotal,
            status: result.record.status,
            updatedAt: result.record.updatedAt
          }
        });

        const view = store.computeRoomView(code, {
          viewerRole: 'interviewer',
          viewerInterviewerId: body.interviewerId,
          onlineMap: buildOnlineMap(code)
        });

        sendJson(res, 200, {
          record: result.record,
          localSaveInfo: result.localSaveInfo,
          view
        });
        return;
      }

      // /api/rooms/:code/turn-around
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/turn-around$/);
      if (match && method === 'POST') {
        const code = match[1].toUpperCase();
        const body = await readJsonBody(req);
        const result = store.turnAround(code, {
          candidateId: body.candidateId,
          interviewerId: body.interviewerId
        });

        if (!result.alreadyTurned) {
          broadcastRoomState(code, {
            type: 'turn_around_event',
            payload: {
              candidateId: result.candidate.id,
              candidateName: result.candidate.name,
              interviewerId: result.interviewer.id,
              interviewerName: result.interviewer.name,
              interviewerAvatarUrl: result.interviewer.avatarUrl || null,
              turnedAt: result.turnedAt
            }
          });
        }

        const view = store.computeRoomView(code, {
          viewerRole: 'interviewer',
          viewerInterviewerId: body.interviewerId,
          onlineMap: buildOnlineMap(code)
        });

        sendJson(res, 200, {
          alreadyTurned: result.alreadyTurned,
          usedTurns: result.usedTurns,
          remainingTurns: result.remainingTurns,
          localSaveInfo: result.localSaveInfo,
          view
        });
        return;
      }

      // /api/rooms/:code/regret
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/regret$/);
      if (match && method === 'POST') {
        const code = match[1].toUpperCase();
        const body = await readJsonBody(req);
        const result = store.useRegretPill(code, {
          candidateId: body.candidateId,
          interviewerId: body.interviewerId,
          action: body.action
        });

        broadcastRoomState(code, {
          type: 'regret_event',
          payload: {
            action: result.action,
            candidateId: result.candidate.id,
            candidateName: result.candidate.name,
            interviewerId: result.interviewer.id,
            interviewerName: result.interviewer.name,
            createdAt: result.regretRecord.createdAt
          }
        });

        const view = store.computeRoomView(code, {
          viewerRole: 'interviewer',
          viewerInterviewerId: body.interviewerId,
          onlineMap: buildOnlineMap(code)
        });

        sendJson(res, 200, {
          action: result.action,
          usedTurns: result.usedTurns,
          remainingTurns: result.remainingTurns,
          usedRegrets: result.usedRegrets,
          remainingRegrets: result.remainingRegrets,
          regretRecord: result.regretRecord,
          localSaveInfo: result.localSaveInfo,
          view
        });
        return;
      }

      // /api/rooms/:code/save-local
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/save-local$/);
      if (match && method === 'POST') {
        const code = match[1].toUpperCase();
        const body = await readJsonBody(req);
        const token = extractBearerToken(req);
        const isAdmin = Boolean(token && auth.verifyToken(token));
        const room = store.getRoom(code);
        const interviewerId = body.interviewerId || url.searchParams.get('interviewerId');
        const isMember = Boolean(interviewerId && room.interviewers[interviewerId]);
        if (!isAdmin && !isMember) {
          throw new HttpError(401, '仅房间管理员或已加入的面试官可执行本地归档');
        }
        const saved = store.saveRoomRecordToDisk(code, { archiveTimestamped: true });
        broadcastRoomState(code, {
          type: 'local_saved',
          payload: saved
        });
        sendJson(res, 200, saved);
        return;
      }

      // /api/rooms/:code/export
      match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/export$/);
      if (match && method === 'GET') {
        const code = match[1].toUpperCase();
        const format = (url.searchParams.get('format') || 'csv').toLowerCase();
        const token = extractBearerToken(req);
        const isAdmin = Boolean(token && auth.verifyToken(token));
        const room = store.getRoom(code);
        const interviewerId = url.searchParams.get('interviewerId');
        const isMember = Boolean(interviewerId && room.interviewers[interviewerId]);

        if (!isAdmin && !isMember) {
          throw new HttpError(401, '无权限导出该面试房间数据');
        }
        if (room.blindMode && !isAdmin) {
          throw new HttpError(403, '盲评模式下仅管理员可导出完整汇总文件');
        }

        if (format === 'json') {
          const payload = JSON.stringify(store.buildExportJson(code, { includeTurnedAt: isAdmin }), null, 2);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="interview_${code}.json"`,
            'Content-Length': Buffer.byteLength(payload)
          });
          res.end(payload);
          return;
        }

        const csv = store.generateRoomCsv(code, { includeTurnedAt: isAdmin });
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="interview_${code}.csv"`,
          'Content-Length': Buffer.byteLength(csv)
        });
        res.end(csv);
        return;
      }

      sendJson(res, 404, { error: 'API 接口不存在' });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      sendJson(res, 500, { error: err?.message || '服务器内部错误' });
    }
  });

  attachWebSocketServer(server, {
    path: '/ws',
    onConnection(ws, _req, url) {
      const roomCode = (url.searchParams.get('room') || '').trim().toUpperCase();
      const requestedRole = url.searchParams.get('role') || 'interviewer';
      const token = url.searchParams.get('token') || '';
      const interviewerId = url.searchParams.get('interviewerId') || null;

      let room;
      try {
        room = store.getRoom(roomCode);
      } catch (err) {
        ws.sendJson({ type: 'error', message: err.message });
        ws.close(1008, 'Room not found');
        return;
      }

      let role = 'interviewer';
      let adminUsername = null;

      if (requestedRole === 'admin') {
        const user = auth.verifyToken(token);
        if (!user) {
          ws.sendJson({ type: 'error', message: '管理员认证已失效，请重新登录' });
          ws.close(1008, 'Unauthorized');
          return;
        }
        role = 'admin';
        adminUsername = user.username;
      } else {
        if (!interviewerId || !room.interviewers[interviewerId]) {
          ws.sendJson({ type: 'error', message: '面试官身份无效，请通过房间码重新加入' });
          ws.close(1008, 'Interviewer not found');
          return;
        }
      }

      const client = {
        ws,
        roomCode: room.code,
        role,
        adminUsername,
        interviewerId: interviewerId && room.interviewers[interviewerId] ? interviewerId : null,
        viewingCandidateId: room.activeCandidateId || null,
        isScoring: false
      };

      const set = getRoomClientSet(room.code);
      set.add(client);

      const initialView = store.computeRoomView(room, {
        viewerRole: client.role,
        viewerInterviewerId: client.interviewerId,
        onlineMap: buildOnlineMap(room.code)
      });
      ws.sendJson({
        type: 'room_state',
        payload: initialView
      });

      broadcastPresence(room.code);

      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw);
        } catch {
          ws.sendJson({ type: 'error', message: '消息格式必须为 JSON' });
          return;
        }
        if (!msg || typeof msg.type !== 'string') return;

        try {
          if (msg.type === 'ping_rtt') {
            ws.sendJson({
              type: 'pong_rtt',
              ts: msg.ts,
              serverTs: Date.now()
            });
            return;
          }

          if (msg.type === 'presence') {
            client.viewingCandidateId = msg.viewingCandidateId || null;
            client.isScoring = Boolean(msg.isScoring);
            broadcastPresence(client.roomCode);
            return;
          }

          if (msg.type === 'submit_score' || msg.type === 'save_draft') {
            if (!client.interviewerId) {
              throw new HttpError(403, '仅已加入房间的面试官可提交评分');
            }
            const result = store.upsertScore(client.roomCode, {
              candidateId: msg.candidateId,
              interviewerId: client.interviewerId,
              dimensions: msg.dimensions,
              scoreScale: msg.scoreScale,
              comment: msg.comment,
              status: msg.type === 'save_draft' ? 'draft' : 'submitted'
            });

            ws.sendJson({
              type: 'score_ack',
              requestId: msg.requestId || null,
              record: result.record,
              localSaveInfo: result.localSaveInfo
            });

            broadcastRoomState(client.roomCode, {
              type: 'score_event',
              payload: {
                candidateId: result.candidate.id,
                candidateName: result.candidate.name,
                interviewerId: result.interviewer.id,
                interviewerName: result.interviewer.name,
                weightedTotal: result.record.weightedTotal,
                status: result.record.status,
                updatedAt: result.record.updatedAt
              }
            });
            return;
          }

          if (msg.type === 'turn_around') {
            if (!client.interviewerId) {
              throw new HttpError(403, '仅已加入房间的面试官可执行转身');
            }
            const result = store.turnAround(client.roomCode, {
              candidateId: msg.candidateId,
              interviewerId: client.interviewerId
            });

            ws.sendJson({
              type: 'turn_around_ack',
              requestId: msg.requestId || null,
              alreadyTurned: result.alreadyTurned,
              usedTurns: result.usedTurns,
              remainingTurns: result.remainingTurns,
              localSaveInfo: result.localSaveInfo
            });

            if (!result.alreadyTurned) {
              broadcastRoomState(client.roomCode, {
                type: 'turn_around_event',
                payload: {
                  candidateId: result.candidate.id,
                  candidateName: result.candidate.name,
                  interviewerId: result.interviewer.id,
                  interviewerName: result.interviewer.name,
                  interviewerAvatarUrl: result.interviewer.avatarUrl || null,
                  turnedAt: result.turnedAt
                }
              });
            }
            return;
          }

          if (msg.type === 'use_regret') {
            if (!client.interviewerId) {
              throw new HttpError(403, '仅已加入房间的面试官可使用后悔药');
            }
            const result = store.useRegretPill(client.roomCode, {
              candidateId: msg.candidateId,
              interviewerId: client.interviewerId,
              action: msg.action
            });

            ws.sendJson({
              type: 'regret_ack',
              requestId: msg.requestId || null,
              action: result.action,
              usedTurns: result.usedTurns,
              remainingTurns: result.remainingTurns,
              usedRegrets: result.usedRegrets,
              remainingRegrets: result.remainingRegrets,
              regretRecord: result.regretRecord,
              localSaveInfo: result.localSaveInfo
            });

            broadcastRoomState(client.roomCode, {
              type: 'regret_event',
              payload: {
                action: result.action,
                candidateId: result.candidate.id,
                candidateName: result.candidate.name,
                interviewerId: result.interviewer.id,
                interviewerName: result.interviewer.name,
                createdAt: result.regretRecord.createdAt
              }
            });
            return;
          }

          if (msg.type === 'set_active_candidate') {
            if (client.role !== 'admin') {
              throw new HttpError(403, '仅管理员可切换当前面试候选人');
            }
            const updatedRoom = store.updateRoom(client.roomCode, {
              activeCandidateId: msg.candidateId || null
            });
            broadcastRoomState(client.roomCode, {
              type: 'active_candidate_changed',
              payload: { candidateId: updatedRoom.activeCandidateId }
            });
            return;
          }
        } catch (err) {
          ws.sendJson({
            type: 'error',
            requestId: msg.requestId || null,
            message: err?.message || '操作失败'
          });
        }
      });

      ws.on('close', () => {
        set.delete(client);
        if (set.size === 0) {
          roomSockets.delete(room.code);
        } else {
          broadcastPresence(room.code);
        }
      });
    }
  });

  function close() {
    return new Promise((resolve) => {
      for (const set of roomSockets.values()) {
        for (const client of set) {
          client.ws.close(1001, 'Server closing');
        }
      }
      roomSockets.clear();
      server.close(() => resolve());
    });
  }

  return {
    server,
    store,
    auth,
    paths,
    host,
    port,
    close
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const app = createAppServer();
  app.server.listen(app.port, app.host, () => {
    const addr = app.server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : app.port;
    console.log('');
    console.log('======================================================');
    console.log('  实时多面试官协同评分系统 已启动');
    console.log('======================================================');
    console.log(`  本机访问:   http://localhost:${actualPort}`);
    for (const ip of getLanAddresses()) {
      console.log(`  手机局域网: http://${ip}:${actualPort}`);
    }
    console.log(`  默认管理员: ${SERVER_CONFIG.DEFAULT_ADMIN_USERNAME} / ${SERVER_CONFIG.DEFAULT_ADMIN_PASSWORD}`);
    console.log(`  本地数据目录: ${app.paths.dataDir}`);
    console.log('======================================================');
    console.log('');
  });
}
