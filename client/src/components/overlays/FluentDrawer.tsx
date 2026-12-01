import React from 'react';
import { motion, type PanInfo } from 'framer-motion';
import { Button, tokens } from '@fluentui/react-components';
import { Dismiss20Regular } from '@fluentui/react-icons';
import { FLUENT_EASE_ACCELERATE, springDrawer } from '../../motion/variants';
import { useOverlayPresence } from './useOverlayPresence';

export interface FluentDrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  width?: number;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const FluentDrawer: React.FC<FluentDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  width = 480,
  headerExtra,
  footer,
  children
}) => {
  const [isMobile, setIsMobile] = React.useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const shouldRender = useOverlayPresence(open, 230, onClose);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (isMobile && (info.offset.y > 90 || info.velocity.y > 420)) {
      onClose();
    }
  };

  if (!shouldRender) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        display: 'flex',
        justifyContent: isMobile ? 'center' : 'flex-end',
        alignItems: isMobile ? 'flex-end' : 'stretch',
        pointerEvents: open ? 'auto' : 'none'
      }}
    >
      {/* Smoke Acrylic Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: open ? 1 : 0 }}
        transition={{ duration: open ? 0.2 : 0.18 }}
        onClick={() => open && onClose()}
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.36)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
          pointerEvents: open ? 'auto' : 'none'
        }}
      />

      {/* Slide + Spring Drawer Surface */}
      <motion.aside
        role="dialog"
        aria-modal="true"
        initial={isMobile ? { y: '100%' } : { x: '100%', opacity: 0.7 }}
        animate={
          open
            ? isMobile
              ? { y: 0, opacity: 1 }
              : { x: 0, opacity: 1 }
            : isMobile
            ? { y: '102%', opacity: 0.8 }
            : { x: '104%', opacity: 0.6 }
        }
        transition={
          open
            ? springDrawer
            : { duration: 0.2, ease: FLUENT_EASE_ACCELERATE }
        }
        drag={isMobile && open ? 'y' : false}
        dragConstraints={isMobile ? { top: 0, bottom: 0 } : undefined}
        dragElastic={isMobile ? { top: 0.04, bottom: 0.45 } : undefined}
        onDragEnd={handleDragEnd}
        style={{
          position: 'relative',
          zIndex: 1,
          width: isMobile ? '100%' : `min(${width}px, 94vw)`,
          height: isMobile ? 'auto' : '100%',
          minHeight: isMobile ? '60dvh' : undefined,
          maxHeight: isMobile ? '88dvh' : '100dvh',
          background: tokens.colorNeutralBackground1,
          color: tokens.colorNeutralForeground1,
          borderTopLeftRadius: isMobile ? 18 : 14,
          borderTopRightRadius: isMobile ? 18 : 0,
          borderBottomLeftRadius: isMobile ? 0 : 14,
          borderLeft: isMobile ? 'none' : `1px solid ${tokens.colorNeutralStroke2}`,
          borderTop: isMobile ? `1px solid ${tokens.colorNeutralStroke2}` : 'none',
          boxShadow: tokens.shadow64,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          paddingBottom: isMobile ? 'var(--safe-bottom)' : 0,
          pointerEvents: open ? 'auto' : 'none'
        }}
      >
        {/* Mobile Drag Handle */}
        {isMobile && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              padding: '10px 0 4px',
              cursor: 'grab'
            }}
          >
            <div
              style={{
                width: 40,
                height: 4,
                borderRadius: 999,
                background: tokens.colorNeutralStroke1
              }}
            />
          </div>
        )}

        {/* Acrylic Sticky Header */}
        <div
          className="fluent-acrylic"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            padding: isMobile ? '10px 18px 14px' : '18px 22px 16px',
            borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
            flexShrink: 0
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, lineHeight: 1.3 }}>
              {title}
            </div>
            {subtitle && (
              <div
                style={{
                  fontSize: '0.82rem',
                  color: tokens.colorNeutralForeground3,
                  marginTop: 4
                }}
              >
                {subtitle}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {headerExtra}
            <Button
              appearance="subtle"
              icon={<Dismiss20Regular />}
              aria-label="关闭抽屉"
              onClick={onClose}
            />
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          className="touch-scroll"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '16px 18px 20px' : '20px 22px'
          }}
        >
          {children}
        </div>

        {/* Optional Footer */}
        {footer && (
          <div
            className="fluent-acrylic"
            style={{
              padding: isMobile ? '12px 18px' : '14px 22px',
              borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: 10,
              flexShrink: 0
            }}
          >
            {footer}
          </div>
        )}
      </motion.aside>
    </div>
  );
};
