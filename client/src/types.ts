export type ScoreScale = 5 | 10 | 100;

export type AppView = 'landing' | 'admin' | 'room';

export type RoomTab = 'score' | 'leaderboard' | 'regret' | 'manage';

export type ThemeMode = 'light' | 'dark';

export type WsStatus = 'offline' | 'connecting' | 'connected';

export interface Criterion {
  id: string;
  name: string;
  weight: number;
  description?: string;
}

export interface CandidateProfileField {
  label: string;
  value: string;
  category?: 'tag' | 'long' | 'meta';
}

export interface CandidateInput {
  name: string;
  role?: string;
  resumeNote?: string;
  profileFields?: CandidateProfileField[];
}

export interface Candidate {
  id: string;
  name: string;
  role?: string;
  resumeNote?: string;
  profileFields?: CandidateProfileField[];
  createdAt?: string;
}

export interface AvatarOption {
  id: string;
  url: string;
  taken?: boolean;
  takenBy?: string | null;
}

export interface Interviewer {
  id: string;
  name: string;
  title?: string;
  avatar?: string;
  avatarUrl?: string | null;
  scoreScale?: ScoreScale;
  online?: boolean;
  viewingCandidateId?: string | null;
  isScoring?: boolean;
  submittedCount: number;
  turnedCount?: number;
  remainingTurns?: number;
  regretUsedCount?: number;
  remainingRegrets?: number;
}

export interface ScoreRecord {
  status: 'draft' | 'submitted';
  scoreScale?: ScoreScale;
  dimensions: Record<string, number>;
  rawDimensions?: Record<string, number>;
  weightedTotal: number;
  rawWeightedTotal?: number;
  comment?: string;
  updatedAt?: string;
}

export interface EvaluationSummary {
  interviewerId: string;
  interviewerName: string;
  interviewerTitle?: string;
  interviewerAvatarUrl?: string | null;
  status?: 'draft' | 'submitted' | 'pending';
  masked?: boolean;
  weightedTotal: number | null;
  rawWeightedTotal?: number | null;
  scoreScale?: ScoreScale;
  raschMappedTotal?: number | null;
  dimensions?: Record<string, number> | null;
  raschDimensions?: Record<string, number> | null;
  turnedAround: boolean | null;
  turnedAt?: string | null;
  viaRegret?: boolean;
  comment?: string | null;
  updatedAt?: string;
}

export interface LeaderboardItem {
  candidate: Candidate;
  rank: number | null;
  raschRank: number | null;
  averageScore: number | null;
  raschScore: number | null;
  submittedCount: number;
  turnCount: number | null;
  consensus: 'turned' | 'scored' | 'blind_hidden' | 'pending';
  blindMasked: boolean;
  dimensionAverages: Record<string, number> | null;
  raschDimensionAverages: Record<string, number> | null;
  evaluations: EvaluationSummary[];
}

export interface RaterSeverity {
  interviewerId?: string;
  name: string;
  severityLogit: number;
  label: '偏严' | '适中' | '偏松' | string;
  count: number;
}

export interface RaschMeta {
  raterSeverities?: Record<string, RaterSeverity> | RaterSeverity[];
}

export interface RegretLog {
  id?: string;
  action: 'add' | 'cancel';
  candidateId: string;
  candidateName: string;
  createdAt: string;
}

export interface LocalSaveInfo {
  lastSavedAt?: string;
  lastSavedFiles?: string[];
}

export interface RoomInfo {
  code: string;
  title: string;
  position?: string;
  status: 'open' | 'closed';
  blindMode: boolean;
  activeCandidateId: string | null;
  criteria: Criterion[];
}

export interface AdminTurnLog {
  candidateId: string;
  candidateName: string;
  interviewerId: string;
  interviewerName: string;
  interviewerTitle?: string;
  interviewerAvatarUrl?: string | null;
  turnedAt: string | null;
  viaRegret?: boolean;
}

export interface RoomView {
  room: RoomInfo;
  candidates: Candidate[];
  interviewers: Interviewer[];
  myProfile?: Interviewer | null;
  myScores?: Record<string, ScoreRecord>;
  myTurns?: string[];
  myRegrets?: RegretLog[];
  adminTurnLogs?: AdminTurnLog[];
  maxTurnArounds?: number;
  maxRegretPills?: number;
  leaderboard: LeaderboardItem[];
  raschMeta?: RaschMeta;
  localSaveInfo?: LocalSaveInfo;
}

export interface RoomSummary {
  code: string;
  title: string;
  position?: string;
  status: 'open' | 'closed';
  blindMode: boolean;
  candidateCount: number;
  interviewerCount: number;
  submittedScoreCount: number;
  lastSavedAt?: string;
  createdAt?: string;
}

export interface ScoreDraft {
  scoreScale: ScoreScale;
  dimensions: Record<string, number>;
  comment: string;
  dirty: boolean;
}

export interface AdminAuth {
  token: string;
  username: string;
}

export interface RecentRoom {
  code: string;
  title?: string;
  visitedAt: number;
}

export interface SavedProfile {
  name?: string;
  title?: string;
  scoreScale?: ScoreScale;
}

export interface WsMessage {
  type: string;
  payload?: any;
  message?: string;
  requestId?: string | null;
}
