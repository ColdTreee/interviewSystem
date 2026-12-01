import React from 'react';
import { motion } from 'framer-motion';
import { Badge, ProgressBar, tokens } from '@fluentui/react-components';
import type { RoomView } from '../types';
import { MAX_REGRET_PILLS, MAX_TURN_AROUNDS } from '../lib/scoring';
import { FluentDrawer } from '../components/overlays/FluentDrawer';
import { staggerCard, staggerFastContainer } from '../motion/variants';

export interface PresenceDrawerProps {
  open: boolean;
  onClose: () => void;
  roomView: RoomView;
}

export const PresenceDrawer: React.FC<PresenceDrawerProps> = ({ open, onClose, roomView }) => {
  const candMap = React.useMemo(
    () => new Map((roomView.candidates || []).map((c) => [c.id, c.name])),
    [roomView.candidates]
  );
  const totalCands = roomView.candidates.length;
  const onlineCount = roomView.interviewers.filter((i) => i.online).length;
  const maxTurns = roomView.maxTurnArounds ?? MAX_TURN_AROUNDS;
  const maxRegrets = roomView.maxRegretPills ?? MAX_REGRET_PILLS;

  return (
    <FluentDrawer
      open={open}
      onClose={onClose}
      title="在线面试官与协同进度"
      subtitle={`共 ${roomView.interviewers.length} 位面试官加入 · 当前 ${onlineCount} 人在线`}
      width={440}
    >
      {roomView.interviewers.length === 0 ? (
        <div
          style={{
            padding: '40px 16px',
            textAlign: 'center',
            color: tokens.colorNeutralForeground3
          }}
        >
          暂无面试官加入房间，可分享房间码 <strong>{roomView.room.code}</strong> 邀请成员。
        </div>
      ) : (
        <motion.div
          variants={staggerFastContainer}
          initial="hidden"
          animate="show"
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          {roomView.interviewers.map((intv) => {
            const viewingName = intv.viewingCandidateId ? candMap.get(intv.viewingCandidateId) : null;
            const ratio = totalCands > 0 ? Math.min(1, intv.submittedCount / totalCands) : 0;
            const remTurns = intv.remainingTurns ?? maxTurns;
            const remRegrets = intv.remainingRegrets ?? maxRegrets;

            return (
              <motion.div
                key={intv.id}
                variants={staggerCard}
                className="fluent-surface-card"
                style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {intv.avatarUrl ? (
                      <img
                        src={intv.avatarUrl}
                        alt={intv.name}
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 10,
                          objectFit: 'cover',
                          border: `1px solid ${tokens.colorNeutralStroke2}`,
                          flexShrink: 0
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 10,
                          background: tokens.colorBrandBackground2,
                          color: tokens.colorBrandForeground1,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        {intv.name.slice(0, 1)}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.94rem' }}>{intv.name}</strong>
                        {intv.title && (
                          <span style={{ fontSize: '0.76rem', color: tokens.colorNeutralForeground3 }}>
                            · {intv.title}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: intv.isScoring
                            ? tokens.colorBrandForeground1
                            : tokens.colorNeutralForeground3,
                          marginTop: 2,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        {intv.online && intv.isScoring && <span className="live-pulse-dot" />}
                        <span>
                          {intv.online
                            ? intv.isScoring
                              ? `正在给「${viewingName || '候选人'}」打分...`
                              : viewingName
                              ? `正在查看「${viewingName}」`
                              : '在线待命'
                            : '当前离线'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Badge appearance="tint" color={intv.online ? 'success' : 'subtle'}>
                    {intv.online ? '在线' : '离线'}
                  </Badge>
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.76rem',
                      color: tokens.colorNeutralForeground3,
                      marginBottom: 4
                    }}
                  >
                    <span>
                      评分进度：{intv.submittedCount} / {totalCands}
                    </span>
                    <span>
                      ★ 剩 {remTurns}/{maxTurns} 转身 · 💊 剩 {remRegrets}/{maxRegrets}
                    </span>
                  </div>
                  <ProgressBar value={ratio} thickness="medium" color={ratio === 1 ? 'success' : 'brand'} />
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </FluentDrawer>
  );
};
