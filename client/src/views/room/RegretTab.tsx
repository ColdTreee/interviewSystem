import React from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, tokens } from '@fluentui/react-components';
import type { RoomView, ScoreScale } from '../../types';
import { MAX_REGRET_PILLS, MAX_TURN_AROUNDS, formatScoreInScale } from '../../lib/scoring';
import { formatTime } from '../../lib/api';
import { SegmentedSwitch } from '../../components/common/SegmentedSwitch';
import { staggerCard, staggerContainer, staggerFastContainer } from '../../motion/variants';

export interface RegretTabProps {
  roomView: RoomView;
  role: 'admin' | 'interviewer';
  interviewerId: string | null;
  myScale: ScoreScale;
  onRequestRegret: (candId: string, action: 'add' | 'cancel') => void;
}

export const RegretTab: React.FC<RegretTabProps> = ({
  roomView,
  role,
  interviewerId,
  myScale,
  onRequestRegret
}) => {
  const [regretMode, setRegretMode] = React.useState<'missed' | 'turned'>('missed');
  const isClosed = roomView.room.status === 'closed';

  const myTurns = React.useMemo(() => new Set(roomView.myTurns || []), [roomView.myTurns]);
  const myRegrets = roomView.myRegrets || [];
  const maxTurns = roomView.maxTurnArounds ?? MAX_TURN_AROUNDS;
  const maxRegrets = roomView.maxRegretPills ?? MAX_REGRET_PILLS;
  const remainingTurns = Math.max(0, maxTurns - myTurns.size);
  const remainingRegrets = Math.max(0, maxRegrets - myRegrets.length);

  const { missedList, turnedList } = React.useMemo(() => {
    const indexById = new Map(roomView.candidates.map((c, idx) => [c.id, idx]));
    const missed = roomView.candidates
      .filter((c) => !myTurns.has(c.id) && roomView.myScores?.[c.id]?.status === 'submitted')
      .sort((a, b) => {
        const diff = (roomView.myScores?.[b.id]?.weightedTotal ?? 0) - (roomView.myScores?.[a.id]?.weightedTotal ?? 0);
        return diff !== 0 ? diff : (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0);
      });

    const turned = roomView.candidates
      .filter((c) => myTurns.has(c.id))
      .sort((a, b) => {
        const aS = roomView.myScores?.[a.id]?.status === 'submitted' ? roomView.myScores[a.id].weightedTotal : -1;
        const bS = roomView.myScores?.[b.id]?.status === 'submitted' ? roomView.myScores[b.id].weightedTotal : -1;
        return bS !== aS ? bS - aS : (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0);
      });

    return { missedList: missed, turnedList: turned };
  }, [roomView.candidates, roomView.myScores, myTurns]);

  const activeList = regretMode === 'missed' ? missedList : turnedList;

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {interviewerId && (
        <>
          {/* Hero Quota Card */}
          <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20 }}>
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>后悔药 · 补录 / 取消转身</h3>
            <p style={{ margin: '4px 0 14px', fontSize: '0.82rem', color: tokens.colorNeutralForeground3 }}>
              每位面试官共有 {maxRegrets} 颗后悔药，可对任意已打分候选人补录或取消转身，名额与「为TA转身」实时同步。
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  background: tokens.colorBrandBackground2,
                  border: `1px solid ${tokens.colorBrandStroke2}`
                }}
              >
                <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground2 }}>剩余后悔药</div>
                <div className="score-num" style={{ fontSize: '1.35rem', fontWeight: 800, color: tokens.colorBrandForeground1, marginTop: 4 }}>
                  💊 {remainingRegrets} / {maxRegrets} 颗
                </div>
              </div>
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  background: 'var(--gold-soft-bg)',
                  border: '1px solid var(--gold-soft-bd)'
                }}
              >
                <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground2 }}>剩余转身名额</div>
                <div className="score-num" style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--gold-fg)', marginTop: 4 }}>
                  ★ {remainingTurns} / {maxTurns} 个
                </div>
              </div>
            </div>
          </motion.section>

          {/* Candidate Regret Actions */}
          <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>候选人转身状态管理</h3>
              <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
                未提交评分的候选人不支持使用后悔药
              </div>
            </div>

            <SegmentedSwitch<'missed' | 'turned'>
              layoutId="regret-mode-switch"
              ariaLabel="后悔药模式切换"
              value={regretMode}
              onChange={setRegretMode}
              options={[
                {
                  value: 'missed',
                  label: `看漏眼了 (${missedList.length})`,
                  subLabel: '未转身已打分 · 补录转身'
                },
                {
                  value: 'turned',
                  label: `看走眼了 (${turnedList.length})`,
                  subLabel: '已转身选手 · 取消转身'
                }
              ]}
            />

            {activeList.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: '0.84rem', color: tokens.colorNeutralForeground3 }}>
                {regretMode === 'missed'
                  ? '暂无「已打分但未转身」的候选人（未打分不支持使用后悔药）'
                  : '暂无已转身的候选人'}
              </div>
            ) : (
              <motion.div
                key={regretMode}
                variants={staggerFastContainer}
                initial="hidden"
                animate="show"
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                {activeList.map((c) => {
                  const isTurned = myTurns.has(c.id);
                  const mySc = roomView.myScores?.[c.id];
                  const isScored = mySc?.status === 'submitted';
                  const myScoreStr = isScored ? formatScoreInScale(mySc, myScale) : '';
                  const canAdd = !isClosed && !isTurned && isScored && remainingRegrets > 0 && remainingTurns > 0;
                  const canCancel = !isClosed && isTurned && isScored && remainingRegrets > 0;

                  return (
                    <motion.div
                      key={c.id}
                      variants={staggerCard}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 11,
                        background: tokens.colorNeutralBackground2,
                        border: `1px solid ${tokens.colorNeutralStroke2}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.95rem' }}>{c.name}</strong>
                          {c.id === roomView.room.activeCandidateId && (
                            <Badge appearance="tint" color="brand" size="small">
                              当前面试
                            </Badge>
                          )}
                          <Badge appearance="tint" color={isScored ? 'success' : 'subtle'} size="small">
                            {isScored ? myScoreStr : '未打分'}
                          </Badge>
                          {isTurned && (
                            <Badge
                              appearance="tint"
                              color="warning"
                              size="small"
                              style={{ background: 'var(--gold-soft-bg)', color: 'var(--gold-fg)' }}
                            >
                              ★ 已转身
                            </Badge>
                          )}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
                          {c.role || '未指定岗位'} · {isScored ? `我的打分 ${myScoreStr}` : '尚未提交评分'}
                        </div>
                      </div>

                      {isTurned ? (
                        <Button
                          size="small"
                          appearance="secondary"
                          disabled={!canCancel}
                          style={canCancel ? { color: '#e11d48', borderColor: 'rgba(225,29,72,0.35)' } : undefined}
                          onClick={() => onRequestRegret(c.id, 'cancel')}
                        >
                          {!isScored ? '未打分不可操作' : '取消转身'}
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          appearance="primary"
                          disabled={!canAdd}
                          style={canAdd ? { background: 'var(--gold-gradient)', border: 'none' } : undefined}
                          onClick={() => onRequestRegret(c.id, 'add')}
                        >
                          {remainingTurns <= 0 ? '名额已满' : '补录转身'}
                        </Button>
                      )}
                    </motion.div>
                  );
                })}
              </motion.div>
            )}
          </motion.section>

          {/* Regret History */}
          <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.02rem', fontWeight: 700 }}>后悔药使用记录</h3>
            {myRegrets.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: tokens.colorNeutralForeground3 }}>尚未使用过后悔药</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[...myRegrets].reverse().map((log, idx) => {
                  const isAdd = log.action === 'add';
                  return (
                    <div
                      key={log.id || `${log.candidateId}-${log.createdAt}-${idx}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: 9,
                        background: tokens.colorNeutralBackground2
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <Badge appearance="tint" color={isAdd ? 'warning' : 'danger'} size="small">
                          {isAdd ? '补录转身' : '取消转身'}
                        </Badge>
                        <strong>{log.candidateName}</strong>
                      </span>
                      {role === 'admin' && (
                        <span style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>
                          {formatTime(log.createdAt)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        </>
      )}

      {/* Admin Overview */}
      {role === 'admin' && (
        <motion.section variants={staggerCard} className="fluent-surface-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>全员转身与后悔药使用情况</h3>
            <Badge appearance="tint" color="brand">
              管理员视图
            </Badge>
          </div>
          {roomView.interviewers.length === 0 ? (
            <div style={{ fontSize: '0.84rem', color: tokens.colorNeutralForeground3 }}>暂无面试官加入房间</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {roomView.interviewers.map((intv) => (
                <div
                  key={intv.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: tokens.colorNeutralBackground2
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {intv.avatarUrl && (
                      <img
                        src={intv.avatarUrl}
                        alt=""
                        style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover' }}
                      />
                    )}
                    <div>
                      <strong style={{ fontSize: '0.92rem' }}>{intv.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3 }}>
                        已转身 {intv.turnedCount ?? 0} 人 · 剩余转身 {intv.remainingTurns ?? maxTurns} 次
                      </div>
                    </div>
                  </div>
                  <Badge appearance="tint" color="brand">
                    剩余后悔药 {intv.remainingRegrets ?? maxRegrets} 颗
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </motion.section>
      )}
    </motion.div>
  );
};
