import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
export const HEADPIC_DIR = path.join(PROJECT_ROOT, 'headpic');
export const CHARACTERS_AVATAR_DIR = path.join(HEADPIC_DIR, 'nso-icons', 'default', 'characters');
export const MAX_TURN_AROUNDS = 3;
export const MAX_REGRET_PILLS = 3;
export const SCORE_SCALES = [5, 10, 100];
export const DEFAULT_SCORE_SCALE = 100;

export function normalizeScoreScale(val) {
  const n = Number(val);
  if (n === 5 || n === 10 || n === 100) return n;
  return DEFAULT_SCORE_SCALE;
}

const AVATAR_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

export function listCharacterAvatars(avatarsDir = CHARACTERS_AVATAR_DIR) {
  if (!fs.existsSync(avatarsDir)) return [];
  const entries = fs.readdirSync(avatarsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && AVATAR_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    .map((filename) => ({
      id: filename,
      url: `/headpic/characters/${encodeURIComponent(filename)}`
    }));
}

export function getPaths(dataDirOverride) {
  const dataDir = path.resolve(
    dataDirOverride || process.env.DATA_DIR || path.join(PROJECT_ROOT, 'data')
  );
  return {
    dataDir,
    storeFile: path.join(dataDir, 'store.json'),
    adminFile: path.join(dataDir, 'admin.json'),
    recordsDir: path.join(dataDir, 'records')
  };
}

export const INTENTIONS = {
  strong_hire: {
    key: 'strong_hire',
    label: '强烈推荐',
    shortLabel: '强推',
    rank: 4,
    positive: true
  },
  hire: {
    key: 'hire',
    label: '推荐录用',
    shortLabel: '推荐',
    rank: 3,
    positive: true
  },
  hold: {
    key: 'hold',
    label: '待定复议',
    shortLabel: '待定',
    rank: 2,
    positive: false
  },
  no_hire: {
    key: 'no_hire',
    label: '不推荐',
    shortLabel: '不推',
    rank: 1,
    positive: false
  }
};

export const INTENTION_ORDER = ['strong_hire', 'hire', 'hold', 'no_hire'];

export const DEFAULT_CRITERIA = [
  {
    id: 'professional',
    name: '专业能力',
    weight: 30,
    description: '基础知识、核心技能与解决复杂问题的能力'
  },
  {
    id: 'project',
    name: '项目经验',
    weight: 25,
    description: '过往项目深度、业务理解与落地成果'
  },
  {
    id: 'communication',
    name: '逻辑与表达',
    weight: 20,
    description: '思路清晰度、结构化表达与沟通效率'
  },
  {
    id: 'collaboration',
    name: '团队协作',
    weight: 15,
    description: '跨团队配合、责任感与团队契合度'
  },
  {
    id: 'potential',
    name: '学习与潜力',
    weight: 10,
    description: '自驱力、技术视野与成长空间'
  }
];

export const SIX_DIM_CRITERIA = [
  {
    id: 'professional',
    name: '专业能力',
    weight: 25,
    description: '基础知识、核心技能与解决复杂问题的能力'
  },
  {
    id: 'project',
    name: '项目经验',
    weight: 20,
    description: '过往项目深度、业务理解与落地成果'
  },
  {
    id: 'architecture',
    name: '系统与思维',
    weight: 15,
    description: '抽象设计能力、技术判断与架构视野'
  },
  {
    id: 'communication',
    name: '逻辑与表达',
    weight: 15,
    description: '思路清晰度、结构化表达与沟通效率'
  },
  {
    id: 'collaboration',
    name: '团队协作',
    weight: 15,
    description: '跨团队配合、责任感与团队契合度'
  },
  {
    id: 'potential',
    name: '学习与潜力',
    weight: 10,
    description: '自驱力、技术视野与成长空间'
  }
];

export const SERVER_CONFIG = {
  HOST: process.env.HOST || '0.0.0.0',
  PORT: Number(process.env.PORT || 3000),
  DEFAULT_ADMIN_USERNAME: process.env.ADMIN_USERNAME || 'admin',
  DEFAULT_ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin123',
  TOKEN_TTL_MS: 24 * 60 * 60 * 1000,
  MAX_BODY_BYTES: 4 * 1024 * 1024
};
