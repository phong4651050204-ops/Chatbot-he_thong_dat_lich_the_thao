'use strict';
// DỮ LIỆU MẪU. Khi tích hợp thật, thay phần này bằng truy vấn database của hệ thống đặt sân.

const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

const SPORTS = {
  football:   { name: 'Bóng đá mini', aliases: ['bong da', 'da bong', 'da banh', 'futsal', 'san mini', 'san 5', 'san 7'] },
  badminton:  { name: 'Cầu lông',     aliases: ['cau long'] },
  pickleball: { name: 'Pickleball',   aliases: ['pickleball', 'pickle ball', 'pickle'] },
  tennis:     { name: 'Tennis',       aliases: ['tennis', 'quan vot'] },
  basketball: { name: 'Bóng rổ',      aliases: ['bong ro'] },
};

// Tọa độ trung tâm quận để tính khoảng cách khi tìm sân thay thế.
const DISTRICTS = [
  { name: 'Quận 1',     lat: 10.7769, lng: 106.7009, aliases: ['quan 1', 'q1', 'q.1'] },
  { name: 'Quận 3',     lat: 10.7843, lng: 106.6844, aliases: ['quan 3', 'q3', 'q.3'] },
  { name: 'Quận 7',     lat: 10.7340, lng: 106.7220, aliases: ['quan 7', 'q7', 'q.7', 'phu my hung'] },
  { name: 'Bình Thạnh', lat: 10.8106, lng: 106.7091, aliases: ['binh thanh'] },
  { name: 'Gò Vấp',     lat: 10.8386, lng: 106.6652, aliases: ['go vap'] },
  { name: 'Thủ Đức',    lat: 10.8494, lng: 106.7537, aliases: ['thu duc'] },
  { name: 'Tân Bình',   lat: 10.8015, lng: 106.6527, aliases: ['tan binh'] },
  { name: 'Phú Nhuận',  lat: 10.7992, lng: 106.6802, aliases: ['phu nhuan'] },
];

const VENUES = [
  { id: 'v1', name: 'Sân Thanh Đa',            district: 'Bình Thạnh', address: '12 Bình Quới, P.28',          rating: 4.6, features: ['Bãi giữ xe ô tô', 'Phòng tắm', 'Căn tin', 'Đèn LED'] },
  { id: 'v2', name: 'Liên Hợp Sân Gò Vấp',     district: 'Gò Vấp',     address: '88 Quang Trung, P.10',        rating: 4.3, features: ['Bãi giữ xe', 'Căn tin', 'Đèn LED'] },
  { id: 'v3', name: 'CLB Cầu Lông Sài Gòn',    district: 'Quận 3',     address: '45 Võ Văn Tần, P.6',          rating: 4.8, features: ['Thảm chuyên dụng', 'Điều hòa', 'Cho thuê vợt', 'Phòng tắm'] },
  { id: 'v4', name: 'Phú Mỹ Hưng Sports Hub',  district: 'Quận 7',     address: 'Nguyễn Văn Linh, P.Tân Phong', rating: 4.7, features: ['Bãi giữ xe ô tô', 'Phòng tắm', 'Cà phê', 'Cho thuê vợt'] },
  { id: 'v5', name: 'Thủ Đức Arena',           district: 'Thủ Đức',    address: '200 Võ Văn Ngân, P.Bình Thọ', rating: 4.5, features: ['Bãi giữ xe ô tô', 'Phòng tắm', 'Căn tin', 'Đèn LED'] },
  { id: 'v6', name: 'Tân Bình Pickleball Club', district: 'Tân Bình',  address: '30 Cộng Hòa, P.4',            rating: 4.4, features: ['Cho thuê vợt', 'Cà phê', 'Mái che'] },
  { id: 'v7', name: 'Quận 1 Tennis Center',    district: 'Quận 1',     address: '2 Nguyễn Bỉnh Khiêm, P.Bến Nghé', rating: 4.2, features: ['Huấn luyện viên', 'Phòng thay đồ', 'Căn tin'] },
  { id: 'v8', name: 'Phú Nhuận Sport Center',  district: 'Phú Nhuận',  address: '15 Phan Xích Long, P.2',      rating: 4.5, features: ['Trong nhà', 'Điều hòa', 'Phòng tắm', 'Cho thuê vợt'] },
];

// giá: VND / giờ. priceOff = giờ thường, pricePeak = giờ cao điểm (17h-21h, cả ngày cuối tuần 8h-21h)
// pop = độ "hot" của sân (dùng để tạo dữ liệu đặt chỗ giả lập)
const raw = [
  // Bóng đá mini
  ['c1',  'v1', 'Sân 1 (5 người)', 'football', 250000, 400000, { pop: 0.97 }],
  ['c2',  'v1', 'Sân 2 (7 người)', 'football', 400000, 650000, { pop: 0.95 }],
  ['c3',  'v2', 'Sân A (5 người)', 'football', 220000, 350000, { pop: 0.9 }],
  ['c4',  'v2', 'Sân B (7 người)', 'football', 350000, 550000, { pop: 0.85 }],
  ['c5',  'v5', 'Sân 1 (5 người)', 'football', 260000, 420000, { pop: 0.8 }],
  ['c6',  'v5', 'Sân 2 (7 người)', 'football', 420000, 680000, { pop: 0.75 }],
  // Cầu lông
  ['c7',  'v3', 'Sân 1', 'badminton', 70000, 110000, { indoor: true, pop: 0.95 }],
  ['c8',  'v3', 'Sân 2', 'badminton', 70000, 110000, { indoor: true, pop: 0.92 }],
  ['c9',  'v3', 'Sân 3', 'badminton', 70000, 110000, { indoor: true, pop: 0.9 }],
  ['c10', 'v3', 'Sân 4', 'badminton', 70000, 110000, { indoor: true, pop: 0.85 }],
  ['c11', 'v4', 'Sân 1', 'badminton', 90000, 140000, { indoor: true, pop: 0.8 }],
  ['c12', 'v4', 'Sân 2', 'badminton', 90000, 140000, { indoor: true, pop: 0.75 }],
  ['c13', 'v8', 'Sân 1', 'badminton', 80000, 120000, { indoor: true, pop: 0.7 }],
  ['c14', 'v8', 'Sân 2', 'badminton', 80000, 120000, { indoor: true, pop: 0.65 }],
  // Pickleball
  ['c15', 'v6', 'Sân 1', 'pickleball', 120000, 180000, { pop: 0.85 }],
  ['c16', 'v6', 'Sân 2', 'pickleball', 120000, 180000, { pop: 0.8 }],
  ['c17', 'v6', 'Sân 3', 'pickleball', 120000, 180000, { pop: 0.7 }],
  ['c18', 'v4', 'Sân Pickleball', 'pickleball', 140000, 200000, { pop: 0.75 }],
  // Tennis
  ['c19', 'v7', 'Sân 1', 'tennis', 180000, 280000, { pop: 0.8 }],
  ['c20', 'v7', 'Sân 2', 'tennis', 180000, 280000, { pop: 0.7 }],
  ['c21', 'v5', 'Sân Tennis', 'tennis', 200000, 300000, { pop: 0.65 }],
  // Bóng rổ
  ['c22', 'v8', 'Sân trong nhà', 'basketball', 300000, 450000, { indoor: true, pop: 0.7 }],
  ['c23', 'v5', 'Sân ngoài trời', 'basketball', 250000, 380000, { pop: 0.6 }],
];

const venueById = Object.fromEntries(VENUES.map((v) => [v.id, v]));
const COURTS = raw.map(([id, venueId, name, sport, priceOff, pricePeak, o]) => {
  const v = venueById[venueId];
  return {
    id, venueId, name, sport, priceOff, pricePeak,
    open: 6 * 60, close: 22 * 60,
    indoor: !!o.indoor, popularity: o.pop ?? 0.7,
    venue: v.name, district: v.district, address: v.address, rating: v.rating, features: v.features,
  };
});

function resolveDistrict(input) {
  const p = plain(input).trim();
  if (!p) return null;
  for (const d of DISTRICTS) {
    if (plain(d.name) === p || d.aliases.includes(p)) return d.name;
  }
  return null;
}

module.exports = { plain, SPORTS, DISTRICTS, VENUES, COURTS, resolveDistrict };
