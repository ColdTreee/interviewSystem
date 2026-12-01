import React from 'react';
import { motion } from 'framer-motion';
import { Button, tokens } from '@fluentui/react-components';
import {
  ChevronLeft20Regular,
  ChevronRight20Regular,
  Navigation20Regular,
  TargetArrow16Regular
} from '@fluentui/react-icons';
import type { RoomView, ScoreScale } from '../../types';
import { formatScoreInScale } from '../../lib/scoring';
import { springSnappy } from '../../motion/variants';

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
  const touchStartXRef = React.useRef<number | null>(null);
  const btnMapRef = React.useRef<Map<string, HTMLButtonElement>>(new Map());
  const [pillRect, setPillRect] = React.useState<{ left: number; width: number } | null>(null);

  React.useLayoutEffect(() => {
    const el = selectedCandidateId ? btnMapRef.current.get(selectedCandidateId) : null;
    if (el) {
      setPillRect({ left: el.offsetLeft, width: el.offsetWidth });
    } else {
      setPillRect(null);
    }
  }, [selectedCandidateId, clampedStart, candidates.length, roomView.myScores, roomView.myTurns]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 10) return;
    const now = Date.now();
    if (now - wheelCooldownRef.current < 120) return;
    wheelCooldownRef.current = now;
    onShiftWindow(delta > 0 ? 1 : -1);
  };

  return (
    <div
      className="fluent-acrylic"
      style={{
        borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
        padding: '8px 14px',
        position: 'sticky',
        top: 57,
        zIndex: 900
      }}
    >
      <div
        style={{
          maxWidth: 1320,
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          gap: 8
        }}
      >
        <Button
          size="small"
          appearance="subtle"
          icon={<ChevronLeft20Regular />}
          aria-label="上一位应聘者"
          disabled={candidates.length === 0 || (selectedIdx <= 0 && clampedStart <= 0)}
          onClick={() => onStepCandidate(-1)}
        />

        <div
          onWheel={handleWheel}
          onTouchStart={(e) => {
            if (e.touches.length === 1) touchStartXRef.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current == null || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(dx) >= 48) onShiftWindow(dx < 0 ? 1 : -1);
          }}
          className="touch-scroll"
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            overflowX: 'auto',
            scrollbarWidth: 'none',
            padding: '2px 0'
          }}
        >
          {pillRect && (
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{ x: pillRect.left, width: pillRect.width }}
              transition={springSnappy}
              style={{
                position: 'absolute',
                top: 2,
                bottom: 2,
                left: 0,
                borderRadius: 999,
                background: tokens.colorBrandBackground2,
                border: `1px solid ${tokens.colorBrandStroke1}`,
                pointerEvents: 'none',
                zIndex: 0
              }}
            />
          )}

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
                  ref={(node) => {
                    if (node) btnMapRef.current.set(c.id, node);
                    else btnMapRef.current.delete(c.id);
                  }}
                  type="button"
                  onClick={() => onSelectCandidate(c.id)}
                  style={{
                    position: 'relative',
                    border: `1px solid ${isSelected ? 'transparent' : tokens.colorNeutralStroke2}`,
                    background: isSelected ? 'transparent' : tokens.colorNeutralBackground1,
                    color: isSelected ? tokens.colorBrandForeground1 : tokens.colorNeutralForeground1,
                    borderRadius: 999,
                    padding: '6px 13px',
                    fontSize: '0.84rem',
                    fontWeight: isSelected ? 700 : 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    flexShrink: 0,
                    zIndex: 1,
                    transition: 'color 150ms ease, background 150ms ease'
                  }}
                >
                  {isLive && <span className="live-pulse-dot" title="当前面试" />}
                  {isTurned && <span style={{ color: '#f59e0b' }}>★</span>}
                  <span>{c.name}</span>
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
          size="small"
          appearance="subtle"
          icon={<ChevronRight20Regular />}
          aria-label="下一位应聘者"
          disabled={candidates.length === 0 || selectedIdx >= candidates.length - 1}
          onClick={() => onStepCandidate(1)}
        />

        {showReturnActive && (
          <Button
            size="small"
            appearance="secondary"
            icon={<TargetArrow16Regular />}
            onClick={onJumpActive}
            title="回到当前面试者"
          >
            回当前
          </Button>
        )}

        <Button
          size="small"
          appearance="secondary"
          icon={<Navigation20Regular />}
          disabled={candidates.length === 0}
          onClick={onOpenAllDrawer}
        >
          全部({candidates.length})
        </Button>
      </div>
    </div>
  );
};
