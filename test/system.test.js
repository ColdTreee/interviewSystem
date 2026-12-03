import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../src/server.js';
import { computeManyFacetRasch } from '../src/rasch.js';

function createTempDataDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'syncscore-test-'));
}

async function startTestServer(dataDir) {
  const app = createAppServer({ dataDir, host: '127.0.0.1', port: 0 });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  return { app, baseUrl, wsBaseUrl };
}

async function jsonFetch(url, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      const idx = waiters.findIndex((w) => w.predicate(msg));
      if (idx !== -1) {
        const waiter = waiters.splice(idx, 1)[0];
        clearTimeout(waiter.timer);
        waiter.resolve(msg);
      } else {
        messages.push(msg);
      }
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        nextMessage(predicate = () => true, timeoutMs = 3000) {
          const existingIdx = messages.findIndex(predicate);
          if (existingIdx !== -1) {
            return Promise.resolve(messages.splice(existingIdx, 1)[0]);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const i = waiters.findIndex((w) => w.resolve === res);
              if (i !== -1) waiters.splice(i, 1);
              rej(new Error('Timed out waiting for WebSocket message'));
            }, timeoutMs);
            waiters.push({ predicate, resolve: res, timer });
          });
        },
        sendJson(obj) {
          ws.send(JSON.stringify(obj));
        },
        close() {
          return new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) return res();
            ws.addEventListener('close', () => res(), { once: true });
            ws.close();
          });
        }
      });
    });

    ws.addEventListener('error', (err) => {
      reject(err);
    });
  });
}

test('1. Admin auth: login, token verification, invalid password, password change', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl } = await startTestServer(dataDir);
  try {
    const bad = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'wrong' }
    });
    assert.equal(bad.status, 401);

    const ok = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.data.token);

    const me = await jsonFetch(`${baseUrl}/api/admin/me`, { token: ok.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.username, 'admin');

    const chg = await jsonFetch(`${baseUrl}/api/admin/password`, {
      method: 'POST',
      token: ok.data.token,
      body: { oldPassword: 'admin123', newPassword: 'newpass99' }
    });
    assert.equal(chg.status, 200);

    const relogin = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'newpass99' }
    });
    assert.equal(relogin.status, 200);
    assert.ok(relogin.data.token);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('2. Character avatar isolation, per-room uniqueness, and unique-name re-login', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl } = await startTestServer(dataDir);

  try {
    const login = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    const token = login.data.token;

    const r1 = await jsonFetch(`${baseUrl}/api/admin/rooms`, {
      method: 'POST',
      token,
      body: { title: '房间一', candidates: ['候选人1'] }
    });
    const r2 = await jsonFetch(`${baseUrl}/api/admin/rooms`, {
      method: 'POST',
      token,
      body: { title: '房间二', candidates: ['候选人2'] }
    });
    const code1 = r1.data.room.code;
    const code2 = r2.data.room.code;

    // Only character icons are listed and served
    const avRes = await jsonFetch(`${baseUrl}/api/rooms/${code1}/avatars`);
    assert.equal(avRes.status, 200);
    assert.equal(avRes.data.avatars.length, 30);
    assert.ok(avRes.data.avatars.every((a) => a.url.startsWith('/headpic/characters/')));

    const imgRes = await fetch(`${baseUrl}${avRes.data.avatars[0].url}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');

    const forbiddenBg = await fetch(`${baseUrl}/headpic/backgrounds/NSd001.png`);
    assert.equal(forbiddenBg.status, 403);
    const forbiddenTraversal = await fetch(`${baseUrl}/headpic/characters/..%2Fbackgrounds%2FNSd001.png`);
    assert.equal(forbiddenTraversal.status, 403);

    // Joining without avatar fails
    const noAvatar = await jsonFetch(`${baseUrl}/api/rooms/${code1}/join`, {
      method: 'POST',
      body: { name: '张工', title: '架构师' }
    });
    assert.equal(noAvatar.status, 400);

    // First interviewer chooses avatar 0
    const chosenAvatar = avRes.data.avatars[0].id;
    const secondAvatar = avRes.data.avatars[1].id;
    const joinA = await jsonFetch(`${baseUrl}/api/rooms/${code1}/join`, {
      method: 'POST',
      body: { name: '张工', title: '架构师', avatar: chosenAvatar }
    });
    assert.equal(joinA.status, 200);
    assert.equal(joinA.data.isReturning, false);
    assert.equal(joinA.data.interviewer.avatar, chosenAvatar);

    // Second interviewer cannot choose the same avatar in room 1
    const dupAvatar = await jsonFetch(`${baseUrl}/api/rooms/${code1}/join`, {
      method: 'POST',
      body: { name: '李工', title: '前端专家', avatar: chosenAvatar }
    });
    assert.equal(dupAvatar.status, 409);

    // Second interviewer chooses another avatar in room 1
    const joinB = await jsonFetch(`${baseUrl}/api/rooms/${code1}/join`, {
      method: 'POST',
      body: { name: '李工', title: '前端专家', avatar: secondAvatar }
    });
    assert.equal(joinB.status, 200);

    // Same avatar CAN be chosen in room 2
    const joinRoom2 = await jsonFetch(`${baseUrl}/api/rooms/${code2}/join`, {
      method: 'POST',
      body: { name: '王工', title: '后端专家', avatar: chosenAvatar }
    });
    assert.equal(joinRoom2.status, 200);

    // Duplicate name in room 1 logs directly into existing account (ignoring any different avatar)
    const reloginA = await jsonFetch(`${baseUrl}/api/rooms/${code1}/join`, {
      method: 'POST',
      body: { name: ' 张工 ', title: '新头衔', avatar: secondAvatar }
    });
    assert.equal(reloginA.status, 200);
    assert.equal(reloginA.data.isReturning, true);
    assert.equal(reloginA.data.interviewer.id, joinA.data.interviewer.id);
    assert.equal(reloginA.data.interviewer.avatar, chosenAvatar);
    assert.equal(reloginA.data.view.interviewers.length, 2);

    // Avatars lookup with name returns existingInterviewer
    const lookupA = await jsonFetch(`${baseUrl}/api/rooms/${code1}/avatars?name=${encodeURIComponent('张工')}`);
    assert.equal(lookupA.status, 200);
    assert.equal(lookupA.data.existingInterviewer?.id, joinA.data.interviewer.id);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('3. Multi-interviewer WS sync, 6-dim scoring without intention, 3-chance turn-around, and local persistence', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl, wsBaseUrl } = await startTestServer(dataDir);
  let ws1;
  let ws2;
  let wsAdmin;

  try {
    const login = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    const token = login.data.token;

    // Create room with 6 dimensions and 4 candidates (to test 3-turn limit)
    const created = await jsonFetch(`${baseUrl}/api/admin/rooms`, {
      method: 'POST',
      token,
      body: {
        title: '2026前端架构师终面',
        position: '前端架构师',
        blindMode: false,
        criteria: [
          { id: 'd1', name: '架构能力', weight: 25 },
          { id: 'd2', name: '编码深度', weight: 20 },
          { id: 'd3', name: '系统思维', weight: 15 },
          { id: 'd4', name: '逻辑表达', weight: 15 },
          { id: 'd5', name: '团队协作', weight: 15 },
          { id: 'd6', name: '成长潜力', weight: 10 }
        ],
        candidates: [
          '张三 | 前端专家',
          '李四 | 高级前端',
          '王五 | 资深前端',
          '赵六 | 前端架构'
        ]
      }
    });
    assert.equal(created.status, 201);
    const roomCode = created.data.room.code;
    const [candA, candB, candC, candD] = created.data.room.candidates;

    const avRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/avatars`);
    const join1 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '面试官王工', title: '技术VP', avatar: avRes.data.avatars[0].id }
    });
    const join2 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '面试官陈姐', title: 'HRD', avatar: avRes.data.avatars[1].id }
    });
    const int1Id = join1.data.interviewer.id;
    const int2Id = join2.data.interviewer.id;

    ws1 = await connectWs(`${wsBaseUrl}/ws?room=${roomCode}&role=interviewer&interviewerId=${int1Id}`);
    ws2 = await connectWs(`${wsBaseUrl}/ws?room=${roomCode}&role=interviewer&interviewerId=${int2Id}`);
    wsAdmin = await connectWs(`${wsBaseUrl}/ws?room=${roomCode}&role=admin&token=${token}`);

    await ws1.nextMessage((m) => m.type === 'room_state');
    await ws2.nextMessage((m) => m.type === 'room_state');
    await wsAdmin.nextMessage((m) => m.type === 'room_state');

    // RTT latency check
    ws1.sendJson({ type: 'ping_rtt', ts: performance.now() });
    const pong = await ws1.nextMessage((m) => m.type === 'pong_rtt');
    assert.ok(performance.now() - pong.ts < 200);

    // Submit 6-dim score WITHOUT intention
    const syncScore2 = ws2.nextMessage((m) => m.type === 'score_event' && m.payload.candidateId === candA.id);
    ws1.sendJson({
      type: 'submit_score',
      requestId: 'req-1',
      candidateId: candA.id,
      dimensions: { d1: 90, d2: 80, d3: 85, d4: 80, d5: 90, d6: 85 },
      comment: '六维能力均衡'
    });
    const ack1 = await ws1.nextMessage((m) => m.type === 'score_ack');
    assert.equal(ack1.record.weightedTotal, 85.3);
    await syncScore2;

    // Interviewer 2 scores candB higher
    ws2.sendJson({
      type: 'submit_score',
      candidateId: candB.id,
      dimensions: { d1: 95, d2: 92, d3: 90, d4: 90, d5: 90, d6: 90 },
      comment: '工程落地强'
    });
    await ws2.nextMessage((m) => m.type === 'score_ack');

    // Turn-around is restricted to currently active candidate (candA is active initially)
    const nonActiveTurn = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/turn-around`, {
      method: 'POST',
      body: { candidateId: candB.id, interviewerId: int1Id }
    });
    assert.equal(nonActiveTurn.status, 403);

    // Interviewer 1 turns for active candidate candA over WS
    const turnSync2 = ws2.nextMessage((m) => m.type === 'turn_around_event' && m.payload.candidateId === candA.id);
    ws1.sendJson({ type: 'turn_around', candidateId: candA.id });
    const turnAck1 = await ws1.nextMessage((m) => m.type === 'turn_around_ack');
    assert.equal(turnAck1.remainingTurns, 2);
    await turnSync2;

    // Repeating turn-around for active candA is idempotent
    ws1.sendJson({ type: 'turn_around', candidateId: candA.id });
    const turnDupAck = await ws1.nextMessage((m) => m.type === 'turn_around_ack');
    assert.equal(turnDupAck.alreadyTurned, true);
    assert.equal(turnDupAck.remainingTurns, 2);

    // Admin advances active candidate to candB, then candC, then candD
    await jsonFetch(`${baseUrl}/api/admin/rooms/${roomCode}`, {
      method: 'PATCH',
      token,
      body: { activeCandidateId: candB.id }
    });
    const turnB = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/turn-around`, {
      method: 'POST',
      body: { candidateId: candB.id, interviewerId: int1Id }
    });
    assert.equal(turnB.status, 200);
    assert.equal(turnB.data.remainingTurns, 1);

    await jsonFetch(`${baseUrl}/api/admin/rooms/${roomCode}`, {
      method: 'PATCH',
      token,
      body: { activeCandidateId: candC.id }
    });
    const turnC = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/turn-around`, {
      method: 'POST',
      body: { candidateId: candC.id, interviewerId: int1Id }
    });
    assert.equal(turnC.status, 200);
    assert.equal(turnC.data.remainingTurns, 0);

    // 4th turn-around for candD must fail (max 3 per interviewer)
    await jsonFetch(`${baseUrl}/api/admin/rooms/${roomCode}`, {
      method: 'PATCH',
      token,
      body: { activeCandidateId: candD.id }
    });
    const turnD = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/turn-around`, {
      method: 'POST',
      body: { candidateId: candD.id, interviewerId: int1Id }
    });
    assert.equal(turnD.status, 400);

    // Regret Pill: Unscored candidate (candD) cannot use regret pill (400)
    const regretUnscoredAdd = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/regret`, {
      method: 'POST',
      body: { candidateId: candD.id, interviewerId: int1Id, action: 'add' }
    });
    assert.equal(regretUnscoredAdd.status, 400);

    // Regret Pill: Unscored turned candidate (candC) cannot be canceled via regret pill until scored (400)
    const regretUnscoredCancel = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/regret`, {
      method: 'POST',
      body: { candidateId: candC.id, interviewerId: int1Id, action: 'cancel' }
    });
    assert.equal(regretUnscoredCancel.status, 400);

    // Interviewer 1 submits scores for candC and candD so regret pills are allowed on them
    await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: candC.id,
        interviewerId: int1Id,
        dimensions: { d1: 78, d2: 80, d3: 80, d4: 80, d5: 80, d6: 80 },
        comment: ''
      }
    });
    await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: candD.id,
        interviewerId: int1Id,
        dimensions: { d1: 88, d2: 85, d3: 85, d4: 85, d5: 85, d6: 85 },
        comment: '系统设计扎实'
      }
    });

    // Regret Pill: Adding candD when all 3 turn slots are full must fail (400) without consuming a regret pill
    const regretFullAdd = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/regret`, {
      method: 'POST',
      body: { candidateId: candD.id, interviewerId: int1Id, action: 'add' }
    });
    assert.equal(regretFullAdd.status, 400);

    // Regret Pill 1: Cancel candA over WS -> consumes 1 regret pill & frees 1 turn slot!
    const regretSync2 = ws2.nextMessage((m) => m.type === 'regret_event' && m.payload.candidateId === candA.id);
    ws1.sendJson({ type: 'use_regret', candidateId: candA.id, action: 'cancel' });
    const regretAck1 = await ws1.nextMessage((m) => m.type === 'regret_ack');
    assert.equal(regretAck1.action, 'cancel');
    assert.equal(regretAck1.remainingTurns, 1);
    assert.equal(regretAck1.remainingRegrets, 2);
    await regretSync2;

    // Regret Pill 2: Retroactively add candD (even if admin switched active back to candA!)
    await jsonFetch(`${baseUrl}/api/admin/rooms/${roomCode}`, {
      method: 'PATCH',
      token,
      body: { activeCandidateId: candA.id }
    });
    const regretAddD = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/regret`, {
      method: 'POST',
      body: { candidateId: candD.id, interviewerId: int1Id, action: 'add' }
    });
    assert.equal(regretAddD.status, 200);
    assert.equal(regretAddD.data.remainingTurns, 0);
    assert.equal(regretAddD.data.remainingRegrets, 1);

    // Regret Pill 3: Cancel candC
    const regretCancelC = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/regret`, {
      method: 'POST',
      body: { candidateId: candC.id, interviewerId: int1Id, action: 'cancel' }
    });
    assert.equal(regretCancelC.status, 200);
    assert.equal(regretCancelC.data.remainingTurns, 1);
    assert.equal(regretCancelC.data.remainingRegrets, 0);

    // 4th Regret Pill must fail (max 3 regret pills per interviewer)
    const regret4th = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/regret`, {
      method: 'POST',
      body: { candidateId: candA.id, interviewerId: int1Id, action: 'add' }
    });
    assert.equal(regret4th.status, 400);

    // Verify CSV export includes 转身人数 / 已转身
    const csvRes = await fetch(`${baseUrl}/api/rooms/${roomCode}/export?format=csv&token=${token}`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('转身人数'));
    assert.ok(csvText.includes('已转身'));

    await ws1.close();
    await ws2.close();
    await wsAdmin.close();
    await app.close();

    // Restart server and verify scores + turns + regrets + avatars persist
    const restarted = await startTestServer(dataDir);
    try {
      const login2 = await jsonFetch(`${restarted.baseUrl}/api/admin/login`, {
        method: 'POST',
        body: { username: 'admin', password: 'admin123' }
      });
      const roomAfter = await jsonFetch(`${restarted.baseUrl}/api/rooms/${roomCode}?role=admin`, {
        token: login2.data.token
      });
      assert.equal(roomAfter.status, 200);
      const lb = roomAfter.data.view.leaderboard;
      assert.equal(lb[0].candidate.name, '李四');
      assert.equal(lb[0].turnCount, 1);
      const int1Profile = roomAfter.data.view.interviewers.find((i) => i.id === int1Id);
      assert.equal(int1Profile.turnedCount, 2);
      assert.equal(int1Profile.remainingTurns, 1);
      assert.equal(int1Profile.regretUsedCount, 3);
      assert.equal(int1Profile.remainingRegrets, 0);
      assert.equal(int1Profile.avatar, avRes.data.avatars[0].id);
    } finally {
      await restarted.app.close();
    }
  } finally {
    if (ws1) await ws1.close().catch(() => {});
    if (ws2) await ws2.close().catch(() => {});
    if (wsAdmin) await wsAdmin.close().catch(() => {});
    await app.close().catch(() => {});
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('4. Blind scoring mode hides peer scores & turn-arounds until interviewer submits', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl } = await startTestServer(dataDir);

  try {
    const login = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    const token = login.data.token;

    const created = await jsonFetch(`${baseUrl}/api/admin/rooms`, {
      method: 'POST',
      token,
      body: {
        title: '盲评测试场次',
        blindMode: true,
        candidates: ['赵六 | 算法工程师']
      }
    });
    const roomCode = created.data.room.code;
    const candId = created.data.room.candidates[0].id;
    const avRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/avatars`);

    const j1 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '面试官A', avatar: avRes.data.avatars[0].id }
    });
    const j2 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '面试官B', avatar: avRes.data.avatars[1].id }
    });
    const id1 = j1.data.interviewer.id;
    const id2 = j2.data.interviewer.id;

    // Interviewer A submits score and turns around
    await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: candId,
        interviewerId: id1,
        dimensions: { professional: 90, project: 90, communication: 90, collaboration: 90, potential: 90 },
        comment: '非常优秀'
      }
    });
    await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/turn-around`, {
      method: 'POST',
      body: { candidateId: candId, interviewerId: id1 }
    });

    // Interviewer B has NOT submitted yet -> should see masked values & masked turn-around
    const viewB1 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?interviewerId=${id2}`);
    const itemB1 = viewB1.data.view.leaderboard[0];
    assert.equal(itemB1.blindMasked, true);
    assert.equal(itemB1.averageScore, null);
    assert.equal(itemB1.turnCount, null);
    assert.equal(itemB1.evaluations[0].masked, true);
    assert.equal(itemB1.evaluations[0].turnedAround, null);
    assert.equal(itemB1.evaluations[0].weightedTotal, null);

    // Admin always sees unmasked scores & turns
    const viewAdmin = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?role=admin`, { token });
    assert.equal(viewAdmin.data.view.leaderboard[0].blindMasked, false);
    assert.equal(viewAdmin.data.view.leaderboard[0].averageScore, 90);
    assert.equal(viewAdmin.data.view.leaderboard[0].turnCount, 1);

    // Interviewer B submits score -> now unmasked!
    await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: candId,
        interviewerId: id2,
        dimensions: { professional: 80, project: 80, communication: 80, collaboration: 80, potential: 80 },
        comment: '符合预期'
      }
    });

    const viewB2 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?interviewerId=${id2}`);
    const itemB2 = viewB2.data.view.leaderboard[0];
    assert.equal(itemB2.blindMasked, false);
    assert.equal(itemB2.averageScore, 85);
    assert.equal(itemB2.turnCount, 1);
    assert.equal(itemB2.evaluations.every((e) => !e.masked), true);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('5. Fluent 2 Vite frontend serves PWA meta, built JS/CSS assets, mobile safe-area rules, Rasch/Regret/Scale UI, and zero native window.confirm', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl } = await startTestServer(dataDir);
  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('viewport-fit=cover'));
    assert.ok(html.includes('apple-mobile-web-app-capable'));
    assert.ok(html.includes('mobile-web-app-capable'));
    assert.ok(html.includes('/manifest.json'));
    assert.ok(html.includes('<div id="root"></div>'));

    const manifestRes = await fetch(`${baseUrl}/manifest.json`);
    assert.equal(manifestRes.status, 200);

    // Verify all referenced JS & CSS assets resolve with HTTP 200
    const jsMatches = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    const cssMatches = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map((m) => m[1]);
    assert.ok(jsMatches.length >= 1, 'Expected at least one built JS entry asset');
    assert.ok(cssMatches.length >= 1, 'Expected at least one built CSS asset');

    let combinedJs = '';
    for (const jsPath of jsMatches) {
      const res = await fetch(`${baseUrl}${jsPath}`);
      assert.equal(res.status, 200, `Expected 200 for ${jsPath}`);
      assert.ok((res.headers.get('content-type') || '').includes('javascript'));
      combinedJs += await res.text();
    }

    let combinedCss = '';
    for (const cssPath of cssMatches) {
      const res = await fetch(`${baseUrl}${cssPath}`);
      assert.equal(res.status, 200, `Expected 200 for ${cssPath}`);
      assert.ok((res.headers.get('content-type') || '').includes('text/css'));
      combinedCss += await res.text();
    }

    // Core feature markers in compiled bundle
    assert.ok(combinedJs.includes('5分制'));
    assert.ok(combinedJs.includes('10分制'));
    assert.ok(combinedJs.includes('100分制'));
    assert.ok(combinedJs.includes('原始排行'));
    assert.ok(combinedJs.includes('真实排行'));
    assert.ok(combinedJs.includes('看走眼了'));
    assert.ok(combinedJs.includes('看漏眼了'));
    assert.ok(combinedJs.includes('为TA转身'));
    assert.ok(combinedJs.includes('后悔药'));
    assert.ok(combinedJs.includes('算法纠正'));
    assert.ok(combinedJs.includes('查看面试信息'));
    assert.ok(combinedJs.includes('导入信息表'));
    assert.ok(combinedJs.includes('评委转身时间记录'));
    assert.ok(combinedJs.includes('admin-stats-strip'));
    assert.ok(!combinedJs.includes('leaderboard-stats-strip'), 'Top 4 KPI strip should only appear in admin tab');
    assert.ok(!combinedJs.includes('未填写面评备注'), 'Empty remarks should not render placeholder');
    assert.ok(!combinedJs.includes('暂无面试官面评备注'), 'Empty remarks section should be omitted');
    assert.ok(!combinedJs.includes('前往后悔药'), 'Scoring page should not display shortcut button to Regret tab');
    assert.ok(!combinedJs.includes('window.confirm('), 'Destructive confirmations must use Fluent Modal instead of window.confirm');

    // Mobile responsive, safe-area, and unified cross-platform score font CSS rules
    assert.ok(combinedCss.includes('100dvh'));
    assert.ok(combinedCss.includes('env(safe-area-inset-bottom'));
    assert.ok(combinedCss.includes('-webkit-overflow-scrolling:touch') || combinedCss.includes('-webkit-overflow-scrolling: touch'));
    assert.ok(combinedCss.includes('16px!important') || combinedCss.includes('16px !important'));
    assert.ok(combinedCss.includes('SyncScore Humanist'));
    const scoreFontDecl = combinedCss.match(/--score-font-family:([^;]+)/)?.[1] || '';
    assert.ok(
      scoreFontDecl.includes('Segoe UI Variable') &&
        scoreFontDecl.includes('SyncScore Humanist') &&
        scoreFontDecl.indexOf('Segoe UI Variable') < scoreFontDecl.indexOf('SyncScore Humanist'),
      'PC native Segoe UI Variable must take precedence before mobile fallback font in --score-font-family'
    );
    assert.ok(combinedCss.includes('score-num'));
    assert.ok(combinedCss.includes('text-size-adjust:100%') || combinedCss.includes('text-size-adjust: 100%'));

    // Verify bundled self-hosted .woff2 font asset is served cleanly
    const fontMatches = [...combinedCss.matchAll(/url\((['"]?)(\/assets\/[^)'"]+\.woff2)\1\)/g)].map((m) => m[2]);
    assert.ok(fontMatches.length >= 1, 'Expected self-hosted WOFF2 font asset in built CSS');
    for (const fontPath of new Set(fontMatches)) {
      const fontRes = await fetch(`${baseUrl}${fontPath}`);
      assert.equal(fontRes.status, 200, `Expected 200 for ${fontPath}`);
      assert.equal(fontRes.headers.get('content-type'), 'font/woff2');
    }
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('6. Many-Facet Rasch Model corrects strict vs lenient rater severity and handles extreme scores', () => {
  const criteria = [
    { id: 'd1', name: '专业能力', weight: 50 },
    { id: 'd2', name: '逻辑表达', weight: 50 }
  ];
  const candidates = [
    { id: 'c1', name: '锚点候选人C1' },
    { id: 'c2', name: '严评组优秀C2' },
    { id: 'c3', name: '松评组一般C3' }
  ];
  const interviewers = {
    r_strict: { id: 'r_strict', name: '严厉评委', avatarUrl: '' },
    r_lenient: { id: 'r_lenient', name: '宽松评委', avatarUrl: '' }
  };

  // Strict rater gives C1=60, C2=70 (so C2 > C1).
  // Lenient rater gives C1=80, C3=75 (so C1 > C3).
  // Raw averages: C3=75, C1=70, C2=70 (raw wrongly puts C3 first!).
  // True Rasch order MUST be: C2 > C1 > C3.
  const scores = {
    c1: {
      r_strict: {
        status: 'submitted',
        dimensions: { d1: 60, d2: 60 },
        weightedTotal: 60
      },
      r_lenient: {
        status: 'submitted',
        dimensions: { d1: 80, d2: 80 },
        weightedTotal: 80
      }
    },
    c2: {
      r_strict: {
        status: 'submitted',
        dimensions: { d1: 70, d2: 70 },
        weightedTotal: 70
      }
    },
    c3: {
      r_lenient: {
        status: 'submitted',
        dimensions: { d1: 75, d2: 75 },
        weightedTotal: 75
      }
    }
  };

  const res = computeManyFacetRasch({ candidates, criteria, scores, interviewers });
  const strictInfo = res.raterSeverities.r_strict;
  const lenientInfo = res.raterSeverities.r_lenient;

  assert.ok(strictInfo.severityLogit > 0, `Expected strict severity > 0, got ${strictInfo.severityLogit}`);
  assert.equal(strictInfo.label, '偏严');
  assert.ok(lenientInfo.severityLogit < 0, `Expected lenient severity < 0, got ${lenientInfo.severityLogit}`);
  assert.equal(lenientInfo.label, '偏松');

  const sC1 = res.candidateResults.c1.fairScore;
  const sC2 = res.candidateResults.c2.fairScore;
  const sC3 = res.candidateResults.c3.fairScore;
  assert.ok(sC2 > sC1 && sC1 > sC3, `Expected Rasch fairScore C2(${sC2}) > C1(${sC1}) > C3(${sC3})`);

  // Extreme ratings (0 and 100) must remain finite and within [0, 100]
  const extremeRes = computeManyFacetRasch({
    candidates: [
      { id: 'e0', name: 'Zero' },
      { id: 'e1', name: 'Full' }
    ],
    criteria,
    interviewers: { r1: { id: 'r1', name: 'R1', avatarUrl: '' } },
    scores: {
      e0: {
        r1: {
          status: 'submitted',
          dimensions: { d1: 0, d2: 0 },
          weightedTotal: 0
        }
      },
      e1: {
        r1: {
          status: 'submitted',
          dimensions: { d1: 100, d2: 100 },
          weightedTotal: 100
        }
      }
    }
  });
  for (const cid of ['e0', 'e1']) {
    const fsVal = extremeRes.candidateResults[cid].fairScore;
    assert.ok(Number.isFinite(fsVal), `fairScore for ${cid} must be finite`);
    assert.ok(fsVal >= 0 && fsVal <= 100, `fairScore ${fsVal} out of [0, 100]`);
  }
  assert.ok(extremeRes.candidateResults.e1.fairScore > extremeRes.candidateResults.e0.fairScore);
});

test('7. Mixed 5/10/100 scoring scales unify to 100-point raw & Rasch leaderboards, respect blind mode, and export CSV', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl } = await startTestServer(dataDir);

  try {
    const login = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    const token = login.data.token;

    const created = await jsonFetch(`${baseUrl}/api/admin/rooms`, {
      method: 'POST',
      token,
      body: {
        title: '多制式与Rasch评测场',
        blindMode: false,
        criteria: [
          { id: 'c1', name: '专业能力', weight: 60 },
          { id: 'c2', name: '表达能力', weight: 40 }
        ],
        candidates: ['候选人甲 | 后端', '候选人乙 | 前端']
      }
    });
    const roomCode = created.data.room.code;
    const [cand1, cand2] = created.data.room.candidates;
    const avRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/avatars`);

    // 3 interviewers with 5-point, 10-point, and 100-point scales
    const j5 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '五分制评委', avatar: avRes.data.avatars[0].id, scoreScale: 5 }
    });
    const j10 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '十分制评委', avatar: avRes.data.avatars[1].id, scoreScale: 10 }
    });
    const j100 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '百分制评委', avatar: avRes.data.avatars[2].id, scoreScale: 100 }
    });
    assert.equal(j5.data.interviewer.scoreScale, 5);
    assert.equal(j10.data.interviewer.scoreScale, 10);
    assert.equal(j100.data.interviewer.scoreScale, 100);

    // Submit 4.5/5 (=90), 8.0/10 (=80), 85/100 (=85) for cand1 -> unified raw average = 85.0
    const s5 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: cand1.id,
        interviewerId: j5.data.interviewer.id,
        scoreScale: 5,
        dimensions: { c1: 4.5, c2: 4.5 },
        comment: '五分制4.5分'
      }
    });
    assert.equal(s5.status, 200);
    assert.equal(s5.data.record.scoreScale, 5);
    assert.equal(s5.data.record.rawWeightedTotal, 4.5);
    assert.equal(s5.data.record.weightedTotal, 90);

    const s10 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: cand1.id,
        interviewerId: j10.data.interviewer.id,
        scoreScale: 10,
        dimensions: { c1: 8.0, c2: 8.0 }
      }
    });
    assert.equal(s10.status, 200);
    assert.equal(s10.data.record.rawWeightedTotal, 8);
    assert.equal(s10.data.record.weightedTotal, 80);

    const s100 = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: cand1.id,
        interviewerId: j100.data.interviewer.id,
        scoreScale: 100,
        dimensions: { c1: 85, c2: 85 }
      }
    });
    assert.equal(s100.status, 200);
    assert.equal(s100.data.record.weightedTotal, 85);

    // Also score cand2 by the 5-point interviewer (3.5/5 = 70)
    await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/scores`, {
      method: 'POST',
      body: {
        candidateId: cand2.id,
        interviewerId: j5.data.interviewer.id,
        scoreScale: 5,
        dimensions: { c1: 3.5, c2: 3.5 }
      }
    });

    const viewRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?role=admin`, { token });
    assert.equal(viewRes.status, 200);
    const lb = viewRes.data.view.leaderboard;
    const item1 = lb.find((x) => x.candidate.id === cand1.id);
    assert.equal(item1.averageScore, 85);
    assert.equal(item1.rank, 1);
    assert.ok(Number.isFinite(item1.raschScore));
    assert.equal(item1.raschRank, 1);
    assert.ok(item1.raschDimensionAverages && Number.isFinite(item1.raschDimensionAverages.c1));
    assert.equal(Object.keys(viewRes.data.view.raschMeta.raterSeverities).length, 3);

    // Enable blind mode and verify an unscored interviewer (j100 on cand2) gets masked Rasch fields
    await jsonFetch(`${baseUrl}/api/admin/rooms/${roomCode}`, {
      method: 'PATCH',
      token,
      body: { blindMode: true }
    });
    const blindView = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?interviewerId=${j100.data.interviewer.id}`);
    const blindCand2 = blindView.data.view.leaderboard.find((x) => x.candidate.id === cand2.id);
    assert.equal(blindCand2.blindMasked, true);
    assert.equal(blindCand2.raschScore, null);
    assert.equal(blindCand2.raschRank, null);
    assert.equal(blindCand2.raschDimensionAverages, null);
    assert.equal(Object.keys(blindView.data.view.raschMeta.raterSeverities).length, 0);

    // CSV export includes Rasch columns
    const csvRes = await fetch(`${baseUrl}/api/rooms/${roomCode}/export?format=csv&token=${token}`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Rasch真实排名'));
    assert.ok(csvText.includes('Rasch真实分(百分制)'));
    assert.ok(csvText.includes('5分制'));
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('8. Questionnaire CSV import (multi-line quotes & duplicate merge) and admin-only turn-around timestamps', async () => {
  const dataDir = createTempDataDir();
  const { app, baseUrl } = await startTestServer(dataDir);

  try {
    const login = await jsonFetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    const token = login.data.token;

    const sampleCsv = [
      '提交时间,填写ID,答题时间,姓名,考研 or 就业 ？,能否接受暑期集训？,个人简介',
      '2026-12-02 21:24:35,20261202212435100899436,2分37秒,徐可,就业,可以,"我是软件264班徐可，电子与信息工程学院26级新生。\n我向往逸凡创新团队，希望一起探索AI创新项目。"',
      '2026-12-02 21:28:10,20261202212810203325338,5分28秒,王富兴,考研,可以,     旧版简介内容',
      '2026-12-02 21:39:23,20261202213922643335791,5分57秒,刘震,就业,不可以,我是辽宁大连人，喜欢运动比如篮球和跑步。',
      '2026-12-03 13:11:35,20261203131135146315116,3分37秒,王富兴,考研,可以,   新版简介：目前正在尝试计算机博弈大赛，研发Bot'
    ].join('\n');

    const created = await jsonFetch(`${baseUrl}/api/admin/rooms`, {
      method: 'POST',
      token,
      body: {
        title: '招新面试场',
        csvText: sampleCsv,
        dedupeByName: true
      }
    });
    assert.equal(created.status, 201);
    const roomCode = created.data.room.code;
    const candidates = created.data.room.candidates;

    // 4 rows with 1 duplicate (王富兴) -> 3 unique candidates
    assert.equal(candidates.length, 3);

    const xuke = candidates.find((c) => c.name === '徐可');
    assert.ok(xuke, 'Expected 徐可 to be imported');
    assert.ok(xuke.resumeNote.includes('电子与信息工程学院26级新生'));
    assert.ok(xuke.resumeNote.includes('\n我向往逸凡创新团队'));
    assert.ok(Array.isArray(xuke.profileFields) && xuke.profileFields.length >= 4);

    const wang = candidates.find((c) => c.name === '王富兴');
    assert.ok(wang, 'Expected 王富兴 to be deduplicated');
    assert.ok(wang.resumeNote.includes('研发Bot'), 'Duplicate submission should keep latest bio');
    assert.ok(!wang.resumeNote.includes('旧版简介内容'));

    const liu = candidates.find((c) => c.name === '刘震');
    assert.ok(liu, 'Expected 刘震 to be imported');
    assert.ok(liu.role.includes('就业'));
    assert.ok(liu.role.includes('暑期集训:不可以'));

    // Interviewer joins and turns around for active candidate (徐可)
    const avRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/avatars`);
    const joined = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { name: '评委甲', title: '组长', avatar: avRes.data.avatars[0].id }
    });
    const intId = joined.data.interviewer.id;

    const turnRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}/turn-around`, {
      method: 'POST',
      body: { candidateId: xuke.id, interviewerId: intId }
    });
    assert.equal(turnRes.status, 200);
    assert.equal(turnRes.data.turnedAt, undefined, 'Interviewer turn-around API response must not expose turnedAt');

    // Non-admin room view must NOT expose turnedAt or adminTurnLogs
    const intViewRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?interviewerId=${intId}`);
    assert.equal(intViewRes.status, 200);
    assert.equal(intViewRes.data.view.adminTurnLogs, undefined);
    const intXukeLb = intViewRes.data.view.leaderboard.find((x) => x.candidate.id === xuke.id);
    assert.equal(intXukeLb.turnedInterviewers[0].turnedAt, null);
    assert.equal(intXukeLb.evaluations[0].turnedAt, null);

    // Admin room view MUST receive adminTurnLogs and ISO turnedAt
    const adminViewRes = await jsonFetch(`${baseUrl}/api/rooms/${roomCode}?role=admin`, { token });
    assert.equal(adminViewRes.status, 200);
    assert.ok(Array.isArray(adminViewRes.data.view.adminTurnLogs));
    assert.equal(adminViewRes.data.view.adminTurnLogs.length, 1);
    const turnLog = adminViewRes.data.view.adminTurnLogs[0];
    assert.equal(turnLog.candidateName, '徐可');
    assert.equal(turnLog.interviewerName, '评委甲');
    assert.ok(typeof turnLog.turnedAt === 'string' && turnLog.turnedAt.length > 10);

    // Admin CSV export includes turnedAt, while non-admin CSV export omits it
    const adminCsvRes = await fetch(`${baseUrl}/api/rooms/${roomCode}/export?format=csv&token=${token}`);
    assert.equal(adminCsvRes.status, 200);
    const adminCsv = await adminCsvRes.text();
    assert.ok(adminCsv.includes(turnLog.turnedAt), 'Admin CSV export should include turnedAt timestamp');

    const intCsvRes = await fetch(`${baseUrl}/api/rooms/${roomCode}/export?format=csv&interviewerId=${intId}`);
    assert.equal(intCsvRes.status, 200);
    const intCsv = await intCsvRes.text();
    assert.ok(!intCsv.includes(turnLog.turnedAt), 'Non-admin CSV export must not leak turnedAt timestamp');
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
