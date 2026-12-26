export interface SiteLegalDocs {
  privacyZh?: string;
  privacyEn?: string;
  termsZh?: string;
  termsEn?: string;
}

export type LegalDocKind = 'privacy' | 'terms';
export type LegalDocLang = 'zh' | 'en';

export const DEFAULT_LEGAL_TEMPLATES: Required<SiteLegalDocs> = {
  privacyZh: `## 1. 概述与自托管声明
**{siteName}**（\`{siteUrl}\`）是由 **{ownerName}** 独立部署与运营的个人网站（基于开源自托管程序 AnyMlog）。本隐私权政策说明本站如何处理访客基础数据，以及站长在后台主动连接第三方云盘进行数据备份时的数据使用与保护方式。

## 2. 访客数据与 Cookie
- **必要会话凭证**：本站仅在通过访问准入校验或登录后台时签发 \`HttpOnly\` 安全会话 Cookie，用于身份识别与防刷保护，不植入任何第三方广告或跨站追踪脚本。
- **互动数据**：受邀访客发表的留言与表态仅存储在站长自有服务器本地，不会出售、出租或共享给任何第三方。

## 3. 第三方云盘备份与 Google 用户数据说明
仅当站长本人在管理后台主动发起 OAuth 授权或配置存储凭据时，本站才会连接站长个人选定的云盘（如 Google Drive、Microsoft OneDrive、Dropbox、S3 兼容对象存储或 WebDAV）用于站点备份：
- **获取的数据范围**：
  - 连接 **Google Drive** 时，仅申请 \`https://www.googleapis.com/auth/drive.file\`（仅允许读写本应用自身创建的备份目录与文件，**绝不读取、修改或删除您网盘中的其他任何文件**）与 \`userinfo.email\`（仅用于在后台展示当前已关联的账号邮箱）。
  - 连接 OneDrive、Dropbox 等其他云盘时，同样遵循最小权限原则，仅用于读写指定备份目录。
- **数据用途**：所获取的授权与信息**仅用于**将本站文章、媒体资源与配置备份至站长自己的个人云盘或从中恢复，绝不用于广告推送、用户画像、数据分析、出售或训练人工智能模型。
- **存储与安全（去中心化直连）**：OAuth 刷新令牌与存储凭据均经 \`AES-256-GCM\` 加密后仅保存在站长自有服务器本地；备份流量直连站长个人云盘，不经过任何第三方中转服务器。
- **保留与撤销授权**：站长可随时在后台「数据备份与恢复」页点击「解除关联」立即清除本地保存的令牌，也可随时前往 Google 账号权限管理页（https://myaccount.google.com/permissions ）或对应云盘安全设置撤销本应用访问权限。
- **Google API 有限使用声明**：本站对从 Google API 获取之信息的使用与向任何其他应用的传输，严格遵守 *Google API Services User Data Policy*（包括其中的 Limited Use 有限使用要求）。

## 4. 联系方式
如对本隐私权政策有任何疑问或数据相关请求，{contactLineZh}`,

  privacyEn: `## 1. Overview & Self-Hosted Notice
**{siteName}** (\`{siteUrl}\`) is an independently self-hosted personal website operated by **{ownerName}** (powered by the open-source AnyMlog software). This Privacy Policy explains how visitor information is handled and how third-party cloud storage data (including Google user data) is accessed and protected when the site owner enables cloud backup.

## 2. Visitor Data & Cookies
- **Essential Cookies Only**: This site uses strictly necessary \`HttpOnly\` session cookies for access verification and anti-abuse protection. No third-party advertising trackers or cross-site analytics scripts are used.
- **Interactions**: Comments and reactions submitted by visitors are stored solely on the site owner's self-hosted server and are never sold, rented, or shared with third parties.

## 3. Cloud Backup & Google User Data Disclosure
Third-party cloud storage integrations (such as Google Drive, Microsoft OneDrive, Dropbox, S3-compatible storage, or WebDAV) are strictly optional and initiated solely by the site administrator for personal site backups:
- **Data Accessed**:
  - When connecting **Google Drive**, the application requests only \`https://www.googleapis.com/auth/drive.file\` (accessing only backup folders and files created by this app, **never reading, modifying, or deleting any other files in your Drive**) and \`userinfo.email\` (used solely to display the connected account address in the admin panel).
- **Data Usage**: Accessed permissions and tokens are used **exclusively** to back up and restore site posts, media, and settings to the administrator's own cloud storage. Data is never used for advertising, profiling, resale, or AI/ML model training.
- **Storage & Security**: OAuth refresh tokens and credentials are encrypted at rest using \`AES-256-GCM\` on the site owner's own server. Backup transfers occur directly between the self-hosted server and the chosen cloud provider without any third-party relay server.
- **Retention & Revocation**: The administrator can disconnect the account at any time from the Admin Backup page (immediately deleting local tokens) or revoke access via Google Account Permissions (https://myaccount.google.com/permissions) or the respective provider's security settings.
- **Google API Limited Use Compliance**: This application's use and transfer to any other app of information received from Google APIs adheres strictly to the *Google API Services User Data Policy*, including the Limited Use requirements.

## 4. Contact
If you have any questions regarding this Privacy Policy, {contactLineEn}`,

  termsZh: `## 1. 服务性质与自托管说明
**{siteName}**（\`{siteUrl}\`）是由 **{ownerName}** 独立部署与维护的个人网站（基于开源程序 AnyMlog），按「现状（AS IS）」向受邀访客或公开读者提供内容阅览与交流服务。

## 2. 内容版权
除另有明确注明外，本站发布的原创文字、摄影图片、音频与视频内容版权均归 **{ownerName}** 所有。未经站长书面许可，禁止以任何形式转载、镜像、批量抓取或用于商业及人工智能模型训练用途。

## 3. 访客行为规范
访问或使用本站时，您同意遵守以下基本规范：
- 不尝试绕过本站访问准入机制，不进行高频自动化抓取、扫描或恶意攻击；
- 发表留言时尊重他人，不发布违法、侵权、广告垃圾或恶意内容；
- 站长保留在不事先通知的情况下移除违规留言或限制异常访问的权利。

## 4. 第三方服务与数据责任
站长在本站后台自主配置的第三方云盘备份（Google Drive、OneDrive、Dropbox、S3 兼容存储、WebDAV 等）与外部大模型接口，均受相应服务商的服务条款约束；自托管站点的数据安全、密钥保管与备份策略由站长自行负责。

## 5. 条款更新与联系
本服务条款可能随站点功能演进适时更新并直接公布于本页。继续访问本站即视为同意最新条款。如有疑问，{contactLineZh}`,

  termsEn: `## 1. Nature of Service
**{siteName}** (\`{siteUrl}\`) is an independently self-hosted personal website operated by **{ownerName}** (powered by the open-source AnyMlog software). Content and interactive features are provided on an "AS IS" basis for personal reading and communication.

## 2. Intellectual Property
Unless otherwise stated, all original articles, photography, audio, and video published on this site are the copyright of **{ownerName}**. Unauthorized reproduction, scraping, redistribution, or use for commercial purposes or AI/ML training is prohibited without prior permission.

## 3. Acceptable Use
By accessing this site, you agree not to:
- Bypass access controls or perform automated bulk scraping, vulnerability scanning, or abusive requests;
- Submit unlawful, infringing, spam, or abusive comments.

The site owner reserves the right to moderate comments and restrict abusive access without prior notice.

## 4. Third-Party Services & Self-Hosted Responsibility
Any third-party cloud storage providers (such as Google Drive, Microsoft OneDrive, Dropbox, S3-compatible storage, or WebDAV) or external AI APIs configured by the administrator are governed by their respective terms of service. The site owner is solely responsible for their self-hosted infrastructure, encryption keys, and backups.

## 5. Changes & Contact
These Terms of Service may be updated on this page from time to time. Continued use of the site constitutes acceptance of the updated terms. For inquiries, {contactLineEn}`,
};

export function interpolateLegalTemplate(
  rawTemplate: string,
  vars: { siteName: string; ownerName: string; siteUrl: string; contactEmail?: string }
): string {
  const email = (vars.contactEmail || '').trim();
  const contactLineZh = email
    ? `请通过邮箱 [${email}](mailto:${email}) 联系站长。`
    : `请通过本站主页（${vars.siteUrl}）与站长取得联系。`;
  const contactLineEn = email
    ? `please contact the site owner at [${email}](mailto:${email}).`
    : `please reach out to the site owner via ${vars.siteUrl}.`;

  return String(rawTemplate || '')
    .replace(/\{siteName\}/g, vars.siteName)
    .replace(/\{ownerName\}/g, vars.ownerName)
    .replace(/\{siteUrl\}/g, vars.siteUrl)
    .replace(/\{contactEmail\}/g, email)
    .replace(/\{contactLineZh\}/g, contactLineZh)
    .replace(/\{contactLineEn\}/g, contactLineEn);
}

export function resolveLegalMarkdown(
  kind: LegalDocKind,
  lang: LegalDocLang,
  site: { siteName: string; ownerName: string; contactEmail?: string; legal?: SiteLegalDocs | null },
  siteUrl: string
): string {
  const key: keyof SiteLegalDocs =
    kind === 'privacy'
      ? lang === 'en'
        ? 'privacyEn'
        : 'privacyZh'
      : lang === 'en'
        ? 'termsEn'
        : 'termsZh';

  const custom = site.legal?.[key]?.trim();
  const template = custom || DEFAULT_LEGAL_TEMPLATES[key];
  return interpolateLegalTemplate(template, {
    siteName: site.siteName || 'AnyMlog',
    ownerName: site.ownerName || 'AnyMlog',
    siteUrl,
    contactEmail: site.contactEmail,
  });
}
