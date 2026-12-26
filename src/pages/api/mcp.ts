import type { APIRoute } from 'astro';
import { dispatchMcpEndpoint } from '../../lib/mcp/http-dispatch';

export const POST: APIRoute = ({ request, url }) => dispatchMcpEndpoint(request, url);
export const GET: APIRoute = ({ request, url }) => dispatchMcpEndpoint(request, url);
export const DELETE: APIRoute = ({ request, url }) => dispatchMcpEndpoint(request, url);
export const HEAD: APIRoute = ({ request, url }) => dispatchMcpEndpoint(request, url);
export const OPTIONS: APIRoute = ({ request, url }) => dispatchMcpEndpoint(request, url);
