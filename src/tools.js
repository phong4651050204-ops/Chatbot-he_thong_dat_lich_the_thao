'use strict';
// BƯỚC 2: định nghĩa các "function" mà LLM được phép gọi (Function Calling / Tool Use).
// LLM chỉ bóc tách tham số; mọi dữ liệu thật đều do backend (booking.js) trả về.

const { SPORTS, DISTRICTS } = require('./data');
const B = require('./booking');

const sportIds = Object.keys(SPORTS);
const districtNames = DISTRICTS.map((d) => d.name);

const TOOLS = [
  {
    name: 'search_courts',
    description:
      'Kiểm tra sân còn trống trong database thật theo môn, ngày, giờ bắt đầu, thời lượng và khu vực. ' +
      'Nếu hết sân đúng yêu cầu, kết quả tự động kèm `alternatives` (sân/giờ/ngày thay thế đã xếp hạng, có `reasons`). ' +
      'Đặt include_alternatives=true khi khách muốn xem thêm lựa chọn khác dù vẫn còn sân.',
    parameters: {
      type: 'object',
      properties: {
        sport: { type: 'string', enum: sportIds, description: 'Môn thể thao: ' + sportIds.map((id) => `${id} = ${SPORTS[id].name}`).join('; ') },
        date: { type: 'string', description: 'Ngày chơi, định dạng YYYY-MM-DD (tự quy đổi "mai", "thứ 7"... dựa trên ngày hôm nay).' },
        start_time: { type: 'string', description: 'Giờ bắt đầu 24h, định dạng HH:MM, ví dụ 19:00.' },
        duration_minutes: { type: 'integer', description: 'Thời lượng (phút), bội số của 30. Mặc định 60.' },
        district: { type: 'string', description: 'Khu vực khách muốn (tùy chọn). Hiện có: ' + districtNames.join(', ') },
        max_total_price_vnd: { type: 'integer', description: 'Ngân sách tối đa cho cả lượt đặt, VND (tùy chọn).' },
        include_alternatives: { type: 'boolean', description: 'Có kèm phương án thay thế hay không.' },
      },
      required: ['sport', 'date', 'start_time'],
    },
  },
  {
    name: 'create_booking',
    description:
      'Tạo lịch đặt sân. CHỈ gọi sau khi khách đã xác nhận rõ ràng sân, ngày, giờ, thời lượng VÀ đã cung cấp họ tên + số điện thoại. ' +
      'Backend sẽ kiểm tra lại sân trống; nếu vừa bị đặt mất sẽ trả về lỗi SLOT_TAKEN kèm phương án thay thế.',
    parameters: {
      type: 'object',
      properties: {
        court_id: { type: 'string', description: 'court_id lấy từ kết quả search_courts.' },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        start_time: { type: 'string', description: 'HH:MM' },
        duration_minutes: { type: 'integer' },
        customer_name: { type: 'string' },
        phone: { type: 'string', description: 'Số điện thoại Việt Nam, 10 số.' },
        note: { type: 'string', description: 'Ghi chú của khách (tùy chọn).' },
      },
      required: ['court_id', 'date', 'start_time', 'duration_minutes', 'customer_name', 'phone'],
    },
  },
  {
    name: 'lookup_booking',
    description: 'Tra cứu các lịch đã đặt qua chatbot theo số điện thoại (có thể kèm mã đặt sân).',
    parameters: {
      type: 'object',
      properties: { phone: { type: 'string' }, code: { type: 'string', description: 'Mã đặt sân dạng SBxxxxx (tùy chọn).' } },
      required: ['phone'],
    },
  },
  {
    name: 'cancel_booking',
    description: 'Hủy lịch đã đặt. Cần mã đặt sân + số điện thoại. Chỉ hủy được trước giờ chơi ít nhất 2 tiếng. Chỉ gọi khi khách yêu cầu hủy rõ ràng.',
    parameters: {
      type: 'object',
      properties: { code: { type: 'string' }, phone: { type: 'string' } },
      required: ['code', 'phone'],
    },
  },
];

const HANDLERS = {
  search_courts: B.searchCourts,
  create_booking: B.createBooking,
  lookup_booking: B.lookupBookings,
  cancel_booking: B.cancelBooking,
};

function execute(name, args) {
  const fn = HANDLERS[name];
  if (!fn) return { error: { code: 'UNKNOWN_TOOL', message: `Không có công cụ ${name}` } };
  try {
    return fn(args || {});
  } catch (e) {
    console.error(`[tool:${name}]`, e);
    return { error: { code: 'INTERNAL', message: 'Lỗi hệ thống khi xử lý yêu cầu.' } };
  }
}

module.exports = { TOOLS, execute };
