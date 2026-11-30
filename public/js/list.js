// OneMail · 信件列表:自动收新信、筛选、批量选择、显示方式、星标
import { openDraft } from './compose.js';
import { $, $$, FOLDER_NAMES, api, avatar, brandName, copyText, esc, fmtDate, icon, state, toast, withBox } from './core.js';
import { notifyOn } from './notify.js';
import { closeReader, openMsg } from './reader.js';
import { closePage } from './ui.js';

setInterval(async () => {
  if (!state.me || $('#app').classList.contains('hidden')) return;
  const before = lastUnread;
  const c = await api(withBox('/counts')).catch(() => null);
  if (!c) return;
  const now = c.inbox || 0;
  if (before === null || now <= before) { lastUnread = now; return; }
  if (state.folder === 'inbox' && !state.q && state.items.length <= 50) await loadList();
  else loadCounts();
  if (document.hidden && notifyOn()) {
    const top = state.folder === 'inbox' ? state.items.find((m) => !m.seen) : null;
    const nt = new Notification(top ? (top.code ? `验证码 ${top.code}` : top.from_name || top.from_addr) : brandName(), {
      body: top ? top.subject || '(无主题)' : `${now - before} 封新邮件`, tag: 'onemail',
    });
    nt.onclick = () => { window.focus(); if (top) openMsg(top.id); nt.close(); };
  }
}, 30000);

// ---------- 列表 ----------
$$('#folders a').forEach((a) => (a.onclick = () => {
  state.folder = a.dataset.f; location.hash = state.folder; $('#app').classList.remove('menu');
  closePage(); closeReader(); loadList();
}));
let searchT;
// 搜索框先设为只读,点进去才可输入:避免浏览器把登录时保存的邮箱地址自动填进来,导致列表被悄悄筛选
const searchEl = $('#search');
const unlockSearch = () => searchEl.removeAttribute('readonly');
searchEl.addEventListener('pointerdown', unlockSearch);
searchEl.addEventListener('focus', unlockSearch);
searchEl.addEventListener('keydown', unlockSearch);
$('#search').addEventListener('input', (e) => { clearTimeout(searchT); searchT = setTimeout(() => { state.q = e.target.value.trim(); loadList(); }, 300); });
$('#refreshBtn').onclick = () => { loadList(); toast('已刷新'); };
$('#moreBtn').onclick = () => loadList(true);
// 菜单按钮：手机上滑出侧栏，电脑上收起或展开侧栏
$('#menuBtn').onclick = () => $('#app').classList.toggle(window.innerWidth <= 720 ? 'menu' : 'collapsed');
$('#scrim').onclick = () => $('#app').classList.remove('menu');
// 头像菜单
$('#meBtn').onclick = (e) => { e.stopPropagation(); $('#meMenu').classList.toggle('hidden'); };
document.addEventListener('click', (e) => { if (!e.target.closest('.me-wrap')) $('#meMenu').classList.add('hidden'); });

let lastUnread = null;
async function loadCounts() {
  const c = await api(withBox('/counts')).catch(() => ({}));
  lastUnread = c.inbox || 0;
  $('[data-c="inbox"]').textContent = c.inbox || '';
  document.title = c.inbox ? `(${c.inbox}) ${brandName()}` : brandName();
}

async function loadList(more) {
  $$('#folders a').forEach((a) => a.classList.toggle('on', a.dataset.f === state.folder));
  $('#folderTitle').textContent = FOLDER_NAMES[state.folder];
  const last = more && state.items[state.items.length - 1];
  const p = new URLSearchParams({ folder: state.folder });
  if (state.q) p.set('q', state.q);
  if (state.rcpt && state.folder !== 'sent' && state.folder !== 'drafts') p.set('rcpt', state.rcpt);
  if (last) p.set('before', last.date);
  try {
    const { items, total } = await api(withBox('/messages?' + p));
    state.items = more ? state.items.concat(items) : items;
    state.done = items.length < 50;
    if (!more) { state.total = total || 0; state.picked = new Set(); }
  } catch (x) { toast(x.message, 'err'); }
  $('#listTotal').textContent = state.total ? `共 ${state.total} 封` : '';
  renderList(); loadCounts(); if (!more) loadRecipients();
  // 按收件地址筛选时,列表顶部明确提示,一键取消
  const bar = $('#rcptBar');
  const on = state.rcpt && state.folder !== 'sent' && state.folder !== 'drafts';
  bar.classList.toggle('hidden', !on);
  if (on) {
    bar.innerHTML = `<span>仅显示发送至 <strong>${esc(state.rcpt)}</strong> 的邮件</span><button type="button" class="lnk" id="rcptClear">显示全部</button>`;
    $('#rcptClear').onclick = () => { state.rcpt = ''; closeReader(); loadList(); };
  }
}

// 收件地址筛选：这个邮箱收过两个以上地址的信时才显示
async function loadRecipients() {
  const sel = $('#rcptSel');
  if (state.folder === 'sent' || state.folder === 'drafts') { sel.classList.add('hidden'); return; }
  const { items } = await api(withBox('/recipients')).catch(() => ({ items: [] }));
  if (items.length < 2 && !state.rcpt) { sel.classList.add('hidden'); return; }
  sel.innerHTML = `<option value="">全部地址</option>` + items.map((x) =>
    `<option value="${esc(x.address)}">${esc(x.address)}${x.unread ? ` (${x.unread})` : ''}</option>`).join('');
  if (state.rcpt && !items.some((x) => x.address === state.rcpt)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(state.rcpt)}">${esc(state.rcpt)}</option>`);
  sel.value = state.rcpt; sel.classList.remove('hidden');
}
$('#rcptSel').onchange = (e) => { state.rcpt = e.target.value; closeReader(); loadList(); };

function renderList() {
  const el = $('#items');
  if (!state.items.length) {
    el.innerHTML = `<div class="empty">${icon(state.q ? 'search' : 'inbox')}<p>${state.q ? '未找到匹配的邮件' : '暂无邮件'}</p></div>`;
  } else {
    el.innerHTML = state.items.map((m) => {
      const sent = ['sent', 'drafts'].includes(m.folder) || ['sent', 'drafts'].includes(state.folder);
      const first = (m.to || [])[0] || {};
      const who = sent ? '发给 ' + (m.to || []).map((a) => a.name || a.address).join(', ') : m.from_name || m.from_addr;
      const av = sent ? avatar(first.name, first.address) : avatar(m.from_name, m.from_addr);
      const tag = m.envelope_to && m.envelope_to !== (state.box || state.me.address) && !sent ? `<span class="rcpt" title="发给 ${esc(m.envelope_to)}">${esc(m.envelope_to.split('@')[0])}</span>` : '';
      const on = state.picked.has(m.id);
      return `<div class="item ${m.seen ? '' : 'unread'} ${state.cur?.id === m.id ? 'sel' : ''} ${on ? 'picked' : ''}" data-id="${m.id}">
        <label class="pick-wrap" title="选择"><input type="checkbox" class="pick" data-pick ${on ? 'checked' : ''}></label>
        ${av}
        <div class="item-main">
          <div class="item-top"><span class="who">${esc(who)}</span><span class="when">${m.has_attach ? icon('clip', 'sm') : ''}${fmtDate(m.date)}</span></div>
          <div class="subj">${tag}${esc(m.subject || '(无主题)')}</div>
          ${m.code ? `<button type="button" class="code-chip" data-code="${esc(m.code)}" title="复制验证码">${icon('key', 'sm')}${esc(m.code)}</button>` : ''}
          <div class="snip">${esc(m.snippet)}</div>
        </div>
        ${state.folder === 'drafts' ? '' : `<button class="star-btn ${m.starred ? 'on' : ''}" data-star title="${m.starred ? '取消星标' : '加星标'}" aria-label="星标">${icon('star')}</button>`}</div>`;
    }).join('');
  }
  $('#moreBtn').classList.toggle('hidden', state.done);
  $$('.item', el).forEach((n) => (n.onclick = (e) => {
    // 点头像、勾选框:选择这封信;选择状态下点任意位置也是选择
    if (e.target.closest('.pick-wrap')) return;
    if (e.target.closest('.avatar') || state.picked.size) { togglePick(n.dataset.id); return; }
    state.folder === 'drafts' ? openDraft(n.dataset.id) : openMsg(n.dataset.id);
  }));
  $$('[data-pick]', el).forEach((b) => (b.onchange = () => togglePick(b.closest('.item').dataset.id)));
  updateBulk();
  $$('[data-star]', el).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); toggleStar(b.closest('.item').dataset.id); }));
  $$('[data-code]', el).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); copyText(b.dataset.code); }));
}

// ---------- 批量选择 ----------
state.picked = new Set();
function togglePick(id) {
  state.picked.has(id) ? state.picked.delete(id) : state.picked.add(id);
  renderList();
}
const BULK = {
  inbox: [['read', '标为已读'], ['unread', '标为未读'], ['star', '加星标'], ['trash', '删除']],
  trash: [['restore', '移回'], ['delete', '彻底删除', true]],
  drafts: [['delete', '删除', true]],
};
function updateBulk() {
  const n = state.picked.size, all = state.items.length;
  $('#app').classList.toggle('picking', n > 0);
  const pa = $('#pickAll');
  pa.checked = n > 0 && n === all; pa.indeterminate = n > 0 && n < all; pa.disabled = !all;
  const bar = $('#bulkBar');
  bar.classList.toggle('hidden', !n);
  if (!n) { bar.innerHTML = ''; return; }
  const acts = BULK[state.folder] || BULK.inbox;
  bar.innerHTML = `<span>已选 <strong>${n}</strong> 封</span>
    ${acts.map(([a, t, d]) => `<button type="button" class="tb ${d ? 'danger' : ''}" data-bulk="${a}">${t}</button>`).join('')}
    <span class="spacer"></span><button type="button" class="lnk" data-bulk="clear">取消选择</button>`;
  $$('[data-bulk]', bar).forEach((b) => (b.onclick = () => bulk(b.dataset.bulk)));
}
async function bulk(a) {
  if (a === 'clear') { state.picked.clear(); renderList(); return; }
  const ids = [...state.picked];
  if (a === 'delete' && !confirm(`永久删除 ${ids.length} 封邮件？删除后无法恢复。`)) return;
  try {
    await api('/messages/batch', { method: 'POST', json: { ids, action: a } });
    toast({ read: '已标为已读', unread: '已标为未读', star: '已加星标', trash: '已移到垃圾箱', restore: '已移回', delete: '已删除' }[a]);
    if (state.cur && ids.includes(state.cur.id) && ['trash', 'restore', 'delete'].includes(a)) closeReader();
    await loadList();
  } catch (x) { toast(x.message, 'err'); }
}
$('#pickAll').onchange = (e) => {
  state.picked = e.target.checked ? new Set(state.items.map((m) => m.id)) : new Set();
  renderList();
};

// ---------- 列表显示方式:三栏(列表 + 读信)/ 单行列表 ----------
const VIEW_KEY = 'om_view';
const isFlat = () => { try { return localStorage.getItem(VIEW_KEY) === 'flat'; } catch { return false; } };
function applyView() {
  const flat = isFlat();
  $('#app').classList.toggle('flat', flat);
  const b = $('#viewBtn');
  b.innerHTML = icon(flat ? 'cols' : 'rows');
  b.title = flat ? '切换为阅读窗格' : '切换为单行列表';
  b.setAttribute('aria-label', b.title);
}
$('#viewBtn').onclick = () => {
  try { localStorage.setItem(VIEW_KEY, isFlat() ? 'panes' : 'flat'); } catch {}
  closeReader(); applyView();
};
applyView();

// 列表里直接加星、取消星标，不用点开信
async function toggleStar(id) {
  const m = state.items.find((x) => String(x.id) === String(id));
  if (!m) return;
  const on = !m.starred;
  try { await api(`/messages/${m.id}`, { method: 'PATCH', json: { starred: on } }); } catch (x) { toast(x.message, 'err'); return; }
  m.starred = on ? 1 : 0;
  if (state.folder === 'starred' && !on) state.items = state.items.filter((x) => x !== m);
  renderList();
  if (state.cur && String(state.cur.id) === String(id)) {
    state.cur.starred = m.starred;
    const b = $('#reader [data-a="star"]');
    if (b) { b.classList.toggle('starred', on); b.title = on ? '取消星标' : '加星标'; }
  }
  toast(on ? '已加星标' : '已取消星标');
}

export { BULK, VIEW_KEY, applyView, bulk, isFlat, lastUnread, loadCounts, loadList, loadRecipients, renderList, searchEl, searchT, togglePick, toggleStar, unlockSearch, updateBulk };
