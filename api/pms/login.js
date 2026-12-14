import { sendJson, readJson, methodNotAllowed } from '../_lib/http.js';
import { checkPassword, issueSessionCookie } from '../_lib/session.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  try {
    const { password } = await readJson(req);
    if (!checkPassword(password)) {
      // Small fixed delay to slow down guessing.
      await new Promise((r) => setTimeout(r, 600));
      return sendJson(res, 401, { error: 'invalid_password' });
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': issueSessionCookie(req) });
  } catch (err) {
    console.error('[pms/login]', err);
    return sendJson(res, 500, { error: 'server_misconfigured' });
  }
}
