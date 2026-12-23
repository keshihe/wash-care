// 数据层抽象：demo 本地模式 + supabase 云端模式，UI 只调这里的方法。
// 安全原则：前端只有 anon key；客户凭专属 token 经数据库 RPC 访问自己的档案；
// 店家登录后由 RLS 保证只能看自己店的客户。service_role key 永不进前端。
import { CONFIG } from './config.js?v=20261223-2';
import { fmtDate, addDays, generateToken } from './logic.js?v=20261223-2';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const nowISO = () => new Date().toISOString();

/* ---------------- demo 本地模式 ---------------- */
const LS_KEY = 'washcare_demo_v1';

function seedState() {
  const today = new Date();
  const d = (offset) => fmtDate(addDays(today, offset));
  const main = {
    id: 'c-main', token: 'demo-xiaobi', name: '示例客户·小林', phone: '138****0000',
    tattooPart: '小臂', tattooDesc: '小臂彩绘', difficulty: '中高',
    estSessionsMin: 6, estSessionsMax: 9, packageTotal: 6, balanceDue: 0,
    reviewMinDays: 60, reviewMaxDays: 90, source: '官网评估',
    healthNotes: '无已知过敏（示例）', createdAt: nowISO(),
  };
  const others = [
    { id: 'c-2', token: generateToken(), name: '示例客户·阿May', tattooPart: '后背', tattooDesc: '后背黑灰', difficulty: '高', estSessionsMin: 8, estSessionsMax: 12, packageTotal: 3, balanceDue: 0, reviewMinDays: 60, reviewMaxDays: 90, source: '抖音私信', healthNotes: '', createdAt: nowISO() },
    { id: 'c-3', token: generateToken(), name: '示例客户·老周', tattooPart: '小腿', tattooDesc: '小腿线条', difficulty: '中', estSessionsMin: 4, estSessionsMax: 6, packageTotal: 5, balanceDue: 800, reviewMinDays: 45, reviewMaxDays: 75, source: '老客转介绍', healthNotes: '', createdAt: nowISO() },
  ];
  return {
    shop: { name: CONFIG.shopName, address: CONFIG.shopAddress, route: CONFIG.shopRoute, phone: CONFIG.shopPhone },
    customers: [main, ...others],
    sessions: [
      { id: uid(), customerId: 'c-main', index: 1, date: d(-72), note: '' },
      { id: uid(), customerId: 'c-main', index: 2, date: d(-12), note: '' },
      { id: uid(), customerId: 'c-2', index: 1, date: d(-150), note: '' },
      { id: uid(), customerId: 'c-2', index: 2, date: d(-95), note: '' },
      { id: uid(), customerId: 'c-3', index: 1, date: d(-5), note: '' },
    ],
    photos: [
      { id: uid(), customerId: 'c-main', sessionIndex: 0, dataUrl: null, placeholder: true, createdAt: nowISO() },
      { id: uid(), customerId: 'c-main', sessionIndex: 1, dataUrl: null, placeholder: true, createdAt: nowISO() },
    ],
    checkins: [],
    messages: [
      { id: uid(), customerId: 'c-main', from: 'shop', text: '第2次洗完了，护理按今天页面上的清单来，有拿不准的拍照发我。', imageDataUrl: null, createdAt: new Date(Date.now() - 11 * 86400000).toISOString() },
      { id: uid(), customerId: 'c-main', from: 'customer', text: '好的，谢谢师傅', imageDataUrl: null, createdAt: new Date(Date.now() - 11 * 86400000 + 3600000).toISOString() },
      { id: uid(), customerId: 'c-3', from: 'customer', text: '师傅，今天有点痒，正常吗？', imageDataUrl: null, createdAt: new Date(Date.now() - 3600000).toISOString() },
    ],
    bookings: [
      { id: uid(), customerId: 'c-3', date: d(0), time: '14:00', status: 'confirmed', createdAt: nowISO() },
    ],
    consents: [
      { customerId: 'c-main', informedConsentAt: d(-72), careConfirmedAt: d(-12), photoCareUse: true, photoMarketingUse: false },
    ],
  };
}

class DemoStore {
  load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* 忽略损坏数据，重新种子 */ }
    const s = seedState();
    this.save(s);
    return s;
  }
  save(s) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(s)); }
    catch { alert('本地演示存储已满（照片太多），请删掉一些演示照片或重置演示数据。'); }
  }
  async loadShop() { return this.load(); }
  async loadCustomer(token) {
    const s = this.load();
    const me = s.customers.find((c) => c.token === token);
    if (!me) return null;
    const f = (arr) => arr.filter((x) => x.customerId === me.id);
    return { shop: s.shop, me, customers: [me], sessions: f(s.sessions), photos: f(s.photos), checkins: f(s.checkins), messages: f(s.messages), bookings: f(s.bookings), consents: f(s.consents) };
  }
  async createCustomer(fields) {
    const s = this.load();
    const customer = { id: uid(), token: generateToken(), balanceDue: 0, reviewMinDays: 60, reviewMaxDays: 90, healthNotes: '', createdAt: nowISO(), ...fields };
    s.customers.push(customer);
    if (fields.firstSessionDate) s.sessions.push({ id: uid(), customerId: customer.id, index: 1, date: fields.firstSessionDate, note: '' });
    this.save(s);
    return customer;
  }
  async addSession(customerId, date, note = '') {
    const s = this.load();
    const idx = s.sessions.filter((x) => x.customerId === customerId).length + 1;
    s.sessions.push({ id: uid(), customerId, index: idx, date, note });
    this.save(s);
  }
  async setCheckin(customerId, taskIndex, done) {
    const s = this.load();
    const date = fmtDate(new Date());
    s.checkins = s.checkins.filter((x) => !(x.customerId === customerId && x.date === date && x.taskIndex === taskIndex));
    s.checkins.push({ id: uid(), customerId, date, taskIndex, done });
    this.save(s);
  }
  async addPhoto(customerId, sessionIndex, dataUrl) {
    const s = this.load();
    s.photos = s.photos.filter((p) => !(p.customerId === customerId && p.sessionIndex === sessionIndex));
    s.photos.push({ id: uid(), customerId, sessionIndex, dataUrl, placeholder: false, createdAt: nowISO() });
    this.save(s);
  }
  async addMessage(customerId, from, text, imageDataUrl = null) {
    const s = this.load();
    s.messages.push({ id: uid(), customerId, from, text, imageDataUrl, createdAt: nowISO() });
    this.save(s);
  }
  async createBooking(customerId, date, time) {
    const s = this.load();
    s.bookings.push({ id: uid(), customerId, date, time, status: 'pending', createdAt: nowISO() });
    this.save(s);
  }
  async setBookingStatus(id, status) {
    const s = this.load();
    const b = s.bookings.find((x) => x.id === id);
    if (b) b.status = status;
    this.save(s);
  }
  async setConsent(customerId, patch) {
    const s = this.load();
    let c = s.consents.find((x) => x.customerId === customerId);
    if (!c) { c = { customerId, informedConsentAt: null, careConfirmedAt: null, photoCareUse: false, photoMarketingUse: false }; s.consents.push(c); }
    Object.assign(c, patch);
    this.save(s);
  }
  resetDemo() { localStorage.removeItem(LS_KEY); }
}

/* ---------------- supabase 云端模式 ---------------- */
// 客户侧全部走 RPC（security definer + token 校验，见 supabase/schema.sql）；
// 店家侧登录后直查表，RLS 限定只能看自己店的数据。
class SupabaseStore {
  constructor() { this.client = null; this.token = null; }
  async sb() {
    if (!this.client) {
      const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      this.client = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey);
    }
    return this.client;
  }
  async shopLogin(email, password) {
    const sb = await this.sb();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  async shopSession() { const sb = await this.sb(); const { data } = await sb.auth.getSession(); return data.session; }
  async loadShop() {
    const sb = await this.sb();
    const [shop, customers, sessions, photos, checkins, messages, bookings, consents] = await Promise.all([
      sb.from('shops').select('*').single(),
      sb.from('customers').select('*').order('created_at'),
      sb.from('sessions').select('*'), sb.from('photos').select('*'),
      sb.from('checkins').select('*'), sb.from('messages').select('*').order('created_at'),
      sb.from('bookings').select('*'), sb.from('consents').select('*'),
    ]);
    for (const r of [customers, sessions, photos, checkins, messages, bookings, consents]) if (r.error) throw r.error;
    return {
      shop: shop.data ? { name: shop.data.name, address: shop.data.address, route: shop.data.route, phone: shop.data.phone } : { name: CONFIG.shopName, address: CONFIG.shopAddress, route: CONFIG.shopRoute, phone: CONFIG.shopPhone },
      customers: customers.data.map(mapCustomer), sessions: sessions.data.map(mapSession),
      photos: photos.data.map(mapPhoto), checkins: checkins.data.map(mapCheckin),
      messages: messages.data.map(mapMessage), bookings: bookings.data.map(mapBooking),
      consents: consents.data.map(mapConsent),
    };
  }
  async loadCustomer(token) {
    this.token = token;
    const sb = await this.sb();
    const { data, error } = await sb.rpc('get_customer_bundle', { p_token: token });
    if (error) throw error;
    if (!data) return null;
    // 私有桶照片经 Edge Function 换 1 小时签名链接（失败则显示占位，不阻塞页面）
    let signedUrls = {};
    try {
      const res = await fetch(`${CONFIG.supabaseUrl}/functions/v1/customer-upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` },
        body: JSON.stringify({ token, action: 'signed-urls' }),
      });
      if (res.ok) signedUrls = (await res.json()).urls || {};
    } catch { /* 忽略 */ }
    return {
      shop: data.shop, me: mapCustomer(data.customer), customers: [mapCustomer(data.customer)],
      sessions: data.sessions.map(mapSession),
      photos: data.photos.map((p) => ({ ...mapPhoto(p), dataUrl: signedUrls[String(p.session_index)] || null })),
      checkins: data.checkins.map(mapCheckin), messages: data.messages.map(mapMessage),
      bookings: data.bookings.map(mapBooking), consents: data.consent ? [mapConsent(data.consent)] : [],
    };
  }
  async createCustomer(fields) {
    const sb = await this.sb();
    const { data: shop } = await sb.from('shops').select('id').single();
    const token = generateToken();
    const { data, error } = await sb.from('customers').insert({
      shop_id: shop.id, access_token: token, name: fields.name, phone: fields.phone || null,
      tattoo_part: fields.tattooPart, tattoo_desc: fields.tattooDesc, difficulty: fields.difficulty,
      est_sessions_min: fields.estSessionsMin, est_sessions_max: fields.estSessionsMax,
      package_total: fields.packageTotal, source: fields.source || null,
    }).select().single();
    if (error) throw error;
    if (fields.firstSessionDate) await sb.from('sessions').insert({ customer_id: data.id, session_index: 1, session_date: fields.firstSessionDate });
    return { ...mapCustomer(data), token };
  }
  async addSession(customerId, date, note = '') {
    const sb = await this.sb();
    const { count } = await sb.from('sessions').select('*', { count: 'exact', head: true }).eq('customer_id', customerId);
    const { error } = await sb.from('sessions').insert({ customer_id: customerId, session_index: (count || 0) + 1, session_date: date, note });
    if (error) throw error;
  }
  async setCheckin(customerId, taskIndex, done) {
    const sb = await this.sb();
    if (this.token) { const { error } = await sb.rpc('customer_checkin', { p_token: this.token, p_task_index: taskIndex, p_done: done }); if (error) throw error; }
  }
  async addPhoto(customerId, sessionIndex, dataUrl) {
    // 客户照片经 Edge Function 校验 token 后用 service_role 上传（见 supabase/functions/customer-upload）。
    const res = await fetch(`${CONFIG.supabaseUrl}/functions/v1/customer-upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` },
      body: JSON.stringify({ token: this.token, sessionIndex, imageDataUrl: dataUrl }),
    });
    if (!res.ok) throw new Error('照片上传失败：请确认已部署 customer-upload 函数（见上线手册）');
  }
  async addMessage(customerId, from, text, imageDataUrl = null) {
    const sb = await this.sb();
    if (from === 'customer') {
      const { error } = await sb.rpc('customer_message', { p_token: this.token, p_text: text });
      if (error) throw error;
    } else {
      const { error } = await sb.from('messages').insert({ customer_id: customerId, sender: 'shop', body: text });
      if (error) throw error;
    }
  }
  async createBooking(customerId, date, time) {
    const sb = await this.sb();
    const { error } = await sb.rpc('customer_booking', { p_token: this.token, p_date: date, p_time: time });
    if (error) throw error;
  }
  async setBookingStatus(id, status) {
    const sb = await this.sb();
    const { error } = await sb.from('bookings').update({ status }).eq('id', id);
    if (error) throw error;
  }
  async setConsent(customerId, patch) {
    const sb = await this.sb();
    const { error } = await sb.rpc('customer_consent', {
      p_token: this.token,
      p_photo_care_use: patch.photoCareUse ?? null,
      p_photo_marketing_use: patch.photoMarketingUse ?? null,
      p_care_confirmed: !!patch.careConfirmedAt,
      p_informed_consent: !!patch.informedConsentAt,
    });
    if (error) throw error;
  }
}

const mapCustomer = (r) => ({ id: r.id, token: r.access_token, name: r.name, phone: r.phone, tattooPart: r.tattoo_part, tattooDesc: r.tattoo_desc, difficulty: r.difficulty, estSessionsMin: r.est_sessions_min, estSessionsMax: r.est_sessions_max, packageTotal: r.package_total, balanceDue: Number(r.balance_due || 0), reviewMinDays: r.review_min_days, reviewMaxDays: r.review_max_days, source: r.source, healthNotes: r.health_notes, createdAt: r.created_at });
const mapSession = (r) => ({ id: r.id, customerId: r.customer_id, index: r.session_index, date: r.session_date, note: r.note });
const mapPhoto = (r) => ({ id: r.id, customerId: r.customer_id, sessionIndex: r.session_index, dataUrl: r.signed_url || null, storagePath: r.storage_path, placeholder: !r.storage_path, createdAt: r.created_at });
const mapCheckin = (r) => ({ id: r.id, customerId: r.customer_id, date: r.checkin_date, taskIndex: r.task_index, done: r.done });
const mapMessage = (r) => ({ id: r.id, customerId: r.customer_id, from: r.sender, text: r.body, imageDataUrl: null, createdAt: r.created_at });
const mapBooking = (r) => ({ id: r.id, customerId: r.customer_id, date: r.booking_date, time: String(r.booking_time).slice(0, 5), status: r.status, createdAt: r.created_at });
const mapConsent = (r) => ({ customerId: r.customer_id, informedConsentAt: r.informed_consent_at, careConfirmedAt: r.care_confirmed_at, photoCareUse: r.photo_care_use, photoMarketingUse: r.photo_marketing_use });

export const store = CONFIG.mode === 'supabase' ? new SupabaseStore() : new DemoStore();
export const isDemo = CONFIG.mode !== 'supabase';
