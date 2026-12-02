// OneMail · 写信、草稿
import { t } from './i18n.js';
import { $, $$, api, esc, fmtAddr, fmtDate, fmtSize, icon, state, toast } from './core.js';
import { loadList } from './list.js';

const dlg = $('#composeDlg'), cf = $('#composeForm'), ed = $('#editor');
const MAX_BYTES = 20 * 1048576; // 和服务端 MAX_SEND_BYTES 一致
const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
$$('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('#composeBtn').onclick = () => openCompose('new');

// ---------- 富文本:只保留邮件里常用的格式,其余标签拆掉、属性全部去掉 ----------
const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'A', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'BR', 'DIV', 'P', 'PRE', 'CODE', 'H1', 'H2', 'H3']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'IMG', 'SVG', 'MATH', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'VIDEO', 'AUDIO', 'CANVAS']);
function clean(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'); // 不执行脚本、不加载资源
  const walk = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 8) { c.remove(); continue; }
      if (c.nodeType !== 1) continue;
      if (DROP.has(c.tagName)) { c.remove(); continue; }
      walk(c);
      if (!KEEP.has(c.tagName)) { c.replaceWith(...c.childNodes); continue; }
      const href = c.tagName === 'A' ? c.getAttribute('href') || '' : '';
      for (const a of [...c.attributes]) c.removeAttribute(a.name);
      if (/^(https?:|mailto:)/i.test(href.trim())) c.setAttribute('href', href.trim());
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
// 纯文本版本:引用加 >,列表加符号,链接写出地址
function toText(root) {
  let out = '';
  const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { out += c.nodeValue.replace(/ /g, ' '); continue; }
      if (c.nodeType !== 1) continue;
      const tag = c.tagName;
      if (tag === 'BR') { out += '\n'; continue; }
      if (tag === 'BLOCKQUOTE') { nl(); out += toText(c).split('\n').map((l) => '> ' + l).join('\n') + '\n'; continue; }
      const block = /^(DIV|P|LI|UL|OL|H[1-6]|PRE)$/.test(tag);
      if (block) nl();
      if (tag === 'LI') out += c.parentNode.tagName === 'OL' ? [...c.parentNode.children].indexOf(c) + 1 + '. ' : '- ';
      walk(c);
      const href = tag === 'A' ? c.getAttribute('href') || '' : '';
      if (href && c.textContent.trim() !== href.replace(/^mailto:/, '')) out += ` <${href}>`;
      if (block) nl();
    }
  };
  walk(root);
  return out.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
}
const lines = (s) => String(s || '').split('\n').map((l) => `<div>${esc(l) || '<br>'}</div>`).join('');
const BLANK = '<div><br></div>';

// 工具栏
const FMT = ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList'];
function inQuote() {
  const s = getSelection();
  return s.rangeCount && ed.contains(s.anchorNode) ? (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('blockquote') : null;
}
function syncBar() {
  for (const b of $$('.fmt-bar [data-cmd]', cf)) {
    const c = b.dataset.cmd;
    let on = false;
    try { on = FMT.includes(c) ? document.queryCommandState(c) : c === 'quote' ? !!inQuote() : false; } catch { /* 部分浏览器不支持 */ }
    b.classList.toggle('on', on);
  }
}
$$('.fmt-bar [data-cmd]', cf).forEach((b) => {
  b.onmousedown = (e) => e.preventDefault(); // 不抢走正文里的选区
  b.onclick = () => {
    ed.focus();
    const c = b.dataset.cmd;
    if (c === 'link') return addLink();
    if (c === 'quote') document.execCommand('formatBlock', false, inQuote() ? 'div' : 'blockquote');
    else document.execCommand(c, false);
    syncBar();
  };
});
function addLink() {
  const sel = getSelection();
  const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  let url = prompt(t('链接地址'), 'https://');
  if (!url || /^https?:\/\/$/.test(url.trim())) return;
  url = url.trim();
  if (!/^(https?:|mailto:)/i.test(url)) url = EMAIL_RE.test(url) ? 'mailto:' + url : 'https://' + url;
  ed.focus();
  if (range) { sel.removeAllRanges(); sel.addRange(range); }
  if (range && !range.collapsed) document.execCommand('createLink', false, url);
  else document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url.replace(/^mailto:/, ''))}</a>&nbsp;`);
}
document.addEventListener('selectionchange', () => { if (dlg.open) syncBar(); });
try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch { /* 忽略 */ }
ed.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); addLink(); }
});
// 粘贴:图片当附件,格式清理后再插入
ed.addEventListener('paste', (e) => {
  const dt = e.clipboardData;
  if (!dt) return;
  const files = [...dt.files];
  e.preventDefault();
  if (files.length) { addFiles(files); return; }
  const html = dt.getData('text/html');
  if (html) document.execCommand('insertHTML', false, clean(html.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, '')));
  else document.execCommand('insertText', false, dt.getData('text/plain'));
});

// ---------- 收件人:输入后变成标签,按最近来往的地址补全 ----------
let contacts = [];
const fields = {};
const sug = document.createElement('div');
sug.className = 'suggest hidden';
sug.setAttribute('role', 'listbox');
let sugFor = null, sugIdx = 0, sugItems = [];

function parseAddrs(s) {
  const out = [];
  for (const part of String(s || '').split(/[,;，；\n]+/)) {
    const m = part.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    if (m) { out.push({ name: m[1].trim(), address: m[2].trim().toLowerCase() }); continue; }
    for (const w of part.split(/\s+/)) if (w.trim()) out.push({ name: '', address: w.trim().replace(/^<|>$/g, '').toLowerCase() });
  }
  return out;
}
function nameOf(a) { return a.name || contacts.find((c) => c.address === a.address)?.name || ''; }

function makeField(key) {
  const row = $(`.rcpt-row[data-field="${key}"]`, cf), box = $('.to-box', row);
  box.innerHTML = '<input class="rcpt-in" autocomplete="off" spellcheck="false">';
  const f = { key, row, box, input: box.lastElementChild, list: [] };
  fields[key] = f;
  box.onmousedown = (e) => { if (e.target === box) { e.preventDefault(); f.input.focus(); } };
  f.input.oninput = () => suggest(f);
  f.input.onfocus = () => suggest(f);
  f.input.onblur = () => { commit(f); hideSug(); };
  f.input.onkeydown = (e) => {
    const open = sugFor === f && sugItems.length;
    if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); sugIdx = (sugIdx + (e.key === 'ArrowDown' ? 1 : -1) + sugItems.length) % sugItems.length; drawSug(); return; }
    if (open && (e.key === 'Enter' || (e.key === 'Tab' && f.input.value))) { e.preventDefault(); pick(f, sugItems[sugIdx]); return; }
    if (open && e.key === 'Escape') { e.preventDefault(); hideSug(); return; }
    if (['Enter', ',', ';', '，', '；', ' '].includes(e.key) || (e.key === 'Tab' && f.input.value.trim())) {
      if (f.input.value.trim()) { e.preventDefault(); commit(f); suggest(f); } else if (e.key === 'Enter') e.preventDefault();
      return;
    }
    if (e.key === 'Backspace' && !f.input.value && f.list.length) { f.list.pop(); draw(f); suggest(f); }
  };
  f.input.onpaste = (e) => {
    const s = e.clipboardData?.getData('text/plain') || '';
    if (!/[,;，；\s]/.test(s.trim())) return;
    e.preventDefault(); f.input.value = s; commit(f);
  };
  return f;
}
function add(f, items) {
  for (const a of items) if (a.address && !f.list.some((x) => x.address === a.address)) f.list.push(a);
  draw(f);
}
function commit(f) {
  const v = f.input.value.trim();
  f.input.value = '';
  if (v) add(f, parseAddrs(v));
}
function draw(f) {
  $$('.rc', f.box).forEach((x) => x.remove());
  for (const [i, a] of f.list.entries()) {
    const n = nameOf(a), ok = EMAIL_RE.test(a.address);
    const el = document.createElement('span');
    el.className = 'rc' + (ok ? '' : ' bad');
    el.title = a.address;
    el.innerHTML = `<span>${esc(n || a.address)}</span><button type="button" tabindex="-1" aria-label="${t('移除')}">${icon('x')}</button>`;
    el.lastElementChild.onmousedown = (e) => e.preventDefault();
    el.lastElementChild.onclick = () => { f.list.splice(i, 1); draw(f); f.input.focus(); };
    el.ondblclick = () => { f.list.splice(i, 1); draw(f); f.input.value = a.address; f.input.focus(); };
    f.box.insertBefore(el, f.input);
  }
}
function setField(key, list) {
  const f = fields[key];
  f.list = []; f.input.value = '';
  add(f, list);
  f.row.classList.toggle('hidden', key !== 'to' && !f.list.length);
  syncCcLinks();
}
function showField(key) {
  fields[key].row.classList.remove('hidden');
  syncCcLinks();
  fields[key].input.focus();
}
function syncCcLinks() {
  for (const a of $$('[data-show]', cf)) a.classList.toggle('hidden', !fields[a.dataset.show].row.classList.contains('hidden'));
}
$$('[data-show]', cf).forEach((a) => {
  a.onmousedown = (e) => e.preventDefault();
  a.onclick = () => showField(a.dataset.show);
});

function suggest(f) {
  const q = f.input.value.trim().toLowerCase();
  if (!q) return hideSug();
  const taken = new Set(Object.values(fields).flatMap((x) => x.list.map((a) => a.address)));
  sugItems = contacts.filter((c) => !taken.has(c.address) && (c.address.includes(q) || c.name.toLowerCase().includes(q))).slice(0, 8);
  if (!sugItems.length) return hideSug();
  sugFor = f; sugIdx = 0;
  f.row.appendChild(sug);
  drawSug();
}
function drawSug() {
  sug.innerHTML = sugItems.map((c, i) => `<div class="sg ${i === sugIdx ? 'on' : ''}" role="option" data-i="${i}">${c.name ? `<strong>${esc(c.name)}</strong>` : ''}<span>${esc(c.address)}</span></div>`).join('');
  sug.classList.remove('hidden');
  $$('.sg', sug).forEach((el) => {
    el.onmousedown = (e) => { e.preventDefault(); pick(sugFor, sugItems[+el.dataset.i]); };
  });
}
function pick(f, c) {
  f.input.value = '';
  add(f, [{ name: c.name, address: c.address }]);
  hideSug();
  f.input.focus();
}
function hideSug() { sug.classList.add('hidden'); sugFor = null; sugItems = []; }
['to', 'cc', 'bcc'].forEach(makeField);

// ---------- 附件:列表展示、可移除,支持拖进来和粘贴图片 ----------
let files = [];
const total = () => files.reduce((n, f) => n + f.size, 0);
function addFiles(list) {
  for (const f of list) {
    if (total() + f.size > MAX_BYTES) { toast(t('附件总大小不能超过 20MB'), 'err'); break; }
    files.push(f);
  }
  drawFiles();
}
function drawFiles() {
  const box = $('#cmpAtts');
  box.classList.toggle('hidden', !files.length);
  box.innerHTML = files.map((f, i) => `<span class="ca" title="${esc(f.name)}">${icon('file', 'sm')}<span class="ca-name">${esc(f.name)}</span><span class="muted">${fmtSize(f.size)}</span><button type="button" class="icon-btn xs" data-rm="${i}" aria-label="${t('移除')}">${icon('x')}</button></span>`).join('');
  $$('[data-rm]', box).forEach((b) => (b.onclick = () => { files.splice(+b.dataset.rm, 1); drawFiles(); }));
}
$('#fileInput').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
let dragDepth = 0;
dlg.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; dlg.classList.add('dragging'); } });
dlg.addEventListener('dragleave', () => { if (dragDepth && !--dragDepth) dlg.classList.remove('dragging'); });
dlg.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
dlg.addEventListener('drop', (e) => {
  dragDepth = 0; dlg.classList.remove('dragging');
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault(); addFiles([...e.dataTransfer.files]);
});

// 转发时把原信附件一起带上
async function carryAttachments(m) {
  for (const a of m.attachments.filter((x) => !x.inline)) {
    if (total() + a.size > MAX_BYTES) { toast(t('原信附件过大，未全部带上'), 'err'); return; }
    try {
      const r = await fetch(`/api/messages/${m.id}/att/${a.i}`);
      if (!r.ok) throw new Error();
      files.push(new File([await r.blob()], a.filename || 'file', { type: a.type || 'application/octet-stream' }));
      drawFiles();
    } catch { toast(t('原信附件未能带上'), 'err'); return; }
  }
}

// ---------- 打开写信框 ----------
function plainOf(m) {
  let s = m.text;
  if (!s && m.html) { const d = new DOMParser().parseFromString(m.html, 'text/html'); d.querySelectorAll('script,style').forEach((x) => x.remove()); s = d.body.innerText || d.body.textContent; }
  return (s || '').replace(/\n{3,}/g, '\n\n').trim();
}
let snapshot = '';
const current = () => JSON.stringify([cf.subject.value, ed.innerHTML, files.length, ...['to', 'cc', 'bcc'].map((k) => fields[k].list.length + fields[k].input.value)]);

function openCompose(kind, m) {
  cf.reset(); $('#sendErr').textContent = '';
  cf.reply_to_id.value = ''; cf.draft_id.value = '';
  files = []; drawFiles(); hideSug();
  dlg.classList.remove('max'); setMaxIcon();
  const myBox = state.box || state.me.address;
  // 发件人：自己的地址、别名、临时地址；回复发到别名或临时地址的信时默认用那个地址
  const domains = state.me.domains || [];
  const gotAt = m && m.folder !== 'sent' && m.envelope_to && domains.includes(m.envelope_to.split('@')[1])
    && (state.me.is_admin || state.me.from.includes(m.envelope_to)) ? m.envelope_to : null;
  const draftFrom = kind === 'draft' && m.draft ? m.draft.from : null;
  const own = state.me.is_admin ? myBox : state.me.address;
  const fromOpts = [...new Set([draftFrom, gotAt, own, ...state.me.from].filter(Boolean))];
  $('#fromRow').classList.toggle('hidden', fromOpts.length < 2);
  $('#fromSel').innerHTML = fromOpts.map((a) => `<option>${esc(a)}</option>`).join('');
  $('#fromSel').value = draftFrom || (kind === 'forward' ? own : gotAt || own);
  $('#composeTitle').textContent = { new: '写信', reply: '回复', replyall: '全部回复', forward: '转发', draft: '编辑草稿' }[kind];
  const sig = state.me.signature ? BLANK + lines(state.me.signature) : '';
  let to = [], cc = [], bcc = [], body = BLANK + sig;
  if (kind === 'draft') {
    to = m.to; cc = m.cc; bcc = (m.draft && m.draft.bcc) || [];
    cf.subject.value = m.subject || '';
    body = m.draft && m.draft.html ? clean(m.draft.html) : lines(m.text || '');
    cf.reply_to_id.value = (m.draft && m.draft.reply_to_id) || '';
    cf.draft_id.value = m.id;
  } else if (m) {
    const subj = m.subject || '';
    const from = fmtAddr({ name: m.from_name, address: m.from_addr });
    if (kind === 'forward') {
      cf.subject.value = /^(fwd?|转发)\s*[:：]/i.test(subj) ? subj : 'Fwd: ' + subj;
      body = BLANK + sig + BLANK + `<div>---------- ${esc(t('转发的邮件'))} ----------</div>`
        + lines(`${t('发件人')}: ${from}\n${t('日期')}: ${fmtDate(m.date, true)}\n${t('主题')}: ${subj}\n${t('收件人')}: ${m.to.map(fmtAddr).join(', ')}`)
        + BLANK + lines(plainOf(m));
    } else {
      cf.subject.value = /^(re|回复)\s*[:：]/i.test(subj) ? subj : 'Re: ' + subj;
      to = m.folder === 'sent' ? m.to : [{ name: m.reply_to ? '' : m.from_name, address: m.reply_to || m.from_addr }];
      if (kind === 'replyall') {
        const mine = new Set([state.me.address, myBox, ...state.me.from]);
        const back = new Set(to.map((a) => a.address));
        cc = [...m.to, ...m.cc].filter((a) => !mine.has(a.address) && !back.has(a.address));
      }
      body = BLANK + sig + BLANK + `<div>${esc(t(`在 ${fmtDate(m.date, true)},${from} 写道:`))}</div><blockquote>${lines(plainOf(m))}</blockquote>`;
      cf.reply_to_id.value = m.id;
    }
  }
  const norm = (l) => l.map((a) => ({ name: a.name || '', address: String(a.address || '').toLowerCase() }));
  setField('to', norm(to)); setField('cc', norm(cc)); setField('bcc', norm(bcc));
  ed.innerHTML = body;
  dlg.showModal();
  if ((kind === 'forward' || kind === 'draft') && m.attachments.length) carryAttachments(m).then(() => { if (kind === 'draft') snapshot = current(); });
  if (fields.to.list.length) { ed.focus(); const r = document.createRange(); r.setStart(ed, 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); }
  else fields.to.input.focus();
  snapshot = current();
  api('/contacts').then((x) => { contacts = x.contacts || []; ['to', 'cc', 'bcc'].forEach((k) => draw(fields[k])); }).catch(() => {});
}

async function openDraft(id) {
  try { openCompose('draft', await api(`/messages/${id}`)); } catch (x) { toast(x.message, 'err'); }
}

// 关闭前确认:有改动才问
function tryClose() {
  if (current() !== snapshot && !confirm(t('放弃这封邮件？'))) return;
  dlg.close();
}
$('#cmpClose').onclick = tryClose;
dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (sugItems.length) return hideSug(); tryClose(); });
function setMaxIcon() {
  const b = $('#cmpMax'), on = dlg.classList.contains('max');
  b.innerHTML = icon(on ? 'minimize' : 'maximize');
  b.title = t(on ? '退出全屏' : '全屏');
}
$('#cmpMax').onclick = () => { dlg.classList.toggle('max'); setMaxIcon(); };
dlg.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); cf.requestSubmit(); }
});

// 表单数据:收件人、正文、附件
function formData() {
  ['to', 'cc', 'bcc'].forEach((k) => { commit(fields[k]); cf[k].value = fields[k].list.map((a) => a.address).join(', '); });
  const html = clean(ed.innerHTML);
  const box = document.createElement('div'); box.innerHTML = html;
  cf.text.value = toText(box);
  cf.html.value = cf.text.value.trim() ? html : '';
  const fd = new FormData(cf);
  for (const f of files) fd.append('files', f, f.name);
  return fd;
}

$('#draftBtn').onclick = async () => {
  try {
    const fd = formData();
    const r = await fetch('/api/drafts', { method: 'POST', body: fd, headers: { 'X-Mail': '1' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || '保存失败');
    cf.draft_id.value = j.id;
    snapshot = current();
    toast('草稿已保存');
    if (state.folder === 'drafts') loadList();
  } catch (x) { $('#sendErr').textContent = x.message; }
};

cf.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#sendErr');
  err.textContent = '';
  const fd = formData();
  const all = ['to', 'cc', 'bcc'].flatMap((k) => fields[k].list);
  if (!fields.to.list.length) { err.textContent = t('请填写收件人'); fields.to.input.focus(); return; }
  const bad = all.find((a) => !EMAIL_RE.test(a.address));
  if (bad) { err.textContent = t(`地址格式无效：${bad.address}`); return; }
  if (!cf.subject.value.trim() && !confirm(t('这封邮件没有主题，仍要发送吗？'))) return;
  const btn = $('#sendBtn'); btn.disabled = true; btn.lastElementChild.textContent = '发送中…';
  try {
    const r = await fetch('/api/send', { method: 'POST', body: fd, headers: { 'X-Mail': '1' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `发送失败 (${r.status})`);
    const miss = j.failed && j.failed.length;
    dlg.close(); toast(miss ? `已发送，以下地址未送达：${j.failed.join(', ')}` : '已发送', miss ? 'err' : undefined);
    if (state.folder === 'sent' || state.folder === 'drafts') loadList();
  } catch (x) { err.textContent = x.message; }
  finally { btn.disabled = false; btn.lastElementChild.textContent = '发送'; }
});

export { cf, dlg, openCompose, openDraft };
