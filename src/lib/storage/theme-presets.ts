import {
  BLUSH_CAMELLIA_PORCH_SVG,
  COBALT_TECH_PORCH_SVG,
  MONO_NOIR_PORCH_SVG,
  VELVET_DUSK_PORCH_SVG,
} from './theme-porch-arts';

export type PorchLayoutId = 'classic-branch' | 'minimal-blank' | 'centered-card' | 'split-editorial';
export type ThemeColorScheme = 'light' | 'dark';
export type ThemeRadiusPreset = 'sharp' | 'soft' | 'rounded';
export type TimelineLayoutId = 'right-rail' | 'three-col' | 'top-bar';
export type SiteTimelineLayoutSetting = 'theme-default' | TimelineLayoutId;
export type PorchArtSlot = 'top-right' | 'top-left' | 'bottom-right' | 'fullscreen' | 'behind-card';
export type PorchMotionEntrance = 'ink-blur' | 'swiss-slide' | 'lamp-fade' | 'editorial-reveal' | 'custom-css';
export type PorchMotionExit = 'push-through' | 'fade' | 'curtain' | 'custom-css';

export interface ThemeColorTokens {
  accent: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  surface: string;
  surfaceDim: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  headerGlassBg: string;
}

export interface ThemeStageDarkTokens {
  bg: string;
  surface: string;
  elevated: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
}

export interface ThemeProsePalette {
  markHex: string;
  underlineHex: string;
  h2Bg: string;
  h2Num: string;
  h2Text: string;
  darkMarkHex: string;
  darkUnderlineHex: string;
  darkAccentHex: string;
  darkH2Bg: string;
}

export interface ThemePorchArt {
  mode: 'builtin-branch' | 'svg' | 'image' | 'none';
  slot?: PorchArtSlot;
  svg?: string;
  imageUrl?: string;
}

export interface ThemePorchMotion {
  entrance: PorchMotionEntrance;
  exit: PorchMotionExit;
}

export interface ThemeDefinition {
  schemaVersion: 2;
  id: string;
  name: string;
  version: string;
  description: string;
  builtIn: boolean;
  colorScheme: ThemeColorScheme;
  defaultTimelineLayout: TimelineLayoutId;
  porchLayout: PorchLayoutId;
  porchArt: ThemePorchArt;
  porchMotion: ThemePorchMotion;
  fontDisplay: 'serif' | 'sans';
  radius: ThemeRadiusPreset;
  previewUrl?: string;
  tokens: ThemeColorTokens;
  stageDark: ThemeStageDarkTokens;
  prose: ThemeProsePalette;
  customCss?: string;
  updatedAt?: string;
}

export const SONG_INK_TOKENS: ThemeColorTokens = {
  accent: '184 74 57',
  primary: '22 56 40',
  onPrimary: '255 255 255',
  primaryContainer: '45 79 62',
  onPrimaryContainer: '154 192 170',
  secondary: '84 98 89',
  onSecondary: '255 255 255',
  secondaryContainer: '212 227 216',
  onSecondaryContainer: '38 51 44',
  error: '186 26 26',
  onError: '255 255 255',
  errorContainer: '255 218 214',
  onErrorContainer: '147 0 10',
  surface: '250 249 246',
  surfaceDim: '219 218 215',
  surfaceContainerLowest: '255 255 255',
  surfaceContainerLow: '244 243 241',
  surfaceContainer: '239 238 235',
  surfaceContainerHigh: '233 232 229',
  surfaceContainerHighest: '227 226 224',
  onSurface: '26 28 26',
  surfaceVariant: '221 228 221',
  onSurfaceVariant: '65 72 68',
  outline: '114 121 115',
  outlineVariant: '193 200 194',
  inverseSurface: '47 49 47',
  inverseOnSurface: '241 241 238',
  inversePrimary: '169 207 185',
  headerGlassBg: 'rgba(250, 249, 246, 0.72)',
};

export const MONO_NOIR_TOKENS: ThemeColorTokens = {
  accent: '10 10 10',
  primary: '20 20 20',
  onPrimary: '255 255 255',
  primaryContainer: '43 43 43',
  onPrimaryContainer: '235 235 235',
  secondary: '89 89 89',
  onSecondary: '255 255 255',
  secondaryContainer: '239 239 239',
  onSecondaryContainer: '20 20 20',
  error: '185 28 28',
  onError: '255 255 255',
  errorContainer: '254 226 226',
  onErrorContainer: '127 29 29',
  surface: '255 255 255',
  surfaceDim: '226 226 226',
  surfaceContainerLowest: '255 255 255',
  surfaceContainerLow: '247 247 247',
  surfaceContainer: '240 240 240',
  surfaceContainerHigh: '230 230 230',
  surfaceContainerHighest: '217 217 217',
  onSurface: '20 20 20',
  surfaceVariant: '240 240 240',
  onSurfaceVariant: '89 89 89',
  outline: '140 140 140',
  outlineVariant: '223 223 223',
  inverseSurface: '20 20 20',
  inverseOnSurface: '247 247 247',
  inversePrimary: '229 229 229',
  headerGlassBg: 'rgba(255, 255, 255, 0.88)',
};

export const COBALT_TECH_TOKENS: ThemeColorTokens = {
  accent: '37 99 235',
  primary: '27 75 138',
  onPrimary: '255 255 255',
  primaryContainer: '22 62 115',
  onPrimaryContainer: '219 234 254',
  secondary: '74 96 122',
  onSecondary: '255 255 255',
  secondaryContainer: '230 240 250',
  onSecondaryContainer: '27 75 138',
  error: '220 38 38',
  onError: '255 255 255',
  errorContainer: '254 226 226',
  onErrorContainer: '153 27 27',
  surface: '247 250 253',
  surfaceDim: '216 228 241',
  surfaceContainerLowest: '255 255 255',
  surfaceContainerLow: '238 243 249',
  surfaceContainer: '229 237 246',
  surfaceContainerHigh: '216 228 241',
  surfaceContainerHighest: '203 219 235',
  onSurface: '15 27 45',
  surfaceVariant: '230 240 250',
  onSurfaceVariant: '74 96 122',
  outline: '123 144 168',
  outlineVariant: '207 220 235',
  inverseSurface: '15 27 45',
  inverseOnSurface: '247 250 253',
  inversePrimary: '96 165 250',
  headerGlassBg: 'rgba(247, 250, 253, 0.86)',
};

export const VELVET_DUSK_TOKENS: ThemeColorTokens = {
  accent: '167 139 250',
  primary: '196 181 253',
  onPrimary: '18 14 30',
  primaryContainer: '42 34 69',
  onPrimaryContainer: '230 225 247',
  secondary: '166 156 196',
  onSecondary: '18 14 30',
  secondaryContainer: '33 27 51',
  onSecondaryContainer: '230 225 247',
  error: '240 131 131',
  onError: '26 11 16',
  errorContainer: '63 25 36',
  onErrorContainer: '253 212 216',
  surface: '14 11 22',
  surfaceDim: '10 8 16',
  surfaceContainerLowest: '17 13 27',
  surfaceContainerLow: '21 17 34',
  surfaceContainer: '28 23 45',
  surfaceContainerHigh: '37 31 59',
  surfaceContainerHighest: '48 40 74',
  onSurface: '238 234 248',
  surfaceVariant: '33 27 51',
  onSurfaceVariant: '166 156 196',
  outline: '109 99 142',
  outlineVariant: '50 42 77',
  inverseSurface: '238 234 248',
  inverseOnSurface: '14 11 22',
  inversePrimary: '91 71 158',
  headerGlassBg: 'rgba(14, 11, 22, 0.84)',
};

export const BLUSH_CAMELLIA_TOKENS: ThemeColorTokens = {
  accent: '212 120 139',
  primary: '140 63 80',
  onPrimary: '255 253 253',
  primaryContainer: '165 80 99',
  onPrimaryContainer: '250 220 227',
  secondary: '143 111 118',
  onSecondary: '255 253 253',
  secondaryContainer: '245 230 233',
  onSecondaryContainer: '140 63 80',
  error: '196 59 75',
  onError: '255 255 255',
  errorContainer: '253 226 230',
  onErrorContainer: '130 28 42',
  surface: '253 249 249',
  surfaceDim: '234 216 220',
  surfaceContainerLowest: '255 255 255',
  surfaceContainerLow: '248 239 241',
  surfaceContainer: '242 228 231',
  surfaceContainerHigh: '234 216 220',
  surfaceContainerHighest: '225 204 209',
  onSurface: '43 30 33',
  surfaceVariant: '245 230 233',
  onSurfaceVariant: '115 88 94',
  outline: '164 139 144',
  outlineVariant: '230 213 217',
  inverseSurface: '43 30 33',
  inverseOnSurface: '253 249 249',
  inversePrimary: '234 180 192',
  headerGlassBg: 'rgba(253, 249, 249, 0.86)',
};

export const BUILT_IN_THEMES: ThemeDefinition[] = [
  {
    schemaVersion: 2,
    id: 'song-ink',
    name: '素笺松墨',
    version: '2.0.0',
    description: '宣纸底色配深松青与朱砂印，宋画折枝生长门廊与东方书斋阅读质感',
    builtIn: true,
    colorScheme: 'light',
    defaultTimelineLayout: 'right-rail',
    porchLayout: 'classic-branch',
    porchArt: { mode: 'builtin-branch', slot: 'top-right' },
    porchMotion: { entrance: 'ink-blur', exit: 'push-through' },
    fontDisplay: 'serif',
    radius: 'soft',
    previewUrl: '/themes/previews/song-ink.svg',
    tokens: SONG_INK_TOKENS,
    stageDark: {
      bg: '#141715',
      surface: '#1B201D',
      elevated: '#232A26',
      border: 'rgba(255, 255, 255, 0.12)',
      text: '#ECEAE4',
      textMuted: '#9EA8A1',
      accent: '#A9CFB9',
    },
    prose: {
      markHex: '#F6E58D',
      underlineHex: '#D4A843',
      h2Bg: '#1A1C1A',
      h2Num: '#E6EFE9',
      h2Text: '#FAF9F6',
      darkMarkHex: '#A9CFB9',
      darkUnderlineHex: '#DEC488',
      darkAccentHex: '#A9CFB9',
      darkH2Bg: '#1C221F',
    },
  },
  {
    schemaVersion: 2,
    id: 'mono-noir',
    name: '素墨灰韵',
    version: '2.0.0',
    description: '瑞士建筑网格与纯粹黑白灰对比，利落微角与冷静克制的画册秩序',
    builtIn: true,
    colorScheme: 'light',
    defaultTimelineLayout: 'three-col',
    porchLayout: 'minimal-blank',
    porchArt: { mode: 'svg', slot: 'fullscreen', svg: MONO_NOIR_PORCH_SVG },
    porchMotion: { entrance: 'swiss-slide', exit: 'fade' },
    fontDisplay: 'sans',
    radius: 'sharp',
    previewUrl: '/themes/previews/mono-noir.svg',
    tokens: MONO_NOIR_TOKENS,
    stageDark: {
      bg: '#0B0B0B',
      surface: '#161616',
      elevated: '#202020',
      border: 'rgba(255, 255, 255, 0.14)',
      text: '#F2F2F2',
      textMuted: '#999999',
      accent: '#FFFFFF',
    },
    prose: {
      markHex: '#E5E7EB',
      underlineHex: '#141414',
      h2Bg: '#141414',
      h2Num: '#E5E7EB',
      h2Text: '#FFFFFF',
      darkMarkHex: '#D4D4D4',
      darkUnderlineHex: '#E5E5E5',
      darkAccentHex: '#FFFFFF',
      darkH2Bg: '#1C1C1C',
    },
  },
  {
    schemaVersion: 2,
    id: 'cobalt-tech',
    name: '晴空钴蓝',
    version: '2.0.0',
    description: '冷雾蓝白与深钴蓝精密研报风，等宽索引、蓝图弧线与清晰层次',
    builtIn: true,
    colorScheme: 'light',
    defaultTimelineLayout: 'three-col',
    porchLayout: 'minimal-blank',
    porchArt: { mode: 'svg', slot: 'top-right', svg: COBALT_TECH_PORCH_SVG },
    porchMotion: { entrance: 'swiss-slide', exit: 'push-through' },
    fontDisplay: 'sans',
    radius: 'soft',
    previewUrl: '/themes/previews/cobalt-tech.svg',
    tokens: COBALT_TECH_TOKENS,
    stageDark: {
      bg: '#09111E',
      surface: '#111C2E',
      elevated: '#1A2840',
      border: 'rgba(96, 165, 250, 0.16)',
      text: '#EAF2FB',
      textMuted: '#8DA4BF',
      accent: '#60A5FA',
    },
    prose: {
      markHex: '#DBEAFE',
      underlineHex: '#2563EB',
      h2Bg: 'transparent',
      h2Num: '#2563EB',
      h2Text: '#0F1B2D',
      darkMarkHex: '#60A5FA',
      darkUnderlineHex: '#93C5FD',
      darkAccentHex: '#60A5FA',
      darkH2Bg: 'transparent',
    },
  },
  {
    schemaVersion: 2,
    id: 'velvet-dusk',
    name: '暮霭幽紫',
    version: '2.0.0',
    description: '深玄紫丝绒夜读书房，柔雾薰衣草与月光冷银点缀，无框弯月星轨门廊',
    builtIn: true,
    colorScheme: 'dark',
    defaultTimelineLayout: 'top-bar',
    porchLayout: 'classic-branch',
    porchArt: { mode: 'svg', slot: 'top-right', svg: VELVET_DUSK_PORCH_SVG },
    porchMotion: { entrance: 'lamp-fade', exit: 'fade' },
    fontDisplay: 'serif',
    radius: 'rounded',
    previewUrl: '/themes/previews/velvet-dusk.svg',
    tokens: VELVET_DUSK_TOKENS,
    stageDark: {
      bg: '#0B0912',
      surface: '#161221',
      elevated: '#211B31',
      border: 'rgba(196, 181, 253, 0.16)',
      text: '#EEEAF8',
      textMuted: '#A69CC4',
      accent: '#C4B5FD',
    },
    prose: {
      markHex: '#C4B5FD',
      underlineHex: '#A78BFA',
      h2Bg: 'transparent',
      h2Num: '#C4B5FD',
      h2Text: '#EEEAF8',
      darkMarkHex: '#C4B5FD',
      darkUnderlineHex: '#A78BFA',
      darkAccentHex: '#C4B5FD',
      darkH2Bg: 'transparent',
    },
  },
  {
    schemaVersion: 2,
    id: 'blush-camellia',
    name: '绯樱素笺',
    version: '2.0.0',
    description: '温润樱雪宣纸配干枯玫瑰豆沙与初绽绯樱，山茶花枝与深酒红暖暗单屏',
    builtIn: true,
    colorScheme: 'light',
    defaultTimelineLayout: 'right-rail',
    porchLayout: 'classic-branch',
    porchArt: { mode: 'svg', slot: 'top-right', svg: BLUSH_CAMELLIA_PORCH_SVG },
    porchMotion: { entrance: 'ink-blur', exit: 'push-through' },
    fontDisplay: 'serif',
    radius: 'rounded',
    previewUrl: '/themes/previews/blush-camellia.svg',
    tokens: BLUSH_CAMELLIA_TOKENS,
    stageDark: {
      bg: '#1A1215',
      surface: '#261B1F',
      elevated: '#332429',
      border: 'rgba(234, 180, 192, 0.16)',
      text: '#F7ECEE',
      textMuted: '#B89BA2',
      accent: '#EAB4C0',
    },
    prose: {
      markHex: '#FADCE3',
      underlineHex: '#8C3F50',
      h2Bg: 'transparent',
      h2Num: '#8C3F50',
      h2Text: '#2B1E21',
      darkMarkHex: '#EAB4C0',
      darkUnderlineHex: '#D4788B',
      darkAccentHex: '#EAB4C0',
      darkH2Bg: 'transparent',
    },
  },
];
