import { sendJson, methodNotAllowed } from '../_lib/http.js';
import { hasSession } from '../_lib/session.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    if (!hasSession(req)) return sendJson(res, 401, { error: 'unauthorized' });
    return sendJson(res, 200, { ok: true, role: 'staff' });
  } catch (err) {
    console.error('[pms/me]', err);
    return sendJson(res, 500, { error: 'server_misconfigured' });
  }
}
