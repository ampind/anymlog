import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type } from '@sinclair/typebox';
import { resolveSiteTimeZone, toSiteDateParts } from '../storage/posts-repo';

export { resolveSiteTimeZone };

const MAX_EXPR_LEN = 256;
const WEEKDAYS_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < expr.length && /[0-9]/.test(expr[i + 1]))) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount += 1;
        if (dotCount > 1) throw new Error('数字格式非法（包含多个小数点）');
        numStr += expr[i];
        i += 1;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`无效数字：${numStr}`);
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        id += expr[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    if (['+', '-', '*', '/', '^', '%'].includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`不支持的字符：${ch}`);
  }
  return tokens;
}

const SAFE_FUNCS: Record<string, (...args: number[]) => number> = {
  abs: (x) => Math.abs(x),
  round: (x, digits = 0) => {
    const p = Math.pow(10, Math.min(10, Math.max(0, Math.trunc(digits))));
    return Math.round(x * p) / p;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sqrt: (x) => {
    if (x < 0) throw new Error('sqrt 参数不能为负数');
    return Math.sqrt(x);
  },
  min: (...args) => {
    if (args.length === 0) throw new Error('min 至少需要一个参数');
    return Math.min(...args);
  },
  max: (...args) => {
    if (args.length === 0) throw new Error('max 至少需要一个参数');
    return Math.max(...args);
  },
};

/**
 * Safe recursive-descent math expression evaluator (no eval / Function / vm).
 * Supports +, -, *, /, ^, postfix %, parentheses, unary +/-, and whitelisted math helpers.
 */
export function evaluateMathExpression(rawExpr: string): number {
  const cleaned = String(rawExpr || '')
    .trim()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/，/g, ',');

  if (!cleaned) throw new Error('表达式不能为空');
  if (cleaned.length > MAX_EXPR_LEN) throw new Error(`表达式过长（最多 ${MAX_EXPR_LEN} 字符）`);

  const tokens = tokenize(cleaned);
  if (tokens.length === 0) throw new Error('表达式为空');

  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === '/') {
        if (right === 0) throw new Error('除数不能为 0');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parsePower();
      if (Math.abs(exp) > 1000) throw new Error('指数绝对值不能超过 1000');
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '%') {
      consume();
      val = val / 100;
    }
    return val;
  }

  function parsePrimary(): number {
    depth += 1;
    if (depth > 48) throw new Error('表达式括号嵌套过深');
    try {
      const tok = peek();
      if (!tok) throw new Error('表达式不完整');

      if (tok.type === 'num') {
        consume();
        return tok.value;
      }

      if (tok.type === 'ident') {
        consume();
        if (tok.value === 'pi') return Math.PI;
        if (tok.value === 'e') return Math.E;
        const fn = SAFE_FUNCS[tok.value];
        if (!fn) throw new Error(`不支持的函数或标识符：${tok.value}`);
        if (peek()?.type !== 'lparen') throw new Error(`函数 ${tok.value} 缺少左括号`);
        consume();
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type !== 'rparen') throw new Error(`函数 ${tok.value} 缺少右括号`);
        consume();
        return fn(...args);
      }

      if (tok.type === 'lparen') {
        consume();
        const val = parseExpression();
        if (peek()?.type !== 'rparen') throw new Error('缺少右括号');
        consume();
        return val;
      }

      throw new Error('表达式语法错误');
    } finally {
      depth -= 1;
    }
  }

  const result = parseExpression();
  if (pos < tokens.length) throw new Error('表达式存在多余字符');
  if (!Number.isFinite(result)) throw new Error('计算结果溢出或无意义');
  return Math.abs(result) < 1e-12 ? 0 : Number(result.toPrecision(12));
}

function parseYmdUtcDay(ymd: string): number {
  const m = String(ymd || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`日期格式须为 YYYY-MM-DD（收到：${ymd}）`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`不存在的日期：${ymd}`);
  }
  return utc;
}

function formatUtcDay(utcMs: number): { date: string; weekday: string } {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return {
    date: `${y}-${m}-${day}`,
    weekday: WEEKDAYS_ZH[d.getUTCDay()],
  };
}

export function getZonedTodayInfo(
  now = new Date(),
  explicitTimeZone?: string
): {
  date: string;
  time: string;
  weekday: string;
  timeZone: string;
} {
  const timeZone = resolveSiteTimeZone(explicitTimeZone);
  const p = toSiteDateParts(now.toISOString(), timeZone);
  const date = `${p.year}-${p.month}-${p.day}`;
  const utc = parseYmdUtcDay(date);
  return {
    date,
    time: `${p.hour}:${p.minute}`,
    weekday: WEEKDAYS_ZH[new Date(utc).getUTCDay()],
    timeZone,
  };
}

export function runDateCalculation(params: {
  mode: 'now' | 'diff' | 'offset';
  dateA?: string;
  dateB?: string;
  offsetDays?: number;
  timeZone?: string;
  now?: Date;
}): string {
  const today = getZonedTodayInfo(params.now, params.timeZone);
  if (params.mode === 'now') {
    return `当前时间（${today.timeZone}）：${today.date} ${today.time}（${today.weekday}）`;
  }
  if (params.mode === 'diff') {
    const startStr = (params.dateA || today.date).trim();
    const endStr = (params.dateB || today.date).trim();
    const startUtc = parseYmdUtcDay(startStr);
    const endUtc = parseYmdUtcDay(endStr);
    const diffDays = Math.round((endUtc - startUtc) / 86_400_000);
    const absDays = Math.abs(diffDays);
    const weeks = Math.floor(absDays / 7);
    const remDays = absDays % 7;
    const approxYears = (absDays / 365.2425).toFixed(2);
    const aInfo = formatUtcDay(startUtc);
    const bInfo = formatUtcDay(endUtc);
    return `${aInfo.date}（${aInfo.weekday}）至 ${bInfo.date}（${bInfo.weekday}）：相差 ${diffDays} 天（共 ${weeks} 周零 ${remDays} 天，约 ${approxYears} 年）`;
  }
  const baseStr = (params.dateA || today.date).trim();
  const days = Math.trunc(Number(params.offsetDays || 0));
  if (!Number.isFinite(days) || Math.abs(days) > 365_000) {
    throw new Error('日期偏移天数超出合理范围');
  }
  const baseUtc = parseYmdUtcDay(baseStr);
  const target = formatUtcDay(baseUtc + days * 86_400_000);
  const base = formatUtcDay(baseUtc);
  const dir = days >= 0 ? `往后 ${days} 天` : `往前 ${Math.abs(days)} 天`;
  return `${base.date}（${base.weekday}）${dir}是 ${target.date}（${target.weekday}）`;
}

export function createCalculateTool(opts: {
  onStatus: (statusText: string) => void;
}): AgentTool<any> {
  const calcParams = Type.Object({
    mode: Type.Union(
      [
        Type.Literal('math'),
        Type.Literal('now'),
        Type.Literal('diff'),
        Type.Literal('offset'),
      ],
      {
        description:
          '计算类型：math=安全数学表达式求值；now=获取站点当前时区时间与星期；diff=计算两个日期间隔天数；offset=按天数推算日期与星期',
      }
    ),
    expression: Type.Optional(
      Type.String({
        description: 'mode=math 时填写，如 "(1280 - 960) / 960 * 100" 或 "round(18.6 * 15%, 2)"',
      })
    ),
    dateA: Type.Optional(
      Type.String({ description: 'YYYY-MM-DD 格式起始日期（留空默认今天）' })
    ),
    dateB: Type.Optional(
      Type.String({ description: 'mode=diff 时的结束日期 YYYY-MM-DD（留空默认今天）' })
    ),
    offsetDays: Type.Optional(
      Type.Number({ description: 'mode=offset 时的偏移天数，正数向后、负数向前' })
    ),
    timeZone: Type.Optional(
      Type.String({ description: '可选 IANA 时区（如 "Asia/Shanghai"、"America/New_York"），留空则自动采用站点 TZ 环境变量或系统时区' })
    ),
  });

  return {
    name: 'calculate',
    label: '安全数值与日期计算',
    description:
      '精确执行四则/括号/百分比/函数运算，或按站点当前时区（或指定 IANA 时区）查询当前时间、星期几、日期天数差与日期推算，避免心算出错。',
    parameters: calcParams,
    async execute(_toolCallId, params) {
      opts.onStatus(params.mode === 'math' ? '正在核验数值计算…' : '正在核对日期与星期…');
      try {
        if (params.mode === 'math') {
          const val = evaluateMathExpression(params.expression || '');
          return {
            content: [{ type: 'text', text: `${params.expression} = ${val}` }],
            details: { mode: 'math', value: val },
          };
        }
        const text = runDateCalculation({
          mode: params.mode,
          dateA: params.dateA,
          dateB: params.dateB,
          offsetDays: params.offsetDays,
          timeZone: params.timeZone,
        });
        return {
          content: [{ type: 'text', text }],
          details: { mode: params.mode },
        };
      } catch (err: unknown) {
        const msg = (err as Error)?.message || '计算失败';
        return {
          content: [{ type: 'text', text: `计算失败：${msg}` }],
          details: { error: msg },
          isError: true,
        };
      }
    },
  };
}
