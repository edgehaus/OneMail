// 英文界面:前端代码和接口错误里会显示的每一段中文,都必须有英文。
// 新增界面文案后如果这里失败,在 public/js/i18n.js 的 EN / PATTERNS 里补上即可。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

globalThis.localStorage = { getItem: () => 'en', setItem() {} };
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en' }, configurable: true });
const { t } = await import('../public/js/i18n.js');

const HAN = /[一-鿿]/;
const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// 按 JS 语法逐字符取出所有字符串(含模板字符串里任意层嵌套的 ${…}),返回 [{ s, at }]
function strings(src) {
  const out = [];
  let i = 0, prev = '';
  const isRegexStart = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /\b(return|typeof|case|in|of)$/.test(prev);
  function code(stopAtBrace) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
      if (c === '/' && isRegexStart()) {
        i++; let cls = false;
        while (i < src.length) { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; i++; }
        i++; while (/[a-z]/.test(src[i] || '')) i++; prev = 'x'; continue;
      }
      if (c === "'" || c === '"') {
        const at = i; i++; let s = '';
        while (i < src.length && src[i] !== c) { if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; continue; } s += src[i++]; }
        i++; out.push({ s, at }); prev = 'x'; continue;
      }
      if (c === '`') { const at = i; i++; out.push({ s: tpl(), at }); prev = 'x'; continue; }
      if (c === '{') depth++;
      if (c === '}') { if (stopAtBrace && depth === 0) { i++; return; } depth--; }
      if (!/\s/.test(c)) prev = (/\w/.test(c) ? (/\w$/.test(prev) ? prev : '') + c : c).slice(-8);
      i++;
    }
  }
  function tpl() {
    let s = '';
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; const p = prev; prev = '('; code(true); prev = p; s += 'X1'; continue; }
      s += src[i++];
    }
    i++;
    return s;
  }
  code(false);
  return out;
}
// 一段字符串按 HTML 标签、换行切成界面上的一段段文字
function pieces(body) {
  const out = [];
  for (const part of body.split(/<[^<>]*>/)) for (const line of part.split(/\\n|\n/)) { const s = line.trim(); if (HAN.test(s)) out.push(s); }
  return out;
}
const runs = (src) => new Set(strings(src).flatMap((x) => pieces(x.s)));

const files = readdirSync(new URL('public/js/', root)).filter((f) => f.endsWith('.js') && f !== 'i18n.js').map((f) => 'public/js/' + f);
const all = new Map();
for (const f of files) for (const s of runs(read(f))) all.set(s, f);
// index.html:标签之间的文字和 placeholder / title
const html = read('public/index.html').replace(/<!--[\s\S]*?-->/g, '');
for (const part of html.replace(/<script[\s\S]*?<\/script>/g, '').split(/<[^<>]*>/)) { const s = part.trim(); if (HAN.test(s)) all.set(s, 'index.html'); }
for (const m of html.matchAll(/(?:placeholder|title|aria-label)="([^"]*)"/g)) if (HAN.test(m[1])) all.set(m[1], 'index.html');
// 接口返回给页面的错误和提示
for (const f of readdirSync(new URL('src/', root)).filter((x) => x.endsWith('.js'))) {
  const src = read('src/' + f);
  // 只看 err(…)、new Error(…)、note: / error: 后面的字符串:这些会显示在页面上
  for (const { s: body, at } of strings(src)) {
    if (/(\berr\(|new Error\(|\bnote:|\berror:)\s*$/.test(src.slice(Math.max(0, at - 20), at))) for (const p of pieces(body)) all.set(p, 'src/' + f);
  }
}

// 不需要翻译的:语言切换按钮本身、代码片段、只在服务端日志/邮件正文里出现的
const IGNORE = [/^中文$/, /^[\w\s$.:'"(),[\]=?!&|>+-]*$/];
// 源码片段(变量拼接)里会带上代码字符,比如 : '…' ,只检查真正的文字段
const isCode = (s) => /[=;{}]|\)\s*[:?]|^[:,]\s*'/.test(s) || /^\w+:\s*'/.test(s);

test('前端和接口里的中文都有英文', () => {
  const missing = [];
  for (const [s, f] of all) {
    if (IGNORE.some((re) => re.test(s)) || isCode(s)) continue;
    if (s === 'X1月X1日') continue; // 只在中文模式下使用
    // 贴着中文的 X1 可能是图标、标签等元素(运行时不在同一段文字里),也可能是文字变量:两种都试
    const a = s.replace(/X1/g, '7');
    const b = s.replace(/^X1(?=[\u4e00-\u9fff])|(?<=[\u4e00-\u9fff])X1$/g, '').replace(/X1/g, '7');
    if (HAN.test(t(a)) && HAN.test(t(b))) missing.push(`${f}: ${s}`);
  }
  assert.deepEqual(missing, [], `缺少英文的文案 ${missing.length} 条:\n` + missing.join('\n'));
});
