import { L, normalizeSiteLocale, type SiteLocale } from '../i18n';
import { escapeHtml } from '../markdown';

export function renderOAuthConsentHtml(params: {
  siteName: string;
  sealChar: string;
  clientLabel: string;
  redirectUri: string;
  isAdmin: boolean;
  csrfToken: string;
  hiddenFields: Record<string, string>;
  errorMsg?: string;
  mcpEnabled: boolean;
  locale?: SiteLocale;
}): string {
  const locale = normalizeSiteLocale(params.locale);
  let callbackHost = params.redirectUri;
  try {
    callbackHost = new URL(params.redirectUri).host;
  } catch {
    // fallback
  }

  const hiddenInputs = Object.entries(params.hiddenFields)
    .map(
      ([k, v]) =>
        `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}" />`
    )
    .join('\n        ');

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
  <title>${escapeHtml(L(locale, '授权外部 AI 连接', '授權外部 AI 連線', 'Authorize MCP Connection'))} · ${escapeHtml(params.siteName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #FAF9F6;
      color: #1A1C1A;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #FFFFFF;
      border: 1px solid #C1C8C2;
      border-radius: 6px;
      padding: 32px 28px;
    }
    .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 20px; }
    .seal {
      width: 28px; height: 28px; border-radius: 3px; background: #B84A39; color: #FFF;
      display: inline-flex; align-items: center; justify-content: center;
      font-family: "Noto Serif SC", "Songti SC", serif; font-weight: 600; font-size: 15px;
    }
    h1 { margin: 0; font-size: 19px; font-weight: 600; font-family: "Noto Serif SC", "Songti SC", serif; }
    .meta {
      background: #F4F3F1; border: 1px solid #E2E4E1; border-radius: 4px;
      padding: 12px 14px; font-size: 13px; line-height: 1.65; color: #414844; margin-bottom: 18px;
    }
    .meta strong { color: #163828; }
    .err {
      background: #FFDAD6; color: #93000A; border-radius: 4px;
      padding: 10px 12px; font-size: 13px; margin-bottom: 16px;
    }
    label { display: block; font-size: 13px; color: #414844; margin-bottom: 6px; }
    .pwd-wrap { position: relative; margin-bottom: 16px; }
    input[type="password"], input[type="text"].pwd-input {
      width: 100%; height: 40px; padding: 0 38px 0 12px; border: 1px solid #C1C8C2; border-radius: 4px;
      font-size: 14px; background: #FAF9F6; color: #1A1C1A; outline: none;
    }
    input[type="password"]:focus, input[type="text"].pwd-input:focus { border-color: #163828; }
    .pwd-eye {
      position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
      width: 28px; height: 28px; padding: 0; border: none; background: transparent;
      color: #414844; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      border-radius: 4px; flex: none;
    }
    .pwd-eye:hover { color: #163828; }
    .actions { display: flex; gap: 10px; margin-top: 8px; }
    button, a.cancel {
      flex: 1; height: 40px; border-radius: 4px; font-size: 14px; font-weight: 500;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center; text-decoration: none;
    }
    button.primary { background: #163828; color: #FFFFFF; border: 1px solid #163828; }
    button.primary:hover { background: #2D4F3E; }
    a.cancel { background: #FAF9F6; color: #414844; border: 1px solid #C1C8C2; }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <span class="seal">${escapeHtml(params.sealChar)}</span>
      <h1>${escapeHtml(params.siteName)} · MCP 连接授权</h1>
    </div>
    ${
      !params.mcpEnabled
        ? `<div class="err">MCP 服务当前已在后台处于暂停状态。请先登录后台「MCP 管理」开启开关后再试。</div>`
        : `
    <div class="meta">
      外部应用 <strong>${escapeHtml(params.clientLabel)}</strong> 请求连接您的站点 Remote MCP 服务（读取文风与 Skill 规约、上传素材、发布及修改文章）。<br />
      授权回调域：<strong>${escapeHtml(callbackHost)}</strong>
    </div>
    ${params.errorMsg ? `<div class="err">${escapeHtml(params.errorMsg)}</div>` : ''}
    <form method="POST" action="/api/mcp/oauth/authorize">
      <input type="hidden" name="csrf_token" value="${escapeHtml(params.csrfToken)}" />
      ${hiddenInputs}
      ${
        params.isAdmin
          ? `<p style="font-size:13px;color:#163828;margin:0 0 16px;">✓ 已识别当前浏览器管理员登录态，确认后将签发可随时在后台吊销的访问令牌。</p>`
          : `<label for="admin-pwd">请输入后台管理密码以确认授权：</label>
      <div class="pwd-wrap">
        <input id="admin-pwd" class="pwd-input" name="password" type="password" required autocomplete="current-password" placeholder="管理员登录密码" />
        <button id="btn-toggle-pwd" type="button" class="pwd-eye" aria-label="显示密码" title="显示密码">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
        </button>
      </div>`
      }
      <div class="actions">
        <a class="cancel" href="${escapeHtml(params.redirectUri)}${params.redirectUri.includes('?') ? '&' : '?'}error=access_denied">拒绝</a>
        <button type="submit" class="primary">同意并授权连接</button>
      </div>
    </form>
    <script>
      (function () {
        var btn = document.getElementById('btn-toggle-pwd');
        var input = document.getElementById('admin-pwd');
        if (!btn || !input) return;
        btn.addEventListener('click', function () {
          var next = input.type === 'password' ? 'text' : 'password';
          input.type = next;
          btn.setAttribute('aria-label', next === 'text' ? '隐藏密码' : '显示密码');
          btn.setAttribute('title', next === 'text' ? '隐藏密码' : '显示密码');
        });
      })();
    </script>`
    }
  </main>
</body>
</html>`;
}
