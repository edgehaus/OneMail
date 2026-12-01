// 收信路由、站内信、拒收、验证码、批量操作、邮箱隔离:直接调用 Worker 入口
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite } from './helpers.mjs';

let site, hans;
const inbox = async (cookie) => (await site.req('/api/messages?folder=inbox', { cookie })).data;

before(async () => {
  site = await makeSite();
  const r = await site.req('/api/admin/users', { method: 'POST', cookie: site.admin, json: { address: 'hans@test.dev', name: 'Hans', password: 'hans-pass-123' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  hans = await site.login('hans@test.dev', 'hans-pass-123');
});

test('首次设置只能做一次', async () => {
  const r = await site.req('/api/setup', { method: 'POST', json: { domain: 'x.dev', user: 'evil', password: 'evil-pass-123' } });
  assert.equal(r.status, 409);
});

test('发给账号地址:进该账号', async () => {
  await site.mail({ to: 'hans@test.dev', subject: 'to-hans' });
  assert.ok((await inbox(hans)).items.some((m) => m.subject === 'to-hans'));
});

test('名称.账号 与 +别名 都进该账号', async () => {
  await site.mail({ to: 'shop.hans@test.dev', subject: 'via-dot' });
  await site.mail({ to: 'hans+news@test.dev', subject: 'via-plus' });
  const subs = (await inbox(hans)).items.map((m) => m.subject);
  assert.ok(subs.includes('via-dot') && subs.includes('via-plus'));
});

test('未创建的地址:进管理员邮箱并自动登记为临时地址', async () => {
  await site.mail({ to: 'random01@test.dev', subject: 'catch-all' });
  assert.ok((await inbox(site.admin)).items.some((m) => m.subject === 'catch-all' && m.envelope_to === 'random01@test.dev'));
  const t = await site.req('/api/temp?all=1', { cookie: site.admin });
  assert.ok(t.data.items.some((a) => a.address === 'random01@test.dev'));
});

test('关闭任意前缀收信后:未创建地址退信', async () => {
  await site.req('/api/admin/routing', { method: 'POST', cookie: site.admin, json: { catch_all_on: false } });
  const r = await site.mail({ to: 'nobody77@test.dev' });
  assert.equal(r.rejected, 'Address not found');
  await site.req('/api/admin/routing', { method: 'POST', cookie: site.admin, json: { catch_all_on: true } });
});

test('拒收名单:按地址和域名(含子域名)退信', async () => {
  await site.req('/api/admin/receive', { method: 'POST', cookie: site.admin, json: { block_from: 'spam.example\nbad@ext.example' } });
  assert.equal((await site.mail({ from: 'x@mail.spam.example', to: 'hans@test.dev' })).rejected, 'Blocked');
  assert.equal((await site.mail({ from: 'bad@ext.example', to: 'hans@test.dev' })).rejected, 'Blocked');
  assert.equal((await site.mail({ from: 'ok@ext.example', to: 'hans@test.dev' })).rejected, null);
  await site.req('/api/admin/receive', { method: 'POST', cookie: site.admin, json: { block_from: '' } });
});

test('验证码:识别后出现在列表里', async () => {
  await site.mail({ to: 'hans@test.dev', subject: '您的验证码', text: '验证码：384920，5 分钟内有效' });
  const m = (await inbox(hans)).items.find((x) => x.subject === '您的验证码');
  assert.equal(m.code, '384920');
});

test('站内信:不需要发信服务,直接进对方收件箱', async () => {
  const fd = new FormData();
  fd.set('to', 'admin@test.dev'); fd.set('subject', 'internal-1'); fd.set('text', '你好');
  const r = await site.req('/api/send', { method: 'POST', cookie: hans, body: fd });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok((await inbox(site.admin)).items.some((m) => m.subject === 'internal-1' && m.from_addr === 'hans@test.dev'));
  const sent = await site.req('/api/messages?folder=sent', { cookie: hans });
  assert.ok(sent.data.items.some((m) => m.subject === 'internal-1'));
});

test('富文本正文:对方收到 html,已发送里也保留;联系人里有对方', async () => {
  const fd = new FormData();
  fd.set('to', 'admin@test.dev'); fd.set('subject', 'rich-1'); fd.set('text', 'hello bold'); fd.set('html', '<div>hello <b>bold</b></div><blockquote><div>q</div></blockquote>');
  const r = await site.req('/api/send', { method: 'POST', cookie: hans, body: fd });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const got = (await inbox(site.admin)).items.find((m) => m.subject === 'rich-1');
  const full = (await site.req(`/api/messages/${got.id}`, { cookie: site.admin })).data;
  assert.match(full.html, /<b>bold<\/b>/);
  assert.match(full.html, /<blockquote style=/);
  const sent = (await site.req('/api/messages?folder=sent', { cookie: hans })).data.items.find((m) => m.subject === 'rich-1');
  assert.match((await site.req(`/api/messages/${sent.id}`, { cookie: hans })).data.html, /<b>bold<\/b>/);
  const c = (await site.req('/api/contacts', { cookie: hans })).data.contacts;
  assert.ok(c.some((x) => x.address === 'admin@test.dev'));
  assert.ok(!c.some((x) => x.address === 'hans@test.dev'));
});

test('没有发信服务时:发给外部地址给出明确提示', async () => {
  const fd = new FormData();
  fd.set('to', 'someone@gmail.com'); fd.set('subject', 'ext'); fd.set('text', 'x');
  const r = await site.req('/api/send', { method: 'POST', cookie: hans, body: fd });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /只能发给本站地址/);
});

test('邮箱隔离:管理员读不到别人的信,mailbox 参数无效', async () => {
  const own = (await inbox(hans)).items[0];
  const r = await site.req(`/api/messages/${own.id}`, { cookie: site.admin });
  assert.equal(r.status, 404);
  const other = await site.req('/api/messages?folder=inbox&mailbox=hans@test.dev', { cookie: site.admin });
  assert.ok(!other.data.items.some((m) => m.id === own.id));
  const b = await site.req('/api/messages/batch', { method: 'POST', cookie: site.admin, json: { ids: [own.id], action: 'trash' } });
  assert.equal(b.status, 200);
  assert.ok((await inbox(hans)).items.some((m) => m.id === own.id), '别人的批量操作不能生效');
});

test('批量操作:已读、删除、移回、彻底删除', async () => {
  const ids = (await inbox(hans)).items.slice(0, 2).map((m) => m.id);
  const act = (action) => site.req('/api/messages/batch', { method: 'POST', cookie: hans, json: { ids, action } });
  await act('read');
  assert.ok((await inbox(hans)).items.filter((m) => ids.includes(m.id)).every((m) => m.seen === 1));
  await act('trash');
  assert.ok(!(await inbox(hans)).items.some((m) => ids.includes(m.id)));
  await act('restore');
  assert.equal((await inbox(hans)).items.filter((m) => ids.includes(m.id)).length, 2);
  await act('delete');
  assert.equal((await inbox(hans)).items.filter((m) => ids.includes(m.id)).length, 2, '不在垃圾箱的信不能彻底删除');
  await act('trash'); await act('delete');
  const trash = await site.req('/api/messages?folder=trash', { cookie: hans });
  assert.ok(!trash.data.items.some((m) => ids.includes(m.id)));
});

test('停用的账号:来信退回', async () => {
  const u = (await site.req('/api/admin/users', { cookie: site.admin })).data.items.find((x) => x.address === 'hans@test.dev');
  await site.req(`/api/admin/users/${u.id}`, { method: 'PATCH', cookie: site.admin, json: { disabled: true } });
  assert.equal((await site.mail({ to: 'hans@test.dev' })).rejected, 'Mailbox disabled');
  await site.req(`/api/admin/users/${u.id}`, { method: 'PATCH', cookie: site.admin, json: { disabled: false } });
});

test('未登录访问接口返回 401', async () => {
  const r = await site.req('/api/messages?folder=inbox');
  assert.equal(r.status, 401);
});
