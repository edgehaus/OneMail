// OneMail · 入口:页面路由、启动
import { startI18n, setLang } from './i18n.js';
import { pageAdmin } from './admin.js';
import { boot } from './auth.js';
import { $$, api, applyBrand, fillIcons, state } from './core.js';
import { openMsg } from './reader.js';
import { pageSettings } from './settings.js';
import { pageTemp } from './temp.js';
import { closePage, openPage } from './ui.js';

const PAGES = { temp: pageTemp, settings: pageSettings, admin: pageAdmin };
window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (state.me && (h === 'temp' || h.startsWith('settings') || h.startsWith('admin'))) openPage(h);
  else if (state.me && h.startsWith('msg/')) { closePage(); openMsg(h.slice(4)); }
});

fillIcons();
startI18n();
$$('[data-lang]').forEach((a) => (a.onclick = () => setLang(a.dataset.lang)));
api('/brand').then(applyBrand).catch(() => {}).finally(boot);


export { PAGES };
