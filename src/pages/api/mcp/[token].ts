import type { APIRoute } from 'astro';
import { dispatchMcpEndpoint } from '../../../lib/mcp/http-dispatch';

export const POST: APIRoute = ({ request, url, params }) =>
  dispatchMcpEndpoint(request, url, params.token);
export const GET: APIRoute = ({ request, url, params }) =>
  dispatchMcpEndpoint(request, url, params.token);
export const DELETE: APIRoute = ({ request, url, params }) =>
  dispatchMcpEndpoint(request, url, params.token);
export const HEAD: APIRoute = ({ request, url, params }) =>
  dispatchMcpEndpoint(request, url, params.token);
export const OPTIONS: APIRoute = ({ request, url, params }) =>
  dispatchMcpEndpoint(request, url, params.token);
