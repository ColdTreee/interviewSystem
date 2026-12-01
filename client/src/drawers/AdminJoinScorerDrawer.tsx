import React from 'react';
import { Button, Field, Input, Spinner, tokens } from '@fluentui/react-components';
import type { AvatarOption, Interviewer, RoomView, ScoreScale } from '../types';
import { apiRequest } from '../lib/api';
import { FluentDrawer } from '../components/overlays/FluentDrawer';
import { SegmentedSwitch } from '../components/common/SegmentedSwitch';
import { AvatarPickerGrid } from '../components/common/AvatarPickerGrid';
import { notify } from '../components/overlays/ToastHost';

export interface AdminJoinScorerDrawerProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  onJoined: (interviewer: Interviewer, view: RoomView) => void;
}

export const AdminJoinScorerDrawer: React.FC<AdminJoinScorerDrawerProps> = ({
  open,
  onClose,
  roomCode,
  onJoined
}) => {
  const [name, setName] = React.useState('主面试官');
  const [scoreScale, setScoreScale] = React.useState<ScoreScale>(100);
  const [avatars, setAvatars] = React.useState<AvatarOption[]>([]);
  const [selectedAvatar, setSelectedAvatar] = React.useState<string | null>(null);
  const [lockedExisting, setLockedExisting] = React.useState(false);
  const [loadingAvatars, setLoadingAvatars] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open || !roomCode) return;
    let cancelled = false;
    setLoadingAvatars(true);
    const timer = setTimeout(async () => {
      try {
        const qs = name.trim() ? `?name=${encodeURIComponent(name.trim())}` : '';
        const data = await apiRequest<{
          avatars: AvatarOption[];
          existingInterviewer?: Interviewer | null;
        }>(`/api/rooms/${encodeURIComponent(roomCode)}/avatars${qs}`);
        if (cancelled) return;
        setAvatars(data.avatars || []);
        if (data.existingInterviewer) {
          setSelectedAvatar(data.existingInterviewer.avatar || null);
          setLockedExisting(true);
        } else {
          setLockedExisting(false);
          setSelectedAvatar((prev) => {
            const found = (data.avatars || []).find((a) => a.id === prev);
            if (found && !found.taken) return prev;
            return (data.avatars || []).find((a) => !a.taken)?.id || null;
          });
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingAvatars(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, roomCode, name]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notify.error('请输入您的面试官姓名');
      return;
    }
    if (!lockedExisting && !selectedAvatar) {
      notify.warning('请选择一个角色头像');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ interviewer: Interviewer; view: RoomView }>(
        `/api/rooms/${encodeURIComponent(roomCode)}/join`,
        {
          method: 'POST',
          body: { name: name.trim(), title: '主面试官', avatar: selectedAvatar, scoreScale }
        }
      );
      notify.success(`已作为「${res.interviewer.name}」加入参与打分`);
      onJoined(res.interviewer, res.view);
      onClose();
    } catch (err: any) {
      notify.error(err?.message || '加入打分失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FluentDrawer
      open={open}
      onClose={onClose}
      title="管理员加入参与打分"
      subtitle="选择角色头像与个人打分制式后，您也可进行实时评分、转身与使用后悔药"
      width={460}
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={submitting}>
            取消
          </Button>
          <Button
            appearance="primary"
            onClick={handleSubmit}
            disabled={submitting}
            icon={submitting ? <Spinner size="tiny" /> : undefined}
          >
            确认加入打分
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="面试官姓名" required>
          <Input value={name} onChange={(_, d) => setName(d.value)} required />
        </Field>

        <Field label="选择个人打分模式">
          <SegmentedSwitch<ScoreScale>
            layoutId="admin-attach-scale"
            size="sm"
            value={scoreScale}
            onChange={setScoreScale}
            options={[
              { value: 5, label: '5分制' },
              { value: 10, label: '10分制' },
              { value: 100, label: '100分制' }
            ]}
          />
        </Field>

        <div>
          <div style={{ fontSize: '0.86rem', fontWeight: 600, marginBottom: 8 }}>
            选择专属角色头像
            {lockedExisting && (
              <span style={{ marginLeft: 8, color: tokens.colorBrandForeground1, fontSize: '0.78rem' }}>
                （已匹配同名账号原头像）
              </span>
            )}
          </div>
          {loadingAvatars ? (
            <div style={{ padding: 20, display: 'flex', justifyContent: 'center' }}>
              <Spinner size="small" />
            </div>
          ) : (
            <AvatarPickerGrid
              avatars={avatars}
              selectedAvatar={selectedAvatar}
              lockedToExisting={lockedExisting}
              compact
              onSelect={setSelectedAvatar}
            />
          )}
        </div>
      </form>
    </FluentDrawer>
  );
};
