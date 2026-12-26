import {DATA} from './data.js';
import {plan, kwhFromBill, monthlyBill, M2_PER_KWP} from './calc.js';

const $ = s => document.querySelector(s), f = $('#f'), KEY = 'tinhdien';
const nf = (x, d = 0) => x.toLocaleString('vi-VN', {maximumFractionDigits: d});
const dong = x => { // 1.234.000 → 1,23 triệu
  const a = Math.abs(x);
  return a >= 999.5e6 ? nf(x / 1e9, 2) + ' tỷ' : a >= 1e6 ? nf(x / 1e6, a < 10e6 ? 2 : a < 100e6 ? 1 : 0) + ' triệu' : nf(Math.round(x / 1000) * 1000) + ' đ';
};
const years = p => p === null ? 'Trên 20 năm' : nf(p, 1) + ' năm';

const region = id => DATA.regions.find(r => r.id === id) || DATA.regions[0];
const initial = () => ({type: 'home', unit: 'vnd', amount: 1500000, region: 'hcm', day: DATA.dayShare.home, roof: 0, batt: 0,
  yield: region('hcm').y, vat: DATA.vat(new Date()), sell: false, panels: null, ...DATA.defaults});
let S = initial(), R = null;

// Ô nào người dùng chưa tự sửa thì không lưu, để lần sau vẫn theo số liệu mới của app.
const AUTO = ['vat', 'yield', 'pricePerKwp', 'battPrice', 'panelW', 'sellPrice', 'growth'];
const auto = k => k === 'vat' ? DATA.vat(new Date()) : k === 'yield' ? region(S.region).y : DATA.defaults[k];
const packed = () => Object.fromEntries(Object.entries(S).filter(([k, v]) => v !== null && !(AUTO.includes(k) && v === auto(k))));

function load(o) {
  const d = initial();
  S = {...d};
  for (const k in d) {
    if (!(k in o)) continue;
    const v = o[k];
    if (k === 'type') { if (v in DATA.dayShare) S.type = v; }
    else if (k === 'unit') S.unit = v === 'kwh' ? 'kwh' : 'vnd';
    else if (k === 'region') S.region = region(v).id;
    else if (k === 'sell') S.sell = v === true || v === 'true';
    else if (Number.isFinite(+v) && +v >= 0) S[k] = +v;
  }
  S.day = Math.min(90, Math.max(10, S.day));
  if (!('yield' in o)) S.yield = region(S.region).y;
}

const parse = (v, kind) => kind === 'int' ? +v.replace(/\D/g, '') : parseFloat(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
const show = (k, kind) => (['roof', 'batt', 'amount'].includes(k) && !S[k]) ? '' : nf(S[k], kind === 'int' ? 0 : 2);

function fill() {
  f.type.value = S.type;
  f.region.value = S.region;
  f.day.value = S.day;
  f.sell.checked = S.sell;
  for (const e of f.querySelectorAll('[data-k]')) if (e !== document.activeElement) e.value = show(e.name, e.dataset.k);
}

const kwh = () => S.unit === 'kwh' ? S.amount : kwhFromBill(S.type, S.amount, S.day, S.vat);

function render() {
  const k = kwh(), vnd = S.unit === 'vnd', reg = region(S.region);
  $('#amountL').textContent = vnd ? 'Tiền điện mỗi tháng, gồm thuế' : 'Điện dùng mỗi tháng';
  $('#amountU').textContent = vnd ? 'đồng' : 'kWh';
  $('#amountH').textContent = !S.amount ? '' : vnd ? `Khoảng ${nf(k)} kWh` : `Khoảng ${dong(monthlyBill(S.type, k, S.day, S.vat))}, gồm thuế`;
  $('#swap').textContent = vnd ? 'Nhập theo kWh' : 'Nhập theo tiền';
  $('#regionH').textContent = S.yield !== reg.y ? `Đang dùng số bạn nhập: ${nf(S.yield)} kWh/kWp mỗi năm`
    : `${nf(reg.y)} kWh/kWp mỗi năm, ${reg.evn ? 'theo EVN' : 'số ước tính'}`;
  $('#dayV').textContent = S.day + '%';
  $('#day').style.setProperty('--p', (S.day - 10) / 80 * 100 + '%');
  $('#dayH').textContent = S.day < 35 ? 'Cả nhà đi vắng ban ngày, dùng nhiều buổi tối' : S.day < 55 ? 'Ban ngày có người ở nhà' : 'Dùng nhiều ban ngày: máy lạnh, máy móc, cửa hàng';
  $('#sellBox').hidden = !S.sell;

  const why = !S.amount ? 'Nhập tiền điện mỗi tháng để xem kết quả.' : !S.yield || !S.panelW || !S.pricePerKwp ? 'Giá lắp, công suất tấm và sản lượng phải lớn hơn 0.' : '';
  R = why ? null : plan({...S, kwh: k, pricePerKwp: S.pricePerKwp * 1e6, battPrice: S.battPrice * 1e6}, S.panels);
  if (R && !R.panels) { $('#msg').textContent = 'Với mức dùng điện và đơn giá này, lắp điện mặt trời chưa có lợi.'; R = null; }
  else $('#msg').textContent = why;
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
  const L = [['Số tấm', `${nf(R.panels)} tấm ${nf(S.panelW)} Wp`], ['Diện tích mái cần', `khoảng ${nf(R.panels * S.panelW / 1000 * M2_PER_KWP)} m²`],
    ['Điện làm ra mỗi tháng', nf(R.total / 12) + ' kWh'], ['Tự dùng được', nf(R.used / R.total * 100) + '%']];
  if (S.batt) L.push(['Trong đó qua pin', nf(R.fromBatt / 12) + ' kWh mỗi tháng']);
  L.push(['Điện dư mỗi tháng', nf(R.spare / 12) + ' kWh']);
  if (S.sell) L.push(['Tiền bán điện dư', dong(R.income / 12) + ' mỗi tháng']);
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

const save = () => { try { localStorage.setItem(KEY, JSON.stringify(packed())); } catch {} };
const update = () => { render(); save(); };

f.addEventListener('submit', e => e.preventDefault());
f.addEventListener('input', e => {
  const t = e.target, k = t.name;
  if (!k) return;
  if (k === 'type') { S.type = t.value; S.day = DATA.dayShare[S.type]; }
  else if (k === 'region') { S.region = t.value; S.yield = region(t.value).y; }
  else if (k === 'sell') S.sell = t.checked;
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
  if (k !== 'sell') S.panels = null;
  fill(); update();
});
f.addEventListener('focusout', () => setTimeout(fill));
let undo = null; // bấm đổi qua đổi lại thì trả đúng số đã nhập, không lệch do làm tròn
$('#swap').onclick = () => {
  const k = kwh(), was = S.amount;
  S.amount = undo && undo.to === was && undo.type === S.type && undo.day === S.day && undo.vat === S.vat ? undo.from : S.unit === 'vnd' ? Math.round(k) : Math.round(monthlyBill(S.type, k, S.day, S.vat) / 1000) * 1000;
  undo = {from: was, to: S.amount, type: S.type, day: S.day, vat: S.vat};
  S.unit = S.unit === 'vnd' ? 'kwh' : 'vnd';
  fill(); update();
};
$('#reset').onclick = () => { AUTO.forEach(k => { S[k] = auto(k); }); S.sell = false; S.panels = null; fill(); update(); };
$('#minus').onclick = () => { S.panels = Math.max(1, R.panels - 1); update(); };
$('#plus').onclick = () => { S.panels = R.panels + 1; update(); };
$('#back').onclick = () => { S.panels = null; update(); $('#plus').focus(); };

let toastT;
const toast = m => { $('#toast').textContent = m; $('#toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('#toast').hidden = true; }, 2500); };
$('#share').onclick = async () => {
  const url = location.origin + location.pathname + '#' + new URLSearchParams(packed());
  const text = `Điện mặt trời ${nf(R.kwp, 1)} kWp (${nf(R.panels)} tấm)\nVốn khoảng ${dong(R.cost)}\nTiết kiệm khoảng ${dong((R.saving + R.income) / 12)} mỗi tháng\nHoàn vốn: ${years(R.payback).toLowerCase()}\nSố ước tính, chưa phải báo giá.`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({title: 'Tính điện mặt trời', text, url});
    else { await navigator.clipboard.writeText(text + '\n' + url); toast('Đã chép kết quả và link'); }
  } catch (x) { if (x.name !== 'AbortError') toast('Máy không cho chia sẻ. Hãy chụp màn hình.'); }
};

$('#region').append(...DATA.regions.map(r => el('option', {value: r.id}, r.name)));
function start() {
  const hash = location.hash.slice(1);
  let o = {};
  if (hash.includes('=')) { o = Object.fromEntries(new URLSearchParams(hash)); history.replaceState(null, '', location.pathname); }
  else try { o = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  load(o); fill(); update();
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
    if (!f.contains(document.activeElement)) location.reload();
    else document.addEventListener('visibilitychange', () => location.reload(), {once: true});
  });
}
