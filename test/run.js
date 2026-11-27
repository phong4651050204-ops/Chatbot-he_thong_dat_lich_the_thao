'use strict';
// Chạy: npm test   (không cần API key, không cần mạng)
const assert = require('assert');
process.env.LLM_PROVIDER = 'mock';

const B = require('../src/booking');
const T = require('../src/time');
const mock = require('../src/mock');
const { buildUi } = require('../src/ui');
const { systemPrompt } = require('../src/llm');
const { TOOLS } = require('../src/tools');

let pass = 0;
const test = (name, fn) => { fn(); pass++; console.log('  ✓', name); };
const today = T.nowVN().date;

// tìm một khung giờ đã kín để test kịch bản "hết sân"
function findFull(sport, district) {
  for (let d = 0; d < 7; d++) {
    const date = T.addDays(today, d);
    for (const h of ['18:00', '19:00', '20:00']) {
      const r = B.searchCourts({ sport, date, start_time: h, duration_minutes: 60, district });
      if (r.status === 'FULL') return { date, h, r };
    }
  }
  throw new Error('Không tìm thấy khung giờ kín để test');
}

console.log('Backend');
test('tìm sân trống trả về dữ liệu đầy đủ', () => {
  const r = B.searchCourts({ sport: 'badminton', date: T.addDays(today, 3), start_time: '10:00', duration_minutes: 60 });
  assert.strictEqual(r.status, 'AVAILABLE');
  assert.ok(r.available.length > 0 && r.available[0].price_vnd > 0 && r.available[0].court_id);
});
test('sân kín → có phương án thay thế, không trùng sân đang bận', () => {
  const { r, date, h } = findFull('football', 'Bình Thạnh');
  assert.ok(r.alternatives.length > 0, 'phải có sân thay thế');
  for (const a of r.alternatives) {
    const sameAsRequest = a.date === date && a.start_time === h;
    if (sameAsRequest) assert.notStrictEqual(a.district, 'Bình Thạnh');
    assert.ok(a.reasons.length > 0);
  }
});
test('giờ ngoài giờ mở cửa / đã qua bị từ chối rõ ràng', () => {
  assert.strictEqual(B.searchCourts({ sport: 'tennis', date: T.addDays(today, 1), start_time: '21:30', duration_minutes: 60 }).error.code, 'OUT_OF_HOURS');
  assert.strictEqual(B.searchCourts({ sport: 'tennis', date: T.addDays(today, -1), start_time: '10:00' }).error.code, 'PAST');
  assert.strictEqual(B.searchCourts({ sport: 'golf', date: today, start_time: '10:00' }).error.code, 'INVALID_SPORT');
});
test('ngân sách được áp dụng', () => {
  const r = B.searchCourts({ sport: 'badminton', date: T.addDays(today, 4), start_time: '10:00', duration_minutes: 60, max_total_price_vnd: 75000 });
  r.available.forEach((o) => assert.ok(o.price_vnd <= 75000));
});
test('đặt sân → chặn đặt trùng (SLOT_TAKEN) → có sân thay thế → hủy → đặt lại được', () => {
  const date = T.addDays(today, 5);
  const s = B.searchCourts({ sport: 'pickleball', date, start_time: '09:00', duration_minutes: 60 });
  const c = s.available[0];
  const args = { court_id: c.court_id, date, start_time: '09:00', duration_minutes: 60, customer_name: 'Nguyễn Văn A', phone: '0901 234 567' };
  const a = B.createBooking(args);
  assert.ok(a.ok && /^SB[A-Z0-9]{5}$/.test(a.booking.code));
  const dup = B.createBooking({ ...args, customer_name: 'Người khác', phone: '0912345678' });
  assert.strictEqual(dup.error, 'SLOT_TAKEN');
  assert.ok(Array.isArray(dup.alternatives));
  assert.strictEqual(B.createBooking({ ...args, phone: '123' }).error, 'INVALID_PHONE');
  assert.strictEqual(B.cancelBooking({ code: a.booking.code, phone: '0999999999' }).error, 'NOT_FOUND');
  assert.ok(B.cancelBooking({ code: a.booking.code, phone: '0901234567' }).ok);
  assert.ok(B.createBooking({ ...args, customer_name: 'Người khác', phone: '0912345678' }).ok);
});

console.log('Function calling');
test('mọi tool có schema hợp lệ và system prompt chứa ngày hôm nay', () => {
  TOOLS.forEach((t) => { assert.ok(t.name && t.description && t.parameters.type === 'object'); t.parameters.required.forEach((k) => assert.ok(t.parameters.properties[k], `${t.name}.${k}`)); });
  assert.ok(systemPrompt().includes(today));
});

console.log('Hội thoại đầu-cuối (chế độ demo)');
function chat(session, text) {
  const r = mock.respond(session, text);
  return { ...r, ui: buildUi(r.events), tools: r.events.map((e) => e.name) };
}
test('luồng đủ: hỏi thiếu thông tin → tìm sân → chọn → liên hệ → xác nhận → có mã', () => {
  const s = { history: [], mock: null };
  let r = chat(s, 'chào bạn');
  assert.ok(/môn gì/i.test(r.text));
  r = chat(s, 'mình muốn đặt cầu lông');
  assert.ok(/ngày nào/i.test(r.text));
  r = chat(s, 'ngày mai');
  assert.ok(/mấy giờ/i.test(r.text));
  r = chat(s, '7 giờ tối, chơi 2 tiếng, quận 3');
  assert.deepStrictEqual(r.tools, ['search_courts']);
  assert.strictEqual(r.events[0].input.start_time, '19:00');
  assert.strictEqual(r.events[0].input.duration_minutes, 120);
  assert.strictEqual(r.events[0].input.district, 'Quận 3');
  assert.strictEqual(r.events[0].input.date, T.addDays(today, 1));
  assert.ok(r.ui.cards.length > 0, 'phải có thẻ gợi ý');
  r = chat(s, 'chọn số 1');
  assert.ok(/họ tên/i.test(r.text));
  r = chat(s, 'Tên là Trần Minh, sđt 0987 654 321');
  assert.ok(/đồng ý/i.test(r.text) && r.text.includes('Trần Minh') && r.text.includes('0987654321'));
  r = chat(s, 'đồng ý');
  assert.deepStrictEqual(r.tools, ['create_booking']);
  assert.ok(r.ui.booking && /^SB/.test(r.ui.booking.code));
  assert.ok(r.text.includes(r.ui.booking.code));
});
test('một câu đủ thông tin → tìm ngay; sân kín → báo kín + phương án thay thế', () => {
  const { date, h } = findFull('football', 'Bình Thạnh');
  const rel = date === today ? 'hôm nay' : `ngày ${date.split('-')[2]}/${date.split('-')[1]}`;
  const s = { history: [], mock: null };
  const r = chat(s, `Đặt sân bóng đá mini ${rel} lúc ${h.replace(':', 'h')} ở Bình Thạnh`);
  assert.deepStrictEqual(r.tools, ['search_courts']);
  assert.strictEqual(r.events[0].output.status, 'FULL');
  assert.ok(/đã kín/i.test(r.text));
  assert.ok(r.ui.cards.length > 0 && r.ui.cards.every((c) => c.badge === 'Gợi ý thay thế'));
});
test('đổi ý giữa chừng (đổi giờ) → tìm lại', () => {
  const s = { history: [], mock: null };
  chat(s, 'cầu lông ngày mai 19h');
  const r = chat(s, 'đổi sang 8h sáng đi');
  assert.strictEqual(r.events[0].input.start_time, '08:00');
});
test('hiểu ngân sách, "5h chiều", "thứ 7"', () => {
  const s = { history: [], mock: null };
  const r = chat(s, 'tennis thứ 7 5h chiều dưới 250k');
  assert.strictEqual(r.events[0].input.start_time, '17:00');
  assert.strictEqual(r.events[0].input.max_total_price_vnd, 250000);
  assert.strictEqual(T.weekday(r.events[0].input.date), 6);
});
test('hủy lịch qua chat cần mã + số điện thoại', () => {
  const date = T.addDays(today, 6);
  const c = B.searchCourts({ sport: 'tennis', date, start_time: '10:00' }).available[0];
  const b = B.createBooking({ court_id: c.court_id, date, start_time: '10:00', duration_minutes: 60, customer_name: 'Lê Hoa', phone: '0933000111' });
  const s = { history: [], mock: null };
  let r = chat(s, 'mình muốn hủy lịch');
  assert.ok(/mã đặt sân/i.test(r.text));
  r = chat(s, `mã ${b.booking.code}`);
  assert.ok(/số điện thoại/i.test(r.text));
  r = chat(s, '0933 000 111');
  assert.ok(/đã hủy/i.test(r.text));
});

console.log(`\nTất cả ${pass} bài test đạt.`);
