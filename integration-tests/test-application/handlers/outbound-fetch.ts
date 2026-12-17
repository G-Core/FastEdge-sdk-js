import { getEnv } from 'fastedge::env';
import { OUTBOUND_FETCH } from '../routes.js';

export const route = OUTBOUND_FETCH.route;

export async function handler(_req: Request): Promise<Response> {
  const targetUrl = getEnv('TEST_FETCH_URL') || 'https://portal.gcore.com/assets/config.json';
  const res = await fetch(targetUrl);
  const data = (await res.json()) as { AUTH_CDN_DEBUG_ENDPOINT?: string };
  return Response.json({ status: res.status, ok: res.ok, cdnDebugEndpoint: data?.AUTH_CDN_DEBUG_ENDPOINT });
}
