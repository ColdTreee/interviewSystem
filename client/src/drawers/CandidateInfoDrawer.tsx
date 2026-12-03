import React from 'react';
import { Badge, Button, tokens } from '@fluentui/react-components';
import { ChevronLeft20Regular, ChevronRight20Regular } from '@fluentui/react-icons';
import type { Candidate } from '../types';
import { FluentDrawer } from '../components/overlays/FluentDrawer';

export interface CandidateInfoDrawerProps {
  open: boolean;
  onClose: () => void;
  candidate: Candidate | null;
  candidates?: Candidate[];
  activeCandidateId?: string | null;
  onSelectCandidate?: (candId: string) => void;
}

const NEGATIVE_ANSWER_RE = /^(不可以|不能|否|不接受|无|没有|暂不|no|false)$/i;

export const CandidateInfoDrawer: React.FC<CandidateInfoDrawerProps> = ({
  open,
  onClose,
  candidate,
  candidates = [],
  activeCandidateId,
  onSelectCandidate
}) => {
  const candIdx = candidate ? candidates.findIndex((c) => c.id === candidate.id) : -1;
  const prevCand = candIdx > 0 ? candidates[candIdx - 1] : null;
  const nextCand = candIdx >= 0 && candIdx < candidates.length - 1 ? candidates[candIdx + 1] : null;
  const isLive = Boolean(candidate && activeCandidateId === candidate.id);

  const fields = candidate?.profileFields || [];
  const tagFields = fields.filter((f) => f.category === 'tag' || (!f.category && f.value.length <= 24 && !f.value.includes('\n')));
  const longFields = fields.filter((f) => f.category === 'long' || (!f.category && (f.value.length > 24 || f.value.includes('\n'))));
  const metaFields = fields.filter((f) => f.category === 'meta');

  const hasAnyInfo =
    tagFields.length > 0 ||
    longFields.length > 0 ||
    metaFields.length > 0 ||
    Boolean(candidate?.role?.trim()) ||
    Boolean(candidate?.resumeNote?.trim());

  return (
    <FluentDrawer
      open={open}
      onClose={onClose}
      title={candidate ? `${candidate.name} · 面试信息` : '应聘者面试信息'}
      subtitle={
        candidate
          ? [candIdx >= 0 ? `第 ${candIdx + 1} / ${candidates.length} 位` : null, isLive ? '当前正在面试' : null]
              .filter(Boolean)
              .join(' · ') || undefined
          : undefined
      }
      width={500}
      footer={
        onSelectCandidate && (prevCand || nextCand) ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8 }}>
            <Button
              appearance="secondary"
              size="small"
              icon={<ChevronLeft20Regular />}
              disabled={!prevCand}
              onClick={() => prevCand && onSelectCandidate(prevCand.id)}
            >
              {prevCand ? `上一位：${prevCand.name}` : '已是首位'}
            </Button>
            <Button
              appearance="secondary"
              size="small"
              iconPosition="after"
              icon={<ChevronRight20Regular />}
              disabled={!nextCand}
              onClick={() => nextCand && onSelectCandidate(nextCand.id)}
            >
              {nextCand ? `下一位：${nextCand.name}` : '已是末位'}
            </Button>
          </div>
        ) : undefined
      }
    >
      {candidate && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Status Row */}
          {(isLive || candidate.role) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {isLive && (
                <Badge appearance="tint" color="brand">
                  正在面试
                </Badge>
              )}
              {candidate.role && (
                <Badge appearance="tint" color="subtle">
                  {candidate.role}
                </Badge>
              )}
            </div>
          )}

          {!hasAnyInfo ? (
            <div
              style={{
                padding: '32px 16px',
                textAlign: 'center',
                borderRadius: 12,
                background: tokens.colorNeutralBackground2,
                color: tokens.colorNeutralForeground3,
                fontSize: '0.88rem'
              }}
            >
              暂无该应聘者的补充面试信息
            </div>
          ) : (
            <>
              {/* Key Q&A / Structured Tags Grid */}
              {tagFields.length > 0 && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                    gap: 10
                  }}
                >
                  {tagFields.map((field, idx) => {
                    const isNegative = NEGATIVE_ANSWER_RE.test(field.value.trim());
                    return (
                      <div
                        key={`${field.label}-${idx}`}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 11,
                          background: isNegative ? 'var(--rose-soft-bg)' : tokens.colorNeutralBackground2,
                          border: `1px solid ${isNegative ? 'rgba(225, 29, 72, 0.25)' : tokens.colorNeutralStroke2}`
                        }}
                      >
                        <div style={{ fontSize: '0.75rem', color: tokens.colorNeutralForeground3 }}>
                          {field.label}
                        </div>
                        <div
                          style={{
                            marginTop: 4,
                            fontSize: '0.96rem',
                            fontWeight: 700,
                            color: isNegative ? 'var(--rose-fg)' : tokens.colorNeutralForeground1
                          }}
                        >
                          {field.value}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Long-Text Sections (e.g. 个人简介) */}
              {longFields.length > 0 ? (
                longFields.map((field, idx) => (
                  <section
                    key={`${field.label}-${idx}`}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 12,
                      background: tokens.colorNeutralBackground2,
                      border: `1px solid ${tokens.colorNeutralStroke2}`
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: tokens.colorBrandForeground1,
                        marginBottom: 8
                      }}
                    >
                      {field.label}
                    </div>
                    <div
                      style={{
                        fontSize: '0.93rem',
                        lineHeight: 1.72,
                        color: tokens.colorNeutralForeground1,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}
                    >
                      {field.value}
                    </div>
                  </section>
                ))
              ) : (
                candidate.resumeNote && (
                  <section
                    style={{
                      padding: '14px 16px',
                      borderRadius: 12,
                      background: tokens.colorNeutralBackground2,
                      border: `1px solid ${tokens.colorNeutralStroke2}`
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: tokens.colorBrandForeground1,
                        marginBottom: 8
                      }}
                    >
                      应聘者备注 / 简介
                    </div>
                    <div
                      style={{
                        fontSize: '0.93rem',
                        lineHeight: 1.72,
                        color: tokens.colorNeutralForeground1,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}
                    >
                      {candidate.resumeNote}
                    </div>
                  </section>
                )
              )}

              {/* Submission Metadata Footer */}
              {metaFields.length > 0 && (
                <div
                  style={{
                    paddingTop: 12,
                    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '6px 16px',
                    fontSize: '0.76rem',
                    color: tokens.colorNeutralForeground3
                  }}
                >
                  {metaFields.map((field, idx) => (
                    <span key={`${field.label}-${idx}`}>
                      {field.label}：<span className="score-num">{field.value}</span>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </FluentDrawer>
  );
};
