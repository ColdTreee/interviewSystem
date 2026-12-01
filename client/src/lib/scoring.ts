import type { Criterion, ScoreRecord, ScoreScale } from '../types';

export const MAX_TURN_AROUNDS = 3;
export const MAX_REGRET_PILLS = 3;

export interface ScaleConfig {
  max: ScoreScale;
  step: number;
  stepBtn: number;
  defaultVal: number;
  presets: number[];
  label: string;
  rangeLabel: string;
}

export const SCORE_SCALE_CONFIGS: Record<ScoreScale, ScaleConfig> = {
  5: {
    max: 5,
    step: 0.5,
    stepBtn: 0.5,
    defaultVal: 3.5,
    presets: [2.5, 3, 3.5, 4, 4.5, 5],
    label: '5分制',
    rangeLabel: '0 - 5 分'
  },
  10: {
    max: 10,
    step: 0.5,
    stepBtn: 0.5,
    defaultVal: 7.5,
    presets: [6, 7.5, 8.5, 9.5],
    label: '10分制',
    rangeLabel: '0 - 10 分'
  },
  100: {
    max: 100,
    step: 1,
    stepBtn: 5,
    defaultVal: 75,
    presets: [60, 75, 85, 95],
    label: '100分制',
    rangeLabel: '0 - 100 分'
  }
};

export function getScaleConfig(scale?: number): ScaleConfig {
  if (scale === 5 || scale === 10 || scale === 100) {
    return SCORE_SCALE_CONFIGS[scale];
  }
  return SCORE_SCALE_CONFIGS[100];
}

export function clampToScale(val: unknown, max: number = 100): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n * 10) / 10));
}

export function formatScoreInScale(scoreRecord: ScoreRecord | undefined | null, targetScale: ScoreScale): string {
  if (!scoreRecord) return '';
  if (scoreRecord.scoreScale === targetScale && scoreRecord.rawWeightedTotal != null) {
    return targetScale === 100
      ? `${scoreRecord.rawWeightedTotal}分`
      : `${scoreRecord.rawWeightedTotal}/${targetScale}`;
  }
  const converted = Math.round(((scoreRecord.weightedTotal ?? 0) / 100) * targetScale * 10) / 10;
  return targetScale === 100 ? `${converted}分` : `${converted}/${targetScale}`;
}

export function computeWeightedTotal(
  criteria: Criterion[] | undefined,
  dimensions: Record<string, number> | undefined,
  defaultVal = 75
): number {
  let sum = 0;
  let weightSum = 0;
  for (const c of criteria || []) {
    const val = Number(dimensions?.[c.id] ?? defaultVal);
    sum += val * c.weight;
    weightSum += c.weight;
  }
  if (weightSum <= 0) return 0;
  return Math.round((sum / weightSum) * 10) / 10;
}

export function getDimChartLabel(criteria: Criterion[] | undefined): string {
  const n = (criteria || []).length;
  if (n === 5) return '五维图';
  if (n === 6) return '六维图';
  return `${n}维图`;
}

export const QUICK_COMMENT_TAGS = [
  '技术基础扎实',
  '项目经验深入',
  '逻辑表达清晰',
  '沟通协作积极',
  '系统设计待加强',
  '建议复试深挖'
];

export const DEFAULT_CRITERIA: Criterion[] = [
  { id: 'professional', name: '专业能力', weight: 30, description: '基础知识、核心技能与解决复杂问题的能力' },
  { id: 'project', name: '项目经验', weight: 25, description: '过往项目深度、业务理解与落地成果' },
  { id: 'communication', name: '逻辑与表达', weight: 20, description: '思路清晰度、结构化表达与沟通效率' },
  { id: 'collaboration', name: '团队协作', weight: 15, description: '跨团队配合、责任感与团队契合度' },
  { id: 'potential', name: '学习与潜力', weight: 10, description: '自驱力、技术视野与成长空间' }
];

export const SIX_DIM_CRITERIA: Criterion[] = [
  { id: 'professional', name: '专业能力', weight: 25, description: '基础知识、核心技能与解决复杂问题的能力' },
  { id: 'project', name: '项目经验', weight: 20, description: '过往项目深度、业务理解与落地成果' },
  { id: 'architecture', name: '系统与思维', weight: 15, description: '抽象设计能力、技术判断与架构视野' },
  { id: 'communication', name: '逻辑与表达', weight: 15, description: '思路清晰度、结构化表达与沟通效率' },
  { id: 'collaboration', name: '团队协作', weight: 15, description: '跨团队配合、责任感与团队契合度' },
  { id: 'potential', name: '学习与潜力', weight: 10, description: '自驱力、技术视野与成长空间' }
];
