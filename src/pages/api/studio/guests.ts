import type { APIRoute } from 'astro';
import {
  getAccessControlAdminView,
  isValidAccessMode,
  setAccessMode,
  setAllowSearchIndexing,
  setOpenDirectToTimeline,
  updateAccessPasscode,
} from '../../../lib/storage/access-mode-repo';
import {
  addGuestToWhitelist,
  approveGuestKnock,
  banGuestIp,
  getGuestsData,
  ignoreAllGuestKnocks,
  ignoreGuestKnock,
  removeGuestFromWhitelist,
  unbanGuestIp,
} from '../../../lib/storage/config-repo';

export const GET: APIRoute = async () => {
  const [guests, accessControl] = await Promise.all([
    getGuestsData(),
    getAccessControlAdminView(),
  ]);
  return Response.json({ ok: true, ...guests, accessControl });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      action?:
        | 'approve'
        | 'ignore'
        | 'ignore_all'
        | 'ban_ip'
        | 'unban_ip'
        | 'add'
        | 'remove'
        | 'set_access_mode'
        | 'set_search_indexing'
        | 'set_open_direct_timeline'
        | 'update_passcode';
      id?: string;
      name?: string;
      ip?: string;
      mode?: string;
      passcode?: string;
      enabled?: boolean;
    };

    if (body.action === 'set_access_mode') {
      if (!isValidAccessMode(body.mode)) {
        return Response.json({ ok: false, error: '无效的门廊访问方式' }, { status: 400 });
      }
      const [accessControl, guests] = await Promise.all([
        setAccessMode(body.mode),
        getGuestsData(),
      ]);
      return Response.json({ ok: true, ...guests, accessControl });
    }

    if (body.action === 'set_search_indexing') {
      const [accessControl, guests] = await Promise.all([
        setAllowSearchIndexing(Boolean(body.enabled)),
        getGuestsData(),
      ]);
      return Response.json({ ok: true, ...guests, accessControl });
    }

    if (body.action === 'set_open_direct_timeline') {
      const [accessControl, guests] = await Promise.all([
        setOpenDirectToTimeline(Boolean(body.enabled)),
        getGuestsData(),
      ]);
      return Response.json({ ok: true, ...guests, accessControl });
    }

    if (body.action === 'update_passcode') {
      const accessControl = await updateAccessPasscode(body.passcode || '');
      const guests = await getGuestsData();
      return Response.json({ ok: true, ...guests, accessControl });
    }

    let updated;
    if (body.action === 'approve' && (body.id || body.name)) {
      updated = await approveGuestKnock(body.id || body.name!);
    } else if (body.action === 'ignore' && body.id) {
      updated = await ignoreGuestKnock(body.id);
    } else if (body.action === 'ignore_all') {
      updated = await ignoreAllGuestKnocks();
    } else if (body.action === 'ban_ip' && (body.id || body.ip)) {
      updated = await banGuestIp({ knockId: body.id, ip: body.ip });
    } else if (body.action === 'unban_ip' && body.ip) {
      updated = await unbanGuestIp(body.ip);
    } else if (body.action === 'add' && body.name) {
      updated = await addGuestToWhitelist(body.name);
    } else if (body.action === 'remove' && body.name) {
      updated = await removeGuestFromWhitelist(body.name);
    } else {
      return Response.json({ ok: false, error: '参数不完整' }, { status: 400 });
    }

    const accessControl = await getAccessControlAdminView();
    return Response.json({ ok: true, ...updated, accessControl });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '门禁设置更新失败' },
      { status: 400 }
    );
  }
};
