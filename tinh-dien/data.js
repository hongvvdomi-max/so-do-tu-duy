// Số liệu đầu vào. Khi EVN đổi giá, chỉ sửa tệp này rồi tăng số V trong sw.js.
// Giá điện: Quyết định 2892/QĐ-BCT, áp dụng từ 01/11/2026, đồng/kWh, chưa gồm thuế GTGT.
export const DATA = {
  priceDate: '01/11/2026',
  tariff: {
    // [đến kWh thứ, đơn giá]
    home: {tiers: [[100, 1901], [200, 2289], [400, 2894], [700, 3456], [Infinity, 3844]]},
    // Hạ áp (đến 1 kV)
    biz: {normal: 3089, low: 1880, peak: 5313},
    prod: {normal: 1966, low: 1274, peak: 3586},
  },
  // Thuế GTGT 8% đến hết 31/12/2026, sau đó về 10% nếu không được gia hạn.
  vat: d => (d < new Date(2027, 0, 1) ? 8 : 10),
  // Sản lượng kWh/kWp/năm. evn: true là hệ số PVout 2026 của EVN; false là ước tính của app, cần đối chiếu.
  regions: [
    {id: 'hn', name: 'Hà Nội', y: 912, evn: true},
    {id: 'hp', name: 'Hải Phòng', y: 902, evn: true},
    {id: 'hy', name: 'Hưng Yên', y: 901, evn: true},
    {id: 'qn', name: 'Quảng Ninh', y: 977, evn: true},
    {id: 'mb', name: 'Miền Bắc, tỉnh khác', y: 950, evn: false},
    {id: 'btb', name: 'Thanh Hóa đến Huế', y: 1100, evn: false},
    {id: 'ntb', name: 'Đà Nẵng, Quảng Ngãi', y: 1300, evn: false},
    {id: 'kh', name: 'Khánh Hòa', y: 1450, evn: false},
    {id: 'tn', name: 'Gia Lai, Đắk Lắk', y: 1496, evn: false},
    {id: 'ld', name: 'Lâm Đồng', y: 1583, evn: true},
    {id: 'dn', name: 'Đồng Nai', y: 1496, evn: false},
    {id: 'hcm', name: 'TP.HCM', y: 1426, evn: true},
    {id: 'mt', name: 'Tây Ninh và miền Tây', y: 1400, evn: false},
  ],
  // Giá lắp đặt là số tham khảo trên thị trường, không phải báo giá.
  defaults: {pricePerKwp: 10, battPrice: 4, panelW: 600, growth: 0, sellPrice: 845},
  dayShare: {home: 40, biz: 70, prod: 75},
};
