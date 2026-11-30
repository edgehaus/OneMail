// OneMail · 读信、附件
import { openCompose } from './compose.js';
import { $, $$, api, avatar, copyText, esc, fmtAddr, fmtDate, fmtSize, icon, state, toast } from './core.js';
import { isFlat, loadCounts, loadList, renderList } from './list.js';
import { head } from './ui.js';

// ---------- 读信 ----------
function closeReader() {
  state.cur = null; $('#app').classList.remove('reading');
  $('#reader').innerHTML = `<div class="empty">${icon('mailopen')}<p>选择一封邮件以查看</p></div>`;
}

async function openMsg(id, showImages = false) {
  let m;
  try { m = await api(`/messages/${id}`); } catch (x) { toast(x.message, 'err'); return; }
  state.cur = m;
  const it = state.items.find((x) => x.id === id); if (it) it.seen = 1;
  renderList(); loadCounts();
  $('#app').classList.add('reading');

  const atts = m.attachments.filter((a) => !(a.inline && a.cid && m.html.includes('cid:' + a.cid)));
  const hasRemote = /<img[^>]+src\s*=\s*["']?https?:/i.test(m.html) || /url\(\s*["']?https?:/i.test(m.html);
  const trash = m.folder === 'trash';
  $('#reader').innerHTML = `
    <div class="r-tools">
      <button class="icon-btn mobile-back" data-a="back" title="返回" aria-label="返回">${icon('back')}</button>
      <div class="tool-group">
        <button class="tb" data-a="reply" title="回复">${icon('reply')}<span>回复</span></button>
        <button class="tb" data-a="replyall" title="全部回复">${icon('replyall')}<span>全部回复</span></button>
        <button class="tb" data-a="forward" title="转发">${icon('forward')}<span>转发</span></button>
      </div>
      <span class="spacer"></span>
      <button class="icon-btn ${m.starred ? 'starred' : ''}" data-a="star" title="${m.starred ? '取消星标' : '加星标'}" aria-label="星标">${icon('star')}</button>
      <button class="icon-btn" data-a="unread" title="标为未读" aria-label="标为未读">${icon('unread')}</button>
      ${m.folder === 'sent' ? '' : `<a class="icon-btn" href="/api/messages/${m.id}/raw" title="下载原始邮件" aria-label="原始邮件">${icon('download')}</a>`}
      ${trash ? `<button class="icon-btn" data-a="restore" title="移回" aria-label="移回">${icon('restore')}</button><button class="icon-btn danger" data-a="destroy" title="彻底删除" aria-label="彻底删除">${icon('trash')}</button>` : `<button class="icon-btn" data-a="trash" title="删除" aria-label="删除">${icon('trash')}</button>`}
    </div>
    <div class="r-head">
      <h2>${esc(m.subject || '(无主题)')}</h2>
      <div class="r-from">
        ${avatar(m.from_name, m.from_addr)}
        <div class="r-meta">
          <div class="r-line"><strong>${esc(m.from_name || m.from_addr)}</strong>${m.from_name ? `<span class="muted">&lt;${esc(m.from_addr)}&gt;</span>` : ''}<span class="r-date">${fmtDate(m.date, true)}</span></div>
          <div>收件人：${esc(m.to.map(fmtAddr).join(', ') || m.envelope_to || '')}</div>
          ${m.cc.length ? `<div>抄送：${esc(m.cc.map(fmtAddr).join(', '))}</div>` : ''}
          ${m.envelope_to && !m.to.some((a) => a.address === m.envelope_to) ? `<div>投递到：<span class="rcpt">${esc(m.envelope_to)}</span></div>` : ''}
        </div>
      </div>
    </div>
    ${m.code ? `<div class="notice code-bar">${icon('key')}<span>验证码 <strong>${esc(m.code)}</strong></span><a data-a="copycode">复制</a></div>` : ''}
    ${m.html && hasRemote && !showImages ? `<div class="notice">${icon('imageoff')}<span>已挡住外部图片，它们可能用来追踪你是否读过这封信。</span><a data-a="images">显示图片</a></div>` : ''}
    <div class="r-body" id="rBody"></div>
    ${atts.length ? attList(m, atts) : ''}`;
  $('.mobile-back').style.display = window.innerWidth <= 1100 || isFlat() ? '' : 'none';

  const body = $('#rBody');
  if (m.html) {
    const ifr = document.createElement('iframe');
    // 不给 allow-scripts:信里的脚本一律不跑；allow-same-origin 只用来量高度
    ifr.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    ifr.setAttribute('referrerpolicy', 'no-referrer');
    let html = m.html;
    for (const a of m.attachments) if (a.cid) html = html.split('cid:' + a.cid).join(`${location.origin}/api/messages/${m.id}/att/${a.i}`);
    const img = showImages ? `${location.origin} data: https: http:` : `${location.origin} data:`;
    const csp = `default-src 'none'; img-src ${img}; style-src 'unsafe-inline'${showImages ? ' https:' : ''}; font-src data:${showImages ? ' https:' : ''}`;
    ifr.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank">
      <style>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;font-size:14px;color:#111;word-wrap:break-word}img{max-width:100%;height:auto}</style>${html}`;
    ifr.onload = () => {
      // 按正文实际高度:documentElement 的高度不会小于 iframe 本身,短邮件会留出大片空白
      const fit = () => { try { const d = ifr.contentDocument; ifr.style.height = Math.max(d.body.scrollHeight, d.body.getBoundingClientRect().height) + 24 + 'px'; } catch {} };
      fit(); setTimeout(fit, 400); setTimeout(fit, 1500);
    };
    body.appendChild(ifr);
  } else {
    const pre = document.createElement('pre'); pre.textContent = m.text || '(没有正文)'; body.appendChild(pre);
  }

  $$('[data-a]', $('#reader')).forEach((b) => (b.onclick = () => act(b.dataset.a)));
}

// 附件:按类型显示图标,图片显示缩略图并可预览
const FT = [[/^image\//, 'img'], [/pdf/, 'pdf'], [/word|document|rtf/, 'doc'], [/sheet|excel|csv/, 'xls'], [/presentation|powerpoint/, 'ppt'],
  [/zip|rar|7z|tar|gzip|compressed/, 'zip'], [/^audio\//, 'audio'], [/^video\//, 'video'], [/^text\/|json|xml/, 'txt']];
const EXT_FT = { pdf: 'pdf', doc: 'doc', docx: 'doc', xls: 'xls', xlsx: 'xls', csv: 'xls', ppt: 'ppt', pptx: 'ppt', zip: 'zip', rar: 'zip', '7z': 'zip',
  mp3: 'audio', wav: 'audio', m4a: 'audio', mp4: 'video', mov: 'video', txt: 'txt', md: 'txt', png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', webp: 'img' };
function fileKind(a) {
  const ext = (a.filename.split('.').pop() || '').toLowerCase();
  return EXT_FT[ext] || (FT.find(([re]) => re.test(a.type || '')) || [])[1] || 'other';
}
function attList(m, atts) {
  const total = atts.reduce((n, a) => n + (a.size || 0), 0);
  return `<div class="atts">
    <div class="atts-head">${icon('clip', 'sm')}<strong>附件</strong><span class="muted">${atts.length} 个 · ${fmtSize(total)}</span></div>
    <div class="att-list">${atts.map((a) => {
      const url = `/api/messages/${m.id}/att/${a.i}`;
      const kind = fileKind(a);
      const img = kind === 'img' && /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(a.type);
      const ext = (a.filename.includes('.') ? a.filename.split('.').pop() : kind).slice(0, 4).toUpperCase();
      return `<div class="att">
        ${img ? `<a class="att-ico thumb" href="${url}" target="_blank" rel="noopener" title="预览"><img src="${url}" alt="" loading="lazy"></a>` : `<span class="att-ico ft-${kind}">${esc(ext)}</span>`}
        <span class="att-name" title="${esc(a.filename)}">${esc(a.filename)}</span>
        <span class="muted att-size">${fmtSize(a.size)}</span>
        ${img ? `<a class="icon-btn xs" href="${url}" target="_blank" rel="noopener" title="预览" aria-label="预览">${icon('eye')}</a>` : ''}
        <a class="icon-btn xs" href="${url}?dl=1" title="下载" aria-label="下载">${icon('download')}</a>
      </div>`;
    }).join('')}</div>
  </div>`;
}

async function act(a) {
  const m = state.cur; if (!m) return;
  try {
    if (a === 'back') return closeReader();
    if (a === 'images') return openMsg(m.id, true);
    if (a === 'copycode') return copyText(m.code);
    if (a === 'reply' || a === 'replyall' || a === 'forward') return openCompose(a, m);
    if (a === 'star') { await api(`/messages/${m.id}`, { method: 'PATCH', json: { starred: !m.starred } }); toast(m.starred ? '已取消星标' : '已加星标'); await loadList(); return openMsg(m.id); }
    if (a === 'unread') { await api(`/messages/${m.id}`, { method: 'PATCH', json: { seen: false } }); closeReader(); return loadList(); }
    if (a === 'trash') { await api(`/messages/${m.id}`, { method: 'PATCH', json: { folder: 'trash' } }); toast('已移到垃圾箱'); }
    if (a === 'restore') { await api(`/messages/${m.id}`, { method: 'PATCH', json: { folder: 'restore' } }); toast('已移回'); }
    if (a === 'destroy') { if (!confirm('永久删除后无法恢复。确认删除？')) return; await api(`/messages/${m.id}`, { method: 'DELETE' }); toast('已删除'); }
    closeReader(); loadList();
  } catch (x) { toast(x.message, 'err'); }
}

export { EXT_FT, FT, act, attList, closeReader, fileKind, openMsg };
