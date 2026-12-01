import React from 'react';
import { motion } from 'framer-motion';
import { tokens } from '@fluentui/react-components';
import { Checkmark12Filled } from '@fluentui/react-icons';
import type { AvatarOption } from '../../types';
import { staggerFastContainer, staggerPopItem } from '../../motion/variants';

export interface AvatarPickerGridProps {
  avatars: AvatarOption[];
  selectedAvatar: string | null;
  lockedToExisting?: boolean;
  compact?: boolean;
  onSelect: (avatarId: string) => void;
}

export const AvatarPickerGrid: React.FC<AvatarPickerGridProps> = ({
  avatars,
  selectedAvatar,
  lockedToExisting = false,
  compact = false,
  onSelect
}) => {
  if (!avatars || avatars.length === 0) {
    return (
      <div
        style={{
          fontSize: '0.82rem',
          color: tokens.colorNeutralForeground3,
          padding: '12px 0'
        }}
      >
        暂无可用角色头像
      </div>
    );
  }

  return (
    <motion.div
      variants={staggerFastContainer}
      initial="hidden"
      animate="show"
      className="touch-scroll"
      style={{
        display: 'grid',
        gridTemplateColumns: compact
          ? 'repeat(auto-fill, minmax(56px, 1fr))'
          : 'repeat(auto-fill, minmax(64px, 1fr))',
        gap: 8,
        maxHeight: compact ? 220 : 244,
        overflowY: 'auto',
        padding: 4
      }}
    >
      {avatars.map((av) => {
        const isSelected = selectedAvatar === av.id;
        const isTakenByOther = Boolean(av.taken) && !isSelected;
        const disabled = isTakenByOther || (lockedToExisting && !isSelected);

        return (
          <motion.button
            key={av.id}
            variants={staggerPopItem}
            type="button"
            disabled={disabled}
            whileHover={!disabled ? { scale: 1.06, y: -2 } : undefined}
            whileTap={!disabled ? { scale: 0.95 } : undefined}
            onClick={() => !disabled && onSelect(av.id)}
            title={isTakenByOther ? `已被 ${av.takenBy || '他人'} 选择` : av.id}
            style={{
              position: 'relative',
              aspectRatio: '1 / 1',
              padding: 4,
              borderRadius: 12,
              border: isSelected
                ? `2.5px solid ${tokens.colorBrandBackground}`
                : `1px solid ${tokens.colorNeutralStroke2}`,
              background: isSelected
                ? tokens.colorBrandBackground2
                : tokens.colorNeutralBackground2,
              boxShadow: isSelected ? tokens.shadow8 : 'none',
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: isTakenByOther ? 0.48 : lockedToExisting && !isSelected ? 0.42 : 1,
              filter: isTakenByOther ? 'grayscale(0.75)' : 'none',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <img
              src={av.url}
              alt={av.id}
              loading="lazy"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: 8,
                pointerEvents: 'none'
              }}
            />
            {isSelected && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                style={{
                  position: 'absolute',
                  top: 3,
                  right: 3,
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  background: tokens.colorBrandBackground,
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.22)'
                }}
              >
                <Checkmark12Filled />
              </motion.span>
            )}
            {isTakenByOther && (
              <span
                style={{
                  position: 'absolute',
                  left: 2,
                  right: 2,
                  bottom: 2,
                  background: 'rgba(15, 23, 42, 0.78)',
                  color: '#fff',
                  fontSize: '0.66rem',
                  fontWeight: 600,
                  padding: '1px 4px',
                  borderRadius: 6,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  textAlign: 'center'
                }}
              >
                {av.takenBy || '已选'}
              </span>
            )}
          </motion.button>
        );
      })}
    </motion.div>
  );
};
