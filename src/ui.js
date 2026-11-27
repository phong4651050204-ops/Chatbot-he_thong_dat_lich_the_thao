'use strict';
// Biến kết quả tool thành "thẻ" (cards) để widget hiển thị bên dưới tin nhắn của bot.

const T = require('./time');

// Danh sách lựa chọn theo thứ tự hiển thị (tối đa 4). Mock dùng cùng thứ tự để hiểu "chọn số 2".
function optionsFromSearch(out) {
  if (!out || out.error) return [];
  const list = [];
  for (const o of (out.available || []).slice(0, 4)) list.push({ ...o, kind: 'available' });
  for (const o of out.alternatives || []) {
    if (list.length >= 4) break;
    list.push({ ...o, kind: 'alternative' });
  }
  return list;
}

function cardOf(o) {
  return {
    court_id: o.court_id,
    title: `${o.venue} · ${o.court_name}`,
    subtitle: `${o.district} · ${T.fmtDate(o.date)} · ${o.start_time}–${o.end_time}`,
    price: o.price_text,
    rating: o.rating,
    badge: o.kind === 'available' ? 'Còn sân' : 'Gợi ý thay thế',
    tags: (o.reasons || (o.indoor ? ['Trong nhà'] : [])).slice(0, 3),
    prompt: `Mình chọn ${o.venue} - ${o.court_name}, ${T.fmtDate(o.date)} lúc ${o.start_time}`,
  };
}

function buildUi(events) {
  let cards = [], booking = null;
  for (const ev of events || []) {
    if (ev.name === 'search_courts') {
      cards = optionsFromSearch(ev.output).map(cardOf);
    } else if (ev.name === 'create_booking') {
      if (ev.output && ev.output.ok) {
        const b = ev.output.booking;
        booking = { code: b.code, title: `${b.venue} · ${b.court_name}`, when: `${T.fmtDate(b.date)} · ${b.start_time}–${b.end_time}`, address: `${b.address}, ${b.district}`, price: b.price_text, name: b.customer_name };
        cards = [];
      } else if (ev.output && ev.output.alternatives) {
        cards = optionsFromSearch({ alternatives: ev.output.alternatives }).map(cardOf);
      }
    }
  }
  return { cards, booking };
}

module.exports = { optionsFromSearch, cardOf, buildUi };
