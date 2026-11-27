'use strict';
// BƯỚC 3 + 4 của kiến trúc: Backend kiểm tra dữ liệu thật + thuật toán tìm sân thay thế.
// Khi tích hợp hệ thống thật: giữ nguyên chữ ký các hàm export, thay thân hàm bằng truy vấn DB.

const { COURTS, DISTRICTS, SPORTS, resolveDistrict } = require('./data');
const T = require('./time');

const MAX_ADVANCE_DAYS = 30;
const CANCEL_MIN_LEAD = 120; // phút
const bookings = [];          // {code, courtId, date, start, end, status, source, customerName, phone, price, createdAt}
const seeded = new Set();

// ---------- dữ liệu đặt chỗ giả lập (deterministic theo sân + ngày) ----------
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const isWeekend = (d) => [0, 6].includes(T.weekday(d));
function isPeakSlot(min, date) {
  if (isWeekend(date)) return min >= 8 * 60 && min < 21 * 60;
  return min >= 17 * 60 && min < 21 * 60;
}
function priceFor(court, date, start, end) {
  let total = 0;
  for (let m = start; m < end; m += 30) total += (isPeakSlot(m, date) ? court.pricePeak : court.priceOff) / 2;
  return Math.round(total);
}

function ensureSeed(court, date) {
  const key = court.id + '|' + date;
  if (seeded.has(key)) return;
  seeded.add(key);
  const rnd = mulberry32(hash(key));
  for (let s = court.open; s < court.close; s += 60) {
    const p = (isPeakSlot(s, date) ? 0.78 : 0.28) * court.popularity;
    if (rnd() < p) bookings.push({ code: 'SEED', courtId: court.id, date, start: s, end: s + 60, status: 'CONFIRMED', source: 'seed' });
  }
}

function isFree(court, date, start, end) {
  ensureSeed(court, date);
  return !bookings.some((b) => b.status === 'CONFIRMED' && b.courtId === court.id && b.date === date && b.start < end && start < b.end);
}

function windowProblem(court, date, start, end) {
  const now = T.nowVN();
  if (date < now.date || (date === now.date && start < now.minutes)) return 'PAST';
  if (date > T.addDays(now.date, MAX_ADVANCE_DAYS)) return 'TOO_FAR';
  if (start < court.open || end > court.close) return 'OUT_OF_HOURS';
  return null;
}

// ---------- helpers ----------
const fail = (code, message, extra = {}) => ({ error: { code, message }, ...extra });
function haversineKm(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const districtOf = (name) => DISTRICTS.find((d) => d.name === name);

function normalizePhone(p) {
  let s = String(p || '').replace(/[\s.\-()]/g, '');
  if (s.startsWith('+84')) s = '0' + s.slice(3);
  return /^0\d{9}$/.test(s) ? s : null;
}

function normalizeRequest(a) {
  const sport = String(a.sport || '').trim();
  if (!SPORTS[sport]) return fail('INVALID_SPORT', `Môn không hợp lệ. Hỗ trợ: ${Object.keys(SPORTS).join(', ')}`);
  if (!T.isDate(a.date)) return fail('INVALID_DATE', 'date phải có dạng YYYY-MM-DD');
  const start = T.parseHM(a.start_time);
  if (start == null) return fail('INVALID_TIME', 'start_time phải có dạng HH:MM (24 giờ)');
  let dur = Number(a.duration_minutes || 60);
  if (!isFinite(dur) || dur <= 0) dur = 60;
  dur = Math.min(240, Math.max(30, Math.ceil(dur / 30) * 30));
  let district = null;
  if (a.district) {
    district = resolveDistrict(a.district);
    if (!district) return fail('INVALID_DISTRICT', `Chưa có sân ở khu vực "${a.district}". Khu vực hiện có: ${DISTRICTS.map((d) => d.name).join(', ')}`);
  }
  const maxTotal = a.max_total_price_vnd ? Number(a.max_total_price_vnd) : null;
  return { req: { sport, date: a.date, start, end: start + dur, dur, district, maxTotal } };
}

function toOption(c, date, start, end) {
  const price = priceFor(c, date, start, end);
  return {
    court_id: c.id, court_name: c.name, venue: c.venue, district: c.district, address: c.address,
    sport: c.sport, indoor: c.indoor, rating: c.rating, features: c.features,
    date, start_time: T.fmtHM(start), end_time: T.fmtHM(end), duration_minutes: end - start,
    price_vnd: price, price_text: T.fmtVND(price),
  };
}

// ---------- BƯỚC 4: thuật toán tìm sân thay thế ----------
// Với mỗi sân cùng môn, thử dịch giờ ±3h (bước 30') trong ngày yêu cầu, và +1/+2 ngày (dịch ít hơn).
// Điểm càng thấp càng tốt:  lệch giờ (1đ / 30') + lệch ngày (8đ / ngày) + khoảng cách (0,7đ / km)
//                           + vượt ngân sách (6đ) − thưởng đánh giá ((rating−4)×2).
function findAlternatives(req, excludeCourtIds = new Set(), limit = 4) {
  const pref = req.district ? districtOf(req.district) : null;
  const cands = [];
  for (const c of COURTS.filter((x) => x.sport === req.sport)) {
    let best = null;
    for (let dayOff = 0; dayOff <= 2; dayOff++) {
      const date = T.addDays(req.date, dayOff);
      const shifts = dayOff === 0
        ? Array.from({ length: 13 }, (_, i) => (i - 6) * 30)
        : [0, -60, 60, -120, 120];
      for (const sh of shifts) {
        const s = req.start + sh, e = s + req.dur;
        if (dayOff === 0 && sh === 0 && excludeCourtIds.has(c.id)) continue;
        if (windowProblem(c, date, s, e) || !isFree(c, date, s, e)) continue;
        const price = priceFor(c, date, s, e);
        const dist = pref ? haversineKm(pref, districtOf(c.district)) : 0;
        const over = req.maxTotal && price > req.maxTotal;
        const score = Math.abs(sh) / 30 + dayOff * 8 + dist * 0.7 + (over ? 6 : 0) - (c.rating - 4) * 2;
        if (!best || score < best.score) best = { c, date, s, e, sh, dayOff, dist, over, score };
      }
    }
    if (best) cands.push(best);
  }
  cands.sort((a, b) => a.score - b.score);

  const perVenue = {}, out = [];
  for (const x of cands) {
    if ((perVenue[x.c.venueId] || 0) >= 2) continue;
    perVenue[x.c.venueId] = (perVenue[x.c.venueId] || 0) + 1;
    const reasons = [];
    if (x.dayOff === 0 && x.sh === 0) reasons.push('Đúng khung giờ bạn muốn');
    if (x.dayOff === 0 && x.sh !== 0) reasons.push(`Lệch giờ: chơi ${T.fmtShift(x.sh)}`);
    if (x.dayOff > 0) reasons.push(`Ngày khác: ${T.fmtDate(x.date)}`);
    if (pref) reasons.push(x.c.district === pref.name ? 'Đúng khu vực bạn chọn' : `Cách ${pref.name} khoảng ${x.dist.toFixed(1)} km`);
    if (x.over) reasons.push('Vượt ngân sách một chút'); else if (req.maxTotal) reasons.push('Trong ngân sách');
    if (x.c.rating >= 4.6) reasons.push(`Đánh giá cao (${x.c.rating}★)`);
    out.push({
      ...toOption(x.c, x.date, x.s, x.e),
      reasons,
      change: { time_shift_minutes: x.sh, day_offset: x.dayOff, distance_km: pref ? +x.dist.toFixed(1) : null },
    });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- API: tìm sân ----------
function searchCourts(args) {
  const n = normalizeRequest(args || {});
  if (n.error) return n;
  const req = n.req;
  const courts = COURTS.filter((c) => c.sport === req.sport);

  const probs = courts.map((c) => windowProblem(c, req.date, req.start, req.end));
  if (probs.every(Boolean)) {
    const p = ['PAST', 'TOO_FAR', 'OUT_OF_HOURS'].find((x) => probs.includes(x));
    const msg = {
      PAST: 'Thời điểm này đã qua. Hãy chọn giờ/ngày trong tương lai.',
      TOO_FAR: `Chỉ nhận đặt trước tối đa ${MAX_ADVANCE_DAYS} ngày.`,
      OUT_OF_HOURS: `Sân mở cửa 06:00–22:00 (giờ kết thúc không được quá 22:00).`,
    }[p];
    return fail(p, msg);
  }

  const exact = [];
  for (const c of courts) {
    if (windowProblem(c, req.date, req.start, req.end) || !isFree(c, req.date, req.start, req.end)) continue;
    if (req.district && c.district !== req.district) continue;
    const o = toOption(c, req.date, req.start, req.end);
    if (req.maxTotal && o.price_vnd > req.maxTotal) continue;
    exact.push(o);
  }
  exact.sort((a, b) => b.rating - a.rating || a.price_vnd - b.price_vnd);

  const out = {
    status: exact.length ? 'AVAILABLE' : 'FULL',
    request: {
      sport: req.sport, sport_name: SPORTS[req.sport].name, date: req.date,
      start_time: T.fmtHM(req.start), end_time: T.fmtHM(req.end), duration_minutes: req.dur,
      district: req.district, max_total_price_vnd: req.maxTotal,
    },
    available: exact.slice(0, 5),
  };
  if (!exact.length || args.include_alternatives) {
    out.alternatives = findAlternatives(req, new Set(exact.map((o) => o.court_id)), 4);
    if (!exact.length && !out.alternatives.length) out.note = 'Không còn sân nào trong khoảng ±3 giờ và 2 ngày tới. Gợi ý khách đổi ngày hoặc đổi môn.';
  }
  return out;
}

// ---------- API: đặt / tra cứu / hủy ----------
function createBooking(a) {
  const court = COURTS.find((c) => c.id === a.court_id);
  if (!court) return { ok: false, error: 'COURT_NOT_FOUND', message: 'Không tìm thấy sân này.' };
  if (!T.isDate(a.date)) return { ok: false, error: 'INVALID_DATE', message: 'Ngày không hợp lệ.' };
  const start = T.parseHM(a.start_time);
  if (start == null) return { ok: false, error: 'INVALID_TIME', message: 'Giờ không hợp lệ.' };
  let dur = Math.min(240, Math.max(30, Math.ceil(Number(a.duration_minutes || 60) / 30) * 30));
  const end = start + dur;
  const name = String(a.customer_name || '').trim();
  if (name.length < 2) return { ok: false, error: 'MISSING_NAME', message: 'Cần họ tên khách hàng.' };
  const phone = normalizePhone(a.phone);
  if (!phone) return { ok: false, error: 'INVALID_PHONE', message: 'Số điện thoại không hợp lệ (cần 10 số, bắt đầu bằng 0).' };

  const prob = windowProblem(court, a.date, start, end);
  if (prob) return { ok: false, error: prob, message: 'Khung giờ này không thể đặt (đã qua, quá xa hoặc ngoài giờ mở cửa).' };

  // Kiểm tra lại ngay trước khi ghi (tránh trường hợp sân vừa bị người khác đặt)
  if (!isFree(court, a.date, start, end)) {
    const req = { sport: court.sport, date: a.date, start, end, dur, district: null, maxTotal: null };
    return { ok: false, error: 'SLOT_TAKEN', message: 'Khung giờ này vừa có người đặt trước.', alternatives: findAlternatives(req, new Set([court.id]), 3) };
  }

  let code;
  do { code = 'SB' + Math.random().toString(36).slice(2, 7).toUpperCase(); } while (bookings.some((b) => b.code === code));
  const price = priceFor(court, a.date, start, end);
  bookings.push({ code, courtId: court.id, date: a.date, start, end, status: 'CONFIRMED', source: 'chatbot', customerName: name, phone, price, note: a.note || '', createdAt: new Date().toISOString() });
  return { ok: true, booking: { code, status: 'CONFIRMED', customer_name: name, phone, ...toOption(court, a.date, start, end) } };
}

const view = (b) => {
  const c = COURTS.find((x) => x.id === b.courtId);
  return { code: b.code, status: b.status, customer_name: b.customerName, ...toOption(c, b.date, b.start, b.end) };
};

function lookupBookings({ phone, code }) {
  const ph = normalizePhone(phone);
  if (!ph) return { ok: false, error: 'INVALID_PHONE', message: 'Cần số điện thoại hợp lệ để tra cứu.' };
  const list = bookings.filter((b) => b.source !== 'seed' && b.phone === ph && (!code || b.code === String(code).toUpperCase()));
  return { ok: true, bookings: list.map(view) };
}

function cancelBooking({ code, phone }) {
  const ph = normalizePhone(phone);
  const b = bookings.find((x) => x.source !== 'seed' && x.code === String(code || '').toUpperCase());
  if (!b || b.phone !== ph) return { ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy đơn khớp mã và số điện thoại này.' };
  if (b.status === 'CANCELLED') return { ok: false, error: 'ALREADY_CANCELLED', message: 'Đơn này đã được hủy trước đó.' };
  const now = T.nowVN();
  const minsLeft = (Date.parse(b.date) - Date.parse(now.date)) / 60000 + b.start - now.minutes;
  if (minsLeft < CANCEL_MIN_LEAD) return { ok: false, error: 'TOO_LATE', message: 'Chỉ hủy miễn phí trước giờ chơi ít nhất 2 tiếng.' };
  b.status = 'CANCELLED';
  return { ok: true, booking: view(b) };
}

function _reset() { bookings.length = 0; seeded.clear(); }

module.exports = { searchCourts, createBooking, lookupBookings, cancelBooking, findAlternatives, normalizePhone, isFree, _reset };
