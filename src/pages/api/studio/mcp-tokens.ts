import type { APIRoute } from 'astro';
import {
  createMcpToken,
  getMcpAdminView,
  revokeMcpToken,
  setMcpEnabled,
} from '../../../lib/storage/config-repo';

export const GET: APIRoute = async () => {
  const view = await getMcpAdminView();
  return Response.json({ ok: true, ...view });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      action?: 'toggle' | 'create' | 'revoke';
      enabled?: boolean;
      clientName?: string;
      tokenId?: string;
    };

    if (body.action === 'toggle' && typeof body.enabled === 'boolean') {
      const enabled = await setMcpEnabled(body.enabled);
      return Response.json({ ok: true, enabled });
    }

    if (body.action === 'create') {
      const created = await createMcpToken(body.clientName || 'CustomAgent');
      const view = await getMcpAdminView();
      return Response.json({ ok: true, created, ...view });
    }

    if (body.action === 'revoke' && body.tokenId) {
      await revokeMcpToken(body.tokenId);
      const view = await getMcpAdminView();
      return Response.json({ ok: true, ...view });
    }

    return Response.json({ ok: false, error: '无效操作' }, { status: 400 });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || 'MCP 设置操作失败' },
      { status: 400 }
    );
  }
};
