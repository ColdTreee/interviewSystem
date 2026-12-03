import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  CHARACTERS_AVATAR_DIR,
  DEFAULT_CRITERIA,
  MAX_REGRET_PILLS,
  MAX_TURN_AROUNDS,
  listCharacterAvatars,
  normalizeScoreScale
} from './config.js';
import { computeManyFacetRasch } from './rasch.js';
import { isStructuredCandidateSheet, parseCandidateSheet } from './candidate-sheet.js';
import { atomicWriteFileSync, clampScore, ensureDirSync, generateId, HttpError, round1 } from './utils.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function csvCell(value) {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatTimestampForFile(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '_',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join('');
}

function normalizeCriteria(rawCriteria) {
  const source = Array.isArray(rawCriteria) && rawCriteria.length > 0 ? rawCriteria : DEFAULT_CRITERIA;
  const cleaned = source.map((item, idx) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    const weight = Number(item?.weight);
    if (!name) {
      throw new HttpError(400, `第 ${idx + 1} 个评分维度名称不能为空`);
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new HttpError(400, `评分维度「${name}」的权重必须大于 0`);
    }
    return {
      id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `crit_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
      name,
      weight: round1(weight),
      description: typeof item?.description === 'string' ? item.description.trim() : ''
    };
  });

  const seenIds = new Set();
  for (const c of cleaned) {
    if (seenIds.has(c.id)) {
      c.id = `${c.id}_${crypto.randomBytes(2).toString('hex')}`;
    }
    seenIds.add(c.id);
  }

  const totalWeight = cleaned.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight <= 0) {
    throw new HttpError(400, '评分维度总权重必须大于 0');
  }
  return cleaned;
}

function normalizeProfileFields(rawFields) {
  if (!Array.isArray(rawFields)) return [];
  return rawFields
    .map((f) => {
      const label = typeof f?.label === 'string' ? f.label.trim() : '';
      const value = typeof f?.value === 'string' ? f.value.trim() : '';
      const category =
        f?.category === 'meta' || f?.category === 'long' || f?.category === 'tag'
          ? f.category
          : undefined;
      return label && value ? (category ? { label, value, category } : { label, value }) : null;
    })
    .filter(Boolean);
}

function normalizeCandidateInput(input) {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const parts = trimmed.split(/\s*[|/｜]\s*/);
    return {
      name: parts[0].trim(),
      role: (parts[1] || '').trim(),
      resumeNote: (parts[2] || '').trim(),
      profileFields: []
    };
  }
  if (!input || typeof input !== 'object') return null;
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) return null;
  return {
    name,
    role: typeof input.role === 'string' ? input.role.trim() : '',
    resumeNote: typeof input.resumeNote === 'string' ? input.resumeNote.trim() : '',
    profileFields: normalizeProfileFields(input.profileFields)
  };
}

function expandCandidatePayload({ candidates, csvText, dedupeByName = true } = {}) {
  const list = [];
  if (typeof csvText === 'string' && csvText.trim()) {
    if (isStructuredCandidateSheet(csvText)) {
      const parsed = parseCandidateSheet(csvText, { dedupeByName });
      list.push(...parsed.candidates);
    } else {
      const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      list.push(...lines);
    }
  }
  if (typeof candidates === 'string' && candidates.trim()) {
    if (isStructuredCandidateSheet(candidates)) {
      const parsed = parseCandidateSheet(candidates, { dedupeByName });
      list.push(...parsed.candidates);
    } else {
      const lines = candidates.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      list.push(...lines);
    }
  } else if (Array.isArray(candidates)) {
    list.push(...candidates);
  } else if (candidates && typeof candidates === 'object') {
    list.push(candidates);
  }
  return list;
}

export function createStore(paths) {
  ensureDirSync(paths.dataDir);
  ensureDirSync(paths.recordsDir);

  let data = {
    version: 1,
    updatedAt: new Date().toISOString(),
    rooms: {}
  };

  function load() {
    if (!fs.existsSync(paths.storeFile)) {
      persist();
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(paths.storeFile, 'utf8'));
      if (parsed && parsed.rooms && typeof parsed.rooms === 'object') {
        data = {
          version: 1,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          rooms: parsed.rooms
        };
      }
    } catch {
      persist();
    }
  }

  function persist() {
    data.updatedAt = new Date().toISOString();
    atomicWriteFileSync(paths.storeFile, JSON.stringify(data, null, 2));
  }

  function generateRoomCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!data.rooms[code]) return code;
    }
    throw new HttpError(500, '无法生成唯一房间码，请重试');
  }

  function requireRoom(code) {
    const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const room = data.rooms[normalized];
    if (!room) throw new HttpError(404, `面试房间 ${normalized || ''} 不存在`);
    return room;
  }

  function getRoomScoreMap(room) {
    if (!room.scores || typeof room.scores !== 'object') {
      room.scores = {};
    }
    return room.scores;
  }

  function getRoomTurnsMap(room) {
    if (!room.turns || typeof room.turns !== 'object') {
      room.turns = {};
    }
    return room.turns;
  }

  function getRoomRegretsMap(room) {
    if (!room.regrets || typeof room.regrets !== 'object') {
      room.regrets = {};
    }
    return room.regrets;
  }

  function generateRoomCsv(room, { includeTurnedAt = true } = {}) {
    const view = computeRoomView(room, {
      viewerRole: includeTurnedAt ? 'admin' : 'interviewer',
      onlineMap: new Map()
    });
    const lines = [];

    lines.push([
      '面试房间',
      room.title,
      '房间码',
      room.code,
      '招聘岗位',
      room.position || '',
      '状态',
      room.status === 'open' ? '进行中' : '已结束',
      '盲评模式',
      room.blindMode ? '开启' : '关闭',
      '导出时间',
      new Date().toISOString()
    ].map(csvCell).join(','));
    lines.push('');

    // Table 1: Leaderboard summary
    lines.push('【候选人排行榜】');
    const summaryHeader = [
      '原始排名',
      'Rasch真实排名',
      '候选人',
      '应聘岗位/备注',
      '原始综合均分(百分制)',
      'Rasch真实分(百分制)',
      '已提交评分数',
      '转身人数',
      '转身面试官',
      ...room.criteria.map((c) => `${c.name}(均分/${c.weight}%)`),
      '面试官评分明细'
    ];
    lines.push(summaryHeader.map(csvCell).join(','));

    for (const item of view.leaderboard) {
      const turnedList = (item.turnedInterviewers || []).map((t) => t.name).join(' | ');
      const scoreSummary = item.evaluations
        .filter((e) => e.status === 'submitted' || e.turnedAround)
        .map((e) => {
          const scoreStr = e.weightedTotal != null ? `${e.weightedTotal}分` : '未提交分';
          const turnStr = e.turnedAround ? '★已转身' : '未转身';
          return `${e.interviewerName}:${scoreStr}(${turnStr})`;
        })
        .join(' | ');
      const row = [
        item.rank ?? '待评分',
        item.raschRank ?? '待评分',
        item.candidate.name,
        [item.candidate.role, item.candidate.resumeNote].filter(Boolean).join(' / '),
        item.averageScore ?? '',
        item.raschScore ?? '',
        item.submittedCount,
        item.turnCount ?? 0,
        turnedList,
        ...room.criteria.map((c) => item.dimensionAverages?.[c.id] ?? ''),
        scoreSummary
      ];
      lines.push(row.map(csvCell).join(','));
    }

    lines.push('');
    lines.push('【面试官逐项评分与转身意向明细】');
    const detailHeader = [
      '候选人',
      '面试官',
      '头衔/角色',
      '打分制',
      '评分状态',
      '原制总分',
      '原始百分总分',
      'Rasch映射分(百分制)',
      '是否转身',
      '转身时间',
      ...room.criteria.map((c) => `${c.name}(${c.weight}%)`),
      '面评备注',
      '更新时间'
    ];
    lines.push(detailHeader.map(csvCell).join(','));

    for (const item of view.leaderboard) {
      for (const ev of item.evaluations) {
        const statusLabel = ev.status === 'submitted' ? '已提交' : ev.status === 'draft' ? '草稿' : '未评分';
        const row = [
          item.candidate.name,
          ev.interviewerName,
          ev.interviewerTitle || '',
          `${ev.scoreScale || 100}分制`,
          statusLabel,
          ev.rawWeightedTotal ?? '',
          ev.weightedTotal ?? '',
          ev.raschMappedTotal ?? '',
          ev.turnedAround ? '已转身' : '未转身',
          includeTurnedAt ? (ev.turnedAt || '') : '',
          ...room.criteria.map((c) => ev.dimensions?.[c.id] ?? ''),
          ev.comment || '',
          ev.submittedAt || ev.updatedAt || ''
        ];
        lines.push(row.map(csvCell).join(','));
      }
    }

    return '\uFEFF' + lines.join('\r\n');
  }

  function buildExportJson(room, { includeTurnedAt = true } = {}) {
    const view = computeRoomView(room, {
      viewerRole: includeTurnedAt ? 'admin' : 'interviewer',
      onlineMap: new Map()
    });
    return {
      exportedAt: new Date().toISOString(),
      room: {
        code: room.code,
        title: room.title,
        position: room.position,
        status: room.status,
        blindMode: room.blindMode,
        criteria: room.criteria,
        createdBy: room.createdBy,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt
      },
      leaderboard: view.leaderboard,
      interviewers: view.interviewers,
      ...(includeTurnedAt ? { adminTurnLogs: view.adminTurnLogs || [] } : {})
    };
  }

  function saveRoomRecordToDisk(code, { archiveTimestamped = false, skipPersist = false } = {}) {
    const room = requireRoom(code);
    ensureDirSync(paths.recordsDir);

    const jsonContent = JSON.stringify(buildExportJson(room), null, 2);
    const csvContent = generateRoomCsv(room);

    const latestJson = path.join(paths.recordsDir, `${room.code}_latest.json`);
    const latestCsv = path.join(paths.recordsDir, `${room.code}_latest.csv`);
    atomicWriteFileSync(latestJson, jsonContent);
    atomicWriteFileSync(latestCsv, csvContent);

    const files = [latestJson, latestCsv];

    if (archiveTimestamped) {
      const stamp = formatTimestampForFile(new Date());
      const stampJson = path.join(paths.recordsDir, `${room.code}_${stamp}.json`);
      const stampCsv = path.join(paths.recordsDir, `${room.code}_${stamp}.csv`);
      atomicWriteFileSync(stampJson, jsonContent);
      atomicWriteFileSync(stampCsv, csvContent);
      files.push(stampJson, stampCsv);
    }

    const savedAt = new Date().toISOString();
    room.lastSavedAt = savedAt;
    room.lastSavedFiles = files;
    if (!skipPersist) {
      persist();
    }

    return {
      savedAt,
      files
    };
  }

  function computeRoomView(room, { viewerRole = 'interviewer', viewerInterviewerId = null, onlineMap = new Map() } = {}) {
    const scoreMap = getRoomScoreMap(room);
    const turnsMap = getRoomTurnsMap(room);
    const regretsMap = getRoomRegretsMap(room);
    const interviewersMap = room.interviewers || {};
    const criteria = room.criteria || [];
    const interviewerIds = Object.keys(interviewersMap);

    // Count submitted scores and turned candidates per interviewer
    const submittedCountByInterviewer = {};
    const turnedCandIdsByInterviewer = {};
    for (const cand of room.candidates) {
      const candScores = scoreMap[cand.id] || {};
      for (const [intId, sc] of Object.entries(candScores)) {
        if (sc.status === 'submitted') {
          submittedCountByInterviewer[intId] = (submittedCountByInterviewer[intId] || 0) + 1;
        }
      }
      const candTurns = turnsMap[cand.id] || {};
      for (const [intId, turnInfo] of Object.entries(candTurns)) {
        if (turnInfo) {
          if (!turnedCandIdsByInterviewer[intId]) turnedCandIdsByInterviewer[intId] = [];
          turnedCandIdsByInterviewer[intId].push(cand.id);
        }
      }
    }

    const interviewers = interviewerIds
      .map((id) => {
        const info = interviewersMap[id];
        const presence = onlineMap.get(id) || null;
        const turnedIds = turnedCandIdsByInterviewer[id] || [];
        const regretLogs = Array.isArray(regretsMap[id]) ? regretsMap[id] : [];
        return {
          id: info.id,
          name: info.name,
          title: info.title || '',
          scoreScale: normalizeScoreScale(info.scoreScale),
          avatar: info.avatar || null,
          avatarUrl: info.avatarUrl || (info.avatar ? `/headpic/characters/${encodeURIComponent(info.avatar)}` : null),
          joinedAt: info.joinedAt,
          online: Boolean(presence && presence.online),
          viewingCandidateId: presence?.viewingCandidateId || null,
          isScoring: Boolean(presence?.isScoring),
          submittedCount: submittedCountByInterviewer[id] || 0,
          turnedCount: turnedIds.length,
          remainingTurns: Math.max(0, MAX_TURN_AROUNDS - turnedIds.length),
          turnedCandidateIds: turnedIds,
          regretUsedCount: regretLogs.length,
          remainingRegrets: Math.max(0, MAX_REGRET_PILLS - regretLogs.length)
        };
      })
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return (a.joinedAt || '').localeCompare(b.joinedAt || '');
      });

    const rasch = computeManyFacetRasch({
      candidates: room.candidates,
      criteria,
      scores: scoreMap,
      interviewers: interviewersMap
    });

    const isAdminViewer = viewerRole === 'admin';
    const adminTurnLogs = [];
    let hasAnyBlindMask = false;
    const myScores = {};
    const rawItems = room.candidates.map((candidate) => {
      const candScores = scoreMap[candidate.id] || {};
      const candTurns = turnsMap[candidate.id] || {};
      const raschCand = rasch.candidateResults[candidate.id] || null;
      const viewerScore = viewerInterviewerId ? candScores[viewerInterviewerId] || null : null;
      if (viewerScore) {
        myScores[candidate.id] = viewerScore;
      }

      const viewerHasSubmitted = Boolean(viewerScore && viewerScore.status === 'submitted');
      const shouldMaskOthers = Boolean(room.blindMode && viewerRole !== 'admin' && !viewerHasSubmitted);
      if (shouldMaskOthers) hasAnyBlindMask = true;

      const allEvals = [];
      const submittedEvals = [];
      const turnedInterviewersList = [];
      let draftCount = 0;

      const participatingIds = new Set([
        ...Object.keys(candScores),
        ...Object.keys(candTurns)
      ]);

      for (const intId of participatingIds) {
        const sc = candScores[intId] || null;
        const turnInfo = candTurns[intId] || null;
        const intInfo = interviewersMap[intId] || { id: intId, name: '未知面试官', title: '', avatar: null, avatarUrl: null };
        const avatarUrl = intInfo.avatarUrl || (intInfo.avatar ? `/headpic/characters/${encodeURIComponent(intInfo.avatar)}` : null);

        if (sc?.status === 'submitted') {
          submittedEvals.push({ ...sc, interviewerName: intInfo.name, interviewerTitle: intInfo.title || '' });
        } else if (sc?.status === 'draft') {
          draftCount += 1;
        }

        if (turnInfo) {
          turnedInterviewersList.push({
            id: intId,
            name: intInfo.name,
            avatarUrl,
            turnedAt: isAdminViewer ? (turnInfo.turnedAt || null) : null,
            ...(isAdminViewer ? { viaRegret: Boolean(turnInfo.viaRegret) } : {})
          });
          if (isAdminViewer) {
            adminTurnLogs.push({
              candidateId: candidate.id,
              candidateName: candidate.name,
              interviewerId: intId,
              interviewerName: intInfo.name,
              interviewerTitle: intInfo.title || '',
              interviewerAvatarUrl: avatarUrl,
              turnedAt: turnInfo.turnedAt || null,
              viaRegret: Boolean(turnInfo.viaRegret)
            });
          }
        }

        const isSelf = viewerInterviewerId && intId === viewerInterviewerId;
        if (shouldMaskOthers && !isSelf) {
          allEvals.push({
            interviewerId: intId,
            interviewerName: intInfo.name,
            interviewerTitle: intInfo.title || '',
            interviewerAvatarUrl: avatarUrl,
            scoreScale: normalizeScoreScale(sc?.scoreScale ?? intInfo.scoreScale),
            rawWeightedTotal: null,
            weightedTotal: null,
            raschMappedTotal: null,
            dimensions: null,
            raschDimensions: null,
            comment: '',
            status: sc?.status || 'none',
            turnedAround: null,
            turnedAt: null,
            updatedAt: isAdminViewer ? (sc?.updatedAt || turnInfo?.turnedAt || null) : (sc?.updatedAt || null),
            submittedAt: sc?.submittedAt || null,
            masked: true
          });
        } else {
          const effScale = normalizeScoreScale(sc?.scoreScale ?? intInfo.scoreScale);
          allEvals.push({
            interviewerId: intId,
            interviewerName: intInfo.name,
            interviewerTitle: intInfo.title || '',
            interviewerAvatarUrl: avatarUrl,
            scoreScale: effScale,
            rawWeightedTotal: sc?.rawWeightedTotal ?? sc?.weightedTotal ?? null,
            weightedTotal: sc?.weightedTotal ?? null,
            raschMappedTotal:
              sc?.status === 'submitted'
                ? (raschCand?.mappedEvalTotals?.[intId] ?? sc?.weightedTotal ?? null)
                : null,
            dimensions: sc?.dimensions ?? null,
            raschDimensions:
              sc?.status === 'submitted'
                ? (raschCand?.mappedEvalDimensions?.[intId] ?? null)
                : null,
            comment: sc?.comment || '',
            status: sc?.status || 'none',
            turnedAround: Boolean(turnInfo),
            turnedAt: isAdminViewer ? (turnInfo?.turnedAt || null) : null,
            ...(isAdminViewer && turnInfo ? { viaRegret: Boolean(turnInfo.viaRegret) } : {}),
            updatedAt: isAdminViewer ? (sc?.updatedAt || turnInfo?.turnedAt || null) : (sc?.updatedAt || null),
            submittedAt: sc?.submittedAt || null,
            masked: false
          });
        }
      }

      allEvals.sort((a, b) => {
        const aTurn = a.turnedAround ? 1 : 0;
        const bTurn = b.turnedAround ? 1 : 0;
        if (aTurn !== bTurn) return bTurn - aTurn;
        const order = { submitted: 2, draft: 1, none: 0 };
        if ((order[a.status] || 0) !== (order[b.status] || 0)) {
          return (order[b.status] || 0) - (order[a.status] || 0);
        }
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });

      const submittedCount = submittedEvals.length;
      const rawTurnCount = turnedInterviewersList.length;
      let averageScore = null;
      let dimensionAverages = null;

      if (submittedCount > 0) {
        averageScore = round1(
          submittedEvals.reduce((sum, e) => sum + Number(e.weightedTotal || 0), 0) / submittedCount
        );
        dimensionAverages = {};
        for (const c of criteria) {
          const vals = submittedEvals
            .map((e) => Number(e.dimensions?.[c.id]))
            .filter((v) => Number.isFinite(v));
          dimensionAverages[c.id] = vals.length > 0 ? round1(vals.reduce((s, v) => s + v, 0) / vals.length) : 0;
        }
      }

      const hasVisibleActivity = !shouldMaskOthers && (submittedCount > 0 || rawTurnCount > 0);
      let consensus = 'pending';
      if (shouldMaskOthers && (submittedCount > 0 || rawTurnCount > 0)) {
        consensus = 'blind_hidden';
      } else if (rawTurnCount > 0) {
        consensus = 'turned';
      } else if (submittedCount > 0) {
        consensus = 'scored';
      }

      return {
        candidate,
        submittedCount,
        draftCount,
        totalInterviewers: interviewers.length,
        averageScore: shouldMaskOthers ? null : averageScore,
        raschScore: shouldMaskOthers ? null : (raschCand?.fairScore ?? null),
        raschDimensionAverages: shouldMaskOthers ? null : (raschCand?.fairDimensionAverages ?? null),
        raschTheta: shouldMaskOthers ? null : (raschCand?.theta ?? null),
        turnCount: shouldMaskOthers ? null : rawTurnCount,
        turnedInterviewers: shouldMaskOthers ? [] : turnedInterviewersList,
        _sortAverageScore: shouldMaskOthers ? -1 : (averageScore ?? -1),
        _sortRaschScore: shouldMaskOthers ? -1 : (raschCand?.fairScore ?? -1),
        _sortTurnCount: shouldMaskOthers ? -1 : rawTurnCount,
        _hasVisibleActivity: hasVisibleActivity,
        dimensionAverages: shouldMaskOthers ? null : dimensionAverages,
        consensus,
        blindMasked: shouldMaskOthers,
        evaluations: allEvals
      };
    });

    // Compute Rasch rank independently
    const raschOrdered = [...rawItems].sort((a, b) => {
      if (a._hasVisibleActivity !== b._hasVisibleActivity) {
        return a._hasVisibleActivity ? -1 : 1;
      }
      if (a._hasVisibleActivity && b._hasVisibleActivity) {
        if (b._sortRaschScore !== a._sortRaschScore) {
          return b._sortRaschScore - a._sortRaschScore;
        }
        if (b._sortTurnCount !== a._sortTurnCount) {
          return b._sortTurnCount - a._sortTurnCount;
        }
        if (b.submittedCount !== a.submittedCount) {
          return b.submittedCount - a.submittedCount;
        }
      }
      return (a.candidate.createdAt || '').localeCompare(b.candidate.createdAt || '');
    });
    const raschRankById = new Map();
    let nextRaschRank = 1;
    for (const item of raschOrdered) {
      raschRankById.set(item.candidate.id, item._hasVisibleActivity ? nextRaschRank++ : null);
    }

    rawItems.sort((a, b) => {
      if (a._hasVisibleActivity !== b._hasVisibleActivity) {
        return a._hasVisibleActivity ? -1 : 1;
      }
      if (a._hasVisibleActivity && b._hasVisibleActivity) {
        if (b._sortAverageScore !== a._sortAverageScore) {
          return b._sortAverageScore - a._sortAverageScore;
        }
        if (b._sortTurnCount !== a._sortTurnCount) {
          return b._sortTurnCount - a._sortTurnCount;
        }
        if (b.submittedCount !== a.submittedCount) {
          return b.submittedCount - a.submittedCount;
        }
      }
      return (a.candidate.createdAt || '').localeCompare(b.candidate.createdAt || '');
    });

    let nextRank = 1;
    const leaderboard = rawItems.map((item) => {
      const rank = item._hasVisibleActivity ? nextRank++ : null;
      return {
        rank,
        raschRank: raschRankById.get(item.candidate.id) ?? null,
        candidate: item.candidate,
        averageScore: item.averageScore,
        raschScore: item.raschScore,
        raschTheta: item.raschTheta,
        dimensionAverages: item.dimensionAverages,
        raschDimensionAverages: item.raschDimensionAverages,
        submittedCount: item.submittedCount,
        draftCount: item.draftCount,
        totalInterviewers: item.totalInterviewers,
        turnCount: item.turnCount,
        turnedInterviewers: item.turnedInterviewers,
        consensus: item.consensus,
        blindMasked: item.blindMasked,
        evaluations: item.evaluations
      };
    });

    const myProfile = viewerInterviewerId
      ? interviewers.find((i) => i.id === viewerInterviewerId) || null
      : null;

    if (isAdminViewer) {
      adminTurnLogs.sort((a, b) => (b.turnedAt || '').localeCompare(a.turnedAt || ''));
    }

    return {
      room: {
        code: room.code,
        title: room.title,
        position: room.position,
        status: room.status,
        blindMode: Boolean(room.blindMode),
        criteria: room.criteria,
        activeCandidateId: room.activeCandidateId,
        createdBy: room.createdBy,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt
      },
      candidates: room.candidates,
      leaderboard,
      raschMeta: {
        raterSeverities: hasAnyBlindMask ? {} : rasch.raterSeverities,
        dimensionDifficulties: hasAnyBlindMask ? {} : rasch.dimensionDifficulties,
        converged: rasch.converged
      },
      interviewers,
      myScores,
      myTurns: viewerInterviewerId ? (turnedCandIdsByInterviewer[viewerInterviewerId] || []) : [],
      myRegrets: viewerInterviewerId ? (regretsMap[viewerInterviewerId] || []) : [],
      myProfile,
      ...(isAdminViewer ? { adminTurnLogs } : {}),
      maxTurnArounds: MAX_TURN_AROUNDS,
      maxRegretPills: MAX_REGRET_PILLS,
      localSaveInfo: {
        lastSavedAt: room.lastSavedAt || null,
        lastSavedFiles: room.lastSavedFiles || []
      },
      serverTime: new Date().toISOString()
    };
  }

  load();

  return {
    createRoom({
      title,
      position = '',
      criteria,
      candidates = [],
      csvText = '',
      dedupeByName = true,
      blindMode = false,
      createdBy = 'admin'
    }) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) {
        throw new HttpError(400, '面试房间名称不能为空');
      }

      const normalizedCriteria = normalizeCriteria(criteria);
      const code = generateRoomCode();
      const now = new Date().toISOString();

      const expandedCandidates = expandCandidatePayload({ candidates, csvText, dedupeByName });
      const candidateList = [];
      for (const item of expandedCandidates) {
        const parsed = normalizeCandidateInput(item);
        if (parsed) {
          candidateList.push({
            id: generateId('cand'),
            name: parsed.name,
            role: parsed.role,
            resumeNote: parsed.resumeNote,
            ...(parsed.profileFields.length > 0 ? { profileFields: parsed.profileFields } : {}),
            createdAt: new Date(Date.now() + candidateList.length).toISOString()
          });
        }
      }

      const room = {
        code,
        title: cleanTitle,
        position: typeof position === 'string' ? position.trim() : '',
        status: 'open',
        blindMode: Boolean(blindMode),
        criteria: normalizedCriteria,
        candidates: candidateList,
        interviewers: {},
        scores: {},
        turns: {},
        regrets: {},
        activeCandidateId: candidateList[0]?.id || null,
        createdBy,
        createdAt: now,
        updatedAt: now,
        lastSavedAt: null,
        lastSavedFiles: []
      };

      data.rooms[code] = room;
      persist();
      return room;
    },

    listRooms() {
      return Object.values(data.rooms)
        .map((room) => {
          let submittedScoreCount = 0;
          for (const candScores of Object.values(room.scores || {})) {
            for (const sc of Object.values(candScores || {})) {
              if (sc.status === 'submitted') submittedScoreCount += 1;
            }
          }
          return {
            code: room.code,
            title: room.title,
            position: room.position,
            status: room.status,
            blindMode: Boolean(room.blindMode),
            candidateCount: room.candidates.length,
            interviewerCount: Object.keys(room.interviewers || {}).length,
            submittedScoreCount,
            activeCandidateId: room.activeCandidateId,
            createdAt: room.createdAt,
            updatedAt: room.updatedAt,
            lastSavedAt: room.lastSavedAt || null
          };
        })
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    },

    getRoom(code) {
      return requireRoom(code);
    },

    getRoomAvatars(code, { name = '' } = {}) {
      const room = requireRoom(code);
      const avatars = listCharacterAvatars(CHARACTERS_AVATAR_DIR);
      const takenMap = new Map();
      for (const intv of Object.values(room.interviewers || {})) {
        if (intv.avatar) {
          takenMap.set(intv.avatar, intv.name);
        }
      }

      const cleanName = typeof name === 'string' ? name.trim().toLowerCase() : '';
      const matched = cleanName
        ? Object.values(room.interviewers || {}).find(
            (i) => i.name.trim().toLowerCase() === cleanName
          ) || null
        : null;

      return {
        roomCode: room.code,
        roomTitle: room.title,
        roomStatus: room.status,
        avatars: avatars.map((a) => ({
          id: a.id,
          url: a.url,
          taken: takenMap.has(a.id),
          takenBy: takenMap.get(a.id) || null
        })),
        existingInterviewer: matched
          ? {
              id: matched.id,
              name: matched.name,
              title: matched.title || '',
              scoreScale: normalizeScoreScale(matched.scoreScale),
              avatar: matched.avatar || null,
              avatarUrl:
                matched.avatarUrl ||
                (matched.avatar ? `/headpic/characters/${encodeURIComponent(matched.avatar)}` : null)
            }
          : null
      };
    },

    updateRoom(code, patch = {}) {
      const room = requireRoom(code);
      if (typeof patch.title === 'string') {
        const t = patch.title.trim();
        if (!t) throw new HttpError(400, '房间名称不能为空');
        room.title = t;
      }
      if (typeof patch.position === 'string') {
        room.position = patch.position.trim();
      }
      if (patch.status === 'open' || patch.status === 'closed') {
        room.status = patch.status;
      }
      if (typeof patch.blindMode === 'boolean') {
        room.blindMode = patch.blindMode;
      }
      if (patch.activeCandidateId !== undefined) {
        if (patch.activeCandidateId === null || patch.activeCandidateId === '') {
          room.activeCandidateId = null;
        } else {
          const exists = room.candidates.some((c) => c.id === patch.activeCandidateId);
          if (!exists) throw new HttpError(404, '指定的候选人不存在');
          room.activeCandidateId = patch.activeCandidateId;
        }
      }
      if (Array.isArray(patch.criteria) && patch.criteria.length > 0) {
        room.criteria = normalizeCriteria(patch.criteria);
      }
      room.updatedAt = new Date().toISOString();
      persist();
      return room;
    },

    deleteRoom(code) {
      const room = requireRoom(code);
      delete data.rooms[room.code];
      persist();
      return { deleted: true, code: room.code };
    },

    addCandidates(code, listOrOptions) {
      const room = requireRoom(code);
      const isOptionsObj =
        listOrOptions &&
        typeof listOrOptions === 'object' &&
        !Array.isArray(listOrOptions) &&
        ('candidates' in listOrOptions || 'csvText' in listOrOptions);

      const dedupeByName = isOptionsObj && listOrOptions.dedupeByName !== undefined
        ? Boolean(listOrOptions.dedupeByName)
        : true;
      const mergeExisting = isOptionsObj && listOrOptions.mergeExisting !== undefined
        ? Boolean(listOrOptions.mergeExisting)
        : false;

      const items = isOptionsObj
        ? expandCandidatePayload({
            candidates: listOrOptions.candidates,
            csvText: listOrOptions.csvText,
            dedupeByName
          })
        : expandCandidatePayload({ candidates: listOrOptions, dedupeByName });

      const added = [];
      const updated = [];
      const existingByName = new Map(
        room.candidates.map((c) => [c.name.trim().toLowerCase(), c])
      );

      for (const item of items) {
        const parsed = normalizeCandidateInput(item);
        if (!parsed) continue;
        const nameKey = parsed.name.trim().toLowerCase();
        if (mergeExisting && existingByName.has(nameKey)) {
          const existingCand = existingByName.get(nameKey);
          if (parsed.role) existingCand.role = parsed.role;
          if (parsed.resumeNote) existingCand.resumeNote = parsed.resumeNote;
          if (parsed.profileFields.length > 0) existingCand.profileFields = parsed.profileFields;
          updated.push(existingCand);
          continue;
        }
        const cand = {
          id: generateId('cand'),
          name: parsed.name,
          role: parsed.role,
          resumeNote: parsed.resumeNote,
          ...(parsed.profileFields.length > 0 ? { profileFields: parsed.profileFields } : {}),
          createdAt: new Date(Date.now() + added.length).toISOString()
        };
        room.candidates.push(cand);
        existingByName.set(nameKey, cand);
        added.push(cand);
      }
      if (added.length === 0 && updated.length === 0) {
        throw new HttpError(400, '请提供至少一位有效的候选人姓名');
      }
      if (!room.activeCandidateId && added.length > 0) {
        room.activeCandidateId = added[0].id;
      }
      room.updatedAt = new Date().toISOString();
      persist();
      return added.length > 0 ? added : updated;
    },

    updateCandidate(code, candidateId, patch = {}) {
      const room = requireRoom(code);
      const cand = room.candidates.find((c) => c.id === candidateId);
      if (!cand) throw new HttpError(404, '候选人不存在');
      if (typeof patch.name === 'string') {
        const n = patch.name.trim();
        if (!n) throw new HttpError(400, '候选人姓名不能为空');
        cand.name = n;
      }
      if (typeof patch.role === 'string') cand.role = patch.role.trim();
      if (typeof patch.resumeNote === 'string') cand.resumeNote = patch.resumeNote.trim();
      if (Array.isArray(patch.profileFields)) {
        cand.profileFields = normalizeProfileFields(patch.profileFields);
      }
      room.updatedAt = new Date().toISOString();
      persist();
      return cand;
    },

    deleteCandidate(code, candidateId) {
      const room = requireRoom(code);
      const idx = room.candidates.findIndex((c) => c.id === candidateId);
      if (idx === -1) throw new HttpError(404, '候选人不存在');
      room.candidates.splice(idx, 1);
      if (room.scores && room.scores[candidateId]) {
        delete room.scores[candidateId];
      }
      if (room.turns && room.turns[candidateId]) {
        delete room.turns[candidateId];
      }
      if (room.activeCandidateId === candidateId) {
        room.activeCandidateId = room.candidates[0]?.id || null;
      }
      room.updatedAt = new Date().toISOString();
      persist();
      return { deleted: true, candidateId };
    },

    joinInterviewer(code, { name, title = '', avatar = '', scoreScale } = {}) {
      const room = requireRoom(code);
      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const hasExplicitScale = scoreScale === 5 || scoreScale === 10 || scoreScale === 100 || scoreScale === '5' || scoreScale === '10' || scoreScale === '100';

      if (!cleanName) {
        throw new HttpError(400, '请输入您的面试官姓名');
      }

      // Unique interviewer name within room: log directly into existing account
      const existing = Object.values(room.interviewers || {}).find(
        (i) => i.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (existing) {
        if (!existing.title && cleanTitle) {
          existing.title = cleanTitle;
        }
        if (hasExplicitScale) {
          existing.scoreScale = normalizeScoreScale(scoreScale);
        } else if (!existing.scoreScale) {
          existing.scoreScale = 100;
        }
        existing.lastSeenAt = new Date().toISOString();
        persist();
        return {
          interviewer: existing,
          isReturning: true
        };
      }

      if (room.status === 'closed') {
        throw new HttpError(403, '该面试房间已结束，暂不接受新面试官加入');
      }

      const cleanAvatar = typeof avatar === 'string' ? avatar.trim() : '';
      const validAvatars = listCharacterAvatars(CHARACTERS_AVATAR_DIR);
      const matchedAvatar = validAvatars.find((a) => a.id === cleanAvatar);
      if (!matchedAvatar) {
        throw new HttpError(400, '初次加入房间请选择一个角色头像');
      }

      const alreadyTaken = Object.values(room.interviewers || {}).some(
        (i) => i.avatar === matchedAvatar.id
      );
      if (alreadyTaken) {
        throw new HttpError(409, '该角色头像已被房间内其他面试官选择，请选择其他角色');
      }

      const id = generateId('int');
      const now = new Date().toISOString();
      const interviewer = {
        id,
        name: cleanName,
        title: cleanTitle,
        scoreScale: normalizeScoreScale(scoreScale),
        avatar: matchedAvatar.id,
        avatarUrl: matchedAvatar.url,
        joinedAt: now,
        lastSeenAt: now
      };
      room.interviewers[id] = interviewer;
      room.updatedAt = now;
      persist();
      return {
        interviewer,
        isReturning: false
      };
    },

    upsertScore(code, { candidateId, interviewerId, dimensions = {}, scoreScale, comment = '', status = 'submitted' } = {}) {
      const room = requireRoom(code);
      if (room.status === 'closed') {
        throw new HttpError(403, '该面试房间已结束，评分已锁定');
      }
      const candidate = room.candidates.find((c) => c.id === candidateId);
      if (!candidate) {
        throw new HttpError(404, '候选人不存在');
      }
      const interviewer = room.interviewers[interviewerId];
      if (!interviewer) {
        throw new HttpError(403, '您尚未加入该面试房间');
      }

      const normalizedStatus = status === 'draft' ? 'draft' : 'submitted';
      const effectiveScale = normalizeScoreScale(scoreScale ?? interviewer.scoreScale ?? 100);

      const rawDimensions = {};
      const normalizedDimensions = {};
      let rawWeightedSum = 0;
      let pctWeightedSum = 0;
      let totalWeight = 0;
      const defaultRaw = effectiveScale === 5 ? 3.5 : effectiveScale === 10 ? 7.5 : 75;

      for (const crit of room.criteria) {
        const rawInput = dimensions && Object.hasOwn(dimensions, crit.id) ? Number(dimensions[crit.id]) : defaultRaw;
        const safeRaw = Number.isFinite(rawInput) ? Math.max(0, Math.min(effectiveScale, round1(rawInput))) : defaultRaw;
        const pctVal = clampScore((safeRaw / effectiveScale) * 100);
        rawDimensions[crit.id] = safeRaw;
        normalizedDimensions[crit.id] = pctVal;
        rawWeightedSum += safeRaw * crit.weight;
        pctWeightedSum += pctVal * crit.weight;
        totalWeight += crit.weight;
      }
      const rawWeightedTotal = totalWeight > 0 ? round1(rawWeightedSum / totalWeight) : 0;
      const weightedTotal = totalWeight > 0 ? round1(pctWeightedSum / totalWeight) : 0;

      const scoreMap = getRoomScoreMap(room);
      if (!scoreMap[candidateId]) scoreMap[candidateId] = {};
      const existing = scoreMap[candidateId][interviewerId];
      const now = new Date().toISOString();

      const record = {
        candidateId,
        interviewerId,
        scoreScale: effectiveScale,
        rawDimensions,
        rawWeightedTotal,
        dimensions: normalizedDimensions,
        weightedTotal,
        comment: typeof comment === 'string' ? comment.trim() : '',
        status: normalizedStatus,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        submittedAt: normalizedStatus === 'submitted' ? now : (existing?.submittedAt || null)
      };

      scoreMap[candidateId][interviewerId] = record;
      room.updatedAt = now;

      let localSaveInfo = {
        lastSavedAt: room.lastSavedAt || null,
        lastSavedFiles: room.lastSavedFiles || []
      };

      if (normalizedStatus === 'submitted') {
        const saved = saveRoomRecordToDisk(room.code, { archiveTimestamped: false, skipPersist: true });
        localSaveInfo = {
          lastSavedAt: saved.savedAt,
          lastSavedFiles: saved.files
        };
      }

      persist();

      return {
        record,
        candidate,
        interviewer,
        localSaveInfo
      };
    },

    turnAround(code, { candidateId, interviewerId } = {}) {
      const room = requireRoom(code);
      if (room.status === 'closed') {
        throw new HttpError(403, '该面试房间已结束，无法转身');
      }
      const candidate = room.candidates.find((c) => c.id === candidateId);
      if (!candidate) {
        throw new HttpError(404, '候选人不存在');
      }
      const interviewer = room.interviewers[interviewerId];
      if (!interviewer) {
        throw new HttpError(403, '您尚未加入该面试房间');
      }
      if (room.activeCandidateId !== candidateId) {
        throw new HttpError(403, '打分页面仅可对当前正在面试的候选人转身，如需补录请前往「后悔药」页面');
      }

      const turnsMap = getRoomTurnsMap(room);
      let usedTurns = 0;
      for (const cand of room.candidates) {
        if (turnsMap[cand.id]?.[interviewerId]) {
          usedTurns += 1;
        }
      }

      if (turnsMap[candidateId]?.[interviewerId]) {
        return {
          alreadyTurned: true,
          turnedAt: turnsMap[candidateId][interviewerId].turnedAt,
          usedTurns,
          remainingTurns: Math.max(0, MAX_TURN_AROUNDS - usedTurns),
          candidate,
          interviewer,
          localSaveInfo: {
            lastSavedAt: room.lastSavedAt || null,
            lastSavedFiles: room.lastSavedFiles || []
          }
        };
      }

      if (usedTurns >= MAX_TURN_AROUNDS) {
        throw new HttpError(400, `每位面试官仅有 ${MAX_TURN_AROUNDS} 次转身机会，您的机会已用完`);
      }

      if (!turnsMap[candidateId]) turnsMap[candidateId] = {};
      const now = new Date().toISOString();
      turnsMap[candidateId][interviewerId] = { turnedAt: now };
      room.updatedAt = now;

      const saved = saveRoomRecordToDisk(room.code, { archiveTimestamped: false, skipPersist: true });
      const localSaveInfo = {
        lastSavedAt: saved.savedAt,
        lastSavedFiles: saved.files
      };

      persist();

      const nextUsed = usedTurns + 1;
      return {
        alreadyTurned: false,
        turnedAt: now,
        usedTurns: nextUsed,
        remainingTurns: Math.max(0, MAX_TURN_AROUNDS - nextUsed),
        candidate,
        interviewer,
        localSaveInfo
      };
    },

    useRegretPill(code, { candidateId, interviewerId, action } = {}) {
      const room = requireRoom(code);
      if (room.status === 'closed') {
        throw new HttpError(403, '该面试房间已结束，无法使用后悔药');
      }
      const candidate = room.candidates.find((c) => c.id === candidateId);
      if (!candidate) {
        throw new HttpError(404, '候选人不存在');
      }
      const interviewer = room.interviewers[interviewerId];
      if (!interviewer) {
        throw new HttpError(403, '您尚未加入该面试房间');
      }
      if (action !== 'add' && action !== 'cancel') {
        throw new HttpError(400, '无效的后悔药操作类型');
      }

      const scoreMap = getRoomScoreMap(room);
      const myScore = scoreMap[candidateId]?.[interviewerId];
      if (!myScore || myScore.status !== 'submitted') {
        throw new HttpError(400, '尚未对该候选人提交评分，未打分不支持使用后悔药');
      }

      const turnsMap = getRoomTurnsMap(room);
      const regretsMap = getRoomRegretsMap(room);
      if (!Array.isArray(regretsMap[interviewerId])) {
        regretsMap[interviewerId] = [];
      }

      const usedRegrets = regretsMap[interviewerId].length;
      if (usedRegrets >= MAX_REGRET_PILLS) {
        throw new HttpError(400, `您的 ${MAX_REGRET_PILLS} 颗后悔药已全部用完`);
      }

      let usedTurns = 0;
      for (const cand of room.candidates) {
        if (turnsMap[cand.id]?.[interviewerId]) {
          usedTurns += 1;
        }
      }

      const hasTurned = Boolean(turnsMap[candidateId]?.[interviewerId]);
      const now = new Date().toISOString();
      let nextUsedTurns = usedTurns;

      if (action === 'add') {
        if (hasTurned) {
          throw new HttpError(400, '您已经为该候选人转身，无需补录');
        }
        if (usedTurns >= MAX_TURN_AROUNDS) {
          throw new HttpError(400, `您的 ${MAX_TURN_AROUNDS} 个转身名额已满，请先取消其他候选人的转身后再补录`);
        }
        if (!turnsMap[candidateId]) turnsMap[candidateId] = {};
        turnsMap[candidateId][interviewerId] = { turnedAt: now, viaRegret: true };
        nextUsedTurns = usedTurns + 1;
      } else {
        if (!hasTurned) {
          throw new HttpError(400, '您尚未为该候选人转身，无法取消');
        }
        delete turnsMap[candidateId][interviewerId];
        nextUsedTurns = Math.max(0, usedTurns - 1);
      }

      const regretRecord = {
        id: generateId('reg'),
        action,
        candidateId,
        candidateName: candidate.name,
        createdAt: now
      };
      regretsMap[interviewerId].push(regretRecord);
      room.updatedAt = now;

      const saved = saveRoomRecordToDisk(room.code, { archiveTimestamped: false, skipPersist: true });
      const localSaveInfo = {
        lastSavedAt: saved.savedAt,
        lastSavedFiles: saved.files
      };

      persist();

      const nextUsedRegrets = usedRegrets + 1;
      return {
        action,
        candidate,
        interviewer,
        usedTurns: nextUsedTurns,
        remainingTurns: Math.max(0, MAX_TURN_AROUNDS - nextUsedTurns),
        usedRegrets: nextUsedRegrets,
        remainingRegrets: Math.max(0, MAX_REGRET_PILLS - nextUsedRegrets),
        regretRecord,
        localSaveInfo
      };
    },

    computeRoomView(roomOrCode, opts) {
      const room = typeof roomOrCode === 'string' ? requireRoom(roomOrCode) : roomOrCode;
      return computeRoomView(room, opts);
    },

    generateRoomCsv(code, opts) {
      const room = requireRoom(code);
      return generateRoomCsv(room, opts);
    },

    buildExportJson(code, opts) {
      const room = requireRoom(code);
      return buildExportJson(room, opts);
    },

    saveRoomRecordToDisk(code, opts) {
      return saveRoomRecordToDisk(code, opts);
    }
  };
}
