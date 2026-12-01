import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Badge,
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Textarea,
  tokens
} from '@fluentui/react-components';
import {
  Checkmark20Regular,
  LockClosed16Regular,
  Options20Regular,
  Save20Regular,
  Star20Filled,
  TargetArrow16Regular
} from '@fluentui/react-icons';
import type { RoomView, ScoreDraft, ScoreScale } from '../../types';
import {
  MAX_TURN_AROUNDS,
  QUICK_COMMENT_TAGS,
  computeWeightedTotal,
  formatScoreInScale,
  getDimChartLabel,
  getScaleConfig
} from '../../lib/scoring';
import { AnimatedRadarChart } from '../../components/charts/AnimatedRadarChart';
import { AnimatedNumber } from '../../components/common/AnimatedNumber';
import { SegmentedSwitch } from '../../components/common/SegmentedSwitch';
import { staggerCard, staggerContainer, staggerFastContainer } from '../../motion/variants';

export interface ScoringTabProps {
  roomView: RoomView;
  role: 'admin' | 'interviewer';
  interviewerId: string | null;
  selectedCandidateId: string | null;
  myScale: ScoreScale;
  draft: ScoreDraft | null;
  onUpdateDimension: (candId: string, critId: string, val: number) => void;
  onUpdateComment: (candId: string, comment: string) => void;
  onSubmitScore: (status: 'draft' | 'submitted') => Promise<void>;
  onOpenTurnConfirm: () => void;
  onOpenAdminAttachDrawer: () => void;
  onSetActiveCandidate: (candId: string) => void;
  onGoToRegretTab: () => void;
}

type ScoreViewMode = 'split' | 'radar' | 'sliders';

export const ScoringTab: React.FC<ScoringTabProps> = ({
  roomView,
  role,
  interviewerId,
  selectedCandidateId,
  myScale,
  draft,
  onUpdateDimension,
  onUpdateComment,
  onSubmitScore,
  onOpenTurnConfirm,
  onOpenAdminAttachDrawer,
  onSetActiveCandidate,
  onGoToRegretTab
}) => {
  const [isWideDesktop, setIsWideDesktop] = React.useState(
    typeof window !== 'undefined' ? window.innerWidth >= 1180 : false
  );
  const [viewMode, setViewMode] = React.useState<ScoreViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1180 ? 'split' : 'radar'
  );
  const [submitting, setSubmitting] = React.useState<'draft' | 'submitted' | null>(null);

  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 1180px)');
    const onChange = () => {
      setIsWideDesktop(mq.matches);
      setViewMode((prev) => {
        if (!mq.matches && prev === 'split') return 'radar';
        return prev;
      });
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isAdminWithoutScorer = role === 'admin' && !interviewerId;
  const me =
    roomView.myProfile ||
    roomView.interviewers.find((i) => i.id === interviewerId) ||
    null;

  const cand = roomView.candidates.find((c) => c.id === selectedCandidateId) || null;
  const scaleCfg = getScaleConfig(myScale);
  const isClosed = roomView.room.status === 'closed';
  const canScore = Boolean(interviewerId) && !isClosed;

  const myTurns = roomView.myTurns || [];
  const maxTurns = roomView.maxTurnArounds ?? MAX_TURN_AROUNDS;
  const remainingTurns = Math.max(0, maxTurns - myTurns.length);

  if (!cand) {
    return (
      <div className="fluent-surface-card" style={{ padding: '44px 20px', textAlign: 'center' }}>
        <h3 style={{ margin: 0 }}>暂无候选人</h3>
        <p style={{ color: tokens.colorNeutralForeground3, marginTop: 8 }}>
          请联系管理员在「房间管理」中添加面试候选人。
        </p>
      </div>
    );
  }

  const serverScore = roomView.myScores?.[cand.id];
  const isTurnedForCand = myTurns.includes(cand.id);
  const isActiveCand = roomView.room.activeCandidateId === cand.id;
  const showBlindHint =
    roomView.room.blindMode && role !== 'admin' && serverScore?.status !== 'submitted';

  const lbItem = roomView.leaderboard.find((x) => x.candidate.id === cand.id);
  const isSpectatorPreview = !interviewerId && Boolean(lbItem?.dimensionAverages);
  const displayMax = isSpectatorPreview ? 100 : myScale;
  const displayDimensions = isSpectatorPreview
    ? lbItem?.dimensionAverages || {}
    : draft?.dimensions || {};
  const displayTotal =
    !interviewerId && lbItem?.averageScore != null
      ? lbItem.averageScore
      : computeWeightedTotal(roomView.room.criteria, draft?.dimensions, scaleCfg.defaultVal);

  const showRadar = viewMode === 'radar' || (isWideDesktop && viewMode === 'split');
  const showSliders = viewMode === 'sliders' || (isWideDesktop && viewMode === 'split');
  const showActionBar = Boolean(interviewerId) && (showSliders || Boolean(draft?.dirty));

  const handleSave = async (status: 'draft' | 'submitted') => {
    setSubmitting(status);
    try {
      await onSubmitScore(status);
    } finally {
      setSubmitting(null);
    }
  };

  const handleFocusCriterion = (critId: string) => {
    if (!showSliders) {
      setViewMode('sliders');
    }
    setTimeout(() => {
      const el = document.querySelector(`[data-crit-card="${critId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {/* Interviewer Welcome & Quota Banner */}
      {me && (
        <motion.div
          variants={staggerCard}
          className="fluent-surface-card"
          style={{
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            {me.avatarUrl && (
              <img
                src={me.avatarUrl}
                alt={me.name}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  objectFit: 'cover',
                  border: `2px solid ${tokens.colorBrandStroke1}`,
                  boxShadow: tokens.shadow4,
                  flexShrink: 0
                }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>欢迎，{me.name}</div>
              <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
                {me.title ? `${me.title} · ` : ''}
                {scaleCfg.label} · 已评分 {me.submittedCount} 位 · 已转身 {me.turnedCount || 0} 位
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 3
            }}
          >
            <span style={{ fontSize: '0.74rem', color: tokens.colorNeutralForeground3 }}>剩余转身机会</span>
            <div
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                background: 'var(--gold-soft-bg)',
                border: '1px solid var(--gold-soft-bd)',
                color: 'var(--gold-fg)',
                fontWeight: 700,
                fontSize: '0.88rem'
              }}
            >
              {'★'.repeat(remainingTurns)}
              {'☆'.repeat(Math.max(0, maxTurns - remainingTurns))} {remainingTurns}/{maxTurns} 次
            </div>
          </div>
        </motion.div>
      )}

      {/* Admin Spectator Compact MessageBar -> Opens Drawer */}
      {isAdminWithoutScorer && (
        <motion.div variants={staggerCard}>
          <MessageBar intent="info">
            <MessageBarBody>
              <strong>当前为管理员监考模式</strong> — 您可实时查看全场均分星图与所有面试官打分；若您本人也需参与评分与转身，可随时加入。
            </MessageBarBody>
            <MessageBarActions>
              <Button appearance="primary" size="small" onClick={onOpenAdminAttachDrawer}>
                参与本场打分
              </Button>
            </MessageBarActions>
          </MessageBar>
        </motion.div>
      )}

      {/* Main Candidate Evaluation Surface */}
      <motion.section
        variants={staggerCard}
        className="fluent-surface-card"
        style={{ padding: '20px 20px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        {/* Card Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 14,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 240px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700 }}>{cand.name}</h2>
              {isActiveCand && (
                <Badge appearance="tint" color="brand">
                  正在面试
                </Badge>
              )}
              {serverScore?.status === 'submitted' ? (
                <Badge appearance="tint" color="success">
                  已提交 {formatScoreInScale(serverScore, myScale)}
                </Badge>
              ) : serverScore?.status === 'draft' || draft?.dirty ? (
                <Badge appearance="tint" color="warning">
                  草稿未提交
                </Badge>
              ) : (
                <Badge appearance="tint" color="subtle">
                  待打分
                </Badge>
              )}
              {isTurnedForCand && (
                <Badge
                  appearance="tint"
                  color="warning"
                  style={{ background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)' }}
                >
                  ★ 已为TA转身
                </Badge>
              )}
            </div>
            <div style={{ fontSize: '0.86rem', color: tokens.colorNeutralForeground3, marginTop: 4 }}>
              {[cand.role, cand.resumeNote].filter(Boolean).join(' · ') || '暂无候选人补充备注'}
            </div>

            {role === 'admin' && !isActiveCand && (
              <div style={{ marginTop: 10 }}>
                <Button
                  size="small"
                  appearance="secondary"
                  icon={<TargetArrow16Regular />}
                  onClick={() => onSetActiveCandidate(cand.id)}
                >
                  设为全体当前面试候选人
                </Button>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap'
            }}
          >
            <div
              style={{
                padding: '8px 14px',
                borderRadius: 12,
                background: tokens.colorBrandBackground2,
                border: `1px solid ${tokens.colorBrandStroke2}`,
                textAlign: 'right'
              }}
            >
              <div style={{ fontSize: '0.72rem', color: tokens.colorNeutralForeground2 }}>
                {isSpectatorPreview ? '综合均分(百分制)' : `加权总分(${scaleCfg.label})`}
              </div>
              <div
                style={{
                  fontSize: '1.55rem',
                  fontWeight: 800,
                  color: tokens.colorBrandForeground1,
                  lineHeight: 1.15
                }}
              >
                <AnimatedNumber
                  value={Number(displayTotal)}
                  decimals={1}
                  suffix={displayMax === 100 ? '' : `/${displayMax}`}
                />
              </div>
            </div>

            <div style={{ minWidth: isWideDesktop ? 250 : 186 }}>
              <SegmentedSwitch<ScoreViewMode>
                layoutId="score-view-mode"
                size="sm"
                value={viewMode}
                onChange={setViewMode}
                options={
                  isWideDesktop
                    ? [
                        { value: 'split', label: '双栏联动' },
                        { value: 'radar', label: getDimChartLabel(roomView.room.criteria) },
                        { value: 'sliders', label: '打分滑块' }
                      ]
                    : [
                        { value: 'radar', label: getDimChartLabel(roomView.room.criteria) },
                        { value: 'sliders', label: '打分滑块' }
                      ]
                }
              />
            </div>
          </div>
        </div>

        {/* Blind Mode Hint */}
        {showBlindHint && (
          <MessageBar intent="warning" icon={<LockClosed16Regular />}>
            <MessageBarBody>
              已开启盲评模式：提交当前候选人评分后，即可解锁查看其他面试官的打分与转身意向。
            </MessageBarBody>
          </MessageBar>
        )}

        {/* Evaluation Workspace: Split / Radar / Sliders */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              isWideDesktop && viewMode === 'split'
                ? 'minmax(320px, 0.95fr) minmax(360px, 1.15fr)'
                : '1fr',
            gap: 20,
            alignItems: 'start'
          }}
        >
          {/* MODE A: Animated Multi-Dimensional Radar + Turn-Around CTA */}
          {showRadar && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 18,
                padding: '10px 4px'
              }}
            >
              <AnimatedRadarChart
                criteria={roomView.room.criteria}
                dimensions={displayDimensions}
                maxScore={displayMax}
                interactive={canScore}
                disabled={!canScore}
                step={scaleCfg.step}
                onChangeDimension={(critId, val) => onUpdateDimension(cand.id, critId, val)}
                onFocusCriterion={handleFocusCriterion}
              />

              {/* Ceremonial "为TA转身" Action Area */}
              {interviewerId && (
                <div
                  style={{
                    width: '100%',
                    maxWidth: 420,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8,
                    paddingTop: 6
                  }}
                >
                  <div style={{ display: 'flex', gap: 10, width: '100%', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <motion.button
                      type="button"
                      whileHover={
                        !isTurnedForCand && !isClosed && isActiveCand && remainingTurns > 0
                          ? { scale: 1.02, y: -1 }
                          : undefined
                      }
                      whileTap={
                        !isTurnedForCand && !isClosed && isActiveCand && remainingTurns > 0
                          ? { scale: 0.97 }
                          : undefined
                      }
                      disabled={isTurnedForCand || isClosed || !isActiveCand || remainingTurns <= 0}
                      onClick={onOpenTurnConfirm}
                      style={{
                        flex: '1 1 210px',
                        minHeight: 46,
                        padding: '0 22px',
                        borderRadius: 12,
                        border: 'none',
                        background: isTurnedForCand
                          ? 'linear-gradient(135deg, #10b981, #059669)'
                          : 'var(--gold-gradient)',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.96rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        cursor:
                          isTurnedForCand || isClosed || !isActiveCand || remainingTurns <= 0
                            ? 'not-allowed'
                            : 'pointer',
                        opacity:
                          !isTurnedForCand && (isClosed || !isActiveCand || remainingTurns <= 0)
                            ? 0.55
                            : 1,
                        boxShadow: isTurnedForCand
                          ? '0 6px 18px rgba(5, 150, 105, 0.25)'
                          : '0 6px 18px rgba(234, 88, 12, 0.28)'
                      }}
                    >
                      <Star20Filled />
                      <span>
                        {isTurnedForCand
                          ? '已为TA转身'
                          : isClosed
                          ? '房间已结束（不可转身）'
                          : !isActiveCand
                          ? '仅可对当前面试者转身'
                          : remainingTurns <= 0
                          ? `转身机会已用完 (0/${maxTurns})`
                          : `为TA转身（剩余 ${remainingTurns}/${maxTurns} 次）`}
                      </span>
                    </motion.button>

                    {!showSliders && (
                      <Button
                        appearance="secondary"
                        size="large"
                        icon={<Options20Regular />}
                        onClick={() => setViewMode('sliders')}
                        style={{ minHeight: 46 }}
                      >
                        分项打分
                      </Button>
                    )}
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.78rem',
                      color: tokens.colorNeutralForeground3,
                      textAlign: 'center',
                      lineHeight: 1.5
                    }}
                  >
                    {isTurnedForCand ? (
                      <>
                        您已确认对「{cand.name}」转身，当前剩余 {remainingTurns}/{maxTurns} 次；如需取消请前往{' '}
                        <button
                          type="button"
                          onClick={onGoToRegretTab}
                          style={{
                            border: 'none',
                            background: 'none',
                            color: tokens.colorBrandForeground1,
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: 0
                          }}
                        >
                          后悔药
                        </button>
                        。
                      </>
                    ) : !isActiveCand ? (
                      <>
                        打分页仅支持对「正在面试」的候选人转身；如需补录转身请前往{' '}
                        <button
                          type="button"
                          onClick={onGoToRegretTab}
                          style={{
                            border: 'none',
                            background: 'none',
                            color: tokens.colorBrandForeground1,
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: 0
                          }}
                        >
                          后悔药
                        </button>
                        。
                      </>
                    ) : (
                      `每位面试官共有 ${maxTurns} 次转身机会，点击后需二次确认以确定最终录用意向。`
                    )}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* MODE B: Staggered Criteria Sliders + Remarks */}
          {showSliders && (
            <motion.div
              key={`sliders-${cand.id}`}
              variants={staggerFastContainer}
              initial="hidden"
              animate="show"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              {roomView.room.criteria.map((crit) => {
                const val = draft?.dimensions?.[crit.id] ?? scaleCfg.defaultVal;
                const pct = Math.min(100, Math.max(0, (val / scaleCfg.max) * 100));
                return (
                  <motion.div
                    key={crit.id}
                    data-crit-card={crit.id}
                    variants={staggerCard}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 12,
                      background: tokens.colorNeutralBackground2,
                      border: `1px solid ${tokens.colorNeutralStroke2}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 10
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.94rem' }}>{crit.name}</strong>
                          <Badge appearance="tint" color="brand" size="small">
                            权重 {crit.weight}%
                          </Badge>
                        </div>
                        {crit.description && (
                          <div
                            style={{
                              fontSize: '0.78rem',
                              color: tokens.colorNeutralForeground3,
                              marginTop: 3
                            }}
                          >
                            {crit.description}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <Button
                          size="small"
                          appearance="secondary"
                          disabled={!canScore}
                          onClick={() => onUpdateDimension(cand.id, crit.id, val - scaleCfg.stepBtn)}
                          style={{ minWidth: 34, padding: '0 8px' }}
                        >
                          -{scaleCfg.stepBtn}
                        </Button>
                        <span
                          style={{
                            minWidth: 44,
                            textAlign: 'center',
                            fontWeight: 800,
                            fontSize: '1.05rem',
                            color: tokens.colorBrandForeground1,
                            fontVariantNumeric: 'tabular-nums'
                          }}
                        >
                          {val}
                        </span>
                        <Button
                          size="small"
                          appearance="secondary"
                          disabled={!canScore}
                          onClick={() => onUpdateDimension(cand.id, crit.id, val + scaleCfg.stepBtn)}
                          style={{ minWidth: 34, padding: '0 8px' }}
                        >
                          +{scaleCfg.stepBtn}
                        </Button>
                      </div>
                    </div>

                    <input
                      type="range"
                      className="fluent-range-slider"
                      min={0}
                      max={scaleCfg.max}
                      step={scaleCfg.step}
                      value={val}
                      disabled={!canScore}
                      onChange={(e) => onUpdateDimension(cand.id, crit.id, Number(e.target.value))}
                      style={{
                        background: `linear-gradient(90deg, ${tokens.colorBrandBackground} ${pct}%, ${tokens.colorNeutralBackground4} ${pct}%)`
                      }}
                    />

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {scaleCfg.presets.map((p) => {
                        const active = val === p;
                        return (
                          <Button
                            key={p}
                            size="small"
                            appearance={active ? 'primary' : 'subtle'}
                            disabled={!canScore}
                            onClick={() => onUpdateDimension(cand.id, crit.id, p)}
                          >
                            {p}分
                          </Button>
                        );
                      })}
                    </div>
                  </motion.div>
                );
              })}

              {/* Quick Remarks */}
              <motion.div
                variants={staggerCard}
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  background: tokens.colorNeutralBackground2,
                  border: `1px solid ${tokens.colorNeutralStroke2}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.92rem' }}>面评备注</strong>
                  <span style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3 }}>
                    点击标签快速填入
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {QUICK_COMMENT_TAGS.map((tag) => (
                    <Button
                      key={tag}
                      size="small"
                      appearance="secondary"
                      disabled={!canScore}
                      onClick={() => {
                        const cur = (draft?.comment || '').trim();
                        onUpdateComment(cand.id, cur ? `${cur}；${tag}` : tag);
                      }}
                    >
                      + {tag}
                    </Button>
                  ))}
                </div>
                <Textarea
                  rows={3}
                  disabled={!canScore}
                  value={draft?.comment || ''}
                  placeholder="记录亮点、风险点或后续复试建议..."
                  onChange={(_, d) => onUpdateComment(cand.id, d.value)}
                />
              </motion.div>
            </motion.div>
          )}
        </div>
      </motion.section>

      {/* Sticky / Floating Submit & Draft Action Bar */}
      <AnimatePresence>
        {showActionBar && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            className="fluent-acrylic"
            style={{
              position: 'sticky',
              bottom: 'calc(var(--safe-bottom) + 12px)',
              zIndex: 400,
              padding: '12px 16px',
              borderRadius: 14,
              border: `1px solid ${tokens.colorNeutralStroke2}`,
              boxShadow: tokens.shadow16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ fontSize: '0.84rem', color: tokens.colorNeutralForeground2 }}>
              当前候选人：<strong>{cand.name}</strong> · 实时总分{' '}
              <strong style={{ color: tokens.colorBrandForeground1 }}>
                {Number(displayTotal).toFixed(1)}
                {displayMax === 100 ? '分' : `/${displayMax}`}
              </strong>
              {draft?.dirty && (
                <Badge appearance="tint" color="warning" size="small" style={{ marginLeft: 8 }}>
                  有未提交修改
                </Badge>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <Button
                appearance="secondary"
                icon={<Save20Regular />}
                disabled={!canScore || submitting !== null}
                onClick={() => handleSave('draft')}
              >
                暂存草稿
              </Button>
              <Button
                appearance="primary"
                icon={<Checkmark20Regular />}
                disabled={!canScore || submitting !== null}
                onClick={() => handleSave('submitted')}
              >
                {isClosed
                  ? '房间已结束（已锁定）'
                  : serverScore?.status === 'submitted'
                  ? '更新并同步打分'
                  : '提交并同步打分'}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
