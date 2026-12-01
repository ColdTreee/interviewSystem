import React from 'react';
import { motion } from 'framer-motion';
import {
  Badge,
  Button,
  Input,
  Spinner,
  tokens
} from '@fluentui/react-components';
import {
  Add20Regular,
  ArrowLeft20Regular,
  ArrowSync20Regular,
  Copy16Regular,
  Delete16Regular,
  Key20Regular,
  Link16Regular,
  LockClosed16Regular,
  LockOpen16Regular,
  Search20Regular,
  SignOut20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular
} from '@fluentui/react-icons';
import type { AdminAuth, RoomSummary, ThemeMode } from '../types';
import { apiRequest, copyText, formatTime } from '../lib/api';
import { notify } from '../components/overlays/ToastHost';
import { ConfirmDialog } from '../components/overlays/ConfirmDialog';
import { SegmentedSwitch } from '../components/common/SegmentedSwitch';
import { AnimatedNumber } from '../components/common/AnimatedNumber';
import { CreateRoomDrawer } from '../drawers/CreateRoomDrawer';
import { ChangePasswordModal } from '../modals/ChangePasswordModal';
import { staggerCard, staggerContainer } from '../motion/variants';

export interface AdminConsoleViewProps {
  admin: AdminAuth;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onBackLanding: () => void;
  onLogout: () => void;
  onEnterRoom: (code: string) => void;
  onSessionExpired: () => void;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  admin,
  themeMode,
  onToggleTheme,
  onBackLanding,
  onLogout,
  onEnterRoom,
  onSessionExpired
}) => {
  const [rooms, setRooms] = React.useState<RoomSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'open' | 'closed'>('all');
  const [searchQuery, setSearchQuery] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [pwdOpen, setPwdOpen] = React.useState(false);
  const [pendingDeleteCode, setPendingDeleteCode] = React.useState<string | null>(null);
  const [pendingCloseRoom, setPendingCloseRoom] = React.useState<RoomSummary | null>(null);
  const [actionLoading, setActionLoading] = React.useState(false);

  const loadRooms = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ rooms: RoomSummary[] }>('/api/admin/rooms');
      setRooms(data.rooms || []);
    } catch (err: any) {
      if (err?.status === 401) {
        notify.error('管理员登录已过期，请重新登录');
        onSessionExpired();
        return;
      }
      notify.error(err?.message || '加载房间列表失败');
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  React.useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const filteredRooms = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        (r.position || '').toLowerCase().includes(q)
      );
    });
  }, [rooms, statusFilter, searchQuery]);

  const kpis = React.useMemo(() => {
    const openCount = rooms.filter((r) => r.status === 'open').length;
    const totalCandidates = rooms.reduce((s, r) => s + (r.candidateCount || 0), 0);
    const totalScores = rooms.reduce((s, r) => s + (r.submittedScoreCount || 0), 0);
    return { total: rooms.length, openCount, totalCandidates, totalScores };
  }, [rooms]);

  const handleToggleStatus = async (room: RoomSummary) => {
    if (room.status === 'open') {
      setPendingCloseRoom(room);
      return;
    }
    try {
      await apiRequest(`/api/admin/rooms/${encodeURIComponent(room.code)}`, {
        method: 'PATCH',
        body: { status: 'open' }
      });
      notify.success(`已重新开启房间 ${room.code}`);
      await loadRooms();
    } catch (err: any) {
      notify.error(err?.message || '操作失败');
    }
  };

  const confirmCloseRoom = async () => {
    if (!pendingCloseRoom) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/admin/rooms/${encodeURIComponent(pendingCloseRoom.code)}`, {
        method: 'PATCH',
        body: { status: 'closed' }
      });
      notify.info(`已结束并锁定房间 ${pendingCloseRoom.code} 的评分`);
      setPendingCloseRoom(null);
      await loadRooms();
    } catch (err: any) {
      notify.error(err?.message || '操作失败');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmDeleteRoom = async () => {
    if (!pendingDeleteCode) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/admin/rooms/${encodeURIComponent(pendingDeleteCode)}`, {
        method: 'DELETE'
      });
      notify.info(`房间 ${pendingDeleteCode} 已删除`);
      setPendingDeleteCode(null);
      await loadRooms();
    } catch (err: any) {
      notify.error(err?.message || '删除失败');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      {/* Fluent Acrylic Sticky Topbar */}
      <header
        className="fluent-acrylic"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 1000,
          borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
          padding: '12px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Button appearance="subtle" icon={<ArrowLeft20Regular />} aria-label="返回首页" onClick={onBackLanding} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.2 }}>管理员控制台</div>
            <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>
              当前账号：{admin.username}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button
            appearance="subtle"
            size="small"
            icon={themeMode === 'dark' ? <WeatherSunny20Regular /> : <WeatherMoon20Regular />}
            onClick={onToggleTheme}
            aria-label="切换明暗主题"
          />
          <Button appearance="subtle" size="small" icon={<Key20Regular />} onClick={() => setPwdOpen(true)}>
            改密
          </Button>
          <Button appearance="subtle" size="small" icon={<SignOut20Regular />} onClick={onLogout}>
            退出
          </Button>
          <Button appearance="primary" size="small" icon={<Add20Regular />} onClick={() => setCreateOpen(true)}>
            创建房间
          </Button>
        </div>
      </header>

      <main style={{ width: '100%', maxWidth: 1160, margin: '0 auto', padding: '22px 18px 40px', flex: 1 }}>
        {/* Staggered KPI Summary Strip */}
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12,
            marginBottom: 22
          }}
        >
          {[
            { label: '全部面试房间', val: kpis.total, color: tokens.colorBrandForeground1 },
            { label: '进行中场次', val: kpis.openCount, color: '#059669' },
            { label: '累计候选人', val: kpis.totalCandidates, color: '#4f46e5' },
            { label: '已提交评分', val: kpis.totalScores, color: '#d97706' }
          ].map((item) => (
            <motion.div
              key={item.label}
              variants={staggerCard}
              className="fluent-surface-card"
              style={{ padding: '14px 16px' }}
            >
              <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>{item.label}</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: item.color, marginTop: 4 }}>
                <AnimatedNumber value={item.val} decimals={0} />
              </div>
            </motion.div>
          ))}
        </motion.div>

        {/* Toolbar: Search + Filter + Refresh */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 18
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1, minWidth: 240 }}>
            <Input
              value={searchQuery}
              placeholder="搜索场次名称、岗位或房间码..."
              contentBefore={<Search20Regular />}
              onChange={(_, d) => setSearchQuery(d.value)}
              style={{ minWidth: 220, flex: '1 1 220px', maxWidth: 320 }}
            />
            <div style={{ width: 240 }}>
              <SegmentedSwitch<'all' | 'open' | 'closed'>
                layoutId="admin-room-filter"
                size="sm"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'open', label: '进行中' },
                  { value: 'closed', label: '已结束' }
                ]}
              />
            </div>
          </div>

          <Button
            appearance="secondary"
            size="small"
            icon={<ArrowSync20Regular />}
            onClick={loadRooms}
            disabled={loading}
          >
            刷新列表
          </Button>
        </div>

        {/* Rooms Grid */}
        {loading ? (
          <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
            <Spinner label="正在加载面试房间..." />
          </div>
        ) : filteredRooms.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="fluent-surface-card"
            style={{ padding: '44px 20px', textAlign: 'center' }}
          >
            <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
              {rooms.length === 0 ? '暂无面试房间' : '没有匹配的面试房间'}
            </h3>
            <p style={{ color: tokens.colorNeutralForeground3, margin: '8px 0 18px', fontSize: '0.88rem' }}>
              {rooms.length === 0
                ? '点击右上角「创建房间」生成 6 位配对房间码，邀请面试官协同打分。'
                : '尝试调整筛选条件或清空搜索关键词。'}
            </p>
            {rooms.length === 0 && (
              <Button appearance="primary" icon={<Add20Regular />} onClick={() => setCreateOpen(true)}>
                立即创建首个房间
              </Button>
            )}
          </motion.div>
        ) : (
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="show"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
              gap: 16
            }}
          >
            {filteredRooms.map((r) => (
              <motion.article
                key={r.code}
                layout="position"
                variants={staggerCard}
                whileHover={{ y: -3 }}
                className="fluent-surface-card"
                style={{
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, wordBreak: 'break-word' }}>
                      {r.title}
                    </h3>
                    <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
                      {r.position || '未指定岗位'}
                    </div>
                  </div>
                  <button
                    type="button"
                    title="点击复制房间码"
                    onClick={async () => {
                      const ok = await copyText(r.code);
                      notify.success(ok ? `已复制房间码：${r.code}` : `房间码：${r.code}`);
                    }}
                    style={{
                      border: `1px solid ${tokens.colorBrandStroke1}`,
                      background: tokens.colorBrandBackground2,
                      color: tokens.colorBrandForeground1,
                      borderRadius: 8,
                      padding: '4px 10px',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      fontWeight: 800,
                      fontSize: '0.92rem',
                      letterSpacing: '0.1em',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  >
                    {r.code}
                    <Copy16Regular />
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <Badge appearance="tint" color={r.status === 'open' ? 'success' : 'danger'}>
                    {r.status === 'open' ? '进行中' : '已结束'}
                  </Badge>
                  {r.blindMode && (
                    <Badge appearance="tint" color="warning">
                      盲评保护
                    </Badge>
                  )}
                  {r.lastSavedAt && (
                    <Badge appearance="tint" color="subtle">
                      本地已存 {formatTime(r.lastSavedAt)}
                    </Badge>
                  )}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: tokens.colorNeutralBackground2
                  }}
                >
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>{r.candidateCount}</div>
                    <div style={{ fontSize: '0.74rem', color: tokens.colorNeutralForeground3 }}>候选人</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>{r.interviewerCount}</div>
                    <div style={{ fontSize: '0.74rem', color: tokens.colorNeutralForeground3 }}>面试官</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>{r.submittedScoreCount}</div>
                    <div style={{ fontSize: '0.74rem', color: tokens.colorNeutralForeground3 }}>已评份数</div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto' }}>
                  <Button appearance="primary" size="small" onClick={() => onEnterRoom(r.code)}>
                    进入管理
                  </Button>
                  <Button
                    appearance="secondary"
                    size="small"
                    icon={<Link16Regular />}
                    onClick={async () => {
                      const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(r.code)}`;
                      const ok = await copyText(shareUrl);
                      notify.success(ok ? `已复制邀请链接（房间码 ${r.code}）` : `请手动分享：${r.code}`);
                    }}
                  >
                    邀请链接
                  </Button>
                  <Button
                    appearance="secondary"
                    size="small"
                    icon={r.status === 'open' ? <LockClosed16Regular /> : <LockOpen16Regular />}
                    onClick={() => handleToggleStatus(r)}
                  >
                    {r.status === 'open' ? '结束面试' : '重新开启'}
                  </Button>
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<Delete16Regular style={{ color: '#e11d48' }} />}
                    onClick={() => setPendingDeleteCode(r.code)}
                  >
                    删除
                  </Button>
                </div>
              </motion.article>
            ))}
          </motion.div>
        )}
      </main>

      {/* Tier 2 Drawer: Create Room */}
      <CreateRoomDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(code) => onEnterRoom(code)}
      />

      {/* Tier 3 Modal: Change Admin Password */}
      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />

      {/* Tier 3 Modal: Confirm Close Room */}
      <ConfirmDialog
        open={Boolean(pendingCloseRoom)}
        onClose={() => setPendingCloseRoom(null)}
        onConfirm={confirmCloseRoom}
        intent="warning"
        title="确认结束并锁定面试"
        description={`确定结束房间「${pendingCloseRoom?.title || ''}」(${pendingCloseRoom?.code || ''}) 吗？`}
        subText="结束后将锁定全部面试官的打分、转身与后悔药操作，仅保留排行榜查看与报表导出（后续可随时重新开启）。"
        confirmLabel="确认结束面试"
        loading={actionLoading}
      />

      {/* Tier 3 Modal: Danger Confirm Delete Room */}
      <ConfirmDialog
        open={Boolean(pendingDeleteCode)}
        onClose={() => setPendingDeleteCode(null)}
        onConfirm={confirmDeleteRoom}
        intent="danger"
        title="确认删除面试房间"
        description={`确定永久删除房间 ${pendingDeleteCode || ''} 吗？`}
        subText="该操作不可撤销，房间内所有候选人、评分、转身记录与实时连接将一并移除。"
        confirmLabel="永久删除房间"
        loading={actionLoading}
      />
    </div>
  );
};
