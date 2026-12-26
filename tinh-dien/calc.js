// Phần tính toán, không đụng tới giao diện để kiểm thử được bằng node.
import {DATA} from './data.js';

export const M2_PER_KWP = 5;      // gồm cả lối đi giữa các dãy tấm
export const YEARS = 20;
const DEGRADE = 0.005;            // tấm pin giảm sản lượng mỗi năm
const UPKEEP = 0.01;              // vệ sinh, bảo trì, thay thiết bị: % vốn mỗi năm
const MARGIN_YEARS = 8;           // tấm cuối cùng thêm vào vẫn phải hoàn vốn trong ngần này năm
const BATT_USABLE = 0.9, BATT_EFF = 0.9;
const SELL_CAP = 0.5;             // Nghị định 243/2026: bán tối đa 50% sản lượng phát
const WEATHER = [0.5, 1, 1.5];    // ngày âm u, trung bình, nắng to: mỗi loại 1/3 số ngày
const SUN = Array.from({length: 12}, (_, i) => Math.sin(Math.PI * (i + 0.5) / 12));
const SUN_SUM = SUN.reduce((a, b) => a + b);
// Điện dùng ngoài giờ nắng chia theo khung giờ: cao điểm 17h30-22h30 (trừ Chủ nhật), thấp điểm 0h-6h.
const NIGHT = {peak: 0.6 * 6 / 7, normal: 0.15 + 0.6 / 7, low: 0.25};

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

export function homeBill(kwh, vat) {
  let from = 0, t = 0;
  for (const [to, p] of DATA.tariff.home.tiers) {
    if (kwh <= from) break;
    t += (Math.min(kwh, to) - from) * p;
    from = to;
  }
  return t * (1 + vat / 100);
}

function touAverage(type, day) {
  const p = DATA.tariff[type], n = 1 - day / 100;
  return day / 100 * p.normal + n * (NIGHT.peak * p.peak + NIGHT.normal * p.normal + NIGHT.low * p.low);
}

export function monthlyBill(type, kwh, day, vat) {
  return type === 'home' ? homeBill(kwh, vat) : kwh * touAverage(type, day) * (1 + vat / 100);
}

export function kwhFromBill(type, money, day, vat) {
  if (type !== 'home') return money / (touAverage(type, day) * (1 + vat / 100));
  let left = money / (1 + vat / 100), from = 0;
  for (const [to, p] of DATA.tariff.home.tiers) {
    if (left <= (to - from) * p) return from + left / p;
    left -= (to - from) * p;
    from = to;
  }
}

// Một năm vận hành với công suất kwp.
export function year(o, kwp) {
  const load = o.kwh * 12 / 365, dayHour = load * o.day / 100 / 12, night = load * (1 - o.day / 100);
  const gen = kwp * o.yield / 365;
  let direct = 0, fromBatt = 0, spare = 0;
  for (const w of WEATHER) {
    const g = gen * w, d = sum(SUN, s => Math.min(g * s / SUN_SUM, dayHour));
    const charge = Math.min(g - d, o.batt * BATT_USABLE, night / BATT_EFF);
    direct += d; fromBatt += charge * BATT_EFF; spare += g - d - charge;
  }
  const y = 365 / WEATHER.length;
  direct *= y; fromBatt *= y; spare *= y;
  const total = gen * 365, vat = 1 + o.vat / 100;
  let saving;
  if (o.type === 'home') {
    saving = 12 * (homeBill(o.kwh, o.vat) - homeBill(Math.max(0, o.kwh - (direct + fromBatt) / 12), o.vat));
  } else {
    // Pin xả vào giờ cao điểm trước, rồi tới giờ bình thường, thấp điểm.
    const p = DATA.tariff[o.type], n = night * 365;
    let left = fromBatt;
    saving = direct * p.normal;
    for (const k of ['peak', 'normal', 'low']) {
      const use = Math.min(left, n * NIGHT[k]);
      saving += use * p[k]; left -= use;
    }
    saving *= vat;
  }
  const sold = o.sell ? Math.min(spare, total * SELL_CAP) : 0;
  return {total, used: direct + fromBatt, fromBatt, spare, sold, saving, income: sold * o.sellPrice};
}

const maxPanels = o => o.roof > 0 ? Math.floor(o.roof / M2_PER_KWP / (o.panelW / 1000) + 1e-9) : Infinity;

// Lấy số tấm lớn nhất mà phần thêm vào vẫn hoàn vốn trong MARGIN_YEARS năm.
export function recommend(o) {
  const kw = o.panelW / 1000, cost = kw * o.pricePerKwp;
  const enough = Math.ceil(o.kwh * 12 * 2 / o.yield / kw), top = Math.min(enough, maxPanels(o));
  const step = Math.max(1, Math.ceil(top / 500));
  let best = 0, prev = 0;
  for (let n = step; n <= top; n += step) {
    const r = year(o, n * kw), v = r.saving + r.income;
    if ((v - prev - UPKEEP * cost * step) * MARGIN_YEARS >= cost * step) best = n;
    prev = v;
  }
  if (best && best + step > top) best = top;
  return best;
}

// o: {type, kwh, day, vat, yield, batt, roof, panelW, pricePerKwp, battPrice, growth, sell, sellPrice}; giá tính bằng đồng.
export function plan(o, panels) {
  const suggested = recommend(o), n = panels ?? suggested, kwp = n * o.panelW / 1000;
  const r = year(o, kwp), cost = kwp * o.pricePerKwp + o.batt * o.battPrice;
  const flow = [-cost];
  let payback = null;
  for (let y = 1; y <= YEARS; y++) {
    const k = (1 - DEGRADE) ** (y - 1);
    const gain = r.saving * k * (1 + o.growth / 100) ** (y - 1) + r.income * k - UPKEEP * cost;
    const before = flow[y - 1], after = before + gain;
    if (payback === null && before < 0 && after >= 0) payback = y - 1 + -before / gain;
    flow.push(after);
  }
  const bill = monthlyBill(o.type, o.kwh, o.day, o.vat);
  return {suggested, panels: n, kwp, cost, flow, payback, bill, ...r, billAfter: Math.max(0, bill - r.saving / 12),
    area: kwp * M2_PER_KWP, overRoof: n > maxPanels(o), roofLimited: suggested > 0 && suggested === maxPanels(o)};
}
