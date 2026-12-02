// OneMail · 页面框架和通用组件:标签页、表格、筛选、弹窗、开关面板
import { PAGES } from './app.js';
import { cf } from './compose.js';
import { $, $$, icon, page, state, toast } from './core.js';
import { searchEl } from './list.js';

function closePage() {
  $('#app').classList.remove('paging');
  page.classList.add('hidden'); page.innerHTML = '';
  $$('[data-p]').forEach((a) => a.classList.remove('on'));
}

async function openPage(name) {
  if (name === 'settings/temp' || name === 'admin/temps') name = 'temp';
  if (name === 'admin/addresses') name = 'admin/overview';
  if (name === 'settings/storage') name = 'admin/system';
  // 管理中心合并后的旧地址
  name = { 'admin/receive': 'admin/inbound', 'admin/forward': 'admin/inbound', 'admin/brand': 'admin/system', 'admin/storage': 'admin/system', 'admin/imap': 'admin/system' }[name] || name;
  const [base, tab] = name.split('/');
  if (!PAGES[base]) return;
  $('#app').classList.add('paging'); $('#app').classList.remove('menu', 'reading');
  page.classList.remove('hidden');
  $$('#folders a').forEach((a) => a.classList.remove('on'));
  $$('[data-p]').forEach((a) => a.classList.toggle('on', a.dataset.p === base));
  if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
  try { await PAGES[base](tab); } catch (x) { toast(x.message, 'err'); }
}
$$('[data-p]').forEach((a) => (a.onclick = () => openPage(a.dataset.p)));
// 侧栏收起时悬停显示名称
$$('.side nav a, #composeBtn').forEach((a) => { const t = $('span', a)?.textContent.trim(); if (t) { a.dataset.tip = t; a.setAttribute('aria-label', t); } });

// 页面骨架:标题行(右边放这一页的操作) + 下面一块块白色内容
function head(title, desc, right = '') {
  return `<header class="pg-head">
    <div class="page-title"><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div><div class="pg-actions" id="pgActions">${right}</div></header>`;
}
const searchBox = (id, ph) => `<div class="search">${icon('search')}<input id="${id}" type="search" placeholder="${ph}"></div>`;
// 筛选栏:左边快速筛选,右边排序
function filterBar(chips, sorts) {
  return `<div class="blk fbar">
    ${chips.map(([k, t, n], i) => `<button type="button" class="fchip ${i ? '' : 'on'}" data-f="${k}">${t} ${n}</button>`).join('')}
    <span class="spacer"></span>
    ${sorts ? `<select class="sort-sel" id="sortSel">${sorts.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>` : ''}
  </div>`;
}
// 行操作:main 是露在外面的主操作(蓝字);items 收进「⋯」菜单:[label, icon, attrs, danger]
// 表格最后两列:「操作」列放主操作(蓝字),旁边单独一列只放「⋯」
function rowCols(main, items) {
  return `<td class="op">${main}</td><td class="acts">${rowActs('', items)}</td>`;
}
function rowActs(main, items) {
  const list = items.filter(Boolean);
  const safe = list.filter((x) => !x[3]), danger = list.filter((x) => x[3]);
  const btn = ([label, ic, attrs, bad]) => `<button type="button" class="menu-item ${bad ? 'danger' : ''}" ${attrs}>${icon(ic)}<span>${label}</span></button>`;
  return `<div class="row-acts">${main}${list.length ? `<div class="row-menu">
    <button type="button" class="icon-btn sm-btn" data-menu title="更多操作" aria-label="更多操作" aria-haspopup="true">${icon('more')}</button>
    <div class="menu hidden" role="menu">${safe.map(btn).join('')}${safe.length && danger.length ? '<div class="menu-sep"></div>' : ''}${danger.map(btn).join('')}</div>
  </div>` : ''}</div>`;
}
// 菜单:点「⋯」打开(固定定位,不会被表格裁掉),点菜单项或别处关闭
function closeMenus() { $$('.menu:not(.hidden)').forEach((m) => m.classList.add('hidden')); }
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-menu]');
  if (t) {
    const m = t.nextElementSibling;
    const open = m.classList.contains('hidden');
    closeMenus();
    if (open) {
      m.classList.remove('hidden');
      const r = t.getBoundingClientRect(), h = m.offsetHeight, w = m.offsetWidth;
      // 对准「⋯」按钮的中心弹出,靠近屏幕边缘时往里收
      m.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2))}px`;
      m.style.top = `${r.bottom + 4 + h > innerHeight - 8 ? r.top - h - 4 : r.bottom + 4}px`;
    }
    e.stopPropagation();
    return;
  }
  if (e.target.closest('.menu-item') || !e.target.closest('.menu')) closeMenus();
});
window.addEventListener('scroll', closeMenus, true);
// 整行可点:点行等于点菜单里的第一项(复制、开关、菜单本身除外)
document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-row]');
  if (!tr || e.target.closest('button, a, input, label, .menu')) return;
  (tr.querySelector('td.op .lnk') || tr.querySelector('.menu .menu-item'))?.click();
});
window.addEventListener('resize', closeMenus);

const tblFoot = (n, unit) => `<div class="tbl-foot">共 <span data-total>${n}</span> ${unit}</div>`;
// 行上带 data-st(状态标签,空格分开)、data-q(搜索文字)、data-s1/s2/s3(排序值)
function wireList(tbody, { searchEl, sortEl, pageSize = 0 } = {}) {
  if (!tbody) return;
  const rows = () => [...tbody.children];
  let limit = pageSize;
  const table = tbody.closest('table');
  let moreBtn = null;
  if (pageSize) {
    moreBtn = document.createElement('button');
    moreBtn.type = 'button'; moreBtn.className = 'more hidden';
    moreBtn.onclick = () => { limit += pageSize; apply(); };
    table.closest('.table-wrap').after(moreBtn);
  }
  const apply = () => {
    const f = $('.fchip.on', page)?.dataset.f || 'all';
    const q = (searchEl?.value || '').trim().toLowerCase();
    let n = 0;
    rows().forEach((tr) => {
      const ok = (f === 'all' || (tr.dataset.st || '').split(' ').includes(f)) && (!q || (tr.dataset.q || '').includes(q));
      if (ok) n++;
      tr.style.display = ok && (!limit || n <= limit) ? '' : 'none';
    });
    const c = $('[data-total]', page);
    if (c) c.textContent = n;
    if (moreBtn) { moreBtn.classList.toggle('hidden', !limit || n <= limit); moreBtn.textContent = `显示更多（还有 ${n - limit} 个）`; }
  };
  // 点表头排序:再点一次反向
  $$('th[data-sort]', table).forEach((th) => (th.onclick = () => {
    if (!sortEl) return;
    const [k, d] = th.dataset.sort.split(':');
    const cur = sortEl.value.split(':');
    const dir = cur[0] === k ? (cur[1] === 'desc' ? 'asc' : 'desc') : d;
    if (![...sortEl.options].some((o) => o.value === `${k}:${dir}`)) sortEl.add(new Option(sortEl.selectedOptions[0]?.text || '', `${k}:${dir}`));
    sortEl.value = `${k}:${dir}`;
    sort();
  }));
  const sort = () => {
    if (!sortEl) return;
    const [k, dir] = sortEl.value.split(':');
    $$('th[data-sort]', table).forEach((th) => th.classList.toggle('sorted', th.dataset.sort.startsWith(k + ':')));
    $$('th[data-sort]', table).forEach((th) => th.dataset.dir = th.dataset.sort.startsWith(k + ':') ? dir : '');
    rows().sort((a, b) => {
      const x = a.dataset['s' + k] ?? '', y = b.dataset['s' + k] ?? '';
      const c = x !== '' && y !== '' && !isNaN(x) && !isNaN(y) ? Number(x) - Number(y) : String(x).localeCompare(String(y));
      return dir === 'desc' ? -c : c;
    }).forEach((tr) => tbody.appendChild(tr));
    apply();
  };
  $$('.fchip', page).forEach((b) => (b.onclick = () => { $$('.fchip', page).forEach((x) => x.classList.toggle('on', x === b)); apply(); }));
  if (searchEl) searchEl.oninput = apply;
  if (sortEl) sortEl.onchange = sort;
  sort();
}
function wire(root = page) {
  $('#meMenu').classList.add('hidden');
}

// 通用编辑弹窗：fields 是表单 HTML,onSave(FormData) 抛错时显示在弹窗里
function editDialog(title, fields, onSave, saveText = '保存') {
  const d = $('#editDlg');
  $('#editTitle').textContent = title;
  $('#editBody').innerHTML = fields;
  $('#editErr').textContent = '';
  $('#editForm button[type=submit]').textContent = saveText;
  $('#editForm').onsubmit = async (e) => {
    e.preventDefault();
    $('#editErr').textContent = '';
    try { await onSave(new FormData(e.target), e.target); d.close(); } catch (x) { $('#editErr').textContent = x.message; }
  };
  d.showModal();
  const first = $('input:not([type=hidden]):not([type=checkbox]), textarea', $('#editBody'));
  if (first) first.focus();
}

// 两种转发方式：cf 原样转发(要在 Cloudflare 验证目标邮箱);send 通过 Resend 重新发出(免验证)
function fwdModeField(mode = 'cf', name = 'fwd_mode') {
  const can = state.me.can_resend;
  return `<div class="field"><span class="field-title">转发方式</span>
    <div class="choice">
      <label class="radio-card"><input type="radio" name="${name}" value="cf" ${mode !== 'send' ? 'checked' : ''}>
        <span><strong>直接转发</strong><span class="muted sm">原样转发，目标邮箱首次使用需点击验证邮件</span></span></label>
      <label class="radio-card ${can ? '' : 'off'}"><input type="radio" name="${name}" value="send" ${mode === 'send' ? 'checked' : ''} ${can ? '' : 'disabled'}>
        <span><strong>经发信服务转发</strong><span class="muted sm">${can ? '经 Resend 重新投递，无需验证，计入发信配额' : '需先启用发信服务'}</span></span></label>
    </div></div>`;
}

// 表单里的开关字段:关着只显示标题和说明;off = 未配置,开关置灰不可用
function swField({ name, title, desc, on, off = false, body }) {
  return `<div class="sw-field ${off ? 'off' : ''}">
    <div class="sw-line"><div><strong>${title}</strong><span class="muted sm">${desc}</span></div>
      <label class="switch" title="${off ? '暂不可用' : title}"><input type="checkbox" name="${name}" data-sw ${on && !off ? 'checked' : ''} ${off ? 'disabled' : ''}><span class="track"></span></label></div>
    <div class="sw-body ${on && !off ? '' : 'hidden'}">${body}</div>
  </div>`;
}

// 开关块:右上角一个开关;关着只显示标题和一句说明,打开才展开配置
// summary:已开启时显示的一行状态;有它时表单收起,点「edit」才展开。row:作为面板里的一行
function togglePanel({ id, title, desc, on, body, tag = 'section', attrs = '', locked = false, summary = '', edit = '修改', row = false }) {
  const folded = on && summary;
  return `<${tag} class="${row ? 'trow' : 'panel tpanel'}" id="${id}" ${attrs}>
    <div class="t-head"><div class="t-title"><h2>${title}</h2><p class="hint">${folded ? summary : desc}</p></div>
      <div class="t-ctl">${folded && body && !locked ? `<button type="button" class="lnk" data-edit>${edit}</button>` : ''}
      <label class="switch" title="${locked ? '这里不能关闭' : on ? '关闭' : '打开'}"><input type="checkbox" data-toggle ${on ? 'checked' : ''} ${locked ? 'disabled' : ''}><span class="track"></span></label></div></div>
    <div class="t-body ${on && body && !folded ? '' : 'hidden'}">${body}</div>
  </${tag}>`;
}
// active:现在是不是已经开通;off():关闭(确认 + 保存),做了就返回 true
function wireToggle(panel, { active, off } = {}) {
  if (!panel) return;
  const cb = $('[data-toggle]', panel), bd = $('.t-body', panel), ed = $('[data-edit]', panel);
  const focus = () => $('input:not([type=checkbox]):not([type=radio]):not([disabled]), textarea', bd)?.focus();
  if (ed) {
    ed.onclick = () => {
      bd.classList.remove('hidden'); ed.classList.add('hidden');
      const acts = $('.actions', bd);
      if (acts && !$('[data-fold]', acts)) {
        const c = document.createElement('button');
        c.type = 'button'; c.dataset.fold = ''; c.textContent = '取消';
        c.onclick = () => { bd.classList.add('hidden'); ed.classList.remove('hidden'); };
        acts.appendChild(c);
      }
      focus();
    };
  }
  cb.onchange = async () => {
    if (cb.checked) { if (bd.innerHTML.trim()) bd.classList.remove('hidden'); focus(); return; }
    if (!active) { bd.classList.add('hidden'); return; }
    if (!off || !(await off())) cb.checked = true;
  };
}

export { closeMenus, closePage, editDialog, filterBar, fwdModeField, head, openPage, rowActs, rowCols, searchBox, swField, tblFoot, togglePanel, wire, wireList, wireToggle };
