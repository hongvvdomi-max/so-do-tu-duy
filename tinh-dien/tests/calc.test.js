import test from 'node:test';
import assert from 'node:assert/strict';
import {homeBill, kwhFromBill, monthlyBill, plan, recommend, year} from '../calc.js';
import {DATA} from '../data.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} khác ${b}`);
const base = {...DATA.defaults, type: 'home', kwh: 600, day: 40, vat: 8, yield: 1426, batt: 0, roof: 0,
  pricePerKwp: 10e6, battPrice: 4e6, sell: false};

test('hóa đơn 5 bậc, tính tay', () => {
  near(homeBill(100, 0), 190100);
  near(homeBill(300, 0), 190100 + 228900 + 289400);
  near(homeBill(800, 8), (190100 + 228900 + 578800 + 1036800 + 384400) * 1.08);
  assert.equal(homeBill(0, 8), 0);
});

test('đổi tiền sang kWh rồi đổi lại ra đúng số tiền', () => {
  for (const t of ['home', 'biz', 'prod']) for (const m of [50e3, 419000 * 1.08, 1.5e6, 9e6])
    near(monthlyBill(t, kwhFromBill(t, m, 55, 8), 55, 8), m);
});

test('điện phát = tự dùng + hao pin + dư', () => {
  for (const batt of [0, 5, 50]) {
    const r = year({...base, batt}, 6);
    near(r.total, r.used + r.fromBatt / 0.9 - r.fromBatt + r.spare);
    near(r.total, 6 * 1426);
    assert.ok(r.used <= base.kwh * 12);
  }
});

test('tiết kiệm không vượt quá hóa đơn', () => {
  for (const type of ['home', 'biz', 'prod']) {
    const o = {...base, type, batt: 500}, r = year(o, 500);
    assert.ok(r.saving <= 12 * monthlyBill(type, o.kwh, o.day, o.vat) * (1 + 1e-9));
  }
});

test('không bán điện dư thì không có tiền bán; bán thì tối đa 50%', () => {
  assert.equal(year(base, 20).income, 0);
  const r = year({...base, sell: true}, 20);
  near(r.sold, r.total * 0.5);
});

test('gợi ý tăng theo mức dùng, dừng ở giới hạn mái, bằng 0 khi quá đắt', () => {
  assert.ok(recommend({...base, kwh: 1500}) > recommend(base) && recommend(base) > 0);
  assert.equal(recommend({...base, kwh: 1500, roof: 12}), 4);
  assert.equal(plan({...base, kwh: 1500, roof: 12}).roofLimited, true);
  assert.equal(recommend({...base, pricePerKwp: 100e6}), 0);
});

test('hoàn vốn khớp với dòng tiền', () => {
  const p = plan(base), y = Math.floor(p.payback);
  assert.ok(p.flow[y] < 0 && p.flow[y + 1] >= 0);
  assert.equal(p.flow.length, 21);
  assert.equal(plan({...base, pricePerKwp: 100e6}, 5).payback, null);
});

test('hệ rất lớn vẫn ra gợi ý', () => assert.ok(recommend({...base, type: 'prod', kwh: 1e6, day: 75}) > 100));

test('xưởng lớn, mái nhỏ: gợi ý kín mái', () => {
  const o = {...base, type: 'prod', kwh: 1e6, day: 75};
  assert.equal(recommend({...o, roof: 6}), 2);
  assert.equal(recommend({...o, roof: 4000}), 1333);
});

test('biểu giá tự đặt được dùng ở mọi chỗ', () => {
  const x2 = {home: {tiers: DATA.tariff.home.tiers.map(([k, p]) => [k, p * 2])}};
  for (const t of ['biz', 'prod']) x2[t] = Object.fromEntries(Object.entries(DATA.tariff[t]).map(([k, p]) => [k, p * 2]));
  for (const type of ['home', 'biz', 'prod']) {
    const a = plan({...base, type}, 5), b = plan({...base, type, tariff: x2}, 5);
    near(b.saving, a.saving * 2); near(b.bill, a.bill * 2);
    near(kwhFromBill(type, b.bill, base.day, 8, x2), base.kwh);
  }
});

test('m² mỗi kWp, bảo trì, hao mòn, ngưỡng hoàn vốn đều có tác dụng', () => {
  assert.equal(plan({...base, m2: 7}, 5).area, 21);
  assert.ok(plan({...base, upkeep: 3}, 5).payback > plan(base, 5).payback);
  assert.ok(plan({...base, degrade: 2}, 5).flow[20] < plan(base, 5).flow[20]);
  assert.ok(recommend({...base, margin: 4}) < recommend({...base, margin: 12}));
});

test('thuế GTGT đổi theo ngày', () => {
  assert.equal(DATA.vat(new Date(2026, 11, 31, 23)), 8);
  assert.equal(DATA.vat(new Date(2027, 0, 1)), 10);
});
