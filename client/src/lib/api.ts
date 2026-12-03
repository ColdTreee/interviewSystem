import type { AdminAuth, RecentRoom, SavedProfile, ScoreDraft, ScoreScale, ThemeMode } from '../types';

const STORAGE_KEYS = {
  ADMIN_TOKEN: 'syncscore_admin_token',
  ADMIN_USER: 'syncscore_admin_user',
  INTERVIEWER_PROFILE: 'syncscore_interviewer_profile',
  ROOM_IDENTITIES: 'syncscore_room_identities',
  RECENT_ROOMS: 'syncscore_recent_rooms',
  SCORE_DRAFTS: 'syncscore_score_drafts',
  THEME_MODE: 'syncscore_theme_mode'
} as const;

export function getSavedTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(STORAGE_KEYS.THEME_MODE);
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE, mode);
  } catch {
    // ignore
  }
}

export function getAdminAuth(): AdminAuth | null {
  const token = localStorage.getItem(STORAGE_KEYS.ADMIN_TOKEN) || '';
  const username = localStorage.getItem(STORAGE_KEYS.ADMIN_USER) || '';
  return token ? { token, username } : null;
}

export function setAdminAuth(token: string, username: string): void {
  localStorage.setItem(STORAGE_KEYS.ADMIN_TOKEN, token);
  localStorage.setItem(STORAGE_KEYS.ADMIN_USER, username);
}

export function clearAdminAuth(): void {
  localStorage.removeItem(STORAGE_KEYS.ADMIN_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.ADMIN_USER);
}

export function getSavedProfile(): SavedProfile {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.INTERVIEWER_PROFILE) || '{}');
  } catch {
    return {};
  }
}

export function saveProfile(name: string, title: string, scoreScale: ScoreScale = 100): void {
  try {
    localStorage.setItem(STORAGE_KEYS.INTERVIEWER_PROFILE, JSON.stringify({ name, title, scoreScale }));
  } catch {
    // ignore
  }
}

export function getRoomInterviewerId(code: string): string | null {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.ROOM_IDENTITIES) || '{}');
    return map[code] || null;
  } catch {
    return null;
  }
}

export function saveRoomInterviewerId(code: string, interviewerId: string): void {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.ROOM_IDENTITIES) || '{}');
    map[code] = interviewerId;
    localStorage.setItem(STORAGE_KEYS.ROOM_IDENTITIES, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getRecentRooms(): RecentRoom[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEYS.RECENT_ROOMS) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addRecentRoom(entry: { code: string; title?: string }): void {
  try {
    const list = getRecentRooms().filter((r) => r.code !== entry.code);
    list.unshift({ ...entry, visitedAt: Date.now() });
    localStorage.setItem(STORAGE_KEYS.RECENT_ROOMS, JSON.stringify(list.slice(0, 6)));
  } catch {
    // ignore
  }
}

export function getLocalDraft(code: string, candidateId: string): ScoreDraft | null {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCORE_DRAFTS) || '{}');
    return map[`${code}::${candidateId}`] || null;
  } catch {
    return null;
  }
}

export function saveLocalDraft(code: string, candidateId: string, draft: ScoreDraft): void {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCORE_DRAFTS) || '{}');
    map[`${code}::${candidateId}`] = draft;
    localStorage.setItem(STORAGE_KEYS.SCORE_DRAFTS, JSON.stringify(map));
  } catch {
    // ignore quota error
  }
}

export function clearLocalDraft(code: string, candidateId: string): void {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCORE_DRAFTS) || '{}');
    delete map[`${code}::${candidateId}`];
    localStorage.setItem(STORAGE_KEYS.SCORE_DRAFTS, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export interface ApiError extends Error {
  status?: number;
}

export async function apiRequest<T = any>(
  path: string,
  { method = 'GET', body, token }: { method?: string; body?: unknown; token?: string } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const authToken = token ?? getAdminAuth()?.token;
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: ApiError = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function buildExportUrl(
  code: string,
  format: 'csv' | 'json',
  { token, interviewerId }: { token?: string | null; interviewerId?: string | null } = {}
): string {
  const params = new URLSearchParams({ format });
  if (token) params.set('token', token);
  if (interviewerId) params.set('interviewerId', interviewerId);
  return `/api/rooms/${encodeURIComponent(code)}/export?${params.toString()}`;
}

export function formatTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}
