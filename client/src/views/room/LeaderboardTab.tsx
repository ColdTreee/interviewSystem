import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Button, Switch, Tooltip, tokens } from '@fluentui/react-components';
import { ChevronDown20Regular, Info16Regular, LockClosed16Regular } from '@fluentui/react-icons';
import type { EvaluationSummary, LeaderboardItem, RoomView } from '../../types';
import { SegmentedSwitch } from '../../components/common/SegmentedSwitch';
import { AnimatedRadarChart } from '../../components/charts/AnimatedRadarChart';
import { AnimatedNumber } from '../../components/common/AnimatedNumber';
import { springLayout, staggerCard, staggerContainer } from '../../motion/variants';

export interface LeaderboardTabProps {
  roomView: RoomView;
  interviewerId: string | null;
  onInspectEvaluation: (item: LeaderboardItem, evaluation: EvaluationSummary) => void;
}

const CONSENSUS_MAP: Record<
  LeaderboardItem['consensus'],
  { text: string; color: 'warning' | 'success' | 'subtle' | 'brand' }
> = {
  turned: { text: '已获转身', color: 'warning' },
  scored: { text: '已评分', color: 'success' },
  blind_hidden: { text: '盲评待解锁', color: 'warning' },
  pending: { text: '待评分', color: 'subtle' }
};

export const LeaderboardTab: React.FC<LeaderboardTabProps> = ({
  roomView,
  interviewerId,
  onInspectEvaluation
}) => {
  const [mode, setMode] = React.useState<'raw' | 'rasch'>('raw');
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());
  const [compareMine, setCompareMine] = React.useState(false);

  const isRasch = mode === 'rasch';

  const items = React.useMemo(() => {
    const raw = roomView.leaderboard || [];
    if (!isRasch) return raw;
    return [...raw].sort((a, b) => {
      const ra = a.raschRank ?? Number.POSITIVE_INFINITY;
      const rb = b.raschRank ?? Number.POSITIVE_INFINITY;
      if (ra !== rb) return ra - rb;
      return (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY);
    });
  }, [roomView.leaderboard, isRasch]);

  const severities = React.useMemo(() => {
    const raw = roomView.raschMeta?.raterSeverities;
    if (!raw) return [];
    return Array.isArray(raw) ? raw : Object.values(raw);
  }, [roomView.raschMeta]);

  const toggleExpand = (candId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(candId)) next.delete(candId);
      else next.add(candId);
      return next;
    });
  };

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {/* Mode Switcher */}
      <motion.div variants={staggerCard}>
        <SegmentedSwitch<'raw' | 'rasch'>
          layoutId="leaderboard-mode-switch"
          ariaLabel="排行榜模式切换"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'raw', label: '原始排行', subLabel: '统一百分制均分' },
            { value: 'rasch', label: '真实排行', subLabel: '多面 Rasch 纠偏映射' }
          ]}
        />
      </motion.div>

      {/* Rasch Severity Calibration Bar */}
      {isRasch && (
        <motion.div
          key="rasch-bar"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
        >
          <div className="fluent-surface-card" style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem' }}>
              <span>多面 Rasch 模型 · 评委严厉度校准（统一百分制）</span>
              <Tooltip
                content="通过 Many-Facet Rasch 模型估算每位评委的严厉度 Logit 偏差，消除不同评委给分松紧差异对候选人公平排序的影响。"
                relationship="description"
              >
                <Info16Regular style={{ color: tokens.colorNeutralForeground3, cursor: 'help' }} />
              </Tooltip>
            </div>
            {severities.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {severities.map((s) => {
                  const sign = s.severityLogit > 0 ? '+' : '';
                  const color =
                    s.label === '偏严' ? 'danger' : s.label === '偏松' ? 'success' : 'subtle';
                  return (
                    <Badge
                      key={s.interviewerId || s.name}
                      appearance="tint"
                      color={color}
                      title={`已评 ${s.count} 位`}
                    >
                      {s.name} · {s.label} ({sign}
                      {s.severityLogit.toFixed(2)})
                    </Badge>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3, marginTop: 6 }}>
                {items.some((x) => x.blindMasked)
                  ? '🔒 盲评保护中：提交本人评分后将显示多面 Rasch 真实排行与评委严厉度校准。'
                  : '多面 Rasch 模型将在有面试官提交评分后自动校准评委严厉度偏差。'}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* Ranked Candidate Cards with Layout Spring Reordering */}
      {items.length === 0 ? (
        <div className="fluent-surface-card" style={{ padding: '40px 20px', textAlign: 'center', color: tokens.colorNeutralForeground3 }}>
          暂无候选人
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((item) => {
            const displayRank = isRasch ? item.raschRank : item.rank;
            const displayScore = isRasch ? item.raschScore : item.averageScore;
            const expanded = expandedIds.has(item.candidate.id);
            const consensusMeta = CONSENSUS_MAP[item.consensus] || CONSENSUS_MAP.pending;

            const rankDiff =
              isRasch && item.rank != null && item.raschRank != null && item.rank !== item.raschRank
                ? item.rank - item.raschRank
                : 0;

            const rankBg =
              displayRank === 1
                ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                : displayRank === 2
                ? 'linear-gradient(135deg, #94a3b8, #64748b)'
                : displayRank === 3
                ? 'linear-gradient(135deg, #d97706, #9a3412)'
                : tokens.colorNeutralBackground3;
            const rankFg = displayRank && displayRank <= 3 ? '#ffffff' : tokens.colorNeutralForeground2;

            const radarDims = isRasch ? item.raschDimensionAverages : item.dimensionAverages;
            const myScore = interviewerId ? roomView.myScores?.[item.candidate.id] : undefined;
            const canCompareMine = Boolean(myScore?.status === 'submitted' && myScore.dimensions);

            const evalByIntId = new Map(item.evaluations.map((e) => [e.interviewerId, e]));
            const commentsList = item.evaluations.filter(
              (ev) => !ev.masked && typeof ev.comment === 'string' && ev.comment.trim().length > 0
            );

            return (
              <motion.article
                key={item.candidate.id}
                layout="position"
                transition={springLayout}
                variants={staggerCard}
                className="fluent-surface-card"
                style={{ overflow: 'hidden' }}
              >
                {/* Header Row */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={expanded}
                  onClick={() => toggleExpand(item.candidate.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpand(item.candidate.id);
                    }
                  }}
                  style={{
                    padding: '16px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                    <div
                      className="score-num"
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 11,
                        background: rankBg,
                        color: rankFg,
                        fontWeight: 800,
                        fontSize: displayRank ? '1rem' : '0.78rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        boxShadow: displayRank && displayRank <= 3 ? tokens.shadow4 : 'none'
                      }}
                    >
                      {displayRank ? `#${displayRank}` : '待评'}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1.05rem' }}>{item.candidate.name}</strong>
                        {rankDiff !== 0 && (
                          <Badge appearance="tint" color={rankDiff > 0 ? 'success' : 'danger'} size="small">
                            {rankDiff > 0 ? `↑${rankDiff}` : `↓${Math.abs(rankDiff)}`}
                          </Badge>
                        )}
                        <Badge appearance="tint" color={consensusMeta.color} size="small">
                          {consensusMeta.text}
                        </Badge>
                        {item.candidate.id === roomView.room.activeCandidateId && (
                          <Badge appearance="tint" color="brand" size="small">
                            当前面试
                          </Badge>
                        )}
                        {item.turnCount != null && item.turnCount > 0 && (
                          <Badge
                            appearance="tint"
                            color="warning"
                            size="small"
                            style={{ background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)' }}
                          >
                            ★ 获 {item.turnCount} 位转身
                          </Badge>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3, marginTop: 3 }}>
                        {item.candidate.role || '未指定岗位'} · {item.submittedCount} 位面试官已打分
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div
                        className="score-num"
                        style={{
                          fontSize: '1.45rem',
                          fontWeight: 800,
                          color: tokens.colorBrandForeground1,
                          lineHeight: 1.15
                        }}
                      >
                        {displayScore != null ? (
                          <AnimatedNumber value={displayScore} decimals={1} />
                        ) : item.blindMasked ? (
                          <LockClosed16Regular />
                        ) : (
                          '--'
                        )}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: tokens.colorNeutralForeground3 }}>
                        {isRasch
                          ? item.averageScore != null
                            ? `原始 ${item.averageScore.toFixed(1)}`
                            : 'Rasch真实分'
                          : item.turnCount != null
                          ? `转身 ${item.turnCount} 人`
                          : '综合均分(百分制)'}
                      </div>
                    </div>

                    <motion.div
                      animate={{ rotate: expanded ? 180 : 0 }}
                      transition={{ duration: 0.2 }}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        background: tokens.colorNeutralBackground2,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: tokens.colorNeutralForeground2
                      }}
                    >
                      <ChevronDown20Regular />
                    </motion.div>
                  </div>
                </div>

                {/* Smooth Animated Accordion Panel */}
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      key="expanded-body"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.26, ease: [0.1, 0.9, 0.2, 1] }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div
                        style={{
                          padding: '16px 18px 20px',
                          borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
                          background: tokens.colorNeutralBackground2,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 16
                        }}
                      >
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
                            gap: 16,
                            alignItems: 'start'
                          }}
                        >
                          {/* Radar Box */}
                          <div
                            className="fluent-surface-card"
                            style={{ padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8
                              }}
                            >
                              <strong style={{ fontSize: '0.86rem' }}>
                                {isRasch ? 'Rasch 校准多维图（百分制）' : '多维评分图（百分制）'}
                              </strong>
                              {canCompareMine && !item.blindMasked && (
                                <Switch
                                  label="对比我的打分"
                                  labelPosition="before"
                                  checked={compareMine}
                                  onChange={(_, d) => setCompareMine(d.checked)}
                                />
                              )}
                            </div>

                            {item.blindMasked ? (
                              <div
                                style={{
                                  padding: '28px 12px',
                                  textAlign: 'center',
                                  fontSize: '0.84rem',
                                  color: tokens.colorNeutralForeground3
                                }}
                              >
                                🔒 盲评保护中，提交本人评分后可查看多维评分图
                              </div>
                            ) : radarDims ? (
                              <AnimatedRadarChart
                                criteria={roomView.room.criteria}
                                dimensions={radarDims}
                                compareDimensions={compareMine && canCompareMine ? myScore?.dimensions : null}
                                primaryLabel={isRasch ? 'Rasch 均分' : '综合均分'}
                                compareLabel="我的打分"
                                maxScore={100}
                                compact
                                showLegend={false}
                              />
                            ) : (
                              <div
                                style={{
                                  padding: '28px 12px',
                                  textAlign: 'center',
                                  fontSize: '0.84rem',
                                  color: tokens.colorNeutralForeground3
                                }}
                              >
                                暂无已提交评分，暂未生成多维评分图
                              </div>
                            )}
                          </div>

                          {/* Interviewer Evaluations List (Click to Open EvaluationDetailDrawer!) */}
                          <div
                            className="fluent-surface-card"
                            style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <strong style={{ fontSize: '0.86rem' }}>面试官转身意向与明细</strong>
                              <span style={{ fontSize: '0.74rem', color: tokens.colorNeutralForeground3 }}>
                                点击可查看多维对比抽屉
                              </span>
                            </div>
                            {roomView.interviewers.length === 0 ? (
                              <div style={{ fontSize: '0.82rem', color: tokens.colorNeutralForeground3 }}>
                                暂无面试官加入
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {roomView.interviewers.map((intv) => {
                                  const ev = evalByIntId.get(intv.id);
                                  const canOpenDetail = Boolean(ev && !ev.masked && ev.weightedTotal != null);

                                  const formatEvScore = () => {
                                    if (!ev || ev.weightedTotal == null) return '';
                                    if (isRasch && ev.raschMappedTotal != null) {
                                      return `原${ev.weightedTotal}→映${ev.raschMappedTotal}分`;
                                    }
                                    if (ev.scoreScale && ev.scoreScale !== 100 && ev.rawWeightedTotal != null) {
                                      return `${ev.weightedTotal}分 (${ev.rawWeightedTotal}/${ev.scoreScale})`;
                                    }
                                    return `${ev.weightedTotal}分`;
                                  };

                                  return (
                                    <div
                                      key={intv.id}
                                      onClick={() => canOpenDetail && ev && onInspectEvaluation(item, ev)}
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: 8,
                                        padding: '8px 10px',
                                        borderRadius: 9,
                                        background: tokens.colorNeutralBackground2,
                                        cursor: canOpenDetail ? 'pointer' : 'default',
                                        transition: 'background 150ms ease'
                                      }}
                                    >
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                        {intv.avatarUrl && (
                                          <img
                                            src={intv.avatarUrl}
                                            alt=""
                                            style={{ width: 24, height: 24, borderRadius: 6, objectFit: 'cover' }}
                                          />
                                        )}
                                        <strong style={{ fontSize: '0.86rem' }}>{intv.name}</strong>
                                      </span>

                                      {item.blindMasked && (!ev || ev.masked) ? (
                                        <Badge appearance="tint" color="subtle" size="small">
                                          🔒 盲评
                                        </Badge>
                                      ) : ev?.turnedAround ? (
                                        <Badge
                                          appearance="tint"
                                          color="warning"
                                          size="small"
                                          style={{ background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)' }}
                                        >
                                          ★ 已转身{formatEvScore() ? ` · ${formatEvScore()}` : ''}
                                        </Badge>
                                      ) : ev?.status === 'submitted' ? (
                                        <Badge appearance="tint" color="success" size="small">
                                          未转身 · {formatEvScore()}
                                        </Badge>
                                      ) : ev?.status === 'draft' ? (
                                        <Badge appearance="tint" color="warning" size="small">
                                          草稿 · {formatEvScore()}
                                        </Badge>
                                      ) : (
                                        <Badge appearance="tint" color="subtle" size="small">
                                          未转身
                                        </Badge>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Non-empty Remarks Only (strictly omit section if none exist) */}
                        {!item.blindMasked && commentsList.length > 0 && (
                          <div
                            className="fluent-surface-card"
                            style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}
                          >
                            <strong style={{ fontSize: '0.86rem' }}>面试官面评备注</strong>
                            {commentsList.map((ev) => (
                              <div
                                key={ev.interviewerId}
                                style={{
                                  padding: '10px 12px',
                                  borderRadius: 10,
                                  background: tokens.colorNeutralBackground2
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 8,
                                    fontSize: '0.82rem'
                                  }}
                                >
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                    {ev.interviewerAvatarUrl && (
                                      <img
                                        src={ev.interviewerAvatarUrl}
                                        alt=""
                                        style={{ width: 22, height: 22, borderRadius: 6, objectFit: 'cover' }}
                                      />
                                    )}
                                    <strong>{ev.interviewerName}</strong>
                                    {ev.interviewerTitle && (
                                      <span style={{ color: tokens.colorNeutralForeground3 }}>
                                        ({ev.interviewerTitle})
                                      </span>
                                    )}
                                  </span>
                                  <Badge
                                    appearance="tint"
                                    color={ev.turnedAround ? 'warning' : 'subtle'}
                                    size="small"
                                  >
                                    {ev.weightedTotal != null
                                      ? isRasch && ev.raschMappedTotal != null
                                        ? `映${ev.raschMappedTotal}分`
                                        : `${ev.weightedTotal}分`
                                      : '尚未打分'}{' '}
                                    · {ev.turnedAround ? '★ 已转身' : '未转身'}
                                  </Badge>
                                </div>
                                <div style={{ marginTop: 6, fontSize: '0.88rem', lineHeight: 1.5 }}>
                                  {ev.comment?.trim()}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.article>
            );
          })}
        </div>
      )}
    </motion.div>
  );
};
