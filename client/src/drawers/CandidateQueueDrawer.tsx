import React from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, Input, tokens } from '@fluentui/react-components';
import { Search20Regular, TargetArrow16Regular } from '@fluentui/react-icons';
import type { RoomView, ScoreScale } from '../types';
import { formatScoreInScale } from '../lib/scoring';
import { FluentDrawer } from '../components/overlays/FluentDrawer';
import { SegmentedSwitch } from '../components/common/SegmentedSwitch';
import { staggerCard, staggerFastContainer } from '../motion/variants';

export interface CandidateQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  roomView: RoomView;
  selectedCandidateId: string | null;
  myScale: ScoreScale;
  isAdmin: boolean;
  isScorer: boolean;
  onJumpCandidate: (candId: string) => void;
  onSetActiveCandidate?: (candId: string) => void;
}

type CandFilter = 'all' | 'pending' | 'scored' | 'turned';

export const CandidateQueueDrawer: React.FC<CandidateQueueDrawerProps> = ({
  open,
  onClose,
  roomView,
  selectedCandidateId,
  myScale,
  isAdmin,
  isScorer,
  onJumpCandidate,
  onSetActiveCandidate
}) => {
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<CandFilter>('all');

  const myTurnsSet = React.useMemo(() => new Set(roomView.myTurns || []), [roomView.myTurns]);
  const lbMap = React.useMemo(
    () => new Map((roomView.leaderboard || []).map((item) => [item.candidate.id, item])),
    [roomView.leaderboard]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return roomView.candidates.filter((c) => {
      const mySc = roomView.myScores?.[c.id];
      const isTurned = myTurnsSet.has(c.id);
      if (filter === 'pending' && mySc?.status === 'submitted') return false;
      if (filter === 'scored' && mySc?.status !== 'submitted') return false;
      if (filter === 'turned' && !isTurned) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.role || '').toLowerCase().includes(q) ||
        (c.resumeNote || '').toLowerCase().includes(q)
      );
    });
  }, [roomView.candidates, roomView.myScores, myTurnsSet, filter, search]);

  return (
    <FluentDrawer
      open={open}
      onClose={onClose}
      title={`全部候选人队列 (${roomView.candidates.length})`}
      subtitle="支持按姓名/岗位搜索、状态筛选与一键跳转定位"
      width={460}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Input
          value={search}
          placeholder="搜索候选人姓名、岗位或备注..."
          contentBefore={<Search20Regular />}
          onChange={(_, d) => setSearch(d.value)}
        />

        {isScorer && (
          <SegmentedSwitch<CandFilter>
            layoutId="cand-drawer-filter"
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: '全部' },
              { value: 'pending', label: '待评' },
              { value: 'scored', label: '已评' },
              { value: 'turned', label: '★已转身' }
            ]}
          />
        )}

        {filtered.length === 0 ? (
          <div style={{ padding: '32px 12px', textAlign: 'center', color: tokens.colorNeutralForeground3 }}>
            没有符合条件的候选人
          </div>
        ) : (
          <motion.div
            key={`${filter}-${search}`}
            variants={staggerFastContainer}
            initial="hidden"
            animate="show"
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            {filtered.map((c) => {
              const origIdx = roomView.candidates.findIndex((x) => x.id === c.id);
              const isSelected = c.id === selectedCandidateId;
              const isLive = c.id === roomView.room.activeCandidateId;
              const mySc = roomView.myScores?.[c.id];
              const isTurned = myTurnsSet.has(c.id);
              const lbItem = lbMap.get(c.id);
              const myScoreText = mySc?.status === 'submitted' ? formatScoreInScale(mySc, myScale) : '';

              return (
                <motion.div
                  key={c.id}
                  variants={staggerCard}
                  onClick={() => {
                    onJumpCandidate(c.id);
                    onClose();
                  }}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 11,
                    border: isSelected
                      ? `1.5px solid ${tokens.colorBrandBackground}`
                      : `1px solid ${tokens.colorNeutralStroke2}`,
                    background: isSelected
                      ? tokens.colorBrandBackground2
                      : tokens.colorNeutralBackground2,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {isLive && <span className="live-pulse-dot" />}
                      <strong style={{ fontSize: '0.94rem' }}>
                        {origIdx + 1}. {c.name}
                      </strong>
                      {isLive && (
                        <Badge appearance="tint" color="brand" size="small">
                          正在面试
                        </Badge>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: tokens.colorNeutralForeground3,
                        marginTop: 2,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {[c.role, c.resumeNote].filter(Boolean).join(' · ') || '未填岗位'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {isTurned ? (
                      <Badge
                        appearance="tint"
                        color="warning"
                        style={{ background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)' }}
                      >
                        ★ {myScoreText || '已转身'}
                      </Badge>
                    ) : mySc?.status === 'submitted' ? (
                      <Badge appearance="tint" color="success">
                        已评 {myScoreText}
                      </Badge>
                    ) : mySc?.status === 'draft' ? (
                      <Badge appearance="tint" color="warning">
                        草稿
                      </Badge>
                    ) : isAdmin && !isScorer && lbItem?.averageScore != null ? (
                      <Badge appearance="tint" color="brand">
                        均分 {lbItem.averageScore}
                      </Badge>
                    ) : (
                      <Badge appearance="tint" color="subtle">
                        待打分
                      </Badge>
                    )}

                    {isAdmin && !isLive && onSetActiveCandidate && (
                      <Button
                        size="small"
                        appearance="subtle"
                        icon={<TargetArrow16Regular />}
                        title="设为全体当前面试候选人"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSetActiveCandidate(c.id);
                        }}
                      />
                    )}
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>
    </FluentDrawer>
  );
};
