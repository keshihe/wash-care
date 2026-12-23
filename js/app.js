import { CONFIG } from './config.js?v=20261223-2';
import { store, isDemo } from './store.js?v=20261223-2';
import {
  daysSince, recoveryStage, reviewWindow, packageRemaining,
  photoSlots, comparableSlots, generateTodos, fmtDate, addDays, checkinStreak, shopStats,
} from './logic.js?v=20261223-2';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = null;          // 当前加载的状态
let ME = null;         // 客户模式下的本人
let TOKEN = null;
let TAB = 'home';
let SHOP_TAB = 'todos';
let TODO_FILTER = 'all';
let COMPARE = { a: 0, b: 1 };
let REPLY_TO = null;   // 店家回复目标 customerId
let LAST_LINK = null;  // 刚建档生成的链接
let SHOW_FUTURE = false;
let CUSTOMER_QUERY = '';
let CUSTOMER_FILTER = 'all';
let LAST_CUSTOMER = null;
let PARAM_FOR = null;
let PRIVACY_BAR = false;
let PRIVACY_Y = 50;
let camStream = null;
window.__setPrivacy = (on, y) => { if (on !== null) PRIVACY_BAR = on; if (y !== null) PRIVACY_Y = y; };

/* ================= 添加到桌面（PWA） ================= */
const CUSTOMER_TOKEN_KEY = 'washcare_customer_token';
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (ME) renderCustomer();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  toast('已添加到桌面，以后点图标就能进');
  if (ME) renderCustomer();
});
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isWeChat = () => /MicroMessenger/i.test(navigator.userAgent);
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);
function installCardHTML() {
  if (isStandalone()) return '';
  let guide;
  if (isWeChat()) guide = '先点右上角「…」→「在浏览器打开」，再按浏览器里的提示添加到桌面。';
  else if (isIOS()) guide = '点浏览器底部「分享」按钮 →「添加到主屏幕」，桌面上就会多一个「洗后陪伴」图标。添加后第一次打开时，把店里发的专属链接粘贴进去一次，以后点图标直接进你的页面。';
  else if (isAndroid()) guide = '点浏览器菜单「⋮」→「安装应用」或「添加到主屏幕」，桌面上就会多一个「洗后陪伴」图标，以后点图标直接进你的页面。';
  else guide = '点浏览器地址栏右侧的安装图标，或在浏览器菜单里选「安装应用 / 添加到桌面」。';
  return `<div class="card install-card"><h2>📱 添加到手机桌面</h2>
    <p class="muted">像 App 一样打开，不用每次翻微信找链接，也不用下载安装包。</p>
    ${deferredInstallPrompt ? '<button class="primary" style="width:100%" onclick="window.__installApp()">添加到桌面</button>' : `<p class="muted" style="margin:0">${guide}</p>`}
    </div>`;
}
window.__installApp = async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice.catch(() => null);
  if (choice && choice.outcome === 'accepted') toast('正在添加到桌面…');
  deferredInstallPrompt = null;
  if (ME) renderCustomer();
};
function savedCustomerToken() {
  try { return localStorage.getItem(CUSTOMER_TOKEN_KEY); } catch { return null; }
}
function rememberCustomerToken(token) {
  try { localStorage.setItem(CUSTOMER_TOKEN_KEY, token); } catch { /* 隐私模式下忽略 */ }
}
window.__forgetDevice = () => {
  try { localStorage.removeItem(CUSTOMER_TOKEN_KEY); } catch { /* 忽略 */ }
  location.href = location.pathname;
};
window.__enterByLink = () => {
  const raw = document.getElementById('enter-link').value.trim();
  if (!raw) return toast('先粘贴店里发的专属链接');
  let token = raw;
  try {
    const u = new URL(raw);
    token = u.searchParams.get('c') || '';
  } catch { /* 不是完整链接时按 token 本身处理 */ }
  if (!token) return toast('这个链接里没有客户信息，请复制完整链接再试');
  location.href = `${location.pathname}?c=${encodeURIComponent(token)}`;
};

function toast(t) {
  const el = document.getElementById('toast');
  el.textContent = t; el.style.display = 'block';
  clearTimeout(el._t); el._t = setTimeout(() => (el.style.display = 'none'), 2600);
}
function header(sub) {
  return `<header><div class="brand">${esc(CONFIG.shopName)}<small>${esc(sub)}</small></div>
    ${isDemo ? '<span class="mode-tag">演示模式</span>' : ''}</header>`;
}
const mySessions = () => S.sessions.filter((s) => s.customerId === ME.id).sort((a, b) => a.index - b.index);
const lastSession = () => mySessions().slice(-1)[0];
const myConsent = () => S.consents.find((c) => c.customerId === ME.id) || {};
const patternOpacity = (i) => Math.max(0.1, 0.88 - i * 0.24);
function thumbHTML(sessionIndex, photo) {
  if (photo && photo.dataUrl) return `<img src="${photo.dataUrl}" alt="">`;
  return `<span style="color:#33415e;opacity:${patternOpacity(sessionIndex)}">✿</span>`;
}
async function compressImage(file, maxSize = 1200, quality = 0.82) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  return canvas.toDataURL('image/jpeg', quality);
}


/* ================= v2 工具：欢迎语 / 日历 / 对比图 / 导出 ================= */
const customerLink = (token) => `${location.origin}${location.pathname}?c=${token}`;
function welcomeText(name, token) {
  return `${name}你好，我是栩刺青。这是你的洗后陪伴专属页面，护理提醒、恢复照片对比、预约下一次都在里面，不用下载：\n${customerLink(token)}\n打开后可以添加到手机桌面，以后点图标直接进。恢复中拿不准的，在页面里问师傅就行。`;
}
window.__copyWelcomeById = (id) => {
  const c = S.customers.find((x) => x.id === id);
  if (c) window.__copyText(welcomeText(c.name, c.token));
};
window.__copyLastWelcome = () => { if (LAST_CUSTOMER) window.__copyText(welcomeText(LAST_CUSTOMER.name, LAST_CUSTOMER.token)); };
window.__downloadICS = (date, time, title) => {
  const dt = `${date.replaceAll('-', '')}T${time.replace(':', '')}00`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//xuciqing//wash-care//CN', 'BEGIN:VEVENT',
    `UID:${Date.now()}@wash-care`, `DTSTART:${dt}`, `SUMMARY:${title}`,
    `DESCRIPTION:栩刺青 · 洗后陪伴 ${location.origin}${location.pathname}`, 'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:明天记得', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = '栩刺青提醒.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已生成日历提醒，打开文件添加到手机日历');
};
window.__shareCompare = async () => {
  toast('正在生成对比图…');
  try {
    const imgs = await loadCompareImages();
    if (!imgs) return;
    const [ia, ib] = imgs;
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
    const ctx = cv.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
    grad.addColorStop(0, '#ffe9df'); grad.addColorStop(1, '#e2f5ea');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = '#3d3831'; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('栩刺青 · 洗后陪伴', 540, 105);
    ctx.font = '34px sans-serif'; ctx.fillStyle = '#93897c';
    ctx.fillText('按次记录恢复变化', 540, 160);
    const drawCover = (img, x, y, w, h) => {
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale; const dh = img.height * scale;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore();
    };
    drawCover(ia, 60, 210, 465, 880); drawCover(ib, 555, 210, 465, 880);
    drawPrivacyBar(ctx, 60, 210, 465, 880); drawPrivacyBar(ctx, 555, 210, 465, 880);
    ctx.font = 'bold 38px sans-serif'; ctx.fillStyle = '#3d3831';
    ctx.fillText(COMPARE.a === 0 ? '清洗前' : `第${COMPARE.a}次恢复后`, 292, 1160);
    ctx.fillText(COMPARE.b === 0 ? '清洗前' : `第${COMPARE.b}次恢复后`, 787, 1160);
    ctx.font = '30px sans-serif'; ctx.fillStyle = '#93897c';
    ctx.fillText('南京 · 栩刺青洗纹身 ｜ 效果因人而异', 540, 1260);
    const link = document.createElement('a');
    link.download = '洗后陪伴对比图.png'; link.href = cv.toDataURL('image/png'); link.click();
    toast('对比图已生成');
  } catch { toast('生成失败，换个浏览器再试'); }
};
window.__exportCSV = () => {
  const escCsv = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const rows = [['称呼', '手机/微信', '部位', '纹身描述', '难度', '预计次数', '已洗次数', '套餐剩余', '尾款', '来源', '客户链接']];
  for (const c of S.customers) {
    const done = S.sessions.filter((x) => x.customerId === c.id).length;
    rows.push([c.name, c.phone || '', c.tattooPart || '', c.tattooDesc || '', c.difficulty || '',
      `${c.estSessionsMin}-${c.estSessionsMax}`, done, packageRemaining(c, S.sessions), c.balanceDue || 0, c.source || '', customerLink(c.token || '')]);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(escCsv).join(',')).join('\n')], { type: 'text/csv' }));
  a.download = `洗后陪伴客户-${fmtDate(new Date())}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('客户名单已导出');
};
const REPLY_TEMPLATES = [
  '恢复看着正常，继续按页面清单护理，有变化再拍照发我。',
  '麻烦在光线好的地方同角度拍一张清晰照片发我，我看完回复你。',
  '已经到复诊窗口了，你在页面里选个时间预约，我确认后通知你。',
  '先不要自己处理，拍张清晰照片发我，并告诉我从什么时候开始的。',
];
window.__fillReply = (i) => { document.getElementById('reply-text').value = REPLY_TEMPLATES[i]; };


/* ================= v3：清洗参数 / 同角度相机 / 动态对比 ================= */
function parseParams(note) {
  try { const o = JSON.parse(note || ''); return o && typeof o === 'object' ? o : null; } catch { return null; }
}
function paramsText(note) {
  const o = parseParams(note);
  if (!o) return note || '';
  return [o.device, o.wavelength && `${o.wavelength}nm`, o.fluence && `${o.fluence}J/cm²`,
    o.spot && `光斑${o.spot}mm`, o.passes && `${o.passes}遍`, o.remark].filter(Boolean).join(' · ');
}
window.__toggleParams = (id) => { PARAM_FOR = PARAM_FOR === id ? null : id; renderShop(); };
window.__saveSessionParams = async (customerId) => {
  const val = (id) => document.getElementById(id).value.trim();
  const params = { device: val('pm-device'), wavelength: val('pm-wave'), fluence: val('pm-fluence'),
    spot: val('pm-spot'), passes: val('pm-passes'), remark: val('pm-remark') };
  if (!confirm('确认把今天记为该客户的新一次清洗，并保存这组参数？')) return;
  try {
    await store.addSession(customerId, fmtDate(new Date()), JSON.stringify(params));
    PARAM_FOR = null;
    S = await store.loadShop(); toast('已记录本次清洗和参数'); renderShop();
  } catch (e) { toast('保存失败：' + (e.message || e)); }
};
function paramPanel(c) {
  const ss = S.sessions.filter((x) => x.customerId === c.id).sort((a, b) => b.index - a.index);
  const last = parseParams(ss[0]?.note) || {};
  const sel = (id, options, cur) => `<select id="${id}">${options.map((o) =>
    `<option ${String(cur || '') === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  return `<div class="param-panel"><h3>记录今日清洗 · 参数（客户看不到）</h3>
    <div class="grid2"><div><label class="f">设备</label>${sel('pm-device', ['皮秒', '调Q', '其他'], last.device)}</div>
    <div><label class="f">波长</label>${sel('pm-wave', ['1064', '532', '755', '694', '其他'], last.wavelength)}</div></div>
    <div class="grid2"><div><label class="f">能量 J/cm²</label><input type="number" step="0.1" id="pm-fluence" value="${esc(last.fluence || '')}" placeholder="如 2.5"></div>
    <div><label class="f">光斑 mm</label><input type="number" step="0.5" id="pm-spot" value="${esc(last.spot || '')}" placeholder="如 4"></div></div>
    <div class="grid2"><div><label class="f">遍数</label><input type="number" id="pm-passes" value="${esc(last.passes || '1')}"></div>
    <div><label class="f">备注</label><input type="text" id="pm-remark" placeholder="皮肤反应等"></div></div>
    <div style="height:12px"></div>
    <button class="primary" style="width:100%" onclick="window.__saveSessionParams('${c.id}')">保存参数并记录今日清洗</button>
    <p class="muted" style="margin:8px 0 0">已按上次参数预填，改完再保存。下次打开自动带出这组。</p></div>`;
}
window.__openCamera = async () => {
  const modal = document.getElementById('camera-modal');
  const video = document.getElementById('cam-video');
  const ghost = document.getElementById('cam-ghost');
  const baseline = S.photos.filter((x) => x.customerId === ME.id && x.dataUrl)
    .sort((a, b) => a.sessionIndex - b.sessionIndex)[0];
  if (baseline) { ghost.src = baseline.dataUrl; ghost.style.display = 'block'; }
  else ghost.style.display = 'none';
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    video.srcObject = camStream;
    modal.style.display = 'flex';
  } catch { toast('相机打不开，请允许相机权限，或用下面选照片上传'); }
};
window.__closeCamera = () => {
  if (camStream) camStream.getTracks().forEach((t) => t.stop());
  camStream = null;
  document.getElementById('camera-modal').style.display = 'none';
};
window.__ghostOpacity = (v) => { document.getElementById('cam-ghost').style.opacity = v / 100; };
window.__capturePhoto = async () => {
  const video = document.getElementById('cam-video');
  const slot = Number(document.getElementById('ph-slot').value);
  const scale = Math.min(1, 1200 / Math.max(video.videoWidth, video.videoHeight));
  const cv = document.createElement('canvas');
  cv.width = Math.round(video.videoWidth * scale); cv.height = Math.round(video.videoHeight * scale);
  cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
  window.__closeCamera();
  toast('正在存档…');
  try {
    await store.addPhoto(ME.id, slot, cv.toDataURL('image/jpeg', 0.85));
    S = await store.loadCustomer(TOKEN);
    toast('已存档到' + (slot === 0 ? '清洗前' : `第${slot}次恢复后`)); renderCustomer();
  } catch (e) { toast(e.message || '存档失败'); }
};
async function loadCompareImages() {
  const photoOf = (i) => S.photos.find((x) => x.customerId === ME.id && x.sessionIndex === i);
  const a = photoOf(COMPARE.a); const b = photoOf(COMPARE.b);
  if (!a?.dataUrl || !b?.dataUrl) { toast('这两张还没有真实照片，上传后才能生成'); return null; }
  const load = (src) => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return Promise.all([load(a.dataUrl), load(b.dataUrl)]);
}
function drawPrivacyBar(ctx, x, y, w, h) {
  if (!PRIVACY_BAR) return;
  ctx.fillStyle = 'rgba(20,18,16,0.92)';
  const barY = y + (h * PRIVACY_Y) / 100 - 45;
  ctx.beginPath(); ctx.roundRect(x + 24, barY, w - 48, 90, 18); ctx.fill();
}
window.__shareCompareVideo = async () => {
  if (!window.MediaRecorder) return toast('这个浏览器不支持生成视频，请先用对比图');
  toast('正在生成动态对比视频…');
  try {
    const imgs = await loadCompareImages();
    if (!imgs) return;
    const [ia, ib] = imgs;
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
    const ctx = cv.getContext('2d');
    const drawCover = (img, x, y, w, h) => {
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale; const dh = img.height * scale;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore();
    };
    const frame = (t) => {
      const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
      grad.addColorStop(0, '#ffe9df'); grad.addColorStop(1, '#e2f5ea');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1350);
      ctx.fillStyle = '#3d3831'; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('栩刺青 · 洗后陪伴', 540, 105);
      ctx.font = '34px sans-serif'; ctx.fillStyle = '#93897c';
      ctx.fillText('按次记录恢复变化', 540, 160);
      drawCover(ia, 60, 210, 960, 880);
      const sweep = 60 + 960 * t;
      ctx.save(); ctx.beginPath(); ctx.rect(sweep, 210, 1020 - sweep, 880); ctx.clip();
      drawCover(ib, 60, 210, 960, 880); ctx.restore();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(sweep - 3, 210, 6, 880);
      ctx.beginPath(); ctx.arc(sweep, 650, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b4552d'; ctx.font = 'bold 36px sans-serif'; ctx.fillText('‹ ›', sweep, 663);
      drawPrivacyBar(ctx, 60, 210, 960, 880);
      ctx.font = 'bold 38px sans-serif'; ctx.fillStyle = '#3d3831';
      ctx.fillText(COMPARE.a === 0 ? '清洗前' : `第${COMPARE.a}次恢复后`, 292, 1160);
      ctx.fillText(COMPARE.b === 0 ? '清洗前' : `第${COMPARE.b}次恢复后`, 787, 1160);
      ctx.font = '30px sans-serif'; ctx.fillStyle = '#93897c';
      ctx.fillText('南京 · 栩刺青洗纹身 ｜ 效果因人而异', 540, 1260);
    };
    const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(cv.captureStream(30), mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((res) => { rec.onstop = res; });
    rec.start();
    const start = performance.now();
    await new Promise((res) => {
      const tick = (now) => {
        const el = (now - start) / 3200;
        const t = el < 0.15 ? 0 : el > 0.85 ? 1 : (el - 0.15) / 0.7;
        frame(t * t * (3 - 2 * t));
        if (el < 1) requestAnimationFrame(tick); else res();
      };
      requestAnimationFrame(tick);
    });
    rec.stop(); await done;
    const ext = (mime || '').includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type: mime || 'video/webm' }));
    a.download = `洗后陪伴动态对比.${ext}`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('动态对比视频已生成');
  } catch { toast('生成失败，请先用对比图，或换个浏览器再试'); }
};

/* ================= 入口页 ================= */
function renderLanding() {
  $app.innerHTML = `${header('洗后陪伴 · 试点版')}
  <div class="card hero"><h2>洗完之后，不用再靠猜</h2>
    <p class="muted">护理提醒、每次恢复后的照片对比、复诊窗口预约、随时拍照问师傅，都在你专属的页面里。客户不用下载、不用注册，点店里发的链接就能进，还可以添加到手机桌面，像 App 一样打开。</p></div>
  <div class="card"><h2>我是客户</h2><p class="muted">请点店里发给你的专属链接进入。第一次从桌面图标打开时，把专属链接粘贴到下面一次，以后点图标直接进。${isDemo ? '演示：下面按钮进入示例客户页面。' : ''}</p>
    ${isDemo ? '<button class="primary" style="width:100%" onclick="location.search=\'?c=demo-xiaobi\'">进入示例客户页面</button>' : `
    <input type="text" id="enter-link" placeholder="粘贴店里发的专属链接">
    <div style="height:10px"></div><button class="primary" style="width:100%" onclick="window.__enterByLink()">进入我的页面</button>`}</div>
  ${installCardHTML()}
  <div class="card"><h2>我是店家</h2><p class="muted">待办工作台、建档生成客户链接、回复客户提问。</p>
    <button class="soft" style="width:100%" onclick="location.hash=\'#shop\';location.reload()">进入店家端</button>
    ${isDemo ? '<p class="muted" style="margin-top:10px">演示 PIN：' + esc(CONFIG.demoShopPin) + '（仅演示，正式版邮箱登录）</p><button class="ghost small" onclick="window.__resetDemo()">重置演示数据</button>' : ''}</div>`;
}
window.__resetDemo = () => { store.resetDemo(); toast('演示数据已重置'); setTimeout(() => location.reload(), 600); };

/* ================= 客户五栏 ================= */
function customerShell(content) {
  const tabs = [['home', '🏠', '首页'], ['course', '🗓️', '疗程'], ['photos', '📷', '照片'], ['messages', '💬', '消息'], ['mine', '🌿', '我的']];
  $app.innerHTML = `${header('洗后陪伴 · ' + ME.tattooDesc)}
    <main>${content}</main>
    <nav class="tabs">${tabs.map(([id, ic, label]) =>
      `<button class="${TAB === id ? 'on' : ''}" onclick="window.__tab('${id}')"><span class="ic">${ic}</span>${label}</button>`).join('')}</nav>`;
}
window.__tab = (id) => { TAB = id; renderCustomer(); window.scrollTo(0, 0); };

function renderCustomer() {
  ({ home: pageHome, course: pageCourse, photos: pagePhotos, messages: pageMessages, mine: pageMine })[TAB]();
}

function pageHome() {
  const last = lastSession();
  const day = last ? daysSince(last.date) : 0;
  const stage = recoveryStage(day);
  const win = last ? reviewWindow(last.date, { minDays: ME.reviewMinDays ?? 60, maxDays: ME.reviewMaxDays ?? 90 }) : null;
  const todayStr = fmtDate(new Date());
  const hour = new Date().getHours();
  const greet = hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  const pct = win ? Math.min(100, Math.round((day / win.minDays) * 100)) : 0;
  const streak = checkinStreak(S.checkins, ME.id);
  const doneCount = stage.tips.filter((_, i) => S.checkins.some((x) => x.customerId === ME.id && x.date === todayStr && x.taskIndex === i && x.done)).length;
  const archived = S.photos.filter((x) => x.customerId === ME.id && x.dataUrl).length;
  const C = 2 * Math.PI * 52;
  customerShell(`
  <div class="row" style="margin:8px 2px"><p style="font-size:17px;font-weight:800;margin:0">${greet}，${esc(ME.name.replace('示例客户·', ''))} 🌤️</p>
    ${streak > 0 ? `<span class="chip sun">🔥 连续打卡 ${streak} 天</span>` : ''}</div>
  <div class="card hero"><div class="hero-flex">
    <div class="ring-wrap"><svg viewBox="0 0 120 120" class="ring">
      <circle cx="60" cy="60" r="52" class="ring-bg"></circle>
      <circle cx="60" cy="60" r="52" class="ring-fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"></circle></svg>
      <div class="ring-center"><div class="big" style="font-size:30px">第${day}天</div><div class="muted">第${last ? last.index : 0}次清洗后</div></div></div>
    <div style="flex:1;min-width:0"><span class="chip">${esc(stage.stage)}</span>
      <p style="margin:10px 0 4px;font-weight:700">${win ? (win.status === 'before' ? `距复诊窗口还有约 ${win.daysToStart} 天` : win.status === 'in' ? '已到复诊窗口，可以预约了' : '已过复诊窗口，请尽快联系店里') : '还没开始清洗'}</p>
      <p class="muted" style="margin:0">${win ? `预计窗口 ${win.start} 至 ${win.end}<br>` : ''}清洗日 ${last ? esc(last.date) : '-'}<br>窗口为区间估计，最终由师傅看恢复情况确认。</p></div>
  </div></div>
  <div class="quick-grid">
    <button class="quick-btn" onclick="window.__tab('photos')"><span>📷</span>传恢复照</button>
    <button class="quick-btn" onclick="window.__tab('photos')"><span>🔍</span>看对比</button>
    <button class="quick-btn" onclick="window.__tab('course')"><span>🗓️</span>约复诊</button>
    <button class="quick-btn" onclick="window.__tab('messages')"><span>💬</span>问师傅</button>
  </div>
  ${installCardHTML()}
  <div class="card"><div class="row"><h2 style="margin:0">今天要做</h2><span class="chip ${doneCount === stage.tips.length && stage.tips.length ? '' : 'sun'}">${doneCount}/${stage.tips.length}</span></div>
    <p class="muted">护理文案为模板占位，正式上线前由师傅逐条审核。</p>
    ${stage.tips.map((tip, i) => {
      const done = S.checkins.some((x) => x.customerId === ME.id && x.date === todayStr && x.taskIndex === i && x.done);
      return `<label class="check"><input type="checkbox" ${done ? 'checked' : ''} onchange="window.__checkin(${i},this.checked)">
        <span class="${done ? 'done' : ''}">${esc(tip)}</span></label>`;
    }).join('')}
    ${stage.tips.length && doneCount === stage.tips.length ? '<p style="margin:10px 0 0;font-weight:700">🎉 今天护理已完成，明天继续。</p>' : ''}</div>
  <div class="grid2">
    <div class="card"><div class="muted">已清洗</div><div class="num">${mySessions().length} 次</div><div class="muted">预计共 ${ME.estSessionsMin}–${ME.estSessionsMax} 次（区间）</div></div>
    <div class="card"><div class="muted">套餐剩余</div><div class="num">${packageRemaining(ME, S.sessions)} 次</div><div class="muted">${ME.balanceDue > 0 ? '尾款 ¥' + ME.balanceDue : '尾款已结清'} · 已存档照片 ${archived} 张</div></div>
  </div>
  <div class="card"><h3>有异常先联系店里</h3><p class="muted">出现明显不适或拿不准时，不要自己处理，先拍照发给师傅确认。</p>
    <div class="grid2"><button class="primary" onclick="window.__tab('messages')">拍照问师傅</button>
    ${S.shop.phone ? `<a href="tel:${esc(S.shop.phone)}"><button class="soft" style="width:100%">打电话</button></a>` : '<button class="soft" onclick="window.__tab(\'mine\')">联系方式</button>'}</div></div>`);
}
window.__checkin = async (i, done) => { await store.setCheckin(ME.id, i, done); S = await store.loadCustomer(TOKEN); renderCustomer(); };

function pageCourse() {
  const last = lastSession();
  const win = last ? reviewWindow(last.date, { minDays: ME.reviewMinDays ?? 60, maxDays: ME.reviewMaxDays ?? 90 }) : null;
  const bookings = S.bookings.filter((b) => b.customerId === ME.id && b.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date));
  const futureBooking = bookings.find((b) => b.date >= fmtDate(new Date()));
  const today = new Date();
  const calDays = Array.from({ length: 30 }, (_, i) => addDays(today, i));
  customerShell(`
  <div class="card"><h2>疗程全景</h2>
    <div class="row"><span class="muted">纹身</span><b>${esc(ME.tattooDesc)}（${esc(ME.tattooPart)}）</b></div>
    <div class="row"><span class="muted">评估难度</span><span class="chip peach">${esc(ME.difficulty || '-')}</span></div>
    <div class="row"><span class="muted">预计总次数</span><b>${ME.estSessionsMin}–${ME.estSessionsMax} 次（区间，面诊复核）</b></div>
    <div class="row"><span class="muted">已清洗 / 套餐剩余</span><b>${mySessions().length} 次 / 剩 ${packageRemaining(ME, S.sessions)} 次</b></div>
    <div class="row"><span class="muted">尾款</span><b>${ME.balanceDue > 0 ? '¥' + ME.balanceDue : '已结清'}</b></div></div>
  <div class="card"><h2>清洗时间线</h2><div class="timeline">
    ${mySessions().map((s) => `<div class="tl-item"><b>第${s.index}次清洗</b> <span class="muted">${esc(s.date)}</span>
      <div class="muted">${S.photos.some((p) => p.sessionIndex === s.index) ? '恢复后照片已存档 ✓' : '恢复后照片待拍摄存档'}</div></div>`).join('')}
    <div class="tl-item future"><b>下一次</b> <span class="muted">${win ? `预计窗口 ${win.start} 至 ${win.end}` : ''}</span>
      <div class="muted">师傅看恢复情况后确认具体时间</div></div></div></div>
  <div class="card"><h2>预约下一次</h2>
    ${futureBooking ? `<p>已预约：<b>${esc(futureBooking.date)} ${esc(futureBooking.time)}</b>
      <span class="chip ${futureBooking.status === 'confirmed' ? '' : 'sun'}">${futureBooking.status === 'confirmed' ? '店里已确认' : '待店里确认'}</span></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="soft small" onclick="window.__downloadICS('${futureBooking.date}','${futureBooking.time}','栩刺青复诊预约')">添加到手机日历</button>
      <button class="ghost small" onclick="window.__cancelBooking('${futureBooking.id}')">取消预约</button></div>`
    : `<p class="muted">在复诊窗口内选个时间提交，店里确认后会显示在这里。窗口外提交也可以，师傅会跟你核对。</p>
      <label class="f">日期</label><input type="date" id="bk-date" value="${win ? win.start : fmtDate(today)}" min="${fmtDate(today)}">
      <label class="f">时间</label><select id="bk-time">${['10:00','11:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00'].map((t) => `<option>${t}</option>`).join('')}</select>
      <div style="height:12px"></div><button class="primary" style="width:100%" onclick="window.__book()">提交预约</button>`}
    ${win && !futureBooking ? `<div style="height:10px"></div><button class="ghost" style="width:100%" onclick="window.__downloadICS('${win.start}','10:00','栩刺青复诊窗口开始，记得预约')">把复诊窗口加入手机日历</button>` : ''}
    <p class="muted" style="margin-top:12px">📍 ${esc(S.shop.address)}<br>🚇 ${esc(S.shop.route)}</p></div>
  <div class="card"><h2>接下来30天</h2><div class="cal">
    ${calDays.map((d) => { const ds = fmtDate(d); const inWin = win && ds >= win.start && ds <= win.end;
      return `<span class="${ds === fmtDate(today) ? 'today' : inWin ? 'win' : ''}">${d.getDate()}</span>`; }).join('')}
    </div><p class="muted">深色=今天，绿色=复诊窗口。提醒：中午12:30 / 晚上22:30（试点版靠页面提醒，正式版接微信订阅消息）。</p></div>`);
}
window.__book = async () => {
  const date = document.getElementById('bk-date').value;
  const time = document.getElementById('bk-time').value;
  if (!date) return toast('先选日期');
  await store.createBooking(ME.id, date, time);
  S = await store.loadCustomer(TOKEN); toast('预约已提交，等店里确认'); renderCustomer();
};
window.__cancelBooking = async (id) => { await store.setBookingStatus(id, 'cancelled'); S = await store.loadCustomer(TOKEN); toast('已取消'); renderCustomer(); };

function pagePhotos() {
  const { slots, future } = photoSlots(ME, S.sessions, S.photos);
  const comp = comparableSlots(ME, S.sessions, S.photos);
  if (!comp.some((s) => s.sessionIndex === COMPARE.a)) COMPARE.a = comp[0]?.sessionIndex ?? 0;
  if (!comp.some((s) => s.sessionIndex === COMPARE.b) || COMPARE.b === COMPARE.a)
    COMPARE.b = (comp[comp.length - 1] || {}).sessionIndex ?? 0;
  const photoOf = (i) => S.photos.find((p) => p.customerId === ME.id && p.sessionIndex === i);
  const labelOf = (i) => (i === 0 ? '清洗前' : `第${i}次恢复后`);
  const layer = (i, clip) => {
    const p = photoOf(i);
    return `<div class="layer" ${clip !== null ? `id="cmp-top" style="clip-path:inset(0 0 0 ${clip}%)"` : ''}>
      ${p && p.dataUrl ? `<img src="${p.dataUrl}" alt="">` : `<span class="pattern" style="opacity:${patternOpacity(i)}">✿</span>`}</div>`;
  };
  customerShell(`
  <div class="card"><h2>按次照片档案</h2>
    <p class="muted">每洗一次、恢复好后存一张，从清洗前到清洗干净，一眼看出洗了几次、每次淡了多少。照片仅你和店里可见。</p>
    <div class="slots">
      ${slots.map((s) => `<div class="slot ${s.status === 'pending' ? 'pending' : ''}">
        <div class="thumb">${s.status === 'archived' ? thumbHTML(s.sessionIndex, photoOf(s.sessionIndex)) : (s.sessionIndex === 0 ? '待传基线照' : `恢复中<br>第${s.recoveringDay ?? 0}天`)}</div>
        <div class="cap">${esc(s.label)}<small>${s.status === 'archived' ? '已存档 ✓' : '待拍摄'}</small></div></div>`).join('')}
      ${future ? `<button class="slot future" onclick="window.__previewPhoto = (input) => {
  const f = input.files[0]; const img = document.getElementById('ph-preview');
  if (!f || !img) return;
  img.src = URL.createObjectURL(f); img.style.display = 'block';
};
window.__toggleFuture()">${esc(future.label)} ${SHOW_FUTURE ? '▴' : '▾'}
        ${SHOW_FUTURE ? `<div class="muted" style="margin-top:8px">${Array.from({ length: future.to - future.from + 1 }, (_, i) => `第${future.from + i}次`).join(' · ')} · 清洗干净（预计区间，实际次数以恢复情况为准）</div>` : ''}</button>` : ''}
    </div></div>
  ${comp.length >= 2 ? `<div class="card"><h2>任选两次对比</h2>
    <div class="grid2">
      <select onchange="window.__cmp('a',this.value)">${comp.map((s) => `<option value="${s.sessionIndex}" ${COMPARE.a === s.sessionIndex ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
      <select onchange="window.__cmp('b',this.value)">${comp.map((s) => `<option value="${s.sessionIndex}" ${COMPARE.b === s.sessionIndex ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
    </div>
    <div class="compare" style="margin-top:12px">${layer(COMPARE.a, null)}${layer(COMPARE.b, 55)}
      <span class="tag" style="left:12px">${esc(labelOf(COMPARE.a))}</span>
      <span class="tag" style="right:12px">${esc(labelOf(COMPARE.b))}</span></div>
    <input type="range" min="0" max="100" value="55" oninput="document.getElementById('cmp-top').style.clipPath='inset(0 0 0 '+this.value+'%)'">
    <p class="muted">拖动滑杆看变化。示例图案为占位，正式照片由你上传。</p>
    <label class="check" style="border:0"><input type="checkbox" ${PRIVACY_BAR ? 'checked' : ''} onchange="window.__setPrivacy(this.checked,null)">
      <span>导出时加隐私遮挡条</span></label>
    <input type="range" min="10" max="90" value="${PRIVACY_Y}" oninput="window.__setPrivacy(null,Number(this.value))">
    <div class="grid2"><button class="primary" onclick="window.__shareCompare()">生成对比图</button>
    <button class="soft" onclick="window.__shareCompareVideo()">生成动态视频</button></div>
    <p class="muted" style="margin:8px 0 0">对比图带店名和次数标签，可自己留档或分享；发给店里宣传前，请确认「我的」里已开启案例授权。</p></div>`
  : '<div class="card"><p class="muted">存档满两次后，这里可以任选两次拖动对比。</p></div>'}
  <div class="card"><h2>添加照片</h2>
    <p class="muted">同角度引导：打开相机后，清洗前照片会半透明叠在画面上，把纹身对齐重影再拍，每次角度距离都一致，对比才准。</p>
    <button class="soft" style="width:100%" onclick="window.__openCamera()">📷 打开同角度相机（幽灵叠加）</button>
    <div style="height:10px"></div>
    <label class="f">这张照片属于</label>
    <select id="ph-slot">${slots.map((s) => `<option value="${s.sessionIndex}">${esc(s.label)}${s.status === 'archived' ? '（重新上传）' : ''}</option>`).join('')}</select>
    <div style="height:12px"></div>
    <label class="check" style="border:0"><input type="file" id="ph-file" accept="image/*" style="width:auto" onchange="window.__previewPhoto(this)"></label>
    <img id="ph-preview" alt="" style="display:none;width:100%;border-radius:16px;margin:6px 0 12px">
    <button class="primary" id="ph-btn" style="width:100%" onclick="window.__uploadPhoto()">上传并存档</button></div>
  <div id="camera-modal" class="camera-modal" style="display:none">
    <div class="camera-stage">
      <video id="cam-video" autoplay playsinline muted></video>
      <img id="cam-ghost" alt="" style="opacity:.45">
      <div class="camera-frame"></div>
    </div>
    <div class="camera-bar">
      <span>重影浓度</span>
      <input type="range" min="10" max="80" value="45" oninput="window.__ghostOpacity(this.value)">
    </div>
    <p class="camera-tip">把纹身对齐半透明重影，同一面墙、同一光线再拍</p>
    <div class="camera-actions">
      <button class="ghost" onclick="window.__closeCamera()">取消</button>
      <button class="primary" onclick="window.__capturePhoto()">拍照并存档</button>
    </div>
  </div>`);
}
window.__previewPhoto = (input) => {
  const f = input.files[0]; const img = document.getElementById('ph-preview');
  if (!f || !img) return;
  img.src = URL.createObjectURL(f); img.style.display = 'block';
};
window.__toggleFuture = () => { SHOW_FUTURE = !SHOW_FUTURE; renderCustomer(); };
window.__cmp = (which, v) => { COMPARE[which] = Number(v); renderCustomer(); };
window.__uploadPhoto = async () => {
  const file = document.getElementById('ph-file').files[0];
  if (!file) return toast('先选一张照片');
  const slot = Number(document.getElementById('ph-slot').value);
  const btn = document.getElementById('ph-btn');
  if (btn) { btn.disabled = true; btn.textContent = '正在上传…'; }
  try {
    const dataUrl = await compressImage(file);
    await store.addPhoto(ME.id, slot, dataUrl);
    S = await store.loadCustomer(TOKEN); toast('已存档到' + (slot === 0 ? '清洗前' : `第${slot}次恢复后`)); renderCustomer();
  } catch (e) { toast(e.message || '上传失败'); if (btn) { btn.disabled = false; btn.textContent = '上传并存档'; } }
};

function pageMessages() {
  const msgs = S.messages.filter((m) => m.customerId === ME.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  customerShell(`
  <div class="card"><h2>问师傅</h2><p class="muted">恢复中拿不准的，拍照发过来。师傅回复会留档在这里，也是回访记录。</p>
    <div class="clearfix">${msgs.map((m) => `<div class="msg ${m.from}">
      <div class="who">${m.from === 'shop' ? '师傅' : '我'} · ${esc(m.createdAt.slice(5, 16).replace('T', ' '))}</div>
      ${esc(m.text)}${m.imageDataUrl ? `<img src="${m.imageDataUrl}" alt="">` : ''}</div>`).join('') || '<p class="muted">还没有消息</p>'}</div>
    <div style="margin-top:10px">${['有点痒正常吗？', '结痂了要注意什么？', '下次大概什么时候洗？', '什么时候能拍恢复照？', '我想改预约时间'].map((q) =>
      `<button class="ghost small" style="margin:0 6px 8px 0" onclick="document.getElementById('msg-text').value='${q}'">${q}</button>`).join('')}</div>
    <textarea id="msg-text" rows="2" placeholder="写下你的问题…"></textarea>
    ${isDemo ? '<label class="f">附照片（可选）</label><input type="file" id="msg-file" accept="image/*">' : '<p class="muted">云端试点版消息暂不支持附图，异常照片请先发微信，正式版补齐。</p>'}
    <div style="height:12px"></div><button class="primary" id="msg-btn" style="width:100%" onclick="window.__sendMsg()">发送</button></div>`);
}
window.__sendMsg = async () => {
  const text = document.getElementById('msg-text').value.trim();
  const fileEl = document.getElementById('msg-file');
  const file = fileEl && fileEl.files[0];
  if (!text && !file) return toast('先写点什么');
  const btn = document.getElementById('msg-btn');
  if (btn) { btn.disabled = true; btn.textContent = '发送中…'; }
  try {
    const img = file ? await compressImage(file, 1000) : null;
    await store.addMessage(ME.id, 'customer', text || '（发了一张照片）', img);
    S = await store.loadCustomer(TOKEN); toast('已发送，师傅看到会回复'); renderCustomer();
  } catch (e) { toast('发送失败：' + (e.message || e)); if (btn) { btn.disabled = false; btn.textContent = '发送'; } }
};

const KNOWLEDGE = [
  ['为什么每天照镜子看不出变化？', '变化是慢慢发生的，天天看反而钝化。用同角度照片按次对比，比凭感觉可靠得多。'],
  ['为什么不能刚洗完就急着再洗？', '间隔由颜色、深度和恢复情况共同决定，太急反而伤皮肤。窗口只是区间，师傅看恢复情况确认。'],
  ['彩色纹身为什么更难洗？', '不同颜色对激光的反应不同，次数只能先估区间，洗几次后看实际淡化再调整。'],
  ['恢复期哪些情况要马上联系店里？', '出现明显不适、拿不准的情况，先拍照发给师傅，不要自己处理。以上为科普，不构成医疗诊断。'],
];
function pageMine() {
  const c = myConsent();
  const sw = (key, on) => `<span class="switch"><input type="checkbox" ${on ? 'checked' : ''} onchange="window.__consent('${key}',this.checked)"><i></i></span>`;
  customerShell(`
  <div class="card"><h2>我的档案</h2>
    <div class="row"><span class="muted">称呼</span><b>${esc(ME.name)}</b></div>
    <div class="row"><span class="muted">纹身</span><b>${esc(ME.tattooDesc)}</b></div>
    <div class="row"><span class="muted">健康备注</span><b>${esc(ME.healthNotes || '未填写')}</b></div>
    <div class="row"><span class="muted">来源</span><b>${esc(ME.source || '-')}</b></div></div>
  <div class="card"><h2>同意与授权</h2>
    <div class="row" style="padding:8px 0"><span>知情同意 ${c.informedConsentAt ? '<span class="chip">已签 ' + esc(String(c.informedConsentAt).slice(0, 10)) + '</span>' : ''}</span>
      ${c.informedConsentAt ? '' : '<button class="soft small" onclick="window.__sign(\'informedConsentAt\')">阅读并确认</button>'}</div>
    <div class="row" style="padding:8px 0"><span>护理须知确认 ${c.careConfirmedAt ? '<span class="chip">已确认</span>' : ''}</span>
      ${c.careConfirmedAt ? '' : '<button class="soft small" onclick="window.__sign(\'careConfirmedAt\')">我已看懂</button>'}</div>
    <div class="row" style="padding:8px 0"><span>照片用于护理对比<small class="muted" style="display:block">仅你和店里可见</small></span>${sw('photoCareUse', c.photoCareUse)}</div>
    <div class="row" style="padding:8px 0"><span>照片用于案例宣传<small class="muted" style="display:block">打码后发抖音/小红书，可随时关</small></span>${sw('photoMarketingUse', c.photoMarketingUse)}</div></div>
  <div class="card"><h2>洗纹知识</h2>
    ${KNOWLEDGE.map(([q, a]) => `<details><summary>${esc(q)}</summary><p class="muted">${esc(a)}</p></details>`).join('')}
    <p class="muted">科普内容正式上线前由师傅审核，注明来源，不构成医疗诊断。</p></div>
  ${installCardHTML()}
  <div class="card"><h2>联系店里</h2>
    <p class="muted">📍 ${esc(S.shop.address)}<br>🚇 ${esc(S.shop.route)}${S.shop.phone ? '<br>☎️ ' + esc(S.shop.phone) : ''}</p>
    <button class="ghost small" onclick="location.hash='#shop';location.reload()">店家入口</button>
    <button class="ghost small" onclick="window.__forgetDevice()">退出此设备</button></div>`);
}
window.__consent = async (key, val) => { await store.setConsent(ME.id, { [key]: val }); S = await store.loadCustomer(TOKEN); toast('已保存'); renderCustomer(); };
window.__sign = async (key) => { await store.setConsent(ME.id, { [key]: fmtDate(new Date()) }); S = await store.loadCustomer(TOKEN); toast('已确认留档'); renderCustomer(); };

/* ================= 店家端 ================= */
const TODO_META = {
  unreplied: ['异常未回复', '#ff8a70'], today_booking: ['今日预约', '#8fd6b4'],
  pending_booking: ['预约待确认', '#ffd97a'], window_no_booking: ['到窗口未约', '#9fd0f2'],
  no_checkin: ['未打卡', '#d8c9b8'], package_low: ['套餐快用完', '#ffb59a'],
};
function renderShopLogin() {
  $app.innerHTML = `${header('店家端')}
  <div class="card"><h2>店家登录</h2>
  ${isDemo ? `<p class="muted">演示模式 PIN（正式版为邮箱登录，数据在云端）：</p>
    <input type="password" id="pin" inputmode="numeric" placeholder="演示 PIN">
    <div style="height:12px"></div><button class="primary" style="width:100%" onclick="window.__pinLogin()">进入工作台</button>`
  : `<label class="f">邮箱</label><input type="email" id="em">
     <label class="f">密码</label><input type="password" id="pw">
     <div style="height:12px"></div><button class="primary" style="width:100%" onclick="window.__emailLogin()">登录</button>`}
  <p class="muted" style="margin-top:12px"><a href="#" onclick="location.hash='';location.reload();return false">← 返回入口</a></p></div>`;
}
window.__pinLogin = async () => {
  if (document.getElementById('pin').value !== CONFIG.demoShopPin) return toast('PIN 不对（演示 PIN 见入口页）');
  sessionStorage.setItem('washcare_shop', '1');
  S = await store.loadShop(); renderShop();
};
window.__emailLogin = async () => {
  try {
    await store.shopLogin(document.getElementById('em').value, document.getElementById('pw').value);
    S = await store.loadShop(); renderShop();
  } catch (e) { toast('登录失败：' + (e.message || e)); }
};
window.__shopTab = (id) => { SHOP_TAB = id; renderShop(); window.scrollTo(0, 0); };
window.__todoFilter = (f) => { TODO_FILTER = f; renderShop(); };
window.__customerFilter = (f) => { CUSTOMER_FILTER = f; renderShop(); };
window.__customerQuery = (v) => {
  CUSTOMER_QUERY = v; renderShop();
  const el = document.getElementById('cust-search');
  if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
};

function renderShop() {
  const todos = generateTodos(S);
  const tabs = [['todos', `待办 ${todos.length}`], ['customers', '客户'], ['create', '建档']];
  let body = '';
  if (SHOP_TAB === 'todos') {
    const shown = TODO_FILTER === 'all' ? todos : todos.filter((t) => t.type === TODO_FILTER);
    body = `<div class="card"><h2>今日待办工作台</h2>
      <div>${[['all', '全部'], ...Object.entries(TODO_META).map(([k, v]) => [k, v[0]])].map(([k, label]) =>
        `<button class="${TODO_FILTER === k ? 'soft' : 'ghost'} small" style="margin:0 6px 8px 0" onclick="window.__todoFilter('${k}')">${label}</button>`).join('')}</div>
      ${shown.map((t) => `<div class="todo"><span class="dot" style="background:${TODO_META[t.type][1]}"></span>
        <div style="flex:1"><b>${esc(t.customerName)}</b> <span class="chip sun">${TODO_META[t.type][0]}</span>
        <div class="muted">${esc(t.text)}</div></div>
        <button class="ghost small" onclick="window.__replyTo('${t.customerId}')">处理</button></div>`).join('')
        || '<p class="muted">这类待办已清完 🎉</p>'}</div>
      ${REPLY_TO ? replyBox() : ''}`;
  } else if (SHOP_TAB === 'customers') {
    const q = CUSTOMER_QUERY.trim().toLowerCase();
    const todayStr = fmtDate(new Date());
    const matchFilter = (c) => {
      if (q && !`${c.name} ${c.phone || ''} ${c.tattooDesc || ''} ${c.tattooPart || ''}`.toLowerCase().includes(q)) return false;
      if (CUSTOMER_FILTER === 'balance') return c.balanceDue > 0;
      if (CUSTOMER_FILTER === 'package') return c.packageTotal > 0 && packageRemaining(c, S.sessions) <= 1;
      if (CUSTOMER_FILTER === 'window') {
        const ss = S.sessions.filter((x) => x.customerId === c.id);
        const last = ss.slice().sort((a, b) => b.index - a.index)[0];
        if (!last) return false;
        const win = reviewWindow(last.date, { minDays: c.reviewMinDays ?? 60, maxDays: c.reviewMaxDays ?? 90 });
        const booked = S.bookings.some((x) => x.customerId === c.id && x.date >= todayStr && x.status !== 'cancelled');
        return win.status !== 'before' && !booked;
      }
      return true;
    };
    const shownCustomers = S.customers.filter(matchFilter);
    body = `<div class="card"><div class="row"><h2 style="margin:0">客户列表（${shownCustomers.length}/${S.customers.length}）</h2>
      <button class="ghost small" onclick="window.__exportCSV()">导出名单</button></div>
      <div style="height:10px"></div>
      <input type="search" id="cust-search" placeholder="搜称呼 / 手机 / 纹身描述" value="${esc(CUSTOMER_QUERY)}" oninput="window.__customerQuery(this.value)">
      <div style="margin-top:10px">${[['all', '全部'], ['window', '到窗口未约'], ['package', '套餐快用完'], ['balance', '有尾款']].map(([k, label]) =>
        `<button class="${CUSTOMER_FILTER === k ? 'soft' : 'ghost'} small" style="margin:0 6px 8px 0" onclick="window.__customerFilter('${k}')">${label}</button>`).join('')}</div>
      <div class="list">
      ${shownCustomers.map((c) => {
        const ss = S.sessions.filter((x) => x.customerId === c.id);
        const last = ss.slice().sort((a, b) => b.index - a.index)[0];
        const win = last ? reviewWindow(last.date, { minDays: c.reviewMinDays ?? 60, maxDays: c.reviewMaxDays ?? 90 }) : null;
        return `<div class="item"><div class="row"><b>${esc(c.name)}</b><span class="chip sky">${esc(c.tattooDesc || '')}</span></div>
          <div class="muted">已洗 ${ss.length} 次 · 套餐剩 ${packageRemaining(c, S.sessions)} 次${last ? ` · 上次 ${esc(last.date)}（第${daysSince(last.date)}天）` : ' · 未开始'}${win ? ` · 窗口 ${win.start} 起` : ''}${c.balanceDue > 0 ? ` · 尾款 ¥${c.balanceDue}` : ''}</div>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="soft small" onclick="window.__copyWelcomeById('${c.id}')">复制微信欢迎语</button>
            <button class="ghost small" onclick="window.__copyLink('${esc(c.token || '')}')">复制客户链接</button>
            <button class="ghost small" onclick="window.__replyTo('${c.id}')">回复/回访</button>
            <button class="ghost small" onclick="window.__toggleParams('${c.id}')">记录今日清洗+参数</button>
          </div>
          ${last?.note ? `<div class="muted" style="margin-top:6px">上次参数：${esc(paramsText(last.note))}</div>` : ''}
          ${PARAM_FOR === c.id ? paramPanel(c) : ''}</div>`;
      }).join('') || '<p class="muted">没有符合条件的客户</p>'}</div></div>
      ${REPLY_TO ? replyBox() : ''}`;
  } else {
    body = `<div class="card"><h2>新建客户档案</h2>
      <label class="f">客户称呼 *</label><input type="text" id="nc-name" placeholder="如：小林">
      <label class="f">手机号/微信（备注用）</label><input type="tel" id="nc-phone">
      <label class="f">纹身部位</label><select id="nc-part"><option>小臂</option><option>大臂</option><option>后背</option><option>小腿</option><option>胸口</option><option>其他</option></select>
      <label class="f">纹身描述</label><input type="text" id="nc-desc" placeholder="如：小臂彩绘">
      <label class="f">评估难度</label><select id="nc-diff"><option>低</option><option>中</option><option selected>中高</option><option>高</option></select>
      <div class="grid2"><div><label class="f">预计次数下限</label><input type="number" id="nc-min" value="6" min="1"></div>
      <div><label class="f">预计次数上限</label><input type="number" id="nc-max" value="9" min="1"></div></div>
      <label class="f">套餐总次数</label><input type="number" id="nc-pkg" value="6" min="0">
      <label class="f">来源</label><select id="nc-source"><option>官网评估</option><option>抖音私信</option><option>小红书</option><option>老客转介绍</option><option>到店</option></select>
      <label class="f">首次清洗日期（没洗留空）</label><input type="date" id="nc-first">
      <div style="height:14px"></div><button class="primary" style="width:100%" onclick="window.__createCustomer()">建档并生成客户链接</button>
      ${LAST_LINK ? `<div style="margin-top:16px"><h3>客户专属链接（发微信给客户）</h3>
        <div class="linkbox">${esc(LAST_LINK)}</div>
        <div style="height:10px"></div><button class="primary" style="width:100%" onclick="window.__copyLastWelcome()">复制微信欢迎语（带链接）</button>
        <div style="height:8px"></div><button class="soft" style="width:100%" onclick="window.__copyText('${esc(LAST_LINK)}')">只复制链接</button>
        <div class="qrbox" style="margin-top:12px"><div id="qr"></div><div class="muted">二维码（当面扫这个码打开）</div></div></div>` : ''}
      </div>`;
  }
  const stats = shopStats(S);
  $app.innerHTML = `${header('店家端 · 待办/客户/建档')}
    <div class="stats-strip">
      <div class="stat"><b>${stats.customers}</b><span>客户</span></div>
      <div class="stat ${stats.unreplied ? 'alert' : ''}"><b>${stats.unreplied}</b><span>未回复</span></div>
      <div class="stat ${stats.pendingBookings ? 'warn' : ''}"><b>${stats.pendingBookings}</b><span>待确认预约</span></div>
      <div class="stat ${stats.windowDue ? 'warn' : ''}"><b>${stats.windowDue}</b><span>到窗口未约</span></div>
    </div>
    <div style="display:flex;gap:8px;margin:8px 0">${tabs.map(([id, label]) =>
      `<button class="${SHOP_TAB === id ? 'primary' : 'ghost'}" style="flex:1" onclick="window.__shopTab('${id}')">${label}</button>`).join('')}</div>
    ${body}
    <p class="muted" style="text-align:center"><a href="#" onclick="sessionStorage.removeItem('washcare_shop');location.hash='';location.reload();return false">退出店家端</a></p>`;
  if (LAST_LINK && SHOP_TAB === 'create') drawQR(LAST_LINK);
}
function replyBox() {
  const c = S.customers.find((x) => x.id === REPLY_TO);
  if (!c) return '';
  const msgs = S.messages.filter((m) => m.customerId === c.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const bookings = S.bookings.filter((b) => b.customerId === c.id && b.status === 'pending');
  return `<div class="card"><h2>处理：${esc(c.name)}</h2>
    ${bookings.map((b) => `<div class="row" style="padding:8px 0"><span>预约 ${esc(b.date)} ${esc(b.time)}</span>
      <span><button class="soft small" onclick="window.__booking('${b.id}','confirmed')">确认</button>
      <button class="ghost small" onclick="window.__booking('${b.id}','cancelled')">取消</button></span></div>`).join('')}
    <div class="clearfix">${msgs.slice(-6).map((m) => `<div class="msg ${m.from}"><div class="who">${m.from === 'shop' ? '师傅' : esc(c.name)}</div>${esc(m.text)}${m.imageDataUrl ? `<img src="${m.imageDataUrl}" alt="">` : ''}</div>`).join('')}</div>
    <div style="margin:6px 0">${REPLY_TEMPLATES.map((t, i) =>
      `<button class="ghost small" style="margin:0 6px 8px 0;text-align:left" onclick="window.__fillReply(${i})">${esc(t.slice(0, 16))}…</button>`).join('')}</div>
    <textarea id="reply-text" rows="2" placeholder="点上面模板填入，可改完再发（留档为回访记录）…"></textarea>
    <div style="height:10px"></div><button class="primary" style="width:100%" onclick="window.__sendReply()">发送回复</button></div>`;
}
window.__replyTo = (id) => { REPLY_TO = id; if (SHOP_TAB === 'create') SHOP_TAB = 'todos'; renderShop(); window.scrollTo(0, document.body.scrollHeight); };
window.__sendReply = async () => {
  const text = document.getElementById('reply-text').value.trim();
  if (!text) return toast('先写回复');
  await store.addMessage(REPLY_TO, 'shop', text);
  S = await store.loadShop(); toast('已回复'); renderShop();
};
window.__booking = async (id, status) => { await store.setBookingStatus(id, status); S = await store.loadShop(); toast(status === 'confirmed' ? '预约已确认' : '预约已取消'); renderShop(); };
window.__addSession = async (customerId) => {
  if (!confirm('确认把今天记为该客户的新一次清洗？')) return;
  await store.addSession(customerId, fmtDate(new Date()));
  S = await store.loadShop(); toast('已记录'); renderShop();
};
window.__createCustomer = async () => {
  const name = document.getElementById('nc-name').value.trim();
  if (!name) return toast('先填客户称呼');
  toast('正在建档…');
  try {
  const customer = await store.createCustomer({
    name, phone: document.getElementById('nc-phone').value.trim(),
    tattooPart: document.getElementById('nc-part').value,
    tattooDesc: document.getElementById('nc-desc').value.trim(),
    difficulty: document.getElementById('nc-diff').value,
    estSessionsMin: Number(document.getElementById('nc-min').value) || 6,
    estSessionsMax: Number(document.getElementById('nc-max').value) || 9,
    packageTotal: Number(document.getElementById('nc-pkg').value) || 0,
    source: document.getElementById('nc-source').value,
    firstSessionDate: document.getElementById('nc-first').value || null,
  });
  LAST_LINK = `${location.origin}${location.pathname}?c=${customer.token}`;
  LAST_CUSTOMER = customer;
  S = await store.loadShop(); toast('建档成功'); renderShop();
  } catch (e) { toast('建档失败：' + (e.message || e) + '（试试退出店家端重新登录）'); }
};
window.__copyText = async (t) => { try { await navigator.clipboard.writeText(t); toast('已复制'); } catch { toast('复制失败，请长按链接手动复制'); } };
window.__copyLink = (token) => window.__copyText(`${location.origin}${location.pathname}?c=${token}`);
const QR_SOURCES = [
  'https://cdn.bootcdn.net/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://fastly.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js',
  'https://unpkg.com/qrcode@1.5.3/build/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js',
];
function loadScript(src, timeoutMs = 4000) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    const timer = setTimeout(() => { s.remove(); rej(new Error('timeout')); }, timeoutMs);
    s.src = src;
    s.onload = () => { clearTimeout(timer); res(); };
    s.onerror = () => { clearTimeout(timer); s.remove(); rej(new Error('load failed')); };
    document.head.appendChild(s);
  });
}
async function drawQR(text) {
  const el = document.getElementById('qr');
  if (!el) return;
  el.innerHTML = '<span class="muted">二维码生成中…</span>';
  for (const src of QR_SOURCES) {
    try {
      if (!window.QRCode) await loadScript(src);
      if (typeof window.QRCode?.toCanvas === 'function') {
        const canvas = document.createElement('canvas');
        await window.QRCode.toCanvas(canvas, text, { width: 180, margin: 1 });
        el.innerHTML = ''; el.appendChild(canvas);
      } else if (typeof window.QRCode === 'function') {
        el.innerHTML = '';
        new window.QRCode(el, { text, width: 180, height: 180, correctLevel: window.QRCode.CorrectLevel?.M });
      } else {
        throw new Error('QRCode unavailable');
      }
      return;
    } catch { window.QRCode = undefined; }
  }
  el.innerHTML = '<span class="muted">二维码生成失败，请直接复制上面的链接发给客户</span>';
}

/* ================= 初始化 ================= */
(async function init() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const params = new URLSearchParams(location.search);
  const urlToken = params.get('c');
  TOKEN = urlToken || (location.hash === '#shop' ? null : savedCustomerToken());
  try {
    if (TOKEN) {
      S = await store.loadCustomer(TOKEN);
      if (!S) {
        if (!urlToken) { window.__forgetDevice(); return; }
        $app.innerHTML = `${header('洗后陪伴')}<div class="card err">这个链接无效或已失效，请联系店里重新发一个。</div>`;
        return;
      }
      rememberCustomerToken(TOKEN);
      ME = S.me; renderCustomer();
    } else if (location.hash === '#shop') {
      if (isDemo && sessionStorage.getItem('washcare_shop')) { S = await store.loadShop(); renderShop(); }
      else if (!isDemo && (await store.shopSession())) { S = await store.loadShop(); renderShop(); }
      else renderShopLogin();
    } else {
      renderLanding();
    }
  } catch (e) {
    $app.innerHTML = `${header('洗后陪伴')}<div class="card err">加载失败：${esc(e.message || e)}<br><span class="muted">先检查网络，再点重试；还不行就把这行字截图发给店里。</span>
      <div style="height:12px"></div><button class="primary" style="width:100%" onclick="location.reload()">重试</button></div>`;
  }
})();
