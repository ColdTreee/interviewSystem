import React from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { FluentProvider } from '@fluentui/react-components';
import type {
  AdminAuth,
  AppView,
  Interviewer,
  RoomTab,
  RoomView,
  ScoreScale,
  ThemeMode,
  WsMessage,
  WsStatus
} from './types';
import {
  addRecentRoom,
  apiRequest,
  clearAdminAuth,
  formatTime,
  getAdminAuth,
  getRoomInterviewerId,
  getSavedTheme,
  saveProfile,
  saveRoomInterviewerId,
  saveTheme,
  setAdminAuth
} from './lib/api';
import { RealtimeClient } from './lib/wsClient';
import { fluentDarkTheme, fluentLightTheme } from './theme/fluentTheme';
import { ToastHost, notify } from './components/overlays/ToastHost';
import { LandingView } from './views/LandingView';
import { AdminConsoleView } from './views/AdminConsoleView';
import { RoomWorkspaceView } from './views/RoomWorkspaceView';
import { pageTransitionVariants } from './motion/variants';

export const App: React.FC = () => {
  const [themeMode, setThemeMode] = React.useState<ThemeMode>(() => getSavedTheme());
  const [view, setView] = React.useState<AppView>('landing');
  const [admin, setAdmin] = React.useState<AdminAuth | null>(() => getAdminAuth());

  const [roomCode, setRoomCode] = React.useState<string | null>(null);
  const [role, setRole] = React.useState<'admin' | 'interviewer'>('interviewer');
  const [interviewerId, setInterviewerId] = React.useState<string | null>(null);
  const [roomView, setRoomView] = React.useState<RoomView | null>(null);
  const [activeTab, setActiveTab] = React.useState<RoomTab>('score');
  const [selectedCandidateId, setSelectedCandidateId] = React.useState<string | null>(null);
  const [windowStart, setWindowStart] = React.useState(0);
  const [wsStatus, setWsStatus] = React.useState<WsStatus>('offline');
  const [rttMs, setRttMs] = React.useState<number | null>(null);

  const lastActiveCandRef = React.useRef<string | null>(null);
  const interviewerIdRef = React.useRef<string | null>(null);
  const roomViewRef = React.useRef<RoomView | null>(null);
  const roleRef = React.useRef<'admin' | 'interviewer'>('interviewer');
  const adminRef = React.useRef<AdminAuth | null>(admin);

  interviewerIdRef.current = interviewerId;
  roomViewRef.current = roomView;
  roleRef.current = role;
  adminRef.current = admin;

  const initialRoomCode = React.useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase().slice(0, 6);
  }, []);

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [view, activeTab]);

  // Sync theme attribute to <html> for CSS custom properties
  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeMode);
    saveTheme(themeMode);
  }, [themeMode]);

  // Verify existing admin session on startup
  React.useEffect(() => {
    if (!admin?.token) return;
    apiRequest<{ username: string }>('/api/admin/me')
      .then((me) => setAdmin((prev) => (prev ? { token: prev.token, username: me.username } : null)))
      .catch(() => {
        clearAdminAuth();
        setAdmin(null);
      });
  }, []);

  const applyRoomView = React.useCallback((nextView: RoomView) => {
    setRoomView(nextView);
    const candidates = nextView.candidates || [];
    const activeId = nextView.room.activeCandidateId;
    const activeIdx = candidates.findIndex((c) => c.id === activeId);

    if (lastActiveCandRef.current !== activeId) {
      setWindowStart(activeIdx >= 0 ? activeIdx : 0);
      setSelectedCandidateId(activeId || candidates[0]?.id || null);
      lastActiveCandRef.current = activeId;
    } else {
      setSelectedCandidateId((prev) => {
        if (prev && candidates.some((c) => c.id === prev)) return prev;
        return activeId || candidates[0]?.id || null;
      });
    }
    setWindowStart((prev) => Math.max(0, Math.min(prev, Math.max(0, candidates.length - 1))));
  }, []);

  const realtimeRef = React.useRef<RealtimeClient | null>(null);

  const leaveRoom = React.useCallback(() => {
    realtimeRef.current?.disconnect();
    setRoomCode(null);
    setRoomView(null);
    setInterviewerId(null);
    setSelectedCandidateId(null);
    setWindowStart(0);
    lastActiveCandRef.current = null;
    if (roleRef.current === 'admin' && adminRef.current?.token) {
      setView('admin');
    } else {
      setView('landing');
    }
  }, []);

  React.useEffect(() => {
    const client = new RealtimeClient({
      onStatusChange: setWsStatus,
      onLatency: setRttMs,
      onMessage: (msg: WsMessage) => {
        if (!msg?.type) return;

        if (msg.type === 'room_state' && msg.payload) {
          applyRoomView(msg.payload);
          return;
        }

        if (msg.type === 'presence_update' && msg.payload) {
          setRoomView((prev) =>
            prev ? { ...prev, interviewers: msg.payload.interviewers } : prev
          );
          return;
        }

        if (msg.type === 'score_event' && msg.payload) {
          const p = msg.payload;
          if (p.interviewerId === interviewerIdRef.current) return;
          if (p.status === 'submitted') {
            if (p.masked) {
              notify.info(`${p.interviewerName} 已完成对「${p.candidateName}」的打分（盲评隐藏）`);
            } else {
              notify.success(`${p.interviewerName} 提交「${p.candidateName}」评分：${p.weightedTotal}分`);
            }
          }
          return;
        }

        if (msg.type === 'turn_around_event' && msg.payload) {
          const p = msg.payload;
          if (p.interviewerId === interviewerIdRef.current) return;
          if (p.masked) {
            notify.info(`${p.interviewerName} 对「${p.candidateName}」做出了意向选择（盲评隐藏）`);
          } else {
            notify.turnAround(`★ ${p.interviewerName} 为「${p.candidateName}」转身！`);
          }
          return;
        }

        if (msg.type === 'regret_event' && msg.payload) {
          const p = msg.payload;
          if (p.interviewerId === interviewerIdRef.current) return;
          if (p.masked) {
            notify.info(`${p.interviewerName} 使用了后悔药（盲评隐藏）`);
          } else {
            const verb = p.action === 'add' ? '补录了转身' : '取消了转身';
            notify.info(`💊 ${p.interviewerName} 对「${p.candidateName}」${verb}`);
          }
          return;
        }

        if (msg.type === 'active_candidate_changed' && msg.payload) {
          const cand = roomViewRef.current?.candidates.find((c) => c.id === msg.payload.candidateId);
          if (cand) {
            notify.info(`管理员已切换当前面试候选人为「${cand.name}」`, {
              action: {
                label: '立即定位',
                onClick: () => {
                  const idx = (roomViewRef.current?.candidates || []).findIndex(
                    (c) => c.id === cand.id
                  );
                  if (idx >= 0) setWindowStart(idx);
                  setSelectedCandidateId(cand.id);
                  setActiveTab('score');
                }
              }
            });
          }
          return;
        }

        if (msg.type === 'local_saved' && msg.payload) {
          notify.success(`面试数据已归档至本地（${formatTime(msg.payload.savedAt)}）`);
          return;
        }

        if (msg.type === 'room_deleted') {
          notify.error(msg.message || '房间已被管理员删除');
          leaveRoom();
          return;
        }

        if (msg.type === 'error') {
          notify.error(msg.message || '同步发生错误');
        }
      }
    });
    realtimeRef.current = client;
    return () => client.destroy();
  }, [applyRoomView, leaveRoom]);

  const handleJoinInterviewer = async ({
    code,
    name,
    title,
    avatar,
    scoreScale
  }: {
    code: string;
    name: string;
    title: string;
    avatar: string | null;
    scoreScale: ScoreScale;
  }) => {
    const res = await apiRequest<{
      interviewer: Interviewer;
      isReturning: boolean;
      view: RoomView;
    }>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: { name, title, avatar, scoreScale }
    });

    saveProfile(res.interviewer.name, res.interviewer.title || title, res.interviewer.scoreScale || scoreScale);
    saveRoomInterviewerId(code, res.interviewer.id);
    addRecentRoom({ code, title: res.view.room.title });

    setRoomCode(code);
    setRole('interviewer');
    setInterviewerId(res.interviewer.id);
    lastActiveCandRef.current = null;
    applyRoomView(res.view);
    setActiveTab('score');
    setView('room');

    realtimeRef.current?.connect({
      room: code,
      role: 'interviewer',
      interviewerId: res.interviewer.id
    });

    if (res.isReturning) {
      notify.success(`欢迎回来，${res.interviewer.name}！`, {
        description: '已直连原账号并同步历史评分与转身记录'
      });
    } else {
      notify.success('已加入面试房间');
    }
  };

  const handleEnterRoomAsAdmin = async (code: string) => {
    const existingId = getRoomInterviewerId(code);
    const qs = existingId ? `?role=admin&interviewerId=${encodeURIComponent(existingId)}` : '?role=admin';
    try {
      const res = await apiRequest<{ view: RoomView }>(`/api/rooms/${encodeURIComponent(code)}${qs}`);
      const validScorerId = res.view.interviewers.some((i) => i.id === existingId) ? existingId : null;

      setRoomCode(code);
      setRole('admin');
      setInterviewerId(validScorerId);
      lastActiveCandRef.current = null;
      applyRoomView(res.view);
      setActiveTab(validScorerId ? 'score' : 'leaderboard');
      setView('room');

      realtimeRef.current?.connect({
        room: code,
        role: 'admin',
        token: admin?.token,
        interviewerId: validScorerId
      });
    } catch (err: any) {
      notify.error(err?.message || '进入房间失败');
    }
  };

  const handleAdminLogin = async (username: string, password: string) => {
    const res = await apiRequest<{ token: string; username: string }>('/api/admin/login', {
      method: 'POST',
      body: { username, password }
    });
    setAdminAuth(res.token, res.username);
    setAdmin({ token: res.token, username: res.username });
    setView('admin');
    notify.success('管理员登录成功');
  };

  const handleAdminLogout = () => {
    clearAdminAuth();
    setAdmin(null);
    setView('landing');
    notify.info('已退出管理员登录');
  };

  const handleSelectCandidate = (candId: string) => {
    setSelectedCandidateId(candId);
    realtimeRef.current?.send({ type: 'presence', viewingCandidateId: candId, isScoring: false });
  };

  const handleStepCandidate = (delta: number) => {
    const candidates = roomView?.candidates || [];
    if (candidates.length === 0) return;
    const curIdx = candidates.findIndex((c) => c.id === selectedCandidateId);
    const baseIdx = curIdx >= 0 ? curIdx : windowStart;
    const nextIdx = Math.max(0, Math.min(candidates.length - 1, baseIdx + delta));
    const nextCand = candidates[nextIdx];
    if (!nextCand) return;
    if (nextIdx < windowStart) setWindowStart(nextIdx);
    else if (nextIdx >= windowStart + 4) setWindowStart(nextIdx - 3);
    handleSelectCandidate(nextCand.id);
  };

  const handleShiftWindow = (delta: number) => {
    const len = roomView?.candidates.length || 0;
    if (len === 0) return;
    setWindowStart((prev) => Math.max(0, Math.min(len - 1, prev + delta)));
  };

  const handleJumpCandidateFromDrawer = (candId: string) => {
    const idx = (roomView?.candidates || []).findIndex((c) => c.id === candId);
    if (idx >= 0) setWindowStart(idx);
    handleSelectCandidate(candId);
  };

  const handleJumpActiveCandidate = () => {
    const activeId = roomView?.room.activeCandidateId;
    const idx = (roomView?.candidates || []).findIndex((c) => c.id === activeId);
    if (idx >= 0 && activeId) {
      setWindowStart(idx);
      handleSelectCandidate(activeId);
    }
  };

  const handleAdminAttachedScorer = (interviewer: Interviewer, nextView: RoomView) => {
    if (!roomCode) return;
    saveRoomInterviewerId(roomCode, interviewer.id);
    setInterviewerId(interviewer.id);
    applyRoomView(nextView);
    realtimeRef.current?.connect({
      room: roomCode,
      role: 'admin',
      token: admin?.token,
      interviewerId: interviewer.id
    });
  };

  const toggleTheme = () => setThemeMode((m) => (m === 'light' ? 'dark' : 'light'));

  return (
    <MotionConfig reducedMotion="user">
      <FluentProvider theme={themeMode === 'dark' ? fluentDarkTheme : fluentLightTheme}>
        <div className="app-root-shell">
          <ToastHost themeMode={themeMode} />

          {view === 'landing' && (
            <motion.div
              key="view-landing"
              variants={pageTransitionVariants}
              initial="initial"
              animate="animate"
              style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
            >
              <LandingView
                initialRoomCode={initialRoomCode}
                admin={admin}
                themeMode={themeMode}
                onToggleTheme={toggleTheme}
                onJoinInterviewer={handleJoinInterviewer}
                onAdminLogin={handleAdminLogin}
                onEnterAdminConsole={() => setView('admin')}
                onAdminLogout={handleAdminLogout}
              />
            </motion.div>
          )}

          {view === 'admin' && admin && (
            <motion.div
              key="view-admin"
              variants={pageTransitionVariants}
              initial="initial"
              animate="animate"
              style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
            >
              <AdminConsoleView
                admin={admin}
                themeMode={themeMode}
                onToggleTheme={toggleTheme}
                onBackLanding={() => setView('landing')}
                onLogout={handleAdminLogout}
                onEnterRoom={handleEnterRoomAsAdmin}
                onSessionExpired={() => {
                  clearAdminAuth();
                  setAdmin(null);
                  setView('landing');
                }}
              />
            </motion.div>
          )}

          {view === 'room' && roomView && (
            <motion.div
              key={`view-room-${roomView.room.code}`}
              variants={pageTransitionVariants}
              initial="initial"
              animate="animate"
              style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
            >
              <RoomWorkspaceView
                roomView={roomView}
                role={role}
                adminToken={admin?.token}
                interviewerId={interviewerId}
                wsStatus={wsStatus}
                rttMs={rttMs}
                themeMode={themeMode}
                activeTab={activeTab}
                selectedCandidateId={selectedCandidateId}
                windowStart={windowStart}
                onChangeTab={setActiveTab}
                onSelectCandidate={handleSelectCandidate}
                onShiftWindow={handleShiftWindow}
                onStepCandidate={handleStepCandidate}
                onJumpCandidateFromDrawer={handleJumpCandidateFromDrawer}
                onJumpActiveCandidate={handleJumpActiveCandidate}
                onToggleTheme={toggleTheme}
                onLeaveRoom={leaveRoom}
                onApplyRoomView={applyRoomView}
                onSendWs={(payload) => realtimeRef.current?.send(payload) ?? false}
                onAdminAttachedScorer={handleAdminAttachedScorer}
              />
            </motion.div>
          )}
        </div>
      </FluentProvider>
    </MotionConfig>
  );
};

export default App;
