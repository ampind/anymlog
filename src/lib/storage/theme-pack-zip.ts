import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { DATA_PATHS } from '../env';
import type { ThemeDefinition } from './theme-presets';

export const MAX_PORCH_SVG_LEN = 200_000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_SINGLE_FILE_BYTES = 3 * 1024 * 1024;
const ALLOWED_ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);

/**
 * Sanitizes custom SVG artwork for porch entrance animation.
 * Strips executable/dangerous elements (<script>, <foreignObject>, <iframe>, on* handlers, external hrefs)
 * while preserving <svg>, <defs>, <path>, <g>, <style>, @keyframes, and SMIL <animate>.
 */
export function sanitizePorchSvg(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let svg = raw.trim().slice(0, MAX_PORCH_SVG_LEN);
  if (!svg || !/<svg[\s>]/i.test(svg)) return '';

  svg = svg
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|audio|video|form|input)\b[\s\S]*?(<\/\1>|\/?>)/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:xlink:)?href\s*=\s*(["'])\s*(?!#)[\s\S]*?\1/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, '/* blocked */(')
    .replace(/url\s*\(([^)]+)\)/gi, (full, innerRaw: string) => {
      const inner = innerRaw.trim().replace(/^['"]|['"]$/g, '').trim();
      if (inner.startsWith('#')) return full;
      return 'none';
    });

  const match = svg.match(/<svg[\s\S]*<\/svg>/i);
  return match ? match[0].trim() : '';
}

export const AI_THEME_CUSTOMIZE_PROMPT = `请帮我深度定制这份 AnyMlog Theme Pack v2 主题包（解压后包含 theme.json、theme.css、porch-art.svg 等文件）：
1. 保持 theme.json 的 schemaVersion: 2 结构不变，按我的风格诉求统一调整 tokens（全站色阶）、stageDark（移动端单屏暗黑舞台色盘）、prose（正文 24 标签明/暗双色盘）、fontDisplay、radius 与 defaultTimelineLayout（right-rail | three-col | top-bar）。
2. 在 theme.css 中优先使用稳定的 data-am-part / data-am-skill / data-am-porch-panel / data-am-timeline-layout 属性选择器定制样式，不要使用 @import 外链。
3. 如需定制门廊开场动画，直接修改 porch-art.svg（仅使用纯 SVG + <style> @keyframes 或 SMIL，不含 <script>），并在 theme.json 设置 porchArt.mode = "svg" 与 slot（top-right / fullscreen 等）。
4. 修改完成后重新打包为 .zip 供我上传至 AnyMlog 后台「模板设置」。

我的风格要求是：【在此填写你想要的风格，例如：京都雨夜茶室 / 复古胶片报刊 / 极简建筑画册】`;

export function buildThemeGuideMarkdown(theme: ThemeDefinition): string {
  return `# AnyMlog Theme Pack v2 — ${theme.name} (${theme.id})

本压缩包遵循 **AnyMlog Theme Pack v2** 标准，解压后可直接修改或交给 AI 深度定制，重新压缩为 \`.zip\` 后在后台「模板设置 → 导入主题包」上传即可生效。

## 目录结构
- \`theme.json\`：必填，主题元信息、全站色阶 \`tokens\`、暗黑单屏舞台 \`stageDark\`、正文色盘 \`prose\`、门廊动画 \`porchArt\` / \`porchMotion\` 与默认桌面骨架 \`defaultTimelineLayout\`（\`right-rail\` | \`three-col\` | \`top-bar\`）
- \`theme.css\`：可选，前台自定义样式表（支持 \`@keyframes\` 与 \`url('./assets/xxx.webp')\`，自动拦截不安全外链）
- \`porch-art.svg\`：可选，门廊开场矢量动画（支持 \`<style>\` 与 \`@keyframes\`，禁止 \`<script>\`）
- \`preview.png\` / \`preview.svg\`：可选，后台模板卡片 16:10 预览图
- \`assets/\`：可选，封面图或纸纹背景素材

## 常用稳定选择器（data-am-*）
- 门廊：\`[data-am-part="porch-scene"]\`、\`[data-am-part="porch-art"]\`、\`[data-am-part="porch-seal"]\`、\`[data-am-part="porch-title"]\`、\`[data-am-part="porch-tagline"]\`、\`[data-am-part="porch-enter-btn"]\`、\`[data-am-porch-panel="welcome|verify|passcode|knock|knock-done|friend"]\`
- 顶栏与骨架：\`[data-am-part="site-header"]\`、\`[data-am-part="timeline-layout"]\`（\`data-am-timeline-layout="right-rail|three-col|top-bar"\`）、\`[data-am-part="timeline-months"]\`、\`[data-am-part="timeline-tags"]\`
- 内容条目：\`[data-am-part="post-card"][data-am-skill="moment|article|gallery|video|audio|file"]\`、\`[data-am-part="post-title"]\`、\`[data-am-part="post-body"]\`、\`[data-am-part="post-media"]\`、\`[data-am-part="post-tags"]\`、\`[data-am-part="post-actions"]\`
- 详情与正文：\`[data-am-part="article-detail"]\`、\`.prose-sanctuary\`、\`[data-am-part="comments-section"]\`
- 移动端全屏：\`[data-am-part="folio-stage"]\`（使用 \`--stage-bg\` / \`--stage-surface\` / \`--stage-accent\` 等变量）
`;
}

export async function exportThemeAsZipBuffer(theme: ThemeDefinition): Promise<Buffer> {
  const zip = new JSZip();
  const cleanManifest = {
    schemaVersion: 2 as const,
    id: theme.id,
    name: theme.name,
    version: theme.version || '1.0.0',
    description: theme.description,
    colorScheme: theme.colorScheme,
    defaultTimelineLayout: theme.defaultTimelineLayout,
    porchLayout: theme.porchLayout,
    porchArt: {
      mode: theme.porchArt.mode,
      ...(theme.porchArt.slot ? { slot: theme.porchArt.slot } : {}),
      ...(theme.porchArt.imageUrl ? { imageUrl: theme.porchArt.imageUrl } : {}),
    },
    porchMotion: theme.porchMotion,
    fontDisplay: theme.fontDisplay,
    radius: theme.radius,
    tokens: theme.tokens,
    stageDark: theme.stageDark,
    prose: theme.prose,
  };

  zip.file('theme.json', JSON.stringify(cleanManifest, null, 2));
  zip.file(
    'theme.css',
    theme.customCss?.trim()
      ? theme.customCss
      : `/* AnyMlog Theme Pack v2 — ${theme.name} (${theme.id}) */\n/* 可在此使用 [data-am-part="..."] 稳定选择器定制前台样式 */\n`
  );

  if (theme.porchArt.svg) {
    zip.file('porch-art.svg', theme.porchArt.svg);
  }

  // Include built-in preview SVG or custom theme preview/assets from disk
  if (theme.builtIn && theme.previewUrl?.startsWith('/themes/')) {
    const publicFile = path.join(process.cwd(), 'public', theme.previewUrl.replace(/^\/+/, ''));
    try {
      const previewBuf = await fs.readFile(publicFile);
      const ext = path.extname(publicFile).toLowerCase() || '.svg';
      zip.file(`preview${ext}`, previewBuf);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn(`Failed to bundle built-in preview for ${theme.id}:`, err);
      }
    }
  } else if (!theme.builtIn) {
    const themeDir = path.join(DATA_PATHS.themesDir, theme.id);
    try {
      const entries = await fs.readdir(themeDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && /^preview\.(png|jpg|jpeg|webp|svg)$/i.test(entry.name)) {
          zip.file(entry.name, await fs.readFile(path.join(themeDir, entry.name)));
        }
      }
      const assetsDir = path.join(themeDir, 'assets');
      const assetEntries = await fs.readdir(assetsDir, { withFileTypes: true }).catch(() => []);
      for (const entry of assetEntries) {
        if (entry.isFile() && ALLOWED_ASSET_EXTS.has(path.extname(entry.name).toLowerCase())) {
          zip.file(`assets/${entry.name}`, await fs.readFile(path.join(assetsDir, entry.name)));
        }
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn(`Failed to bundle custom assets for ${theme.id}:`, err);
      }
    }
  }

  zip.file('THEME_GUIDE.md', buildThemeGuideMarkdown(theme));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export interface ParsedThemeZip {
  manifest: Partial<ThemeDefinition>;
  themeCss: string;
  porchSvg: string;
  preview?: { filename: string; data: Buffer };
  assets: Array<{ filename: string; data: Buffer }>;
}

export async function parseThemeZipBuffer(buf: Buffer): Promise<ParsedThemeZip> {
  const zip = await JSZip.loadAsync(buf);
  const allFiles = Object.values(zip.files).filter((f) => !f.dir);
  if (allFiles.length === 0) {
    throw new Error('压缩包为空');
  }

  // Strip optional single top-level folder prefix (e.g. my-theme/theme.json -> theme.json)
  const rawNames = allFiles.map((f) => f.name.replace(/^\/+/, ''));
  const firstSegments = new Set(rawNames.map((n) => n.split('/')[0]));
  const hasWrapperDir =
    firstSegments.size === 1 &&
    rawNames.every((n) => n.includes('/')) &&
    !rawNames.some((n) => n === 'theme.json');
  const prefix = hasWrapperDir ? `${[...firstSegments][0]}/` : '';

  let totalBytes = 0;
  let manifestText = '';
  let themeCss = '';
  let porchSvg = '';
  let preview: { filename: string; data: Buffer } | undefined;
  const assets: Array<{ filename: string; data: Buffer }> = [];

  for (const file of allFiles) {
    const cleanName = file.name.replace(/^\/+/, '');
    if (cleanName.startsWith('__MACOSX/') || path.basename(cleanName).startsWith('._')) continue;
    const rel = prefix && cleanName.startsWith(prefix) ? cleanName.slice(prefix.length) : cleanName;
    if (!rel || rel.includes('..') || path.isAbsolute(rel)) {
      throw new Error(`压缩包包含非法路径: ${cleanName}`);
    }

    const data = await file.async('nodebuffer');
    if (data.length > MAX_ZIP_SINGLE_FILE_BYTES) {
      throw new Error(`文件 ${rel} 超过 3MB 上限`);
    }
    totalBytes += data.length;
    if (totalBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('主题包解压总体积超过 8MB 上限');
    }

    if (rel === 'theme.json') {
      manifestText = data.toString('utf-8');
    } else if (rel === 'theme.css') {
      themeCss = data.toString('utf-8');
    } else if (rel === 'porch-art.svg') {
      porchSvg = sanitizePorchSvg(data.toString('utf-8'));
    } else if (/^preview\.(png|jpg|jpeg|webp|svg)$/i.test(rel)) {
      preview = { filename: rel.toLowerCase(), data };
    } else if (rel.startsWith('assets/')) {
      const sub = rel.slice('assets/'.length);
      if (sub.includes('/')) continue;
      const ext = path.extname(sub).toLowerCase();
      if (!ALLOWED_ASSET_EXTS.has(ext)) continue;
      const safeFile = sub.replace(/[^a-zA-Z0-9._-]/g, '_');
      if (safeFile) assets.push({ filename: safeFile, data });
    }
  }

  if (!manifestText) {
    throw new Error('主题包缺少必填的 theme.json');
  }

  let manifest: Partial<ThemeDefinition>;
  try {
    manifest = JSON.parse(manifestText) as Partial<ThemeDefinition>;
  } catch {
    throw new Error('theme.json 格式无效，无法解析为 JSON');
  }

  return { manifest, themeCss, porchSvg, preview, assets };
}
