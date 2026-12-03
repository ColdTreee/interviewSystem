import React from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, Switch, Textarea, tokens } from '@fluentui/react-components';
import {
  Add16Regular,
  ArrowDownload16Regular,
  ArrowUpload16Regular,
  Clock16Regular,
  ContactCard16Regular,
  Copy16Regular,
  Delete16Regular,
  Link16Regular,
  Save16Regular,
  TargetArrow16Regular
} from '@fluentui/react-icons';
import type { CandidateInput, RoomView } from '../../types';
import { buildExportUrl, copyText, formatDateTime, formatTime } from '../../lib/api';
import {
  decodeSpreadsheetFile,
  isStructuredCandidateSheet,
  parseCandidateSheet
} from '../../lib/candidateSheet';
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
  onAddCandidates: (payload: { candidates: Array<string | CandidateInput>; mergeExisting?: boolean }) => Promise<void>;
  onSetActiveCandidate: (candId: string) => void;
  onInspectCandidate: (candId: string) => void;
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
  onInspectCandidate,
  onRequestDeleteCandidate
}) => {
  const [candInput, setCandInput] = React.useState('');
  const [dedupeByName, setDedupeByName] = React.useState(true);
  const [importedFileName, setImportedFileName] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const r = roomView.room;
  const items = roomView.leaderboard || [];
  const scoredItems = items.filter((i) => i.averageScore != null);
  const topScore = scoredItems.length > 0 ? Math.max(...scoredItems.map((i) => i.averageScore ?? 0)) : null;
  const totalTurns = items.reduce((sum, i) => sum + (i.turnCount || 0), 0);
  const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(r.code)}`;
  const adminTurnLogs = roomView.adminTurnLogs || [];

  const parsedSheet = React.useMemo(() => {
    if (!candInput.trim()) return null;
    if (!isStructuredCandidateSheet(candInput)) return null;
    return parseCandidateSheet(candInput, { dedupeByName });
  }, [candInput, dedupeByName]);

  const handleUploadSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const text = decodeSpreadsheetFile(buf);
      setCandInput(text);
      setImportedFileName(file.name);
      if (isStructuredCandidateSheet(text)) {
        const res = parseCandidateSheet(text, { dedupeByName });
        notify.success(`已解析信息表「${file.name}」，识别 ${res.candidates.length} 位应聘者`);
      } else {
        notify.info(`已载入文件「${file.name}」`);
      }
    } catch {
      notify.error('读取信息表文件失败，请确认文件为 CSV/TSV 格式');
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidates: Array<string | CandidateInput> = parsedSheet
      ? parsedSheet.candidates
      : candInput
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
    if (candidates.length === 0) {
      notify.warning('请输入候选人信息或导入信息表');
      return;
    }
    setAdding(true);
    try {
      await onAddCandidates({ candidates, mergeExisting: Boolean(parsedSheet) });
      setCandInput('');
      setImportedFileName(null);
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

      {/* Admin-Only Turn-Around Timestamp Records */}
      <motion.section
        variants={staggerCard}
        className="fluent-surface-card"
        style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Clock16Regular style={{ color: tokens.colorBrandForeground1 }} />
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>评委转身时间记录</h3>
          </div>
          <Badge appearance="tint" color="brand">
            仅管理员可见
          </Badge>
        </div>
        <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3 }}>
          自动记录每位评委点击「为TA转身」或通过后悔药补录转身的精确时间，打分页与排行榜均不向评委展示。
        </div>

        {adminTurnLogs.length === 0 ? (
          <div style={{ fontSize: '0.84rem', color: tokens.colorNeutralForeground3 }}>暂无评委转身记录</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {adminTurnLogs.map((log) => (
              <div
                key={`${log.candidateId}-${log.interviewerId}-${log.turnedAt || ''}`}
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: tokens.colorNeutralBackground2,
                  border: `1px solid ${tokens.colorNeutralStroke2}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                  {log.interviewerAvatarUrl && (
                    <img
                      src={log.interviewerAvatarUrl}
                      alt=""
                      style={{ width: 24, height: 24, borderRadius: 6, objectFit: 'cover' }}
                    />
                  )}
                  <strong style={{ fontSize: '0.9rem' }}>{log.interviewerName}</strong>
                  {log.interviewerTitle && (
                    <span style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3 }}>
                      ({log.interviewerTitle})
                    </span>
                  )}
                  <Badge
                    appearance="tint"
                    color="warning"
                    size="small"
                    style={{ background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)' }}
                  >
                    {log.viaRegret ? '💊 后悔药补录' : '★ 现场转身'}
                  </Badge>
                  <span style={{ fontSize: '0.86rem' }}>
                    为 <strong>{log.candidateName}</strong> 转身
                  </span>
                </div>

                <span
                  className="score-num"
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: tokens.colorNeutralForeground2,
                    flexShrink: 0
                  }}
                >
                  {formatDateTime(log.turnedAt) || '--'}
                </span>
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {/* Candidate Management & Sheet Import */}
      <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>候选人管理</h3>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/plain"
              style={{ display: 'none' }}
              onChange={handleUploadSheet}
            />
            <Button
              size="small"
              appearance="secondary"
              icon={<ArrowUpload16Regular />}
              onClick={() => fileInputRef.current?.click()}
            >
              导入信息表 (CSV/TSV)
            </Button>
          </div>
        </div>

        <form onSubmit={handleAddSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Textarea
            rows={3}
            value={candInput}
            placeholder="支持直接粘贴 CSV/TSV 问卷信息表（含「姓名」表头），或每行一位：姓名 | 应聘岗位 | 备注（如：李雷 | 后端工程师 | 5年Go经验）"
            onChange={(_, d) => {
              setCandInput(d.value);
              if (!d.value.trim()) setImportedFileName(null);
            }}
          />

          {parsedSheet && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: tokens.colorNeutralBackground2,
                border: `1px solid ${tokens.colorBrandStroke2}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: '0.78rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: tokens.colorBrandForeground1 }}>
                  已解析信息表{importedFileName ? `（${importedFileName}）` : ''}：共 {parsedSheet.candidates.length} 位应聘者
                </strong>
                <Switch
                  label="合并同名重复提交"
                  labelPosition="before"
                  checked={dedupeByName}
                  onChange={(_, d) => setDedupeByName(d.checked)}
                />
              </div>
              <div style={{ color: tokens.colorNeutralForeground3 }}>
                识别列：{parsedSheet.headers.join('、')}
              </div>
              {parsedSheet.mergedDuplicateNames.length > 0 && (
                <div style={{ color: 'var(--amber-fg)' }}>
                  已合并同名重复提交（保留最新内容）：{parsedSheet.mergedDuplicateNames.join('、')}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Button type="submit" size="small" appearance="primary" icon={<Add16Regular />} disabled={adding}>
              {parsedSheet ? `导入 ${parsedSheet.candidates.length} 位应聘者` : '添加候选人'}
            </Button>
            {candInput.trim() && (
              <Button
                type="button"
                size="small"
                appearance="subtle"
                onClick={() => {
                  setCandInput('');
                  setImportedFileName(null);
                }}
              >
                清空内容
              </Button>
            )}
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
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>{c.name}</strong>
                      {isActive && (
                        <Badge appearance="tint" color="brand" size="small">
                          当前面试
                        </Badge>
                      )}
                      {c.profileFields && c.profileFields.length > 0 && (
                        <Badge appearance="tint" color="subtle" size="small">
                          含问卷档案
                        </Badge>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: tokens.colorNeutralForeground3,
                        marginTop: 2,
                        display: '-webkit-box',
                        WebkitBoxOrient: 'vertical',
                        WebkitLineClamp: 2,
                        overflow: 'hidden'
                      }}
                    >
                      {[c.role, c.resumeNote].filter(Boolean).join(' · ') || '暂无备注'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<ContactCard16Regular />}
                      onClick={() => onInspectCandidate(c.id)}
                    >
                      面试信息
                    </Button>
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
