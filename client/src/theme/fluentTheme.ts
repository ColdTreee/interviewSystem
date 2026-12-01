import {
  createDarkTheme,
  createLightTheme,
  type BrandVariants,
  type Theme
} from '@fluentui/react-components';

/**
 * Microsoft Fluent 2 Communication Blue / Modern Indigo Brand Ramp
 * Calibrated for high-contrast accessibility across Light & Dark themes.
 */
const syncScoreBrand: BrandVariants = {
  10: '#020B1C',
  20: '#061B3A',
  30: '#0A2C5E',
  40: '#0D3D82',
  50: '#0F4FA6',
  60: '#0F6CBD',
  70: '#1B7AD1',
  80: '#2E8BE0',
  90: '#499DEB',
  100: '#68B0F2',
  110: '#89C3F7',
  120: '#AAD5FA',
  130: '#C8E4FC',
  140: '#E1F0FE',
  150: '#F0F7FF',
  160: '#F7FBFF'
};

export const fluentLightTheme: Theme = {
  ...createLightTheme(syncScoreBrand),
  fontFamilyBase:
    '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
  colorNeutralBackground2: '#f3f5f9',
  colorNeutralBackground3: '#ebeff5'
};

export const fluentDarkTheme: Theme = {
  ...createDarkTheme(syncScoreBrand),
  fontFamilyBase:
    '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
  colorBrandForeground1: syncScoreBrand[100],
  colorBrandForeground2: syncScoreBrand[110],
  colorNeutralBackground1: '#1c1f26',
  colorNeutralBackground2: '#14171d',
  colorNeutralBackground3: '#252a34'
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
