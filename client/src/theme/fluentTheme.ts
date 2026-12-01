import {
  webDarkTheme,
  webLightTheme,
  type Theme
} from '@fluentui/react-components';

export const SCORE_FONT_FAMILY =
  '"Segoe UI Variable", "Segoe UI", "SyncScore Humanist", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif';

export const APP_FONT_FAMILY =
  '"Segoe UI Variable", "Segoe UI", "SyncScore Humanist", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

export const fluentLightTheme: Theme = {
  ...webLightTheme,
  fontFamilyBase: APP_FONT_FAMILY,
  fontFamilyNumeric: SCORE_FONT_FAMILY
};

export const fluentDarkTheme: Theme = {
  ...webDarkTheme,
  fontFamilyBase: APP_FONT_FAMILY,
  fontFamilyNumeric: SCORE_FONT_FAMILY
};

export const DIMENSION_COLORS = [
  '#0f6cbd',
  '#4f46e5',
  '#0e9384',
  '#d97706',
  '#7c3aed',
  '#e11d48',
  '#0284c7',
  '#059669'
];
