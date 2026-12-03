// 密码哈希、会话 cookie、登录限速
const enc = new TextEncoder();
const ITER = 100000; // Workers 的 PBKDF2 上限

const b64u = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64u(salt)}$${b64u(await pbkdf2(password, salt, ITER))}`;
}

export async function verifyPassword(password, stored) {
  const [kind, iter, salt, hash] = String(stored).split('$');
  if (kind !== 'pbkdf2') return false;
  return timingSafeEqual(b64u(await pbkdf2(password, unb64u(salt), Number(iter))), hash);
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

const COOKIE = 'cfmail_s';
const TTL = 30 * 24 * 3600;

// 会话令牌：网页放在 cookie 里，IMAP 网关放在 Authorization 头里；改密码、停用账号后一起失效
export async function makeToken(env, user) {
  const payload = b64u(enc.encode(JSON.stringify({ u: user.id, v: user.session_ver, e: Math.floor(Date.now() / 1000) + TTL })));
  return `${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
}

export async function makeSessionCookie(env, user) {
  return `${COOKIE}=${await makeToken(env, user)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL}`;
}

export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export async function getSessionUser(request, env) {
  if (!env.SESSION_SECRET) throw new Error('SESSION_SECRET 未设置');
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? userFromToken(env, m[1]) : null;
}

export async function userFromToken(env, token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig || !timingSafeEqual(await hmac(env.SESSION_SECRET, payload), sig)) return null;
  let p;
  try {
    p = JSON.parse(new TextDecoder().decode(unb64u(payload)));
  } catch {
    return null;
  }
  if (!p.e || p.e < Date.now() / 1000) return null;
  const user = await env.DB.prepare('SELECT id, address, name, is_admin, session_ver, disabled, lang FROM users WHERE id = ?').bind(p.u).first();
  if (!user || user.session_ver !== p.v || user.disabled) return null;
  return user;
}

// ---------- API 令牌:Authorization: Bearer om_… ----------
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const bearerOf = (request) => (/^Bearer\s+(om_[\w-]{20,})$/.exec(request.headers.get('Authorization') || '') || [])[1] || null;

export async function newApiToken() {
  const token = 'om_' + b64u(crypto.getRandomValues(new Uint8Array(24)));
  return { token, hash: await sha256(token), hint: token.slice(0, 7) + '…' + token.slice(-4) };
}

export async function userFromApiToken(env, token) {
  const row = await env.DB.prepare('SELECT id, user_id, last_used FROM api_tokens WHERE hash = ?').bind(await sha256(token)).first();
  if (!row) return null;
  const user = await env.DB.prepare('SELECT id, address, name, is_admin, session_ver, disabled, lang FROM users WHERE id = ?').bind(row.user_id).first();
  if (!user || user.disabled) return null;
  // 最近使用时间:一分钟内不重复写
  if (Date.now() - row.last_used > 60000) await env.DB.prepare('UPDATE api_tokens SET last_used = ? WHERE id = ?').bind(Date.now(), row.id).run();
  return { ...user, via_token: true };
}

// 同一 IP 或同一账号连续失败 5 次,锁 15 分钟
const MAX_FAIL = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function checkLocked(env, keys) {
  const now = Date.now();
  for (const k of keys) {
    const r = await env.DB.prepare('SELECT count, until FROM login_fail WHERE key = ?').bind(k).first();
    if (r && r.count >= MAX_FAIL && r.until > now) return true;
  }
  return false;
}

export async function recordFail(env, keys) {
  const now = Date.now();
  for (const k of keys) {
    await env.DB.prepare(
      `INSERT INTO login_fail (key, count, until) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET count = CASE WHEN until < ?3 THEN 1 ELSE count + 1 END, until = ?2`
    ).bind(k, now + LOCK_MS, now).run();
  }
}

export async function clearFail(env, keys) {
  for (const k of keys) await env.DB.prepare('DELETE FROM login_fail WHERE key = ?').bind(k).run();
}
