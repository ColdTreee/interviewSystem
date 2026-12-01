import React from 'react';
import { motion } from 'framer-motion';
import {
  Badge,
  Button,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
  tokens
} from '@fluentui/react-components';
import {
  ArrowRight20Regular,
  Clock16Regular,
  Key20Regular,
  Person20Regular,
  ShieldKeyhole20Regular,
  SignOut20Regular,
  Sparkle20Filled,
  WeatherMoon20Regular,
  WeatherSunny20Regular
} from '@fluentui/react-icons';
import type { AdminAuth, AvatarOption, Interviewer, RecentRoom, ScoreScale, ThemeMode } from '../types';
import { apiRequest, getRecentRooms, getSavedProfile } from '../lib/api';
import { SegmentedSwitch } from '../components/common/SegmentedSwitch';
import { AvatarPickerGrid } from '../components/common/AvatarPickerGrid';
import { notify } from '../components/overlays/ToastHost';
import { staggerCard, staggerContainer } from '../motion/variants';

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
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '20px 16px 36px' }}>
      <div style={{ width: '100%', maxWidth: 1080, margin: '0 auto', flex: 1 }}>
        {/* Top Utility Strip */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20
          }}
        >
          <div
            className="fluent-acrylic"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: 999,
              border: `1px solid ${tokens.colorNeutralStroke2}`,
              fontSize: '0.82rem',
              fontWeight: 600,
              color: tokens.colorBrandForeground1,
              boxShadow: tokens.shadow2
            }}
          >
            <Sparkle20Filled style={{ fontSize: 16 }} />
            <span>SyncScore · Fluent 2 实时协同面试评分</span>
          </div>

          <Button
            appearance="subtle"
            icon={themeMode === 'dark' ? <WeatherSunny20Regular /> : <WeatherMoon20Regular />}
            onClick={onToggleTheme}
            aria-label="切换明暗主题"
          >
            {themeMode === 'dark' ? '浅色' : '深色'}
          </Button>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          style={{ display: 'flex', flexDirection: 'column', gap: 22 }}
        >
          {/* Hero Section */}
          <motion.header variants={staggerCard} style={{ textAlign: 'center', padding: '6px 0 4px' }}>
            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(1.7rem, 3.6vw, 2.55rem)',
                fontWeight: 700,
                letterSpacing: '-0.02em',
                lineHeight: 1.2
              }}
            >
              多面试官低延迟同步打分
            </h1>
            <p
              style={{
                margin: '10px auto 0',
                maxWidth: 660,
                color: tokens.colorNeutralForeground2,
                fontSize: '0.96rem',
                lineHeight: 1.6
              }}
            >
              输入管理员提供的 6 位房间码并选择专属角色头像即可加入面试，实时同步多维能力雷达图、转身意向与多面 Rasch 校准排行榜。
            </p>
          </motion.header>

          {/* 2-Column Responsive Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
              gap: 20,
              alignItems: 'start'
            }}
          >
            {/* Card 1: Interviewer Join Room */}
            <motion.section
              variants={staggerCard}
              className="fluent-surface-card"
              style={{ padding: '22px 22px 24px', gridColumn: 'span 1' }}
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
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>面试官加入房间</h2>
                  {roomTitle && (
                    <div style={{ fontSize: '0.8rem', color: tokens.colorBrandForeground1, marginTop: 2 }}>
                      已匹配房间：{roomTitle}
                    </div>
                  )}
                </div>
                <Badge appearance="tint" color="brand" shape="rounded">
                  房间码配对
                </Badge>
              </div>

              <form onSubmit={handleJoinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label="6 位房间码" required>
                  <Input
                    size="large"
                    value={joinCode}
                    maxLength={6}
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

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: 12
                  }}
                >
                  <Field label="您的姓名（同房间唯一）" required>
                    <Input
                      value={joinName}
                      placeholder="例如：张工 / Alice"
                      contentBefore={<Person20Regular />}
                      onChange={(_, d) => setJoinName(d.value)}
                      required
                    />
                  </Field>
                  <Field label="对应岗位 / 头衔（选填）">
                    <Input
                      value={joinTitle}
                      placeholder="例如：技术总监 / HRBP"
                      onChange={(_, d) => setJoinTitle(d.value)}
                    />
                  </Field>
                </div>

                {/* Scoring Scale Selector */}
                <Field label="选择打分模式（个人打分页按此展示，排行榜统一百分制）">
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
            </motion.section>

            {/* Card 2: Admin Console Entry */}
            <motion.section
              variants={staggerCard}
              className="fluent-surface-card"
              style={{ padding: '22px 22px 24px' }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShieldKeyhole20Regular style={{ color: tokens.colorBrandForeground1 }} />
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>管理员控制台</h2>
                </div>
                <Badge appearance="tint" color="subtle" shape="rounded">
                  创建与管理
                </Badge>
              </div>
              <p
                style={{
                  margin: '0 0 16px',
                  fontSize: '0.88rem',
                  color: tokens.colorNeutralForeground2,
                  lineHeight: 1.55
                }}
              >
                使用管理员账号创建面试房间、生成 6 位房间码、自定义五维/六维评分维度与权重、实时推进候选人进度及本地 JSON/CSV 归档导出。
              </p>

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
                      value={adminUser}
                      autoComplete="username"
                      onChange={(_, d) => setAdminUser(d.value)}
                      required
                    />
                  </Field>
                  <Field label="密码" required>
                    <Input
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
            </motion.section>
          </div>

          <motion.footer
            variants={staggerCard}
            style={{
              textAlign: 'center',
              fontSize: '0.8rem',
              color: tokens.colorNeutralForeground3,
              paddingTop: 10
            }}
          >
            适配桌面端、Android 与 iOS 移动浏览器 · 实时 WebSocket 毫秒级同步 · 多面 Rasch 校准 · 本地 JSON/CSV 持久化
          </motion.footer>
        </motion.div>
      </div>
    </div>
  );
};
