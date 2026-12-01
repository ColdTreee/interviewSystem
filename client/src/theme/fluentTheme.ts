import {
  webDarkTheme,
  webLightTheme,
  type Theme
} from '@fluentui/react-components';

const fontFamilyBase =
  '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

export const fluentLightTheme: Theme = {
  ...webLightTheme,
  fontFamilyBase
};

export const fluentDarkTheme: Theme = {
  ...webDarkTheme,
  fontFamilyBase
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
