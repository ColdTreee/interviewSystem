import React from 'react';
import { motion } from 'framer-motion';
import { Badge, tokens } from '@fluentui/react-components';
import type { Criterion } from '../../types';
import { DIMENSION_COLORS } from '../../theme/fluentTheme';
import { springGentle } from '../../motion/variants';

export const WeightAllocationBar: React.FC<{ criteria: Criterion[] }> = ({ criteria }) => {
  const total = criteria.reduce((sum, c) => sum + Math.max(0, Number(c.weight) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
        <span style={{ color: tokens.colorNeutralForeground3 }}>维度权重分配预览</span>
        <Badge
          appearance="tint"
          color={total === 100 ? 'success' : total > 0 ? 'informative' : 'danger'}
          size="small"
        >
          权重合计 {total}
          {total === 100 ? '%（标准）' : '（自动按比例加权）'}
        </Badge>
      </div>

      <div
        style={{
          height: 10,
          borderRadius: 999,
          background: tokens.colorNeutralBackground4,
          overflow: 'hidden',
          display: 'flex',
          gap: 2,
          padding: 1
        }}
      >
        {criteria.map((c, idx) => {
          const w = Math.max(0, Number(c.weight) || 0);
          const pct = total > 0 ? (w / total) * 100 : 0;
          return (
            <motion.div
              key={c.id}
              title={`${c.name || `维度${idx + 1}`}: ${pct.toFixed(1)}%`}
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={springGentle}
              style={{
                height: '100%',
                borderRadius: 999,
                background: DIMENSION_COLORS[idx % DIMENSION_COLORS.length],
                minWidth: pct > 0 ? 4 : 0
              }}
            />
          );
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {criteria.map((c, idx) => {
          const w = Math.max(0, Number(c.weight) || 0);
          const pct = total > 0 ? Math.round((w / total) * 100) : 0;
          return (
            <span
              key={c.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: '0.75rem',
                color: tokens.colorNeutralForeground2
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: DIMENSION_COLORS[idx % DIMENSION_COLORS.length]
                }}
              />
              {c.name || `维度${idx + 1}`} {pct}%
            </span>
          );
        })}
      </div>
    </div>
  );
};
