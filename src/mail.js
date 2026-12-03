// 收信入库、发信
import PostalMime from 'postal-mime';
import { tgNotify, isBulk } from './telegram.js';
import { L, userLang } from './lang.js';
import { extractCode } from './code.js';
import { hookPush } from './push.js';

const addrList = (v) => (v || []).flatMap((a) => (a.group ? addrList(a.group) : [{ name: a.name || '', address: (a.address || '').toLowerCase() }]));

export function snippetOf(text, html) {
  let s = text || '';
  if (!s && html) s = html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
  return s.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function localPart(addr) {
  const [l, d] = addr.toLowerCase().split('@');
  return `${l.split('+')[0]}@${d}`;
}

export async function addLog(env, kind, actor, target, detail = '', ip = '') {
  try {
    await env.DB.prepare('INSERT INTO logs (at, kind, actor, target, detail, ip) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(Date.now(), kind, String(actor || '').slice(0, 200), String(target || '').slice(0, 200), String(detail || '').slice(0, 500), ip).run();
  } catch (e) { console.error('log failed', e.message); }
}

const domainsOf = (env) => (env.DOMAINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const isLocal = (env, a) => domainsOf(env).includes(String(a).split('@')[1]);

// 决定一封信去哪：存进哪些邮箱、转发到哪些外部地址
// 「名称.账号」格式:shop.hans@ 属于账号 hans@。账号名本身带点(john.smith)也能认出,取最长的那个
export async function subOwner(env, addr) {
  const [l, d] = addr.split('@');
  const cands = [];
  for (let i = l.indexOf('.'); i > 0 && i < l.length - 1; i = l.indexOf('.', i + 1)) cands.push(`${l.slice(i + 1)}@${d}`);
  if (!cands.length) return null;
  return env.DB.prepare(
    `SELECT address, disabled FROM users WHERE address IN (${cands.map(() => '?').join(',')}) ORDER BY length(address) DESC LIMIT 1`
  ).bind(...cands).first();
}

// 返回 { boxes: Set, forwards: Map（外部地址 → 'cf'|'send'）, reject: string|null, via: 'user'|'temp'|'alias'|'group'|'catchall' }
export async function route(env, rcpt) {
  const out = { boxes: new Set(), forwards: new Map(), reject: null, via: '' };
  const user = await env.DB.prepare('SELECT address, disabled FROM users WHERE address = ?').bind(rcpt).first();
  if (user) {
    if (user.disabled) out.reject = 'Mailbox disabled';
    else out.boxes.add(user.address);
    out.via = 'user';
    return out;
  }
  const a = await env.DB.prepare('SELECT * FROM addresses WHERE address = ?').bind(rcpt).first();
  // 名称.账号:没登记过的,或以前被任意前缀自动登记到别处的,都归这个账号
  const sub = (!a || (a.kind === 'temp' && a.auto)) ? await subOwner(env, rcpt) : null;
  if (sub) {
    out.via = 'temp';
    if (a && (!a.enabled || (a.expires_at && a.expires_at < Date.now()))) { out.reject = 'Address not found'; return out; }
    if (sub.disabled) { out.reject = 'Mailbox disabled'; return out; }
    out.boxes.add(sub.address);
    if (a) await env.DB.prepare('UPDATE addresses SET owner = ?, auto = 0, hits = hits + 1, last_at = ? WHERE address = ?').bind(sub.address, Date.now(), rcpt).run();
    else await env.DB.prepare(
      `INSERT OR IGNORE INTO addresses (address, kind, owner, auto, hits, last_at, created_at) VALUES (?, 'temp', ?, 0, 1, ?, ?)`
    ).bind(rcpt, sub.address, Date.now(), Date.now()).run();
    return out;
  }
  if (a) {
    out.via = a.kind;
    if (!a.enabled || (a.expires_at && a.expires_at < Date.now())) { out.reject = 'Address not found'; return out; }
    if (a.kind === 'temp' && a.auto) {
      // 自动登记的地址：按当前的默认规则送
      catchAll(env, out);
      await env.DB.prepare('UPDATE addresses SET hits = hits + 1, last_at = ? WHERE address = ?').bind(Date.now(), rcpt).run();
      return out;
    }
    if (a.kind === 'group') {
      for (const m of JSON.parse(a.members || '[]')) isLocal(env, m) ? out.boxes.add(m) : out.forwards.set(m, 'cf');
    } else if (a.owner) out.boxes.add(a.owner);
    await env.DB.prepare('UPDATE addresses SET hits = hits + 1, last_at = ? WHERE address = ?').bind(Date.now(), rcpt).run();
    if (!out.boxes.size && !out.forwards.size) out.reject = 'Address not found';
    return out;
  }
  out.via = 'catchall';
  // 关了「任意前缀收信」:没新建过的地址一律退回
  if (!env.CATCH_ALL_ON) { out.reject = 'Address not found'; return out; }
  catchAll(env, out);
  if (!out.reject) {
    // 第一次收到信的前缀自动登记成临时地址，之后可以在临时邮箱里单独停用或改设置
    const box = (env.CATCH_ALL || '').trim().toLowerCase() || null;
    await env.DB.prepare(
      `INSERT OR IGNORE INTO addresses (address, kind, owner, auto, hits, last_at, created_at) VALUES (?, 'temp', ?, 1, 1, ?, ?)`
    ).bind(rcpt, box, Date.now(), Date.now()).run();
  }
  return out;
}

function catchAll(env, out) {
  const box = (env.CATCH_ALL || '').trim().toLowerCase();
  if (box) out.boxes.add(box);
  if (!out.boxes.size && !out.forwards.size) out.reject = 'Address not found';
}

// 自动回复：同一个发件人 4 天内只回一次；群发、退信、自动邮件不回
async function autoReply(env, u, p, sender, rcpt) {
  if (!u.ar_on || (u.ar_until && u.ar_until < Date.now())) return;
  const s = String(sender || '').toLowerCase();
  if (!env.RESEND_API_KEY && !env.EMAIL && !isLocal(env, s)) return;
  if (!s || s === u.address || /^(no-?reply|mailer-daemon|postmaster|bounce)/i.test(s) || isLocal(env, s) && s === rcpt) return;
  const h = Object.fromEntries((p.headers || []).map((x) => [x.key, String(x.value || '').toLowerCase()]));
  if ((h['auto-submitted'] && h['auto-submitted'] !== 'no') || h['list-id'] || h['list-unsubscribe'] || /bulk|list|junk/.test(h['precedence'] || '')) return;
  const key = `${u.address}|${s}`;
  const seen = await env.DB.prepare('SELECT at FROM autoreply_seen WHERE key = ?').bind(key).first();
  if (seen && seen.at > Date.now() - 4 * 86400000) return;
  await env.DB.prepare('INSERT INTO autoreply_seen (key, at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at').bind(key, Date.now()).run();
  const lg = await userLang(env, u);
  const text = u.ar_body || L(lg, '你好，我暂时不在，回来后会尽快回复你。', "Hi, I'm away right now and will reply when I'm back.");
  try {
    await sendMail(env, {
      from: { email: u.address, name: u.name || '' }, to: [s], cc: [], bcc: [],
      subject: u.ar_subject || `${L(lg, '自动回复：', 'Auto-reply: ')}${p.subject || ''}`, text, html: textToHtml(text),
      inReplyTo: p.messageId || null, references: p.messageId || null, attachments: [], autoReply: true,
    });
    await addLog(env, 'autoreply', u.address, s);
  } catch (e) {
    await addLog(env, 'autoreply_fail', u.address, s, e.message);
  }
}

// 用发信服务把收到的信重新发给外部邮箱：主题、正文、附件不变，回复地址是原发件人
async function forwardViaSend(env, p, message, rcpt, to) {
  const from = p.from?.address ? p.from : { address: message.from, name: '' };
  try {
    await sendOut(env, {
      from: { email: rcpt, name: (from.name || from.address || '').slice(0, 80) },
      to: [to], cc: [], bcc: [],
      replyTo: from.address || undefined,
      subject: p.subject || '(无主题)',
      text: p.text || '', html: p.html || (p.text ? textToHtml(p.text) : ''),
      attachments: (p.attachments || []).map((a) => ({
        filename: a.filename || 'attachment',
        type: a.mimeType || 'application/octet-stream',
        bytes: typeof a.content === 'string' ? new TextEncoder().encode(a.content) : new Uint8Array(a.content),
        cid: a.contentId ? a.contentId.replace(/^<|>$/g, '') : undefined,
      })),
      headers: { 'X-Forwarded-For': rcpt, 'X-Original-From': from.address || '' },
    });
    await addLog(env, 'forward', message.from, rcpt, `通过发信服务转发到 ${to}`);
  } catch (e) {
    await addLog(env, 'forward_fail', message.from, rcpt, `通过发信服务转发到 ${to} 失败：${e.message}`);
  }
}

// 把解析好的信存进一个邮箱。opts 给 IMAP 网关 APPEND 用：放进哪个文件夹、已读/星标、时间
export async function store(env, mailbox, p, raw, message, opts = {}) {
  const id = crypto.randomUUID();
  const attach = [];
  for (const [i, a] of (p.attachments || []).entries()) {
    const content = typeof a.content === 'string' ? new TextEncoder().encode(a.content) : a.content;
    await env.BUCKET.put(`att/${id}/${i}`, content, { httpMetadata: { contentType: a.mimeType || 'application/octet-stream' } });
    attach.push({
      i,
      filename: a.filename || `attachment-${i + 1}`,
      type: a.mimeType || 'application/octet-stream',
      size: content.byteLength,
      cid: a.contentId ? a.contentId.replace(/^<|>$/g, '') : null,
      inline: a.disposition === 'inline',
    });
  }
  await env.BUCKET.put(`raw/${id}.eml`, raw, { httpMetadata: { contentType: 'message/rfc822' } });
  await env.BUCKET.put(`body/${id}.json`, JSON.stringify({ text: p.text || '', html: p.html || '' }), {
    httpMetadata: { contentType: 'application/json' },
  });
  const from = p.from?.address ? p.from : { address: message.from, name: '' };
  const visibleAttach = attach.filter((a) => !(a.inline && a.cid));
  await env.DB.prepare(
    `INSERT INTO messages (id, mailbox, folder, message_id, in_reply_to, refs, envelope_to, from_addr, from_name,
       to_json, cc_json, reply_to, subject, snippet, attach_json, has_attach, size, seen, starred, date, code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, mailbox, opts.folder || 'inbox', p.messageId || null, p.inReplyTo || null, p.references || null,
    message.to ? message.to.toLowerCase() : null, (from.address || '').toLowerCase(), from.name || '',
    JSON.stringify(addrList(p.to)), JSON.stringify(addrList(p.cc)), p.replyTo?.[0]?.address || null,
    p.subject || '', snippetOf(p.text, p.html), JSON.stringify(attach), visibleAttach.length ? 1 : 0,
    message.rawSize || raw.byteLength, opts.seen ? 1 : 0, opts.starred ? 1 : 0, opts.date || Date.now(), opts.code || ''
  ).run();
  return id;
}

// 拒收名单:一行一个,完整地址或域名(域名也匹配子域名)
export function blocked(list, addr) {
  const a = String(addr || '').toLowerCase();
  const d = a.split('@')[1] || '';
  if (!d) return false;
  return String(list || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean)
    .some((x) => (x.includes('@') ? x === a : d === x || d.endsWith('.' + x)));
}

// Email Routing 的 email() 入口;站内信(deliverLocal)也走这里,那时 message 没有 forward()
export async function receive(message, env) {
  const rcpt = localPart(message.to);
  const domains = domainsOf(env);
  if (domains.length && !domains.includes(rcpt.split('@')[1])) {
    message.setReject('Domain not handled');
    return;
  }
  let p = null;
  const parse = async () => {
    if (!p) { const raw = await new Response(message.raw).arrayBuffer(); p = { raw, mail: await PostalMime.parse(raw) }; }
    return p;
  };
  if (env.BLOCK_FROM && (blocked(env.BLOCK_FROM, message.from) || blocked(env.BLOCK_FROM, (await parse()).mail.from?.address))) {
    await addLog(env, 'reject', message.from, rcpt, '拒收名单');
    message.setReject('Blocked');
    return;
  }
  const r = await route(env, rcpt);
  if (r.reject) {
    await addLog(env, 'reject', message.from, rcpt, r.reject);
    message.setReject(r.reject);
    return;
  }

  // 收件邮箱各自的设置：停用、容量、转发、自动回复
  const size = message.rawSize || 0;
  const users = [];
  for (const box of r.boxes) {
    const u = await env.DB.prepare('SELECT * FROM users WHERE address = ?').bind(box).first();
    if (!u) { users.push({ address: box, keep: true }); continue; } // 兜底邮箱没有账号也照样存
    if (u.disabled) continue;
    if (u.quota_mb) {
      const used = (await env.DB.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM messages WHERE mailbox = ?').bind(box).first()).n;
      if (used + size > u.quota_mb * 1048576) { await addLog(env, 'quota', message.from, box, '邮箱满了'); continue; }
    }
    const fwd = env.FWD_ON && u.fwd_to;
    if (fwd) r.forwards.set(u.fwd_to, u.fwd_mode || 'cf');
    users.push({ ...u, keep: !fwd || !!u.fwd_keep });
  }
  if (!users.some((u) => u.keep) && !r.forwards.size) {
    message.setReject('Mailbox full or disabled');
    return;
  }

  // 两种转发：cf 由 Cloudflare 原样转发，只能发给在「电子邮件路由 → 目标地址」验证过的邮箱;
  // send 用 Resend 重新发一封，不用验证，发件人是收信地址，回复会回到原发件人。没开通 Resend 时退回 cf。
  const viaSend = [];
  for (const [to, mode] of r.forwards) {
    if (mode === 'send' && env.RESEND_API_KEY) { viaSend.push(to); continue; }
    // 站内信没有 Cloudflare 原样转发,改用发信服务(目标地址已验证,Cloudflare Email Sending 也能发)
    if (!message.forward) {
      if (env.RESEND_API_KEY || env.EMAIL) viaSend.push(to);
      else await addLog(env, 'forward_fail', message.from, rcpt, `转发到 ${to} 失败：站内信需要发信服务才能转发`);
      continue;
    }
    try {
      await message.forward(to);
      await addLog(env, 'forward', message.from, rcpt, `转发到 ${to}`);
    } catch (e) {
      await addLog(env, 'forward_fail', message.from, rcpt, `转发到 ${to} 失败：${e.message}`);
    }
  }

  const keep = users.filter((u) => u.keep);
  if (!keep.length && !viaSend.length) return;
  const { raw, mail } = await parse();
  for (const to of viaSend) await forwardViaSend(env, mail, message, rcpt, to);
  if (!keep.length) return;
  const from = mail.from?.address ? mail.from : { address: message.from, name: '' };
  const snippet = snippetOf(mail.text, mail.html);
  const nAtt = (mail.attachments || []).filter((a) => !(a.disposition === 'inline' && a.contentId)).length;
  const code = await extractCode(env, mail);
  const bulk = isBulk(mail);
  for (const u of keep) {
    const id = await store(env, u.address, mail, raw, message, { code });
    const info = { from, subject: mail.subject, snippet, attachments: nAtt, rcpt, id, code };
    // 推送：默认不推群发、通知类邮件;带验证码的一律推
    if (bulk && !code && !u.tg_bulk) continue;
    if (u.tg_chat && env.TG_TOKEN) {
      try { await tgNotify(env, u, info); }
      catch (e) { await addLog(env, 'tg_fail', message.from, u.address, `Telegram 推送失败：${e.message}`); }
    }
    if (u.hook_url) {
      try { await hookPush(env, u, info); }
      catch (e) { await addLog(env, 'hook_fail', message.from, u.address, `Webhook 推送失败：${e.message}`); }
    }
  }
  await addLog(env, 'deliver', message.from, rcpt, keep.map((u) => u.address).join(', ') + (r.via !== 'user' ? `(${r.via})` : ''));
  for (const u of users) if (u.ar_on) await autoReply(env, u, mail, mail.from?.address || message.from, rcpt);
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const textToHtml = (t) =>
  `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(t)}</div>`;

// 写信框里的富文本:套上统一字体;引用块给个左边线,收件方客户端不认 class
export const richHtml = (h) =>
  `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;line-height:1.6">${
    h.replace(/<blockquote>/g, '<blockquote style="margin:0 0 0 .8ex;padding-left:1ex;border-left:2px solid #ccc;color:#555">')}</div>`;

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------- 站内信：收件人全是本站地址时直接投递，不经过发信服务 ----------
const te = new TextEncoder();
const oneLine = (v) => String(v || '').replace(/[\r\n]+/g, ' ');
const encWord = (v) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${b64(te.encode(v))}?=`);
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n');

function extraHeaders(m) {
  const h = {};
  if (m.inReplyTo) h['In-Reply-To'] = m.inReplyTo;
  if (m.references) h['References'] = m.references;
  if (m.autoReply) h['Auto-Submitted'] = 'auto-replied';
  for (const [k, v] of Object.entries(m.headers || {})) if (v) h[k] = v;
  return h;
}

// 拼一封标准 MIME 邮件(收件人看到的和外部发来的信一样，也能下载原始邮件)
export function buildMime(m, messageId) {
  const nl = '\r\n';
  const name = oneLine(m.from.name);
  const head = [
    `From: ${name ? `${encWord(name)} <${m.from.email}>` : m.from.email}`,
    `To: ${m.to.join(', ')}`,
    ...(m.cc.length ? [`Cc: ${m.cc.join(', ')}`] : []),
    ...(m.replyTo ? [`Reply-To: ${oneLine(m.replyTo)}`] : []),
    `Subject: ${encWord(oneLine(m.subject))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${messageId}`,
    ...Object.entries(extraHeaders(m)).map(([k, v]) => `${k}: ${oneLine(v)}`),
    'MIME-Version: 1.0',
  ];
  const part = (type, str) => `Content-Type: ${type}; charset=utf-8${nl}Content-Transfer-Encoding: base64${nl}${nl}${wrap76(b64(te.encode(str || '')))}`;
  const rnd = () => '=_om_' + crypto.randomUUID().replace(/-/g, '');
  let body;
  if (m.html) {
    const b = rnd();
    body = `Content-Type: multipart/alternative; boundary="${b}"${nl}${nl}--${b}${nl}${part('text/plain', m.text)}--${b}${nl}${part('text/html', m.html)}--${b}--${nl}`;
  } else body = part('text/plain', m.text);
  if (m.attachments.length) {
    const b = rnd();
    const atts = m.attachments.map((a) => {
      const fn = encWord(oneLine(a.filename).replace(/"/g, ''));
      return `--${b}${nl}Content-Type: ${oneLine(a.type) || 'application/octet-stream'}; name="${fn}"${nl}Content-Disposition: attachment; filename="${fn}"${nl}Content-Transfer-Encoding: base64${nl}${nl}${wrap76(b64(a.bytes))}`;
    });
    body = `Content-Type: multipart/mixed; boundary="${b}"${nl}${nl}--${b}${nl}${body}${atts.join('')}--${b}--${nl}`;
  }
  return head.join(nl) + nl + body;
}

// 投递给本站地址;返回 { id: Message-ID, failed: [退回的地址] }
export async function deliverLocal(env, m) {
  const id = `<${crypto.randomUUID()}@${m.from.email.split('@')[1]}>`;
  const raw = te.encode(buildMime(m, id));
  const failed = [];
  for (const to of [...new Set([...m.to, ...m.cc, ...m.bcc].map((a) => a.toLowerCase()))]) {
    let rej = null;
    await receive({ from: m.from.email, to, raw, rawSize: raw.byteLength, setReject: (r) => { rej = r; } }, env);
    if (rej) failed.push(to);
  }
  return { id, failed };
}

export const allLocal = (env, list) => list.length > 0 && list.every((a) => isLocal(env, a));

// 发信统一入口:全是本站地址就站内投递，否则交给发信服务。返回 { id, failed }
export async function sendMail(env, m) {
  const all = [...m.to, ...m.cc, ...m.bcc];
  if (allLocal(env, all)) {
    const r = await deliverLocal(env, m);
    if (r.failed.length === new Set(all.map((a) => a.toLowerCase())).size) throw new Error(`收件地址不存在或已停用：${r.failed.join(', ')}`);
    return r;
  }
  return { id: await sendOut(env, m), failed: [] };
}

// 发信：设了 RESEND_API_KEY 走 Resend，否则走 Cloudflare Email Sending
// m: { from:{email,name}, to[], cc[], bcc[], subject, text, html, inReplyTo, references, attachments:[{filename,type,bytes}] }
export async function sendOut(env, m) {
  const headers = extraHeaders(m);

  if (env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: m.from.name ? `${m.from.name} <${m.from.email}>` : m.from.email,
        to: m.to,
        cc: m.cc.length ? m.cc : undefined,
        bcc: m.bcc.length ? m.bcc : undefined,
        reply_to: m.replyTo || undefined,
        subject: m.subject,
        text: m.text || undefined,
        html: m.html || undefined,
        headers: Object.keys(headers).length ? headers : undefined,
        attachments: m.attachments.length
          ? m.attachments.map((a) => ({ filename: a.filename, content: b64(a.bytes), content_type: a.type, content_id: a.cid || undefined }))
          : undefined,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Resend: ${j.message || r.status}`);
    return j.id;
  }

  if (!env.EMAIL) throw new Error('没有配置发信方式');
  const payload = {
    from: m.from.name ? m.from : m.from.email,
    to: m.to,
    subject: m.subject,
    text: m.text,
    html: m.html,
  };
  if (m.cc.length) payload.cc = m.cc;
  if (m.bcc.length) payload.bcc = m.bcc;
  if (m.attachments.length)
    payload.attachments = m.attachments.map((a) => ({
      content: b64(a.bytes),
      filename: a.filename,
      type: a.type,
      disposition: 'attachment',
    }));
  try {
    return (await env.EMAIL.send(Object.keys(headers).length ? { ...payload, headers } : payload)).messageId;
  } catch (e) {
    // 万一回复头不在允许列表里，去掉再发一次
    if (String(e.code || '').startsWith('E_HEADER')) return (await env.EMAIL.send(payload)).messageId;
    throw e;
  }
}
