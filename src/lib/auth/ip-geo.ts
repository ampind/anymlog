import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  defaultDbFile,
  isValidIp,
  loadVectorIndexFromFile,
  newWithVectorIndex,
} from 'ip2region-ts';

type Ip2RegionSearcher = ReturnType<typeof newWithVectorIndex>;

let cachedSearcher: Ip2RegionSearcher | null = null;
let initAttempted = false;

function resolveXdbFilePath(): string | null {
  const candidates: string[] = [];

  if (typeof defaultDbFile === 'string' && defaultDbFile) {
    candidates.push(defaultDbFile);
  }

  candidates.push(path.resolve(process.cwd(), 'node_modules/ip2region-ts/data/ip2region.xdb'));

  try {
    const req = createRequire(import.meta.url);
    const pkgJsonPath = req.resolve('ip2region-ts/package.json');
    candidates.push(path.join(path.dirname(pkgJsonPath), 'data', 'ip2region.xdb'));
  } catch {
    // Fallback to process.cwd() candidate
  }

  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) return file;
    } catch {
      // Continue checking
    }
  }
  return null;
}

function getSearcher(): Ip2RegionSearcher | null {
  if (initAttempted) return cachedSearcher;
  initAttempted = true;

  const dbPath = resolveXdbFilePath();
  if (!dbPath) return null;

  try {
    // Load only the 512KB vector index into memory; each lookup does 1 microsecond disk read
    const vectorIndex = loadVectorIndexFromFile(dbPath);
    cachedSearcher = newWithVectorIndex(dbPath, vectorIndex);
  } catch {
    cachedSearcher = null;
  }
  return cachedSearcher;
}

export function normalizeIpAddress(raw: string): string {
  let ip = (raw || '').trim();
  if (!ip) return '127.0.0.1';

  // Strip port suffix for IPv4 if present (e.g. "115.236.48.12:54321")
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }

  // Strip bracketed IPv6 with port (e.g. "[2001:db8::1]:443")
  if (ip.startsWith('[')) {
    const endBracket = ip.indexOf(']');
    if (endBracket > 1) {
      ip = ip.slice(1, endBracket);
    }
  }

  // Unwrap IPv4-mapped IPv6 addresses (e.g. "::ffff:115.236.48.12")
  if (ip.toLowerCase().startsWith('::ffff:')) {
    const maybeV4 = ip.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(maybeV4)) {
      return maybeV4;
    }
  }

  if (ip === '::1') return '127.0.0.1';
  return ip;
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = normalizeIpAddress(ip).toLowerCase();
  if (
    clean === '127.0.0.1' ||
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean.startsWith('fe80:') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd')
  ) {
    return true;
  }

  const parts = clean.split('.').map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

function cleanRegionSegment(seg: string): string {
  if (!seg || seg === '0') return '';
  return seg
    .replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/u, '')
    .trim();
}

/**
 * Formats raw ip2region string ("中国|0|浙江省|杭州市|电信") into concise literati-grade labels:
 * - "浙江 · 杭州"
 * - "上海"
 * - "中国 · 香港"
 * - "美国 · 旧金山"
 */
export function formatIp2RegionRaw(rawRegion: string | null | undefined): string {
  if (!rawRegion) return '未知地域';
  const parts = rawRegion.split('|').map((s) => s.trim());
  const country = parts[0] && parts[0] !== '0' ? parts[0] : '';
  const provinceRaw = parts[2] && parts[2] !== '0' ? parts[2] : '';
  const cityRaw = parts[3] && parts[3] !== '0' ? parts[3] : '';

  if (country === '内网IP' || provinceRaw === '内网IP' || cityRaw === '内网IP') {
    return '本地内网';
  }

  const province = cleanRegionSegment(provinceRaw);
  const city = cleanRegionSegment(cityRaw);

  if (country === '中国') {
    if (province && city) {
      return province === city ? province : `${province} · ${city}`;
    }
    if (province) return province;
    if (city) return city;
    return '中国';
  }

  if (country) {
    const sub = city || province;
    if (sub && sub !== country) {
      return `${country} · ${sub}`;
    }
    return country;
  }

  return province || city || '未知地域';
}

export async function resolveIpRegion(rawIp: string): Promise<string> {
  const ip = normalizeIpAddress(rawIp);
  if (isPrivateOrLoopbackIp(ip)) {
    return '本地内网';
  }

  if (ip.includes(':')) {
    return 'IPv6 访客';
  }

  if (!isValidIp(ip)) {
    return '未知地域';
  }

  const searcher = getSearcher();
  if (!searcher) {
    return '未知地域';
  }

  try {
    const res = await searcher.search(ip);
    return formatIp2RegionRaw(res?.region);
  } catch {
    return '未知地域';
  }
}
