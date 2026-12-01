import React from 'react';
import { motion } from 'framer-motion';
import { tokens } from '@fluentui/react-components';
import { springSnappy } from '../../motion/variants';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  subLabel?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedSwitchProps<T extends string | number> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Optional identifier retained for API compatibility; slider uses local X-only transform (no global layoutId). */
  layoutId?: string;
  size?: 'xs' | 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
}

export function SegmentedSwitch<T extends string | number>({
  options,
  value,
  onChange,
  size = 'md',
  fullWidth = true,
  ariaLabel
}: SegmentedSwitchProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const count = Math.max(1, options.length);
  const isXs = size === 'xs';

  return (
    <div
      style={{
        padding: isXs ? 3 : 4,
        borderRadius: isXs ? 10 : 12,
        background: tokens.colorNeutralBackground3,
        border: `1px solid ${tokens.colorNeutralStroke2}`,
        width: fullWidth ? '100%' : 'auto',
        display: fullWidth ? 'block' : 'inline-block'
      }}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
          alignItems: 'stretch',
          gap: 0,
          width: '100%'
        }}
      >
        {/* Single persistent thumb sliding strictly horizontally in local track coordinates */}
        <motion.div
          aria-hidden="true"
          initial={false}
          animate={{ x: `${activeIndex * 100}%` }}
          transition={springSnappy}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: `${100 / count}%`,
            borderRadius: isXs ? 7 : 9,
            background: tokens.colorNeutralBackground1,
            boxShadow: tokens.shadow4,
            border: `1px solid ${tokens.colorNeutralStroke2}`,
            pointerEvents: 'none',
            zIndex: 0
          }}
        />

        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={opt.disabled}
              onClick={() => !opt.disabled && onChange(opt.value)}
              style={{
                position: 'relative',
                zIndex: 1,
                border: 'none',
                background: 'transparent',
                cursor: opt.disabled ? 'not-allowed' : 'pointer',
                padding: isXs ? '4px 10px' : size === 'sm' ? '7px 10px' : '9px 12px',
                borderRadius: isXs ? 7 : 9,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                color: active ? tokens.colorBrandForeground1 : tokens.colorNeutralForeground2,
                fontWeight: active ? 700 : 600,
                fontSize: isXs ? '0.78rem' : size === 'sm' ? '0.82rem' : '0.88rem',
                lineHeight: isXs ? 1.2 : undefined,
                transition: 'color 150ms ease',
                opacity: opt.disabled ? 0.5 : 1,
                userSelect: 'none'
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                {opt.label}
                {opt.badge}
              </span>
              {opt.subLabel && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 500,
                    color: active ? tokens.colorNeutralForeground2 : tokens.colorNeutralForeground3,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '100%'
                  }}
                >
                  {opt.subLabel}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
