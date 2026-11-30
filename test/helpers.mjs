// 测试工具:用 Node 自带的 SQLite 模拟 D1、用内存模拟 R2,直接调用 Worker 的 fetch / email 入口。
// 不需要 Cloudflare 账号,也不需要额外安装依赖:npm test 即可。
import { DatabaseSync } from 'node:sqlite';
import { registerHooks } from 'node:module';

// cloudflare:sockets 只在 Workers 里有(IMAP 用),测试里换成空实现
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'cloudflare:sockets') return { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in tests"); };', shortCircuit: true };
    return next(spec, ctx);
  },
});

const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...a) { return new Stmt(this.db, this.sql, a.map(norm)); }
  async first(col) {
    const r = this.db.prepare(this.sql).get(...this.args);
    if (!r) return null;
    return col ? r[col] : { ...r };
  }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args).map((r) => ({ ...r })), success: true }; }
  async run() {
    const i = this.db.prepare(this.sql).run(...this.args);
    return { success: true, meta: { changes: Number(i.changes), last_row_id: Number(i.lastInsertRowid) } };
  }
}

export class FakeD1 {
  constructor() { this.db = new DatabaseSync(':memory:'); }
  prepare(sql) { return new Stmt(this.db, sql); }
  async batch(stmts) {
    this.db.exec('BEGIN');
    try {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      this.db.exec('COMMIT');
      return out;
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  async exec(sql) { this.db.exec(sql); }
}

const toBytes = async (v) => {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (typeof v === 'string') return new TextEncoder().encode(v);
  return new Uint8Array(await new Response(v).arrayBuffer());
};

export class FakeR2 {
  constructor() { this.m = new Map(); }
  async put(key, value, opts = {}) { this.m.set(key, { bytes: await toBytes(value), httpMetadata: opts.httpMetadata || {} }); }
  async get(key) {
    const o = this.m.get(key);
    if (!o) return null;
    const text = () => new TextDecoder().decode(o.bytes);
    return {
      body: new Response(o.bytes).body, httpMetadata: o.httpMetadata, size: o.bytes.byteLength,
      text: async () => text(), json: async () => JSON.parse(text()), arrayBuffer: async () => o.bytes.slice().buffer,
      writeHttpMetadata(h) { if (o.httpMetadata.contentType) h.set('content-type', o.httpMetadata.contentType); },
    };
  }
  async delete(keys) { for (const k of [].concat(keys)) this.m.delete(k); }
  async list({ prefix = '' } = {}) { return { objects: [...this.m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; }
}

export const BASE = 'https://mail.test';

// 一个完整的测试站点:已完成首次设置,管理员 admin@test.dev
export async function makeSite() {
  const worker = (await import('../src/worker.js')).default;
  const env = { DB: new FakeD1(), BUCKET: new FakeR2(), ASSETS: { fetch: () => new Response('asset') }, TRASH_DAYS: '30' };
  const site = {
    env, worker,
    async req(path, { method = 'GET', json, body, cookie, headers = {} } = {}) {
      const h = { 'X-Mail': '1', ...headers };
      if (cookie) h.Cookie = cookie;
      if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
      const r = await worker.fetch(new Request(BASE + path, { method, headers: h, body }), env);
      const text = await r.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: r.status, data, headers: r.headers };
    },
    async login(address, password) {
      const r = await worker.fetch(new Request(BASE + '/api/login', {
        method: 'POST', headers: { 'X-Mail': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ address, password }),
      }), env);
      if (r.status !== 200) throw new Error(`login ${address} failed: ${r.status} ${await r.text()}`);
      return r.headers.get('set-cookie').split(';')[0];
    },
    // 模拟 Email Routing 投递一封信;返回 { rejected, forwarded }
    async mail({ from = 'sender@ext.example', to, subject = 'hi', text = 'hello', headers = '' }) {
      const raw = new TextEncoder().encode(
        `From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMessage-ID: <${crypto.randomUUID()}@ext.example>\r\nDate: ${new Date().toUTCString()}\r\n${headers}Content-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n`);
      const out = { rejected: null, forwarded: [] };
      await worker.email({ from, to, raw, rawSize: raw.byteLength, setReject: (r) => { out.rejected = r; }, forward: async (t) => { out.forwarded.push(t); } }, env);
      return out;
    },
  };
  const s = await site.req('/api/setup', { method: 'POST', json: { domain: 'test.dev', user: 'admin', password: 'admin-pass-123' } });
  if (s.status !== 200) throw new Error('setup failed: ' + JSON.stringify(s.data));
  site.admin = await site.login('admin@test.dev', 'admin-pass-123');
  return site;
}
