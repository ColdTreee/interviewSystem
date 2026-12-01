import React from 'react';
import { Badge, tokens } from '@fluentui/react-components';
import type { Criterion, EvaluationSummary, LeaderboardItem } from '../types';
import { formatTime } from '../lib/api';
import { FluentDrawer } from '../components/overlays/FluentDrawer';
import { AnimatedRadarChart } from '../components/charts/AnimatedRadarChart';
import { AnimatedNumber } from '../components/common/AnimatedNumber';

export interface EvaluationDetailDrawerProps {
  open: boolean;
  onClose: () => void;
  criteria: Criterion[];
  item: LeaderboardItem | null;
  evaluation: EvaluationSummary | null;
}

export const EvaluationDetailDrawer: React.FC<EvaluationDetailDrawerProps> = ({
  open,
  onClose,
  criteria,
  item,
  evaluation
}) => {
  const showRadar = Boolean(evaluation && !evaluation.masked && evaluation.dimensions);

  return (
    <FluentDrawer
      open={open}
      onClose={onClose}
      title={item && evaluation ? `${item.candidate.name} · ${evaluation.interviewerName}` : '评分详情'}
      subtitle={
        evaluation?.interviewerTitle
          ? `${evaluation.interviewerTitle}${evaluation.updatedAt ? ` · 更新于 ${formatTime(evaluation.updatedAt)}` : ''}`
          : evaluation?.updatedAt
          ? `更新于 ${formatTime(evaluation.updatedAt)}`
          : undefined
      }
      width={480}
    >
      {item && evaluation && !evaluation.masked && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Summary Hero Card */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 16px',
              borderRadius: 12,
              background: tokens.colorNeutralBackground2,
              border: `1px solid ${tokens.colorNeutralStroke2}`
            }}
          >
            <div>
              <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>
                加权总分（统一百分制）
              </div>
              <div
                style={{
                  fontSize: '1.85rem',
                  fontWeight: 800,
                  color: tokens.colorBrandForeground1,
                  lineHeight: 1.2,
                  marginTop: 2
                }}
              >
                {evaluation.weightedTotal != null ? (
                  <AnimatedNumber value={evaluation.weightedTotal} decimals={1} />
                ) : (
                  '--'
                )}
              </div>
              {evaluation.scoreScale && evaluation.scoreScale !== 100 && evaluation.rawWeightedTotal != null && (
                <div style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
                  原始打分：{evaluation.rawWeightedTotal} / {evaluation.scoreScale}（{evaluation.scoreScale}分制）
                </div>
              )}
            </div>

            <Badge
              appearance="tint"
              size="large"
              color={evaluation.turnedAround ? 'warning' : 'subtle'}
              style={
                evaluation.turnedAround
                  ? { background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)', padding: '6px 12px' }
                  : { padding: '6px 12px' }
              }
            >
              {evaluation.turnedAround ? '★ 已为TA转身' : '暂未转身'}
            </Badge>
          </div>

          {/* Dual-Layer Animated Radar Chart: Individual vs Room Average */}
          {showRadar && (
            <div
              className="fluent-surface-card"
              style={{ padding: '14px 12px' }}
            >
              <AnimatedRadarChart
                criteria={criteria}
                dimensions={evaluation.dimensions}
                compareDimensions={item.dimensionAverages}
                primaryLabel={`${evaluation.interviewerName} 评分`}
                compareLabel="全场均分"
                maxScore={100}
                compact
                showLegend={false}
              />
            </div>
          )}

          {/* Per-Dimension Breakdown Bars */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>各维度得分明细</div>
            {criteria.map((c) => {
              const myVal = evaluation.dimensions?.[c.id];
              const avgVal = item.dimensionAverages?.[c.id];
              const pct = myVal != null ? Math.min(100, Math.max(0, myVal)) : 0;
              return (
                <div
                  key={c.id}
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
                      fontSize: '0.84rem',
                      marginBottom: 6
                    }}
                  >
                    <span>
                      <strong>{c.name}</strong>{' '}
                      <span style={{ color: tokens.colorNeutralForeground3, fontSize: '0.76rem' }}>
                        (权重 {c.weight}%)
                      </span>
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                      <strong style={{ color: tokens.colorBrandForeground1 }}>
                        {myVal != null ? myVal : '-'}
                      </strong>
                      {avgVal != null && (
                        <span style={{ color: tokens.colorNeutralForeground3, fontSize: '0.76rem', marginLeft: 8 }}>
                          均分 {avgVal}
                        </span>
                      )}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      background: tokens.colorNeutralBackground4,
                      overflow: 'hidden'
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${pct}%`,
                        borderRadius: 999,
                        background: 'linear-gradient(90deg, #0f6cbd, #4f46e5)',
                        transition: 'width 320ms cubic-bezier(0.1, 0.9, 0.2, 1)'
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Comment Section (only shown if non-empty) */}
          {evaluation.comment && evaluation.comment.trim().length > 0 && (
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>面评备注</div>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: tokens.colorNeutralBackground2,
                  border: `1px solid ${tokens.colorNeutralStroke2}`,
                  fontSize: '0.9rem',
                  lineHeight: 1.6,
                  whiteSpace: 'pre-wrap'
                }}
              >
                {evaluation.comment.trim()}
              </div>
            </div>
          )}
        </div>
      )}
    </FluentDrawer>
  );
};
