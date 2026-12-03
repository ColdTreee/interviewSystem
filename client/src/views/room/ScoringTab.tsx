import React from 'react';
import { motion } from 'framer-motion';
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
  ContactCard16Regular,
  LockClosed16Regular,
  Save20Regular,
  Star20Filled,
  TargetArrow16Regular
} from '@fluentui/react-icons';
import type { RoomView, ScoreDraft, ScoreScale } from '../../types';
import {
  MAX_TURN_AROUNDS,
  clampToScale,
  computeWeightedTotal,
  formatScoreInScale,
  getDimChartLabel,
  getScaleConfig
} from '../../lib/scoring';
import { AnimatedRadarChart } from '../../components/charts/AnimatedRadarChart';
import { AnimatedNumber } from '../../components/common/AnimatedNumber';
import { SegmentedSwitch } from '../../components/common/SegmentedSwitch';
import { ScoreSlider } from '../../components/common/ScoreSlider';
import { staggerCard, staggerContainer, staggerFastContainer } from '../../motion/variants';

export interface ScoringTabProps {
  roomView: RoomView;
  role: 'admin' | 'interviewer';
  interviewerId: string | null;
  selectedCandidateId: string | null;
  myScale: ScoreScale;
  draft: ScoreDraft | null;
  hasSubmitted: boolean;
  onUpdateDimension: (candId: string, critId: string, val: number) => void;
  onUpdateComment: (candId: string, comment: string) => void;
  onSubmitScore: (status: 'draft' | 'submitted') => Promise<void>;
  onOpenTurnConfirm: () => void;
  onOpenAdminAttachDrawer: () => void;
  onSetActiveCandidate: (candId: string) => void;
  onOpenCandidateInfo: () => void;
}

type ScoreViewMode = 'split' | 'radar' | 'sliders';

export const ScoringTab: React.FC<ScoringTabProps> = ({
  roomView,
  role,
  interviewerId,
  selectedCandidateId,
  myScale,
  draft,
  hasSubmitted,
  onUpdateDimension,
  onUpdateComment,
  onSubmitScore,
  onOpenTurnConfirm,
  onOpenAdminAttachDrawer,
  onSetActiveCandidate,
  onOpenCandidateInfo
}) => {
  const [isWideDesktop, setIsWideDesktop] = React.useState(
    typeof window !== 'undefined' ? window.innerWidth >= 1180 : false
  );
  const [isMobile, setIsMobile] = React.useState(() => window.matchMedia('(max-width: 1023px)').matches);
  const [viewMode, setViewMode] = React.useState<ScoreViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1180 ? 'split' : interviewerId ? 'sliders' : 'radar'
  );
  const [radarSource, setRadarSource] = React.useState<'raw' | 'rasch'>('raw');
  const [submitting, setSubmitting] = React.useState<'draft' | 'submitted' | null>(null);
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 1180px)');
    const onChange = () => {
      setIsWideDesktop(mq.matches);
      setViewMode((prev) => {
        if (!mq.matches && prev === 'split') return interviewerId ? 'sliders' : 'radar';
        return prev;
      });
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [interviewerId]);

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

  const editorialPrompt = isClosed
    ? '本场面试已结束锁定，以下分项评分与面评备注仅供查阅。'
    : showBlindHint
      ? '盲评模式开启中：独立提交当前候选人评分后，即可解锁其他面试官打分与转身意向。'
      : serverScore?.status === 'submitted'
        ? `已归档「${cand.name}」的评分，仍可随时微调分项滑块或修改备注并同步更新。`
        : isActiveCand
          ? '当前候选人正在面试，请结合表现评定分项得分，并在多维图页面参考能力图形决定是否「为TA转身」。'
          : '当前查看非现场面试候选人，可预先浏览信息、录入分项打分或补充面评备注。';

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

  const dimChartLabel = getDimChartLabel(roomView.room.criteria);
  const raschDimensionsInDisplayScale = React.useMemo(() => {
    const rawRasch = lbItem?.raschDimensionAverages;
    if (!rawRasch) return null;
    if (displayMax === 100) return rawRasch;
    const scaled: Record<string, number> = {};
    for (const c of roomView.room.criteria) {
      const val100 = rawRasch[c.id];
      if (val100 != null && Number.isFinite(val100)) {
        scaled[c.id] = clampToScale((val100 / 100) * displayMax, displayMax);
      }
    }
    return scaled;
  }, [lbItem?.raschDimensionAverages, displayMax, roomView.room.criteria]);

  const showRadar = viewMode === 'radar' || (isWideDesktop && viewMode === 'split');
  const showSliders = viewMode === 'sliders' || (isWideDesktop && viewMode === 'split');
  const showActionBar = canScore && (showSliders || Boolean(draft?.dirty));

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
      {/* Editorial Personal-Info Header: Prominently highlights Avatar, Scoring Scale, and Turn-Around Count */}
      {me && (
        <motion.header variants={staggerCard} className="score-masthead">
          <div className="score-masthead-main">
            <div className="score-masthead-identity">
              {me.avatarUrl && (
                <img
                  src={me.avatarUrl}
                  alt={me.name}
                  className="score-masthead-avatar"
                />
              )}
              <div className="score-masthead-copy">
                <div className="score-masthead-greeting">欢迎，{me.name}</div>
                <div className="score-masthead-sub">
                  {me.title ? `${me.title} · ` : ''}
                  已评{' '}
                  <span className="score-num">
                    {me.submittedCount}/{roomView.candidates.length}
                  </span>{' '}
                  位 · 已转身 <span className="score-num">{me.turnedCount || 0}</span> 位
                </div>
              </div>
            </div>

            <div className="score-masthead-metrics">
              <div className="score-masthead-stat">
                <span className="score-masthead-stat-label">当前评分制</span>
                <div className="score-masthead-stat-val">
                  <span className="score-masthead-stat-num score-num">{myScale}</span>
                  <span className="score-masthead-stat-unit">分制</span>
                </div>
              </div>

              <div className="score-masthead-divider" aria-hidden="true" />

              <div className="score-masthead-stat">
                <span className="score-masthead-stat-label">
                  剩余转身
                  <span className="score-masthead-stars" aria-hidden="true">
                    {'★'.repeat(remainingTurns)}
                    {'☆'.repeat(Math.max(0, maxTurns - remainingTurns))}
                  </span>
                </span>
                <div className="score-masthead-stat-val is-gold">
                  <span className="score-masthead-stat-num score-num">{remainingTurns}</span>
                  <span className="score-masthead-stat-unit score-num">/{maxTurns} 次</span>
                </div>
              </div>
            </div>
          </div>

          <p className="score-masthead-prompt">{editorialPrompt}</p>
        </motion.header>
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

      {/* Main Candidate Evaluation Surface (Card Restored; Weighted Score Inside is Free-Form Editorial) */}
      <motion.section
        variants={staggerCard}
        className="fluent-surface-card score-panel"
      >
        {/* Card Header */}
        <div className="score-heading">
          <div className="score-candidate">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2>{cand.name}</h2>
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
            {(cand.role || cand.resumeNote) && (
              <div className="score-candidate-note">{[cand.role, cand.resumeNote].filter(Boolean).join(' · ')}</div>
            )}

            <div className="score-candidate-actions">
              <Button
                size="small"
                appearance="secondary"
                icon={<ContactCard16Regular />}
                onClick={onOpenCandidateInfo}
              >
                查看面试信息
              </Button>

              {role === 'admin' && !isActiveCand && (
                <Button
                  size="small"
                  appearance="secondary"
                  icon={<TargetArrow16Regular />}
                  onClick={() => onSetActiveCandidate(cand.id)}
                >
                  设为全体当前面试候选人
                </Button>
              )}
            </div>
          </div>

          <div className="score-heading-actions">
            {/* Unboxed Free-Form Editorial Weighted Score */}
            <div className="score-total-editorial">
              <div className="score-total-kicker">
                {isSpectatorPreview ? '综合均分 · 百分制' : `加权总分 · ${scaleCfg.label}`}
              </div>
              <div className="score-total-figure score-num">
                <AnimatedNumber value={Number(displayTotal)} decimals={1} />
                <span className="score-total-unit">{displayMax === 100 ? '分' : `/${displayMax}`}</span>
              </div>
            </div>

            <div className="score-mode">
              <SegmentedSwitch<ScoreViewMode>
                layoutId="score-view-mode"
                size="xs"
                fullWidth={false}
                ariaLabel="评分视图"
                value={viewMode}
                onChange={setViewMode}
                options={
                  isWideDesktop
                    ? [
                        { value: 'split', label: '双栏联动' },
                        { value: 'radar', label: getDimChartLabel(roomView.room.criteria) },
                        { value: 'sliders', label: '分项打分' }
                      ]
                    : [
                        { value: 'sliders', label: '分项打分' },
                        { value: 'radar', label: getDimChartLabel(roomView.room.criteria) }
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
                : 'minmax(0, 1fr)',
            gap: 20,
            alignItems: 'start'
          }}
        >
          {showRadar && (
            <div className="score-radar-pane">
              <div className="score-radar-toolbar">
                <SegmentedSwitch<'raw' | 'rasch'>
                  layoutId="score-radar-source"
                  size="xs"
                  fullWidth={false}
                  ariaLabel="多维图数据源切换"
                  value={radarSource}
                  onChange={setRadarSource}
                  options={[
                    {
                      value: 'raw',
                      label: isSpectatorPreview ? `原始${dimChartLabel}` : `我的${dimChartLabel}`
                    },
                    {
                      value: 'rasch',
                      label: `其他评委的${dimChartLabel}`
                    }
                  ]}
                />
                {radarSource === 'rasch' && (
                  <span className="score-radar-caption">
                    多面 Rasch 模型校准 · 消除评委给分松紧偏差
                  </span>
                )}
              </div>

              {radarSource === 'rasch' && lbItem?.blindMasked ? (
                <div className="score-radar-empty">
                  🔒 盲评保护中：请先提交本人对该应聘者的评分，解锁后即可查看经多面 Rasch 算法纠正后的{dimChartLabel}。
                </div>
              ) : radarSource === 'rasch' && !raschDimensionsInDisplayScale ? (
                <div className="score-radar-empty">
                  当前应聘者暂无已提交评分；提交评分后将自动生成经多面 Rasch 算法纠正后的{dimChartLabel}。
                </div>
              ) : (
                <AnimatedRadarChart
                  criteria={roomView.room.criteria}
                  dimensions={radarSource === 'rasch' ? raschDimensionsInDisplayScale : displayDimensions}
                  compareDimensions={
                    radarSource === 'rasch' && interviewerId ? (draft?.dimensions || null) : null
                  }
                  primaryLabel={radarSource === 'rasch' ? '算法纠正均分' : '当前评分'}
                  compareLabel="我的当前打分"
                  maxScore={displayMax}
                  compact={isMobile}
                  showLegend={!isMobile}
                  interactive={radarSource === 'raw' && canScore && !isMobile}
                  disabled={!canScore || radarSource === 'rasch'}
                  step={scaleCfg.step}
                  onChangeDimension={
                    radarSource === 'raw' && !isMobile
                      ? (critId, val) => onUpdateDimension(cand.id, critId, val)
                      : undefined
                  }
                  onFocusCriterion={isMobile ? undefined : handleFocusCriterion}
                />
              )}

              {interviewerId && (
                <div className="score-turn score-turn-under-radar">
                  <Button
                    className="score-turn-button"
                    appearance="primary"
                    icon={<Star20Filled />}
                    disabled={isTurnedForCand || isClosed || !isActiveCand || remainingTurns <= 0}
                    onClick={onOpenTurnConfirm}
                  >
                    {isTurnedForCand
                      ? '已为TA转身'
                      : isClosed
                        ? '房间已结束'
                        : !isActiveCand
                          ? '仅当前面试者可转身'
                          : remainingTurns <= 0
                            ? '转身机会已用完'
                            : `为TA转身 · 剩余 ${remainingTurns}/${maxTurns}`}
                  </Button>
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
                return (
                  <motion.div
                    key={crit.id}
                    data-crit-card={crit.id}
                    variants={staggerCard}
                    className="score-criterion"
                  >
                    <div className="score-criterion-header">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.94rem' }}>{crit.name}</strong>
                          <Badge appearance="tint" color="brand" size="small">
                            权重 {crit.weight}%
                          </Badge>
                        </div>
                      </div>

                      <div className="score-stepper">
                        <Button
                          size="small"
                          appearance="secondary"
                          disabled={!canScore}
                          aria-label={`${crit.name}减 ${scaleCfg.stepBtn} 分`}
                          onClick={() => onUpdateDimension(cand.id, crit.id, val - scaleCfg.stepBtn)}
                        >
                          -{scaleCfg.stepBtn}
                        </Button>
                        <span className="score-stepper-value score-num">
                          {val}
                        </span>
                        <Button
                          size="small"
                          appearance="secondary"
                          disabled={!canScore}
                          aria-label={`${crit.name}加 ${scaleCfg.stepBtn} 分`}
                          onClick={() => onUpdateDimension(cand.id, crit.id, val + scaleCfg.stepBtn)}
                        >
                          +{scaleCfg.stepBtn}
                        </Button>
                      </div>
                    </div>

                    {crit.description && <p className="score-criterion-description">{crit.description}</p>}

                    <ScoreSlider
                      label={crit.name}
                      max={scaleCfg.max}
                      step={scaleCfg.step}
                      value={val}
                      disabled={!canScore}
                      onChange={(value) => onUpdateDimension(cand.id, crit.id, value)}
                    />
                  </motion.div>
                );
              })}

              <motion.div
                variants={staggerCard}
                className="score-remarks"
              >
                <strong>面评备注</strong>
                <Textarea
                  aria-label="面评备注"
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

      {showActionBar && (
        <div className="score-dock" data-floating={!hasSubmitted}>
          <div className="score-dock-summary">
            <span className="score-dock-name" title={cand.name}>{cand.name}</span>
            <strong className="score-dock-total score-num">{Number(displayTotal).toFixed(1)}/{displayMax}</strong>
            {draft?.dirty && (
              <Badge appearance="tint" color="warning" size="small">
                未提交
              </Badge>
            )}
          </div>

          <div className="score-dock-actions">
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
              {serverScore?.status === 'submitted' ? '更新评分' : '提交评分'}
            </Button>
          </div>
        </div>
      )}
    </motion.div>
  );
};
