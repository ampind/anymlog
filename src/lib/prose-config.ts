export interface ProseStyleConfig {
  highlightStyle: 'marker' | 'block' | 'soft';
  highlightColor: string; // 'theme' or hex like '#F6E58D'
  underlineColor: string; // 'theme' or hex like '#D4A843'
  h2Style: 'magazine' | 'left-bar' | 'serif';
  h3Style: 'left-bar' | 'dot' | 'plain';
  olStyle: 'zero-pad' | 'decimal';
  listAccent: 'primary' | 'accent' | 'ink';
  quoteStyle: 'tint' | 'minimal';
  calloutStyle: 'tinted' | 'outline';
  excerptQuotes: boolean;
  codeStyle: 'dots-card' | 'minimal-paper';
  hrStyle: 'dots' | 'hairline';
}

export const DEFAULT_PROSE_STYLE: ProseStyleConfig = {
  highlightStyle: 'marker',
  highlightColor: 'theme',
  underlineColor: 'theme',
  h2Style: 'magazine',
  h3Style: 'left-bar',
  olStyle: 'zero-pad',
  listAccent: 'primary',
  quoteStyle: 'tint',
  calloutStyle: 'tinted',
  excerptQuotes: true,
  codeStyle: 'dots-card',
  hrStyle: 'dots',
};

const VALID_HEX_RE = /^#[0-9a-f]{6}$/i;

export function normalizeProseStyle(
  raw: Partial<ProseStyleConfig> | null | undefined,
  fallback: ProseStyleConfig = DEFAULT_PROSE_STYLE
): ProseStyleConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const pick = <T extends string>(val: unknown, allowed: readonly T[], def: T): T =>
    typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : def;
  const pickColor = (val: unknown, def: string): string => {
    if (typeof val !== 'string') return def;
    const t = val.trim();
    if (t === 'theme') return 'theme';
    return VALID_HEX_RE.test(t) ? t.toUpperCase() : def;
  };

  return {
    highlightStyle: pick(raw.highlightStyle, ['marker', 'block', 'soft'] as const, fallback.highlightStyle),
    highlightColor: pickColor(raw.highlightColor, fallback.highlightColor),
    underlineColor: pickColor(raw.underlineColor, fallback.underlineColor),
    h2Style: pick(raw.h2Style, ['magazine', 'left-bar', 'serif'] as const, fallback.h2Style),
    h3Style: pick(raw.h3Style, ['left-bar', 'dot', 'plain'] as const, fallback.h3Style),
    olStyle: pick(raw.olStyle, ['zero-pad', 'decimal'] as const, fallback.olStyle),
    listAccent: pick(raw.listAccent, ['primary', 'accent', 'ink'] as const, fallback.listAccent),
    quoteStyle: pick(raw.quoteStyle, ['tint', 'minimal'] as const, fallback.quoteStyle),
    calloutStyle: pick(raw.calloutStyle, ['tinted', 'outline'] as const, fallback.calloutStyle),
    excerptQuotes: typeof raw.excerptQuotes === 'boolean' ? raw.excerptQuotes : fallback.excerptQuotes,
    codeStyle: pick(raw.codeStyle, ['dots-card', 'minimal-paper'] as const, fallback.codeStyle),
    hrStyle: pick(raw.hrStyle, ['dots', 'hairline'] as const, fallback.hrStyle),
  };
}
