/*!
 * SportBook Chat Widget — cửa sổ chat nhỏ, nhúng vào bất kỳ trang nào bằng 1 thẻ <script>:
 *
 *   <script src="https://YOUR-SERVER/chat-widget.js"
 *           data-title="Mia · Trợ lý đặt sân"
 *           data-accent="#16a34a"
 *           data-open="false"></script>
 *
 * Tùy chọn: data-api-base (mặc định = origin của file script), data-title, data-accent, data-open.
 * Dùng Shadow DOM nên CSS không ảnh hưởng (và không bị ảnh hưởng bởi) trang chủ.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var cfg = (script && script.dataset) || {};
  var API = (cfg.apiBase || (script && script.src ? new URL(script.src).origin : '')).replace(/\/$/, '');
  var TITLE = cfg.title || 'Mia · Trợ lý đặt sân';
  var ACCENT = cfg.accent || '#16a34a';
  var SESSION = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).slice(0, 36);

  var host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;right:0;bottom:0;';
  document.body.appendChild(host);
  var root = host.attachShadow({ mode: 'open' });

  root.innerHTML =
    '<style>' +
    ':host{all:initial}' +
    '*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}' +
    '.wrap{--a:' + ACCENT + ';--a-soft:color-mix(in srgb,var(--a) 12%,#fff);position:fixed;right:20px;bottom:20px;display:flex;flex-direction:column;align-items:flex-end;gap:12px;font-size:14px;color:#1f2937}' +
    '.launcher{width:60px;height:60px;border-radius:50%;border:0;background:var(--a);color:#fff;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.22);display:grid;place-items:center;transition:transform .15s}' +
    '.launcher:hover{transform:scale(1.06)}.launcher svg{width:28px;height:28px}' +
    '.win{width:372px;max-width:calc(100vw - 24px);height:min(600px,calc(100vh - 110px));background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.26);display:none;flex-direction:column;overflow:hidden;border:1px solid #e5e7eb}' +
    '.win.open{display:flex;animation:pop .18s ease-out}@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}' +
    '.head{background:var(--a);color:#fff;padding:12px 14px;display:flex;align-items:center;gap:10px}' +
    '.av{width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.22);display:grid;place-items:center;font-weight:700;font-size:16px}' +
    '.ht{flex:1;min-width:0}.ht b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.ht small{font-size:11.5px;opacity:.9;display:flex;align-items:center;gap:5px}.ht small i{width:7px;height:7px;border-radius:50%;background:#bbf7d0;display:inline-block}' +
    '.hb{background:transparent;border:0;color:#fff;cursor:pointer;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;opacity:.9}.hb:hover{background:rgba(255,255,255,.18)}.hb svg{width:18px;height:18px}' +
    '.msgs{flex:1;overflow-y:auto;padding:14px 12px;background:#f8fafc;display:flex;flex-direction:column;gap:8px;scroll-behavior:smooth}' +
    '.m{max-width:86%;padding:9px 12px;border-radius:14px;line-height:1.45;word-wrap:break-word;overflow-wrap:anywhere}' +
    '.m p{margin:0}.m p+p,.m p+ul,.m ul+p,.m p+ol{margin-top:6px}.m ul,.m ol{margin:4px 0 0;padding-left:18px}.m li{margin:2px 0}' +
    '.bot{background:#fff;border:1px solid #e5e7eb;border-top-left-radius:4px;align-self:flex-start}' +
    '.me{background:var(--a);color:#fff;border-top-right-radius:4px;align-self:flex-end}' +
    '.typing{display:flex;gap:4px;padding:12px 14px}.typing i{width:7px;height:7px;border-radius:50%;background:#9ca3af;animation:b 1.2s infinite}.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}' +
    '@keyframes b{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}' +
    '.cards{display:flex;flex-direction:column;gap:8px;align-self:stretch}' +
    '.card{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:10px 12px;display:flex;gap:10px;align-items:flex-start}' +
    '.card .n{flex:none;width:22px;height:22px;border-radius:50%;background:var(--a-soft);color:var(--a);font-weight:700;font-size:12px;display:grid;place-items:center;margin-top:1px}' +
    '.card .b{flex:1;min-width:0}.card .t{font-weight:600;font-size:13.5px;line-height:1.3}.card .s{color:#6b7280;font-size:12.5px;margin-top:2px}' +
    '.badge{display:inline-block;font-size:11px;font-weight:600;padding:2px 7px;border-radius:99px;margin-bottom:4px}.ok{background:#dcfce7;color:#166534}.alt{background:#fef3c7;color:#92400e}' +
    '.tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.tags span{font-size:11px;background:#f3f4f6;color:#4b5563;padding:2px 7px;border-radius:99px}' +
    '.row{display:flex;align-items:center;justify-content:space-between;margin-top:8px;gap:8px}.price{font-weight:700;color:var(--a)}.rt{color:#b45309;font-size:12px;margin-left:6px;font-weight:500}' +
    '.pick{border:1px solid var(--a);color:var(--a);background:#fff;border-radius:99px;padding:5px 12px;font-size:12.5px;font-weight:600;cursor:pointer}.pick:hover{background:var(--a);color:#fff}' +
    '.done{background:#f0fdf4;border:1px solid #86efac;border-radius:14px;padding:12px;align-self:stretch}.done h4{margin:0 0 6px;font-size:14px;color:#166534}' +
    '.done .code{font-size:22px;font-weight:800;letter-spacing:2px;color:#14532d;margin:4px 0}.done div{font-size:12.5px;color:#374151;line-height:1.5}' +
    '.chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 2px}.chip{border:1px solid #d1d5db;background:#fff;color:#374151;border-radius:99px;padding:6px 11px;font-size:12.5px;cursor:pointer}.chip:hover{border-color:var(--a);color:var(--a)}' +
    '.foot{display:flex;gap:8px;padding:10px;border-top:1px solid #e5e7eb;background:#fff}' +
    '.foot input{flex:1;border:1px solid #d1d5db;border-radius:99px;padding:10px 14px;font-size:14px;outline:none;min-width:0}.foot input:focus{border-color:var(--a);box-shadow:0 0 0 3px var(--a-soft)}' +
    '.send{width:40px;height:40px;border-radius:50%;border:0;background:var(--a);color:#fff;cursor:pointer;display:grid;place-items:center;flex:none}.send:disabled{opacity:.45;cursor:default}.send svg{width:18px;height:18px}' +
    '.pw{text-align:center;font-size:10.5px;color:#9ca3af;padding:0 0 8px;background:#fff}' +
    '@media(max-width:480px){.wrap{right:12px;bottom:12px}.win{width:calc(100vw - 24px);height:calc(100vh - 96px)}.foot input{font-size:16px}}' +
    '@media(prefers-reduced-motion:reduce){*{animation:none!important;scroll-behavior:auto!important}}' +
    '</style>' +
    '<div class="wrap">' +
    '<section class="win" role="dialog" aria-label="' + esc(TITLE) + '">' +
    '<header class="head"><div class="av">M</div><div class="ht"><b>' + esc(TITLE) + '</b><small><i></i>Đang trực tuyến</small></div>' +
    '<button class="hb" data-act="reset" title="Cuộc trò chuyện mới" aria-label="Cuộc trò chuyện mới"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></button>' +
    '<button class="hb" data-act="close" title="Thu nhỏ" aria-label="Thu nhỏ"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>' +
    '<div class="msgs" aria-live="polite"></div>' +
    '<form class="foot"><input type="text" maxlength="500" placeholder="Nhắn cho Mia, ví dụ: cầu lông 19h mai ở Quận 3" aria-label="Tin nhắn"/>' +
    '<button class="send" type="submit" aria-label="Gửi"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.4-8a.5.5 0 0 0 0-.9L3.4 3.6a.5.5 0 0 0-.7.6L5 11l9 1-9 1-2.3 6.8a.5.5 0 0 0 .7.6z"/></svg></button></form>' +
    '<div class="pw">Trợ lý AI · thông tin sân được kiểm tra theo dữ liệu thật</div>' +
    '</section>' +
    '<button class="launcher" aria-label="Mở chat đặt sân"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg></button>' +
    '</div>';

  var $ = function (s) { return root.querySelector(s); };
  var win = $('.win'), msgs = $('.msgs'), form = $('.foot'), input = form.querySelector('input'), sendBtn = $('.send');
  var busy = false, started = false;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function inline(s) { return s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  function md(text) {
    var html = '', list = null, lines = esc(text).split('\n');
    lines.forEach(function (ln) {
      var m = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(ln);
      if (m) {
        var tag = m[1] ? 'ul' : 'ol';
        if (list !== tag) { if (list) html += '</' + list + '>'; html += '<' + tag + '>'; list = tag; }
        html += '<li>' + inline(m[3]) + '</li>';
      } else {
        if (list) { html += '</' + list + '>'; list = null; }
        if (ln.trim()) html += '<p>' + inline(ln) + '</p>';
      }
    });
    if (list) html += '</' + list + '>';
    return html;
  }

  function scroll() { msgs.scrollTop = msgs.scrollHeight; }
  function clearTransient() {
    msgs.querySelectorAll('.chips,.cards').forEach(function (n) { n.remove(); });
  }
  function addMsg(text, who) {
    var d = document.createElement('div');
    d.className = 'm ' + who;
    if (who === 'me') d.textContent = text; else d.innerHTML = md(text);
    msgs.appendChild(d); scroll(); return d;
  }
  function addTyping() {
    var d = document.createElement('div');
    d.className = 'm bot typing'; d.innerHTML = '<i></i><i></i><i></i>';
    msgs.appendChild(d); scroll(); return d;
  }
  function addChips(list) {
    if (!list || !list.length) return;
    var w = document.createElement('div'); w.className = 'chips';
    list.forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t;
      b.onclick = function () { send(t); };
      w.appendChild(b);
    });
    msgs.appendChild(w); scroll();
  }
  function addCards(cards) {
    if (!cards || !cards.length) return;
    var w = document.createElement('div'); w.className = 'cards';
    cards.forEach(function (c, i) {
      var el = document.createElement('div'); el.className = 'card';
      el.innerHTML =
        '<div class="n">' + (i + 1) + '</div><div class="b">' +
        '<span class="badge ' + (c.badge === 'Còn sân' ? 'ok' : 'alt') + '">' + esc(c.badge) + '</span>' +
        '<div class="t">' + esc(c.title) + '</div><div class="s">' + esc(c.subtitle) + '</div>' +
        (c.tags && c.tags.length ? '<div class="tags">' + c.tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="row"><span><span class="price">' + esc(c.price) + '</span><span class="rt">★ ' + esc(c.rating) + '</span></span>' +
        '<button type="button" class="pick">Chọn sân này</button></div></div>';
      el.querySelector('.pick').onclick = function () { send(c.prompt); };
      w.appendChild(el);
    });
    msgs.appendChild(w); scroll();
  }
  function addBooking(b) {
    if (!b) return;
    var d = document.createElement('div'); d.className = 'done';
    d.innerHTML = '<h4>✓ Đặt sân thành công</h4><div class="code">' + esc(b.code) + '</div>' +
      '<div><b>' + esc(b.title) + '</b><br>' + esc(b.when) + '<br>' + esc(b.address) + '<br>Tổng tiền: <b>' + esc(b.price) + '</b> · ' + esc(b.name) + '</div>';
    msgs.appendChild(d); scroll();
  }

  function setBusy(v) { busy = v; sendBtn.disabled = v; input.disabled = v; if (!v) input.focus(); }

  async function send(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    clearTransient();
    addMsg(text, 'me');
    input.value = '';
    setBusy(true);
    var typing = addTyping();
    try {
      var res = await fetch(API + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: SESSION, message: text }) });
      var data = await res.json();
      typing.remove();
      if (!res.ok) { addMsg(data.error || 'Có lỗi xảy ra, bạn thử lại giúp mình nhé.', 'bot'); }
      else {
        if (data.reply) addMsg(data.reply, 'bot');
        addCards(data.cards); addBooking(data.booking); addChips(data.chips);
      }
    } catch (e) {
      typing.remove();
      addMsg('Mất kết nối tới máy chủ. Bạn kiểm tra mạng rồi thử lại nhé.', 'bot');
    }
    setBusy(false);
  }

  function greet() {
    msgs.innerHTML = '';
    addMsg('Chào bạn 👋 Mình là **Mia**. Bạn cho mình biết **môn**, **giờ** và **khu vực** muốn chơi, mình tìm sân trống và đặt lịch giúp bạn nhé!', 'bot');
    addChips(['Cầu lông tối nay 19h', 'Bóng đá mini cuối tuần', 'Pickleball sáng mai 2 tiếng']);
  }
  async function reset() {
    try { await fetch(API + '/api/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: SESSION }) }); } catch (e) { /* bỏ qua */ }
    SESSION = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).slice(0, 36);
    greet();
  }
  function open() { win.classList.add('open'); if (!started) { started = true; greet(); } setTimeout(function () { input.focus(); }, 50); }
  function close() { win.classList.remove('open'); }

  $('.launcher').onclick = function () { win.classList.contains('open') ? close() : open(); };
  root.querySelector('[data-act="close"]').onclick = close;
  root.querySelector('[data-act="reset"]').onclick = reset;
  form.addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  if (cfg.open === 'true') open();

  window.SportBookChat = { open: open, close: close, send: send, reset: reset };
})();
