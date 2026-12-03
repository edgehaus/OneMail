import { browserLang, pageLang } from './lang.js';
import {
  hashPassword, verifyPassword, makeSessionCookie, clearCookie, getSessionUser,
  checkLocked, recordFail, clearFail, bearerOf, newApiToken, userFromApiToken,
} from './auth.js';
import { receive, sendMail, allLocal, snippetOf, textToHtml, richHtml, addLog } from './mail.js';
import { extra, fromAddresses, brandRoutes } from './routes.js';
import { withConfig, isConfigured, runSetup, getSetting, saveSetting } from './config.js';
import { tgWebhook } from './telegram.js';
import { gwRoutes, gwAppend, imapAdmin } from './imap.js';

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const err = (msg, status = 400) => json({ error: msg }, status);

const FOLDERS = ['inbox', 'sent', 'drafts', 'trash', 'starred'];
const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
const MAX_SEND_BYTES = 20 * 1024 * 1024;

const parseAddrs = (s) =>
  String(s || '').split(/[,;，；\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);

function domainsOf(env) {
  return (env.DOMAINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

// 每个人(包括管理员)只看自己的邮箱
function boxFor(user) {
  return user.address;
}

async function loadMsg(env, user, id) {
  const m = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first();
  if (!m) return null;
  if (m.mailbox !== user.address) return null;
  return m;
}

async function deleteMsgObjects(env, m) {
  const keys = [`raw/${m.id}.eml`, `body/${m.id}.json`];
  for (const a of JSON.parse(m.attach_json || '[]')) keys.push(`att/${m.id}/${a.i}`);
  await env.BUCKET.delete(keys);
}

function contentDisposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

async function api(request, env, url) {
  const path = url.pathname.slice(4); // 去掉 /api
  const method = request.method;

  // 改动类请求必须带这个头；跨站页面不能随便加自定义头，用来挡 CSRF。API 令牌不靠 cookie,不需要
  const bearer = bearerOf(request);
  if (method !== 'GET' && !bearer && request.headers.get('X-Mail') !== '1') return err('bad request', 403);

  const br = await brandRoutes(path, method, env, url);
  if (br) return br;

  // 首次设置：还没有任何账号时，网页上先创建管理员
  if (path === '/setup') {
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first()).n;
    if (method === 'GET') return json({ needed: n === 0 });
    if (method === 'POST') {
      if (n > 0) return err('已完成初始化，请直接登录', 409);
      const r = await runSetup(env, await request.json().catch(() => ({})), hashPassword);
      if (r.error) return err(r.error, r.status || 400);
      const cfgEnv = await withConfig(env.__raw);
      const u = await env.DB.prepare('SELECT * FROM users WHERE address = ?').bind(r.address).first();
      return json({ ok: true, address: r.address }, 200, { 'Set-Cookie': await makeSessionCookie(cfgEnv, u) });
    }
  }
  if (!isConfigured(env)) return err('尚未完成初始化', 503);

  // IMAP 网关(可选组件)用的接口，凭网关密钥访问
  if (path === '/gw/append' && method === 'POST') return gwAppend(request, env, url);
  const gw = await gwRoutes(path, method, request, env, url);
  if (gw) return gw;

  if (path === '/login' && method === 'POST') {
    const { address, password } = await request.json().catch(() => ({}));
    const addr = String(address || '').trim().toLowerCase();
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const keys = [`ip:${ip}`, `u:${addr}`];
    if (await checkLocked(env, keys)) return err('登录失败次数过多，请 15 分钟后重试', 429);
    const u = await env.DB.prepare('SELECT * FROM users WHERE address = ?').bind(addr).first();
    if (!u || !(await verifyPassword(String(password || ''), u.pass_hash))) {
      await recordFail(env, keys);
      await addLog(env, 'login_fail', addr, '', '密码不对或没有这个账号', ip);
      return err('邮箱或密码错误', 401);
    }
    if (u.disabled) {
      await addLog(env, 'login_fail', addr, '', '账号已停用', ip);
      return err('该账号已被停用', 403);
    }
    await clearFail(env, keys);
    // 登录时记下语言：网页当前语言优先，否则第一次按浏览器语言
    const lg = pageLang(request) || (!u.lang && browserLang(request)) || u.lang;
    await env.DB.prepare('UPDATE users SET last_login = ?, lang = ? WHERE id = ?').bind(Date.now(), lg || '', u.id).run();
    await addLog(env, 'login', addr, '', (request.headers.get('User-Agent') || '').slice(0, 160), ip);
    return json({ ok: true }, 200, { 'Set-Cookie': await makeSessionCookie(env, u) });
  }

  const user = bearer ? await userFromApiToken(env, bearer) : await getSessionUser(request, env);
  if (!user) return err(bearer ? '令牌无效' : '未登录', 401);
  // 令牌不能管理令牌、改密码
  if (user.via_token && (path.startsWith('/tokens') || path === '/password')) return err('该操作需要登录网页', 403);
  // 记下用户语言，推送和自动回复按它出文字：网页切换的语言优先;还没记录时按浏览器语言
  const lg = (!user.via_token && pageLang(request)) || (!user.lang && browserLang(request));
  if (lg && lg !== user.lang) {
    await env.DB.prepare('UPDATE users SET lang = ? WHERE id = ?').bind(lg, user.id).run();
    user.lang = lg;
  }

  // ---------- API 令牌 ----------
  if (path === '/tokens' && method === 'GET') {
    const r = await env.DB.prepare('SELECT id, name, hint, created_at, last_used FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all();
    return json({ tokens: r.results });
  }
  if (path === '/tokens' && method === 'POST') {
    const { name } = await request.json().catch(() => ({}));
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ?').bind(user.id).first()).n;
    if (n >= 20) return err('最多 20 个令牌');
    const t = await newApiToken();
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO api_tokens (id, user_id, name, hash, hint, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, user.id, String(name || '').trim().slice(0, 60), t.hash, t.hint, Date.now()).run();
    return json({ id, token: t.token });
  }
  const tm = path.match(/^\/tokens\/([\w-]+)$/);
  if (tm && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?').bind(tm[1], user.id).run();
    return json({ ok: true });
  }

  // 最新验证码:to 按收件地址筛选,since 只看此时间之后,wait 最多等待秒数(≤ 30)
  if (path === '/codes/latest' && method === 'GET') {
    const to = (url.searchParams.get('to') || '').toLowerCase();
    const since = Number(url.searchParams.get('since')) || 0;
    const until = Date.now() + Math.min(30, Math.max(0, Number(url.searchParams.get('wait')) || 0)) * 1000;
    const args = [user.address, since];
    let where = `mailbox = ?1 AND folder != 'trash' AND code != '' AND date > ?2`;
    if (to) { args.push(to); where += ' AND envelope_to = ?3'; }
    for (;;) {
      const m = await env.DB.prepare(`SELECT id, code, from_addr, from_name, envelope_to, subject, date FROM messages WHERE ${where} ORDER BY date DESC LIMIT 1`).bind(...args).first();
      if (m) return json({ code: m.code, id: m.id, from: m.from_addr, from_name: m.from_name, to: m.envelope_to, subject: m.subject, date: m.date });
      if (Date.now() + 2000 > until) return err('暂无验证码', 404);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  if (path === '/logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });

  if (path === '/me' && method === 'GET') {
    const full = await env.DB.prepare('SELECT signature FROM users WHERE id = ?').bind(user.id).first();
    const out = {
      address: user.address, name: user.name, is_admin: !!user.is_admin, domains: domainsOf(env),
      can_send: !!(env.RESEND_API_KEY || env.EMAIL), can_resend: !!env.RESEND_API_KEY, fwd_on: !!env.FWD_ON, signature: full?.signature || '', from: await fromAddresses(env, user),
    };
    // 启用了 IMAP 网关时，客户端设置页显示收信服务器
    if (env.IMAP_ON && env.IMAP_HOST) out.imap = { host: env.IMAP_HOST.split(':')[0], port: Number(env.IMAP_HOST.split(':')[1]) || 993 };
    return json(out);
  }

  // 写信时的收件人补全:最近来往过的地址,发出去的权重更高
  if (path === '/contacts' && method === 'GET') {
    const mine = new Set([user.address, ...(await fromAddresses(env, user))]);
    const map = new Map();
    const add = (address, name, w, date) => {
      address = String(address || '').toLowerCase();
      if (!address || mine.has(address) || /^(no-?reply|mailer-daemon|postmaster)@/.test(address)) return;
      const c = map.get(address) || { address, name: '', n: 0, at: 0 };
      if (name && !c.name) c.name = name;
      c.n += w; c.at = Math.max(c.at, date);
      map.set(address, c);
    };
    const sent = await env.DB.prepare(`SELECT to_json, cc_json, date FROM messages WHERE mailbox = ? AND folder = 'sent' ORDER BY date DESC LIMIT 500`).bind(user.address).all();
    for (const r of sent.results) for (const a of [...JSON.parse(r.to_json || '[]'), ...JSON.parse(r.cc_json || '[]')]) add(a.address, a.name, 3, r.date);
    const got = await env.DB.prepare(`SELECT from_addr, MAX(from_name) AS name, COUNT(*) AS n, MAX(date) AS at FROM messages WHERE mailbox = ? AND folder IN ('inbox', 'trash') AND from_addr != '' GROUP BY from_addr ORDER BY at DESC LIMIT 500`).bind(user.address).all();
    for (const r of got.results) add(r.from_addr, r.name, r.n, r.at);
    const list = [...map.values()].sort((a, b) => b.n - a.n || b.at - a.at).slice(0, 300).map(({ address, name }) => ({ address, name }));
    return json({ contacts: list });
  }

  if (path === '/counts' && method === 'GET') {
    const box = boxFor(user, url);
    const r = await env.DB.prepare(
      `SELECT folder, COUNT(*) AS n FROM messages WHERE mailbox = ? AND seen = 0 GROUP BY folder`
    ).bind(box).all();
    const out = {};
    for (const x of r.results) out[x.folder] = x.n;
    return json(out);
  }

  if (path === '/messages' && method === 'GET') {
    const box = boxFor(user, url);
    const folder = url.searchParams.get('folder') || 'inbox';
    if (!FOLDERS.includes(folder)) return err('folder');
    const q = (url.searchParams.get('q') || '').trim();
    const before = Number(url.searchParams.get('before')) || 0;
    const args = [box];
    let where = 'mailbox = ?1';
    if (folder === 'starred') where += ` AND starred = 1 AND folder != 'trash'`;
    else { args.push(folder); where += ` AND folder = ?${args.length}`; }
    if (q) {
      args.push(`%${q.replace(/[%_\\]/g, (c) => '\\' + c)}%`);
      const n = `?${args.length} ESCAPE '\\'`;
      where += ` AND (subject LIKE ${n} OR from_addr LIKE ${n} OR from_name LIKE ${n} OR snippet LIKE ${n} OR to_json LIKE ${n})`;
    }
    // 列表筛选:未读 / 带附件
    const filter = url.searchParams.get('filter');
    if (filter === 'unread') where += ' AND seen = 0';
    if (filter === 'attach') where += ' AND has_attach = 1';
    const rcpt = (url.searchParams.get('rcpt') || '').toLowerCase();
    if (rcpt) { args.push(rcpt); where += ` AND envelope_to = ?${args.length}`; }
    const total = before ? undefined : (await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE ${where}`).bind(...args).first()).n;
    if (before) { args.push(before); where += ` AND date < ?${args.length}`; }
    const r = await env.DB.prepare(
      `SELECT id, folder, from_addr, from_name, to_json, envelope_to, subject, snippet, has_attach, seen, starred, date, code
       FROM messages WHERE ${where} ORDER BY date DESC LIMIT 50`
    ).bind(...args).all();
    return json({ total, items: r.results.map((x) => ({ ...x, to: JSON.parse(x.to_json), to_json: undefined })) });
  }

  // 这个邮箱收过信的所有地址(用于按地址筛选)
  if (path === '/recipients' && method === 'GET') {
    const r = await env.DB.prepare(
      `SELECT envelope_to AS address, COUNT(*) AS n, SUM(CASE WHEN seen = 0 THEN 1 ELSE 0 END) AS unread
       FROM messages WHERE mailbox = ? AND envelope_to IS NOT NULL AND folder != 'trash'
       GROUP BY envelope_to ORDER BY MAX(date) DESC`
    ).bind(boxFor(user, url)).all();
    return json({ items: r.results });
  }

  // 批量操作:已读、未读、星标、移到垃圾箱、移回、彻底删除。只能动自己邮箱的信
  if (path === '/messages/batch' && method === 'POST') {
    const b = await request.json().catch(() => ({}));
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)))].slice(0, 200);
    if (!ids.length) return err('请选择邮件');
    const ph = ids.map(() => '?').join(',');
    const own = 'mailbox = ?';
    const args = [...ids, user.address];
    const run = (set, extra = '') => env.DB.prepare(`UPDATE messages SET ${set} WHERE id IN (${ph}) AND ${own}${extra}`).bind(...args).run();
    const act = String(b.action || '');
    if (act === 'read') await run('seen = 1');
    else if (act === 'unread') await run('seen = 0');
    else if (act === 'star') await run('starred = 1');
    else if (act === 'unstar') await run('starred = 0');
    else if (act === 'trash') await env.DB.prepare(`UPDATE messages SET prev_folder = folder, folder = 'trash', moved_at = ? WHERE id IN (${ph}) AND ${own} AND folder != 'trash'`).bind(Date.now(), ...args).run();
    else if (act === 'restore') await run(`folder = COALESCE(prev_folder, 'inbox'), moved_at = NULL`, ` AND folder = 'trash'`);
    else if (act === 'delete') {
      const r = await env.DB.prepare(`SELECT id, attach_json FROM messages WHERE id IN (${ph}) AND ${own} AND folder IN ('trash', 'drafts')`).bind(...args).all();
      for (const x of r.results) {
        await deleteMsgObjects(env, x);
        await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(x.id).run();
      }
      return json({ ok: true, n: r.results.length });
    } else return err('不支持的操作');
    return json({ ok: true, n: ids.length });
  }

  let m = path.match(/^\/messages\/([0-9a-f-]{36})(\/.*)?$/);
  if (m) {
    const msg = await loadMsg(env, user, m[1]);
    if (!msg) return err('邮件不存在', 404);
    const sub = m[2] || '';

    if (sub === '' && method === 'GET') {
      const obj = await env.BUCKET.get(`body/${msg.id}.json`);
      const body = obj ? await obj.json() : { text: '', html: '' };
      if (!msg.seen) await env.DB.prepare('UPDATE messages SET seen = 1 WHERE id = ?').bind(msg.id).run();
      return json({
        ...msg,
        seen: 1,
        to: JSON.parse(msg.to_json),
        cc: JSON.parse(msg.cc_json),
        attachments: JSON.parse(msg.attach_json),
        text: body.text,
        html: body.html,
        draft: body.draft || null,
      });
    }

    if (sub === '' && method === 'PATCH') {
      const b = await request.json().catch(() => ({}));
      if ('seen' in b) await env.DB.prepare('UPDATE messages SET seen = ? WHERE id = ?').bind(b.seen ? 1 : 0, msg.id).run();
      if ('starred' in b) await env.DB.prepare('UPDATE messages SET starred = ? WHERE id = ?').bind(b.starred ? 1 : 0, msg.id).run();
      if (b.folder === 'trash' && msg.folder !== 'trash')
        await env.DB.prepare(`UPDATE messages SET prev_folder = folder, folder = 'trash', moved_at = ? WHERE id = ?`).bind(Date.now(), msg.id).run();
      if (b.folder === 'restore' && msg.folder === 'trash')
        await env.DB.prepare(`UPDATE messages SET folder = COALESCE(prev_folder, 'inbox'), moved_at = NULL WHERE id = ?`).bind(msg.id).run();
      return json({ ok: true });
    }

    if (sub === '' && method === 'DELETE') {
      if (msg.folder !== 'trash' && msg.folder !== 'drafts') return err('请先移至垃圾箱');
      await deleteMsgObjects(env, msg);
      await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(msg.id).run();
      return json({ ok: true });
    }

    if (sub === '/raw' && method === 'GET') {
      const obj = await env.BUCKET.get(`raw/${msg.id}.eml`);
      if (!obj) return err('原始邮件不存在', 404);
      return new Response(obj.body, {
        headers: { 'Content-Type': 'message/rfc822', 'Content-Disposition': contentDisposition(`${msg.subject || 'mail'}.eml`), 'X-Content-Type-Options': 'nosniff' },
      });
    }

    const am = sub.match(/^\/att\/(\d+)$/);
    if (am && method === 'GET') {
      const a = JSON.parse(msg.attach_json).find((x) => x.i === Number(am[1]));
      const obj = a && (await env.BUCKET.get(`att/${msg.id}/${a.i}`));
      if (!obj) return err('附件不存在', 404);
      // 图片可以内嵌显示，其他一律下载，避免附件里的 HTML 在本站运行
      const isImg = /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(a.type) && url.searchParams.get('dl') !== '1';
      return new Response(obj.body, {
        headers: {
          'Content-Type': isImg ? a.type : 'application/octet-stream',
          'Content-Disposition': isImg ? 'inline' : contentDisposition(a.filename),
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cache-Control': 'private, max-age=86400',
        },
      });
    }
    return err('not found', 404);
  }

  if (path === '/send' && method === 'POST') {
    const fd = await request.formData();
    const to = parseAddrs(fd.get('to'));
    const cc = parseAddrs(fd.get('cc'));
    const bcc = parseAddrs(fd.get('bcc'));
    const all = [...to, ...cc, ...bcc];
    if (!to.length) return err('请填写收件人');
    const bad = all.find((a) => !EMAIL_RE.test(a));
    if (bad) return err(`地址格式无效：${bad}`);
    if (all.length > 50) return err('收件人最多 50 个');
    // 收件人全是本站地址时站内投递，不需要发信服务
    if (!allLocal(env, all) && !env.RESEND_API_KEY && !env.EMAIL) return err('发信服务未启用，目前只能发给本站地址');
    const subject = String(fd.get('subject') || '').slice(0, 500);
    const text = String(fd.get('text') || '');
    const rich = String(fd.get('html') || '');
    const files = fd.getAll('files').filter((f) => f && typeof f === 'object' && f.size > 0);
    let total = text.length + rich.length;
    const attachments = [];
    for (const f of files) {
      total += f.size;
      if (total > MAX_SEND_BYTES) return err('附件总大小不能超过 20MB');
      attachments.push({ filename: f.name || 'file', type: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) });
    }

    // 回复时带上原信的 Message-ID，方便对方客户端归到同一会话
    let inReplyTo = null, references = null;
    const replyId = String(fd.get('reply_to_id') || '');
    if (replyId) {
      const orig = await loadMsg(env, user, replyId);
      if (orig?.message_id) {
        inReplyTo = orig.message_id;
        references = [orig.refs, orig.message_id].filter(Boolean).join(' ');
      }
    }

    // 发件人：自己、自己的别名和临时地址；管理员可以用本域名的任何地址
    let fromAddr = user.address;
    const asBox = String(fd.get('from') || '').toLowerCase();
    if (asBox && asBox !== user.address) {
      const mine = await fromAddresses(env, user);
      if (!mine.includes(asBox) && !(user.is_admin && domainsOf(env).includes(asBox.split('@')[1]))) return err('无权使用该地址发信', 403);
      fromAddr = asBox;
    }
    // 每天发信上限(管理员给账号设的，0 表示不限)
    const lim = await env.DB.prepare('SELECT send_limit FROM users WHERE id = ?').bind(user.id).first();
    if (lim?.send_limit) {
      const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE mailbox = ? AND folder = 'sent' AND date > ?`)
        .bind(user.address, Date.now() - 86400000).first()).n;
      if (n >= lim.send_limit) return err(`已达每日发信上限（${lim.send_limit} 封），请明日再试或联系管理员`, 429);
    }
    const fromUser = await env.DB.prepare('SELECT name FROM users WHERE address = ?').bind(fromAddr).first();
    // 写信框是富文本:页面传来 html;老客户端只传 text
    const html = rich ? richHtml(rich) : textToHtml(text);
    let outId, failed = [];
    try {
      ({ id: outId, failed } = await sendMail(env, {
        from: { email: fromAddr, name: fromUser?.name || '' },
        to, cc, bcc, subject, text, html, inReplyTo, references, attachments,
      }));
    } catch (e) {
      console.error('send failed', e.code, e.message);
      await addLog(env, 'send_fail', fromAddr, all.join(', '), e.message);
      return err(`发送失败：${e.code ? e.code + ' ' : ''}${e.message}`, 502);
    }
    await addLog(env, 'send', fromAddr, all.join(', '), subject);
    // 从草稿发出的，删掉草稿
    const draftId = String(fd.get('draft_id') || '');
    if (draftId) {
      const d = await env.DB.prepare(`SELECT * FROM messages WHERE id = ? AND folder = 'drafts' AND mailbox = ?`).bind(draftId, user.address).first();
      if (d) { await deleteMsgObjects(env, d); await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(d.id).run(); }
    }

    // 存进「已发送」
    const id = crypto.randomUUID();
    const attach = [];
    for (const [i, a] of attachments.entries()) {
      await env.BUCKET.put(`att/${id}/${i}`, a.bytes, { httpMetadata: { contentType: a.type } });
      attach.push({ i, filename: a.filename, type: a.type, size: a.bytes.byteLength, cid: null, inline: false });
    }
    await env.BUCKET.put(`body/${id}.json`, JSON.stringify({ text, html: rich ? html : '' }));
    await env.DB.prepare(
      `INSERT INTO messages (id, mailbox, folder, message_id, in_reply_to, refs, from_addr, from_name, to_json, cc_json,
         subject, snippet, attach_json, has_attach, size, seen, date)
       VALUES (?, ?, 'sent', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).bind(
      id, fromUser && user.is_admin ? fromAddr : user.address, outId ? `<${String(outId).replace(/^<|>$/g, '')}>` : null, inReplyTo, references, fromAddr, fromUser?.name || '',
      JSON.stringify(to.map((address) => ({ name: '', address }))),
      JSON.stringify([...cc, ...bcc].map((address) => ({ name: '', address }))),
      subject, snippetOf(text, ''), JSON.stringify(attach), attach.length ? 1 : 0, total, Date.now()
    ).run();
    return json({ ok: true, id, failed });
  }

  if (path === '/password' && method === 'POST') {
    const { old, password } = await request.json().catch(() => ({}));
    const u = await env.DB.prepare('SELECT pass_hash FROM users WHERE id = ?').bind(user.id).first();
    if (!(await verifyPassword(String(old || ''), u.pass_hash))) return err('原密码错误');
    if (String(password || '').length < 10) return err('新密码至少 10 位');
    await env.DB.prepare('UPDATE users SET pass_hash = ?, session_ver = session_ver + 1 WHERE id = ?')
      .bind(await hashPassword(password), user.id).run();
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return json({ ok: true }, 200, { 'Set-Cookie': await makeSessionCookie(env, fresh) });
  }

  if (path === '/profile' && method === 'POST') {
    const { name } = await request.json().catch(() => ({}));
    await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(String(name || '').slice(0, 80), user.id).run();
    return json({ ok: true });
  }

  const ex = await extra(path, method, request, env, user, url);
  if (ex) return ex;

  // ---- 管理员：发信设置 ----
  if (path.startsWith('/admin/')) {
    if (!user.is_admin) return err('需要管理员权限', 403);

    const im = await imapAdmin(path, method, request, env);
    if (im) return im;

    // 发信设置：Resend API Key 存在 settings 表；wrangler secret 里的 RESEND_API_KEY 优先
    if (path === '/admin/send' && method === 'GET') {
      const raw = env.__raw || {};
      const saved = await getSetting(env, 'resend_key');
      const source = raw.RESEND_API_KEY ? 'secret' : saved ? 'settings' : raw.EMAIL ? 'cloudflare' : '';
      const key = raw.RESEND_API_KEY || saved || '';
      return json({ source, tail: key ? key.slice(-4) : '' });
    }
    if (path === '/admin/send' && method === 'POST') {
      const { key } = await request.json().catch(() => ({}));
      const k = String(key || '').trim();
      if (!k) { await saveSetting(env, 'resend_key', null); return json({ ok: true, note: '已清除' }); }
      if (!/^re_[A-Za-z0-9_-]{8,}$/.test(k)) return err('Key 格式无效，应以 re_ 开头');
      // 用这个 Key 查一下 Resend 里的域名，顺便看域名有没有验证通过
      let note = '已保存';
      const r = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${k}` } }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (r && r.ok) {
        const list = j.data || [];
        const mine = domainsOf(env);
        const hit = list.find((d) => mine.includes(String(d.name).toLowerCase()));
        if (!hit) note = `已保存。Resend 中尚未添加 ${mine.join('、')}，请先添加并验证域名`;
        else if (hit.status !== 'verified') note = `已保存。${hit.name} 在 Resend 中的状态为「${hit.status}」，验证通过（verified）后方可发信`;
        else note = `已保存，${hit.name} 已在 Resend 验证通过`;
      } else if (r && /restricted/i.test(j.name || j.message || '')) {
        note = '已保存（该 Key 仅有发信权限，无法检查域名状态）';
      } else if (r && r.status >= 400 && r.status < 500) {
        return err(`Resend 校验 Key 失败：${j.message || r.status}，请检查后重试`);
      } else if (!r || r.status >= 500) {
        note = '已保存（暂时无法连接 Resend，未校验 Key）';
      }
      await saveSetting(env, 'resend_key', k);
      return json({ ok: true, note });
    }

  }

  return err('not found', 404);
}

// 每天清理垃圾箱里放了很久的信
async function cleanupTrash(env) {
  const days = Number(env.TRASH_DAYS) || 30;
  const cutoff = Date.now() - days * 86400000;
  for (;;) {
    const r = await env.DB.prepare(`SELECT id, attach_json FROM messages WHERE folder = 'trash' AND moved_at < ? LIMIT 100`).bind(cutoff).all();
    if (!r.results.length) break;
    for (const m of r.results) {
      await deleteMsgObjects(env, m);
      await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(m.id).run();
    }
  }
  await env.DB.prepare('DELETE FROM login_fail WHERE until < ?').bind(Date.now()).run();
  await env.DB.prepare('DELETE FROM logs WHERE at < ?').bind(Date.now() - 90 * 86400000).run();
  await env.DB.prepare('DELETE FROM autoreply_seen WHERE at < ?').bind(Date.now() - 7 * 86400000).run();
}

// 保留期限:每天按设置删除过期邮件(已加星标的保留)。每次最多处理 300 封,剩下的第二天继续
async function cleanupRetention(env) {
  const tempDays = Number(await getSetting(env, 'ret_temp_days')) || 0;
  const allDays = Number(await getSetting(env, 'ret_all_days')) || 0;
  let budget = 300;
  const run = async (where, cutoff) => {
    while (budget > 0) {
      const r = await env.DB.prepare(`SELECT id, attach_json FROM messages WHERE ${where} LIMIT 50`).bind(cutoff).all();
      if (!r.results.length) return;
      for (const m of r.results) {
        await deleteMsgObjects(env, m);
        await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(m.id).run();
        budget--;
      }
    }
  };
  if (tempDays) await run(`starred = 0 AND folder NOT IN ('sent', 'drafts') AND date < ? AND envelope_to IN (SELECT address FROM addresses WHERE kind = 'temp')`, Date.now() - tempDays * 86400000);
  if (allDays) await run(`starred = 0 AND folder != 'drafts' AND date < ?`, Date.now() - allDays * 86400000);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // 登录凭证只在 https 下有效:http 访问一律跳到 https,否则登录后会被退回登录页(本地开发除外)
    if (url.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return Response.json({ error: '请使用 https 访问' }, { status: 403 });
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    // Telegram 机器人回调：用 secret_token 头校验，不走登录
    if (url.pathname === '/tg/webhook' && request.method === 'POST') {
      try { return await tgWebhook(request, await withConfig(env)); } catch (e) { console.error(e); return new Response('ok'); }
    }
    if (url.pathname.startsWith('/api/')) {
      try {
        const cfgEnv = await withConfig(env);
        Object.defineProperty(cfgEnv, '__raw', { value: env });
        return await api(request, cfgEnv, url);
      } catch (e) {
        console.error(e);
        return err('服务器内部错误', 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
  async email(message, env) {
    const cfgEnv = await withConfig(env);
    if (!isConfigured(cfgEnv)) {
      message.setReject('Mailbox not set up yet');
      return;
    }
    await receive(message, cfgEnv);
  },
  async scheduled(event, env) {
    const cfg = await withConfig(env);
    await cleanupTrash(cfg);
    await cleanupRetention(cfg);
  },
};
