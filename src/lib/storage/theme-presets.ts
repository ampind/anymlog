import type { SitePorchCopy } from './site-config-repo';
import { DEFAULT_SITE_PORCH_COPY } from './site-config-repo';

export type PorchLayoutId = 'classic-branch' | 'minimal-blank' | 'centered-card' | 'split-editorial';
export type ThemeColorScheme = 'light' | 'dark';
export type ThemeRadiusPreset = 'sharp' | 'soft' | 'rounded';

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

export interface ThemeDefinition {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  colorScheme: ThemeColorScheme;
  porchLayout: PorchLayoutId;
  porchArt: {
    mode: 'branch-svg' | 'none' | 'image';
    imageUrl?: string;
  };
  fontDisplay: 'serif' | 'sans';
  radius: ThemeRadiusPreset;
  tokens: ThemeColorTokens;
  customCss?: string;
  copyPresets?: Partial<SitePorchCopy>;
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

export const MINIMAL_WHITE_TOKENS: ThemeColorTokens = {
  accent: '217 70 54',
  primary: '17 24 39',
  onPrimary: '255 255 255',
  primaryContainer: '55 65 81',
  onPrimaryContainer: '229 231 235',
  secondary: '75 85 99',
  onSecondary: '255 255 255',
  secondaryContainer: '243 244 246',
  onSecondaryContainer: '17 24 39',
  error: '220 38 38',
  onError: '255 255 255',
  errorContainer: '254 226 226',
  onErrorContainer: '153 27 27',
  surface: '255 255 255',
  surfaceDim: '229 231 235',
  surfaceContainerLowest: '255 255 255',
  surfaceContainerLow: '249 250 251',
  surfaceContainer: '243 244 246',
  surfaceContainerHigh: '229 231 235',
  surfaceContainerHighest: '209 213 219',
  onSurface: '17 24 39',
  surfaceVariant: '243 244 246',
  onSurfaceVariant: '75 85 99',
  outline: '156 163 175',
  outlineVariant: '229 231 235',
  inverseSurface: '17 24 39',
  inverseOnSurface: '249 250 251',
  inversePrimary: '209 213 219',
  headerGlassBg: 'rgba(255, 255, 255, 0.80)',
};

export const MIDNIGHT_INK_TOKENS: ThemeColorTokens = {
  accent: '224 108 92',
  primary: '147 197 253',
  onPrimary: '15 20 27',
  primaryContainer: '96 165 250',
  onPrimaryContainer: '15 20 27',
  secondary: '148 163 184',
  onSecondary: '15 20 27',
  secondaryContainer: '30 41 59',
  onSecondaryContainer: '226 232 240',
  error: '248 113 113',
  onError: '15 20 27',
  errorContainer: '69 10 10',
  onErrorContainer: '254 202 202',
  surface: '15 20 27',
  surfaceDim: '11 15 21',
  surfaceContainerLowest: '19 25 34',
  surfaceContainerLow: '23 30 40',
  surfaceContainer: '30 39 51',
  surfaceContainerHigh: '38 49 64',
  surfaceContainerHighest: '47 60 78',
  onSurface: '236 239 244',
  surfaceVariant: '30 41 59',
  onSurfaceVariant: '148 163 184',
  outline: '100 116 139',
  outlineVariant: '43 55 72',
  inverseSurface: '236 239 244',
  inverseOnSurface: '15 20 27',
  inversePrimary: '30 64 175',
  headerGlassBg: 'rgba(15, 20, 27, 0.78)',
};

export const WARM_EDITORIAL_TOKENS: ThemeColorTokens = {
  accent: '182 90 58',
  primary: '74 50 34',
  onPrimary: '255 252 248',
  primaryContainer: '107 74 52',
  onPrimaryContainer: '245 232 218',
  secondary: '122 103 88',
  onSecondary: '255 252 248',
  secondaryContainer: '235 223 207',
  onSecondaryContainer: '58 41 30',
  error: '186 26 26',
  onError: '255 255 255',
  errorContainer: '255 218 214',
  onErrorContainer: '147 0 10',
  surface: '247 241 232',
  surfaceDim: '226 216 202',
  surfaceContainerLowest: '255 252 248',
  surfaceContainerLow: '239 230 216',
  surfaceContainer: '231 220 203',
  surfaceContainerHigh: '222 209 190',
  surfaceContainerHighest: '212 197 177',
  onSurface: '38 28 21',
  surfaceVariant: '235 223 207',
  onSurfaceVariant: '110 94 82',
  outline: '145 129 116',
  outlineVariant: '209 196 180',
  inverseSurface: '46 35 28',
  inverseOnSurface: '247 241 232',
  inversePrimary: '217 179 148',
  headerGlassBg: 'rgba(247, 241, 232, 0.78)',
};

export const BUILT_IN_THEMES: ThemeDefinition[] = [
  {
    id: 'song-ink',
    name: '素笺松墨',
    description: '宣纸米白与深松青、朱砂印点缀，配右上角宋画折枝生长门廊',
    builtIn: true,
    colorScheme: 'light',
    porchLayout: 'classic-branch',
    porchArt: { mode: 'branch-svg' },
    fontDisplay: 'serif',
    radius: 'soft',
    tokens: SONG_INK_TOKENS,
    copyPresets: { ...DEFAULT_SITE_PORCH_COPY },
  },
  {
    id: 'minimal-white',
    name: '极简素白',
    description: '纯白灰黑高对比现代瑞士排版，无装饰纯粹留白门廊',
    builtIn: true,
    colorScheme: 'light',
    porchLayout: 'minimal-blank',
    porchArt: { mode: 'none' },
    fontDisplay: 'sans',
    radius: 'sharp',
    tokens: MINIMAL_WHITE_TOKENS,
    copyPresets: {
      tagline: '记录日常、阅读与思考的私密空间。',
      enterButton: '进入',
      verifyPrompt: '这里存放着 {ownerName} 的日常记录，仅面向现实中的朋友开放。\n请输入您的名字以便确认身份。',
      verifyPlaceholder: '请输入您的名字',
      verifyButton: '确认',
      knockPrompt: '暂未在白名单中查到您的名字，点击下方按钮提交访问申请。',
      knockButton: '申请访问',
      knockRetryLink: '换个名字重填',
      welcomeBack: '欢迎回来，{name}。',
      knockReceipt: '申请已提交，请等待 {ownerName} 确认。',
      passcodePrompt: '请输入本期访问暗号以继续浏览。',
      passcodePlaceholder: '请输入访问暗号',
      passcodeButton: '确认进入',
    },
  },
  {
    id: 'midnight-ink',
    name: '深夜墨蓝',
    description: '深邃夜空墨蓝暗色纸感与雾蓝微光，配居中静谧卡片门廊',
    builtIn: true,
    colorScheme: 'dark',
    porchLayout: 'centered-card',
    porchArt: { mode: 'none' },
    fontDisplay: 'serif',
    radius: 'rounded',
    tokens: MIDNIGHT_INK_TOKENS,
    copyPresets: {
      tagline: '夜深灯明，留给少数熟人的私密手记。',
      enterButton: '进入空间',
      verifyPrompt: '此间是 {ownerName} 的夜间备忘与随笔，仅限熟人查阅。\n请留下您的名字以便核验。',
      verifyPlaceholder: '请输入您的名字',
      verifyButton: '确认',
      knockPrompt: '尚未在白名单中登记，轻点下方提交到访申请即可通知 {ownerName}。',
      knockButton: '提交申请',
      knockRetryLink: '换个名字重填',
      welcomeBack: '晚安，{name}。请进。',
      knockReceipt: '已收到您的来访申请，请静候 {ownerName} 通过。',
      passcodePrompt: '请输入本期暗号，进入夜间阅读空间。',
      passcodePlaceholder: '请输入暗号',
      passcodeButton: '确认进入',
    },
  },
  {
    id: 'warm-editorial',
    name: '暖杏杂志',
    description: '暖杏纸底与焦糖褐衬线排版，配左图右文分栏杂志门廊',
    builtIn: true,
    colorScheme: 'light',
    porchLayout: 'split-editorial',
    porchArt: { mode: 'image' },
    fontDisplay: 'serif',
    radius: 'soft',
    tokens: WARM_EDITORIAL_TOKENS,
    copyPresets: {
      tagline: '一方慢节奏的个人杂志，与朋友分享日常光影与阅读笔记。',
      enterButton: '翻阅本期',
      verifyPrompt: '这是 {ownerName} 的私人刊物，仅面向相识的朋友开放。\n请告诉我们您的名字。',
      verifyPlaceholder: '请输入您的名字',
      verifyButton: '继续',
      knockPrompt: '初次来访请点击下方登记，{ownerName} 确认后即可翻阅全部内容。',
      knockButton: '登记来访',
      knockRetryLink: '换个名字重填',
      welcomeBack: '欢迎归来，{name}，新一页已备好。',
      knockReceipt: '登记已送达，请稍候 {ownerName} 确认。',
      passcodePrompt: '请输入本期共读暗号以翻开内容。',
      passcodePlaceholder: '请输入共读暗号',
      passcodeButton: '打开内容',
    },
  },
];
