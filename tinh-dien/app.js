import {DATA} from './data.js';
import {plan, kwhFromBill, monthlyBill} from './calc.js';

const $ = s => document.querySelector(s), f = $('#f'), KEY = 'tinhdien', KEYC = 'tinhdien-caidat';
const nf = (x, d = 0) => x.toLocaleString('vi-VN', {maximumFractionDigits: d});
const dong = x => { // 1.234.000 → 1,23 triệu
  const a = Math.abs(x);
  return a >= 999.5e6 ? nf(x / 1e9, 2) + ' tỷ' : a >= 1e6 ? nf(x / 1e6, a < 10e6 ? 2 : a < 100e6 ? 1 : 0) + ' triệu' : nf(Math.round(x / 1000) * 1000) + ' đ';
};
const years = p => p === null ? 'Trên 20 năm' : nf(p, 1) + ' năm';

const region = id => DATA.regions.find(r => r.id === id) || DATA.regions[0];
// S: những gì nhập ở màn hình chính. C: những thông số người dùng đã sửa trong Cài đặt.
const initial = () => ({type: 'home', unit: 'vnd', amount: 1500000, region: 'hcm', day: DATA.dayShare.home, roof: 0, batt: 0, panels: null});
let S = initial(), C = {}, R = null, guest = false;

const T = DATA.tariff;
const AUTO = {...DATA.defaults, sell: 0, ...Object.fromEntries(DATA.regions.map(r => ['y_' + r.id, r.y])),
  ...Object.fromEntries(T.home.tiers.map(([, p], i) => ['home' + i, p])),
  ...Object.fromEntries(['biz', 'prod'].flatMap(t => Object.entries(T[t]).map(([k, p]) => [`${t}_${k}`, p])))};
const auto = k => k === 'vat' ? DATA.vat(new Date()) : AUTO[k];
const cfg = k => C[k] ?? auto(k);
const tariff = () => ({home: {tiers: T.home.tiers.map(([to], i) => [to, cfg('home' + i)])},
  ...Object.fromEntries(['biz', 'prod'].map(t => [t, Object.fromEntries(Object.keys(T[t]).map(k => [k, cfg(`${t}_${k}`)]))]))});
// Những thông số này bằng 0 là vô nghĩa.
const positive = k => /^(y_|home|biz_|prod_)/.test(k) || ['pricePerKwp', 'panelW', 'm2', 'margin'].includes(k);
const valid = (k, v) => (k === 'vat' || Object.hasOwn(AUTO, k)) && Number.isFinite(v) && v >= 0 && !(positive(k) && !v) && !(['vat', 'degrade', 'upkeep', 'growth'].includes(k) && v > 100);

function load(o, c) {
  S = initial(); C = {};
  for (const k in S) {
    if (!(k in o)) continue;
    const v = o[k];
    if (k === 'type') { if (Object.hasOwn(DATA.dayShare, v)) S.type = v; }
    else if (k === 'unit') S.unit = v === 'kwh' ? 'kwh' : 'vnd';
    else if (k === 'region') S.region = region(v).id;
    else if (v !== null && Number.isFinite(+v) && +v >= 0) S[k] = +v || (k === 'panels' ? null : 0);
  }
  S.day = Math.min(90, Math.max(10, S.day));
  for (const k in c) if (valid(k, +c[k]) && +c[k] !== auto(k)) C[k] = +c[k];
}

const parse = (v, kind) => kind === 'int' ? +v.replace(/\D/g, '') : parseFloat(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
const show = (k, kind) => (['roof', 'batt', 'amount'].includes(k) && !S[k]) ? '' : nf(S[k], kind === 'int' ? 0 : 2);

function fill() {
  f.type.value = S.type;
  f.region.value = S.region;
  f.day.value = S.day;
  for (const e of f.querySelectorAll('[data-k]')) if (e !== document.activeElement) e.value = show(e.name, e.dataset.k);
}

const kwh = () => S.unit === 'kwh' ? S.amount : kwhFromBill(S.type, S.amount, S.day, cfg('vat'), tariff());
const bill = k => monthlyBill(S.type, k, S.day, cfg('vat'), tariff());

function render() {
  const k = kwh(), vnd = S.unit === 'vnd', reg = region(S.region), y = cfg('y_' + S.region), panelW = cfg('panelW');
  $('#amountL').textContent = vnd ? 'Tiền điện mỗi tháng, gồm thuế' : 'Điện dùng mỗi tháng';
  $('#amountU').textContent = vnd ? 'đồng' : 'kWh';
  $('#amountH').textContent = !S.amount ? '' : vnd ? `Khoảng ${nf(k)} kWh` : `Khoảng ${dong(bill(k))}, gồm thuế`;
  $('#swap').textContent = vnd ? 'Nhập theo kWh' : 'Nhập theo tiền';
  $('#regionH').textContent = `${nf(y)} kWh/kWp mỗi năm, ${y !== reg.y ? 'số bạn đã sửa' : reg.evn ? 'theo EVN' : 'số ước tính'}`;
  $('#dayV').textContent = S.day + '%';
  $('#day').style.setProperty('--p', (S.day - 10) / 80 * 100 + '%');
  $('#dayH').textContent = S.day < 35 ? 'Cả nhà đi vắng ban ngày, dùng nhiều buổi tối' : S.day < 55 ? 'Ban ngày có người ở nhà' : 'Dùng nhiều ban ngày: máy lạnh, máy móc, cửa hàng';

  const why = S.amount ? '' : 'Nhập tiền điện mỗi tháng để xem kết quả.';
  R = why ? null : plan({...Object.fromEntries(Object.keys(DATA.defaults).map(n => [n, cfg(n)])), ...S, kwh: k, vat: cfg('vat'), yield: y, tariff: tariff(),
    sell: !!cfg('sell'), pricePerKwp: cfg('pricePerKwp') * 1e6, battPrice: cfg('battPrice') * 1e6}, S.panels);
  if (R && !R.panels) { $('#msg').textContent = 'Với mức dùng điện và đơn giá này, lắp điện mặt trời chưa có lợi.'; R = null; }
  else $('#msg').textContent = why;
  $('#srcA').textContent = `Mỗi năm trừ ${nf(cfg('upkeep'), 2)}% vốn cho bảo trì, thay thiết bị. Tấm pin giảm sản lượng ${nf(cfg('degrade'), 2)}% mỗi năm.`;
  $('#srcB').textContent = `Gợi ý dừng ở cỡ mà tấm cuối cùng thêm vào vẫn hoàn vốn trong ${nf(cfg('margin'), 1)} năm.`;
  $('#srcOwn').hidden = !Object.keys(C).length;
  $('#msg').hidden = !!R;
  $('#res').hidden = !R;
  $('#share').disabled = !R;
  $('#bar').hidden = !R;
  if (!R) return;

  const own = R.panels !== R.suggested;
  $('#heroL').textContent = own ? 'Hệ bạn chọn' : 'Nên lắp khoảng';
  $('#kwp').textContent = nf(R.kwp, 1) + ' kWp';
  $('#panels').textContent = nf(R.panels) + ' tấm';
  $('#minus').disabled = R.panels <= 1;
  $('#back').hidden = !own || !R.suggested;
  $('#back').textContent = `Về mức gợi ý: ${nf(R.suggested)} tấm`;
  $('#warn').textContent = R.overRoof ? `Hệ này cần khoảng ${nf(R.area)} m², lớn hơn diện tích mái đã nhập.` : R.roofLimited && !own ? 'Mái đã kín. Mái rộng hơn có thể lắp thêm.' : '';
  $('#warn').hidden = !$('#warn').textContent;
  const monthly = (R.saving + R.income) / 12;
  $('#tSave').textContent = dong(monthly);
  $('#tPay').textContent = years(R.payback);
  $('#tCost').textContent = dong(R.cost);
  $('#tBill').textContent = dong(R.billAfter);
  $('#tBillS').textContent = 'Hiện nay ' + dong(R.bill);
  const L = [['Số tấm', `${nf(R.panels)} tấm ${nf(panelW)} Wp`], ['Diện tích mái cần', `khoảng ${nf(R.area)} m²`],
    ['Điện làm ra mỗi tháng', nf(R.total / 12) + ' kWh'], ['Tự dùng được', nf(R.used / R.total * 100) + '%']];
  if (S.batt) L.push(['Trong đó qua pin', nf(R.fromBatt / 12) + ' kWh mỗi tháng']);
  L.push(['Điện dư mỗi tháng', nf(R.spare / 12) + ' kWh']);
  if (cfg('sell')) L.push(['Tiền bán điện dư', dong(R.income / 12) + ' mỗi tháng']);
  $('#lines').replaceChildren(...L.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b))));
  $('#bar').replaceChildren(el('span', {}, nf(R.kwp, 1) + ' kWp'), el('span', {}, 'Hoàn vốn ' + years(R.payback).toLowerCase()));
  chart(R.flow);
  $('#tbl tbody').replaceChildren(...R.flow.map((v, i) => el('tr', {}, el('td', {}, i ? 'Năm ' + i : 'Lúc lắp'), el('td', {}, dong(v)))));
}

function el(t, a, ...c) { const e = document.createElement(t); for (const k in a) e.setAttribute(k, a[k]); e.append(...c); return e; }
function sv(t, a, ...c) { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); e.append(...c); return e; }

function chart(flow) {
  const box = $('#chart'), W = Math.max(280, box.clientWidth || 340), H = 220, l = 56, t = 12, b = 24;
  const lo = Math.min(0, ...flow), hi = Math.max(0, ...flow), raw = (hi - lo) / 4, p = 10 ** Math.floor(Math.log10(raw));
  const st = [1, 2, 5, 10].map(m => m * p).find(s => s >= raw), y0 = Math.floor(lo / st) * st, y1 = Math.ceil(hi / st) * st;
  const Y = v => t + (y1 - v) / (y1 - y0) * (H - t - b), band = (W - l) / flow.length, w = Math.min(24, band - 2);
  const unit = Math.max(-y0, y1) >= 1e9 ? [1e9, 'tỷ'] : [1e6, 'triệu'];
  const svg = sv('svg', {viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Biểu đồ cột lời, lỗ cộng dồn theo năm'});
  for (let v = y0; v <= y1 + st / 2; v += st) {
    const zero = Math.abs(v) < st / 2;
    svg.append(sv('line', {x1: l, x2: W, y1: Y(v), y2: Y(v), stroke: zero ? 'var(--edge)' : 'var(--line)'}),
      sv('text', {x: l - 8, y: Y(v) + 4, 'text-anchor': 'end'}, zero ? '0' : nf(v / unit[0], 2)));
  }
  const tip = el('div', {id: 'tip'}); tip.hidden = true;
  flow.forEach((v, i) => {
    const x = l + band * i + (band - w) / 2, z = Y(0), y = Y(v), h = Math.abs(y - z), r = Math.min(4, h, w / 2), s = v < 0 ? 1 : -1;
    const g = sv('g', {}, sv('path', {class: 'b', fill: v < 0 ? 'var(--neg)' : 'var(--pos)',
      d: `M${x} ${z}V${y - s * r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y - s * r}V${z}Z`}),
      sv('rect', {class: 'hit', x: l + band * i, y: t, width: band, height: H - t - b}));
    const name = i ? 'Năm ' + i : 'Lúc lắp';
    g.setAttribute('tabindex', '0'); g.setAttribute('role', 'img'); g.setAttribute('aria-label', `${name}: ${dong(v)}`);
    const on = () => { tip.replaceChildren(el('b', {}, dong(v)), name); tip.hidden = false; tip.style.left = Math.min(W - 56, Math.max(56, l + band * (i + .5))) / W * 100 + '%'; };
    g.addEventListener('pointerenter', on); g.addEventListener('focus', on);
    g.addEventListener('pointerleave', () => { tip.hidden = true; }); g.addEventListener('blur', () => { tip.hidden = true; });
    svg.append(g);
    if (i % 5 === 0) svg.append(sv('text', {x: i === flow.length - 1 ? W : l + band * (i + .5), y: H - 6, 'text-anchor': i === flow.length - 1 ? 'end' : 'middle'}, i ? 'Năm ' + i : '0'));
  });
  box.replaceChildren(el('small', {}, 'Đơn vị: ' + unit[1] + ' đồng. Đỏ là chưa hoàn vốn, xanh là đã có lời.'), svg, tip);
}

// Đang xem link người khác gửi thì không ghi đè số và cài đặt của mình.
const save = () => { if (!guest) try { localStorage.setItem(KEY, JSON.stringify(S)); localStorage.setItem(KEYC, JSON.stringify(C)); } catch {} };
const update = () => { render(); save(); };

f.addEventListener('submit', e => e.preventDefault());
f.addEventListener('input', e => {
  const t = e.target, k = t.name;
  if (!k) return;
  if (k === 'type') { S.type = t.value; S.day = DATA.dayShare[S.type]; }
  else if (k === 'region') S.region = t.value;
  else if (k === 'day') S.day = +t.value;
  else {
    S[k] = parse(t.value, t.dataset.k);
    if (k === 'amount' || k === 'roof') { // chấm phân cách hàng nghìn ngay khi gõ, giữ đúng vị trí con trỏ
      const after = t.value.slice(t.selectionStart).replace(/\D/g, '').length;
      t.value = show(k, 'int');
      let p = t.value.length;
      for (let n = after; n > 0 && p > 0; p--) if (/\d/.test(t.value[p - 1])) n--;
      while (/\D/.test(t.value[p - 1] || '0')) p--; // không để con trỏ ngay sau dấu chấm, phím xóa sẽ bị kẹt
      t.setSelectionRange(p, p);
    }
  }
  S.panels = null;
  fill(); update();
});
f.addEventListener('focusout', () => setTimeout(fill));
let undo = null; // bấm đổi qua đổi lại thì trả đúng số đã nhập, không lệch do làm tròn
$('#swap').onclick = () => {
  const k = kwh(), was = S.amount;
  S.amount = undo && undo.to === was && undo.type === S.type && undo.day === S.day && undo.cfg === JSON.stringify(C) ? undo.from : S.unit === 'vnd' ? Math.round(k) : Math.round(bill(k) / 1000) * 1000;
  undo = {from: was, to: S.amount, type: S.type, day: S.day, cfg: JSON.stringify(C)};
  S.unit = S.unit === 'vnd' ? 'kwh' : 'vnd';
  fill(); update();
};

// Cài đặt: [khóa, nhãn, đơn vị]
const tierName = (i, L = T.home.tiers) => `Bậc ${i + 1}: ${i ? L[i - 1][0] + 1 : 0}` + (L[i][0] === Infinity ? ' kWh trở lên' : `–${L[i][0]} kWh`);
const tou = t => [['normal', 'Giờ bình thường'], ['peak', 'Giờ cao điểm'], ['low', 'Giờ thấp điểm']].map(([k, n]) => [`${t}_${k}`, n, 'đ/kWh']);
const groups = () => [
  ['Đơn giá', [['pricePerKwp', 'Giá lắp mỗi kWp', 'triệu'], ['battPrice', 'Giá pin mỗi kWh', 'triệu']]],
  ['Tấm pin và mái', [['panelW', 'Công suất một tấm', 'Wp'], ['m2', 'Mái cần cho 1 kWp', 'm²'],
    ['y_' + S.region, 'Sản lượng ở ' + region(S.region).name, 'kWh/kWp'], ['degrade', 'Giảm sản lượng mỗi năm', '%']]],
  ['Giá điện nhà ở, chưa thuế', T.home.tiers.map((_, i) => ['home' + i, tierName(i), 'đ/kWh'])],
  ['Giá điện kinh doanh, chưa thuế', tou('biz')],
  ['Giá điện sản xuất, chưa thuế', tou('prod')],
  ['Thuế và giả định', [['vat', 'Thuế GTGT tiền điện', '%'], ['growth', 'Giá điện tăng mỗi năm', '%'], ['upkeep', 'Bảo trì mỗi năm, theo vốn', '%'], ['margin', 'Tấm cuối phải hoàn vốn trong', 'năm']]],
];
const field = ([k, name, unit]) => el('div', {class: 'field' + (k in C ? ' own' : '')}, el('label', {for: 'c-' + k}, name),
  el('div', {class: 'inp'}, el('input', {id: 'c-' + k, 'data-c': k, inputmode: 'decimal', placeholder: nf(auto(k), 2), value: nf(cfg(k), 2)}), el('span', {}, unit)));
function drawSet() {
  $('#groups').replaceChildren(...groups().flatMap(([h, L]) => [el('h3', {}, h), el('div', {class: 'two'}, ...L.map(field))]));
  $('#sell').checked = !!cfg('sell');
  $('#sellBox').replaceChildren(...(cfg('sell') ? [field(['sellPrice', 'Giá bán điện dư', 'đ/kWh'])] : []));
}
// Số dạng 1.901 (dấu chấm hàng nghìn) và 10,5 (dấu phẩy thập phân); 10.5 cũng hiểu là mười phẩy năm.
const number = v => { v = v.trim(); return !v ? NaN : +(/^\d{1,3}(\.\d{3})+(,\d*)?$/.test(v) ? v.replace(/\./g, '') : v).replace(',', '.'); };
$('#g').addEventListener('input', e => {
  const k = e.target.dataset.c, v = k === 'sell' ? +e.target.checked : number(e.target.value);
  if (valid(k, v) && v !== auto(k)) C[k] = v; else delete C[k];
  S.panels = null;
  if (k === 'sell') drawSet(); else e.target.closest('.field').classList.toggle('own', k in C);
  update();
});
$('#g').addEventListener('change', e => { const k = e.target.dataset.c; if (k !== 'sell') e.target.value = nf(cfg(k), 2); });
$('#open').onclick = () => { drawSet(); $('#set').showModal(); $('#set').scrollTop = 0; };
$('#set').onclick = e => { if (e.target === $('#set')) $('#set').close(); };
$('#reset').onclick = () => { C = {}; S.panels = null; drawSet(); update(); };
$('#mine').onclick = () => { history.replaceState(null, '', location.pathname); start(); };
$('#minus').onclick = () => { S.panels = Math.max(1, R.panels - 1); update(); };
$('#plus').onclick = () => { S.panels = R.panels + 1; update(); };
$('#back').onclick = () => { S.panels = null; update(); $('#plus').focus(); };

let toastT;
const toast = m => { $('#toast').textContent = m; $('#toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('#toast').hidden = true; }, 2500); };
$('#share').onclick = async () => {
  const url = location.origin + location.pathname + '#' + new URLSearchParams({...Object.fromEntries(Object.entries(S).filter(([, v]) => v)), ...C});
  const text = `Điện mặt trời ${nf(R.kwp, 1)} kWp (${nf(R.panels)} tấm)\nVốn khoảng ${dong(R.cost)}\nTiết kiệm khoảng ${dong((R.saving + R.income) / 12)} mỗi tháng\nHoàn vốn: ${years(R.payback).toLowerCase()}\nSố ước tính, chưa phải báo giá.`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({title: 'Tính điện mặt trời', text, url});
    else { await navigator.clipboard.writeText(text + '\n' + url); toast('Đã chép kết quả và link'); }
  } catch (x) { if (x.name !== 'AbortError') toast('Máy không cho chia sẻ. Hãy chụp màn hình.'); }
};

$('#region').append(...DATA.regions.map(r => el('option', {value: r.id}, r.name)));
function start() {
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  guest = location.hash.includes('=');
  $('#guest').hidden = !guest;
  if (guest) { const o = Object.fromEntries(new URLSearchParams(location.hash.slice(1))); load(o, o); }
  else load(read(KEY), read(KEYC));
  fill(); update();
}
start();
addEventListener('hashchange', () => { if (location.hash.includes('=')) start(); });
let lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastW && R) { lastW = innerWidth; chart(R.flow); } });
new IntersectionObserver(([e]) => $('#bar').classList.toggle('off', e.isIntersecting), {rootMargin: '0px 0px -80px'}).observe($('#out'));

if ('serviceWorker' in navigator && isSecureContext) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).catch(() => {});
  // Số đang nhập đã lưu sẵn nên tải lại không mất gì; chờ lúc không gõ.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    if (!f.contains(document.activeElement) && !$('#set').open) location.reload();
    else document.addEventListener('visibilitychange', () => location.reload(), {once: true});
  });
}
