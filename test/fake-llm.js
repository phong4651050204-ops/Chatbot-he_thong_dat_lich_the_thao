'use strict';
// Kiểm tra vòng lặp Function Calling của cả hai nhà cung cấp bằng một "LLM giả" chạy cục bộ.
// Chạy: node test/fake-llm.js
const assert = require('assert');
const http = require('http');
const T = require('../src/time');

const today = T.nowVN().date;
const tomorrow = T.addDays(today, 1);
const calls = { anthropic: [], openai: [] };

const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const b = JSON.parse(body);
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/messages') {
      calls.anthropic.push(b);
      const last = b.messages[b.messages.length - 1];
      if (typeof last.content === 'string') {
        // lượt 1: LLM "bóc tách" yêu cầu và gọi tool
        return res.end(JSON.stringify({ stop_reason: 'tool_use', content: [
          { type: 'text', text: 'Để mình kiểm tra sân nhé.' },
          { type: 'tool_use', id: 'tu_1', name: 'search_courts', input: { sport: 'badminton', date: tomorrow, start_time: '19:00', duration_minutes: 60 } },
        ] }));
      }
      // lượt 2: nhận tool_result → tư vấn
      const tr = last.content[0];
      assert.strictEqual(tr.type, 'tool_result'); assert.strictEqual(tr.tool_use_id, 'tu_1');
      const out = JSON.parse(tr.content);
      return res.end(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: `Có ${out.available.length} sân, mình gợi ý ${out.available[0].venue}.` }] }));
    }
    if (req.url === '/chat/completions') {
      calls.openai.push(b);
      assert.strictEqual(b.messages[0].role, 'system');
      const last = b.messages[b.messages.length - 1];
      if (last.role === 'user') {
        return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [
          { id: 'call_1', type: 'function', function: { name: 'search_courts', arguments: JSON.stringify({ sport: 'badminton', date: tomorrow, start_time: '19:00' }) } },
        ] } }] }));
      }
      assert.strictEqual(last.role, 'tool'); assert.strictEqual(last.tool_call_id, 'call_1');
      const out = JSON.parse(last.content);
      return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `Có ${out.available.length} sân, mình gợi ý ${out.available[0].venue}.` } }] }));
    }
    res.statusCode = 404; res.end('{}');
  });
});

fake.listen(0, async () => {
  const port = fake.address().port;
  try {
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
    process.env.OPENAI_BASE_URL = `http://127.0.0.1:${port}`;
    for (const prov of ['anthropic', 'openai']) {
      process.env.LLM_PROVIDER = prov;
      process.env.ANTHROPIC_API_KEY = 'test'; process.env.OPENAI_API_KEY = 'test';
      delete require.cache[require.resolve('../src/llm')];
      const { respond } = require('../src/llm');
      const { buildUi } = require('../src/ui');
      const session = { history: [], mock: null };
      const r = await respond(session, 'Đặt cầu lông 19h mai');
      assert.strictEqual(r.mode, prov);
      assert.deepStrictEqual(r.events.map((e) => e.name), ['search_courts']);
      assert.ok(/Có \d+ sân/.test(r.text), r.text);
      assert.ok(buildUi(r.events).cards.length > 0);
      console.log(`  ✓ ${prov}: tool call → backend → tư vấn  |  "${r.text}"`);
      // lượt 2 phải giữ lịch sử hợp lệ
      const r2 = await respond(session, 'còn sân nào khác không?');
      assert.strictEqual(r2.mode, prov);
      console.log(`  ✓ ${prov}: lượt thứ 2 giữ đúng lịch sử (${session.history.length} message)`);
    }
    // LLM lỗi → tự chuyển sang dự phòng, lịch sử không bị hỏng
    process.env.LLM_PROVIDER = 'anthropic'; process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:1';
    delete require.cache[require.resolve('../src/llm')];
    const { respond } = require('../src/llm');
    const s = { history: [], mock: null };
    const r = await respond(s, 'chào');
    assert.strictEqual(r.mode, 'fallback'); assert.strictEqual(s.history.length, 0);
    console.log('  ✓ LLM lỗi mạng → fallback, lịch sử được hoàn tác');
    console.log('\nFunction-calling OK');
  } catch (e) { console.error('✗', e); process.exitCode = 1; }
  fake.close();
});
