import React from 'react';
import { Button, Field, Input, Spinner } from '@fluentui/react-components';
import { FluentModal } from '../components/overlays/FluentModal';
import { apiRequest } from '../lib/api';
import { notify } from '../components/overlays/ToastHost';

export interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({ open, onClose }) => {
  const [oldPassword, setOldPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setOldPassword('');
      setNewPassword('');
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 4) {
      notify.warning('新密码至少需要 4 位字符');
      return;
    }
    setLoading(true);
    try {
      await apiRequest('/api/admin/password', {
        method: 'POST',
        body: { oldPassword, newPassword }
      });
      notify.success('管理员密码已更新');
      onClose();
    } catch (err: any) {
      notify.error(err?.message || '修改密码失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <FluentModal
      open={open}
      onClose={onClose}
      title="修改管理员密码"
      intent="brand"
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={loading}>
            取消
          </Button>
          <Button
            appearance="primary"
            onClick={handleSubmit}
            disabled={loading}
            icon={loading ? <Spinner size="tiny" /> : undefined}
          >
            确认修改
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="原密码" required>
          <Input
            type="password"
            value={oldPassword}
            onChange={(_, d) => setOldPassword(d.value)}
            required
          />
        </Field>
        <Field label="新密码（至少 4 位）" required>
          <Input
            type="password"
            minLength={4}
            value={newPassword}
            onChange={(_, d) => setNewPassword(d.value)}
            required
          />
        </Field>
      </form>
    </FluentModal>
  );
};
