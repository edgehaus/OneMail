// API 令牌、取验证码接口、草稿附件
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite } from './helpers.mjs';
import { saveSetting } from '../src/config.js';

let site, amy;
before(async () => {
  site = await makeSite();
  await site.req('/api/admin/users', { method: 'POST', cookie: site.admin, json: { address: 'amy@test.dev', name: 'Amy', password: 'amy-pass-12345' } });
  amy = await site.login('amy@test.dev', 'amy-pass-12345');
});
// 用令牌请求:不带 cookie,也不带 X-Mail
const bearer = (token, path, opt = {}) => site.req(path, { ...opt, headers: { 'X-Mail': '', Authorization: 'Bearer ' + token } });

test('API 令牌:创建、使用、不能管理令牌、删除后失效', async () => {
  const r = await site.req('/api/tokens', { method: 'POST', cookie: amy, json: { name: 'script' } });
  assert.equal(r.status, 200);
  const { token, id } = r.data;
  assert.match(token, /^om_/);
  const list = (await site.req('/api/tokens', { cookie: amy })).data.tokens;
  assert.equal(list.length, 1);
  assert.ok(!JSON.stringify(list).includes(token), '列表里不能有明文');

  assert.equal((await bearer(token, '/api/messages?folder=inbox')).status, 200);
  assert.equal((await bearer(token, '/api/tokens')).status, 403);
  assert.equal((await bearer('om_' + 'x'.repeat(30), '/api/messages')).status, 401);

  // 用令牌发信,不需要 X-Mail
  const fd = new FormData();
  fd.set('to', 'admin@test.dev'); fd.set('subject', 'via-token'); fd.set('text', 'hi');
  assert.equal((await bearer(token, '/api/send', { method: 'POST', body: fd })).status, 200);

  await site.req('/api/tokens/' + id, { method: 'DELETE', cookie: amy });
  assert.equal((await bearer(token, '/api/messages')).status, 401);
});

test('最新验证码:按收件地址和时间筛选', async () => {
  const { token } = (await site.req('/api/tokens', { method: 'POST', cookie: amy, json: {} })).data;
  assert.equal((await bearer(token, '/api/codes/latest')).status, 404);
  const t0 = Date.now() - 1000;
  await site.mail({ to: 'amy@test.dev', subject: 'Your code', text: 'Your verification code is 551203.' });
  const r = await bearer(token, `/api/codes/latest?since=${t0}`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.code, '551203');
  assert.equal(r.data.to, 'amy@test.dev');
  assert.equal((await bearer(token, '/api/codes/latest?to=other@test.dev')).status, 404);
});

test('草稿:附件随草稿保存,再次保存整组替换', async () => {
  const fd = new FormData();
  fd.set('to', 'admin@test.dev'); fd.set('subject', 'draft-att'); fd.set('text', 'x');
  fd.append('files', new File(['aaa'], 'a.txt', { type: 'text/plain' }));
  fd.append('files', new File(['bbbb'], 'b.txt', { type: 'text/plain' }));
  const r = await site.req('/api/drafts', { method: 'POST', cookie: amy, body: fd });
  assert.equal(r.status, 200);
  let m = (await site.req('/api/messages/' + r.data.id, { cookie: amy })).data;
  assert.deepEqual(m.attachments.map((a) => a.filename), ['a.txt', 'b.txt']);
  const att = await site.req(`/api/messages/${r.data.id}/att/1`, { cookie: amy });
  assert.equal(att.data, 'bbbb');

  const fd2 = new FormData();
  fd2.set('draft_id', r.data.id); fd2.set('to', 'admin@test.dev'); fd2.set('subject', 'draft-att'); fd2.set('text', 'x');
  fd2.append('files', new File(['cc'], 'c.txt'));
  await site.req('/api/drafts', { method: 'POST', cookie: amy, body: fd2 });
  m = (await site.req('/api/messages/' + r.data.id, { cookie: amy })).data;
  assert.deepEqual(m.attachments.map((a) => a.filename), ['c.txt']);
});

test('概览只提示还没恢复的转发失败', async () => {
  const db = site.env.DB.db;
  db.prepare(`UPDATE users SET fwd_to = 'out@gmail.test' WHERE address = 'amy@test.dev'`).run();
  const log = (kind, detail, at) => db.prepare('INSERT INTO logs (at, kind, actor, target, detail, ip) VALUES (?, ?, ?, ?, ?, ?)').run(at, kind, 'x@y.z', 'amy@test.dev', detail, '');
  const broken = async () => (await site.req('/api/admin/overview', { cookie: site.admin })).data.fwd_broken;
  assert.deepEqual(await broken(), []);
  log('forward_fail', '转发到 out@gmail.test 失败：not verified', Date.now() - 2000);
  log('forward_fail', '转发到 old@gmail.test 失败：not verified', Date.now() - 2000);
  assert.deepEqual(await broken(), ['out@gmail.test']);
  log('forward', '转发到 out@gmail.test', Date.now() - 1000);
  assert.deepEqual(await broken(), []);
});

test('网页语言为英文时，Telegram 推送和自动回复默认文字用英文', async () => {
  await site.req('/api/settings', { cookie: amy, headers: { 'X-Lang': 'en' } });
  const db = site.env.DB.db;
  assert.equal(db.prepare(`SELECT lang FROM users WHERE address = 'amy@test.dev'`).get().lang, 'en');
  db.prepare(`UPDATE users SET tg_chat = '42', ar_on = 1, ar_subject = '', ar_body = '' WHERE address = 'amy@test.dev'`).run();
  await saveSetting(site.env, 'tg_token', 'x'); await saveSetting(site.env, 'tg_bot', 'bot');
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o) => { if (String(url).includes('api.telegram.org')) { sent.push(JSON.parse(o.body)); return new Response('{"ok":true}'); } return real(url, o); };
  try {
    await site.mail({ from: 'admin@test.dev', to: 'amy@test.dev', subject: 'Lunch?', text: 'Your code is 123456' });
  } finally { globalThis.fetch = real; await saveSetting(site.env, 'tg_token', ''); }
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /To: amy@test\.dev/);
  assert.doesNotMatch(sent[0].text, /[一-鿿]/);
  const box = (await site.req('/api/messages?folder=inbox', { cookie: site.admin })).data;
  const list = box.messages || box.items || box;
  assert.ok(JSON.stringify(list).includes('Auto-reply: Lunch?'), '自动回复主题应为英文');
});

test('还没记录语言：按浏览器语言记下;都没有时跟管理员一致', async () => {
  const db = site.env.DB.db;
  const langOf = (a) => db.prepare('SELECT lang FROM users WHERE address = ?').get(a).lang;
  await site.req('/api/admin/users', { method: 'POST', cookie: site.admin, json: { address: 'bob@test.dev', password: 'bob-pass-12345' } });
  assert.equal(langOf('bob@test.dev'), '');
  // 没有 X-Lang 的请求(比如脚本、第一次打开前)按 Accept-Language 记
  const bob = await site.login('bob@test.dev', 'bob-pass-12345');
  db.prepare(`UPDATE users SET lang = '' WHERE address = 'bob@test.dev'`).run();
  await site.req('/api/settings', { cookie: bob, headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
  assert.equal(langOf('bob@test.dev'), 'en');
  // 已有记录时浏览器语言不覆盖，网页切换才覆盖
  await site.req('/api/settings', { cookie: bob, headers: { 'Accept-Language': 'zh-CN' } });
  assert.equal(langOf('bob@test.dev'), 'en');
  await site.req('/api/settings', { cookie: bob, headers: { 'X-Lang': 'zh' } });
  assert.equal(langOf('bob@test.dev'), 'zh');

  // 从没访问过的账号：自动回复跟管理员语言
  db.prepare(`UPDATE users SET lang = 'en' WHERE address = 'admin@test.dev'`).run();
  db.prepare(`UPDATE users SET lang = '', ar_on = 1, ar_subject = '', ar_body = '' WHERE address = 'bob@test.dev'`).run();
  await site.mail({ from: 'admin@test.dev', to: 'bob@test.dev', subject: 'Ping' });
  const box = (await site.req('/api/messages?folder=inbox', { cookie: site.admin })).data;
  assert.ok(JSON.stringify(box).includes('Auto-reply: Ping'));
});
