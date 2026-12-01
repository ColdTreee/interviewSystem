import React from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, Tooltip, tokens } from '@fluentui/react-components';
import {
  ArrowLeft20Regular,
  Copy16Regular,
  Edit20Regular,
  HeartPulse20Regular,
  People20Regular,
  Save16Regular,
  Settings20Regular,
  Trophy20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular
} from '@fluentui/react-icons';
import type {
  EvaluationSummary,
  Interviewer,
  LeaderboardItem,
  RoomTab,
  RoomView,
  ScoreDraft,
  ScoreScale,
  ThemeMode,
  WsStatus
} from '../types';
import {
  MAX_REGRET_PILLS,
  MAX_TURN_AROUNDS,
  clampToScale,
  getScaleConfig
} from '../lib/scoring';
import {
  apiRequest,
  clearLocalDraft,
  copyText,
  formatTime,
  getLocalDraft,
  saveLocalDraft
} from '../lib/api';
import { notify } from '../components/overlays/ToastHost';
import { ConfirmDialog } from '../components/overlays/ConfirmDialog';
import { PresenceDrawer } from '../drawers/PresenceDrawer';
import { CandidateQueueDrawer } from '../drawers/CandidateQueueDrawer';
import { EvaluationDetailDrawer } from '../drawers/EvaluationDetailDrawer';
import { AdminJoinScorerDrawer } from '../drawers/AdminJoinScorerDrawer';
import { CandidateQueueBar } from './room/CandidateQueueBar';
import { ScoringTab } from './room/ScoringTab';
import { LeaderboardTab } from './room/LeaderboardTab';
import { RegretTab } from './room/RegretTab';
import { ManageTab } from './room/ManageTab';
import { pageTransitionVariants, springSnappy } from '../motion/variants';

export interface RoomWorkspaceViewProps {
  roomView: RoomView;
  role: 'admin' | 'interviewer';
  adminToken?: string;
  interviewerId: string | null;
  wsStatus: WsStatus;
  rttMs: number | null;
  themeMode: ThemeMode;
  activeTab: RoomTab;
  selectedCandidateId: string | null;
  windowStart: number;
  onChangeTab: (tab: RoomTab) => void;
  onSelectCandidate: (candId: string) => void;
  onShiftWindow: (delta: number) => void;
  onStepCandidate: (delta: number) => void;
  onJumpCandidateFromDrawer: (candId: string) => void;
  onJumpActiveCandidate: () => void;
  onToggleTheme: () => void;
  onLeaveRoom: () => void;
  onApplyRoomView: (view: RoomView) => void;
  onSendWs: (payload: Record<string, unknown>) => boolean;
  onAdminAttachedScorer: (interviewer: Interviewer, view: RoomView) => void;
}

export const RoomWorkspaceView: React.FC<RoomWorkspaceViewProps> = ({
  roomView,
  role,
  adminToken,
  interviewerId,
  wsStatus,
  rttMs,
  themeMode,
  activeTab,
  selectedCandidateId,
  windowStart,
  onChangeTab,
  onSelectCandidate,
  onShiftWindow,
  onStepCandidate,
  onJumpCandidateFromDrawer,
  onJumpActiveCandidate,
  onToggleTheme,
  onLeaveRoom,
  onApplyRoomView,
  onSendWs,
  onAdminAttachedScorer
}) => {
  const [drafts, setDrafts] = React.useState<Record<string, ScoreDraft>>({});

  // Tier 2 Drawers
  const [presenceOpen, setPresenceOpen] = React.useState(false);
  const [candDrawerOpen, setCandDrawerOpen] = React.useState(false);
  const [adminAttachOpen, setAdminAttachOpen] = React.useState(false);
  const [detailTarget, setDetailTarget] = React.useState<{
    item: LeaderboardItem;
    evaluation: EvaluationSummary;
  } | null>(null);

  // Tier 3 Modals
  const [pendingTurnAction, setPendingTurnAction] = React.useState<
    | { type: 'turn'; candidateId: string }
    | { type: 'regret_add'; candidateId: string }
    | { type: 'regret_cancel'; candidateId: string }
    | null
  >(null);
  const [pendingDeleteCand, setPendingDeleteCand] = React.useState<{ id: string; name: string } | null>(null);
  const [pendingCloseRoom, setPendingCloseRoom] = React.useState(false);
  const [modalLoading, setModalLoading] = React.useState(false);

  const me =
    roomView.myProfile || roomView.interviewers.find((i) => i.id === interviewerId) || null;
  const myScale: ScoreScale = interviewerId ? getScaleConfig(me?.scoreScale).max : 100;

  // Ensure draft exists for selected candidate without overwriting dirty user edits on WS updates
  const currentDraft = React.useMemo<ScoreDraft | null>(() => {
    if (!selectedCandidateId) return null;
    const existing = drafts[selectedCandidateId];
    if (existing?.dirty && existing.scoreScale === myScale) {
      return existing;
    }

    const cfg = getScaleConfig(myScale);
    const serverScore = roomView.myScores?.[selectedCandidateId];
    const localDraft = getLocalDraft(roomView.room.code, selectedCandidateId);
    const useLocal = Boolean(localDraft && localDraft.scoreScale === myScale);
    const dimensions: Record<string, number> = {};

    for (const c of roomView.room.criteria) {
      if (useLocal && localDraft?.dimensions?.[c.id] !== undefined) {
        dimensions[c.id] = clampToScale(localDraft.dimensions[c.id], myScale);
      } else if (
        serverScore?.scoreScale === myScale &&
        serverScore.rawDimensions?.[c.id] !== undefined
      ) {
        dimensions[c.id] = clampToScale(serverScore.rawDimensions[c.id], myScale);
      } else if (serverScore?.dimensions?.[c.id] !== undefined) {
        dimensions[c.id] = clampToScale((serverScore.dimensions[c.id] / 100) * myScale, myScale);
      } else {
        dimensions[c.id] = cfg.defaultVal;
      }
    }

    return {
      scoreScale: myScale,
      dimensions,
      comment: (useLocal ? localDraft?.comment : undefined) ?? serverScore?.comment ?? '',
      dirty: useLocal
    };
  }, [drafts, selectedCandidateId, myScale, roomView.myScores, roomView.room.code, roomView.room.criteria]);

  const handleUpdateDimension = (candId: string, critId: string, val: number) => {
    const clamped = clampToScale(val, myScale);
    setDrafts((prev) => {
      const base =
        prev[candId] && prev[candId].scoreScale === myScale
          ? prev[candId]
          : currentDraft || { scoreScale: myScale, dimensions: {}, comment: '', dirty: true };
      const next: ScoreDraft = {
        ...base,
        scoreScale: myScale,
        dimensions: { ...base.dimensions, [critId]: clamped },
        dirty: true
      };
      saveLocalDraft(roomView.room.code, candId, next);
      return { ...prev, [candId]: next };
    });
    onSendWs({ type: 'presence', viewingCandidateId: candId, isScoring: true });
  };

  const handleUpdateComment = (candId: string, comment: string) => {
    setDrafts((prev) => {
      const base =
        prev[candId] && prev[candId].scoreScale === myScale
          ? prev[candId]
          : currentDraft || { scoreScale: myScale, dimensions: {}, comment: '', dirty: true };
      const next: ScoreDraft = {
        ...base,
        scoreScale: myScale,
        comment,
        dirty: true
      };
      saveLocalDraft(roomView.room.code, candId, next);
      return { ...prev, [candId]: next };
    });
  };

  const handleSubmitScore = async (status: 'draft' | 'submitted') => {
    if (!selectedCandidateId || !interviewerId || !currentDraft) return;
    const payload = {
      candidateId: selectedCandidateId,
      interviewerId,
      scoreScale: myScale,
      dimensions: currentDraft.dimensions,
      comment: currentDraft.comment,
      status
    };

    try {
      const sentViaWs =
        wsStatus === 'connected' &&
        onSendWs({
          type: status === 'draft' ? 'save_draft' : 'submit_score',
          ...payload
        });

      if (!sentViaWs) {
        const res = await apiRequest<{ view: RoomView }>(
          `/api/rooms/${encodeURIComponent(roomView.room.code)}/scores`,
          { method: 'POST', body: payload }
        );
        onApplyRoomView(res.view);
      }

      setDrafts((prev) => ({
        ...prev,
        [selectedCandidateId]: { ...currentDraft, dirty: false }
      }));
      clearLocalDraft(roomView.room.code, selectedCandidateId);
      onSendWs({ type: 'presence', viewingCandidateId: selectedCandidateId, isScoring: false });
      notify.success(status === 'draft' ? '草稿已暂存' : '评分已同步并保存至本地！');
    } catch (err: any) {
      notify.error(err?.message || '提交评分失败');
    }
  };

  const handleExecutePendingTurnOrRegret = async () => {
    if (!pendingTurnAction || !interviewerId) return;
    setModalLoading(true);
    try {
      const { type, candidateId } = pendingTurnAction;
      if (type === 'turn') {
        const sent =
          wsStatus === 'connected' && onSendWs({ type: 'turn_around', candidateId });
        if (!sent) {
          const res = await apiRequest<{ view: RoomView }>(
            `/api/rooms/${encodeURIComponent(roomView.room.code)}/turn-around`,
            { method: 'POST', body: { candidateId, interviewerId } }
          );
          onApplyRoomView(res.view);
        }
        notify.turnAround('已成功为TA转身并同步意向！');
      } else {
        const action = type === 'regret_add' ? 'add' : 'cancel';
        const sent =
          wsStatus === 'connected' && onSendWs({ type: 'use_regret', candidateId, action });
        if (!sent) {
          const res = await apiRequest<{ view: RoomView }>(
            `/api/rooms/${encodeURIComponent(roomView.room.code)}/regret`,
            { method: 'POST', body: { candidateId, interviewerId, action } }
          );
          onApplyRoomView(res.view);
        }
        notify.success(action === 'add' ? '💊 已补录转身并同步！' : '💊 已取消转身并返还名额！');
      }
      setPendingTurnAction(null);
    } catch (err: any) {
      notify.error(err?.message || '操作失败');
      setPendingTurnAction(null);
    } finally {
      setModalLoading(false);
    }
  };

  const handleSetActiveCandidate = async (candId: string) => {
    if (role !== 'admin') return;
    try {
      const sent =
        wsStatus === 'connected' && onSendWs({ type: 'set_active_candidate', candidateId: candId });
      if (!sent) {
        const res = await apiRequest<{ view: RoomView }>(
          `/api/admin/rooms/${encodeURIComponent(roomView.room.code)}`,
          { method: 'PATCH', body: { activeCandidateId: candId } }
        );
        onApplyRoomView(res.view);
      }
      notify.success('已同步切换全体当前面试候选人');
    } catch (err: any) {
      notify.error(err?.message || '切换失败');
    }
  };

  const handleTriggerLocalSave = async () => {
    try {
      const saved = await apiRequest<{ savedAt: string; files: string[] }>(
        `/api/rooms/${encodeURIComponent(roomView.room.code)}/save-local`,
        { method: 'POST', body: { interviewerId } }
      );
      onApplyRoomView({
        ...roomView,
        localSaveInfo: { lastSavedAt: saved.savedAt, lastSavedFiles: saved.files }
      });
      notify.success('已生成本地归档 JSON 与 CSV 文件！');
    } catch (err: any) {
      notify.error(err?.message || '本地归档失败');
    }
  };

  const handleToggleBlindMode = async (blindMode: boolean) => {
    try {
      const res = await apiRequest<{ view: RoomView }>(
        `/api/admin/rooms/${encodeURIComponent(roomView.room.code)}`,
        { method: 'PATCH', body: { blindMode } }
      );
      onApplyRoomView(res.view);
      notify.info(blindMode ? '已开启盲评模式' : '已关闭盲评模式');
    } catch (err: any) {
      notify.error(err?.message || '更新盲评模式失败');
    }
  };

  const handleToggleRoomOpen = (open: boolean) => {
    if (!open) {
      setPendingCloseRoom(true);
      return;
    }
    apiRequest<{ view: RoomView }>(`/api/admin/rooms/${encodeURIComponent(roomView.room.code)}`, {
      method: 'PATCH',
      body: { status: 'open' }
    })
      .then((res) => {
        onApplyRoomView(res.view);
        notify.success('房间已重新开放打分');
      })
      .catch((err: any) => notify.error(err?.message || '操作失败'));
  };

  const confirmCloseRoom = async () => {
    setModalLoading(true);
    try {
      const res = await apiRequest<{ view: RoomView }>(
        `/api/admin/rooms/${encodeURIComponent(roomView.room.code)}`,
        { method: 'PATCH', body: { status: 'closed' } }
      );
      onApplyRoomView(res.view);
      setPendingCloseRoom(false);
      notify.info('房间已结束并锁定全部评分');
    } catch (err: any) {
      notify.error(err?.message || '锁定失败');
    } finally {
      setModalLoading(false);
    }
  };

  const handleAddCandidates = async (lines: string[]) => {
    try {
      const res = await apiRequest<{ added: unknown[]; view: RoomView }>(
        `/api/admin/rooms/${encodeURIComponent(roomView.room.code)}/candidates`,
        { method: 'POST', body: { candidates: lines } }
      );
      onApplyRoomView(res.view);
      notify.success(`已成功添加 ${res.added.length} 位候选人`);
    } catch (err: any) {
      notify.error(err?.message || '添加候选人失败');
    }
  };

  const confirmDeleteCandidate = async () => {
    if (!pendingDeleteCand) return;
    setModalLoading(true);
    try {
      const res = await apiRequest<{ view: RoomView }>(
        `/api/admin/rooms/${encodeURIComponent(roomView.room.code)}/candidates/${encodeURIComponent(
          pendingDeleteCand.id
        )}`,
        { method: 'DELETE' }
      );
      onApplyRoomView(res.view);
      setPendingDeleteCand(null);
      notify.info(`已删除候选人「${pendingDeleteCand.name}」`);
    } catch (err: any) {
      notify.error(err?.message || '删除候选人失败');
    } finally {
      setModalLoading(false);
    }
  };

  const onlineCount = roomView.interviewers.filter((i) => i.online).length;
  const roleLabel =
    role === 'admin' ? (me ? `管理员 · ${me.name}` : '管理员监考视角') : `面试官 · ${me?.name || ''}`;
  const posLabel = roomView.room.position ? `${roomView.room.position} · ` : '';

  const navItems: { key: RoomTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    { key: 'score', label: '面试打分', shortLabel: '打分', icon: <Edit20Regular /> },
    { key: 'leaderboard', label: '实时排行榜', shortLabel: '排行榜', icon: <Trophy20Regular /> },
    { key: 'regret', label: '后悔药', shortLabel: '后悔药', icon: <HeartPulse20Regular /> },
    ...(role === 'admin'
      ? [{ key: 'manage' as RoomTab, label: '房间管理与导出', shortLabel: '管理', icon: <Settings20Regular /> }]
      : [])
  ];

  // Build Turn/Regret modal copy
  const pendingCand = pendingTurnAction
    ? roomView.candidates.find((c) => c.id === pendingTurnAction.candidateId)
    : null;
  const maxTurns = roomView.maxTurnArounds ?? MAX_TURN_AROUNDS;
  const maxRegrets = roomView.maxRegretPills ?? MAX_REGRET_PILLS;
  const remTurns = Math.max(0, maxTurns - (roomView.myTurns?.length || 0));
  const remRegrets = Math.max(0, maxRegrets - (roomView.myRegrets?.length || 0));

  const turnModalConfig = React.useMemo(() => {
    if (!pendingTurnAction || !pendingCand) return null;
    if (pendingTurnAction.type === 'turn') {
      return {
        title: '确认「为TA转身」',
        intent: 'gold' as const,
        description: `确定要为「${pendingCand.name}」转身吗？`,
        subText: `本次操作将消耗 1 次转身机会（当前剩余 ${remTurns} 次 → 确认后剩余 ${Math.max(
          0,
          remTurns - 1
        )} 次），并实时同步给房间内所有面试官。`,
        confirmLabel: '确认转身',
        cancelLabel: '再想想'
      };
    }
    if (pendingTurnAction.type === 'regret_add') {
      return {
        title: '使用后悔药 · 补录转身',
        intent: 'gold' as const,
        description: `确定消耗 1 颗后悔药，为「${pendingCand.name}」补录转身吗？`,
        subText: `后悔药剩余 ${remRegrets} → ${Math.max(0, remRegrets - 1)} 颗；转身名额剩余 ${remTurns} → ${Math.max(
          0,
          remTurns - 1
        )} 个。`,
        confirmLabel: '确认补录转身',
        cancelLabel: '取消'
      };
    }
    return {
      title: '使用后悔药 · 取消转身',
      intent: 'danger' as const,
      description: `确定消耗 1 颗后悔药，取消对「${pendingCand.name}」的转身吗？`,
      subText: `后悔药剩余 ${remRegrets} → ${Math.max(
        0,
        remRegrets - 1
      )} 颗；取消后将返还 1 个转身名额（${remTurns} → ${remTurns + 1} 个）。`,
      confirmLabel: '确认取消转身',
      cancelLabel: '保留转身'
    };
  }, [pendingTurnAction, pendingCand, remTurns, remRegrets]);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      {/* Sticky Fluent 2 Acrylic Room Topbar */}
      <header
        className="fluent-acrylic"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 1000,
          borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
          padding: '10px 14px'
        }}
      >
        <div
          style={{
            maxWidth: 1320,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <Button
              appearance="subtle"
              icon={<ArrowLeft20Regular />}
              aria-label="退出房间"
              onClick={onLeaveRoom}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: '1.02rem',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {roomView.room.title}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyText(roomView.room.code);
                    notify.success(ok ? `已复制房间码：${roomView.room.code}` : `房间码：${roomView.room.code}`);
                  }}
                  style={{
                    border: `1px solid ${tokens.colorBrandStroke1}`,
                    background: tokens.colorBrandBackground2,
                    color: tokens.colorBrandForeground1,
                    borderRadius: 7,
                    padding: '2px 8px',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer'
                  }}
                >
                  {roomView.room.code}
                  <Copy16Regular style={{ fontSize: 13 }} />
                </button>
                {roomView.room.blindMode && (
                  <Badge appearance="tint" color="warning" size="small">
                    盲评中
                  </Badge>
                )}
                {roomView.room.status === 'closed' && (
                  <Badge appearance="tint" color="danger" size="small">
                    已结束
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3 }}>
                {posLabel}
                {roleLabel}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <Tooltip content="WebSocket 实时同步连接状态与往返延迟" relationship="description">
              <Badge
                appearance="tint"
                color={wsStatus === 'connected' ? 'success' : wsStatus === 'connecting' ? 'warning' : 'danger'}
                size="medium"
              >
                {wsStatus === 'connected'
                  ? rttMs != null
                    ? `实时 · ${rttMs}ms`
                    : '已同步'
                  : wsStatus === 'connecting'
                  ? '重连中'
                  : '离线'}
              </Badge>
            </Tooltip>

            <Button
              appearance="subtle"
              size="small"
              icon={themeMode === 'dark' ? <WeatherSunny20Regular /> : <WeatherMoon20Regular />}
              onClick={onToggleTheme}
              aria-label="切换明暗主题"
            />

            <Button
              appearance="secondary"
              size="small"
              icon={<People20Regular />}
              onClick={() => setPresenceOpen(true)}
            >
              {onlineCount}/{roomView.interviewers.length} 在线
            </Button>
          </div>
        </div>
      </header>

      {/* Top 4-Candidate Queue Bar */}
      <CandidateQueueBar
        roomView={roomView}
        selectedCandidateId={selectedCandidateId}
        windowStart={windowStart}
        myScale={myScale}
        onSelectCandidate={onSelectCandidate}
        onStepCandidate={onStepCandidate}
        onShiftWindow={onShiftWindow}
        onJumpActive={onJumpActiveCandidate}
        onOpenAllDrawer={() => setCandDrawerOpen(true)}
      />

      {/* Desktop Sidebar + Main Content Workspace */}
      <div
        className="room-main-pad"
        style={{
          width: '100%',
          maxWidth: 1320,
          margin: '0 auto',
          padding: '18px 16px 36px',
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          gap: 18
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 18,
            alignItems: 'flex-start'
          }}
        >
          {/* Desktop Left Sidebar */}
          <aside
            className="desktop-only"
            style={{
              width: 260,
              flexShrink: 0,
              position: 'sticky',
              top: 122,
              display: 'flex',
              flexDirection: 'column',
              gap: 14
            }}
          >
            <div className="fluent-surface-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.94rem' }}>房间概览</strong>
                <Badge appearance="tint" color="subtle" size="small">
                  {roomView.candidates.length} 人
                </Badge>
              </div>
              {roomView.interviewers.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3 }}>暂无面试官加入</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {roomView.interviewers.map((intv) => (
                    <div
                      key={intv.id}
                      onClick={() => setPresenceOpen(true)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: '0.84rem',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                        {intv.avatarUrl && (
                          <img
                            src={intv.avatarUrl}
                            alt=""
                            style={{ width: 24, height: 24, borderRadius: 6, objectFit: 'cover' }}
                          />
                        )}
                        <strong
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {intv.name}
                        </strong>
                      </span>
                      <Badge appearance="tint" color={intv.online ? 'success' : 'subtle'} size="small">
                        {intv.online ? '在线' : '离线'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="fluent-surface-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: '0.9rem' }}>本地存储状态</strong>
              <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3, lineHeight: 1.45 }}>
                {roomView.localSaveInfo?.lastSavedAt
                  ? `已自动保存于 ${formatTime(roomView.localSaveInfo.lastSavedAt)}`
                  : '提交打分或转身后自动保存到本地'}
              </div>
              <Button
                size="small"
                appearance="secondary"
                icon={<Save16Regular />}
                onClick={handleTriggerLocalSave}
                style={{ width: '100%' }}
              >
                立即本地归档
              </Button>
            </div>
          </aside>

          {/* Main Tab Area */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Desktop Fluent Tab Bar */}
            <nav
              className="desktop-only fluent-surface-card"
              aria-label="房间功能切换"
              style={{
                padding: 5,
                display: 'inline-flex',
                gap: 4,
                alignSelf: 'flex-start'
              }}
            >
              {navItems.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => onChangeTab(tab.key)}
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      border: 'none',
                      background: active ? tokens.colorBrandBackground2 : 'transparent',
                      padding: '8px 16px',
                      borderRadius: 9,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      fontWeight: active ? 700 : 600,
                      fontSize: '0.88rem',
                      color: active ? tokens.colorBrandForeground1 : tokens.colorNeutralForeground2,
                      cursor: 'pointer',
                      transition: 'background 160ms ease, color 160ms ease'
                    }}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Animated Tab Content */}
            <motion.div
              key={activeTab}
              variants={pageTransitionVariants}
              initial="initial"
              animate="animate"
            >
              {activeTab === 'score' && (
                <ScoringTab
                  roomView={roomView}
                  role={role}
                  interviewerId={interviewerId}
                  selectedCandidateId={selectedCandidateId}
                  myScale={myScale}
                  draft={currentDraft}
                  onUpdateDimension={handleUpdateDimension}
                  onUpdateComment={handleUpdateComment}
                  onSubmitScore={handleSubmitScore}
                  onOpenTurnConfirm={() => {
                    if (selectedCandidateId) {
                      setPendingTurnAction({ type: 'turn', candidateId: selectedCandidateId });
                    }
                  }}
                  onOpenAdminAttachDrawer={() => setAdminAttachOpen(true)}
                  onSetActiveCandidate={handleSetActiveCandidate}
                  onGoToRegretTab={() => onChangeTab('regret')}
                />
              )}

              {activeTab === 'leaderboard' && (
                <LeaderboardTab
                  roomView={roomView}
                  interviewerId={interviewerId}
                  onInspectEvaluation={(item, evaluation) => setDetailTarget({ item, evaluation })}
                />
              )}

              {activeTab === 'regret' && (
                <RegretTab
                  roomView={roomView}
                  role={role}
                  interviewerId={interviewerId}
                  myScale={myScale}
                  onRequestRegret={(candId, action) =>
                    setPendingTurnAction({
                      type: action === 'add' ? 'regret_add' : 'regret_cancel',
                      candidateId: candId
                    })
                  }
                />
              )}

              {activeTab === 'manage' && role === 'admin' && (
                <ManageTab
                  roomView={roomView}
                  adminToken={adminToken}
                  interviewerId={interviewerId}
                  onToggleBlindMode={handleToggleBlindMode}
                  onToggleRoomOpen={handleToggleRoomOpen}
                  onTriggerLocalSave={handleTriggerLocalSave}
                  onAddCandidates={handleAddCandidates}
                  onSetActiveCandidate={handleSetActiveCandidate}
                  onRequestDeleteCandidate={(id, name) => setPendingDeleteCand({ id, name })}
                />
              )}
            </motion.div>
          </div>
        </div>
      </div>

      {/* Mobile Safe-Area Bottom Navigation Bar */}
      <nav
        className="mobile-bottom-nav fluent-acrylic"
        aria-label="移动端底部导航"
        style={{
          borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
          alignItems: 'center',
          justifyContent: 'space-around',
          paddingLeft: 8,
          paddingRight: 8
        }}
      >
        {navItems.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onChangeTab(tab.key)}
              style={{
                position: 'relative',
                flex: 1,
                border: 'none',
                background: 'transparent',
                color: active ? tokens.colorBrandForeground1 : tokens.colorNeutralForeground3,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                padding: '6px 4px',
                fontSize: '0.72rem',
                fontWeight: active ? 700 : 500,
                cursor: 'pointer'
              }}
            >
              <span
                style={{
                  width: 44,
                  height: 28,
                  borderRadius: 999,
                  background: active ? tokens.colorBrandBackground2 : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'background 160ms ease'
                }}
              >
                {tab.icon}
              </span>
              <span>{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* ==================== TIER 2: CONTEXTUAL DRAWERS ==================== */}
      <PresenceDrawer
        open={presenceOpen}
        onClose={() => setPresenceOpen(false)}
        roomView={roomView}
      />

      <CandidateQueueDrawer
        open={candDrawerOpen}
        onClose={() => setCandDrawerOpen(false)}
        roomView={roomView}
        selectedCandidateId={selectedCandidateId}
        myScale={myScale}
        isAdmin={role === 'admin'}
        isScorer={Boolean(interviewerId)}
        onJumpCandidate={onJumpCandidateFromDrawer}
        onSetActiveCandidate={role === 'admin' ? handleSetActiveCandidate : undefined}
      />

      <EvaluationDetailDrawer
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        criteria={roomView.room.criteria}
        item={detailTarget?.item || null}
        evaluation={detailTarget?.evaluation || null}
      />

      <AdminJoinScorerDrawer
        open={adminAttachOpen}
        onClose={() => setAdminAttachOpen(false)}
        roomCode={roomView.room.code}
        onJoined={onAdminAttachedScorer}
      />

      {/* ==================== TIER 3: HIGH-PRIORITY MODALS ==================== */}
      {turnModalConfig && (
        <ConfirmDialog
          open={Boolean(pendingTurnAction)}
          onClose={() => setPendingTurnAction(null)}
          onConfirm={handleExecutePendingTurnOrRegret}
          intent={turnModalConfig.intent}
          title={turnModalConfig.title}
          description={turnModalConfig.description}
          subText={turnModalConfig.subText}
          confirmLabel={turnModalConfig.confirmLabel}
          cancelLabel={turnModalConfig.cancelLabel}
          loading={modalLoading}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteCand)}
        onClose={() => setPendingDeleteCand(null)}
        onConfirm={confirmDeleteCandidate}
        intent="danger"
        title="确认删除候选人"
        description={`确定删除候选人「${pendingDeleteCand?.name || ''}」吗？`}
        subText="该操作将同时清除该候选人关联的所有面试官评分与转身记录，且不可撤销。"
        confirmLabel="确认删除"
        loading={modalLoading}
      />

      <ConfirmDialog
        open={pendingCloseRoom}
        onClose={() => setPendingCloseRoom(false)}
        onConfirm={confirmCloseRoom}
        intent="warning"
        title="确认结束并锁定房间"
        description={`确定关闭房间「${roomView.room.title}」的打分通道吗？`}
        subText="关闭后将锁定全部面试官的打分、转身与后悔药操作，仅保留实时排行榜与报表导出。"
        confirmLabel="确认锁定房间"
        loading={modalLoading}
      />
    </div>
  );
};
