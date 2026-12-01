import React from 'react';
import { Button, tokens } from '@fluentui/react-components';
import {
  ChevronLeft20Regular,
  ChevronRight20Regular,
  Navigation20Regular,
  TargetArrow16Regular
} from '@fluentui/react-icons';
import type { RoomView, ScoreScale } from '../../types';
import { formatScoreInScale } from '../../lib/scoring';

export interface CandidateQueueBarProps {
  roomView: RoomView;
  selectedCandidateId: string | null;
  windowStart: number;
  myScale: ScoreScale;
  onSelectCandidate: (candId: string) => void;
  onStepCandidate: (delta: number) => void;
  onShiftWindow: (delta: number) => void;
  onJumpActive: () => void;
  onOpenAllDrawer: () => void;
}

export const CandidateQueueBar: React.FC<CandidateQueueBarProps> = ({
  roomView,
  selectedCandidateId,
  windowStart,
  myScale,
  onSelectCandidate,
  onStepCandidate,
  onShiftWindow,
  onJumpActive,
  onOpenAllDrawer
}) => {
  const candidates = roomView.candidates || [];
  const activeId = roomView.room.activeCandidateId;
  const activeIdx = candidates.findIndex((c) => c.id === activeId);
  const selectedIdx = candidates.findIndex((c) => c.id === selectedCandidateId);
  const myTurnsSet = React.useMemo(() => new Set(roomView.myTurns || []), [roomView.myTurns]);

  const clampedStart = Math.max(0, Math.min(windowStart, Math.max(0, candidates.length - 1)));
  // Strictly admin-added order, at most 4 candidates visible in the quick bar
  const queueCandidates = candidates.slice(clampedStart, clampedStart + 4);

  const showReturnActive =
    activeIdx >= 0 && (clampedStart !== activeIdx || selectedCandidateId !== activeId);

  const wheelCooldownRef = React.useRef(0);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const selectedRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const track = trackRef.current;
    const selected = selectedRef.current;
    if (!track || !selected) return;
    const left = selected.offsetLeft - 3;
    const right = left + selected.offsetWidth + 6;
    if (left < track.scrollLeft) track.scrollLeft = left;
    if (right > track.scrollLeft + track.clientWidth) track.scrollLeft = right - track.clientWidth;
  }, [selectedCandidateId, clampedStart]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = e.deltaX;
    if (Math.abs(delta) < 10 || e.currentTarget.scrollWidth > e.currentTarget.clientWidth) return;
    const now = Date.now();
    if (now - wheelCooldownRef.current < 120) return;
    wheelCooldownRef.current = now;
    onShiftWindow(delta > 0 ? 1 : -1);
  };

  return (
    <div className="candidate-toolbar" role="group" aria-label="候选人导航">
      <Button
        className="touch-icon"
        appearance="subtle"
        icon={<ChevronLeft20Regular />}
        aria-label="上一位应聘者"
        disabled={candidates.length === 0 || (selectedIdx <= 0 && clampedStart <= 0)}
        onClick={() => onStepCandidate(-1)}
      />

      <div
        ref={trackRef}
        onWheel={handleWheel}
        className="candidate-track touch-scroll"
      >
        {candidates.length === 0 ? (
          <span style={{ fontSize: '0.82rem', color: tokens.colorNeutralForeground3 }}>暂无候选人</span>
        ) : (
          queueCandidates.map((c) => {
            const isSelected = c.id === selectedCandidateId;
            const isLive = c.id === activeId;
            const mySc = roomView.myScores?.[c.id];
            const isTurned = myTurnsSet.has(c.id);
            const tag =
              mySc?.status === 'submitted'
                ? formatScoreInScale(mySc, myScale)
                : mySc?.status === 'draft'
                ? '草稿'
                : '';

            return (
              <button
                key={c.id}
                ref={isSelected ? selectedRef : undefined}
                type="button"
                className="candidate-chip"
                aria-pressed={isSelected}
                title={c.name}
                onClick={() => onSelectCandidate(c.id)}
              >
                {isLive && <span className="live-pulse-dot" role="img" aria-label="正在面试" />}
                {isTurned && <span role="img" aria-label="已转身" style={{ color: 'var(--gold-fg)' }}>★</span>}
                <span className="candidate-chip-name">{c.name}</span>
                {tag && (
                  <span
                    style={{
                      fontSize: '0.74rem',
                      opacity: 0.85,
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    {tag}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      <Button
        className="touch-icon"
        appearance="subtle"
        icon={<ChevronRight20Regular />}
        aria-label="下一位应聘者"
        disabled={candidates.length === 0 || selectedIdx >= candidates.length - 1}
        onClick={() => onStepCandidate(1)}
      />

      {showReturnActive && (
        <Button
          className="touch-icon"
          appearance="subtle"
          icon={<TargetArrow16Regular />}
          onClick={onJumpActive}
          title="回到当前面试者"
          aria-label="回到当前面试者"
        >
          <span className="desktop-only">回当前</span>
        </Button>
      )}

      <Button
        className="touch-icon"
        appearance="subtle"
        icon={<Navigation20Regular />}
        aria-label={`全部候选人，共 ${candidates.length} 人`}
        disabled={candidates.length === 0}
        onClick={onOpenAllDrawer}
      >
        <span className="desktop-only">全部({candidates.length})</span>
      </Button>
    </div>
  );
};
