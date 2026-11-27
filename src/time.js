'use strict';
// Tiện ích ngày giờ (múi giờ Việt Nam) và định dạng tiếng Việt.

const TZ = 'Asia/Ho_Chi_Minh';
let clock = () => new Date();
function setClock(fn) { clock = fn || (() => new Date()); }

function nowVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(clock());
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: (+g('hour')) * 60 + (+g('minute')) };
}

function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
function addDays(s, n) {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function weekday(s) { return new Date(s + 'T00:00:00Z').getUTCDay(); } // 0 = Chủ nhật

const WD = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
function fmtDate(s) { const [, m, d] = s.split('-'); return `${WD[weekday(s)]}, ${d}/${m}`; }
function relDay(s) {
  const diff = Math.round((Date.parse(s) - Date.parse(nowVN().date)) / 864e5);
  if (diff === 0) return 'hôm nay';
  if (diff === 1) return 'ngày mai';
  if (diff === 2) return 'ngày kia';
  return fmtDate(s);
}

function parseHM(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}
function fmtHM(min) { return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); }
function fmtVND(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ'; }
function fmtDuration(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} phút`;
  return m ? `${h} giờ ${m} phút` : `${h} giờ`;
}
function fmtShift(min) {
  const a = Math.abs(min);
  const t = a < 60 ? `${a} phút` : a % 60 === 0 ? `${a / 60} giờ` : `${Math.floor(a / 60)} giờ ${a % 60} phút`;
  return min < 0 ? `sớm hơn ${t}` : `muộn hơn ${t}`;
}

module.exports = { TZ, setClock, nowVN, isDate, addDays, weekday, fmtDate, relDay, parseHM, fmtHM, fmtVND, fmtDuration, fmtShift };
