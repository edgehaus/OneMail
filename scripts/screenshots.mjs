// 生成 README 截图：起一个干净的本地实例，导入演示数据，用本机 Chrome 无头模式截图。
// 用法：npm run screenshots            (英文界面，输出到 docs/screenshots/*-en.png)
//       npm run screenshots -- zh      (中文界面，输出 *-zh.png)
// 需要本机装有 Chrome;路径不同时设置 CHROME=/path/to/chrome
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const LANG = process.argv[2] === 'zh' ? 'zh' : 'en';
const PORT = 8797;
const B = `http://127.0.0.1:${PORT}`;
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'docs/screenshots');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const state = mkdtempSync(join(tmpdir(), 'onemail-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = (zh, en) => (LANG === 'zh' ? zh : en);

// ---------- 本地实例 ----------
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', state], { cwd: ROOT, stdio: 'ignore' });
const cleanup = () => { try { dev.kill(); } catch {} try { rmSync(state, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);
for (let i = 0; ; i++) {
  try { if ((await fetch(B + '/api/setup')).ok) break; } catch {}
  if (i > 120) throw new Error('wrangler dev did not start');
  await sleep(500);
}
const d1 = (sql) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'onemail', '--local', '--persist-to', state, '--command', sql], { cwd: ROOT, stdio: 'ignore' });

// ---------- 演示数据 ----------
let cookie = '';
const req = async (p, body) => {
  const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Mail': '1', 'X-Lang': LANG, cookie }, body: body && JSON.stringify(body) });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  if (!r.ok) throw new Error(`${p} ${r.status} ${await r.text()}`);
};
const pw = randomBytes(12).toString('base64url');
await req('/api/setup', { domain: 'example.com', user: 'hello', password: pw });
await req('/api/profile', { name: 'Hans' });
for (const [u, n] of [['alice', 'Alice'], ['team', T('团队', 'Team')]]) await req('/api/admin/users', { address: `${u}@example.com`, name: n, password: randomBytes(12).toString('base64url') });

const b64 = (s) => Buffer.from(s).toString('base64');
const card = (title, body) => `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;padding:32px;color:#1f2328"><h2 style="margin:0 0 16px">${title}</h2>${body}</div>`;
async function mail({ from, to, subject, text, html, att }) {
  const bd = 'b' + randomBytes(6).toString('hex');
  let raw = `From: ${from}\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${b64(subject)}?=\r\nMessage-ID: <${randomBytes(8).toString('hex')}@demo>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=${bd}\r\n\r\n`;
  raw += `--${bd}\r\nContent-Type: multipart/alternative; boundary=${bd}a\r\n\r\n--${bd}a\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(text)}\r\n`;
  if (html) raw += `--${bd}a\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(html)}\r\n`;
  raw += `--${bd}a--\r\n`;
  if (att) raw += `--${bd}\r\nContent-Type: application/pdf; name="${att}"\r\nContent-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(att)}\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64('%PDF-1.4 demo '.repeat(4000))}\r\n`;
  raw += `--${bd}--\r\n`;
  const addr = (s) => (s.match(/<([^>]+)>/) || [, s])[1];
  const r = await fetch(`${B}/cdn-cgi/handler/email?from=${encodeURIComponent(addr(from))}&to=${encodeURIComponent(addr(to))}`, { method: 'POST', body: raw });
  if (!r.ok) throw new Error(`mail ${subject}: ${r.status}`);
}
const M = 60000, H = 3600000, D = 86400000;
// [邮件, 距现在多久, 已读, 星标]
const MAILS = [
  [{ from: 'Paperline <billing@paperline.example>', to: 'hello@example.com', subject: T('11 月账单已出', 'Your November invoice'), text: T('你好，11 月账单金额 ¥128.00，将于 12 月 5 日自动扣款。', 'Hi, your November invoice of $18.00 will be charged on December 5.'), html: card(T('11 月账单', 'November invoice'), T('<p>账单金额 <b>¥128.00</b>，将于 12 月 5 日自动扣款。</p>', '<p>Amount due <b>$18.00</b>, charged automatically on December 5.</p>')) }, 3 * D, 1, 0],
  [{ from: T('陈静 <chen.jing@studio.example>', 'Emma Chen <emma@studio.example>'), to: 'hello@example.com', subject: T('Q4 季度报告', 'Q4 report'), text: T('附件是 Q4 季度报告，周四会上一起过一下。\n\n陈静', "Attached is the Q4 report. Let's go through it on Thursday.\n\nEmma"), att: T('Q4 季度报告.pdf', 'Q4 report.pdf') }, D + 6 * H, 0, 1],
  [{ from: 'Orbit Weekly <news@orbit.example>', to: 'news@example.com', subject: T('本周精选：边缘计算的 5 个实践', 'This week: 5 lessons from running at the edge'), text: T('本周精选文章：边缘计算的 5 个实践、Serverless 冷启动优化……', 'Top reads this week: 5 lessons from running at the edge, cutting serverless cold starts...'), html: card(T('本周精选', 'This week'), T('<ol><li>边缘计算的 5 个实践</li><li>Serverless 冷启动优化</li><li>用 SQLite 做全文搜索</li></ol>', '<ol><li>5 lessons from running at the edge</li><li>Cutting serverless cold starts</li><li>Full-text search with SQLite</li></ol>')) }, D + 2 * H, 1, 0],
  [{ from: T('王磊 <wanglei@studio.example>', 'Mark Wilson <mark@studio.example>'), to: 'team@example.com', subject: T('周五团建安排', 'Team outing on Friday'), text: T('大家好，周五下午 3 点出发，晚饭已订好。有忌口的回这封邮件告诉我。\n\n王磊', 'Hi all, we leave at 3pm on Friday. Dinner is booked. Reply if you have any dietary needs.\n\nMark') }, D + 3 * H, 0, 0],
  [{ from: 'Nimbus Cloud <no-reply@nimbus.example>', to: 'shop2026@example.com', subject: T('你的 Nimbus 验证码', 'Your Nimbus verification code'), text: T('你的验证码是 482913，10 分钟内有效。', 'Your verification code is 482913. It expires in 10 minutes.'), html: card(T('验证你的邮箱', 'Verify your email'), `<p>${T('你的验证码是', 'Your verification code is')}</p><p style="font-size:32px;letter-spacing:6px;font-weight:700">482913</p>`) }, 2 * H, 0, 0],
  [{ from: T('林晓 <lin@studio.example>', 'Lily Park <lily@studio.example>'), to: 'hello@example.com', subject: T('设计评审 · 第二轮', 'Design review, round 2'), text: T('新版首页和设置页的稿子放在共享文件夹了，主要改了导航和配色，明天下午能一起看一下吗？\n\n林晓', 'The new home and settings mockups are in the shared folder. Main changes are the navigation and colors. Can we go through them tomorrow afternoon?\n\nLily') }, 38 * M, 0, 0],
  [{ from: 'Lumen <security@lumen.example>', to: 'dev-test@example.com', subject: T('登录验证码', 'Sign-in code'), text: T('你正在登录 Lumen，验证码：703518。如非本人操作请忽略。', "You are signing in to Lumen. Your code is 703518. If this wasn't you, ignore this email.") }, 4 * M, 0, 0],
];
for (const [m] of MAILS) { await mail(m); await sleep(300); }
const now = Date.now();
const q = (s) => `'${s.replace(/'/g, "''")}'`;
d1(MAILS.map(([m, ago, seen, star]) => `UPDATE messages SET date = ${now - ago}, seen = ${seen}, starred = ${star} WHERE subject = ${q(m.subject)};`).join(' ')
  // 截图里发信显示为已连接(不会真的发信)
  + ` INSERT INTO settings (key, value) VALUES ('resend_key', 're_demo_screenshots_only') ON CONFLICT(key) DO UPDATE SET value = excluded.value;`);
const review = MAILS[5][0];

// ---------- 截图 ----------
const prof = mkdtempSync(join(tmpdir(), 'onemail-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${prof}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => { try { chrome.kill(); } catch {} try { rmSync(prof, { recursive: true, force: true }); } catch {} });
let wsUrl;
for (let i = 0; !wsUrl; i++) {
  try { wsUrl = (await (await fetch('http://127.0.0.1:9334/json')).json()).find((x) => x.type === 'page')?.webSocketDebuggerUrl; } catch {}
  if (i > 40) throw new Error('Chrome did not start; set CHROME=/path/to/chrome');
  await sleep(250);
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); pend.get(m.id)?.(m); pend.delete(m.id); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const js = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true });
const [cn, cv] = cookie.split(/=(.*)/s);
await send('Page.enable');
await send('Network.enable');
await send('Network.setCookie', { name: cn, value: cv, url: B });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('om_lang', '${LANG}') } catch {}` });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
const view = (w, h, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile });
let n = 0;
const go = async (hash) => { await send('Page.navigate', { url: `${B}/?v=${++n}${hash}` }); await sleep(2500); };
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, `${name}-${LANG}.png`), Buffer.from(r.result.data, 'base64'));
  console.log(`docs/screenshots/${name}-${LANG}.png`);
};

await view(1280, 800);
await go('#inbox');
await js(`[...document.querySelectorAll('.item')].find((e) => e.textContent.includes(${JSON.stringify(review.subject)}))?.click()`);
await sleep(1000);
await shot('inbox');
await js(`document.querySelector('#composeBtn').click()`);
await sleep(800);
await js(`(() => {
  const i = document.querySelector('[data-field=to] .rcpt-in'); i.value = ${JSON.stringify(review.from.match(/<(.+)>/)[1])};
  i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  document.querySelector('dialog[open] input[name=subject]').value = ${JSON.stringify('Re: ' + review.subject)};
  document.querySelector('#editor').innerHTML = ${JSON.stringify(T(
    '<div>好的，明天下午 3 点可以。</div><div><br></div><div>我先看了一下，有两点想法：</div><ul><li>导航的<b>二级菜单</b>可以再收一点</li><li>设置页的配色和首页统一</li></ul><div><br></div><div>Hans</div>',
    '<div>Sure, 3pm tomorrow works.</div><div><br></div><div>Two quick thoughts after a first look:</div><ul><li>The <b>second-level menu</b> could be tighter</li><li>Match the settings colors with the home page</li></ul><div><br></div><div>Hans</div>'))};
})()`);
await sleep(500);
await shot('compose');
await go('#temp'); await shot('temp');
await go('#admin/overview'); await shot('admin');
await view(390, 844, true);
await go('#inbox'); await shot('mobile');
process.exit(0);
