import React from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, Switch, Textarea, tokens } from '@fluentui/react-components';
import {
  Add16Regular,
  ArrowDownload16Regular,
  Copy16Regular,
  Delete16Regular,
  Link16Regular,
  Save16Regular,
  TargetArrow16Regular
} from '@fluentui/react-icons';
import type { RoomView } from '../../types';
import { buildExportUrl, copyText, formatTime } from '../../lib/api';
import { notify } from '../../components/overlays/ToastHost';
import { AnimatedNumber } from '../../components/common/AnimatedNumber';
import { staggerCard, staggerContainer } from '../../motion/variants';

export interface ManageTabProps {
  roomView: RoomView;
  adminToken?: string;
  interviewerId: string | null;
  onToggleBlindMode: (checked: boolean) => Promise<void>;
  onToggleRoomOpen: (open: boolean) => void;
  onTriggerLocalSave: () => Promise<void>;
  onAddCandidates: (lines: string[]) => Promise<void>;
  onSetActiveCandidate: (candId: string) => void;
  onRequestDeleteCandidate: (candId: string, candName: string) => void;
}

export const ManageTab: React.FC<ManageTabProps> = ({
  roomView,
  adminToken,
  interviewerId,
  onToggleBlindMode,
  onToggleRoomOpen,
  onTriggerLocalSave,
  onAddCandidates,
  onSetActiveCandidate,
  onRequestDeleteCandidate
}) => {
  const [candInput, setCandInput] = React.useState('');
  const [adding, setAdding] = React.useState(false);

  const r = roomView.room;
  const items = roomView.leaderboard || [];
  const scoredItems = items.filter((i) => i.averageScore != null);
  const topScore = scoredItems.length > 0 ? Math.max(...scoredItems.map((i) => i.averageScore ?? 0)) : null;
  const totalTurns = items.reduce((sum, i) => sum + (i.turnCount || 0), 0);
  const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(r.code)}`;

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = candInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      notify.warning('请输入候选人信息');
      return;
    }
    setAdding(true);
    try {
      await onAddCandidates(lines);
      setCandInput('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {/* 4 Admin-Only KPI Cards */}
      <div
        id="admin-stats-strip"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 12
        }}
      >
        <motion.div variants={staggerCard} className="fluent-surface-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>已出分候选人</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: tokens.colorBrandForeground1, marginTop: 4 }}>
            {scoredItems.length}/{items.length}
          </div>
        </motion.div>
        <motion.div variants={staggerCard} className="fluent-surface-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>当前最高均分</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#059669', marginTop: 4 }}>
            {topScore != null ? <AnimatedNumber value={topScore} decimals={1} /> : '--'}
          </div>
        </motion.div>
        <motion.div variants={staggerCard} className="fluent-surface-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>总转身次数</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#d97706', marginTop: 4 }}>
            <AnimatedNumber value={totalTurns} decimals={0} />
          </div>
        </motion.div>
        <motion.div variants={staggerCard} className="fluent-surface-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>本地归档时间</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 8 }}>
            {roomView.localSaveInfo?.lastSavedAt ? formatTime(roomView.localSaveInfo.lastSavedAt) : '待保存'}
          </div>
        </motion.div>
      </div>

      {/* Config & Export Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
          gap: 16
        }}
      >
        <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>房间配置与分享</h3>
            <Badge appearance="tint" color="brand" style={{ fontFamily: 'monospace' }}>
              {r.code}
            </Badge>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: tokens.colorNeutralBackground2,
              fontSize: '0.8rem',
              wordBreak: 'break-all',
              color: tokens.colorNeutralForeground2
            }}
          >
            {shareUrl}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button
              size="small"
              appearance="secondary"
              icon={<Copy16Regular />}
              onClick={async () => {
                const ok = await copyText(r.code);
                notify.success(ok ? `已复制房间码：${r.code}` : `房间码：${r.code}`);
              }}
            >
              复制房间码
            </Button>
            <Button
              size="small"
              appearance="primary"
              icon={<Link16Regular />}
              onClick={async () => {
                const ok = await copyText(shareUrl);
                notify.success(ok ? '已复制手机端邀请链接' : `链接：${shareUrl}`);
              }}
            >
              复制手机端邀请链接
            </Button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '10px 12px',
                borderRadius: 10,
                background: tokens.colorNeutralBackground2
              }}
            >
              <div>
                <strong style={{ fontSize: '0.88rem' }}>盲评模式</strong>
                <div style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3 }}>
                  提交本人评分前不可见他人评分与转身意向
                </div>
              </div>
              <Switch checked={Boolean(r.blindMode)} onChange={(_, d) => onToggleBlindMode(d.checked)} />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '10px 12px',
                borderRadius: 10,
                background: tokens.colorNeutralBackground2
              }}
            >
              <div>
                <strong style={{ fontSize: '0.88rem' }}>房间开放打分</strong>
                <div style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3 }}>
                  关闭后锁定全部评分与转身，仅保留排行与导出
                </div>
              </div>
              <Switch checked={r.status === 'open'} onChange={(_, d) => onToggleRoomOpen(d.checked)} />
            </div>
          </div>
        </motion.section>

        <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>本地保存与报表导出</h3>
            <Badge appearance="tint" color="success">
              本地持久化
            </Badge>
          </div>

          <div style={{ fontSize: '0.82rem', color: tokens.colorNeutralForeground3 }}>
            {roomView.localSaveInfo?.lastSavedAt
              ? `最近本地保存时间：${new Date(roomView.localSaveInfo.lastSavedAt).toLocaleString('zh-CN')}`
              : '提交打分或转身后会自动保存至本地 data/records/ 目录，也可手动立即归档。'}
          </div>

          {roomView.localSaveInfo?.lastSavedFiles && roomView.localSaveInfo.lastSavedFiles.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {roomView.localSaveInfo.lastSavedFiles.map((f) => (
                <div
                  key={f}
                  style={{
                    fontSize: '0.76rem',
                    fontFamily: 'monospace',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: tokens.colorNeutralBackground2,
                    color: tokens.colorNeutralForeground2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {f}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto' }}>
            <Button size="small" appearance="primary" icon={<Save16Regular />} onClick={onTriggerLocalSave}>
              立即保存到本地归档
            </Button>
            <Button
              size="small"
              appearance="secondary"
              icon={<ArrowDownload16Regular />}
              onClick={() =>
                window.open(buildExportUrl(r.code, 'csv', { token: adminToken, interviewerId }), '_blank')
              }
            >
              下载 CSV 报表
            </Button>
            <Button
              size="small"
              appearance="secondary"
              icon={<ArrowDownload16Regular />}
              onClick={() =>
                window.open(buildExportUrl(r.code, 'json', { token: adminToken, interviewerId }), '_blank')
              }
            >
              下载 JSON 数据
            </Button>
          </div>
        </motion.section>
      </div>

      {/* Candidate Management */}
      <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>候选人管理</h3>

        <form onSubmit={handleAddSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Textarea
            rows={2}
            value={candInput}
            placeholder="支持批量添加，每行一位：姓名 | 应聘岗位 | 备注（如：李雷 | 后端工程师 | 5年Go经验）"
            onChange={(_, d) => setCandInput(d.value)}
          />
          <div>
            <Button type="submit" size="small" appearance="primary" icon={<Add16Regular />} disabled={adding}>
              添加候选人
            </Button>
          </div>
        </form>

        {roomView.candidates.length === 0 ? (
          <div style={{ fontSize: '0.84rem', color: tokens.colorNeutralForeground3 }}>暂无候选人</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {roomView.candidates.map((c) => {
              const isActive = c.id === r.activeCandidateId;
              return (
                <div
                  key={c.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: tokens.colorNeutralBackground2,
                    border: `1px solid ${isActive ? tokens.colorBrandStroke1 : tokens.colorNeutralStroke2}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong>{c.name}</strong>
                      {isActive && (
                        <Badge appearance="tint" color="brand" size="small">
                          当前面试
                        </Badge>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
                      {[c.role, c.resumeNote].filter(Boolean).join(' · ') || '暂无备注'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    {!isActive && (
                      <Button
                        size="small"
                        appearance="secondary"
                        icon={<TargetArrow16Regular />}
                        onClick={() => onSetActiveCandidate(c.id)}
                      >
                        设为当前
                      </Button>
                    )}
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<Delete16Regular style={{ color: '#e11d48' }} />}
                      onClick={() => onRequestDeleteCandidate(c.id, c.name)}
                    >
                      删除
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>
    </motion.div>
  );
};
