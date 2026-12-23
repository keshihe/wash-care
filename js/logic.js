// 核心业务逻辑：纯函数，无 DOM / 无存储依赖，可被 node --test 直接测试。
// 合规原则：次数与间隔只给区间，最终由师傅面诊复核；不做效果承诺。

export const DAY_MS = 86400000;

export function toDateOnly(d) {
  const x = d instanceof Date ? d : new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate());
}
export function addDays(date, n) {
  const d = toDateOnly(date);
  d.setDate(d.getDate() + n);
  return d;
}
export function fmtDate(date) {
  const d = toDateOnly(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** 清洗后第几天：清洗当天为第 0 天，次日第 1 天。 */
export function daysSince(sessionDate, today = new Date()) {
  return Math.round((toDateOnly(today) - toDateOnly(sessionDate)) / DAY_MS);
}

/** 恢复阶段（文案为占位模板，正式上线前师傅逐条审核）。 */
export const CARE_TEMPLATES = [
  { maxDay: 3, stage: '刚清洗完', tips: ['按师傅交代完成今日护理（模板占位）', '观察并记录恢复情况', '有明显不适先拍照联系店里，不要自己处理'] },
  { maxDay: 7, stage: '结痂期', tips: ['按师傅交代完成今日护理（模板占位）', '不要自行揭痂或抓挠（模板占位）', '记录今天的恢复感受'] },
  { maxDay: 14, stage: '恢复观察期', tips: ['按师傅交代完成今日护理（模板占位）', '同角度拍一张恢复照片发给师傅看', '观察颜色变化，不用天天照镜子猜'] },
  { maxDay: 30, stage: '稳定期', tips: ['日常护理按师傅交代（模板占位）', '每周同角度拍一次照片对比', '留意复诊窗口，提前约时间'] },
  { maxDay: Infinity, stage: '等待复诊窗口', tips: ['拍一张恢复好的照片存档到本次次数', '到窗口后预约下一次，师傅看恢复情况确认', '有疑问随时在消息里问师傅'] },
];
export function recoveryStage(day) {
  if (day < 0) return { stage: '未开始', tips: [] };
  return CARE_TEMPLATES.find((t) => day <= t.maxDay);
}

/**
 * 复诊窗口：上次清洗后 minDays–maxDays 天之间（区间，非精确承诺）。
 * status: 'before' 未到窗口 / 'in' 窗口内 / 'after' 已过窗口
 */
export function reviewWindow(sessionDate, { minDays = 60, maxDays = 90, today = new Date() } = {}) {
  const start = addDays(sessionDate, minDays);
  const end = addDays(sessionDate, maxDays);
  const t = toDateOnly(today);
  const status = t < start ? 'before' : t > end ? 'after' : 'in';
  return {
    start: fmtDate(start),
    end: fmtDate(end),
    minDays,
    maxDays,
    status,
    daysToStart: Math.round((start - t) / DAY_MS),
    daysToEnd: Math.round((end - t) / DAY_MS),
  };
}

/** 套餐剩余次数（不小于 0）。 */
export function packageRemaining(customer, sessions) {
  const done = sessions.filter((s) => s.customerId === customer.id).length;
  return Math.max(0, (customer.packageTotal || 0) - done);
}

/**
 * 照片次数槽位：清洗前基线 + 每次恢复后 + 未来占位（折叠）。
 * photos: [{sessionIndex}]，sessionIndex 0=清洗前，1=第1次恢复后，依此类推。
 * 返回 { slots: [...], future: {from,to} | null }
 * slot.status: 'archived' 已存档 / 'pending' 本次恢复中待拍摄 / 'future'
 */
export function photoSlots(customer, sessions, photos, today = new Date()) {
  const mine = sessions
    .filter((s) => s.customerId === customer.id)
    .sort((a, b) => a.index - b.index);
  const has = (i) => photos.some((p) => p.customerId === customer.id && p.sessionIndex === i);
  const slots = [{ sessionIndex: 0, label: '清洗前', status: has(0) ? 'archived' : 'pending' }];
  for (const s of mine) {
    slots.push({
      sessionIndex: s.index,
      label: `第${s.index}次恢复后`,
      date: s.date,
      status: has(s.index) ? 'archived' : 'pending',
      recoveringDay: has(s.index) ? null : daysSince(s.date, today),
    });
  }
  const doneCount = mine.length;
  const estMax = customer.estSessionsMax || doneCount;
  const future =
    estMax > doneCount
      ? { from: doneCount + 1, to: estMax, label: `第${doneCount + 1}次起 · 直到清洗干净` }
      : null;
  return { slots, future, doneCount };
}

/** 可用于对比的已存档槽位（至少 2 个才可对比）。 */
export function comparableSlots(customer, sessions, photos, today = new Date()) {
  return photoSlots(customer, sessions, photos, today).slots.filter((s) => s.status === 'archived');
}

/**
 * 店家待办生成规则。
 * state: {customers, sessions, photos, checkins, messages, bookings}
 * 返回 [{type, customerId, customerName, text, priority}]，priority 越小越靠前。
 */
export function generateTodos(state, today = new Date()) {
  const todos = [];
  const todayStr = fmtDate(today);
  for (const c of state.customers) {
    const sessions = state.sessions.filter((s) => s.customerId === c.id);
    const last = sessions.slice().sort((a, b) => b.index - a.index)[0];
    // 今日预约
    for (const b of state.bookings.filter((x) => x.customerId === c.id && x.date === todayStr && x.status !== 'cancelled')) {
      todos.push({ type: 'today_booking', customerId: c.id, customerName: c.name, priority: 2, text: `今日 ${b.time} 预约（${b.status === 'confirmed' ? '已确认' : '待确认'}）` });
    }
    // 待确认预约（非今日）
    for (const b of state.bookings.filter((x) => x.customerId === c.id && x.date !== todayStr && x.status === 'pending')) {
      todos.push({ type: 'pending_booking', customerId: c.id, customerName: c.name, priority: 3, text: `预约待确认：${b.date} ${b.time}` });
    }
    // 异常/提问未回复：客户消息之后没有店家回复
    const msgs = state.messages.filter((m) => m.customerId === c.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const lastMsg = msgs[msgs.length - 1];
    if (lastMsg && lastMsg.from === 'customer') {
      todos.push({ type: 'unreplied', customerId: c.id, customerName: c.name, priority: 1, text: `客户提问未回复：「${String(lastMsg.text || '（图片）').slice(0, 24)}」` });
    }
    if (!last) continue;
    const day = daysSince(last.date, today);
    // 未打卡：恢复期 30 天内今天没打卡
    if (day >= 0 && day <= 30) {
      const checked = state.checkins.some((x) => x.customerId === c.id && x.date === todayStr && x.done);
      if (!checked) todos.push({ type: 'no_checkin', customerId: c.id, customerName: c.name, priority: 4, text: `清洗后第${day}天，今天还没打卡` });
    }
    // 到窗口未约
    const win = reviewWindow(last.date, { minDays: c.reviewMinDays ?? 60, maxDays: c.reviewMaxDays ?? 90, today });
    const hasFutureBooking = state.bookings.some((x) => x.customerId === c.id && x.date >= todayStr && x.status !== 'cancelled');
    if ((win.status === 'in' || win.status === 'after') && !hasFutureBooking) {
      todos.push({ type: 'window_no_booking', customerId: c.id, customerName: c.name, priority: 2, text: win.status === 'in' ? `已到复诊窗口（${win.start} 起），还没预约` : `已过复诊窗口（${win.end} 止），还没预约` });
    }
    // 套餐快用完
    const remain = packageRemaining(c, state.sessions);
    if (c.packageTotal > 0 && remain <= 1) {
      todos.push({ type: 'package_low', customerId: c.id, customerName: c.name, priority: 5, text: `套餐只剩 ${remain} 次，提前沟通续费/单次` });
    }
  }
  return todos.sort((a, b) => a.priority - b.priority);
}

/** 生成客户专属链接 token（不可猜测；正式环境由前端生成、数据库只存哈希时见 schema.sql）。 */
export function generateToken(rand = () => Math.random()) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 22; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
  return s;
}

/** 连续打卡天数：今天打了从今天往前数，没打从昨天往前数（不因今天还没打就清零）。 */
export function checkinStreak(checkins, customerId, today = new Date()) {
  const days = new Set(checkins.filter((x) => x.customerId === customerId && x.done).map((x) => x.date));
  let cursor = toDateOnly(today);
  if (!days.has(fmtDate(cursor))) cursor = addDays(cursor, -1);
  let streak = 0;
  while (days.has(fmtDate(cursor))) { streak++; cursor = addDays(cursor, -1); }
  return streak;
}

/** 店家端顶部数据条：客户数 / 待办数 / 待确认预约 / 未回复提问。 */
export function shopStats(state, today = new Date()) {
  const todos = generateTodos(state, today);
  return {
    customers: state.customers.length,
    todos: todos.length,
    pendingBookings: state.bookings.filter((b) => b.status === 'pending' && b.date >= fmtDate(today)).length,
    unreplied: todos.filter((t) => t.type === 'unreplied').length,
    windowDue: todos.filter((t) => t.type === 'window_no_booking').length,
  };
}
