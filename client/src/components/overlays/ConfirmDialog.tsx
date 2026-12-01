import React from 'react';
import { Button, Spinner, tokens } from '@fluentui/react-components';
import { FluentModal, type ModalIntent } from './FluentModal';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  description: React.ReactNode;
  subText?: React.ReactNode;
  intent?: ModalIntent;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  subText,
  intent = 'danger',
  confirmLabel = '确认执行',
  cancelLabel = '取消',
  loading = false
}) => {
  const confirmStyle: React.CSSProperties | undefined =
    intent === 'gold'
      ? {
          background: 'var(--gold-gradient)',
          color: '#ffffff',
          border: 'none'
        }
      : intent === 'danger'
      ? {
          background: '#e11d48',
          color: '#ffffff',
          border: 'none'
        }
      : undefined;

  return (
    <FluentModal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      intent={intent}
      maxWidth={430}
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            appearance="primary"
            style={confirmStyle}
            onClick={onConfirm}
            disabled={loading}
            icon={loading ? <Spinner size="tiny" /> : undefined}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.96rem', lineHeight: 1.5 }}>{description}</div>
        {subText && (
          <div
            style={{
              fontSize: '0.84rem',
              color: tokens.colorNeutralForeground3,
              background: tokens.colorNeutralBackground2,
              padding: '10px 12px',
              borderRadius: 10,
              lineHeight: 1.5
            }}
          >
            {subText}
          </div>
        )}
      </div>
    </FluentModal>
  );
};
