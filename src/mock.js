'use strict';
// CHẾ ĐỘ DEMO (không cần API key): mô phỏng "LLM" bằng luật + từ điển tiếng Việt.
// Vẫn gọi đúng các tool của backend như LLM thật, nên có thể thử toàn bộ luồng 1→5.
// Dùng làm demo/dự phòng khi LLM lỗi; chất lượng hiểu ngôn ngữ kém hơn LLM thật.

const { SPORTS, DISTRICTS, VENUES, plain } = require('./data');
const T = require('./time');
const { execute } = require('./tools');
const { optionsFromSearch } = require('./ui');

const fresh = (customer = {}) => ({ slots: {}, options: [], chosen: null, customer, stage: 'idle', intent: null, pending: {} });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (p, w) => new RegExp('(^|[^a-z0-9])' + esc(w) + '($|[^a-z0-9])').test(p);
const SPORT_CHIPS = ['Bóng đá mini', 'Cầu lông', 'Pickleball', 'Tennis'];
const DATE_CHIPS = ['Hôm nay', 'Ngày mai', 'Cuối tuần này'];
const TIME_CHIPS = ['18:00', '19:00', '20:00'];

// ---------- BƯỚC 2 (bản mock): bóc tách thông tin ----------
function extractSport(p) {
  for (const [id, s] of Object.entries(SPORTS)) if (s.aliases.some((a) => hasWord(p, a))) return id;
}
function extractDistrict(p) {
  for (const d of DISTRICTS) if ([plain(d.name), ...d.aliases].some((a) => hasWord(p, a))) return d.name;
}
function mkDate(y, m, d) {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return T.isDate(s) ? s : undefined;
}
function extractDate(p) {
  const today = T.nowVN().date, [ty, tm, td] = today.split('-').map(Number), wd = T.weekday(today);
  let m;
  if ((m = /(?:^|[^0-9])(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?(?![0-9])/.exec(p)) || (m = /ngay\s*(\d{1,2})\s*thang\s*(\d{1,2})()/.exec(p))) {
    let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : ty;
    let s = mkDate(y, +m[2], +m[1]);
    if (s && !m[3] && s < today) s = mkDate(y + 1, +m[2], +m[1]);
    if (s) return s;
  }
  if ((m = /ngay\s*(\d{1,2})(?![0-9\/])/.exec(p))) {
    let s = mkDate(ty, tm, +m[1]);
    if (s && s < today) s = mkDate(tm === 12 ? ty + 1 : ty, tm === 12 ? 1 : tm + 1, +m[1]);
    if (s) return s;
  }
  if (/\b(hom nay|toi nay|sang nay|chieu nay|trua nay|dem nay)\b/.test(p)) return today;
  if (/\bngay mai\b|\b(sang|chieu|toi|trua) mai\b|\bmai\b/.test(p)) return T.addDays(today, 1);
  if (/\bngay kia\b|\bngay mot\b/.test(p)) return T.addDays(today, 2);
  const extra = /tuan sau|tuan toi/.test(p) ? 7 : 0;
  if ((m = /\bthu\s*([2-7])\b/.exec(p))) return T.addDays(today, ((+m[1] - 1 - wd + 7) % 7) + extra);
  if (/\b(chu nhat|cn)\b/.test(p)) return T.addDays(today, ((0 - wd + 7) % 7) + extra);
  if (/cuoi tuan/.test(p)) return T.addDays(today, (6 - wd + 7) % 7);
}
function extractTime(raw, p) {
  const m = /(?:^|[^a-z0-9:])(\d{1,2})\s*(?::|h|gio)\s*(\d{2}|ruoi)?(?![a-z0-9])/.exec(p);
  if (!m) return;
  let h = +m[1];
  const min = m[2] === 'ruoi' ? 30 : m[2] ? +m[2] : 0;
  const lower = raw.toLowerCase();
  const evening = /tối|chiều|đêm/.test(lower) || /(?:\d|h|gio)\s*(?:toi|chieu|dem)\b/.test(p) || /\b(?:toi|chieu|dem) (?:nay|mai)\b/.test(p);
  if (evening && h < 12) h += 12;
  else if (/trưa/.test(lower) && h <= 4) h += 12;
  else if (!/sáng|sang/.test(lower) && h >= 1 && h <= 5) h += 12;
  if (h > 23 || min > 59) return;
  return T.fmtHM(h * 60 + min);
}
function extractDuration(p) {
  let total = 0, found = false, m;
  const w = { mot: 1, hai: 2, ba: 3, bon: 4 };
  if ((m = /(\d+(?:[.,]\d+)?)\s*tieng(\s*ruoi)?/.exec(p))) { total += parseFloat(m[1].replace(',', '.')) * 60 + (m[2] ? 30 : 0); found = true; }
  else if ((m = /\b(mot|hai|ba|bon)\s*tieng(\s*ruoi)?/.exec(p))) { total += w[m[1]] * 60 + (m[2] ? 30 : 0); found = true; }
  if ((m = /(\d+)\s*phut/.exec(p))) { total += +m[1]; found = true; }
  if (/nua tieng/.test(p)) { total += 30; found = true; }
  if (found) return Math.min(240, Math.max(30, Math.ceil(total / 30) * 30));
}
function extractBudget(p) {
  const m = /(?:duoi|toi da|khong qua|tam|ngan sach|max)\s*(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tr|trieu|cu)?/.exec(p);
  if (!m) return;
  let v = parseFloat(m[1].replace(',', '.'));
  if (m[2] === 'tr' || m[2] === 'trieu' || m[2] === 'cu') v *= 1e6;
  else if (m[2] || v < 1000) v *= 1000;
  return Math.round(v);
}
function extractPhone(raw) {
  const m = /(?:\+84|0)(?:[\s.\-]?\d){9}/.exec(raw);
  if (!m) return null;
  let s = m[0].replace(/[\s.\-]/g, '');
  if (s.startsWith('+84')) s = '0' + s.slice(3);
  return { phone: s, rest: raw.replace(m[0], ' ') };
}
function extractName(rest) {
  const t = rest.replace(/[,;:.!?]/g, ' ').replace(/\s+/g, ' ').trim();
  const pt = plain(t);
  let name = t;
  const pm = /(?:ten la|ten|toi la|minh la|em la|anh la|chi la)\s+(.+)$/.exec(pt);
  if (pm && pt.length === t.length) name = t.slice(pm.index + pm[0].length - pm[1].length);
  const stop = new Set(['sdt', 'dt', 'so', 'dien', 'thoai', 'phone', 'va', 'la', 'ten', 'cua']);
  const words = name.split(' ').filter((w) => w && !stop.has(plain(w)) && /^\p{L}+$/u.test(w));
  if (!words.length || words.length > 5 || words.join('').length < 2) return null;
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
function extractSlots(raw, p) {
  const o = {};
  const set = (k, v) => { if (v !== undefined) o[k] = v; };
  set('sport', extractSport(p));
  set('date', extractDate(p));
  set('start', extractTime(raw, p));
  set('duration', extractDuration(p));
  set('district', extractDistrict(p));
  set('maxPrice', extractBudget(p));
  return o;
}
function extractChoice(p, options) {
  const n = options.length;
  let m;
  if ((m = /^\s*(\d)\s*$/.exec(p)) && +m[1] >= 1 && +m[1] <= n) return +m[1] - 1;
  if ((m = /(?:so|lua chon|phuong an|option|cai|chon|thu)\s*(?:so|thu)?\s*(\d)\b/.exec(p)) && +m[1] >= 1 && +m[1] <= n) return +m[1] - 1;
  if (/\b(dau tien|cai dau|thu nhat|so mot)\b/.test(p)) return 0;
  if (/\b(thu hai|so hai)\b/.test(p) && n >= 2) return 1;
  if (/\b(thu ba|so ba)\b/.test(p) && n >= 3) return 2;
  if (/\b(cuoi cung|cai cuoi)\b/.test(p)) return n - 1;
  const hits = options.map((o, i) => [i, VENUES.find((v) => v.name === o.venue)]).filter(([, v]) => v && hasWord(p, plain(v.name)));
  if (hits.length === 1) return hits[0][0];
  if (/\b(ok|oke|okie|dong y|duoc|chot|dat luon|dat di|yes|chuan|nhat tri|nghe hop ly|hop ly)\b/.test(p)) return 0;
  return -1;
}

// ---------- BƯỚC 5 (bản mock): soạn lời tư vấn ----------
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
function whyBest(o, list) {
  const r = [];
  if (o.kind === 'available') {
    if (o.rating === Math.max(...list.map((x) => x.rating))) r.push(`được đánh giá cao nhất (${o.rating}★)`);
    if (list.length > 1 && o.price_vnd === Math.min(...list.map((x) => x.price_vnd))) r.push('giá tốt nhất trong các lựa chọn');
    if (o.indoor) r.push('sân trong nhà, không lo mưa nắng');
    if (!r.length) r.push(`đúng giờ bạn muốn tại ${o.district}`);
  } else {
    r.push(...(o.reasons || []).slice(0, 3).map(lc));
  }
  return r.join(', ');
}
function composeSearch(res, slots, options) {
  const sport = SPORTS[slots.sport].name;
  const q = res.request;
  const when = `${T.relDay(q.date)} ${q.start_time}–${q.end_time}`;
  const where = q.district ? ` tại ${q.district}` : '';
  const best = options[0];
  const head = `**số 1 – ${best.venue} (${best.court_name})**`;
  const dur = slots.duration ? '' : ' (mình tạm tính 1 giờ, bạn cần lâu hơn cứ nói nhé)';
  if (res.status === 'AVAILABLE') {
    const n = options.filter((o) => o.kind === 'available').length;
    return `Còn sân rồi! 🎉 Mình tìm được **${n} sân** ${lc(sport)} ${when}${where}${dur}. Mình gợi ý ${head} vì ${whyBest(best, options)} — chỉ ${best.price_text}. Bạn chọn một thẻ bên dưới (hoặc nhắn số thứ tự), mình đặt giúp ngay nhé!`;
  }
  const alsoNote = options.length > 1 ? ` Ngoài ra còn ${options.length - 1} phương án khác ở bên dưới.` : '';
  return `Rất tiếc, ${lc(sport)} ${when}${where} đã kín 😥${dur}. Đừng lo, mình đã tìm sẵn các phương án gần nhất. Mình ưu tiên ${head}: ${whyBest(best, options)} — ${best.price_text}.${alsoNote} Bạn thấy phương án nào hợp thì chọn, mình đặt ngay!`;
}

// ---------- vòng hội thoại ----------
function respond(session, rawIn) {
  const raw = String(rawIn || '').normalize('NFC');
  let st = session.mock || (session.mock = fresh());
  const events = [];
  const call = (name, args) => { const output = execute(name, args); events.push({ name, input: args, output }); return output; };
  const out = (text, chips = []) => ({ text, events, chips });
  const p = plain(raw);

  if (/\b(bat dau lai|lam lai|reset|dat lai tu dau)\b/.test(p)) {
    session.mock = fresh(st.customer);
    return out('Ok, mình bắt đầu lại nhé! Bạn muốn chơi môn gì?', SPORT_CHIPS);
  }

  // --- tra cứu / hủy ---
  if (/huy (lich|san|dat)/.test(p)) st.intent = 'cancel';
  else if (/tra cuu|kiem tra (lich|don|san)|lich (cua toi|da dat)/.test(p)) st.intent = 'lookup';
  if (st.intent) {
    const code = (raw.match(/\bSB[A-Z0-9]{5}\b/i) || [])[0];
    const ph = extractPhone(raw);
    if (code) st.pending.code = code.toUpperCase();
    if (ph) st.pending.phone = ph.phone;
    if (st.intent === 'cancel') {
      if (!st.pending.code) return out('Bạn cho mình xin **mã đặt sân** (dạng SBxxxxx) để hủy nhé.');
      if (!st.pending.phone) return out('Cho mình xin thêm **số điện thoại** đã dùng khi đặt để xác minh nhé.');
      const r = call('cancel_booking', st.pending);
      st.intent = null; st.pending = {};
      return out(r.ok ? `Mình đã hủy lịch **${r.booking.code}** (${r.booking.venue}, ${T.fmtDate(r.booking.date)} ${r.booking.start_time}). Khi nào cần chơi lại, cứ nhắn mình nhé!` : `Mình chưa hủy được: ${r.message}`);
    }
    if (!st.pending.phone) return out('Bạn cho mình xin **số điện thoại** đã dùng khi đặt để mình tra cứu nhé.');
    const r = call('lookup_booking', st.pending);
    st.intent = null; st.pending = {};
    if (!r.ok) return out(r.message);
    if (!r.bookings.length) return out('Mình chưa thấy lịch đặt nào với số này. Bạn kiểm tra lại số điện thoại giúp mình nhé.');
    return out('Lịch của bạn:\n' + r.bookings.map((b) => `- **${b.code}** · ${b.venue} (${b.court_name}) · ${T.fmtDate(b.date)} ${b.start_time}–${b.end_time} · ${b.status === 'CANCELLED' ? 'đã hủy' : b.price_text}`).join('\n'));
  }

  // --- đang xin thông tin liên hệ ---
  if (st.stage === 'contact' && st.chosen) {
    const ph = extractPhone(raw);
    if (ph) st.customer.phone = ph.phone;
    const name = extractName(ph ? ph.rest : raw);
    if (name && !/^(ok|oke|huy|thoi)$/i.test(name)) st.customer.name = name;
    if (/\b(huy|thoi|doi y|khong dat)\b/.test(p)) { st.stage = 'options'; st.chosen = null; return out('Không sao, bạn xem lại các lựa chọn và chọn phương án khác nhé!'); }
    if (!st.customer.name) return out('Cho mình xin **họ tên** của bạn để ghi vào lịch đặt nhé.');
    if (!st.customer.phone) return out(`Cảm ơn ${st.customer.name}! Cho mình xin thêm **số điện thoại** (10 số) nhé.`);
    st.stage = 'confirm';
    const o = st.chosen;
    return out(`Mình tóm tắt để bạn xác nhận nhé:\n- **${o.venue} – ${o.court_name}** (${o.address}, ${o.district})\n- ${T.fmtDate(o.date)}, ${o.start_time}–${o.end_time} (${T.fmtDuration(o.duration_minutes)})\n- Tổng tiền: **${o.price_text}**\n- Người đặt: ${st.customer.name} · ${st.customer.phone}\nBạn trả lời **"đồng ý"** để mình chốt sân nhé!`, ['Đồng ý', 'Đổi giờ khác']);
  }

  // --- đang chờ xác nhận ---
  if (st.stage === 'confirm' && st.chosen && /\b(ok|oke|okie|dong y|xac nhan|chot|dat di|dat luon|yes|chuan|duoc)\b/.test(p)) {
    const o = st.chosen;
    const r = call('create_booking', { court_id: o.court_id, date: o.date, start_time: o.start_time, duration_minutes: o.duration_minutes, customer_name: st.customer.name, phone: st.customer.phone });
    if (r.ok) {
      session.mock = fresh(st.customer);
      return out(`Đặt sân thành công! 🎉 Mã đặt sân của bạn là **${r.booking.code}**. Bạn nhớ lưu lại mã này để tra cứu hoặc hủy (miễn phí nếu hủy trước giờ chơi 2 tiếng). Chúc bạn chơi vui nhé!`);
    }
    if (r.alternatives && r.alternatives.length) {
      st.options = optionsFromSearch({ alternatives: r.alternatives }); st.chosen = null; st.stage = 'options';
      return out(`Tiếc quá, khung giờ này vừa có người đặt mất rồi 😥. Mình đã tìm ngay ${st.options.length} phương án gần nhất bên dưới, bạn chọn giúp mình nhé!`);
    }
    st.stage = 'idle'; st.chosen = null;
    return out(`Mình chưa đặt được: ${r.message} Bạn thử chọn khung giờ khác nhé.`);
  }

  // --- bóc tách yêu cầu mới ---
  const ext = extractSlots(raw, p);
  const changed = Object.keys(ext).filter((k) => ext[k] !== st.slots[k]);

  if (st.stage === 'options' && st.options.length && !changed.length) {
    const idx = extractChoice(p, st.options);
    if (idx >= 0) {
      st.chosen = st.options[idx]; st.stage = 'contact';
      const o = st.chosen;
      const known = st.customer.name && st.customer.phone ? ` Mình dùng thông tin của lần trước (${st.customer.name} · ${st.customer.phone}) nhé, bạn nhắn "ok" hoặc gửi thông tin mới.` : ' Cho mình xin **họ tên** và **số điện thoại** để giữ sân nhé.';
      return out(`Tuyệt! Bạn chọn **${o.venue} – ${o.court_name}**, ${T.relDay(o.date)} ${o.start_time}–${o.end_time}, ${o.price_text}.${known}`);
    }
  }

  if (changed.length) {
    Object.assign(st.slots, ext);
    st.options = []; st.chosen = null; st.stage = 'idle';
  }
  const s = st.slots;

  if (!s.sport) {
    if (/^(xin chao|chao|hello|hi|alo|hey)\b/.test(p) || !changed.length)
      return out('Chào bạn! Mình là **Mia**, trợ lý đặt sân của SportBook 👋 Mình có thể tìm sân trống, gợi ý phương án thay thế khi sân kín và đặt lịch giúp bạn. Bạn muốn chơi môn gì?', SPORT_CHIPS);
    return out('Bạn muốn chơi môn gì nhé?', SPORT_CHIPS);
  }
  if (!s.date) return out(`${SPORTS[s.sport].name} nhé! Bạn muốn chơi vào ngày nào?`, DATE_CHIPS);
  if (!s.start) return out(`Ok, ${T.relDay(s.date)}. Bạn muốn bắt đầu lúc mấy giờ? (VD: 19:00 hoặc 7 giờ tối)`, TIME_CHIPS);

  const res = call('search_courts', {
    sport: s.sport, date: s.date, start_time: s.start, duration_minutes: s.duration || 60,
    district: s.district, max_total_price_vnd: s.maxPrice,
  });
  if (res.error) {
    if (res.error.code === 'PAST') { delete s.start; delete s.date; }
    if (res.error.code === 'OUT_OF_HOURS') delete s.start;
    if (res.error.code === 'TOO_FAR') delete s.date;
    return out(`Mình chưa tìm được: ${res.error.message} Bạn chọn lại giúp mình nhé.`);
  }
  st.options = optionsFromSearch(res);
  if (!st.options.length) {
    return out(`Rất tiếc, ${lc(res.request.sport_name)} ${T.relDay(res.request.date)} ${res.request.start_time}–${res.request.end_time} đã kín và mình chưa thấy phương án nào gần giờ đó 😥. Bạn thử đổi ngày hoặc đổi môn nhé?`, DATE_CHIPS);
  }
  st.stage = 'options';
  return out(composeSearch(res, s, st.options));
}

module.exports = { respond };
