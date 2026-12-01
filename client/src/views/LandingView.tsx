import React from 'react';
import {
  Badge,
  Button,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
  Tab,
  TabList,
  tokens
} from '@fluentui/react-components';
import {
  ArrowRight20Regular,
  ClipboardCheckmark20Regular,
  Clock16Regular,
  Key20Regular,
  Person20Regular,
  ShieldKeyhole20Regular,
  SignOut20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular
} from '@fluentui/react-icons';
import type { AdminAuth, AvatarOption, Interviewer, RecentRoom, ScoreScale, ThemeMode } from '../types';
import { apiRequest, getRecentRooms, getSavedProfile } from '../lib/api';
import { SegmentedSwitch } from '../components/common/SegmentedSwitch';
import { AvatarPickerGrid } from '../components/common/AvatarPickerGrid';
import { notify } from '../components/overlays/ToastHost';

export interface LandingViewProps {
  initialRoomCode?: string;
  admin: AdminAuth | null;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onJoinInterviewer: (params: {
    code: string;
    name: string;
    title: string;
    avatar: string | null;
    scoreScale: ScoreScale;
  }) => Promise<void>;
  onAdminLogin: (username: string, password: string) => Promise<void>;
  onEnterAdminConsole: () => void;
  onAdminLogout: () => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  initialRoomCode = '',
  admin,
  themeMode,
  onToggleTheme,
  onJoinInterviewer,
  onAdminLogin,
  onEnterAdminConsole,
  onAdminLogout
}) => {
  const savedProfile = React.useMemo(() => getSavedProfile(), []);
  const [joinCode, setJoinCode] = React.useState(initialRoomCode);
  const [joinName, setJoinName] = React.useState(savedProfile.name || '');
  const [joinTitle, setJoinTitle] = React.useState(savedProfile.title || '');
  const [joinScale, setJoinScale] = React.useState<ScoreScale>(
    savedProfile.scoreScale === 5 || savedProfile.scoreScale === 10 || savedProfile.scoreScale === 100
      ? savedProfile.scoreScale
      : 100
  );
  const [scaleUserPicked, setScaleUserPicked] = React.useState(false);

  const [avatars, setAvatars] = React.useState<AvatarOption[]>([]);
  const [roomTitle, setRoomTitle] = React.useState<string | null>(null);
  const [avatarHint, setAvatarHint] = React.useState('请输入 6 位房间码加载可选角色头像');
  const [avatarStatus, setAvatarStatus] = React.useState<'idle' | 'loading' | 'ready' | 'existing' | 'error'>('idle');
  const [selectedAvatar, setSelectedAvatar] = React.useState<string | null>(null);
  const [existingInterviewer, setExistingInterviewer] = React.useState<Interviewer | null>(null);
  const [joining, setJoining] = React.useState(false);
  const [entry, setEntry] = React.useState<'interviewer' | 'admin'>('interviewer');

  const [adminUser, setAdminUser] = React.useState('admin');
  const [adminPass, setAdminPass] = React.useState('admin123');
  const [loggingIn, setLoggingIn] = React.useState(false);

  const [recentRooms, setRecentRooms] = React.useState<RecentRoom[]>(() => getRecentRooms());

  React.useEffect(() => {
    setRecentRooms(getRecentRooms());
  }, []);

  // Debounced fetch of avatars & existing interviewer match
  React.useEffect(() => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 6) {
      setAvatars([]);
      setRoomTitle(null);
      setSelectedAvatar(null);
      setExistingInterviewer(null);
      setAvatarStatus('idle');
      setAvatarHint('请输入 6 位房间码加载可选角色头像');
      return;
    }

    let cancelled = false;
    setAvatarStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const qs = joinName.trim() ? `?name=${encodeURIComponent(joinName.trim())}` : '';
        const data = await apiRequest<{
          roomTitle: string;
          avatars: AvatarOption[];
          existingInterviewer?: Interviewer | null;
        }>(`/api/rooms/${encodeURIComponent(code)}/avatars${qs}`);
        if (cancelled) return;

        setAvatars(data.avatars || []);
        setRoomTitle(data.roomTitle || null);
        const existing = data.existingInterviewer || null;
        setExistingInterviewer(existing);

        if (existing) {
          setSelectedAvatar(existing.avatar || null);
          if (!scaleUserPicked && existing.scoreScale) {
            setJoinScale(existing.scoreScale);
          }
          setAvatarStatus('existing');
          setAvatarHint(`已匹配房间内账号「${existing.name}」，加入后将直接登录原账号并保留历史评分与转身记录。`);
        } else {
          setSelectedAvatar((prev) => {
            const match = (data.avatars || []).find((a) => a.id === prev);
            return match && !match.taken ? prev : null;
          });
          setAvatarStatus('ready');
          setAvatarHint(`房间「${data.roomTitle}」· 请选择一个角色头像（同房间内不可重复选择）`);
        }
      } catch (err: any) {
        if (cancelled) return;
        setAvatars([]);
        setRoomTitle(null);
        setExistingInterviewer(null);
        setAvatarStatus('error');
        setAvatarHint(err?.message || '无法加载房间头像列表，请检查房间码');
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [joinCode, joinName, scaleUserPicked]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    const name = joinName.trim();
    const title = joinTitle.trim();
    if (code.length < 4) {
      notify.error('请输入完整的房间码');
      return;
    }
    if (!name) {
      notify.error('请输入您的姓名');
      return;
    }
    if (!existingInterviewer && !selectedAvatar) {
      notify.warning('初次加入房间请选择一个角色头像');
      return;
    }

    setJoining(true);
    try {
      await onJoinInterviewer({
        code,
        name,
        title,
        avatar: selectedAvatar,
        scoreScale: joinScale
      });
    } catch (err: any) {
      notify.error(err?.message || '加入房间失败');
    } finally {
      setJoining(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    try {
      await onAdminLogin(adminUser.trim(), adminPass);
    } catch (err: any) {
      notify.error(err?.message || '登录失败');
    } finally {
      setLoggingIn(false);
    }
  };

  return (
    <div className="entry-page">
      <header className="entry-header">
        <div className="entry-header-inner">
          <div className="entry-brand">
            <ClipboardCheckmark20Regular aria-hidden="true" />
            <span>SyncScore</span>
          </div>
          <Button
            appearance="subtle"
            className="touch-icon"
            icon={themeMode === 'dark' ? <WeatherSunny20Regular /> : <WeatherMoon20Regular />}
            onClick={onToggleTheme}
            aria-label={themeMode === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
          />
        </div>
      </header>

      <main className="entry-main">
        <h1>面试评分</h1>
        <TabList
          className="entry-tabs"
          selectedValue={entry}
          onTabSelect={(_, { value }) => setEntry(value === 'admin' ? 'admin' : 'interviewer')}
          aria-label="登录身份"
        >
          <Tab id="entry-interviewer-tab" value="interviewer" aria-controls="entry-interviewer-panel" icon={<Person20Regular />}>
            面试官
          </Tab>
          <Tab id="entry-admin-tab" value="admin" aria-controls="entry-admin-panel" icon={<ShieldKeyhole20Regular />}>
            管理员
          </Tab>
        </TabList>

        <section
          className="entry-panel"
          id="entry-interviewer-panel"
          role="tabpanel"
          aria-labelledby="entry-interviewer-tab"
          hidden={entry !== 'interviewer'}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16
            }}
          >
            <div>
              <h2>加入面试房间</h2>
              {roomTitle && (
                <div style={{ fontSize: '0.8rem', color: tokens.colorBrandForeground1, marginTop: 2 }}>
                  已匹配房间：{roomTitle}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleJoinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Field label="6 位房间码" required>
              <Input
                size="large"
                value={joinCode}
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                placeholder="例如：K7M4P9"
                contentBefore={<Key20Regular />}
                input={{
                  style: {
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                    fontWeight: 700,
                    letterSpacing: '0.18em',
                    textTransform: 'uppercase'
                  }
                }}
                onChange={(_, d) =>
                  setJoinCode(d.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                required
              />
            </Field>

            <div className="entry-profile">
              <Field label="姓名" required>
                <Input
                  size="large"
                  value={joinName}
                  autoComplete="name"
                  placeholder="例如：张工 / Alice"
                  contentBefore={<Person20Regular />}
                  onChange={(_, d) => setJoinName(d.value)}
                  required
                />
              </Field>
              <Field label="岗位或头衔（选填）">
                <Input
                  size="large"
                  value={joinTitle}
                  autoComplete="organization-title"
                  placeholder="例如：技术总监 / HRBP"
                  onChange={(_, d) => setJoinTitle(d.value)}
                />
              </Field>
            </div>

            {/* Scoring Scale Selector */}
            <Field label="评分量表">
              <SegmentedSwitch<ScoreScale>
                layoutId="join-scale-selector"
                ariaLabel="打分模式"
                value={joinScale}
                onChange={(val) => {
                  setJoinScale(val);
                  setScaleUserPicked(true);
                }}
                options={[
                  { value: 5, label: '5分制', subLabel: '0 - 5 分' },
                  { value: 10, label: '10分制', subLabel: '0 - 10 分' },
                  { value: 100, label: '100分制', subLabel: '0 - 100 分' }
                ]}
              />
            </Field>

            {/* Character Avatar Picker */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>选择角色头像（同房间内不可重复）</span>
                <Badge
                  appearance="tint"
                  color={
                    avatarStatus === 'existing'
                      ? 'success'
                      : avatarStatus === 'error'
                      ? 'danger'
                      : selectedAvatar
                      ? 'brand'
                      : 'subtle'
                  }
                >
                  {avatarStatus === 'loading'
                    ? '加载中...'
                    : avatarStatus === 'existing'
                    ? '已有账号直连'
                    : avatarStatus === 'error'
                    ? '房间无效'
                    : selectedAvatar
                    ? '已选角色'
                    : '未选择'}
                </Badge>
              </div>

              {avatarStatus === 'existing' ? (
                <MessageBar intent="success">
                  <MessageBarBody>{avatarHint}</MessageBarBody>
                </MessageBar>
              ) : avatarStatus === 'error' ? (
                <MessageBar intent="error">
                  <MessageBarBody>{avatarHint}</MessageBarBody>
                </MessageBar>
              ) : (
                <div style={{ fontSize: '0.8rem', color: tokens.colorNeutralForeground3 }}>
                  {avatarHint}
                </div>
              )}

              {avatarStatus === 'loading' ? (
                <div style={{ padding: 20, display: 'flex', justifyContent: 'center' }}>
                  <Spinner size="small" label="正在获取房间角色头像..." />
                </div>
              ) : (
                avatars.length > 0 && (
                  <AvatarPickerGrid
                    avatars={avatars}
                    selectedAvatar={selectedAvatar}
                    lockedToExisting={Boolean(existingInterviewer)}
                    onSelect={setSelectedAvatar}
                  />
                )
              )}
            </div>

            <Button
              type="submit"
              appearance="primary"
              size="large"
              disabled={joining}
              icon={joining ? <Spinner size="tiny" /> : <ArrowRight20Regular />}
              iconPosition="after"
              style={{ width: '100%', minHeight: 44 }}
            >
              {existingInterviewer ? '直连原账号进入房间' : '加入面试房间'}
            </Button>
          </form>

          {recentRooms.length > 0 && (
            <div
              style={{
                marginTop: 18,
                paddingTop: 14,
                borderTop: `1px solid ${tokens.colorNeutralStroke2}`
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.8rem',
                  color: tokens.colorNeutralForeground3,
                  marginBottom: 8
                }}
              >
                <Clock16Regular />
                <span>最近加入的房间</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {recentRooms.map((r) => (
                  <Button
                    key={r.code}
                    size="small"
                    appearance="secondary"
                    onClick={() => setJoinCode(r.code)}
                  >
                    <strong style={{ fontFamily: 'monospace' }}>{r.code}</strong>
                    <span style={{ marginLeft: 5, opacity: 0.8 }}>{r.title || '面试房间'}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section
          className="entry-panel"
          id="entry-admin-panel"
          role="tabpanel"
          aria-labelledby="entry-admin-tab"
          hidden={entry !== 'admin'}
        >
          <h2 className="entry-admin-title">管理员控制台</h2>

          {admin ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <MessageBar intent="success">
                <MessageBarBody>
                  已登录管理员账号：<strong>{admin.username}</strong>
                </MessageBarBody>
              </MessageBar>
              <Button
                appearance="primary"
                size="large"
                icon={<ArrowRight20Regular />}
                iconPosition="after"
                onClick={onEnterAdminConsole}
                style={{ width: '100%', minHeight: 44 }}
              >
                进入管理员控制台
              </Button>
              <Button
                appearance="subtle"
              size="large"
                icon={<SignOut20Regular />}
                onClick={onAdminLogout}
                style={{ width: '100%' }}
              >
                退出管理员登录
              </Button>
            </div>
          ) : (
            <form onSubmit={handleAdminSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="管理员账号" required>
                <Input
                  size="large"
                  value={adminUser}
                  autoComplete="username"
                  onChange={(_, d) => setAdminUser(d.value)}
                  required
                />
              </Field>
              <Field label="密码" required>
                <Input
                  size="large"
                  type="password"
                  value={adminPass}
                  autoComplete="current-password"
                  onChange={(_, d) => setAdminPass(d.value)}
                  required
                />
              </Field>
              <Button
                type="submit"
                appearance="secondary"
                size="large"
                disabled={loggingIn}
                icon={loggingIn ? <Spinner size="tiny" /> : undefined}
                style={{ width: '100%', minHeight: 44 }}
              >
                登录管理后台
              </Button>
              <div
                style={{
                  fontSize: '0.78rem',
                  color: tokens.colorNeutralForeground3,
                  textAlign: 'center'
                }}
              >
                默认管理员账号：<code>admin</code> / 初始密码：<code>admin123</code>（登录后可修改）
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
};
