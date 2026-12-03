// 临时地址、个人设置、草稿、管理后台(账号、别名群组、收信规则、统计、记录)
import { hashPassword } from './auth.js';
import { saveSetting, getSetting } from './config.js';
import { snippetOf, sendOut, subOwner } from './mail.js';
import { hookPush } from './push.js';
import { tgCall, tgLink } from './telegram.js';
import { L, userLang } from './lang.js';
import { checkToken, addDest, destStatus, destStatuses, resendDest } from './cfapi.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const err = (msg, status = 400) => json({ error: msg }, status);
const body = (request) => request.json().catch(() => ({}));

export const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
const LOCAL_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const domainsOf = (env) => (env.DOMAINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const isLocal = (env, a) => domainsOf(env).includes(String(a).split('@')[1]);
const clean = (s, n = 200) => String(s ?? '').trim().slice(0, n);
const lower = (s) => String(s || '').trim().toLowerCase();
const DAY = 86400000;

// 地址是否已被账号、临时地址、别名或群组占用
async function taken(env, address) {
  const u = await env.DB.prepare('SELECT 1 FROM users WHERE address = ?').bind(address).first();
  const a = await env.DB.prepare('SELECT 1 FROM addresses WHERE address = ?').bind(address).first();
  return !!(u || a);
}

// 外部转发地址：必须是本域名以外的合法邮箱
const FWD_MODES = ['cf', 'send'];
function checkMode(env, v) {
  if (!FWD_MODES.includes(v)) return { error: '转发方式不对' };
  if (v === 'send' && !env.RESEND_API_KEY) return { error: '还没开通 Resend 发信，不能用这种转发方式' };
  return { value: v };
}

function checkFwd(env, v) {
  const a = lower(v);
  if (!a) return { value: '' };
  if (!EMAIL_RE.test(a)) return { error: `转发地址格式无效：${a}` };
  if (isLocal(env, a)) return { error: '转发地址不能为本域名地址' };
  return { value: a };
}

// 保存账号转发前:转发服务要开着;直接转发的地址自动提交到 Cloudflare 等待验证
async function prepFwd(env, to, mode) {
  if (!to) return null;
  if (!env.FWD_ON) return '转发服务未开启，请联系管理员';
  if (mode === 'send') return null;
  try { await addDest(env, to); return null; }
  catch (e) { return `无法提交到 Cloudflare：${e.message}`; }
}

function randomLocal() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(10))].map((n) => abc[n % abc.length]).join('');
}

// 当前用户可以用来发信的地址：自己、自己的别名、自己启用中的临时地址
export async function fromAddresses(env, user) {
  const r = await env.DB.prepare(
    `SELECT address, kind FROM addresses WHERE owner = ? AND kind IN ('alias', 'temp') AND enabled = 1 AND (expires_at = 0 OR expires_at > ?) ORDER BY kind, address`
  ).bind(user.address, Date.now()).all();
  return [user.address, ...r.results.map((x) => x.address)];
}

const addrRow = (a) => ({ ...a, members: JSON.parse(a.members || '[]') });

// ---------- 品牌(系统名称、Logo):不用登录就能读，登录页也要显示 ----------
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'];
export async function brandRoutes(path, method, env, url) {
  if (path === '/brand' && method === 'GET') {
    const name = (await getSetting(env, 'brand_name')) || 'OneMail';
    const ver = await getSetting(env, 'brand_logo_ver');
    return json({ name, logo: ver ? `/api/brand/logo?v=${ver}` : '' });
  }
  if (path === '/brand/logo' && method === 'GET') {
    const obj = await env.BUCKET.get('brand/logo');
    if (!obj) return err('未设置 Logo', 404);
    return new Response(obj.body, {
      headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'image/png',
        'Cache-Control': url.searchParams.get('v') ? 'public, max-age=31536000, immutable' : 'no-cache',
        // SVG 也可能带脚本：单独打开时不让它运行
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return null;
}

// 升级前用过的前缀(收过信但没登记的地址)补登记成自动临时地址，只做一次
async function backfillAuto(env) {
  // 以前单独设过去向的临时地址：管理员的改成跟随全局设置，普通账号的改成进自己邮箱
  if (!(await getSetting(env, 'temp_global_v1'))) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE addresses SET auto = 1, deliver = 1, fwd_to = '' WHERE kind = 'temp' AND (owner IS NULL OR owner IN (SELECT address FROM users WHERE is_admin = 1))`),
      env.DB.prepare(`UPDATE addresses SET auto = 0, deliver = 1, fwd_to = '' WHERE kind = 'temp' AND owner IN (SELECT address FROM users WHERE is_admin = 0)`),
    ]);
    await saveSetting(env, 'temp_global_v1', String(Date.now()));
  }
  if (!(await getSetting(env, 'sub_temp_v1'))) {
    const r = await env.DB.prepare(`SELECT address FROM addresses WHERE kind = 'temp' AND auto = 1 AND instr(address, '.') > 0`).all();
    for (const x of r.results) {
      const sub = await subOwner(env, x.address);
      if (sub) await env.DB.prepare('UPDATE addresses SET owner = ?, auto = 0 WHERE address = ?').bind(sub.address, x.address).run();
    }
    await saveSetting(env, 'sub_temp_v1', String(Date.now()));
  }
  if (await getSetting(env, 'auto_temp_v1')) return;
  const r = await env.DB.prepare(
    `SELECT envelope_to AS a, mailbox, COUNT(*) AS n, MAX(date) AS last FROM messages
     WHERE envelope_to IS NOT NULL AND folder NOT IN ('sent', 'drafts') GROUP BY envelope_to, mailbox`
  ).all();
  const users = new Set((await env.DB.prepare('SELECT address FROM users').all()).results.map((x) => x.address));
  const known = new Set((await env.DB.prepare('SELECT address FROM addresses').all()).results.map((x) => x.address));
  const merged = new Map();
  for (const x of r.results) {
    const [l, d] = String(x.a).toLowerCase().split('@');
    if (!d || !isLocal(env, x.a)) continue;
    const addr = `${l.split('+')[0]}@${d}`;
    if (users.has(addr) || known.has(addr) || addr === x.mailbox) continue;
    const m = merged.get(addr) || { owner: x.mailbox, n: 0, last: 0 };
    m.n += x.n; m.last = Math.max(m.last, x.last);
    merged.set(addr, m);
  }
  const stmts = [...merged].map(([addr, m]) => env.DB.prepare(
    `INSERT OR IGNORE INTO addresses (address, kind, owner, auto, hits, last_at, created_at) VALUES (?, 'temp', ?, 1, ?, ?, ?)`
  ).bind(addr, m.owner, m.n, m.last, m.last));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  await saveSetting(env, 'auto_temp_v1', String(Date.now()));
}

export async function extra(path, method, request, env, user, url) {
  // ---------- 个人设置 ----------
  if (path === '/settings' && method === 'GET') {
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    const used = (await env.DB.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM messages WHERE mailbox = ?').bind(u.address).first()).n;
    const sent = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE mailbox = ? AND folder = 'sent' AND date > ?`).bind(u.address, Date.now() - DAY).first()).n;
    return json({
      name: u.name, signature: u.signature, fwd_to: u.fwd_to, fwd_keep: !!u.fwd_keep, fwd_mode: u.fwd_mode || 'cf',
      ar_on: !!u.ar_on, ar_subject: u.ar_subject, ar_body: u.ar_body, ar_until: u.ar_until,
      quota_mb: u.quota_mb, used, send_limit: u.send_limit, sent_24h: sent,
      tg_bot: env.TG_TOKEN ? env.TG_BOT : '', tg_bound: !!u.tg_chat, tg_body: !!u.tg_body, tg_bulk: !!u.tg_bulk, hook_url: u.hook_url || '',
      fwd_status: await fwdStatus(env, u),
      fwd_verify: await verifyOf(env, u),
    });
  }
  if (path === '/settings' && method === 'POST') {
    const b = await body(request);
    const sets = [], args = [];
    const put = (col, v) => { sets.push(`${col} = ?`); args.push(v); };
    if ('name' in b) put('name', clean(b.name, 80));
    if ('signature' in b) put('signature', clean(b.signature, 2000));
    if ('fwd_to' in b) {
      const f = checkFwd(env, b.fwd_to); if (f.error) return err(f.error);
      const fm = checkMode(env, b.fwd_mode || 'cf'); if (fm.error) return err(fm.error);
      const e = await prepFwd(env, f.value, fm.value); if (e) return err(e);
      put('fwd_to', f.value); put('fwd_mode', fm.value);
    }
    if ('fwd_keep' in b) put('fwd_keep', b.fwd_keep ? 1 : 0);
    if ('ar_on' in b) put('ar_on', b.ar_on ? 1 : 0);
    if ('ar_subject' in b) put('ar_subject', clean(b.ar_subject, 200));
    if ('ar_body' in b) put('ar_body', clean(b.ar_body, 5000));
    if ('ar_until' in b) put('ar_until', Number(b.ar_until) || 0);
    if ('tg_body' in b) put('tg_body', b.tg_body ? 1 : 0);
    if ('tg_bulk' in b) put('tg_bulk', b.tg_bulk ? 1 : 0);
    if ('hook_url' in b) {
      const h = String(b.hook_url || '').trim();
      if (h && (!/^https?:\/\/[^\s]+$/i.test(h) || h.length > 500)) return err('Webhook 地址无效，需以 http:// 或 https:// 开头');
      put('hook_url', h);
    }
    if (!sets.length) return json({ ok: true });
    await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args, user.id).run();
    return json({ ok: true });
  }

  // Webhook 测试推送
  if (path === '/hook/test' && method === 'POST') {
    const u = await env.DB.prepare('SELECT address, hook_url FROM users WHERE id = ?').bind(user.id).first();
    if (!u.hook_url) return err('请先保存 Webhook 地址');
    try {
      await hookPush(env, u, { from: { name: 'OneMail', address: u.address }, subject: '测试推送', snippet: '收到这条消息说明 Webhook 推送正常', rcpt: u.address, code: '123456' });
    } catch (e) { return err(`推送失败：${e.message}`); }
    return json({ ok: true });
  }

  // 重新发送 Cloudflare 验证邮件(直接转发的目标地址)
  if (path === '/fwd/verify' && method === 'POST') {
    const u = await env.DB.prepare('SELECT fwd_to, fwd_mode FROM users WHERE id = ?').bind(user.id).first();
    if (!env.FWD_ON) return err('转发服务未开启');
    if (!u.fwd_to || u.fwd_mode === 'send') return err('无需验证');
    try { const st = await resendDest(env, u.fwd_to); return json({ ok: true, status: st }); }
    catch (e) { return err(`无法提交到 Cloudflare：${e.message}`); }
  }

  // 发测试信:从自己的地址发给自己,走完整的收信 → 转发流程
  if (path === '/fwd/test' && method === 'POST') {
    const u = await env.DB.prepare('SELECT address, name, fwd_to FROM users WHERE id = ?').bind(user.id).first();
    if (!u.fwd_to) return err('未设置转发地址');
    if (!env.RESEND_API_KEY && !env.EMAIL) return err('发信服务未启用，无法发送测试邮件');
    const at = Date.now();
    try {
      await sendOut(env, {
        from: { email: u.address, name: u.name || '' }, to: [u.address], cc: [], bcc: [], attachments: [],
        subject: 'OneMail 转发测试', text: `这是一封转发测试邮件。若 ${u.fwd_to} 收到本邮件，说明转发配置正确。`,
      });
    } catch (e) {
      // Cloudflare 自带发信未开通时只能发给已验证地址
      if (/not a verified address/i.test(e.message)) return err('当前发信方式无法发送测试邮件，请用其他邮箱给本邮箱发一封邮件进行测试');
      return err(`测试邮件发送失败：${e.message}`);
    }
    return json({ ok: true, at });
  }

  // ---------- 临时地址(每个人管自己的；管理员加 ?all=1 看全部) ----------
  if (path === '/temp' && method === 'GET') {
    await backfillAuto(env);
    const all = user.is_admin && url.searchParams.get('all') === '1';
    // 管理员的「我的」也包括没有归属邮箱的自动地址(兜底只转发、不存邮箱时)
    const mine = user.is_admin ? '(owner = ? OR owner IS NULL)' : 'owner = ?';
    const r = await env.DB.prepare(
      `SELECT * FROM addresses WHERE kind = 'temp' ${all ? '' : 'AND ' + mine} ORDER BY MAX(last_at, created_at) DESC`
    ).bind(...(all ? [] : [user.address])).all();
    const out = { items: r.results.map(addrRow), domain: domainsOf(env)[0] || '' };
    // 默认规则就是兜底规则；管理员能看能改
    out.catch_all_on = !!env.CATCH_ALL_ON;
    if (user.is_admin) out.defaults = { box: env.CATCH_ALL || '', fwd: '', locked: !!env.CATCH_ALL_LOCKED };
    return json(out);
  }
  if (path === '/temp' && method === 'POST') {
    const b = await body(request);
    const domain = domainsOf(env)[0];
    if (!domain) return err('未配置域名');
    let local = lower(b.local).replace(/@.*$/, '');
    if (!local) local = randomLocal();
    if (!LOCAL_RE.test(local) || local.includes('+')) return err('地址仅支持小写字母、数字、点、连字符和下划线');
    const address = `${local}@${domain}`;
    if (await taken(env, address)) return err('该地址已被占用');
    if (!user.is_admin) { const o = await subOwner(env, address); if (o && o.address !== user.address) return err('该地址已被占用'); }
    const days = Number(b.days) || 0;
    // 去向不在这里设：管理员的临时地址跟随全局设置(设置 → 临时邮箱收件地址)，普通账号的进自己邮箱
    await env.DB.prepare(
      `INSERT INTO addresses (address, kind, owner, auto, note, expires_at, created_at) VALUES (?, 'temp', ?, ?, ?, ?, ?)`
    ).bind(address, user.address, user.is_admin ? 1 : 0, clean(b.note, 100), days ? Date.now() + days * DAY : 0, Date.now()).run();
    return json({ ok: true, address });
  }
  let m = path.match(/^\/temp\/([^/]+)$/);
  if (m) {
    const address = lower(decodeURIComponent(m[1]));
    const a = await env.DB.prepare(`SELECT * FROM addresses WHERE address = ? AND kind = 'temp'`).bind(address).first();
    if (!a || (a.owner !== user.address && !user.is_admin)) return err('临时地址不存在', 404);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM addresses WHERE address = ?').bind(address).run();
      return json({ ok: true });
    }
    if (method === 'PATCH') {
      const b = await body(request);
      const next = { ...a };
      if ('enabled' in b) next.enabled = b.enabled ? 1 : 0;
      if ('note' in b) next.note = clean(b.note, 100);
      if ('days' in b) { const d = Number(b.days) || 0; next.expires_at = d ? Date.now() + d * DAY : 0; }
      await env.DB.prepare('UPDATE addresses SET enabled = ?, note = ?, expires_at = ? WHERE address = ?')
        .bind(next.enabled, next.note, next.expires_at, address).run();
      return json({ ok: true });
    }
  }

  // ---------- 草稿 ----------
  if (path === '/drafts' && method === 'POST') {
    const fd = await request.formData();
    const id = String(fd.get('draft_id') || '') || crypto.randomUUID();
    let old = null;
    if (fd.get('draft_id')) {
      old = await env.DB.prepare(`SELECT mailbox, attach_json FROM messages WHERE id = ? AND folder = 'drafts'`).bind(id).first();
      if (!old || old.mailbox !== user.address) return err('草稿不存在', 404);
    }
    // 附件:每次保存整组替换
    const files = fd.getAll('files').filter((f) => f && typeof f === 'object' && f.size > 0);
    let bytes = 0;
    for (const f of files) bytes += f.size;
    if (bytes > 20 * 1048576) return err('附件总大小不能超过 20MB');
    if (old) await env.BUCKET.delete(JSON.parse(old.attach_json || '[]').map((a) => `att/${id}/${a.i}`));
    const attach = [];
    for (const [i, f] of files.entries()) {
      const type = f.type || 'application/octet-stream';
      await env.BUCKET.put(`att/${id}/${i}`, await f.arrayBuffer(), { httpMetadata: { contentType: type } });
      attach.push({ i, filename: f.name || 'file', type, size: f.size, cid: null, inline: false });
    }
    const list = (k) => String(fd.get(k) || '').split(/[,;，；\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean).map((address) => ({ name: '', address }));
    const text = String(fd.get('text') || '');
    const subject = String(fd.get('subject') || '').slice(0, 500);
    const meta = { from: lower(fd.get('from')) || user.address, bcc: list('bcc'), reply_to_id: String(fd.get('reply_to_id') || ''), html: String(fd.get('html') || '').slice(0, 2000000) };
    await env.BUCKET.put(`body/${id}.json`, JSON.stringify({ text, html: '', draft: meta }));
    await env.BUCKET.delete(`raw/${id}.eml`); // IMAP 读过的旧版原文作废
    await env.DB.prepare(
      `INSERT INTO messages (id, mailbox, folder, from_addr, from_name, to_json, cc_json, subject, snippet, attach_json, has_attach, size, seen, date)
       VALUES (?, ?, 'drafts', ?, '', ?, ?, ?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT(id) DO UPDATE SET to_json = excluded.to_json, cc_json = excluded.cc_json, subject = excluded.subject,
         snippet = excluded.snippet, attach_json = excluded.attach_json, has_attach = excluded.has_attach,
         size = excluded.size, date = excluded.date, from_addr = excluded.from_addr`
    ).bind(id, user.address, meta.from, JSON.stringify(list('to')), JSON.stringify(list('cc')), subject, snippetOf(text, ''),
      JSON.stringify(attach), attach.length ? 1 : 0, text.length + bytes, Date.now()).run();
    return json({ ok: true, id });
  }

  // ---------- Telegram 通知(每个人自己绑定) ----------
  if (path === '/tg/link' && method === 'POST') {
    if (!env.TG_TOKEN || !env.TG_BOT) return err('管理员尚未配置 Telegram 机器人');
    return json({ url: await tgLink(env, user.id) });
  }
  if (path === '/tg/unbind' && method === 'POST') {
    await env.DB.prepare("UPDATE users SET tg_chat = '' WHERE id = ?").bind(user.id).run();
    return json({ ok: true });
  }
  if (path === '/tg/test' && method === 'POST') {
    const u = await env.DB.prepare('SELECT tg_chat, lang FROM users WHERE id = ?').bind(user.id).first();
    if (!env.TG_TOKEN || !u?.tg_chat) return err('尚未绑定 Telegram');
    const text = L(await userLang(env, u), `测试消息：${user.address} 的新邮件将推送至此。`, `Test message: new mail for ${user.address} will appear here.`);
    const j = await tgCall(env.TG_TOKEN, 'sendMessage', { chat_id: u.tg_chat, text });
    if (!j.ok) return err(`发送失败：${j.description || ''}`);
    return json({ ok: true });
  }

  if (!path.startsWith('/admin/')) return null;
  if (!user.is_admin) return err('需要管理员权限', 403);

  // ---------- 概览 ----------
  if (path === '/admin/overview' && method === 'GET') {
    const now = Date.now();
    const one = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).first()).n;
    const top = await env.DB.prepare(
      `SELECT envelope_to AS address, COUNT(*) AS n FROM messages WHERE folder != 'sent' AND envelope_to IS NOT NULL AND date > ? GROUP BY envelope_to ORDER BY n DESC LIMIT 8`
    ).bind(now - 30 * DAY).all();
    const senders = await env.DB.prepare(
      `SELECT from_addr AS address, MAX(from_name) AS name, COUNT(*) AS n FROM messages
       WHERE folder NOT IN ('sent', 'drafts') AND from_addr != '' AND date > ? GROUP BY from_addr ORDER BY n DESC LIMIT 6`
    ).bind(now - 30 * DAY).all();
    const days = await env.DB.prepare(
      `SELECT CAST((? - date) / ${DAY} AS INTEGER) AS d, SUM(CASE WHEN folder = 'sent' THEN 1 ELSE 0 END) AS sent,
         SUM(CASE WHEN folder NOT IN ('sent', 'drafts') THEN 1 ELSE 0 END) AS recv
       FROM messages WHERE date > ? GROUP BY d`
    ).bind(now, now - 14 * DAY).all();
    return json({
      users: await one('SELECT COUNT(*) AS n FROM users'),
      disabled: await one('SELECT COUNT(*) AS n FROM users WHERE disabled = 1'),
      temps: await one(`SELECT COUNT(*) AS n FROM addresses WHERE kind = 'temp' AND enabled = 1`),
      aliases: await one(`SELECT COUNT(*) AS n FROM addresses WHERE kind IN ('alias', 'group')`),
      messages: await one(`SELECT COUNT(*) AS n FROM messages WHERE folder != 'drafts'`),
      storage: await one('SELECT COALESCE(SUM(size), 0) AS n FROM messages'),
      recv_24h: await one(`SELECT COUNT(*) AS n FROM messages WHERE folder NOT IN ('sent', 'drafts') AND date > ?`, now - DAY),
      sent_24h: await one(`SELECT COUNT(*) AS n FROM messages WHERE folder = 'sent' AND date > ?`, now - DAY),
      rejects_7d: await one(`SELECT COUNT(*) AS n FROM logs WHERE kind = 'reject' AND at > ?`, now - 7 * DAY),
      // 只报还没恢复的：当前转发目标最近一次转发是失败的
      fwd_broken: (await env.DB.prepare(
        `SELECT DISTINCT u.fwd_to AS addr FROM users u JOIN logs l ON l.id = (
           SELECT id FROM logs WHERE kind IN ('forward', 'forward_fail') AND instr(detail, '转发到 ' || u.fwd_to) > 0 ORDER BY at DESC, id DESC LIMIT 1)
         WHERE u.fwd_to != '' AND l.kind = 'forward_fail' AND l.at > ?`
      ).bind(now - 7 * DAY).all()).results.map((r) => r.addr),
      top: top.results,
      senders: senders.results,
      days: days.results,
      can_resend: !!env.RESEND_API_KEY,
      can_send: !!(env.RESEND_API_KEY || env.EMAIL),
    });
  }

  // ---------- 账号 ----------
  if (path === '/admin/users' && method === 'GET') {
    const r = await env.DB.prepare(
      `SELECT u.id, u.address, u.name, u.is_admin, u.disabled, u.quota_mb, u.send_limit, u.fwd_to, u.fwd_mode, u.ar_on, u.last_login, u.created_at,
         (SELECT COUNT(*) FROM messages m WHERE m.mailbox = u.address) AS total,
         (SELECT COUNT(*) FROM messages m WHERE m.mailbox = u.address AND m.folder NOT IN ('sent', 'drafts')) AS recv,
         (SELECT COUNT(*) FROM messages m WHERE m.mailbox = u.address AND m.folder = 'sent') AS sent,
         (SELECT COALESCE(SUM(size), 0) FROM messages m WHERE m.mailbox = u.address) AS used,
         (SELECT group_concat(a.address, ', ') FROM addresses a WHERE a.owner = u.address AND a.kind = 'alias') AS aliases
       FROM users u ORDER BY u.is_admin DESC, u.address`
    ).all();
    if (env.FWD_ON && r.results.some((u) => u.fwd_to && u.fwd_mode !== 'send')) {
      const st = await destStatuses(env).catch(() => null);
      if (st) for (const u of r.results) if (u.fwd_to && u.fwd_mode !== 'send') u.fwd_verify = st.get(u.fwd_to) || 'missing';
    }
    return json({ items: r.results, domains: domainsOf(env), catch_all: env.CATCH_ALL || '', default_quota_mb: Number(await getSetting(env, 'default_quota_mb')) || 0 });
  }
  if (path === '/admin/users' && method === 'POST') {
    const b = await body(request);
    const address = lower(b.address);
    if (!EMAIL_RE.test(address) || address.includes('+')) return err('地址格式无效');
    if (!isLocal(env, address)) return err(`仅支持以下域名：${domainsOf(env).join(', ')}`);
    if (String(b.password || '').length < 10) return err('密码至少 10 位');
    if (await taken(env, address)) return err('该地址已被账号、别名或临时地址占用');
    const f = checkFwd(env, b.fwd_to); if (f.error) return err(f.error);
    const fm = b.fwd_mode ? checkMode(env, b.fwd_mode) : { value: 'cf' }; if (fm.error) return err(fm.error);
    { const e = await prepFwd(env, f.value, fm.value); if (e) return err(e); }
    await env.DB.prepare('INSERT INTO users (address, name, pass_hash, is_admin, quota_mb, send_limit, fwd_to, fwd_keep, fwd_mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(address, clean(b.name, 80), await hashPassword(b.password), b.is_admin ? 1 : 0, Math.max(0, Number('quota_mb' in b ? b.quota_mb : await getSetting(env, 'default_quota_mb')) || 0), Math.max(0, Number(b.send_limit) || 0),
        f.value, b.fwd_keep === false ? 0 : 1, fm.value, Date.now()).run();
    return json({ ok: true });
  }
  m = path.match(/^\/admin\/users\/(\d+)(\/password|\/logout)?$/);
  if (m) {
    const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(Number(m[1])).first();
    if (!target) return err('没有这个账号', 404);
    const self = target.id === user.id;
    if (m[2] === '/password' && method === 'POST') {
      const { password } = await body(request);
      if (String(password || '').length < 10) return err('密码至少 10 位');
      await env.DB.prepare('UPDATE users SET pass_hash = ?, session_ver = session_ver + 1 WHERE id = ?').bind(await hashPassword(password), target.id).run();
      return json({ ok: true });
    }
    if (m[2] === '/logout' && method === 'POST') {
      await env.DB.prepare('UPDATE users SET session_ver = session_ver + 1 WHERE id = ?').bind(target.id).run();
      return json({ ok: true });
    }
    if (!m[2] && method === 'PATCH') {
      const b = await body(request);
      if (self && ('disabled' in b && b.disabled)) return err('不能停用自己');
      if (self && ('is_admin' in b && !b.is_admin)) return err('不能取消自己的管理员');
      const sets = [], args = [];
      const put = (col, v) => { sets.push(`${col} = ?`); args.push(v); };
      if ('name' in b) put('name', clean(b.name, 80));
      if ('is_admin' in b) put('is_admin', b.is_admin ? 1 : 0);
      if ('quota_mb' in b) put('quota_mb', Math.max(0, Number(b.quota_mb) || 0));
      if ('send_limit' in b) put('send_limit', Math.max(0, Number(b.send_limit) || 0));
      if ('fwd_to' in b) {
        const f = checkFwd(env, b.fwd_to); if (f.error) return err(f.error);
        const fm = checkMode(env, b.fwd_mode || 'cf'); if (fm.error) return err(fm.error);
        const e = await prepFwd(env, f.value, fm.value); if (e) return err(e);
        put('fwd_to', f.value); put('fwd_mode', fm.value);
      }
      if ('disabled' in b) { put('disabled', b.disabled ? 1 : 0); if (b.disabled) sets.push('session_ver = session_ver + 1'); }
      if (sets.length) await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args, target.id).run();
      return json({ ok: true });
    }
    if (!m[2] && method === 'DELETE') {
      if (self) return err('不能删除自己');
      // 只删账号和它的别名、临时地址；信件保留，管理员仍可在邮箱列表里查看
      await env.DB.batch([
        env.DB.prepare('DELETE FROM users WHERE id = ?').bind(target.id),
        env.DB.prepare(`DELETE FROM addresses WHERE owner = ? AND kind IN ('alias', 'temp')`).bind(target.address),
        env.DB.prepare('DELETE FROM api_tokens WHERE user_id = ?').bind(target.id),
      ]);
      return json({ ok: true });
    }
  }

  // ---------- 别名、群组 ----------
  if (path === '/admin/addresses' && method === 'GET') {
    const kind = url.searchParams.get('kind');
    const r = await env.DB.prepare(
      `SELECT * FROM addresses WHERE kind ${kind ? '= ?' : `IN ('alias', 'group')`} ORDER BY kind, address`
    ).bind(...(kind ? [kind] : [])).all();
    return json({ items: r.results.map(addrRow) });
  }
  if (path === '/admin/addresses' && method === 'POST') {
    const b = await body(request);
    const kind = b.kind === 'group' ? 'group' : 'alias';
    const domain = domainsOf(env)[0];
    const local = lower(b.local).replace(/@.*$/, '');
    if (!LOCAL_RE.test(local)) return err('地址仅支持小写字母、数字、点、连字符和下划线');
    const address = `${local}@${domain}`;
    if (await taken(env, address)) return err('该地址已被占用');
    let owner = null, members = [];
    if (kind === 'alias') {
      owner = lower(b.owner);
      if (!(await env.DB.prepare('SELECT 1 FROM users WHERE address = ?').bind(owner).first())) return err('请选择别名所属账号');
    } else {
      members = [...new Set((Array.isArray(b.members) ? b.members : String(b.members || '').split(/[,;，；\s]+/)).map(lower).filter(Boolean))];
      if (!members.length) return err('群组至少要有一个成员');
      const bad = members.find((x) => !EMAIL_RE.test(x));
      if (bad) return err(`成员地址格式无效：${bad}`);
      if (members.length > 50) return err('群组最多 50 个成员');
    }
    await env.DB.prepare(`INSERT INTO addresses (address, kind, owner, members, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(address, kind, owner, JSON.stringify(members), clean(b.note, 100), Date.now()).run();
    return json({ ok: true, address });
  }
  m = path.match(/^\/admin\/addresses\/([^/]+)$/);
  if (m) {
    const address = lower(decodeURIComponent(m[1]));
    const a = await env.DB.prepare('SELECT * FROM addresses WHERE address = ?').bind(address).first();
    if (!a) return err('地址不存在', 404);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM addresses WHERE address = ?').bind(address).run();
      return json({ ok: true });
    }
    if (method === 'PATCH') {
      const b = await body(request);
      const next = { ...a };
      if ('enabled' in b) next.enabled = b.enabled ? 1 : 0;
      if ('note' in b) next.note = clean(b.note, 100);
      if ('owner' in b && a.kind !== 'group') {
        next.owner = lower(b.owner);
        if (!(await env.DB.prepare('SELECT 1 FROM users WHERE address = ?').bind(next.owner).first())) return err('账号不存在');
      }
      if ('members' in b && a.kind === 'group') {
        const list = [...new Set((Array.isArray(b.members) ? b.members : String(b.members || '').split(/[,;，；\s]+/)).map(lower).filter(Boolean))];
        if (!list.length) return err('群组至少要有一个成员');
        const bad = list.find((x) => !EMAIL_RE.test(x));
        if (bad) return err(`成员地址格式无效：${bad}`);
        next.members = JSON.stringify(list);
      }
      await env.DB.prepare('UPDATE addresses SET enabled = ?, note = ?, owner = ?, members = ? WHERE address = ?')
        .bind(next.enabled, next.note, next.owner, next.members, address).run();
      return json({ ok: true });
    }
  }

  // ---------- Telegram 机器人 ----------
  if (path === '/admin/telegram' && method === 'GET') {
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE tg_chat != ''").first()).n;
    return json({ bot: env.TG_TOKEN ? env.TG_BOT : '', bound: n, https: url.protocol === 'https:' });
  }
  if (path === '/admin/telegram' && method === 'POST') {
    const b = await body(request);
    const token = clean(b.token, 120);
    if (!token) {
      if (env.TG_TOKEN) await tgCall(env.TG_TOKEN, 'deleteWebhook', {});
      for (const k of ['tg_token', 'tg_bot', 'tg_secret']) await saveSetting(env, k, null);
      await env.DB.prepare("UPDATE users SET tg_chat = ''").run();
      return json({ ok: true, note: '已停用 Telegram 机器人' });
    }
    if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) return err('Token 格式无效，应为 123456789:AAH… 格式');
    const me = await tgCall(token, 'getMe');
    if (!me.ok) return err(`Telegram 校验 Token 失败：${me.description || ''}`);
    const secret = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join('');
    let note = `已连接 @${me.result.username}`;
    if (url.protocol === 'https:') {
      const w = await tgCall(token, 'setWebhook', { url: `${url.origin}/tg/webhook`, secret_token: secret, allowed_updates: ['message'], drop_pending_updates: true });
      if (!w.ok) return err(`设置 Webhook 失败：${w.description || ''}`);
    } else note += '。当前非 HTTPS 访问，Webhook 无法生效，请在线上地址完成配置';
    await saveSetting(env, 'tg_token', token);
    await saveSetting(env, 'tg_bot', me.result.username);
    await saveSetting(env, 'tg_secret', secret);
    await saveSetting(env, 'app_url', url.origin);
    return json({ ok: true, note, bot: me.result.username });
  }

  // ---------- 存储设置:保留期限、新账号默认存储上限 ----------
  if (path === '/admin/storage' && method === 'GET') {
    const num = async (k) => Number(await getSetting(env, k)) || 0;
    const u = await env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS size FROM messages`).first();
    return json({ temp_days: await num('ret_temp_days'), all_days: await num('ret_all_days'), default_quota_mb: await num('default_quota_mb'), messages: u.n, used: u.size });
  }
  if (path === '/admin/storage' && method === 'POST') {
    const b = await body(request);
    const rules = { temp_days: ['ret_temp_days', 3650, '保留天数'], all_days: ['ret_all_days', 3650, '保留天数'], default_quota_mb: ['default_quota_mb', 1048576, '存储上限'] };
    for (const [k, [key, max, label]] of Object.entries(rules)) {
      if (!(k in b)) continue;
      const n = Number(b[k]);
      if (!Number.isInteger(n) || n < 0 || n > max) return err(`${label}无效，请输入 0–${max} 之间的整数`);
      await saveSetting(env, key, n ? String(n) : null);
    }
    return json({ ok: true, note: '已保存' });
  }

  // ---------- 转发服务:开关 + Cloudflare API Token ----------
  if (path === '/admin/forwarding' && method === 'GET') {
    const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE fwd_to != ''`).first()).n;
    return json({ on: !!env.FWD_ON, account: env.FWD_ON ? (await getSetting(env, 'cf_account_name')) || '' : '', tail: env.FWD_ON ? env.CF_TOKEN.slice(-4) : '', users: n });
  }
  if (path === '/admin/forwarding' && method === 'POST') {
    const b = await body(request);
    if (b.on === false) {
      for (const k of ['fwd_on', 'cf_token', 'cf_account', 'cf_account_name']) await saveSetting(env, k, null);
      return json({ ok: true, note: '转发服务已关闭' });
    }
    const token = String(b.token || '').trim();
    if (!token) return err('请填写 API Token');
    let acc;
    try { acc = await checkToken(env, token); } catch (e) { return err(e.message); }
    await saveSetting(env, 'cf_token', token);
    await saveSetting(env, 'cf_account', acc.id);
    await saveSetting(env, 'cf_account_name', acc.name || '');
    await saveSetting(env, 'fwd_on', '1');
    return json({ ok: true, note: `转发服务已开启（${acc.name || acc.id}）` });
  }

  // ---------- 收信规则：验证码识别、拒收名单 ----------
  if (path === '/admin/receive' && method === 'GET') {
    return json({ code_on: !!env.CODE_ON, code_ai: !!env.CODE_AI, ai: !!env.AI, block_from: env.BLOCK_FROM || '' });
  }
  if (path === '/admin/receive' && method === 'POST') {
    const b = await body(request);
    if ('code_on' in b) await saveSetting(env, 'code_off', b.code_on ? null : '1');
    if ('code_ai' in b) {
      if (b.code_ai && !env.AI) return err('未绑定 Workers AI');
      await saveSetting(env, 'code_ai', b.code_ai ? '1' : null);
    }
    if ('block_from' in b) {
      const list = String(b.block_from || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
      const bad = list.find((x) => !/^@?[^\s@]+(@[^\s@]+)?\.[a-z0-9-]{2,}$/i.test(x));
      if (bad) return err(`格式无效：${bad}`);
      if (list.length > 500) return err('最多 500 条');
      await saveSetting(env, 'block_from', [...new Set(list)].join('\n') || null);
    }
    return json({ ok: true, note: '已保存' });
  }

  // ---------- 收信规则：发到不存在地址的信 ----------
  if (path === '/admin/routing' && method === 'GET') {
    return json({ catch_all_on: !!env.CATCH_ALL_ON, catch_all: env.CATCH_ALL || '', locked: !!env.CATCH_ALL_LOCKED, domain: domainsOf(env)[0] || '' });
  }
  if (path === '/admin/routing' && method === 'POST') {
    const b = await body(request);
    if ('catch_all_on' in b) await saveSetting(env, 'catch_all_off', b.catch_all_on ? null : '1');
    if ('catch_all' in b) {
      if (env.CATCH_ALL_LOCKED) return err('通配收件邮箱由配置文件（CATCH_ALL）指定，此处不可修改');
      const box = lower(b.catch_all);
      if (box && !(await env.DB.prepare('SELECT 1 FROM users WHERE address = ?').bind(box).first())) return err('通配收件邮箱必须是已存在的账号');
      await saveSetting(env, 'catch_all', box || null);
    }
    return json({ ok: true });
  }

  // ---------- 品牌 ----------
  if (path === '/admin/brand' && method === 'POST') {
    const b = await body(request);
    const name = clean(b.name, 40);
    await saveSetting(env, 'brand_name', name || null);
    return json({ ok: true });
  }
  if (path === '/admin/brand/logo' && method === 'POST') {
    const fd = await request.formData();
    const f = fd.get('logo');
    if (!f || typeof f === 'string' || !f.size) return err('请选择图片');
    if (!LOGO_TYPES.includes(f.type)) return err('仅支持 PNG、JPG、WebP、GIF、SVG 格式');
    if (f.size > 512 * 1024) return err('图片不能超过 512KB');
    await env.BUCKET.put('brand/logo', await f.arrayBuffer(), { httpMetadata: { contentType: f.type } });
    await saveSetting(env, 'brand_logo_ver', String(Date.now()));
    return json({ ok: true });
  }
  if (path === '/admin/brand/logo' && method === 'DELETE') {
    await env.BUCKET.delete('brand/logo');
    await saveSetting(env, 'brand_logo_ver', null);
    return json({ ok: true });
  }

  // ---------- 记录 ----------
  if (path === '/admin/logs' && method === 'GET') {
    const kinds = {
      login: ['login', 'login_fail'],
      mail: ['deliver', 'reject', 'forward', 'forward_fail', 'quota', 'autoreply', 'autoreply_fail', 'tg_fail', 'hook_fail'],
      send: ['send', 'send_fail'],
    }[url.searchParams.get('type')] || ['login', 'login_fail'];
    const q = lower(url.searchParams.get('q'));
    const r = await env.DB.prepare(
      `SELECT * FROM logs WHERE kind IN (${kinds.map(() => '?').join(',')}) ${q ? `AND (actor LIKE ?${kinds.length + 1} OR target LIKE ?${kinds.length + 1})` : ''} ORDER BY at DESC LIMIT 200`
    ).bind(...kinds, ...(q ? [`%${q}%`] : [])).all();
    return json({ items: r.results });
  }

  return null;
}

// 最近一次转发到这个外部地址的结果
// 直接转发的目标地址在 Cloudflare 的验证状态;查不到时返回 null,页面不显示
async function verifyOf(env, u) {
  if (!env.FWD_ON || !u.fwd_to || u.fwd_mode === 'send') return null;
  try { return await destStatus(env, u.fwd_to); } catch { return null; }
}

async function fwdStatus(env, u) {
  if (!u.fwd_to) return null;
  const r = await env.DB.prepare(
    "SELECT kind, at, detail FROM logs WHERE kind IN ('forward', 'forward_fail') AND detail LIKE ? ORDER BY at DESC LIMIT 1"
  ).bind(`%${u.fwd_to}%`).first();
  return r ? { ok: r.kind === 'forward', at: r.at, detail: r.detail } : null;
}
