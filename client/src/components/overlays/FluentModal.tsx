import React from 'react';
import { motion } from 'framer-motion';
import { Button, tokens } from '@fluentui/react-components';
import {
  Dismiss20Regular,
  ShieldLock24Filled,
  Star24Filled,
  Warning24Filled
} from '@fluentui/react-icons';
import { FLUENT_EASE_STANDARD, springModal } from '../../motion/variants';
import { useOverlayPresence } from './useOverlayPresence';

export type ModalIntent = 'brand' | 'gold' | 'warning' | 'danger';

export interface FluentModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  intent?: ModalIntent;
  maxWidth?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const MODAL_INTENT_META: Record<ModalIntent, { icon: React.ReactNode; bg: string; color: string }> = {
  brand: {
    icon: <ShieldLock24Filled />,
    bg: 'rgba(15, 108, 189, 0.12)',
    color: '#0f6cbd'
  },
  gold: {
    icon: <Star24Filled />,
    bg: 'rgba(245, 158, 11, 0.16)',
    color: '#ea580c'
  },
  warning: {
    icon: <Warning24Filled />,
    bg: 'rgba(245, 158, 11, 0.14)',
    color: '#d97706'
  },
  danger: {
    icon: <Warning24Filled />,
    bg: 'rgba(225, 29, 72, 0.13)',
    color: '#e11d48'
  }
};

export const FluentModal: React.FC<FluentModalProps> = ({
  open,
  onClose,
  title,
  intent = 'brand',
  maxWidth = 440,
  footer,
  children
}) => {
  const shouldRender = useOverlayPresence(open, 180, onClose);

  if (!shouldRender) return null;

  const meta = MODAL_INTENT_META[intent];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        pointerEvents: open ? 'auto' : 'none'
      }}
    >
      {/* Acrylic Smoke Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: open ? 1 : 0 }}
        transition={{ duration: open ? 0.18 : 0.15 }}
        onClick={() => open && onClose()}
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.45)',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          pointerEvents: open ? 'auto' : 'none'
        }}
      />

      {/* Scale + Spring Dialog Surface */}
      <motion.div
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0, scale: 0.88, y: 14 }}
        animate={
          open
            ? { opacity: 1, scale: 1, y: 0 }
            : { opacity: 0, scale: 0.94, y: 8 }
        }
        transition={
          open
            ? springModal
            : { duration: 0.14, ease: FLUENT_EASE_STANDARD }
        }
        style={{
          position: 'relative',
          zIndex: 1,
          width: `min(${maxWidth}px, 100%)`,
          maxHeight: '90dvh',
          background: tokens.colorNeutralBackground1,
          color: tokens.colorNeutralForeground1,
          borderRadius: 14,
          border: `1px solid ${tokens.colorNeutralStroke2}`,
          boxShadow: tokens.shadow64,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          pointerEvents: open ? 'auto' : 'none'
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '18px 20px 14px',
            borderBottom: `1px solid ${tokens.colorNeutralStroke2}`
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <motion.div
              initial={{ scale: 0.6, rotate: -14 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 520, damping: 22, delay: 0.05 }}
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: meta.bg,
                color: meta.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {meta.icon}
            </motion.div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.3 }}>
              {title}
            </div>
          </div>
          <Button
            appearance="subtle"
            icon={<Dismiss20Regular />}
            aria-label="关闭弹窗"
            onClick={onClose}
          />
        </div>

        <div style={{ padding: '18px 20px', overflowY: 'auto' }}>{children}</div>

        {footer && (
          <div
            style={{
              padding: '12px 20px 16px',
              borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
              background: tokens.colorNeutralBackground2,
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10
            }}
          >
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  );
};
