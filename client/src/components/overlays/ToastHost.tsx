import React from 'react';
import { Toaster, toast } from 'sonner';
import { Button, tokens } from '@fluentui/react-components';
import {
  CheckmarkCircle20Filled,
  Dismiss16Regular,
  DismissCircle20Filled,
  Info20Filled,
  Star20Filled,
  Warning20Filled
} from '@fluentui/react-icons';
import type { ThemeMode } from '../../types';

export type ToastIntent = 'success' | 'info' | 'warning' | 'error' | 'gold';

export interface NotifyOptions {
  description?: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

const INTENT_STYLES: Record<
  ToastIntent,
  { accent: string; icon: React.ReactNode; bgTint: string }
> = {
  success: {
    accent: '#10b981',
    bgTint: 'rgba(16, 185, 129, 0.12)',
    icon: <CheckmarkCircle20Filled style={{ color: '#10b981', flexShrink: 0 }} />
  },
  info: {
    accent: '#0f6cbd',
    bgTint: 'rgba(15, 108, 189, 0.12)',
    icon: <Info20Filled style={{ color: '#0f6cbd', flexShrink: 0 }} />
  },
  warning: {
    accent: '#f59e0b',
    bgTint: 'rgba(245, 158, 11, 0.14)',
    icon: <Warning20Filled style={{ color: '#f59e0b', flexShrink: 0 }} />
  },
  error: {
    accent: '#e11d48',
    bgTint: 'rgba(225, 29, 72, 0.12)',
    icon: <DismissCircle20Filled style={{ color: '#e11d48', flexShrink: 0 }} />
  },
  gold: {
    accent: '#ea580c',
    bgTint: 'rgba(245, 158, 11, 0.18)',
    icon: <Star20Filled style={{ color: '#f59e0b', flexShrink: 0 }} />
  }
};

function dispatchFluentToast(title: string, intent: ToastIntent, options: NotifyOptions = {}) {
  const meta = INTENT_STYLES[intent];
  return toast.custom(
    (t) => (
      <div
        role="status"
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          width: 'min(368px, calc(100vw - 24px))',
          padding: '12px 14px',
          borderRadius: 12,
          background: 'var(--fluent-acrylic-bg)',
          backdropFilter: 'blur(20px) saturate(180%)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%)',
          border: `1px solid var(--fluent-acrylic-border)`,
          borderLeft: `4px solid ${meta.accent}`,
          boxShadow: tokens.shadow16,
          color: tokens.colorNeutralForeground1
        }}
      >
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: meta.bgTint,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            marginTop: 1
          }}
        >
          {meta.icon}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: '0.88rem',
              lineHeight: 1.35,
              wordBreak: 'break-word'
            }}
          >
            {title}
          </div>
          {options.description && (
            <div
              style={{
                fontSize: '0.78rem',
                color: tokens.colorNeutralForeground3,
                marginTop: 3,
                lineHeight: 1.4
              }}
            >
              {options.description}
            </div>
          )}
          {options.action && (
            <div style={{ marginTop: 8 }}>
              <Button
                size="small"
                appearance="primary"
                onClick={() => {
                  options.action?.onClick();
                  toast.dismiss(t);
                }}
              >
                {options.action.label}
              </Button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => toast.dismiss(t)}
          aria-label="关闭提示"
          style={{
            background: 'transparent',
            border: 'none',
            color: tokens.colorNeutralForeground3,
            cursor: 'pointer',
            padding: 4,
            borderRadius: 6,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Dismiss16Regular />
        </button>
      </div>
    ),
    {
      duration: options.duration ?? (intent === 'error' ? 4200 : 3200)
    }
  );
}

export const notify = {
  success: (title: string, opts?: NotifyOptions) => dispatchFluentToast(title, 'success', opts),
  info: (title: string, opts?: NotifyOptions) => dispatchFluentToast(title, 'info', opts),
  warning: (title: string, opts?: NotifyOptions) => dispatchFluentToast(title, 'warning', opts),
  error: (title: string, opts?: NotifyOptions) => dispatchFluentToast(title, 'error', opts),
  turnAround: (title: string, opts?: NotifyOptions) => dispatchFluentToast(title, 'gold', { duration: 4200, ...opts })
};

export const ToastHost: React.FC<{ themeMode: ThemeMode }> = ({ themeMode }) => {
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

  return (
    <Toaster
      theme={themeMode}
      position={isMobile ? 'top-center' : 'top-right'}
      visibleToasts={4}
      gap={10}
      offset={isMobile ? 'max(14px, env(safe-area-inset-top))' : '18px'}
      style={{ zIndex: 3000 }}
    />
  );
};
