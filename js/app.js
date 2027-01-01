/* Sơ đồ tư duy – phần lõi.
   Dữ liệu: localStorage (sơ đồ) + IndexedDB (ảnh, tệp đính kèm).
   Bố cục và hình vẽ được dựng thành "cảnh" (danh sách nét, chữ, ảnh) dùng chung cho
   màn hình (SVG) và xuất file (PNG, PDF) ở js/export.js. */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const svg = $('#svg'), world = $('#world'), uiG = $('#ui'), main = $('#main'), edEl = $('#ed'), listEl = $('#list'), barEl = $('#bar');
const PAL = ['#e5484d', '#f76b15', '#e2a100', '#30a46c', '#12a594', '#0090ff', '#6e56cf', '#d6409f'];
const SOFT = ['#f6ead6', '#fde2e1', '#fff1c7', '#dff3e7', '#dcecff', '#ebe5ff', '#fbe3f1', '#ffffff'];
const FF = '"Be Vietnam Pro",system-ui,sans-serif';
const {I: ICONS, GROUPS: ICON_GROUPS} = window.MM_ICONS;
const LAYS = [
  ['right', 'Trái sang phải', 'Ý chính bên trái, nhánh tỏa sang phải'],
  ['balanced', 'Đối xứng', 'Ý chính ở giữa, nhánh chia đều các phía'],
  ['left', 'Phải sang trái', 'Nhánh tỏa sang trái'],
  ['down', 'Trên xuống', 'Nhánh tỏa xuống dưới'],
  ['org', 'Tổ chức', 'Ô vuông, nối thẳng góc']
];
const LAYN = Object.fromEntries(LAYS.map(l => [l[0], l[1]]));
const rid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const N = (text, children = []) => ({id: rid(), text, children});
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deep = o => JSON.parse(JSON.stringify(o));
const coarse = matchMedia('(pointer:coarse)').matches;

/* ================= Lưu trữ ================= */
let store = {maps: {}, folders: [], cur: null};
try { const s = JSON.parse(localStorage.getItem('mm.v1')); if (s && s.maps) store = Object.assign(store, s); } catch (e) {}
if (!Array.isArray(store.folders)) store.folders = [];
delete store.del;
const saveLocal = () => { try { localStorage.setItem('mm.v1', JSON.stringify(store)); } catch (e) { toast('Bộ nhớ máy đầy, chưa lưu được'); } };

const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('mm', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (mode, f) => {
    const db = await open();
    return new Promise((res, rej) => { const t = db.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
  };
  return {get: k => run('readonly', s => s.get(k)), put: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)), keys: () => run('readonly', s => s.getAllKeys())};
})();
const imgs = {};   // id ảnh -> dataURL

function walk(n, f, p = null, d = 0) {
  if (f(n, p, d) === false) return false;
  for (const c of n.children) if (walk(c, f, n, d + 1) === false) return false;
  if (n.sums) for (const s of n.sums) if (f(s.node, n, d + 1, s) === false) return false;
  return true;
}
const count = n => { let c = 0; walk(n, () => { c++; }); return c - 1; };

function migrate(m) {
  if (!m.layout) {
    m.layout = 'balanced';
    const ks = m.root.children, tot = ks.reduce((a, c) => a + count(c) + 1, 0); let acc = 0;
    for (const c of ks) { if (!c.side) { if (acc < tot / 2 || acc === 0) { c.side = 'R'; acc += count(c) + 1; } else c.side = 'L'; } }
  }
  if (!Array.isArray(m.shapes)) m.shapes = [];
  return m;
}
Object.values(store.maps).forEach(migrate);

function sampleMap() {
  const r = N('Kế hoạch ra mắt sản phẩm', [
    N('Mục tiêu', [N('500 khách hàng đầu tiên'), N('Doanh thu 300 triệu mỗi quý')]),
    N('Thị trường', [N('Khách hàng mục tiêu', [N('Hộ gia đình'), N('Cửa hàng nhỏ')]), N('Đối thủ cạnh tranh')]),
    N('Marketing', [N('Fanpage và Zalo OA'), N('Video ngắn'), N('Hội thảo khách hàng')]),
    N('Nhân sự', [N('Tuyển 2 nhân viên bán hàng'), N('Đào tạo kỹ thuật')]),
    N('Ngân sách', [N('Quảng cáo 40%'), N('Sự kiện 25%'), N('Dự phòng 10%')]),
    N('Mốc thời gian', [N('Tháng 1: chuẩn bị'), N('Tháng 2: chạy thử'), N('Tháng 3: ra mắt')])
  ]);
  ['R', 'R', 'R', 'L', 'L', 'L'].forEach((s, i) => { r.children[i].side = s; });
  r.children[0].icons = ['star'];
  r.children[1].children[1].note = 'Liệt kê 3 đối thủ chính, giá bán và điểm mạnh của từng bên.';
  return {id: rid(), root: r, layout: 'balanced', shapes: [], updated: 0, sample: true};
}
if (!Object.keys(store.maps).length) { const s = sampleMap(); store.maps[s.id] = s; store.cur = s.id; }
const newest = () => Object.values(store.maps).sort((a, b) => b.updated - a.updated)[0]?.id;
if (!store.maps[store.cur]) store.cur = newest();

/* ================= Trạng thái ================= */
let map = store.maps[store.cur];
let ro = false;                 // đang xem link chia sẻ (chỉ xem)
let sel = map.root.id, ssel = null;
let view = 'map', drawOn = false, tool = 'select', snapOn = true, polyDraft = null;
let hist = [], fut = [];
let vw = {x: 0, y: 0, k: 1};
let L = new Map(), B = {x0: 0, y0: 0, x1: 0, y1: 0};
let ed = null, edOv = null, drag = null, dropId = null, g = null, ptr = null, snapMark = null, draft = null;

/* ================= Đo chữ ================= */
const cx = document.createElement('canvas').getContext('2d');
const fontStr = (w, s, it) => `${it ? 'italic ' : ''}${w} ${s}px ${FF}`;
function wrap(text, font, mw) {
  cx.font = font;
  const out = [], W = t => cx.measureText(t).width;
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + w : w;
      if (W(t) <= mw) { line = t; continue; }
      if (line) out.push(line);
      if (W(w) <= mw) { line = w; continue; }
      let cur = '';
      for (const ch of w) { if (cur && W(cur + ch) > mw) { out.push(cur); cur = ch; } else cur += ch; }
      line = cur;
    }
    out.push(line);
  }
  return out;
}
const textW = (lines, font) => { cx.font = font; return Math.ceil(Math.max(0, ...lines.map(l => cx.measureText(l).width))); };

/* ================= Kiểu ô ================= */
const BASE = [{s: 20, w: 700, lh: 27, px: 22, py: 14, mw: 260, r: 18}, {s: 16, w: 600, lh: 22, px: 16, py: 10, mw: 230, r: 13}, {s: 15, w: 500, lh: 21, px: 12, py: 8, mw: 220, r: 9}];
function stOf(n, d, lay) {
  const b = {...BASE[Math.min(d, 2)]}, s = n.st || {};
  const z = s.fs ? s.fs / b.s : s.z === 's' ? .86 : s.z === 'l' ? 1.25 : 1;
  if (z !== 1) { b.s = Math.round(b.s * z); b.lh = Math.round(b.lh * z); b.mw = Math.round(b.mw * Math.max(1, z)); }
  if (s.b) b.w = 700;
  b.it = !!s.i;
  if (lay === 'org') b.r = d ? 6 : 8;
  return b;
}
function lum(hex) {
  if (typeof hex !== 'string' || hex[0] !== '#') return 0;
  const v = parseInt(hex.slice(1), 16), r = v >> 16 & 255, g2 = v >> 8 & 255, b = v & 255;
  return (0.299 * r + 0.587 * g2 + 0.114 * b) / 255;
}
function look(o) {
  const n = o.n, s = n.st || {}, d = o.d;
  const base = d === 0 && !n.color ? '@root' : (o.color || '@ink');
  const fm = s.f || (d <= 1 && !o.isSum ? 'solid' : 'white'), fb = s.fc || base;
  let fill = null, text = '@ink', stroke = null, sw = 0, dash = null;
  if (fm === 'solid') { fill = fb; text = fb === '@root' ? '@rootInk' : (lum(fb) > .66 ? '#16181c' : '#ffffff'); }
  else if (fm === 'soft') fill = {mix: fb === '@root' ? '#16181c' : fb, a: .16};
  else if (fm === 'white') fill = '@paper';
  if (s.tc) text = s.tc;
  const has = s.bs ? s.bs !== 'none' : (s.bd ? s.bd !== 'none' : fm !== 'solid');
  if (has) { stroke = s.bc || (base === '@root' || (fm === 'solid' && !s.fc) ? '@ink' : base); sw = s.bw || (s.bd === 'thick' ? 3 : 1.6); dash = dashOf(s.bs, sw); }
  return {fill, text, stroke, sw, dash, shape: s.sh || 'round', base, ta: s.ta || 'center', u: !!s.u};
}

/* ================= Bố cục ================= */
function metrics(o, check) {
  const n = o.n, st = o.st, font = fontStr(st.w, st.s, st.it);
  let lines, tw, th;
  if (edOv && edOv.id === n.id) { lines = []; tw = edOv.w; th = edOv.h; }
  else { lines = wrap(n.text, font, st.mw); tw = Math.max(8, textW(lines, font)); th = lines.length * st.lh; }
  const ck = check && o.d > 0 && !o.isSum ? 26 : 0;
  const ics = (n.icons || []).filter(k => ICONS[k]), isz = Math.round(st.s * 1.25);
  // Từ 2 biểu tượng trở lên: xếp chồng thành cột bên trái chữ
  const icw = ics.length ? isz + 6 : 0, ich = ics.length ? ics.length * isz + (ics.length - 1) * 3 : 0;
  const inds = []; if (n.note) inds.push('note'); if (n.link) inds.push('link'); if (n.files && n.files.length) inds.push('file');
  const indw = inds.length ? 6 + inds.length * 18 - 2 : 0;
  const rowW = ck + icw + tw + indw, rowH = Math.max(th, ich, ck ? 18 : 0);
  let iw = 0, ih = 0;
  if (n.img && n.img.w) { const r = n.img.h / n.img.w; iw = Math.min(200, n.img.w); ih = iw * r; if (ih > 150) { ih = 150; iw = 150 / r; } }
  Object.assign(o, {font, lines, tw, th, ck, ics, isz, icw, inds, indw, rowW, rowH, iw, ih, imgH: iw ? ih + 8 : 0});
  o.w = Math.max(rowW, iw) + st.px * 2; o.h = o.imgH + rowH + st.py * 2;
}
const MG = (p, or) => (or === 'h' ? (p.d === 0 ? 60 : p.d === 1 ? 44 : 34) : (p.d === 0 ? 46 : p.d === 1 ? 38 : 32)) + (p.d > 0 ? 18 : 0);
const CG = (p, or) => or === 'h' ? (p.d === 0 ? 24 : p.d === 1 ? 12 : 8) : (p.d === 0 ? 22 : p.d === 1 ? 16 : 12);
const Cs = (o, or) => or === 'h' ? o.h : o.w;

function build(m, opt = {}) {
  const Lm = new Map(), lay = m.layout || 'balanced', check = !!m.check;
  const meas = (n, d, parent, color, sum) => {
    const o = {n, d, parent, color: n.color || color, st: stOf(n, d, lay), isSum: !!sum, kids: [], sums: []};
    metrics(o, check); Lm.set(n.id, o);
    if (sum) return o;
    o.kids = n.collapsed ? [] : n.children.map((c, i) => meas(c, d + 1, o, d === 0 ? PAL[i % PAL.length] : o.color));
    if (!n.collapsed && n.sums) for (const s of n.sums) {
      const ia = n.children.findIndex(c => c.id === s.a), ib = n.children.findIndex(c => c.id === s.b);
      if (ia < 0 || ib < 0) continue;
      const a = Math.min(ia, ib), b = Math.max(ia, ib);
      const col = d === 0 ? (n.children[a].color || PAL[a % PAL.length]) : o.color;
      const so = meas(s.node, d + 1, o, col, true); so.sumRef = s;
      o.sums.push({s, a, b, o: so});
    }
    return o;
  };
  const R = meas(m.root, 0, null, null);
  const plan = (o, kids, or) => {
    const gp = CG(o, or), slots = kids.map(k => ({k, b: breadth(k, or), pre: 0, ex: 0}));
    for (const s of o.sums) {
      const ia = kids.indexOf(o.kids[s.a]), ib = kids.indexOf(o.kids[s.b]);
      if (ia < 0 || ib < 0) continue;
      let rb = 0; for (let i = ia; i <= ib; i++) { rb += slots[i].b; if (i > ia) rb += gp; }
      const need = Cs(s.o, or) - rb; if (need > 0) { slots[ia].pre += need / 2; slots[ib].ex += need / 2; }
    }
    let total = 0; slots.forEach((sl, i) => { total += sl.pre + sl.b + sl.ex + (i ? gp : 0); });
    return {slots, total, gp};
  };
  // Trên xuống, Tổ chức: từ cấp 2 trở đi xếp thành cột dọc dưới nhánh
  const listM = o => (lay === 'down' || lay === 'org') && o.d >= 1 && !o.isSum, LI = 24, LG = 10;
  const listSize = o => {
    if (o._ls) return o._ls;
    let w = o.w, h = o.h;
    for (const k of o.kids) { const z = listSize(k); w = Math.max(w, LI + z.w); h += LG + z.h; }
    for (const sm of o.sums) { let mw = 0; for (let i = sm.a; i <= sm.b; i++) if (o.kids[i]) mw = Math.max(mw, listSize(o.kids[i]).w); w = Math.max(w, LI + mw + 40 + sm.o.w); }
    return (o._ls = {w, h});
  };
  const placeList = o => {
    o.lk = 1; let cy = o.y + o.h;
    for (const k of o.kids) { cy += LG; k.or = 'l'; k.dir = 1; k.x = o.x + LI; k.y = cy; placeList(k); cy += listSize(k).h; }
    for (const sm of o.sums) {
      const ks = o.kids.slice(sm.a, sm.b + 1); if (!ks.length) continue;
      let x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const k of ks) ext(k, (a, b, c, d) => { x1 = Math.max(x1, c); y0 = Math.min(y0, b); y1 = Math.max(y1, d); });
      sm.placed = true; const at = x1 + 12;
      sm.br = {or: 'h', dir: 1, at, c0: y0, c1: y1, color: sm.o.color};
      sm.o.or = 'h'; sm.o.dir = 1; sm.o.x = at + 26; sm.o.y = (y0 + y1) / 2 - sm.o.h / 2;
    }
  };
  const breadth = (o, or) => { if (or === 'v' && listM(o)) return listSize(o).w; const key = '_b' + or; if (o[key] != null) return o[key]; return (o[key] = Math.max(Cs(o, or), plan(o, o.kids, or).total)); };
  const far = o => o.or === 'h' ? (o.dir > 0 ? o.x + o.w : o.x) : (o.dir > 0 ? o.y + o.h : o.y);
  const ext = (o, f) => { f(o.x, o.y, o.x + o.w, o.y + o.h); o.kids.forEach(k => ext(k, f)); o.sums.forEach(s => s.placed && ext(s.o, f)); };
  const place = (o, near, cc, or, dir) => {
    o.or = or; o.dir = dir;
    if (listM(o)) { o.y = near; o.x = cc - listSize(o).w / 2; placeList(o); return; }
    if (or === 'h') { o.x = dir > 0 ? near : near - o.w; o.y = cc - o.h / 2; } else { o.y = dir > 0 ? near : near - o.h; o.x = cc - o.w / 2; }
    if (o.kids.length) placeKids(o, o.kids, far(o) + dir * MG(o, or), cc, or, dir);
  };
  const placeKids = (o, kids, near, cc, or, dir) => {
    if (!kids.length) return;
    const p = plan(o, kids, or); let c = cc - p.total / 2;
    p.slots.forEach((sl, i) => { if (i) c += p.gp; c += sl.pre; place(sl.k, near, c + sl.b / 2, or, dir); c += sl.b + sl.ex; });
    for (const s of o.sums) {
      if (s.placed) continue;
      const ks = o.kids.slice(s.a, s.b + 1);
      if (!ks.every(k => kids.includes(k))) continue;
      s.placed = true;
      let fr = dir > 0 ? -1e9 : 1e9, c0 = 1e9, c1 = -1e9;
      for (const k of ks) ext(k, (x0, y0, x1, y1) => {
        if (or === 'h') { fr = dir > 0 ? Math.max(fr, x1) : Math.min(fr, x0); c0 = Math.min(c0, y0); c1 = Math.max(c1, y1); }
        else { fr = dir > 0 ? Math.max(fr, y1) : Math.min(fr, y0); c0 = Math.min(c0, x0); c1 = Math.max(c1, x1); }
      });
      const at = fr + dir * 12;
      s.br = {or, dir, at, c0, c1, color: s.o.color};
      place(s.o, at + dir * 26, (c0 + c1) / 2, or, dir);
    }
  };
  R.x = -R.w / 2; R.y = -R.h / 2; R.or = null; R.dir = 0;
  const ks = R.kids;
  if (lay === 'right') placeKids(R, ks, R.x + R.w + MG(R, 'h'), 0, 'h', 1);
  else if (lay === 'left') placeKids(R, ks, R.x - MG(R, 'h'), 0, 'h', -1);
  else if (lay === 'down' || lay === 'org') placeKids(R, ks, R.y + R.h + MG(R, 'v'), 0, 'v', 1);
  else {
    const gr = {R: [], L: [], U: [], D: []};
    ks.forEach(k => (gr[k.n.side] || gr.R).push(k));
    placeKids(R, gr.R, R.x + R.w + MG(R, 'h'), 0, 'h', 1);
    placeKids(R, gr.L, R.x - MG(R, 'h'), 0, 'h', -1);
    const half = Math.max(plan(R, gr.R, 'h').total, plan(R, gr.L, 'h').total) / 2;
    const reach = R.w / 2 + MG(R, 'h') - 20;
    const wD = plan(R, gr.D, 'v').total, wU = plan(R, gr.U, 'v').total;
    placeKids(R, gr.D, Math.max(R.y + R.h + MG(R, 'v'), wD / 2 > reach ? half + 28 : 0), 0, 'v', 1);
    placeKids(R, gr.U, Math.min(R.y - MG(R, 'v'), wU / 2 > reach ? -half - 28 : 0), 0, 'v', -1);
  }
  const b = {x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9};
  for (const o of Lm.values()) { b.x0 = Math.min(b.x0, o.x - 24); b.y0 = Math.min(b.y0, o.y - 24); b.x1 = Math.max(b.x1, o.x + o.w + 24); b.y1 = Math.max(b.y1, o.y + o.h + 24); }
  void opt;
  return {L: Lm, B: b};
}

/* ================= Hình học dùng chung ================= */
const K4 = .5523;
function rrC(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
  const k = r * (1 - K4);
  return [['M', x + r, y], ['L', x + w - r, y], ['C', x + w - k, y, x + w, y + k, x + w, y + r], ['L', x + w, y + h - r], ['C', x + w, y + h - k, x + w - k, y + h, x + w - r, y + h], ['L', x + r, y + h], ['C', x + k, y + h, x, y + h - k, x, y + h - r], ['L', x, y + r], ['C', x, y + k, x + k, y, x + r, y], ['Z']];
}
function ellC(cx0, cy0, rx, ry) {
  const kx = rx * K4, ky = ry * K4;
  return [['M', cx0 + rx, cy0], ['C', cx0 + rx, cy0 + ky, cx0 + kx, cy0 + ry, cx0, cy0 + ry], ['C', cx0 - kx, cy0 + ry, cx0 - rx, cy0 + ky, cx0 - rx, cy0], ['C', cx0 - rx, cy0 - ky, cx0 - kx, cy0 - ry, cx0, cy0 - ry], ['C', cx0 + kx, cy0 - ry, cx0 + rx, cy0 - ky, cx0 + rx, cy0], ['Z']];
}
function polyC(pts, r, closed = true) {
  const n = pts.length;
  if (n < 2) return [];
  if (!r || n < 3 || !closed) { const c = [['M', pts[0].x, pts[0].y], ...pts.slice(1).map(p => ['L', p.x, p.y])]; if (closed) c.push(['Z']); return c; }
  const c = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p = pts[i], p1 = pts[(i + 1) % n];
    const d0 = Math.hypot(p.x - p0.x, p.y - p0.y) || 1, d1 = Math.hypot(p1.x - p.x, p1.y - p.y) || 1, rr = Math.min(r, d0 / 2, d1 / 2);
    c.push([i ? 'L' : 'M', p.x + (p0.x - p.x) / d0 * rr, p.y + (p0.y - p.y) / d0 * rr], ['Q', p.x, p.y, p.x + (p1.x - p.x) / d1 * rr, p.y + (p1.y - p.y) / d1 * rr]);
  }
  c.push(['Z']); return c;
}
const pcache = {};
function parseD(d) {
  if (pcache[d]) return pcache[d];
  const t = d.match(/[MLCQZ]|-?[\d.]+/g) || [], out = []; let i = 0, cmd = 'M';
  while (i < t.length) {
    if (/[MLCQZ]/.test(t[i])) { cmd = t[i++]; if (cmd === 'Z') { out.push(['Z']); continue; } }
    const k = {M: 2, L: 2, C: 6, Q: 4}[cmd]; out.push([cmd, ...t.slice(i, i + k).map(Number)]); i += k; if (cmd === 'M') cmd = 'L';
  }
  return (pcache[d] = out);
}
const tx = (cmds, x, y, s) => cmds.map(a => a.length === 1 ? a : [a[0], ...a.slice(1).map((v, i) => i % 2 ? y + v * s : x + v * s)]);
function iconItems(id, x, y, size, gk, push) {
  const ic = ICONS[id]; if (!ic) return;
  const s = size / 24;
  for (const p of ic.g) {
    if (p.d) push({t: 'p', c: tx(parseD(p.d), x, y, s), f: p.f || null, s: p.s || null, w: (p.w || 0) * s, cap: 'round', g: gk});
    else if (p.c) push({t: 'p', c: ellC(x + p.c[0] * s, y + p.c[1] * s, p.c[2] * s, p.c[2] * s), f: p.f || null, s: p.s || null, w: (p.w || 0) * s, g: gk});
    else if (p.t) push({t: 't', x: x + p.x * s, y: y + p.y * s, z: p.z * s, b: p.b || 700, f: p.f, a: 'middle', s: p.t, g: gk});
  }
}
const IND = {
  note: 'M4 2 L10 2 L13 5 L13 14 L4 14 Z M6.5 8 L10.5 8 M6.5 11 L10.5 11',
  link: 'M6.8 9.2 L9.2 6.8 M7.5 4.5 L8.6 3.4 C10 2 12 2 13.3 3.3 C14.6 4.6 14.6 6.6 13.2 8 L12.1 9.1 M8.5 11.5 L7.4 12.6 C6 14 4 14 2.7 12.7 C1.4 11.4 1.4 9.4 2.8 8 L3.9 6.9',
  file: 'M11.2 5.2 L6.2 10.2 C5.4 11 5.8 12.4 7 12.4 C7.5 12.4 7.9 12.2 8.2 11.9 L12.9 7.2 C14.2 5.9 14.2 3.9 12.9 2.6 C11.6 1.3 9.6 1.3 8.3 2.6 L3.6 7.3 C1.8 9.1 1.8 12 3.6 13.8 C5.4 15.6 8.3 15.6 10.1 13.8 L13.6 10.3'
};

/* ================= Dựng cảnh ================= */
const port = (p, k) => {
  if (k.or === 'l') { const x = p.x + 12, y = p.y + p.h; return {x0: x, y0: y, x, y}; }
  if (k.or === 'h') { const x = k.dir > 0 ? p.x + p.w : p.x, y = p.y + p.h / 2; return {x0: x, y0: y, x: x + (p.d > 0 ? k.dir * 18 : 0), y}; }
  const y = k.dir > 0 ? p.y + p.h : p.y, x = p.x + p.w / 2; return {x0: x, y0: y, x, y: y + (p.d > 0 ? k.dir * 18 : 0)};
};
const entry = k => k.or === 'l' ? {x: k.x, y: k.y + k.h / 2} : k.or === 'h' ? {x: k.dir > 0 ? k.x : k.x + k.w, y: k.y + k.h / 2} : {x: k.x + k.w / 2, y: k.dir > 0 ? k.y : k.y + k.h};
function edgeC(p, k, lay) {
  const P = port(p, k), E = entry(k), c = [['M', P.x0, P.y0]];
  if (P.x !== P.x0 || P.y !== P.y0) c.push(['L', P.x, P.y]);
  if (k.or === 'l') { if (lay === 'org') c.push(['L', P.x, E.y], ['L', E.x, E.y]); else c.push(['L', P.x, E.y - 7], ['Q', P.x, E.y, P.x + 7, E.y], ['L', E.x, E.y]); }
  else if (lay === 'org' && k.or === 'v') { const my = P.y + (E.y - P.y) * .5; c.push(['L', P.x, my], ['L', E.x, my], ['L', E.x, E.y]); }
  else if (k.or === 'h') { const dx = E.x - P.x; c.push(['C', P.x + dx * .55, P.y, E.x - dx * .45, E.y, E.x, E.y]); }
  else { const dy = E.y - P.y; c.push(['C', P.x, P.y + dy * .55, E.x, E.y - dy * .45, E.x, E.y]); }
  return c;
}
// Đường nối thon: to ở ý chính, nhỏ dần về phía nhánh
function taper(c, w0, w1) {
  const pts = []; let cx0 = 0, cy0 = 0;
  for (const a of c) {
    if (a[0] === 'M') { cx0 = a[1]; cy0 = a[2]; pts.push([cx0, cy0]); }
    else if (a[0] === 'L') { cx0 = a[1]; cy0 = a[2]; pts.push([cx0, cy0]); }
    else if (a[0] === 'C') { for (let i = 1; i <= 20; i++) { const t = i / 20, u = 1 - t; pts.push([u * u * u * cx0 + 3 * u * u * t * a[1] + 3 * u * t * t * a[3] + t * t * t * a[5], u * u * u * cy0 + 3 * u * u * t * a[2] + 3 * u * t * t * a[4] + t * t * t * a[6]]); } cx0 = a[5]; cy0 = a[6]; }
  }
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = len[len.length - 1] || 1, Lf = [], Rt = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, hw = (w0 + (w1 - w0) * len[i] / T) / 2;
    Lf.push([pts[i][0] - dy / l * hw, pts[i][1] + dx / l * hw]); Rt.push([pts[i][0] + dy / l * hw, pts[i][1] - dx / l * hw]);
  }
  const e = pts[pts.length - 1], q = pts[Math.max(0, pts.length - 2)], ex = e[0] - q[0], ey = e[1] - q[1], el = Math.hypot(ex, ey) || 1, r = w1 / 2;
  const out = [['M', Lf[0][0], Lf[0][1]], ...Lf.slice(1).map(p => ['L', p[0], p[1]])];
  out.push(['Q', e[0] + ex / el * r * 1.3, e[1] + ey / el * r * 1.3, Rt[Rt.length - 1][0], Rt[Rt.length - 1][1]]);
  for (let i = Rt.length - 2; i >= 0; i--) out.push(['L', Rt[i][0], Rt[i][1]]);
  out.push(['Z']); return out;
}
const EW = (k, lay) => lay === 'org' ? (k.d === 1 ? 1.9 : 1.5) : k.d === 1 ? 3 : k.d === 2 ? 2.1 : 1.6;
function braceC(b, so) {
  const {or, dir, at, c0, c1} = b, w = 12 * dir, m = (c0 + c1) / 2, r = Math.max(2, Math.min(8, (c1 - c0) / 4)), E = entry(so);
  if (or === 'h') { const xm = at + w / 2, xe = at + w; return [['M', at, c0], ['Q', xm, c0, xm, c0 + r], ['L', xm, m - r], ['Q', xm, m, xe, m], ['Q', xm, m, xm, m + r], ['L', xm, c1 - r], ['Q', xm, c1, at, c1], ['M', xe, m], ['L', E.x, E.y]]; }
  const ym = at + w / 2, ye = at + w; return [['M', c0, at], ['Q', c0, ym, c0 + r, ym], ['L', m - r, ym], ['Q', m, ym, m, ye], ['Q', m, ym, m + r, ym], ['L', c1 - r, ym], ['Q', c1, ym, c1, at], ['M', m, ye], ['L', E.x, E.y]];
}
const togglePos = o => o.lk ? {x: o.x + 12, y: o.y + o.h + 10} : o.or === 'h' ? {x: o.dir > 0 ? o.x + o.w + 10 : o.x - 10, y: o.y + o.h / 2} : {x: o.x + o.w / 2, y: o.dir > 0 ? o.y + o.h + 10 : o.y - 10};

function nodeItems(o, push, op) {
  const n = o.n, lk = look(o), gk = 'n:' + n.id, {x, y, w, h, st} = o;
  if (op.ui && op.hiF && op.hiF.has(n.id)) push({t: 'p', c: rrC(x - 4, y - 4, w + 8, h + 8, (lk.shape === 'pill' ? h / 2 : st.r) + 4), s: '#f5b700', w: 2.5, ui: 1, g: gk});
  if (op.ui && (op.sel === n.id || (op.sels && op.sels.has(n.id)))) push({t: 'p', c: rrC(x - 5, y - 5, w + 10, h + 10, (lk.shape === 'pill' ? h / 2 : st.r) + 5), s: '@sel', w: 2.5, ui: 1, g: gk});
  if (op.ui && op.drop === n.id) push({t: 'p', c: rrC(x - 6, y - 6, w + 12, h + 12, st.r + 6), s: '#ff5a36', w: 3, ui: 1, g: gk});
  if (lk.shape === 'line') {
    push({t: 'p', c: rrC(x, y, w, h, 4), f: 'transparent', g: gk, ui: 1});
    push({t: 'p', c: [['M', x, y + h], ['L', x + w, y + h]], s: o.color || '@ink', w: 2.5, cap: 'round', g: gk});
  } else {
    const r = lk.shape === 'pill' ? h / 2 : lk.shape === 'rect' ? 3 : st.r;
    push({t: 'p', c: rrC(x, y, w, h, r), f: lk.fill || 'transparent', s: lk.stroke, w: lk.sw, dash: lk.dash, cap: n.st && n.st.bs === 'dot' ? 'round' : null, g: gk, sh: n.st && n.st.shd});
  }
  if (o.iw) push({t: 'i', x: x + (w - o.iw) / 2, y: y + st.py, w: o.iw, h: o.ih, src: imgs[n.img.id] || null, g: gk});
  let rx = x + (w - o.rowW) / 2;
  const ry = y + st.py + o.imgH, rc = ry + o.rowH / 2;
  if (o.ck) {
    push({t: 'p', c: rrC(rx, rc - 9, 18, 18, 4.5), f: n.done ? '#30a46c' : '@paper', s: n.done ? '#30a46c' : (lk.fill && lk.text === '#ffffff' ? '#ffffff' : '@mute'), w: 1.6, g: 'ck:' + n.id});
    if (n.done) push({t: 'p', c: [['M', rx + 4.2, rc + .2], ['L', rx + 7.6, rc + 3.6], ['L', rx + 13.8, rc - 3.6]], s: '#ffffff', w: 2.2, cap: 'round', g: 'ck:' + n.id});
    rx += o.ck;
  }
  if (o.ics.length) { let iy = rc - (o.ics.length * o.isz + (o.ics.length - 1) * 3) / 2; o.ics.forEach(id => { iconItems(id, rx, iy, o.isz, 'ic:' + n.id, push); iy += o.isz + 3; }); rx += o.isz + 6; }
  o.tx = rx; o.ty = rc - o.th / 2;
  if (!(op.edit === n.id)) {
    const tcol = op.check && n.done ? '@mute' : lk.text;
    const ax = lk.ta === 'left' ? rx : lk.ta === 'right' ? rx + o.tw : rx + o.tw / 2, an = lk.ta === 'left' ? 'start' : lk.ta === 'right' ? 'end' : 'middle';
    o.lines.forEach((l, i) => {
      const by = o.ty + i * st.lh + st.lh * .74;
      push({t: 't', x: ax, y: by, z: st.s, b: st.w, it: st.it, f: tcol, a: an, s: l, g: gk});
      if (lk.u && l) { cx.font = o.font; const lw = cx.measureText(l).width, x0 = an === 'start' ? ax : an === 'end' ? ax - lw : ax - lw / 2; push({t: 'p', c: [['M', x0, by + st.s * .16], ['L', x0 + lw, by + st.s * .16]], s: tcol, w: Math.max(1, st.s / 14), g: gk}); }
    });
  }
  rx += o.tw + 6;
  for (const k of o.inds) { push({t: 'p', c: tx(parseD(IND[k]), rx, rc - 8, 1), s: lk.text, w: 1.5, cap: 'round', g: 'bd:' + k + ':' + n.id}); push({t: 'p', c: rrC(rx - 2, rc - 10, 20, 20, 4), f: 'transparent', g: 'bd:' + k + ':' + n.id, ui: 1}); rx += 18; }
  if (o.d > 0 && !o.isSum && n.children.length) {
    const p = togglePos(o), col = o.color || '@ink';
    if (n.collapsed) {
      const c = count(n), r = c > 9 ? 11 : 9, q = o.lk ? {x: p.x, y: p.y + r - 8} : {x: p.x + (o.or === 'h' ? o.dir * (r - 8) : 0), y: p.y + (o.or === 'v' ? o.dir * (r - 8) : 0)};
      push({t: 'p', c: ellC(q.x, q.y, r, r), f: '@paper', s: col, w: 1.6, g: 'tg:' + n.id});
      push({t: 't', x: q.x, y: q.y + 4, z: 11, b: 700, f: '@ink', a: 'middle', s: c > 99 ? '99+' : String(c), g: 'tg:' + n.id});
      if (op.ui) push({t: 'p', c: ellC(q.x, q.y, 16, 16), f: 'transparent', g: 'tg:' + n.id, ui: 1});
    } else if (op.ui && !op.ro) {
      push({t: 'p', c: ellC(p.x, p.y, 8, 8), f: '@paper', s: col, w: 1.4, g: 'tg:' + n.id, ui: 1});
      push({t: 'p', c: [['M', p.x - 3.6, p.y], ['L', p.x + 3.6, p.y]], s: '@ink', w: 1.6, cap: 'round', g: 'tg:' + n.id, ui: 1});
      push({t: 'p', c: ellC(p.x, p.y, 15, 15), f: 'transparent', g: 'tg:' + n.id, ui: 1});
    }
  }
}

function scene(m, Lm, op = {}) {
  const out = [], lay = m.layout || 'balanced', push = it => out.push(it);
  const sb = shapeBoxes(m, Lm, op);
  shapeLayer(m, Lm, 'under', push, op, sb);
  for (const o of Lm.values()) if (o.parent && !o.isSum) {
    if (o.d === 1 && lay !== 'org') push({t: 'p', c: taper(edgeC(o.parent, o, lay), 5, 2), f: o.color, g: 'e:' + o.n.id, np: 1});
    else push({t: 'p', c: edgeC(o.parent, o, lay), s: o.color, w: EW(o, lay), cap: 'round', join: 'round', g: 'e:' + o.n.id, np: 1});
  }
  for (const o of Lm.values()) for (const s of o.sums) if (s.placed) push({t: 'p', c: braceC(s.br, s.o), s: s.br.color, w: 2, cap: 'round', join: 'round', g: 'e:' + s.o.n.id, np: 1});
  for (const o of Lm.values()) nodeItems(o, push, op);
  shapeLayer(m, Lm, 'over', push, op, sb);
  return out;
}

/* ================= Hình vẽ tự do ================= */
const SDEF = {
  rect: {c: '#6e56cf', w: 2, dash: 'solid', fill: null, r: 12, shd: false},
  ell: {c: '#6e56cf', w: 2, dash: 'solid', fill: null, shd: false},
  poly: {c: '#6e56cf', w: 2, dash: 'solid', fill: null, r: 6, shd: false},
  arrow: {c: '#6e56cf', w: 2, dash: 'dash', head: 'end'},
  text: {tc: '@ink', ts: 28, tb: true, ti: false, tg: false, ta: 'center', fill: null, c: null, w: 1, dash: 'solid', r: 8, shd: false},
  call: {c: '#3b3b3b', w: 1.2, dash: 'solid', fill: '#f6ead6', r: 8, shd: true, tc: '#e5484d', ts: 22, tb: true, ti: false, tg: true, ta: 'center', tw: 18}
};
const SNAME = {rect: 'Chữ nhật', ell: 'Hình tròn', poly: 'Đa giác', arrow: 'Mũi tên', text: 'Chữ', call: 'Ghi chú có đuôi'};
const sst = s => Object.assign({}, SDEF[s.t], s.st || {});
const dashOf = (d, w) => d === 'dash' ? [w * 4 + 2, w * 3 + 2] : d === 'dot' ? [.1, w * 2.6 + 2] : null;
function ptOf(p, Lm) {
  if (p && p.n) { const o = Lm.get(p.n); if (o) { p.x = o.x + p.fx * o.w; p.y = o.y + p.fy * o.h; } }
  return {x: p.x, y: p.y};
}
function shapeText(s, st) {
  const font = fontStr(st.tb ? 700 : 400, st.ts, st.ti), lh = Math.round(st.ts * 1.28);
  return {font, lh};
}
function shapeBoxes(m, Lm, op) {
  const out = {};
  for (const s of m.shapes || []) {
    const st = sst(s);
    if (s.t === 'rect' || s.t === 'ell') {
      if (s.wrap && s.wrap.ids && s.wrap.ids.length) {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
        for (const id of s.wrap.ids) { const o = Lm.get(id); if (!o) continue; any = true; x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h); }
        if (any) { const pd = s.wrap.pad || 14; s.x = x0 - pd; s.y = y0 - pd; s.w = x1 - x0 + pd * 2; s.h = y1 - y0 + pd * 2; }
      }
      out[s.id] = {x: s.x, y: s.y, w: s.w, h: s.h};
    } else if (s.t === 'poly') {
      const xs = s.pts.map(p => p.x), ys = s.pts.map(p => p.y);
      out[s.id] = {x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys)};
    } else if (s.t === 'arrow') {
      const A = ptOf(s.a, Lm), Bp = ptOf(s.b, Lm), H = arrowMid(A, Bp, s.bend || 0);
      out[s.id] = {x: Math.min(A.x, Bp.x, H.x), y: Math.min(A.y, Bp.y, H.y), w: Math.abs(Math.max(A.x, Bp.x, H.x) - Math.min(A.x, Bp.x, H.x)), h: Math.abs(Math.max(A.y, Bp.y, H.y) - Math.min(A.y, Bp.y, H.y)), A, B: Bp, H};
    } else if (s.t === 'text') {
      const {font, lh} = shapeText(s, st), lines = op.editS === s.id && op.edSize ? null : String(s.txt || '').split('\n');
      const w = op.editS === s.id && op.edSize ? op.edSize.w + 20 : Math.max(30, textW(lines, font) + 20), h = op.editS === s.id && op.edSize ? op.edSize.h + 12 : lines.length * lh + 12;
      out[s.id] = {x: s.x - w / 2, y: s.y - h / 2, w, h, lines, font, lh};
    } else if (s.t === 'call') {
      const {font, lh} = shapeText(s, st), pad = 14, lines = op.editS === s.id ? null : wrap(s.txt || '', font, Math.max(40, s.w - pad * 2));
      const h = op.editS === s.id && op.edSize ? op.edSize.h + pad * 2 : Math.max(46, lines.length * lh + pad * 2);
      out[s.id] = {x: s.x, y: s.y, w: s.w, h, lines, font, lh, pad, T: ptOf(s.tip, Lm)};
    }
  }
  return out;
}
const arrowCtl = (A, Bp, bend) => { const mx = (A.x + Bp.x) / 2, my = (A.y + Bp.y) / 2, dx = Bp.x - A.x, dy = Bp.y - A.y, l = Math.hypot(dx, dy) || 1; return {x: mx - dy / l * bend * 2, y: my + dx / l * bend * 2, nx: -dy / l, ny: dx / l, mx, my}; };
const arrowMid = (A, Bp, bend) => { const c = arrowCtl(A, Bp, bend); return {x: c.mx + c.nx * bend, y: c.my + c.ny * bend}; };
function head(P, C, w, col, gk, push) {
  const dx = P.x - C.x, dy = P.y - C.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, hl = 9 + w * 2.4, hw = hl * .5;
  push({t: 'p', c: [['M', P.x, P.y], ['L', P.x - ux * hl - uy * hw, P.y - uy * hl + ux * hw], ['L', P.x - ux * hl * .72, P.y - uy * hl * .72], ['L', P.x - ux * hl + uy * hw, P.y - uy * hl - ux * hw], ['Z']], f: col, s: col, w: 1, join: 'round', g: gk});
  return {x: P.x - ux * hl * .7, y: P.y - uy * hl * .7};
}
function calloutC(b, r, tw) {
  const {x, y, w, h, T} = b; r = Math.min(r, w / 2, h / 2); const k = r * (1 - K4);
  const cxx = x + w / 2, cyy = y + h / 2, inside = T.x > x && T.x < x + w && T.y > y && T.y < y + h;
  let side = null, u = 0;
  if (!inside) {
    const dx = T.x - cxx, dy = T.y - cyy;
    if (Math.abs(dx) / w > Math.abs(dy) / h) { side = dx > 0 ? 'r' : 'l'; u = clamp(cyy + dy * (w / 2) / Math.abs(dx), y + r + tw / 2, y + h - r - tw / 2); }
    else { side = dy > 0 ? 'b' : 't'; u = clamp(cxx + dx * (h / 2) / Math.abs(dy), x + r + tw / 2, x + w - r - tw / 2); }
    if ((side === 'r' || side === 'l') && h - 2 * r < tw) u = cyy;
    if ((side === 't' || side === 'b') && w - 2 * r < tw) u = cxx;
  }
  const c = [['M', x + r, y]];
  if (side === 't') c.push(['L', u - tw / 2, y], ['L', T.x, T.y], ['L', u + tw / 2, y]);
  c.push(['L', x + w - r, y], ['C', x + w - k, y, x + w, y + k, x + w, y + r]);
  if (side === 'r') c.push(['L', x + w, u - tw / 2], ['L', T.x, T.y], ['L', x + w, u + tw / 2]);
  c.push(['L', x + w, y + h - r], ['C', x + w, y + h - k, x + w - k, y + h, x + w - r, y + h]);
  if (side === 'b') c.push(['L', u + tw / 2, y + h], ['L', T.x, T.y], ['L', u - tw / 2, y + h]);
  c.push(['L', x + r, y + h], ['C', x + k, y + h, x, y + h - k, x, y + h - r]);
  if (side === 'l') c.push(['L', x, u + tw / 2], ['L', T.x, T.y], ['L', x, u - tw / 2]);
  c.push(['L', x, y + r], ['C', x, y + k, x + k, y, x + r, y], ['Z']);
  return c;
}
const isBox = s => s.t === 'rect' || s.t === 'ell' || s.t === 'poly';
const fillOf = (s, st) => { if (!st.fill) return null; const a = st.fa ?? (isBox(s) ? .16 : 1); return a >= 1 ? st.fill : {mix: st.fill, a}; };
function textItems(b, st, gk, push, s) {
  const pad = b.pad || 10, n = b.lines.length;
  const top = b.y + (b.h - n * b.lh) / 2;
  const ax = st.ta === 'left' ? b.x + pad : st.ta === 'right' ? b.x + b.w - pad : b.x + b.w / 2, an = st.ta === 'left' ? 'start' : st.ta === 'right' ? 'end' : 'middle';
  b.lines.forEach((l, i) => push({t: 't', x: ax, y: top + i * b.lh + b.lh * .74, z: st.ts, b: st.tb ? 700 : 400, it: st.ti, f: st.tc, a: an, s: l, g: gk, gl: st.tg ? {c: '#ffffff', w: Math.max(3, st.ts * .2)} : null}));
  void s;
}
function shapeLayer(m, Lm, layer, push, op, sb) {
  for (const s of m.shapes || []) {
    const under = s.t === 'rect' || s.t === 'ell' || s.t === 'poly';
    if ((layer === 'under') !== under) continue;
    const st = sst(s), gk = 's:' + s.id, b = sb[s.id], dash = dashOf(st.dash, st.w), col = st.dash === 'none' ? null : st.c;
    const fl = fillOf(s, st);
    if (s.t === 'rect' || s.t === 'ell' || s.t === 'poly') {
      const c = s.t === 'rect' ? rrC(b.x, b.y, b.w, b.h, st.r) : s.t === 'ell' ? ellC(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2) : polyC(s.pts, st.r);
      if (op.ui) push({t: 'p', c, f: 'transparent', s: 'transparent', w: 18, g: gk, ui: 1});
      push({t: 'p', c, f: fl, s: col, w: st.w, dash, cap: st.dash === 'dot' ? 'round' : 'butt', join: 'round', g: gk, sh: st.shd, np: 1});
    } else if (s.t === 'arrow') {
      const A = b.A, Bp = b.B, C = arrowCtl(A, Bp, s.bend || 0);
      let a2 = A, b2 = Bp;
      if (col && (st.head === 'end' || st.head === 'both')) b2 = head(Bp, C, st.w, col, gk, push);
      if (col && (st.head === 'start' || st.head === 'both')) a2 = head(A, C, st.w, col, gk, push);
      const c = [['M', a2.x, a2.y], ['Q', C.x, C.y, b2.x, b2.y]];
      push({t: 'p', c, s: col, w: st.w, dash, cap: 'round', g: gk, np: 1});
      if (op.ui) push({t: 'p', c: [['M', A.x, A.y], ['Q', C.x, C.y, Bp.x, Bp.y]], s: 'transparent', w: 28, g: gk, hs: 1, ui: 1});
    } else if (s.t === 'text') {
      push({t: 'p', c: rrC(b.x, b.y, b.w, b.h, st.r), f: fl || 'transparent', s: st.c && st.dash !== 'none' ? st.c : null, w: st.w, dash, g: gk, sh: st.shd && st.fill});
      if (op.editS !== s.id) textItems(b, st, gk, push, s);
    } else if (s.t === 'call') {
      push({t: 'p', c: calloutC(b, st.r, st.tw), f: fl || '@paper', s: col, w: st.w, dash, join: 'round', g: gk, sh: st.shd});
      if (op.editS !== s.id) textItems(b, st, gk, push, s);
    }
  }
}

/* ================= Vẽ SVG ================= */
function colr(c) {
  if (c == null) return 'none';
  if (typeof c === 'object') return `color-mix(in srgb,${c.mix} ${Math.round(c.a * 100)}%,var(--paper))`;
  if (c[0] === '@') return `var(--${c.slice(1)})`;
  return c;
}
const dStr = c => c.map(a => a[0] + a.slice(1).map(v => Math.round(v * 100) / 100).join(' ')).join('');
function itemSVG(it) {
  if (it.t === 'p') {
    let st = `fill:${colr(it.f)};stroke:${colr(it.s)}`;
    if (it.s) st += `;stroke-width:${it.w}` + (it.cap ? `;stroke-linecap:${it.cap}` : '') + (it.join ? `;stroke-linejoin:${it.join}` : '') + (it.dash ? `;stroke-dasharray:${it.dash.join(' ')}` : '');
    if (it.sh) st += ';filter:drop-shadow(0 3px 4px rgba(0,0,0,.22))';
    return `<path d="${dStr(it.c)}" style="${st}"${it.hs ? ' class="hs"' : it.np ? ' class="np"' : ''}/>`;
  }
  if (it.t === 't') {
    let st = `font:${it.it ? 'italic ' : ''}${it.b} ${it.z}px ${FF.replace(/"/g, "'")};fill:${colr(it.f)}`;
    if (it.gl) st += `;stroke:${it.gl.c};stroke-width:${it.gl.w};paint-order:stroke;stroke-linejoin:round`;
    return `<text x="${Math.round(it.x * 100) / 100}" y="${Math.round(it.y * 100) / 100}" text-anchor="${it.a}" style="${st}">${esc(it.s)}</text>`;
  }
  if (it.t === 'i') return it.src ? `<image href="${it.src}" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" preserveAspectRatio="xMidYMid slice"/>` : `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="6" style="fill:var(--chip)"/>`;
  return '';
}
function toGroups(items, op) {
  const out = []; let cur = null, buf = '';
  const close = () => { if (cur === null) return; const id = cur.split(':').pop(); const fade = op.fade && op.fade.has(id) && !cur.startsWith('s:'), dimF = op.dimF && !cur.startsWith('s:') && op.dimF.has(id); const tr = op.dragT && cur === 'n:' + op.dragT.id ? ` transform="translate(${op.dragT.dx},${op.dragT.dy})"` : ''; out.push([cur, `<g data-g="${cur}"${fade ? ` class="${op.hide ? 'ghost0' : 'fade'}"` : dimF ? ' class="dimF"' : ''}${tr}>${buf}</g>`]); buf = ''; };
  for (const it of items) { if (it.g !== cur) { close(); cur = it.g; } buf += itemSVG(it); }
  close();
  return out;
}
const toSVG = (items, op) => toGroups(items, op).map(x => x[1]).join('');
// Chỉ thay những nhóm hình thật sự đổi, sơ đồ lớn vẫn mượt
let wPrev = null;
function patchWorld(gs) {
  const kids = world.children;
  if (wPrev && wPrev.length === gs.length && kids.length === gs.length && gs.every((x, i) => x[0] === wPrev[i][0])) {
    const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'g'), ch = [];
    for (let i = 0; i < gs.length; i++) if (gs[i][1] !== wPrev[i][1]) ch.push(i);
    if (ch.length > gs.length / 2) world.innerHTML = gs.map(x => x[1]).join('');
    else for (const i of ch) { tmp.innerHTML = gs[i][1]; kids[i].replaceWith(tmp.firstChild); }
  } else world.innerHTML = gs.map(x => x[1]).join('');
  wPrev = gs;
}

/* ================= Hiển thị ================= */
let rafR = 0;
// Khi kéo, vẽ tối đa một lần mỗi khung hình
function renderSoon() { if (!rafR) rafR = requestAnimationFrame(() => { rafR = 0; render(); }); }
function render() {
  if (rafR) { cancelAnimationFrame(rafR); rafR = 0; }
  if (sel && !find(sel) && !ro) sel = map.root.id;
  if (ssel && !map.shapes.find(s => s.id === ssel)) ssel = null;
  for (const id of [...msel.n]) if (!find(id)) msel.n.delete(id);
  for (const id of [...msel.s]) if (!shapeById(id)) msel.s.delete(id);
  if (selCount() === 1) normSel();
  if (view === 'map') {
    const vm = drag && drag.pv ? drag.pv : map;
    const r = build(vm); L = r.L; B = r.B;
    const op = {ui: 1, sel: ssel || isMulti() ? null : sel, sels: isMulti() ? msel.n : null, drop: dropId, edit: ed && ed.kind === 'node' ? ed.id : null, editS: ed && ed.kind === 'shape' ? ed.id : null, edSize: ed && ed.kind === 'shape' ? ed.size : null, check: map.check, ro};
    const fs = icfSet(); if (fs) { op.dimF = new Set(); op.hiF = new Set(); walk(vm.root, n => { ((n.icons || []).some(k => fs.has(k)) ? op.hiF : op.dimF).add(n.id); }); }
    if (drag) { op.fade = drag.skip; if (drag.pv && !(drag.tgt && !drag.tgt.child)) op.hide = 1; }
    const items = scene(vm, L, op), gs = toGroups(items, op);
    if (drag) gs.push(...dragLayer());
    patchWorld(gs);
    apply();
  } else renderList();
  header();
  const busy = g && (g.t === 'move' || g.t === 'drag' || g.t === 'handle' || g.t === 'pinch');
  if (!busy) { bar(); fpSync(); }
}
function apply() {
  world.setAttribute('transform', `translate(${vw.x},${vw.y}) scale(${vw.k})`);
  $('#zV').textContent = Math.round(vw.k * 100) + '%';
  drawUI();
  if (ed) placeEd();
}
const S = (x, y) => ({x: vw.x + x * vw.k, y: vw.y + y * vw.k});
function plusH(x, y, h) { return `<g data-h="${h}"><circle cx="${x}" cy="${y}" r="20" fill="transparent"/><circle cx="${x}" cy="${y}" r="12.5" style="fill:var(--paper);stroke:var(--sel);stroke-width:1.8"/><path d="M${x - 5.5} ${y}H${x + 5.5}M${x} ${y - 5.5}V${y + 5.5}" style="stroke:var(--sel);stroke-width:2;stroke-linecap:round"/></g>`; }
// Ngôi sao nhỏ ở góc trên bên phải ô: bấm là mở bảng Biểu tượng
let hovId = null;
function starH(o) {
  const p = S(o.x + o.w, o.y), x = p.x + 1, y = p.y - 1, r = 6.2, ri = 2.7;
  let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? ri : r; d += (i ? 'L' : 'M') + (x + rr * Math.cos(a)).toFixed(1) + ' ' + (y + rr * Math.sin(a)).toFixed(1); }
  return `<g data-h="ico:${o.n.id}" class="starH"><title>Chèn biểu tượng</title><circle cx="${x}" cy="${y}" r="17" fill="transparent"/><circle cx="${x}" cy="${y}" r="11" style="fill:var(--paper);stroke:var(--line);stroke-width:1.2"/><path d="${d}Z" style="fill:#f5b700;stroke:#e0a100;stroke-width:.8;stroke-linejoin:round"/></g>`;
}
function nodeHandles(o) {
  const out = [], n = o.n, k = vw.k;
  if (o.isSum) return out;
  if (o.d === 0) {
    const lay = map.layout, sides = lay === 'balanced' ? ['R', 'L', 'U', 'D'] : lay === 'right' ? ['R'] : lay === 'left' ? ['L'] : ['D'];
    for (const s of sides) {
      const p = s === 'R' ? S(o.x + o.w, o.y + o.h / 2) : s === 'L' ? S(o.x, o.y + o.h / 2) : s === 'U' ? S(o.x + o.w / 2, o.y) : S(o.x + o.w / 2, o.y + o.h);
      out.push([p.x + (s === 'R' ? 26 : s === 'L' ? -26 : 0), p.y + (s === 'D' ? 26 : s === 'U' ? -26 : 0), 'side:' + s]);
    }
    return out;
  }
  const off = n.children.length ? Math.max(44, 26 * k + 18) : 26;
  if (o.or === 'l') {
    const p = S(o.x + o.w, o.y + o.h / 2), t = S(o.x + o.w / 2, o.y), b = S(o.x + o.w / 2, o.y + o.h);
    out.push([p.x + 26, p.y, 'child'], [t.x, t.y - 22, 'before'], [b.x, b.y + 22, 'after']);
  } else if (o.or === 'h') {
    const p = S(o.dir > 0 ? o.x + o.w : o.x, o.y + o.h / 2), t = S(o.x + o.w / 2, o.y), b = S(o.x + o.w / 2, o.y + o.h);
    out.push([p.x + o.dir * off, p.y, 'child'], [t.x, t.y - 22, 'before'], [b.x, b.y + 22, 'after']);
  } else {
    const p = S(o.x + o.w / 2, o.dir > 0 ? o.y + o.h : o.y), a = S(o.x, o.y + o.h / 2), b = S(o.x + o.w, o.y + o.h / 2);
    out.push([p.x, p.y + o.dir * off, 'child'], [a.x - 22, a.y, 'before'], [b.x + 22, b.y, 'after']);
  }
  return out;
}
function shapeHandles(s) {
  const sb = shapeBoxes(map, L, ed && ed.kind === 'shape' ? {editS: ed.id, edSize: ed.size} : {}), b = sb[s.id]; if (!b) return [];
  const out = [];
  if (s.t === 'rect' || s.t === 'ell') [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].forEach((p, i) => out.push([p[0], p[1], 'hc:' + i]));
  if (s.t === 'call') { out.push([b.x + b.w, b.y + b.h, 'hw'], [b.T.x, b.T.y, 'ht']); }
  if (s.t === 'poly') s.pts.forEach((p, i) => out.push([p.x, p.y, 'hv:' + i]));
  if (s.t === 'arrow') out.push([b.A.x, b.A.y, 'ha'], [b.B.x, b.B.y, 'hb'], [b.H.x, b.H.y, 'hm']);
  return {box: b, hs: out};
}
function drawUI() {
  let h = '';
  if (view === 'map') {
    const dashBox = (b, pad = 6) => { const a = S(b.x, b.y); return `<rect x="${a.x - pad}" y="${a.y - pad}" width="${b.w * vw.k + pad * 2}" height="${b.h * vw.k + pad * 2}" rx="6" style="fill:none;stroke:var(--sel);stroke-width:1.5;stroke-dasharray:5 4" class="np"/>`; };
    if (isMulti()) {
      if (msel.s.size) { const sb = shapeBoxes(map, L, {}); for (const id of msel.s) if (sb[id]) h += dashBox(sb[id]); }
    } else if (ssel) {
      const s = map.shapes.find(x => x.id === ssel), r = s && shapeHandles(s);
      if (r && r.box) {
        if (s.t !== 'arrow') h += dashBox(r.box);
        if (!ro) for (const [x, y, id] of r.hs) { const p = S(x, y), mid = id === 'hm'; h += `<g data-h="${id}"><circle cx="${p.x}" cy="${p.y}" r="18" fill="transparent"/><circle cx="${p.x}" cy="${p.y}" r="${mid ? 8 : 7}" style="fill:${mid ? 'var(--sel)' : 'var(--paper)'};stroke:var(--sel);stroke-width:2"/></g>`; }
      }
    } else if (!ro && !ed && !drag && sel && !multiOn && !(drawOn && tool !== 'select')) {
      const o = L.get(sel);
      if (o) { for (const [x, y, id] of nodeHandles(o)) h += plusH(x, y, id); if (!o.isSum) h += starH(o); }
    }
    if (!ro && !ed && !drag && hovId && hovId !== sel && !isMulti() && !multiOn && !(drawOn && tool !== 'select')) { const o = L.get(hovId); if (o && !o.isSum) h += starH(o); }
    if (draft) {
      const st = Object.assign({}, SDEF[draft.t] || {}, (store.sdef || {})[draft.t] || {}), dsh = 'fill:#6e56cf14;stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4';
      const a0 = S(draft.x0, draft.y0), a1 = S(draft.x1, draft.y1);
      h += `<circle cx="${a0.x}" cy="${a0.y}" r="5" class="np" style="fill:#6e56cf"/>`;
      if (draft.t === 'rect' || draft.t === 'ell') { const a = S(Math.min(draft.x0, draft.x1), Math.min(draft.y0, draft.y1)), w = Math.abs(draft.x1 - draft.x0) * vw.k, hh = Math.abs(draft.y1 - draft.y0) * vw.k; h += draft.t === 'rect' ? `<rect x="${a.x}" y="${a.y}" width="${w}" height="${hh}" rx="${Math.min((st.r || 0) * vw.k, w / 2, hh / 2)}" class="np" style="${dsh}"/>` : `<ellipse cx="${a.x + w / 2}" cy="${a.y + hh / 2}" rx="${w / 2}" ry="${hh / 2}" class="np" style="${dsh}"/>`; }
      if (draft.t === 'arrow') h += `<path d="M${a0.x} ${a0.y}L${a1.x} ${a1.y}" class="np" style="stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4"/>`;
      if (draft.t === 'call') { const bw = 220 * vw.k, bh = 56 * vw.k; h += `<path d="M${a0.x} ${a0.y}L${a1.x} ${a1.y}" class="np" style="stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4"/><rect x="${a1.x - bw / 2}" y="${a1.y - bh / 2}" width="${bw}" height="${bh}" rx="${8 * vw.k}" class="np" style="${dsh}"/>`; }
    }
    if (polyDraft && polyDraft.pts.length) {
      const pts = polyDraft.pts.map(p => S(p.x, p.y)); let d = 'M' + pts.map(p => p.x + ' ' + p.y).join('L');
      if (polyDraft.hover) { const q = S(polyDraft.hover.x, polyDraft.hover.y); d += 'L' + q.x + ' ' + q.y; }
      h += `<path d="${d}" class="np" style="fill:none;stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4"/>`;
      pts.forEach((p, i) => { h += `<circle cx="${p.x}" cy="${p.y}" r="${i ? 4 : 8}" class="np" style="fill:${i ? '#6e56cf' : '#fff'};stroke:#6e56cf;stroke-width:2"/>`; });
    }
    if (snapMark) { const p = S(snapMark.x, snapMark.y); h += `<circle cx="${p.x}" cy="${p.y}" r="9" class="np" style="fill:none;stroke:#ff5a36;stroke-width:2.5"/>`; }
  }
  uiG.innerHTML = h;
}
/* Lọc theo biểu tượng: 5 nhóm chính; bấm nhóm là lọc cả nhóm, trong nhóm chọn được từng biểu tượng */
const ICF = [['Đánh dấu', 'star'], ['Cảnh báo', 'warn'], ['Cấm, hủy', 'noent'], ['Ưu tiên', 'p1'], ['Tiến độ', 'g25']].map(([nm, rep]) => ({nm, rep, ids: (ICON_GROUPS.find(x => x[0] === nm) || [0, []])[1]}));
let icF = null; // {mid, gi, ids: Set | null}
const icfPop = document.createElement('div'); icfPop.id = 'icfPop'; icfPop.hidden = true; document.body.appendChild(icfPop);
function icfSet() {
  if (!icF || icF.mid !== map.id || view !== 'map') return null;
  return icF.ids && icF.ids.size ? icF.ids : new Set(ICF[icF.gi].ids);
}
function icfCounts() {
  const c = {}; walk(map.root, n => { for (const k of new Set(n.icons || [])) c[k] = (c[k] || 0) + 1; });
  return c;
}
function icfSync() {
  const el = $('#icf'), c = icfCounts(), gc = ICF.map(G => { let t = 0; walk(map.root, n => { if ((n.icons || []).some(k => G.ids.includes(k))) t++; }); return t; });
  if (icF && (icF.mid !== map.id || !gc[icF.gi])) { icF = null; icfPop.hidden = true; }
  const any = gc.some(Boolean);
  el.hidden = !any || view !== 'map';
  if (el.hidden) { icfPop.hidden = true; return; }
  el.innerHTML = ICF.map((G, i) => `<button data-i="${i}" class="${icF && icF.gi === i ? 'on' : ''}" ${gc[i] ? '' : 'disabled'} title="Lọc: ${G.nm}${gc[i] ? ' · ' + gc[i] + ' ô' : ''}" aria-pressed="${!!(icF && icF.gi === i)}">${iconSVG(icF && icF.gi === i && icF.ids && icF.ids.size === 1 ? [...icF.ids][0] : G.rep, 20)}${gc[i] ? `<small>${gc[i]}</small>` : ''}</button>`).join('');
  if (!icfPop.hidden) icfPopDraw(c);
}
function icfPopDraw(c = icfCounts()) {
  if (!icF) { icfPop.hidden = true; return; }
  const G = ICF[icF.gi], all = !icF.ids || !icF.ids.size;
  icfPop.innerHTML = `<div class="ih">${G.nm}</div><div class="ir"><button data-k="*" class="all${all ? ' on' : ''}">Cả nhóm</button>${G.ids.map(k => `<button data-k="${k}" class="${!all && icF.ids.has(k) ? 'on' : ''}" ${c[k] ? '' : 'disabled'} title="${ICONS[k].n}">${iconSVG(k, 22)}${c[k] ? `<small>${c[k]}</small>` : ''}</button>`).join('')}</div><button class="off" data-k="-">Bỏ lọc</button>`;
  const b = $('#icf').querySelector(`[data-i="${icF.gi}"]`);
  icfPop.hidden = false;
  if (b) { const r = b.getBoundingClientRect(), w = icfPop.offsetWidth; icfPop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px'; icfPop.style.top = r.bottom + 8 + 'px'; }
}
$('#icf').addEventListener('click', e => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  const i = +b.dataset.i;
  if (icF && icF.gi === i) { icF = null; icfPop.hidden = true; }
  else { icF = {mid: map.id, gi: i, ids: null}; icfPop.hidden = false; }
  render(); if (!icfPop.hidden) icfPopDraw();
});
icfPop.addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b || !icF) return;
  const k = b.dataset.k;
  if (k === '-') { icF = null; icfPop.hidden = true; }
  else if (k === '*') icF.ids = null;
  else { if (!icF.ids) icF.ids = new Set(); icF.ids.has(k) ? icF.ids.delete(k) : icF.ids.add(k); }
  render(); if (icF) icfPopDraw();
});
addEventListener('pointerdown', e => { if (!icfPop.hidden && !e.target.closest('#icfPop,#icf')) icfPop.hidden = true; }, true);
addEventListener('resize', () => { if (!icfPop.hidden) icfPopDraw(); });
$('#strip').addEventListener('scroll', () => { if (!icfPop.hidden) icfPopDraw(); }, {passive: true});
function header() {
  $('#ttlT').textContent = map.root.text.split('\n')[0] || 'Chưa đặt tên';
  $('#ttlS').textContent = ro ? 'Chỉ xem' : (map.sample ? 'Sơ đồ mẫu, cứ sửa thoải mái · ' : '') + LAYN[map.layout] + ' · ' + count(map.root) + ' ý';
  $('#bUndo').disabled = ro || !hist.length; $('#bRedo').disabled = ro || !fut.length;
  let tot = 0, dn = 0; walk(map.root, (n, p) => { if (p) { tot++; if (n.done) dn++; } });
  $('#ckN').textContent = dn + '/' + tot;
  $('#bCheck').classList.toggle('on', !!map.check); $('#bCheck').setAttribute('aria-pressed', !!map.check);
  $('#bDraw').classList.toggle('on', drawOn); $('#bDraw').setAttribute('aria-pressed', drawOn);
  $('#bDraw').disabled = view !== 'map' || ro;
  $('#vMap').classList.toggle('on', view === 'map'); $('#vList').classList.toggle('on', view === 'list');
  $('#zoom').hidden = view !== 'map';
  icfSync();
  $('#banner').hidden = !ro; $('#ur').hidden = ro;
  const hint = $('#hint');
  let t = '';
  if (view === 'map' && drawOn && tool !== 'select') t = (draft && draft.pend ? HINT2[tool] : HINTS[tool]) + (snapOn ? '' : ' (đang tắt bắt điểm)');
  else if (view === 'map' && multiOn) t = 'Chạm để thêm hoặc bỏ từng ô, từng hình. Bấm Xong khi chọn đủ.';
  hint.hidden = !t; hint.textContent = t;
}
const HINTS = {rect: 'Chạm góc đầu rồi chạm góc đối diện, hoặc giữ và kéo. Vẽ quanh các ô để khung bám theo ô.', ell: 'Chạm góc đầu rồi chạm góc đối diện, hoặc giữ và kéo.', poly: 'Chạm từng đỉnh, chạm lại điểm đầu để khép hình.', arrow: 'Chạm điểm gốc rồi chạm điểm mũi, hoặc giữ và kéo. Chạm lên ô để mũi tên bám ô.', text: 'Chạm vào chỗ muốn đặt chữ.', call: 'Chạm chỗ cần chỉ (đầu đuôi), rồi chạm chỗ đặt khung ghi chú.'};
const HINT2 = {rect: 'Chạm góc đối diện để xong hình.', ell: 'Chạm góc đối diện để xong hình.', arrow: 'Chạm điểm mũi tên.', call: 'Chạm chỗ đặt khung ghi chú.'};

/* ================= Thanh công cụ dưới ================= */
const IC = {
  child: '<path d="M5 4v8a4 4 0 0 0 4 4h10"/><path d="m16 13 3 3-3 3"/>',
  sib: '<path d="M4 7h16M4 17h8"/><path d="M17 14v6M14 17h6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13 7 4 4"/>',
  color: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1.3 1-1.6 2-1.6H18a3 3 0 0 0 3-3C21 6.5 17 3 12 3z"/><path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01"/>',
  icon: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  note: '<path d="M5 5h14v10l-5 5H5z"/><path d="M14 20v-5h5"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  img: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  file: '<path d="m15 7-6.5 6.5a1.6 1.6 0 0 0 2.3 2.3L17.3 9.3a3.3 3.3 0 0 0-4.6-4.6L6 11.4a5 5 0 0 0 7 7L19.5 12"/>',
  brace: '<path d="M5 4c2 0 3 1 3 3v2.5C8 11 9 12 10.5 12 9 12 8 13 8 14.5V17c0 2-1 3-3 3"/><path d="M13.5 12H20"/>',
  fold: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12h7"/>',
  unfold: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12h7M12 8.5v7"/>',
  del: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" style="stroke-width:3"/>',
  sel: '<path d="M5 3l14 8-6 1.5L10 19z"/>',
  rect: '<rect x="3.5" y="6" width="17" height="12" rx="2.5"/>',
  ell: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  poly: '<path d="M12 3.5 20.5 10 17 20H7L3.5 10z"/>',
  arrow: '<path d="M4 18C8 8 14 6 20 6"/><path d="m15.5 3.5 4.5 2.5-2.5 4.5"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  call: '<path d="M4 5h16v10H10l-5 4v-4H4z"/>',
  snap: '<circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  done: '<path d="m5 12 5 5 9-10"/>',
  fmt: '<path d="M4 7h10M4 12h16M4 17h7"/><circle cx="17" cy="7" r="2.5"/><circle cx="14" cy="17" r="2.5"/>',
  dup: '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  front: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>',
  back: '<rect x="4" y="4" width="12" height="12" rx="2"/><path d="M20 8v10a2 2 0 0 1-2 2H8"/>',
  unpin: '<path d="M8 12h8M4 8l4 4-4 4M20 8l-4 4 4 4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  finish: '<path d="M5 12.5 10 17l9-10"/>',
  multi: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/><path d="M13 7h5v3M11 17H6v-3"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  exp: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'
};
const btn = (a, ic, label, cls = '', dis = false) => `<button data-a="${a}" class="${cls}"${dis ? ' disabled' : ''}><svg class="i" viewBox="0 0 24 24">${IC[ic]}</svg><span>${label}</span></button>`;
const multiBtn = () => btn('multi', 'multi', multiOn ? 'Xong · ' + Math.max(selCount(), 1) : 'Chọn nhiều', multiOn ? 'on' : '');
function bar() {
  if (ro) { barEl.hidden = true; return; }
  barEl.hidden = false;
  let h = '';
  if (view === 'map' && isMulti()) {
    const nN = msel.n.size, nS = msel.s.size;
    h = `<span class="cnt">Đang chọn ${nN + nS}</span>` + (multiOn ? multiBtn() : '') +
      (nN && !nS ? btn('m-brace', 'brace', 'Ngoặc') + btn('m-fmt', 'fmt', 'Định dạng', 'pri') + btn('m-color', 'color', 'Màu') + btn('m-icon', 'icon', 'Biểu tượng') + btn('m-done', 'done', 'Đã xong') + btn('m-fold', 'fold', 'Thu gọn') : '') +
      (nS && !nN ? btn('m-fmt', 'fmt', 'Định dạng', 'pri') + btn('m-dup', 'dup', 'Nhân bản') : '') +
      btn('m-del', 'del', 'Xóa', 'dng') + btn('m-clear', 'close', 'Bỏ chọn');
  } else if (view === 'map' && ssel) {
    const s = map.shapes.find(x => x.id === ssel);
    h = btn('s-fmt', 'fmt', 'Định dạng', 'pri') + (s.t === 'text' || s.t === 'call' ? btn('s-edit', 'edit', 'Sửa chữ') : '') + multiBtn() + btn('s-dup', 'dup', 'Nhân bản') + btn('s-front', 'front', 'Lên trên') + btn('s-back', 'back', 'Xuống dưới') +
      (attached(s) ? btn('s-free', 'unpin', 'Bỏ bám ô') : '') + btn('s-del', 'del', 'Xóa', 'dng') + btn('s-done', 'done', 'Xong');
  } else if (view === 'map' && drawOn) {
    h = ['sel', 'rect', 'poly', 'ell', 'arrow', 'text', 'call'].map(t => btn('t-' + t, t, t === 'sel' ? 'Chọn' : t === 'call' ? 'Ghi chú' : SNAME[t], tool === (t === 'sel' ? 'select' : t) ? 'on' : '')).join('') +
      '<span class="sep"></span>' + (polyDraft ? btn('t-finish', 'finish', 'Khép hình', 'pri', polyDraft.pts.length < 3) : '') + (polyDraft || draft ? btn('t-cancel', 'close', 'Hủy') : '') +
      btn('t-snap', 'snap', snapOn ? 'Bắt điểm: bật' : 'Bắt điểm: tắt', snapOn ? 'pri' : '') + btn('t-off', 'close', 'Tắt vẽ');
  } else if (!find(sel)) {
    // Không chọn gì: các lệnh chung cho cả sơ đồ
    h = btn('g-add', 'child', 'Thêm ý', 'pri') + (view === 'map' ? btn('g-draw', 'rect', 'Vẽ hình') : '') + btn('g-open', 'unfold', 'Mở hết') + btn('g-l1', 'fold', 'Thu cấp 1') +
      `<span class="cnt mute">Chạm một ý để sửa · giữ lâu để xem thêm lệnh</span>`;
  } else {
    const f = find(sel), isRoot = f && !f.p, isSum = f && f.s, hasK = f && f.n.children.length;
    h = btn('child', 'child', 'Ý con', 'pri', !f || isSum) + btn('sib', 'sib', 'Cùng cấp', '', !f || isSum) + (view === 'map' ? multiBtn() : '') + btn('edit', 'edit', 'Sửa', '', !f) + btn('fmt', 'fmt', 'Định dạng', '', !f || view !== 'map') + btn('color', 'color', 'Màu', '', !f) +
      btn('icon', 'icon', 'Biểu tượng', '', !f) + btn('note', 'note', 'Ghi chú', '', !f) + btn('link', 'link', 'Link', '', !f) + btn('img', 'img', 'Ảnh', '', !f) + btn('file', 'file', 'Tệp', '', !f) +
      btn('brace', 'brace', 'Ngoặc', '', !f || isRoot) + btn('fold', f && f.n.collapsed ? 'unfold' : 'fold', f && f.n.collapsed ? 'Mở ra' : 'Thu gọn', '', !hasK || isRoot) +
      btn('del', 'del', 'Xóa', 'dng', !f || isRoot) + btn('more', 'more', 'Thêm', '', !f);
  }
  barEl.innerHTML = h;
}
const attached = s => (s.wrap && s.wrap.ids && s.wrap.ids.length) || (s.a && s.a.n) || (s.b && s.b.n) || (s.tip && s.tip.n);

/* ================= Chọn nhiều ================= */
const msel = {n: new Set(), s: new Set()};
let multiOn = false;
const selCount = () => msel.n.size + msel.s.size;
const isMulti = () => selCount() > 1;
function clearMulti() { msel.n.clear(); msel.s.clear(); }
function normSel() {
  const c = selCount();
  if (c === 1) { if (msel.n.size) { sel = [...msel.n][0]; ssel = null; } else { ssel = [...msel.s][0]; sel = null; } clearMulti(); }
  else if (c > 1) { sel = msel.n.size ? [...msel.n].pop() : null; ssel = null; }
}
function toggleSel(kind, id) {
  if (!selCount()) { if (ssel) msel.s.add(ssel); else if (sel) msel.n.add(sel); }
  const set = kind === 'n' ? msel.n : msel.s;
  if (set.has(id)) set.delete(id); else set.add(id);
  if (!selCount()) { sel = null; ssel = null; }
  normSel(); render(); fpSync();
}
function selNodes() { return isMulti() ? [...msel.n].map(id => find(id)).filter(Boolean) : (sel && !ssel ? [find(sel)].filter(Boolean) : []); }
function selShapes() { return isMulti() ? [...msel.s].map(shapeById).filter(Boolean) : (ssel ? [shapeById(ssel)].filter(Boolean) : []); }

/* ================= Tìm, thay đổi, hoàn tác ================= */
function find(id, m = map) { let r = null; walk(m.root, (n, p, d, s) => { if (n.id === id) { r = {n, p, s: s || null, d}; return false; } }); return r; }
const snapState = () => JSON.stringify({root: map.root, shapes: map.shapes, layout: map.layout});
function snap() { if (ro) return; hist.push(snapState()); if (hist.length > 200) hist.shift(); fut = []; }
function save() { if (ro) return; map.updated = Date.now(); delete map.sample; store.maps[map.id] = map; store.cur = map.id; saveLocal(); }
function commit() { save(); render(); }
function restore(j) { const o = JSON.parse(j); map.root = o.root; map.shapes = o.shapes || []; map.layout = o.layout || map.layout; }
function undo() { if (!hist.length) return; fut.push(snapState()); restore(hist.pop()); commit(); }
function redo() { if (!fut.length) return; hist.push(snapState()); restore(fut.pop()); commit(); }

function chooseSide() {
  const c = {R: 0, L: 0, D: 0, U: 0};
  map.root.children.forEach(k => { c[k.side || 'R'] += count(k) + 1; });
  return ['R', 'L', 'D', 'U'].reduce((a, b) => c[b] < c[a] ? b : a, 'R');
}
function addNode(kind) {
  if (ro) return;
  const f = find(sel); if (!f) return;
  if (f.s) return toast('Ô tổng kết không có ý con');
  const c = N('Ý tưởng mới');
  if (store.ndef) c.st = deep(store.ndef);
  snap();
  if (kind === 'child' || kind.startsWith('side:') || !f.p) {
    f.n.collapsed = false;
    if (f.d === 0 && map.layout === 'balanced') c.side = kind.startsWith('side:') ? kind.slice(5) : chooseSide();
    f.n.children.push(c);
  } else {
    const i = f.p.children.indexOf(f.n);
    if (f.d === 1 && f.n.side) c.side = f.n.side;
    f.p.children.splice(kind === 'before' ? i : i + 1, 0, c);
  }
  sel = c.id; ssel = null; commit();
  if (view === 'map') reveal(c.id);
  edit(c.id, true);
}
function delNode() {
  const f = find(sel); if (!f || !f.p) return;
  snap();
  if (f.s) { f.p.sums = f.p.sums.filter(x => x !== f.s); sel = f.p.id; }
  else {
    const i = f.p.children.indexOf(f.n); f.p.children.splice(i, 1);
    if (f.p.sums) f.p.sums = f.p.sums.filter(s => f.p.children.some(c => c.id === s.a) && f.p.children.some(c => c.id === s.b));
    sel = (f.p.children[i] || f.p.children[i - 1] || f.p).id;
  }
  commit(); toast('Đã xóa. Bấm hoàn tác nếu cần.');
}
function fold(id = sel) { const f = find(id); if (!f || !f.n.children.length || !f.p) return; snap(); f.n.collapsed = !f.n.collapsed; commit(); }
function moveSib(dir) {
  const f = find(sel); if (!f || !f.p || f.s) return;
  const a = f.p.children, i = a.indexOf(f.n), j = i + dir; if (j < 0 || j >= a.length) return;
  snap(); [a[i], a[j]] = [a[j], a[i]]; commit();
}
function outdent() {
  const f = find(sel); if (!f || !f.p || f.s || f.p === map.root) return toast('Ý này đã ở cấp cao nhất');
  const gp = find(f.p.id); snap();
  f.p.children.splice(f.p.children.indexOf(f.n), 1);
  if (gp.d === 0 && map.layout === 'balanced') f.n.side = f.p.side || 'R';
  gp.p.children.splice(gp.p.children.indexOf(f.p) + 1, 0, f.n); commit();
}
function dupNode() {
  const f = find(sel); if (!f || !f.p || f.s) return;
  const cp = deep(f.n); walk(cp, n => { n.id = rid(); });
  snap(); f.p.children.splice(f.p.children.indexOf(f.n) + 1, 0, cp); sel = cp.id; commit(); reveal(cp.id);
}
function setLayout(l) {
  if (map.layout === l) return;
  snap(); map.layout = l;
  if (l === 'balanced') { const ks = map.root.children; ks.forEach(k => { delete k.side; }); ks.forEach(k => { k.side = chooseSide(); }); }
  commit(); fit();
}

/* ================= Sửa chữ trực tiếp ================= */
function plain(el) { if (el.contentEditable !== 'plaintext-only') { el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'; } }
function selectAll(el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
function readText(el) { return (el.innerText || '').replace(/\u00a0/g, ' ').replace(/\n+$/, ''); }
function edit(id, fresh) {
  if (ro) return;
  if (view === 'list') return editList(id, fresh);
  const o = L.get(id); if (!o) return;
  sel = id; ssel = null; clearMulti(); multiOn = false;
  if (drawOn) { drawOn = false; tool = 'select'; polyDraft = null; draft = null; }
  const lk = look(o);
  ed = {kind: 'node', id, fresh, before: snapState(), orig: o.n.text, chain: chainNext}; chainNext = false;
  edEl.style.font = fontStr(o.st.w, o.st.s, o.st.it); edEl.style.lineHeight = o.st.lh + 'px';
  edEl.style.maxWidth = o.st.mw + 'px'; edEl.style.color = colr(lk.text); edEl.style.textAlign = lk.ta;
  edEl.style.textDecoration = lk.u ? 'underline' : 'none';
  edEl.textContent = o.n.text; plain(edEl); edEl.hidden = false;
  edOv = {id, w: o.tw, h: o.th};
  render(); edEl.focus({preventScroll: true}); selectAll(edEl); syncEd(); keepEdVisible();
}
// Ô đang gõ bị bàn phím ảo hoặc mép màn hình che thì dịch sơ đồ vừa đủ, không nhảy
function keepEdVisible() {
  if (!ed || view !== 'map') return;
  let b;
  if (ed.kind === 'node') { const o = L.get(ed.id); if (!o) return; b = {x: o.x, y: o.y, w: o.w, h: o.h}; }
  else { b = shapeBoxes(map, L, {editS: ed.id, edSize: ed.size})[ed.id]; if (!b) return; }
  const mr = main.getBoundingClientRect(), vv = window.visualViewport;
  const bottom = (vv ? Math.min(mr.height, vv.height + vv.offsetTop - mr.top) : mr.height) - 14, right = main.clientWidth - (fpOn ? fpEl.offsetWidth : 0) - 14;
  const y0 = vw.y + b.y * vw.k, y1 = vw.y + (b.y + b.h) * vw.k, x0 = vw.x + b.x * vw.k, x1 = vw.x + (b.x + b.w) * vw.k;
  let dx = 0, dy = 0;
  if (y1 > bottom) dy = bottom - y1; if (y0 + dy < 60) dy = 60 - y0;
  if (x1 > right) dx = right - x1; if (x0 + dx < 14) dx = 14 - x0;
  if (dx || dy) { vw.x += dx; vw.y += dy; apply(); }
}
function editShape(id, fresh) {
  if (ro) return;
  const s = map.shapes.find(x => x.id === id); if (!s || (s.t !== 'text' && s.t !== 'call')) return;
  const st = sst(s), {font, lh} = shapeText(s, st);
  ssel = id;
  ed = {kind: 'shape', id, fresh, before: snapState(), orig: s.txt, size: null};
  edEl.style.font = font; edEl.style.lineHeight = lh + 'px'; edEl.style.color = colr(st.tc);
  edEl.style.maxWidth = s.t === 'call' ? Math.max(40, s.w - 28) + 'px' : '1600px';
  edEl.style.textAlign = st.ta === 'left' ? 'left' : st.ta === 'right' ? 'right' : 'center'; edEl.style.textDecoration = 'none';
  edEl.textContent = s.txt || ''; plain(edEl); edEl.hidden = false;
  ed.size = {w: edEl.offsetWidth, h: edEl.offsetHeight};
  render(); edEl.focus({preventScroll: true}); selectAll(edEl); syncEd(); keepEdVisible();
}
function syncEd() {
  if (!ed) return;
  if (ed.kind === 'node') { edOv = {id: ed.id, w: Math.max(8, edEl.offsetWidth), h: Math.max(edEl.offsetHeight, 10)}; }
  else ed.size = {w: Math.max(10, edEl.offsetWidth), h: Math.max(edEl.offsetHeight, 10)};
  render();
}
function placeEd() {
  if (!ed) return;
  let x, y;
  if (ed.kind === 'node') { const o = L.get(ed.id); if (!o) return; x = o.tx; y = o.ty; }
  else {
    const s = map.shapes.find(q => q.id === ed.id); if (!s) return;
    const b = shapeBoxes(map, L, {editS: ed.id, edSize: ed.size})[s.id];
    const pad = s.t === 'call' ? 14 : 10, st = sst(s);
    x = st.ta === 'left' ? b.x + pad : st.ta === 'right' ? b.x + b.w - pad - ed.size.w : b.x + (b.w - ed.size.w) / 2;
    y = b.y + (b.h - ed.size.h) / 2;
  }
  edEl.style.transform = `translate(${vw.x + x * vw.k}px,${vw.y + y * vw.k}px) scale(${vw.k})`;
}
// Ô mới sinh ra do bấm Enter mà chưa gõ gì, rồi thoát (Esc, chạm ra ngoài): bỏ ô đó
let chainNext = false;
function dropEmptyChain(f) {
  const i = f.p.children.indexOf(f.n); f.p.children.splice(i, 1); hist.pop();
  sel = (f.p.children[i - 1] || f.p.children[i] || f.p).id; save();
}
function endEdit(cancel, keep) {
  if (!ed) return;
  const e = ed; ed = null; edOv = null; if (!keep) edEl.hidden = true;
  const v = readText(edEl).trim();
  edEl.textContent = '';
  if (e.kind === 'node') {
    const f = find(e.id);
    if (f && !cancel && e.chain && e.fresh && f.p && !f.s && (!v || !e.typed)) dropEmptyChain(f);
    else if (f && !cancel) {
      const t = v || 'Ý tưởng mới';
      if (t !== f.n.text) { if (!e.fresh) { hist.push(e.before); fut = []; } f.n.text = t; save(); }
    }
  } else {
    const s = map.shapes.find(q => q.id === e.id);
    if (s && !cancel) {
      if (!v && e.fresh) { map.shapes = map.shapes.filter(q => q !== s); ssel = null; save(); }
      else if (v !== s.txt) { if (!e.fresh) { hist.push(e.before); fut = []; } s.txt = v || 'Chữ'; save(); }
    }
  }
  if (!keep) render();
}
edEl.addEventListener('input', () => { if (ed) ed.typed = true; syncEd(); });
// Enter: lưu chữ và sang ngay ô cùng cấp mới (ở ý trung tâm thì sang ô con), giữ nguyên bàn phím
function enterNext() {
  const e = ed, f = find(e.id); if (!f) return endEdit();
  const v = readText(edEl).trim();
  if (e.fresh && f.p && !f.s && (!v || !e.typed)) {
    // ô mới chưa gõ gì mà bấm Enter: bỏ ô trống, thoát nhập
    ed = null; edOv = null; edEl.hidden = true; edEl.textContent = '';
    const i = f.p.children.indexOf(f.n); f.p.children.splice(i, 1); hist.pop();
    sel = (f.p.children[i - 1] || f.p.children[i] || f.p).id; save(); render(); return;
  }
  if (f.s) return endEdit();
  endEdit(false, true);
  chainNext = true; addNode(f.p ? 'after' : 'child'); chainNext = false;
  if (!ed) { edEl.hidden = true; render(); }
}
edEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.stopPropagation(); if (ed && ed.kind === 'node') enterNext(); else endEdit(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endEdit(); }
  else if (e.key === 'Tab' && ed && ed.kind === 'node') { e.preventDefault(); endEdit(); addNode('child'); }
});
edEl.addEventListener('paste', e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); });
edEl.addEventListener('blur', () => setTimeout(() => { if (ed && document.activeElement !== edEl) endEdit(); }, 0));
$('#ttl').addEventListener('click', () => { if (ro) return; sel = map.root.id; ssel = null; if (view === 'map') { render(); centerOn(sel, .3); } edit(sel); });

/* ================= Danh sách ================= */
const CHEV = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
function iconSVG(id, size = 20) { const items = []; iconItems(id, 0, 0, 24, '', it => items.push(it)); return `<svg viewBox="0 0 24 24" width="${size}" height="${size}">${items.map(itemSVG).join('')}</svg>`; }
function renderList() {
  const rows = [];
  const row = (n, d, s, trail = [false]) => {
    const kids = n.children.length, cls = ['lr', 'd' + Math.min(d, 3)];
    if (n.id === sel) cls.push('sel'); if (n.collapsed) cls.push('closed'); if (map.check && n.done && d) cls.push('done'); if (s) cls.push('sum');
    let h = `<div class="${cls.join(' ')}" data-id="${n.id}" style="padding-left:${8 + Math.min(d, 8) * 22}px">`;
    // nét cây thư mục
    for (let j = 1; j <= Math.min(d, 8); j++) {
      const x = 22 + (j - 1) * 22, lv = j >= 3 ? ' f' : '';
      if (j < d) { if (trail[j]) h += `<i class="tl v${lv}" style="left:${x}px"></i>`; }
      else h += `<i class="tl ${trail[j] ? 't' : 'l'}${lv}" style="left:${x}px;width:${kids && !s ? 10 : 18}px"></i>`;
    }
    h += kids && d && !s ? `<button class="cv" data-cv="${n.id}" aria-label="Mở hoặc thu nhánh">${CHEV}</button>` : '<span class="sp"></span>';
    if (map.check && d && !s) h += `<span class="ck${n.done ? ' on' : ''}" data-ck="${n.id}" role="checkbox" aria-checked="${!!n.done}"></span>`;
    if (n.icons && n.icons.length) h += `<span class="ics">${n.icons.filter(k => ICONS[k]).map(k => iconSVG(k)).join('')}</span>`;
    h += `<span class="tx">${esc(n.text)}</span>`;
    const meta = [n.note ? 'ghi chú' : '', n.link ? 'link' : '', n.files && n.files.length ? n.files.length + ' tệp' : '', n.img ? 'ảnh' : '', n.collapsed && kids ? count(n) + ' ý' : ''].filter(Boolean).join(' · ');
    if (meta) h += `<span class="meta">${esc(meta)}</span>`;
    rows.push(h + '</div>');
    if (!n.collapsed || !d) {
      const ks = [...n.children.map(c => [c, null]), ...(n.sums || []).map(x => [x.node, x])];
      ks.forEach(([c, x], i) => row(c, d + 1, x, [...trail.slice(0, d + 1), i < ks.length - 1]));
    }
  };
  row(map.root, 0);
  listEl.innerHTML = `<div class="wrap"><div class="top"><h1>Danh sách ý</h1><button data-la="open">Mở tất cả</button><button data-la="close">Thu tất cả</button></div><div class="lgrp">${rows.join('')}</div></div>`;
}
listEl.addEventListener('click', e => {
  const la = e.target.closest('[data-la]')?.dataset.la;
  if (la) { snap(); walk(map.root, (n, p, d) => { if (la === 'open') delete n.collapsed; else if (d >= 1 && n.children.length) n.collapsed = true; }); commit(); return; }
  const cv = e.target.closest('[data-cv]'); if (cv) { fold(cv.dataset.cv); return; }
  const ck = e.target.closest('[data-ck]'); if (ck && !ro) { toggleDone(ck.dataset.ck); return; }
  const r = e.target.closest('[data-id]');
  if (!r) { if (!e.target.closest('button, a, input, label')) { sel = null; ssel = null; render(); } return; }
  if (e.target.closest('[contenteditable]')) return;
  const now = performance.now();
  if (lastTap.id === r.dataset.id && now - lastTap.t < 380) { lastTap = {id: null, t: 0}; edit(r.dataset.id); return; }
  lastTap = {id: r.dataset.id, t: now}; sel = r.dataset.id; render();
});
function editList(id, fresh) {
  sel = id; render();
  const r = listEl.querySelector(`[data-id="${id}"] .tx`); if (!r) return;
  const f = find(id);
  ed = {kind: 'list', id, fresh, before: snapState()}; const chain = chainNext; chainNext = false;
  plain(r); r.focus(); selectAll(r);
  r.scrollIntoView({block: 'nearest'});
  let typed = false; r.oninput = () => { typed = true; };
  const done = cancel => {
    if (!ed || ed.kind !== 'list') return;
    ed = null; r.removeAttribute('contenteditable');
    if (chain && fresh && f && f.p && !f.s && (!typed || !readText(r).trim())) { dropEmptyChain(f); render(); return; }
    const v = readText(r).trim() || 'Ý tưởng mới';
    if (!cancel && f && v !== f.n.text) { if (!fresh) { hist.push(snapState()); fut = []; hist[hist.length - 1] = snapState(); } f.n.text = v; save(); }
    render();
  };
  r.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.stopPropagation();
      if (fresh && f && f.p && !f.s && (!typed || !readText(r).trim())) { ed = null; r.removeAttribute('contenteditable'); const i = f.p.children.indexOf(f.n); f.p.children.splice(i, 1); hist.pop(); sel = (f.p.children[i - 1] || f.p).id; save(); render(); return; }
      done(); if (f && f.p && !f.s) { sel = id; addNode('after'); } else if (f && !f.p) { sel = id; addNode('child'); } } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } else if (e.key === 'Tab') { e.preventDefault(); done(); addNode('child'); } };
  r.onblur = () => done();
}
function toggleDone(id) { const f = find(id); if (!f) return; snap(); f.n.done = !f.n.done; if (!f.n.done) delete f.n.done; commit(); }

/* ================= Khung nhìn ================= */
function fit() {
  if (view !== 'map') return;
  const r = build(map); L = r.L; B = r.B;
  const sb = shapeBoxes(map, L, {}); for (const b of Object.values(sb)) { B.x0 = Math.min(B.x0, b.x); B.y0 = Math.min(B.y0, b.y); B.x1 = Math.max(B.x1, b.x + b.w); B.y1 = Math.max(B.y1, b.y + b.h); }
  const W = main.clientWidth, H = main.clientHeight, bw = B.x1 - B.x0, bh = B.y1 - B.y0;
  const fk = Math.min((W - 40) / bw, (H - 60) / bh);
  vw.k = clamp(fk, W < 600 ? .5 : .2, 1.2);
  vw.x = W / 2 - (B.x0 + bw / 2) * vw.k; vw.y = H / 2 - (B.y0 + bh / 2) * vw.k;
  if (fk < vw.k) { const o = L.get(map.root.id); vw.x = W / 2 - (o.x + o.w / 2) * vw.k; vw.y = H / 2 - (o.y + o.h / 2) * vw.k; }
  apply();
}
function centerOn(id, fy = .5) { const o = L.get(id); if (!o) return; vw.x = main.clientWidth / 2 - (o.x + o.w / 2) * vw.k; vw.y = main.clientHeight * fy - (o.y + o.h / 2) * vw.k; apply(); }
function reveal(id) {
  const o = L.get(id); if (!o) return;
  const W = main.clientWidth, H = main.clientHeight, m = 50;
  const x0 = vw.x + o.x * vw.k, x1 = vw.x + (o.x + o.w) * vw.k, y0 = vw.y + o.y * vw.k, y1 = vw.y + (o.y + o.h) * vw.k;
  if (x0 < m) vw.x += m - x0; else if (x1 > W - m) vw.x -= Math.min(x1 - (W - m), x0 - m);
  if (y0 < m) vw.y += m - y0; else if (y1 > H - m - 60) vw.y -= y1 - (H - m - 60);
  apply();
}
function zoomBy(f) { const W = main.clientWidth / 2, H = main.clientHeight / 2, k = clamp(vw.k * f, .15, 3); vw.x = W - (W - vw.x) * k / vw.k; vw.y = H - (H - vw.y) * k / vw.k; vw.k = k; apply(); }
$('#zIn').addEventListener('click', () => zoomBy(1.25));
$('#zOut').addEventListener('click', () => zoomBy(.8));
$('#zFit').addEventListener('click', fit);

/* ================= Bắt điểm ================= */
function snapPt(wx, wy, attach, skipId) {
  snapMark = null;
  if (!snapOn) return {x: wx, y: wy};
  const th = 16 / vw.k; let best = null, bd = th;
  const cand = (x, y, att) => { const d = Math.hypot(x - wx, y - wy); if (d < bd) { bd = d; best = {x, y, att}; } };
  for (const o of L.values()) {
    const {x, y, w, h} = o;
    if (wx < x - th || wx > x + w + th || wy < y - th || wy > y + h + th) continue;
    [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]].forEach(([fx, fy]) => cand(x + fx * w, y + fy * h, {n: o.n.id, fx, fy}));
    if (attach && !best) {
      const px = clamp(wx, x, x + w), py = clamp(wy, y, y + h), inside = wx > x && wx < x + w && wy > y && wy < y + h;
      let qx = px, qy = py;
      if (inside) { const dl = wx - x, dr = x + w - wx, dt = wy - y, dbm = y + h - wy, mn = Math.min(dl, dr, dt, dbm); if (mn === dl) qx = x; else if (mn === dr) qx = x + w; else if (mn === dt) qy = y; else qy = y + h; }
      best = {x: qx, y: qy, att: {n: o.n.id, fx: (qx - x) / w, fy: (qy - y) / h}}; bd = 0;
    }
  }
  if (!best || bd > 0) {
    const sb = shapeBoxes(map, L, {});
    for (const s of map.shapes) {
      if (s.id === skipId) continue;
      const b = sb[s.id]; if (!b) continue;
      let pts = [];
      if (s.t === 'poly') pts = s.pts;
      else if (s.t === 'arrow') pts = [b.A, b.B];
      else pts = [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]].map(([fx, fy]) => ({x: b.x + fx * b.w, y: b.y + fy * b.h}));
      pts.forEach(p => cand(p.x, p.y, null));
      const segs = s.t === 'poly' ? s.pts.map((p, i) => [p, s.pts[(i + 1) % s.pts.length]]) : (s.t === 'rect' ? [[{x: b.x, y: b.y}, {x: b.x + b.w, y: b.y}], [{x: b.x + b.w, y: b.y}, {x: b.x + b.w, y: b.y + b.h}], [{x: b.x, y: b.y + b.h}, {x: b.x + b.w, y: b.y + b.h}], [{x: b.x, y: b.y}, {x: b.x, y: b.y + b.h}]] : []);
      for (const [p, q] of segs) {
        const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy || 1, t = clamp(((wx - p.x) * dx + (wy - p.y) * dy) / l2, 0, 1);
        const x = p.x + t * dx, y = p.y + t * dy, d = Math.hypot(x - wx, y - wy) + th * .35;
        if (d < bd) { bd = d; best = {x, y, att: null}; }
      }
    }
  }
  if (!best) return {x: wx, y: wy};
  snapMark = {x: best.x, y: best.y};
  return {x: best.x, y: best.y, att: attach ? best.att : null};
}

/* ================= Cử chỉ ================= */
const pts = new Map(); let lastTap = {id: null, t: 0};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const toW = (x, y) => { const r = svg.getBoundingClientRect(); return {x: (x - r.left - vw.x) / vw.k, y: (y - r.top - vw.y) / vw.k}; };
const shapeById = id => map.shapes.find(s => s.id === id);

svg.addEventListener('pointerdown', e => {
  closeCtx();
  if (e.pointerType === 'mouse' && e.button !== 0) return;   // chuột phải, chuột giữa: không kéo
  if (ed && insideEd(e.clientX, e.clientY)) { e.preventDefault(); caretAt(e.clientX, e.clientY); return; }
  if (ed) {
    // Đang gõ mà chạm ra ngoài: chốt luôn lúc chạm xuống. Bàn phím ảo đóng làm màn hình dịch,
    // nên không chờ lúc nhấc tay (có thể bị tính nhầm là kéo hoặc bị hủy)
    edEl.blur(); endEdit();
    const G0 = e.target.closest('[data-g]')?.dataset.g || '', k0 = G0.split(':')[0], id0 = G0.split(':').pop();
    if (['n', 'ic', 'ck', 'bd'].includes(k0) && find(id0)) { sel = id0; ssel = null; }
    else if (k0 !== 's' && !e.target.closest('[data-h]')) { clearMulti(); multiOn = false; ssel = null; sel = null; closeFP(); }
    render();
  }
  try { svg.setPointerCapture(e.pointerId); } catch (x) {}
  if (e.isPrimary && pts.size) { if (g) clearTimeout(g.timer); pts.clear(); g = null; if (drag) { drag = null; dropId = null; } }
  pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pts.size === 2) {
    if (g) clearTimeout(g.timer);
    if (drag) { drag = null; dropId = null; }
    if (draft && !draft.pend) draft = null;
    snapMark = null;
    const [a, b] = [...pts.values()];
    g = {t: 'pinch', d: dist(a, b) || 1, k: vw.k, c: mid(a, b), vx: vw.x, vy: vw.y}; render(); return;
  }
  if (pts.size > 2) return;
  const H = e.target.closest('[data-h]')?.dataset.h, G = e.target.closest('[data-g]')?.dataset.g || '';
  const w0 = toW(e.clientX, e.clientY);
  g = {t: 'tap', x: e.clientX, y: e.clientY, vx: vw.x, vy: vw.y, w0, mouse: e.pointerType === 'mouse', H, G, shift: e.shiftKey || e.metaKey || e.ctrlKey};
  if (ro) return;
  if (H && /^h/.test(H)) { const s = shapeById(ssel); if (s) { g.t = 'handle'; g.orig = deep(s); snap(); } return; }
  if (H) return;
  if (drawOn && (tool === 'rect' || tool === 'ell' || tool === 'arrow' || tool === 'call')) {
    // Vẽ: chạm hai lần (điểm đầu, điểm cuối) hoặc giữ và kéo
    if (draft && draft.pend) { g.t = 'draw2'; const p = snapPt(w0.x, w0.y, tool === 'arrow'); draft.x1 = p.x; draft.y1 = p.y; draft.att1 = p.att; drawUI(); return; }
    const p = snapPt(w0.x, w0.y, tool === 'arrow' || tool === 'call');
    g.t = 'draw'; draft = {t: tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y, att0: p.att || null}; drawUI(); return;
  }
  if (drawOn && (tool === 'poly' || tool === 'text')) return;
  const kind = G.split(':')[0], id = G.split(':').pop();
  // Giữ yên ngón tay rồi nhả: hiện menu lệnh (thay cho chuột phải trên máy cảm ứng)
  if (!g.mouse && (kind === 's' || !G)) g.timer = setTimeout(() => { if (g && g.t === 'tap') { g.lp = true; vib(); } }, 480);
  if (kind === 's' && !g.shift && !multiOn) g.moveReady = id;
  if (kind === 's' && (g.shift || multiOn) && msel.s.has(id)) g.moveReady = id;
  if (kind === 'n' && id !== map.root.id && !find(id)?.s && !g.shift && !multiOn) {
    if (!g.mouse) g.timer = setTimeout(() => { if (g && g.t === 'tap') { startDrag(id); g.lpDrag = true; vib(); } }, 380);
  }
});
function insideEd(cx, cy) {
  if (!ed || view !== 'map') return false;
  const w = toW(cx, cy); let b;
  if (ed.kind === 'node') { const o = L.get(ed.id); if (!o) return false; b = {x: o.x, y: o.y, w: o.w, h: o.h}; }
  else b = shapeBoxes(map, L, {editS: ed.id, edSize: ed.size})[ed.id];
  return b && w.x >= b.x && w.x <= b.x + b.w && w.y >= b.y && w.y <= b.y + b.h;
}
function caretAt(cx, cy) {
  const r = edEl.getBoundingClientRect(), x = clamp(cx, r.left + 1, r.right - 1), y = clamp(cy, r.top + 2, r.bottom - 2);
  let rg = null;
  if (document.caretRangeFromPoint) rg = document.caretRangeFromPoint(x, y);
  else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { rg = document.createRange(); rg.setStart(p.offsetNode, p.offset); } }
  edEl.focus({preventScroll: true});
  if (rg && edEl.contains(rg.startContainer)) { rg.collapse(true); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); }
}
const vib = () => { try { navigator.vibrate?.(12); } catch (x) {} };
svg.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (polyDraft) { const w = toW(e.clientX, e.clientY); polyDraft.hover = snapPt(w.x, w.y, false); drawUI(); }
    else if (draft && draft.pend) { const w = toW(e.clientX, e.clientY), p = snapPt(w.x, w.y, draft.t === 'arrow'); draft.x1 = p.x; draft.y1 = p.y; draft.att1 = p.att; drawUI(); }
    return;
  }
  pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (!g) return;
  if (g.t === 'pinch') {
    if (pts.size < 2) return;
    const [a, b] = [...pts.values()], c = mid(a, b), r = svg.getBoundingClientRect(), k = clamp(g.k * dist(a, b) / g.d, .15, 3);
    const wx = (g.c.x - r.left - g.vx) / g.k, wy = (g.c.y - r.top - g.vy) / g.k;
    vw.k = k; vw.x = c.x - r.left - wx * k; vw.y = c.y - r.top - wy * k; apply(); return;
  }
  const dx = e.clientX - g.x, dy = e.clientY - g.y, w = toW(e.clientX, e.clientY);
  if (g.t === 'tap' && Math.hypot(dx, dy) > 7) {
    clearTimeout(g.timer);
    const kind = g.G.split(':')[0], id = g.G.split(':').pop();
    if (!ro && g.moveReady) {
      const s0 = shapeById(g.moveReady);
      if (s0) {
        const ids = isMulti() && msel.s.has(s0.id) ? [...msel.s] : [s0.id];
        if (ids.length === 1) { clearMulti(); ssel = s0.id; sel = null; drawOn = true; tool = 'select'; }
        g.t = 'move'; g.orig = new Map(ids.map(i => [i, deep(shapeById(i))])); snap(); fpSync();
      }
    } else if (!ro && g.mouse && !g.shift && !multiOn && kind === 'n' && id !== map.root.id && !find(id)?.s) startDrag(id);
    else if (g.H) g.t = 'none';
    else g.t = 'pan';
  }
  if (g.t === 'pan') { vw.x = g.vx + dx; vw.y = g.vy + dy; apply(); }
  else if (g.t === 'drag') {
    drag.dx = dx / vw.k; drag.dy = dy / vw.k; drag.w = w;
    const t = dropTarget(w), key = t ? [t.pid, t.child ? 1 : 0, t.before, t.after, t.side].join('|') : '';
    // Chỉ dàn lại sơ đồ khi đổi khe chèn; thả vào ô hay ra chỗ trống thì giữ nguyên để các ô không chạy dưới tay
    if (key !== drag.key) { drag.key = key; drag.tgt = t; if (t && !t.child) drag.pv = previewMap(t, w); dropId = t && t.child ? t.pid : null; }
    renderSoon();
  } else if (g.t === 'move') { for (const [i, o] of g.orig) moveShape(shapeById(i), o, w.x - g.w0.x, w.y - g.w0.y); renderSoon(); }
  else if (g.t === 'handle') { dragHandle(shapeById(ssel), g.orig, g.H, w); renderSoon(); }
  else if (g.t === 'draw' || g.t === 'draw2') { const p = snapPt(w.x, w.y, tool === 'arrow'); draft.x1 = p.x; draft.y1 = p.y; draft.att1 = p.att; g.moved = true; drawUI(); }
});
function startDrag(id) {
  g.t = 'drag'; clearMulti(); sel = id; ssel = null;
  const skip = new Set(); walk(find(id).n, n => { skip.add(n.id); });
  // bản sao của ô (không kèm nhánh con) để vẽ chạy theo tay
  const o = L.get(id), its = scene(map, L, {check: map.check}).filter(it => it.g && !it.g.startsWith('e:') && it.g.split(':').pop() === id);
  drag = {id, dx: 0, dy: 0, skip, box: {x: o.x, y: o.y, w: o.w, h: o.h}, color: o.color, html: its.map(itemSVG).join(''), key: '', tgt: null, pv: null};
  render();
}
const inBox = (w, o, m) => w.x > o.x - m && w.x < o.x + o.w + m && w.y > o.y - m && w.y < o.y + o.h + m;
// Tìm chỗ thả: trùng lên một ô thì làm con ô đó; vào khe giữa hai ô cùng cấp thì chèn vào giữa
function dropTarget(w) {
  const skip = drag.skip;
  // giữ chỗ thả đang chọn khi tay vẫn ở trong ô đó (tránh nhảy qua lại do các ô dịch ra nhường chỗ)
  if (drag.tgt) {
    if (drag.tgt.child) { const P = L.get(drag.tgt.pid); if (P && inBox(w, P, 4)) return drag.tgt; }
    else { const gh = L.get(drag.id); if (gh && drag.pv && inBox(w, gh, 4)) return drag.tgt; }
  }
  for (const o of L.values()) if (!skip.has(o.n.id) && !o.isSum && inBox(w, o, 2)) return {pid: o.n.id, child: true};
  const lay = map.layout || 'balanced';
  let best = null, bd = 1e9;
  for (const o of L.values()) {
    if (skip.has(o.n.id) || o.isSum || o.n.collapsed) continue;
    const kids = o.kids.filter(k => !skip.has(k.n.id) && !k.isSum); if (!kids.length) continue;
    const groups = new Map();
    for (const k of kids) { const sd = o.d === 0 && lay === 'balanced' ? (k.n.side || 'R') : '-'; if (!groups.has(sd)) groups.set(sd, []); groups.get(sd).push(k); }
    for (const [sd, ks] of groups) {
      const ax = sd === 'U' || sd === 'D' || ((lay === 'down' || lay === 'org') && o.d === 0) ? 'x' : 'y', cr = ax === 'y' ? 'x' : 'y', sz = ax === 'y' ? 'h' : 'w', cz = ax === 'y' ? 'w' : 'h';
      ks.sort((a, b) => a[ax] - b[ax]);
      const c0 = Math.min(...ks.map(k => k[cr])) - 24, c1 = Math.max(...ks.map(k => k[cr] + k[cz])) + 24;
      if (w[cr] < c0 || w[cr] > c1) continue;
      const mid = k => k[ax] + k[sz] / 2;
      for (let i = 0; i <= ks.length; i++) {
        const a0 = i === 0 ? ks[0][ax] - 40 : mid(ks[i - 1]), a1 = i === ks.length ? ks[i - 1][ax] + ks[i - 1][sz] + 40 : mid(ks[i]);
        if (w[ax] < a0 || w[ax] > a1) continue;
        const d = Math.abs(w[cr] - (c0 + c1) / 2);
        if (d < bd) { bd = d; best = {pid: o.n.id, before: i < ks.length ? ks[i].n.id : null, after: i === ks.length ? ks[i - 1].n.id : null, side: sd !== '-' ? sd : null}; }
      }
    }
  }
  return best;
}
// Đặt ô vào chỗ thả trong một bản sơ đồ (bản xem trước hoặc bản thật)
function placeDrop(m, id, t, w) {
  const fr = findIn(m.root, id), to = findIn(m.root, t.pid); if (!fr || !to || !fr.p) return false;
  fr.p.children.splice(fr.p.children.indexOf(fr.n), 1);
  if (fr.p.sums) fr.p.sums = fr.p.sums.filter(s => s.a !== id && s.b !== id);
  const ch = to.n.children;
  if (t.child) {
    if (!to.p && m.layout === 'balanced') { const o = L.get(t.pid) || {x: w.x, y: w.y, w: 0, h: 0}, ddx = w.x - (o.x + o.w / 2), ddy = w.y - (o.y + o.h / 2); fr.n.side = Math.abs(ddx) > Math.abs(ddy) ? (ddx > 0 ? 'R' : 'L') : (ddy > 0 ? 'D' : 'U'); }
    else delete fr.n.side;
    ch.push(fr.n); to.n.collapsed = false;
  } else {
    let i = t.before ? ch.findIndex(c => c.id === t.before) : ch.findIndex(c => c.id === t.after) + 1; if (i < 0) i = ch.length;
    ch.splice(i, 0, fr.n);
    if (t.side) fr.n.side = t.side; else if (to.p) delete fr.n.side;
  }
  return true;
}
function findIn(root, id) { let r = null; walk(root, (n, p) => { if (n.id === id) { r = {n, p}; return false; } }); return r; }
function previewMap(t, w) { const m = deep(map); return placeDrop(m, drag.id, t, w) ? m : null; }
// Ô đang kéo chạy theo tay, kèm đường nối từ ô cha (nét đứt khi chưa có chỗ thả)
function dragLayer() {
  const b = drag.box, x = b.x + drag.dx, y = b.y + drag.dy, out = [];
  const pid = drag.tgt ? drag.tgt.pid : find(drag.id)?.p?.id, P = pid && L.get(pid);
  if (P && !(drag.tgt && !drag.pv)) {
    const pc = {x: P.x + P.w / 2, y: P.y + P.h / 2}, nc = {x: x + b.w / 2, y: y + b.h / 2};
    let d;
    if (Math.abs(nc.x - pc.x) >= Math.abs(nc.y - pc.y)) { const s = nc.x > pc.x ? 1 : -1, x0 = pc.x + s * P.w / 2, x1 = nc.x - s * b.w / 2, m = (x0 + x1) / 2; d = `M${x0} ${pc.y}C${m} ${pc.y} ${m} ${nc.y} ${x1} ${nc.y}`; }
    else { const s = nc.y > pc.y ? 1 : -1, y0 = pc.y + s * P.h / 2, y1 = nc.y - s * b.h / 2, m = (y0 + y1) / 2; d = `M${pc.x} ${y0}C${pc.x} ${m} ${nc.x} ${m} ${nc.x} ${y1}`; }
    const col = (P.d === 0 ? drag.color : P.color) || 'var(--ink)';
    out.push(['dragE', `<path d="${d}" style="fill:none;stroke:${col};stroke-width:2.4;stroke-linecap:round${drag.tgt ? '' : ';stroke-dasharray:6 5;opacity:.6'}"/>`]);
  }
  out.push(['dragN', `<g class="dragf" transform="translate(${drag.dx},${drag.dy})">${drag.html}</g>`]);
  return out;
}
function cancelGesture() {
  if (g) clearTimeout(g.timer);
  if (g && (g.t === 'move' || g.t === 'handle')) { snapMark = null; commit(); }
  g = null; pts.clear(); snapMark = null;
  if (drag) { drag = null; dropId = null; render(); }
}
function up(e) {
  if (!pts.has(e.pointerId)) return;
  pts.delete(e.pointerId);
  if (!g) return;
  clearTimeout(g.timer);
  const gg = g; g = null;
  if (gg.t === 'pinch') { if (pts.size) g = {t: 'none'}; return; }
  const ok = e.type === 'pointerup';
  if (gg.t === 'drag') {
    const d = drag; drag = null; const over = dropId; dropId = null;
    if (gg.lpDrag && ok && Math.hypot(e.clientX - gg.x, e.clientY - gg.y) < 10) { render(); return openCtx(gg.G, e.clientX, e.clientY); }
    if (d && d.tgt && ok) {
      const t = d.tgt, to = find(t.pid), before = JSON.stringify(map.root);
      snap();
      if (placeDrop(map, d.id, t, toW(e.clientX, e.clientY)) && JSON.stringify(map.root) !== before) { commit(); if (t.child) toast('Đã chuyển vào “' + to.n.text.slice(0, 30) + '”'); return; }
      hist.pop();
    }
    render(); return;
  }
  if (gg.t === 'move' || gg.t === 'handle') { snapMark = null; commit(); return; }
  if (gg.t === 'draw') {
    if (!ok) { draft = null; drawUI(); return; }
    const moved = Math.hypot(e.clientX - gg.x, e.clientY - gg.y) > 12;
    if (moved && bigEnough(draft)) return finishDraw();
    draft.x1 = draft.x0; draft.y1 = draft.y0; draft.pend = true; snapMark = null; render(); return;
  }
  if (gg.t === 'draw2') {
    if (!ok) return;
    if (bigEnough(draft)) return finishDraw();
    snapMark = null; drawUI(); return;
  }
  if (gg.t !== 'tap' || !ok) return;
  if (gg.lp && !gg.H && !(drawOn && tool !== 'select')) return openCtx(gg.G, e.clientX, e.clientY);
  // chạm
  if (gg.H && !ro) {
    if (gg.H.startsWith('ico:')) { const id = gg.H.slice(4); if (find(id)) { clearMulti(); sel = id; ssel = null; hovId = null; render(); fpSync(); openIcons(); } return; }
    if (gg.H.startsWith('side:') || ['child', 'before', 'after'].includes(gg.H)) return addNode(gg.H);
    return;
  }
  const kind = gg.G.split(':')[0], id = gg.G.split(':').pop(), now = performance.now();
  if (drawOn && !ro && tool === 'poly') return polyTap(gg.w0);
  if (drawOn && !ro && tool === 'text') return placeTextShape(gg.w0);
  const nodeKinds = ['n', 'ic', 'ck', 'bd'];
  if (!ro && (gg.shift || multiOn) && (kind === 's' || nodeKinds.includes(kind))) return toggleSel(kind === 's' ? 's' : 'n', id);
  if (kind === 's') {
    clearMulti(); drawOn = !ro; tool = 'select';
    if (lastTap.id === 's' + id && now - lastTap.t < 380 && !ro) { lastTap = {id: null, t: 0}; return editShape(id); }
    lastTap = {id: 's' + id, t: now}; ssel = id; sel = null; render(); fpSync(); return;
  }
  if (nodeKinds.includes(kind) || kind === 'tg') { clearMulti(); if (drawOn) { drawOn = false; tool = 'select'; polyDraft = null; } }
  if (kind === 'tg') { if (!ro) fold(id); else { const f = find(id); f.n.collapsed = !f.n.collapsed; render(); } return; }
  if (kind === 'ck') { if (!ro) toggleDone(id); return; }
  if (kind === 'bd') { sel = id; ssel = null; render(); const t = gg.G.split(':')[1]; if (t === 'note' && gg.mouse) { const el = world.querySelector(`[data-g="bd:note:${id}"]`); if (el) { ntShow(id, el); ntTa.focus(); return; } } return t === 'note' ? openNote() : t === 'link' ? openLink() : openFiles(); }
  if (kind === 'ic') { sel = id; ssel = null; render(); if (!ro) openIcons(); return; }
  if (kind === 'n') {
    if (lastTap.id === id && now - lastTap.t < 380) { lastTap = {id: null, t: 0}; if (find(id)?.n.img && gg.w0 && L.get(id) && gg.w0.y < L.get(id).y + L.get(id).st.py + L.get(id).imgH) return viewImg(); return edit(id); }
    lastTap = {id, t: now}; sel = id; ssel = null; render(); fpSync(); return;
  }
  // chạm ra chỗ trống
  clearMulti(); multiOn = false; ssel = null; sel = null; snapMark = null;
  closeFP(); render();
}
const bigEnough = d => d && Math.hypot(d.x1 - d.x0, d.y1 - d.y0) * vw.k > 14;
svg.addEventListener('pointerup', up);
svg.addEventListener('pointercancel', up);
svg.addEventListener('lostpointercapture', e => { if (pts.has(e.pointerId) && g && g.t !== 'pinch') up(Object.assign(new Event('pointercancel'), {pointerId: e.pointerId, clientX: g.x, clientY: g.y})); });
addEventListener('blur', cancelGesture);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { cancelGesture(); if (ed) endEdit(); } });
svg.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    const r = svg.getBoundingClientRect(), k = clamp(vw.k * Math.exp(-e.deltaY * .01), .15, 3);
    const wx = (e.clientX - r.left - vw.x) / vw.k, wy = (e.clientY - r.top - vw.y) / vw.k;
    vw.k = k; vw.x = e.clientX - r.left - wx * k; vw.y = e.clientY - r.top - wy * k;
  } else { vw.x -= e.deltaX; vw.y -= e.deltaY; }
  apply();
}, {passive: false});
// Safari: chặn cử chỉ phóng to cả trang
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault()));

/* ================= Tạo và sửa hình vẽ ================= */
function newShape(t, extra) {
  const s = Object.assign({id: rid(), t}, extra);
  if (store.sdef && store.sdef[t]) s.st = deep(store.sdef[t]);
  snap(); map.shapes.push(s); clearMulti(); ssel = s.id; sel = null; return s;
}
function finishDraw() {
  const d = draft; draft = null; snapMark = null;
  if (!d) return;
  const x0 = Math.min(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
  const pt = (x, y, att) => att ? Object.assign({x, y}, att) : {x, y};
  if (d.t === 'arrow') newShape('arrow', {a: pt(d.x0, d.y0, d.att0), b: pt(d.x1, d.y1, d.att1), bend: 0});
  else if (d.t === 'call') {
    const s = newShape('call', {x: d.x1 - 110, y: d.y1 - 28, w: 220, txt: 'Ghi chú', tip: pt(d.x0, d.y0, d.att0)});
    tool = 'select'; commit(); editShape(s.id, true); return;
  } else {
    const s = newShape(d.t, {x: x0, y: y0, w: Math.max(w, 10), h: Math.max(h, 10)});
    if (snapOn) {
      const ids = [...L.values()].filter(o => o.x >= x0 - 4 && o.y >= y0 - 4 && o.x + o.w <= x0 + w + 4 && o.y + o.h <= y0 + h + 4).map(o => o.n.id);
      if (ids.length) { s.wrap = {ids, pad: 14}; toast('Khung đang bám theo ' + ids.length + ' ô, tự co giãn khi ô thay đổi'); }
    }
  }
  tool = 'select'; commit();
}
function polyTap(w) {
  const p = snapPt(w.x, w.y, false); snapMark = null;
  if (!polyDraft) polyDraft = {pts: []};
  const f = polyDraft.pts[0];
  if (f && polyDraft.pts.length >= 3 && Math.hypot(f.x - p.x, f.y - p.y) * vw.k < 18) return closePoly();
  polyDraft.pts.push({x: p.x, y: p.y}); render();
}
function closePoly() {
  if (!polyDraft || polyDraft.pts.length < 3) return;
  const pts2 = polyDraft.pts; polyDraft = null;
  newShape('poly', {pts: pts2}); tool = 'select'; commit();
}
function placeTextShape(w) { drawOn = true; const s = newShape('text', {x: w.x, y: w.y, txt: 'Tiêu đề'}); tool = 'select'; commit(); editShape(s.id, true); }
function movePt(p, op, dx, dy) { if (p.n) return; p.x = op.x + dx; p.y = op.y + dy; }
function moveShape(s, o, dx, dy) {
  if (!s) return;
  if (s.t === 'rect' || s.t === 'ell') { delete s.wrap; s.x = o.x + dx; s.y = o.y + dy; }
  else if (s.t === 'poly') s.pts = o.pts.map(p => ({x: p.x + dx, y: p.y + dy}));
  else if (s.t === 'arrow') { movePt(s.a, o.a, dx, dy); movePt(s.b, o.b, dx, dy); }
  else if (s.t === 'text') { s.x = o.x + dx; s.y = o.y + dy; }
  else if (s.t === 'call') { s.x = o.x + dx; s.y = o.y + dy; movePt(s.tip, o.tip, dx, dy); }
}
function dragHandle(s, o, h, w) {
  if (!s) return;
  if (h.startsWith('hc:')) {
    const i = +h.slice(3), p = snapPt(w.x, w.y, false);
    const ox = i === 0 || i === 3 ? o.x + o.w : o.x, oy = i < 2 ? o.y + o.h : o.y;
    delete s.wrap; s.x = Math.min(ox, p.x); s.y = Math.min(oy, p.y); s.w = Math.max(10, Math.abs(p.x - ox)); s.h = Math.max(10, Math.abs(p.y - oy));
  } else if (h === 'hw') { s.w = Math.max(80, w.x - o.x); }
  else if (h === 'ht') { const p = snapPt(w.x, w.y, true); s.tip = p.att ? Object.assign({x: p.x, y: p.y}, p.att) : {x: p.x, y: p.y}; }
  else if (h.startsWith('hv:')) { const p = snapPt(w.x, w.y, false, s.id); s.pts[+h.slice(3)] = {x: p.x, y: p.y}; }
  else if (h === 'ha' || h === 'hb') { const p = snapPt(w.x, w.y, true, s.id); s[h === 'ha' ? 'a' : 'b'] = p.att ? Object.assign({x: p.x, y: p.y}, p.att) : {x: p.x, y: p.y}; }
  else if (h === 'hm') { const b = shapeBoxes(map, L, {})[s.id], c = arrowCtl(b.A, b.B, 0); s.bend = (w.x - c.mx) * c.nx + (w.y - c.my) * c.ny; }
}

/* ================= Bảng trượt chung ================= */
let shOn = null;
function sheet(title, html, on) { $('#shT').textContent = title; $('#shB').innerHTML = html; shOn = on || null; $('#scrim').hidden = false; $('#sh').scrollTop = 0; return $('#shB'); }
function closeSheet() { $('#scrim').hidden = true; shOn = null; $('#shB').innerHTML = ''; }
$('#scrim').addEventListener('click', e => {
  if (e.target.id === 'scrim' || e.target.closest('[data-close]')) return closeSheet();
  const b = e.target.closest('[data-a]'); if (b && shOn) shOn(b.dataset.a, b, e);
});
$('#scrim').addEventListener('submit', e => { e.preventDefault(); if (shOn) shOn('ok'); });
function ask(title, val, cb, ph = '') {
  sheet(title, `<form><input class="big" id="sIn" autocomplete="off" enterkeyhint="done" placeholder="${esc(ph)}"><div class="btns"><button class="b pri" type="submit" data-a="ok">Lưu</button><button class="b" type="button" data-close>Hủy</button></div></form>`, a => { if (a === 'ok') { const v = $('#sIn').value.trim(); if (v) { closeSheet(); cb(v); } } });
  $('#sIn').value = val || ''; setTimeout(() => { $('#sIn').focus(); $('#sIn').select(); }, 60);
}
function confirmBox(title, msg, ok, cb, danger = true) {
  sheet(title, `<p class="hint" style="font-size:15px">${esc(msg)}</p><div class="btns"><button class="b ${danger ? 'dng' : 'pri'}" data-a="ok">${esc(ok)}</button><button class="b" data-close>Hủy</button></div>`, a => { if (a === 'ok') { closeSheet(); cb(); } });
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2400); }

/* ================= Các bảng cho ô ================= */
function openColor() {
  const fs = selNodes().length ? selNodes() : [find(sel)].filter(Boolean); if (!fs.length) return;
  const f = fs[0], many = fs.length > 1;
  sheet(many ? `Màu nhánh cho ${fs.length} ô` : 'Màu nhánh', `<div class="sw"><button class="def${!many && !f.n.color ? ' on' : ''}" data-a="c:" aria-label="Màu mặc định"></button>${PAL.concat(['#16181c', '#8b8d98']).map(c => `<button style="background:${c}" data-a="c:${c}" class="${!many && f.n.color === c ? 'on' : ''}" aria-label="Màu ${c}"></button>`).join('')}</div><p class="hint">Các ý con dùng chung màu với nhánh, trừ khi bạn đặt màu riêng.</p>`, a => {
    snap(); const c = a.slice(2); fs.forEach(q => { if (c) q.n.color = c; else delete q.n.color; }); commit(); closeSheet();
  });
}
function opt(key, list, cur) { return `<div class="opts">${list.map(([v, l]) => `<button data-a="${key}:${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function openIcons() {
  const fs = selNodes().length ? selNodes() : [find(sel)].filter(Boolean); if (!fs.length) return;
  const draw = () => {
    const has = id => fs.every(q => (q.n.icons || []).includes(id)), any = fs.some(q => q.n.icons && q.n.icons.length);
    sheet(fs.length > 1 ? `Biểu tượng cho ${fs.length} ô` : 'Biểu tượng', ICON_GROUPS.map(([gname, ids]) => `<h3>${gname}</h3><div class="icg">${ids.map(id => `<button data-a="i:${id}" class="${has(id) ? 'on' : ''}" aria-label="${ICONS[id].n}" title="${ICONS[id].n}">${iconSVG(id, 28)}</button>`).join('')}</div>`).join('') +
      `<div class="btns"><button class="b" data-a="clear"${any ? '' : ' disabled'}>Gỡ hết</button><button class="b pri" data-close>Xong</button></div><p class="hint">Chạm để gắn, chạm lần nữa để gỡ. Một ô gắn được nhiều biểu tượng.</p>`, a => {
      snap();
      if (a === 'clear') fs.forEach(q => { delete q.n.icons; });
      else {
        const id = a.slice(2), on = has(id);
        fs.forEach(q => { const arr = q.n.icons || (q.n.icons = []), i = arr.indexOf(id); if (on) { if (i >= 0) arr.splice(i, 1); } else if (i < 0) { if (arr.length >= 6) arr.shift(); arr.push(id); } if (!arr.length) delete q.n.icons; });
      }
      commit(); draw();
    });
  };
  draw();
}
function openNote() {
  const f = find(sel); if (!f) return;
  sheet(f.n.text.split('\n')[0], `<textarea class="big" id="nTa" placeholder="Viết ghi chú cho ý này…"${ro ? ' readonly' : ''}></textarea>${ro ? '' : '<div class="btns"><button class="b pri" data-a="ok">Lưu ghi chú</button><button class="b" data-close>Đóng</button></div>'}`, a => {
    if (a !== 'ok') return;
    const v = $('#nTa').value.trim(); if ((f.n.note || '') !== v) { snap(); if (v) f.n.note = v; else delete f.n.note; commit(); }
    closeSheet();
  });
  $('#nTa').value = f.n.note || '';
}
// Ghi chú nổi: di chuột vào biểu tượng ghi chú thì hiện, bấm vào để sửa, tự lưu, chuột ra ngoài thì ẩn
const ntip = document.createElement('div'); ntip.id = 'ntip'; ntip.hidden = true;
ntip.innerHTML = '<textarea rows="1" spellcheck="false" placeholder="Viết ghi chú…"></textarea>';
document.body.appendChild(ntip);
const ntTa = ntip.firstChild;
let ntId = null, ntHideT = 0, ntSnap = false, ntSaveT = 0;
const ntFit = () => { ntTa.style.height = 'auto'; ntTa.style.height = Math.min(ntTa.scrollHeight, 320) + 'px'; };
function ntShow(id, el) {
  clearTimeout(ntHideT);
  if (ntId === id && !ntip.hidden) return;
  ntSave(); const f = find(id); if (!f || !f.n.note) return;
  ntId = id; ntSnap = false; ntTa.value = f.n.note; ntTa.readOnly = ro; ntip.classList.toggle('ro', ro);
  ntip.hidden = false; ntFit();
  const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, w = ntip.offsetWidth, h = ntip.offsetHeight;
  let x = r.left - 8, y = r.bottom + 8; if (y + h > H - 8) y = Math.max(8, r.top - h - 8);
  ntip.style.left = Math.max(8, Math.min(x, W - w - 8)) + 'px'; ntip.style.top = y + 'px';
}
function ntSave() {
  clearTimeout(ntSaveT); if (!ntId || ro) return;
  const f = find(ntId); if (!f) return;
  const v = ntTa.value.replace(/\s+$/, '');
  if ((f.n.note || '') === v) return;
  if (!ntSnap) { snap(); ntSnap = true; }
  if (v) f.n.note = v; else delete f.n.note;
  save();
}
function ntHide(now) {
  clearTimeout(ntHideT);
  const go = () => { if (ntip.hidden) return; ntSave(); if (document.activeElement === ntTa) ntTa.blur(); ntip.hidden = true; ntId = null; if (ntSnap) { ntSnap = false; render(); } };
  if (now) go(); else ntHideT = setTimeout(go, 220);
}
ntTa.addEventListener('input', () => { ntFit(); clearTimeout(ntSaveT); ntSaveT = setTimeout(ntSave, 400); });
ntTa.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); ntHide(true); } });
ntip.addEventListener('pointerenter', () => clearTimeout(ntHideT));
ntip.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') ntHide(); });
svg.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons || g) return;
  const el = e.target.closest && e.target.closest('[data-g^="bd:note:"]');
  if (el) ntShow(el.dataset.g.split(':').pop(), el);
  else if (!ntip.hidden) ntHide();
});
svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !ntip.hidden) ntHide(); if (e.pointerType === 'mouse' && hovId) { hovId = null; drawUI(); } });
svg.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons || g || view !== 'map') return;
  const hs = e.target.closest && e.target.closest('[data-h^="ico:"]');
  let id = hs ? hs.dataset.h.slice(4) : null;
  if (!id) { const G = e.target.closest && e.target.closest('[data-g]')?.dataset.g || ''; const k = G.split(':')[0]; if (['n', 'ic', 'bd', 'ck'].includes(k)) id = G.split(':').pop(); }
  if (id !== hovId) { hovId = id; drawUI(); }
});
svg.addEventListener('pointerdown', () => { if (!ntip.hidden) ntHide(true); }, true);
svg.addEventListener('wheel', () => { if (!ntip.hidden) ntHide(true); }, {passive: true});
addEventListener('pagehide', () => ntSave());
const goodUrl = u => { const v = u.trim(); if (!v) return ''; return /^[a-z][\w+.-]*:/i.test(v) ? v : 'https://' + v; };
function openLink() {
  const f = find(sel); if (!f) return;
  const L0 = f.n.link || '', safe = /^https?:\/\//i.test(L0);
  sheet('Link', `${ro ? '' : '<form><input class="big" id="lIn" inputmode="url" autocomplete="off" placeholder="https://…"></form>'}
    <div class="btns">${L0 && safe ? `<a class="b pri" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(L0)}" target="_blank" rel="noopener">Mở link</a>` : ''}${ro ? '' : '<button class="b' + (L0 ? '' : ' pri') + '" data-a="ok">Lưu link</button>'}${L0 && !ro ? '<button class="b" data-a="rm">Gỡ link</button>' : ''}<button class="b" data-close>Đóng</button></div>
    ${L0 ? `<p class="hint">${esc(L0)}</p>` : ''}`, a => {
    if (a === 'rm') { snap(); delete f.n.link; commit(); closeSheet(); }
    if (a === 'ok') { const v = goodUrl($('#lIn').value); snap(); if (v) f.n.link = v; else delete f.n.link; commit(); closeSheet(); }
  });
  if (!ro) $('#lIn').value = L0;
}
async function fileToDataURL(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
async function shrinkImage(file) {
  const url = await fileToDataURL(file);
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const m = 1200, s = Math.min(1, m / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
  return {data: c.toDataURL('image/jpeg', .86), w: c.width, h: c.height};
}
const MAXF = 5 * 1024 * 1024;
let pickFor = null;
function pickImage() { pickFor = sel; $('#fImg').click(); }
$('#fImg').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  if (file.size > MAXF) return toast('Ảnh lớn hơn 5 MB, chọn ảnh nhỏ hơn nhé');
  try {
    const r = await shrinkImage(file), id = rid(); await idb.put('a:' + id, r.data); imgs[id] = r.data;
    const f = find(pickFor); if (!f) return;
    snap(); f.n.img = {id, w: r.w, h: r.h}; commit(); toast('Đã chèn ảnh');
  } catch (x) { toast('Không đọc được ảnh này'); }
});
function openImg() {
  const f = find(sel); if (!f) return;
  if (!f.n.img) return pickImage();
  sheet('Ảnh trong ô', `<img class="big-img" alt="" src="${imgs[f.n.img.id] || ''}"><div class="btns"><button class="b pri" data-a="re">Thay ảnh</button><button class="b" data-a="rm">Gỡ ảnh</button><button class="b" data-close>Đóng</button></div>`, a => {
    if (a === 're') { closeSheet(); pickImage(); }
    if (a === 'rm') { snap(); delete f.n.img; commit(); closeSheet(); }
  });
}
function viewImg() { const f = find(sel); if (!f || !f.n.img) return; sheet('Ảnh', `<img class="big-img" alt="" src="${imgs[f.n.img.id] || ''}"><div class="btns"><button class="b" data-close>Đóng</button></div>`); }
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function openFiles() {
  const f = find(sel); if (!f) return;
  const fs = f.n.files || [];
  sheet('Tệp đính kèm', `<div class="flist">${fs.length ? fs.map(x => `<div class="row"><span class="t"><b>${esc(x.name)}</b><small>${kb(x.size)}</small></span><button class="b" data-a="o:${x.id}">Mở, lưu</button>${ro ? '' : `<button class="b" data-a="d:${x.id}" aria-label="Xóa tệp">Xóa</button>`}</div>`).join('') : '<p class="hint">Chưa có tệp nào.</p>'}</div>
    ${ro ? '' : '<div class="btns"><button class="b pri" data-a="add">Thêm tệp</button><button class="b" data-close>Đóng</button></div><p class="hint">Mỗi tệp tối đa 5 MB, lưu ngay trên máy này.</p>'}`, async a => {
    if (a === 'add') { pickFor = sel; $('#fAny').click(); return; }
    const id = a.slice(2), it = fs.find(x => x.id === id); if (!it) return;
    if (a[0] === 'o') { const blob = await idb.get('f:' + id); if (!blob) return toast('Tệp không còn trên máy này'); saveFile({filename: it.name, data: blob}); }
    if (a[0] === 'd') { snap(); f.n.files = fs.filter(x => x !== it); if (!f.n.files.length) delete f.n.files; commit(); openFiles(); }
  });
}
$('#fAny').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  if (file.size > MAXF) return toast('Tệp lớn hơn 5 MB, chưa đính kèm được');
  const f = find(pickFor); if (!f) return;
  const id = rid();
  try { await idb.put('f:' + id, file); } catch (x) { return toast('Bộ nhớ máy đầy, chưa lưu được tệp'); }
  snap(); (f.n.files || (f.n.files = [])).push({id, name: file.name || 'tệp', size: file.size, type: file.type}); commit(); openFiles();
});
function openBrace() {
  const f = find(sel); if (!f || !f.p) return;
  if (!f.s) {
    if (f.p.sums && f.p.sums.some(s => s.a === f.n.id && s.b === f.n.id)) return toast('Ý này đã có dấu ngoặc');
    snap(); const s = {id: rid(), a: f.n.id, b: f.n.id, node: N('Tổng kết')};
    (f.p.sums || (f.p.sums = [])).push(s); f.n.collapsed = f.n.collapsed || false;
    sel = s.node.id; commit(); if (view === 'map') reveal(sel); edit(sel, true); return;
  }
  const s = f.s, ks = f.p.children, ia = ks.findIndex(c => c.id === s.a), ib = ks.findIndex(c => c.id === s.b);
  const sameSide = (i) => f.d - 1 !== 0 || map.layout !== 'balanced' || (ks[i].side || 'R') === (ks[ia].side || 'R');
  sheet('Dấu ngoặc tổng kết', `<p class="hint" style="margin-top:0">Đang ôm ${ib - ia + 1} ý: từ “${esc(ks[ia].text.slice(0, 30))}” đến “${esc(ks[ib].text.slice(0, 30))}”.</p>
    <button class="row" data-a="a-"${ia > 0 && sameSide(ia - 1) ? '' : ' disabled'}><span class="t">Ôm thêm ý phía trước</span></button>
    <button class="row" data-a="b+"${ib < ks.length - 1 && sameSide(ib + 1) ? '' : ' disabled'}><span class="t">Ôm thêm ý phía sau</span></button>
    <button class="row" data-a="a+"${ia < ib ? '' : ' disabled'}><span class="t">Bớt ý đầu</span></button>
    <button class="row" data-a="b-"${ia < ib ? '' : ' disabled'}><span class="t">Bớt ý cuối</span></button>
    <button class="row dng" data-a="rm"><span class="t">Xóa dấu ngoặc</span></button>`, a => {
    snap();
    if (a === 'a-') s.a = ks[ia - 1].id; if (a === 'b+') s.b = ks[ib + 1].id; if (a === 'a+') s.a = ks[ia + 1].id; if (a === 'b-') s.b = ks[ib - 1].id;
    if (a === 'rm') { f.p.sums = f.p.sums.filter(x => x !== s); sel = f.p.id; commit(); return closeSheet(); }
    commit(); openBrace();
  });
}
function openMore() {
  const f = find(sel); if (!f) return;
  const root = !f.p, l1b = f.d === 1 && map.layout === 'balanced' && !f.s;
  sheet(f.n.text.split('\n')[0], `${root || f.s ? '' : `<button class="row" data-a="up"><span class="t">Chuyển lên trước</span></button><button class="row" data-a="down"><span class="t">Chuyển xuống sau</span></button><button class="row" data-a="out"><span class="t">Đưa lên một cấp</span></button><button class="row" data-a="dup"><span class="t">Nhân bản cả nhánh</span></button>`}
    ${l1b ? `<h3>Đặt nhánh ở phía</h3>${opt('side', [['R', 'Phải'], ['L', 'Trái'], ['D', 'Dưới'], ['U', 'Trên']], f.n.side || 'R')}` : ''}
    <button class="row" data-a="focus"><span class="t">Đưa ý này ra giữa màn hình</span></button>
    <p class="hint">Mẹo: giữ ngón tay lên một ý rồi kéo thả vào ý khác để đổi nhánh cha.</p>`, a => {
    if (a.startsWith('side:')) { snap(); f.n.side = a.slice(5); commit(); closeSheet(); return; }
    closeSheet();
    ({up: () => moveSib(-1), down: () => moveSib(1), out: outdent, dup: dupNode, focus: () => { setView('map'); centerOn(sel); }})[a]?.();
  });
}

/* ================= Bảng định dạng sát lề phải ================= */
const C12 = [...PAL, '#16181c', '#5b5e66', '#8b8d98', '#ffffff'];
const FS = [12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 64];
const fpEl = $('#fp'), fpB = $('#fpB');
let fpOn = null, fpLast = '';
const SPRE = {
  box: [['Tím gạch', {c: '#6e56cf', dash: 'dash', w: 2, fill: null, shd: false}], ['Nền vàng', {c: '#e2a100', dash: 'solid', w: 1.5, fill: '#e2a100', fa: .2, shd: false}], ['Đỏ dày', {c: '#e5484d', dash: 'solid', w: 4, fill: null, shd: false}],
    ['Nền xanh', {c: '#0090ff', dash: 'solid', w: 2, fill: '#0090ff', fa: .16, shd: false}], ['Xám chấm', {c: '#8b8d98', dash: 'dot', w: 2.5, fill: null, shd: false}], ['Đen bóng', {c: '#16181c', dash: 'solid', w: 2, fill: '#ffffff', fa: 1, shd: true}]],
  arrow: [['Tím gạch', {c: '#6e56cf', dash: 'dash', w: 2, head: 'end'}], ['Đỏ đậm', {c: '#e5484d', dash: 'solid', w: 3.5, head: 'end'}], ['Xám chấm', {c: '#8b8d98', dash: 'dot', w: 2.5, head: 'end'}],
    ['Đen 2 đầu', {c: '#16181c', dash: 'solid', w: 2, head: 'both'}], ['Xanh liền', {c: '#0090ff', dash: 'solid', w: 2.5, head: 'end'}], ['Xanh lá', {c: '#30a46c', dash: 'dash', w: 2, head: 'end'}]],
  text: [['Tiêu đề đỏ', {tc: '#e5484d', ts: 36, tb: true, ti: false, tg: true, fill: null}], ['Tiêu đề đen', {tc: '#16181c', ts: 32, tb: true, ti: false, tg: false, fill: null}], ['Nền vàng', {tc: '#16181c', ts: 22, tb: true, tg: false, fill: '#fff1c7', c: null, shd: false}],
    ['Xanh nghiêng', {tc: '#0090ff', ts: 24, tb: false, ti: true, tg: false, fill: null}], ['Chữ nhỏ', {tc: '#5b5e66', ts: 16, tb: false, ti: false, tg: false, fill: null}], ['Nhãn tím', {tc: '#ffffff', ts: 18, tb: true, tg: false, fill: '#6e56cf', shd: true}]],
  call: [['Be đỏ', {c: '#3b3b3b', fill: '#f6ead6', fa: 1, tc: '#e5484d', tg: true, shd: true, dash: 'solid'}], ['Vàng đen', {c: '#e2a100', fill: '#fff1c7', fa: 1, tc: '#16181c', tg: false, shd: true, dash: 'solid'}], ['Xanh nhạt', {c: '#0090ff', fill: '#dcecff', fa: 1, tc: '#16181c', tg: false, shd: false, dash: 'solid'}],
    ['Trắng viền đỏ', {c: '#e5484d', fill: '#ffffff', fa: 1, tc: '#e5484d', tg: false, shd: false, dash: 'solid', w: 2}], ['Tím đậm', {c: '#6e56cf', fill: '#6e56cf', fa: 1, tc: '#ffffff', tg: false, shd: true, dash: 'solid'}], ['Không viền', {c: '#16181c', fill: '#ffffff', fa: 1, tc: '#16181c', tg: false, shd: true, dash: 'none'}]]
};
const NPRE = [['Nổi bật đỏ', {f: 'solid', fc: '#e5484d', b: true, shd: true}], ['Ghi chú vàng', {f: 'solid', fc: '#fff1c7', tc: '#16181c', bs: 'solid', bc: '#e2a100'}], ['Viền đứt', {f: 'white', bs: 'dash', bw: 1.6}],
  ['Chữ thường', {f: 'none', bs: 'none'}], ['Đậm đen', {f: 'solid', fc: '#16181c', b: true}], ['Viên xanh', {sh: 'pill', f: 'soft', fc: '#0090ff', bs: 'solid', bc: '#0090ff'}]];
const svgI = (inner, w = 40, h = 22) => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inner}</svg>`;
const dashI = d => d === 'none' ? svgI('<path d="M8 11h24" style="stroke:#c6c8cf;stroke-width:2"/><path d="M14 5l12 12" style="stroke:#e5484d;stroke-width:2"/>') : svgI(`<path d="M5 11h30" style="stroke:currentColor;stroke-width:2.6;${d === 'dash' ? 'stroke-dasharray:7 4' : d === 'dot' ? 'stroke-dasharray:.1 5;stroke-linecap:round;stroke-width:3' : ''}"/>`);
const wI = w => svgI(`<path d="M5 11h30" style="stroke:currentColor;stroke-width:${Math.min(w, 9)};stroke-linecap:round"/>`);
const rI = r => svgI(`<path d="M8 19V${5 + Math.min(r, 12) * .7}${r ? `Q8 5 ${8 + Math.min(r, 12) * .7} 5` : 'V5'}H32" style="fill:none;stroke:currentColor;stroke-width:2.4"/>`);
const headI = h => svgI(`<path d="M6 11h28" style="stroke:currentColor;stroke-width:2.2"/>${h !== 'none' ? '<path d="M28 6l6 5-6 5" style="fill:none;stroke:currentColor;stroke-width:2.2;stroke-linejoin:round"/>' : ''}${h === 'both' ? '<path d="M12 6l-6 5 6 5" style="fill:none;stroke:currentColor;stroke-width:2.2;stroke-linejoin:round"/>' : ''}`);
const alI = a => svgI(`<path d="${a === 'left' ? 'M8 6h24M8 11h16M8 16h20' : a === 'right' ? 'M8 6h24M16 11h16M12 16h20' : 'M8 6h24M12 11h16M10 16h20'}" style="stroke:currentColor;stroke-width:2.2;stroke-linecap:round"/>`);
const shI = s => svgI(s === 'pill' ? '<rect x="5" y="5" width="30" height="12" rx="6" style="fill:none;stroke:currentColor;stroke-width:2"/>' : s === 'rect' ? '<rect x="5" y="5" width="30" height="12" style="fill:none;stroke:currentColor;stroke-width:2"/>' : s === 'line' ? '<path d="M5 17h30" style="stroke:currentColor;stroke-width:2.4"/><path d="M9 11h22" style="stroke:#c6c8cf;stroke-width:2"/>' : '<rect x="5" y="5" width="30" height="12" rx="3.5" style="fill:none;stroke:currentColor;stroke-width:2"/>');
const vb = (k, v, inner, on, lab) => `<button class="vb${on ? ' on' : ''}" data-f="${k}:${v}" title="${lab || ''}" aria-label="${lab || v}">${inner}</button>`;
const swRow = (k, cur, list, opts = {}) => `<div class="fsw">${opts.auto ? `<button class="auto${!cur ? ' on' : ''}" data-f="${k}:" title="${opts.auto}" aria-label="${opts.auto}">${opts.autoTxt || 'Tự'}</button>` : ''}${opts.none ? `<button class="none${!cur ? ' on' : ''}" data-f="${k}:" aria-label="Không màu"></button>` : ''}${list.map(c => `<button style="background:${opts.tint ? `color-mix(in srgb,${c} ${opts.tint}%,#fff)` : c}" class="${cur === c ? 'on' : ''}" data-f="${k}:${c}" aria-label="Màu ${c}"></button>`).join('')}</div>`;
const sec = (t, h) => `<div class="fsec"><h4>${t}</h4>${h}</div>`;
const tabs = (list, cur) => `<div class="ftab">${list.map(([k, l]) => `<button data-t="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const tog = (k, on, lab) => `<button class="tg${on ? ' on' : ''}" data-f="${k}:${on ? '' : '1'}" role="switch" aria-checked="${!!on}"><i></i>${lab}</button>`;

function fpTargets() {
  const sh = selShapes(), ns = selNodes();
  if (fpOn && fpOn.kind === 'shape' && sh.length) return {kind: 'shape', list: sh};
  if (fpOn && fpOn.kind === 'node' && ns.length && !sh.length) return {kind: 'node', list: ns};
  if (sh.length) return {kind: 'shape', list: sh};
  if (ns.length) return {kind: 'node', list: ns};
  return null;
}
function openFP(kind) {
  if (view !== 'map') return;
  fpOn = {kind, tab: (fpOn && fpOn.kind === kind && fpOn.tab) || null};
  fpLast = ''; fpEl.hidden = false; document.body.classList.add('fpo'); fpSync(); keepVisible();
}
function closeFP() { if (!fpOn) return; fpOn = null; fpEl.hidden = true; document.body.classList.remove('fpo'); fpB.innerHTML = ''; fpLast = ''; }
function keepVisible() {
  if (!fpOn) return;
  const W = main.clientWidth, pw = fpEl.offsetWidth, room = W - pw - 16;
  let b = null;
  const t = fpTargets(); if (!t) return;
  if (t.kind === 'node') for (const f of t.list) { const o = L.get(f.n.id); if (o) b = uni(b, {x: o.x, y: o.y, w: o.w, h: o.h}); }
  else { const sb = shapeBoxes(map, L, {}); for (const s of t.list) if (sb[s.id]) b = uni(b, sb[s.id]); }
  if (!b) return;
  const x0 = vw.x + b.x * vw.k, x1 = vw.x + (b.x + b.w) * vw.k;
  if (x1 > room) { const want = Math.max(16, (room - (x1 - x0)) / 2); vw.x += Math.max(want - x0, room - 12 - x1); apply(); }
}
const uni = (a, b) => !a ? {...b} : {x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x), h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y)};
function fpSync() {
  if (!fpOn) return;
  const t = fpTargets();
  if (!t || view !== 'map') return closeFP();
  fpOn.kind = t.kind;
  const html = t.kind === 'shape' ? shapePanel(t.list) : nodePanel(t.list);
  if (html !== fpLast) { const sc = fpB.querySelector('.fbody')?.scrollTop || 0; fpB.innerHTML = html; fpLast = html; const fb = fpB.querySelector('.fbody'); if (fb) fb.scrollTop = sc; }
}
function previewSVG(items, pad = 14) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const it of items) {
    if (it.t === 'p') for (const a of it.c) for (let i = 1; i + 1 < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); }
    else if (it.t === 't') { const w = it.s.length * it.z * .3; x0 = Math.min(x0, it.x - w); x1 = Math.max(x1, it.x + w); y0 = Math.min(y0, it.y - it.z); y1 = Math.max(y1, it.y + it.z * .3); }
    else if (it.t === 'i') { x0 = Math.min(x0, it.x); y0 = Math.min(y0, it.y); x1 = Math.max(x1, it.x + it.w); y1 = Math.max(y1, it.y + it.h); }
  }
  if (x0 > x1) return '';
  return `<svg class="pv" viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}" preserveAspectRatio="xMidYMid meet">${items.filter(it => !it.ui).map(itemSVG).join('')}</svg>`;
}
function fpHead(title, pv, pre) {
  return `<div class="fph"><b>${esc(title)}</b><button class="ib" data-f="close" aria-label="Đóng bảng định dạng"><svg class="i" viewBox="0 0 24 24">${IC.close}</svg></button></div>
    <div class="fbody"><div class="pvb">${pv}</div><div class="fpre">${pre}</div>`;
}
function shapePanel(list) {
  const s = list[0], st = sst(s), t = s.t, box = isBox(s), txt = t === 'text' || t === 'call';
  const tl = t === 'arrow' ? [['v', 'Nét']] : t === 'text' ? [['c', 'Chữ'], ['n', 'Nền'], ['v', 'Viền']] : txt ? [['c', 'Chữ'], ['v', 'Viền'], ['n', 'Nền']] : [['v', 'Viền'], ['n', 'Nền']];
  const tab = tl.some(x => x[0] === fpOn.tab) ? fpOn.tab : tl[0][0];
  const items = []; shapeLayer({shapes: [s]}, L, isBox(s) ? 'under' : 'over', it => items.push(it), {}, shapeBoxes({shapes: [s]}, L, {}));
  const pk = t === 'arrow' ? 'arrow' : box ? 'box' : t;
  const pre = SPRE[pk].map(([nm, p], i) => {
    const q = Object.assign({}, s, {st: Object.assign({}, st, p)}), its = [];
    const b = box ? {x: 0, y: 0, w: 64, h: 40} : null;
    let mini = q;
    if (box) mini = {id: 'pv', t: 'rect', x: 0, y: 0, w: 64, h: 40, st: Object.assign({}, st, p, {r: 8})};
    else if (t === 'arrow') mini = {id: 'pv', t: 'arrow', a: {x: 0, y: 30}, b: {x: 64, y: 6}, bend: -8, st: Object.assign({}, st, p)};
    else mini = {id: 'pv', t, x: 0, y: 0, w: 120, txt: t === 'call' ? 'Ghi chú' : 'Chữ', tip: {x: -20, y: 60}, st: Object.assign({}, st, p)};
    void b; shapeLayer({shapes: [mini]}, L, box ? 'under' : 'over', it => its.push(it), {}, shapeBoxes({shapes: [mini]}, L, {}));
    return `<button data-f="pre:${i}" title="${nm}" aria-label="Kiểu ${nm}">${previewSVG(its, 6)}<span>${nm}</span></button>`;
  }).join('');
  let h = fpHead(list.length > 1 ? `Định dạng ${list.length} hình` : 'Định dạng ' + SNAME[t].toLowerCase(), previewSVG(items), pre) + tabs(tl, tab);
  if (tab === 'v') {
    h += sec('Kiểu nét', `<div class="vrow">${(t === 'arrow' ? ['solid', 'dash', 'dot'] : ['solid', 'dash', 'dot', 'none']).map(d => vb('dash', d, dashI(d), (t === 'text' && !st.c ? 'none' : st.dash) === d, {solid: 'Liền', dash: 'Gạch', dot: 'Chấm', none: 'Không nét'}[d])).join('')}</div>`);
    h += sec('Độ dày', `<div class="vrow">${[1, 1.5, 2, 3, 5, 8].map(w => vb('w', w, wI(w), st.w === w, 'Dày ' + w)).join('')}</div>`);
    h += sec('Màu nét', swRow('c', st.c, C12));
    if (t === 'arrow') h += sec('Đầu mũi tên', `<div class="vrow">${['end', 'both', 'none'].map(x => vb('head', x, headI(x), st.head === x, {end: 'Một đầu', both: 'Hai đầu', none: 'Không đầu'}[x])).join('')}</div>`);
    if (t !== 'ell' && t !== 'arrow') h += sec('Bo góc', `<div class="vrow">${[0, 6, 12, 20, 32].map(r => vb('r', r, rI(r), st.r === r, 'Bo ' + r)).join('')}</div>`);
    if (t === 'call') h += sec('Gốc đuôi', `<div class="vrow">${[[10, 'Hẹp'], [18, 'Vừa'], [30, 'Rộng']].map(([v, l]) => vb('tw', v, `<span class="tx">${l}</span>`, st.tw === v, l)).join('')}</div>`);
  }
  if (tab === 'n') {
    h += sec('Màu nền', swRow('fill', st.fill, C12, {none: 1, tint: box ? 35 : 0}));
    if (st.fill) { const fa = st.fa ?? (box ? .16 : 1); h += sec('Độ đậm nền', `<div class="seg3">${[[.14, 'Nhạt'], [.35, 'Vừa'], [1, 'Đậm']].map(([v, l]) => `<button data-f="fa:${v}" class="${Math.abs(fa - v) < .05 || (v === .14 && fa < .25) ? 'on' : ''}">${l}</button>`).join('')}</div>`); }
    if (t !== 'arrow') h += sec('Hiệu ứng', tog('shd', st.shd, 'Đổ bóng'));
  }
  if (tab === 'c') {
    h += sec('Kiểu chữ', `<div class="vrow">${vb('tb', st.tb ? '' : 1, '<b class="tx">B</b>', st.tb, 'Chữ đậm')}${vb('ti', st.ti ? '' : 1, '<i class="tx" style="font-family:Georgia,serif">I</i>', st.ti, 'Chữ nghiêng')}${vb('tg', st.tg ? '' : 1, '<span class="tx glow">A</span>', st.tg, 'Viền sáng quanh chữ')}</div>`);
    h += sec('Căn lề', `<div class="vrow">${['left', 'center', 'right'].map(a => vb('ta', a, alI(a), st.ta === a, {left: 'Căn trái', center: 'Căn giữa', right: 'Căn phải'}[a])).join('')}</div>`);
    h += sec('Cỡ chữ', `<div class="szr"><button data-f="ts:-">A−</button><span>${st.ts}</span><button data-f="ts:+">A+</button></div>`);
    h += sec('Màu chữ', swRow('tc', st.tc, C12));
  }
  if (list.length === 1 && s.wrap && s.wrap.ids && s.wrap.ids.length) h += `<p class="fhint">Khung đang bám theo ${s.wrap.ids.length} ô.</p>`;
  h += `</div><div class="ffoot"><button class="b" data-f="reset">Đặt lại mặc định</button></div>`;
  return h;
}
function nodePanel(list) {
  const f = list[0], o = L.get(f.n.id); if (!o) return '';
  const s = f.n.st || {}, lk = look(o);
  const tab = ['c', 'n', 'v'].includes(fpOn.tab) ? fpOn.tab : 'c';
  const items = []; nodeItems(o, it => items.push(it), {check: map.check});
  const pre = NPRE.map(([nm, p], i) => {
    const its = [], q = Object.assign({}, o, {n: Object.assign({}, f.n, {st: p, icons: [], img: null, note: null, link: null, files: null, children: [], text: nm})});
    q.st = stOf(q.n, o.d, map.layout); Object.assign(q, metrics(q, false)); q.x = 0; q.y = 0; q.tx = q.st.px; q.ty = q.st.py;
    try { nodeItems(q, it => its.push(it), {}); } catch (x) { return ''; }
    return `<button data-f="npre:${i}" title="${nm}" aria-label="Kiểu ${nm}">${previewSVG(its, 6)}<span>${nm}</span></button>`;
  }).join('');
  let h = fpHead(list.length > 1 ? `Định dạng ${list.length} ô` : 'Định dạng ô', previewSVG(items), pre) + tabs([['c', 'Chữ'], ['n', 'Nền'], ['v', 'Viền & hình ô']], tab);
  if (tab === 'c') {
    h += sec('Cỡ chữ', `<div class="szr"><button data-f="fs:-">A−</button><span>${o.st.s}</span><button data-f="fs:+">A+</button></div>`);
    h += sec('Kiểu chữ', `<div class="vrow">${vb('b', s.b ? '' : 1, '<b class="tx">B</b>', s.b, 'Chữ đậm')}${vb('i', s.i ? '' : 1, '<i class="tx" style="font-family:Georgia,serif">I</i>', s.i, 'Chữ nghiêng')}${vb('u', s.u ? '' : 1, '<u class="tx">U</u>', s.u, 'Gạch chân')}</div>`);
    h += sec('Căn lề', `<div class="vrow">${['left', 'center', 'right'].map(a => vb('ta', a, alI(a), (s.ta || 'center') === a, {left: 'Căn trái', center: 'Căn giữa', right: 'Căn phải'}[a])).join('')}</div>`);
    h += sec('Màu chữ', swRow('tc', s.tc, C12, {auto: 'Tự động theo nền'}));
  }
  if (tab === 'n') {
    h += sec('Kiểu nền', `<div class="seg3 s5">${[['', 'Theo nhánh'], ['solid', 'Đậm'], ['soft', 'Nhạt'], ['white', 'Trắng'], ['none', 'Không']].map(([v, l]) => `<button data-f="f:${v}" class="${(s.f || '') === v ? 'on' : ''}">${l}</button>`).join('')}</div>`);
    h += sec('Màu nền', swRow('fc', s.fc, C12, {auto: 'Theo màu nhánh', autoTxt: 'Nhánh'}));
    h += sec('Hiệu ứng', tog('shd', s.shd, 'Đổ bóng'));
  }
  if (tab === 'v') {
    const bs = s.bs || (lk.stroke ? 'solid' : 'none');
    h += sec('Kiểu viền', `<div class="vrow">${['solid', 'dash', 'dot', 'none'].map(d => vb('bs', d, dashI(d), bs === d, {solid: 'Liền', dash: 'Gạch', dot: 'Chấm', none: 'Không viền'}[d])).join('')}</div>`);
    h += sec('Độ dày viền', `<div class="vrow">${[1, 1.6, 2.5, 3.5, 5].map(w => vb('bw', w, wI(w), (lk.sw || 0) === w, 'Dày ' + w)).join('')}</div>`);
    h += sec('Màu viền', swRow('bc', s.bc, C12, {auto: 'Theo màu nhánh', autoTxt: 'Nhánh'}));
    h += sec('Hình ô', `<div class="vrow">${[['round', 'Bo góc'], ['pill', 'Viên thuốc'], ['rect', 'Vuông'], ['line', 'Gạch chân']].map(([v, l]) => vb('sh', v, shI(v), (s.sh || 'round') === v, l)).join('')}</div>`);
  }
  h += `</div><div class="ffoot"><button class="b" data-f="ndef">Dùng kiểu này cho ý mới</button><button class="b" data-f="reset">Đặt lại mặc định</button>${store.ndef ? '<button class="b" data-f="ndefx">Bỏ kiểu cho ý mới</button>' : ''}</div>`;
  return h;
}
fpEl.addEventListener('click', e => {
  const tb = e.target.closest('[data-t]'); if (tb) { fpOn.tab = tb.dataset.t; fpLast = ''; fpSync(); return; }
  const a = e.target.closest('[data-f]')?.dataset.f; if (!a || ro) return;
  if (a === 'close') return closeFP();
  const t = fpTargets(); if (!t) return closeFP();
  const i = a.indexOf(':'), k = i < 0 ? a : a.slice(0, i), v = i < 0 ? '' : a.slice(i + 1);
  if (t.kind === 'shape') {
    snap();
    for (const s of t.list) {
      if (k === 'reset') { delete s.st; if (store.sdef) delete store.sdef[s.t]; continue; }
      const st = sst(s), o = s.st || (s.st = {});
      if (k === 'pre') { const pk = s.t === 'arrow' ? 'arrow' : isBox(s) ? 'box' : s.t; const p = SPRE[pk][+v]; if (p && pk === (t.list[0].t === 'arrow' ? 'arrow' : isBox(t.list[0]) ? 'box' : t.list[0].t)) Object.assign(o, deep(p[1])); }
      else if (k === 'ts') { const j = FS.findIndex(x => x >= st.ts); o.ts = v === '+' ? FS[Math.min(FS.length - 1, (FS[j] === st.ts ? j : j - 1) + 1)] : FS[Math.max(0, (j < 0 ? FS.length : j) - 1)]; }
      else if (['w', 'r', 'tw', 'fa'].includes(k)) o[k] = +v;
      else if (['shd', 'tb', 'ti', 'tg'].includes(k)) o[k] = !!v;
      else if (k === 'dash' && s.t === 'text') { if (v === 'none') o.c = null; else { o.dash = v; if (!st.c) o.c = '#16181c'; } }
      else if (k === 'c' && s.t === 'text') { o.c = v || null; if (st.dash === 'none') o.dash = 'solid'; }
      else if (k === 'fill') { o.fill = v || null; }
      else if (k) o[k] = v === '' ? null : v;
      (store.sdef || (store.sdef = {}))[s.t] = deep(s.st);
    }
    commit(); return;
  }
  // ô sơ đồ
  if (k === 'ndef') { const st = t.list[0].n.st; if (st) { store.ndef = deep(st); saveLocal(); toast('Ý mới sẽ dùng kiểu này'); } else { delete store.ndef; saveLocal(); toast('Ý mới dùng kiểu mặc định'); } fpLast = ''; fpSync(); return; }
  if (k === 'ndefx') { delete store.ndef; saveLocal(); toast('Ý mới dùng kiểu mặc định'); fpLast = ''; fpSync(); return; }
  snap();
  for (const f of t.list) {
    if (k === 'reset') { delete f.n.st; continue; }
    const st = f.n.st || (f.n.st = {}), o = L.get(f.n.id);
    if (k === 'npre') { const p = NPRE[+v]; if (p) { for (const q of ['f', 'fc', 'bs', 'bc', 'bw', 'bd', 'sh', 'tc', 'b', 'shd']) delete st[q]; Object.assign(st, deep(p[1])); } }
    else if (k === 'fs') { const cur = o ? o.st.s : 15, j = FS.findIndex(x => x >= cur); st.fs = v === '+' ? FS[Math.min(FS.length - 1, (FS[j] === cur ? j : j - 1) + 1)] : FS[Math.max(0, (j < 0 ? FS.length : j) - 1)]; delete st.z; }
    else if (k === 'bw') { st.bw = +v; delete st.bd; if (!st.bs || st.bs === 'none') st.bs = 'solid'; }
    else if (k === 'bs') { st.bs = v; delete st.bd; }
    else if (['b', 'i', 'u', 'shd'].includes(k)) { if (v) st[k] = true; else delete st[k]; }
    else if (v === '' || (k === 'ta' && v === 'center') || (k === 'sh' && v === 'round')) delete st[k];
    else st[k] = v;
    if (!Object.keys(st).length) delete f.n.st;
  }
  commit();
});
$('#fp').addEventListener('pointerdown', e => e.stopPropagation());

/* ================= Chọn nhiều: thao tác nhóm ================= */
function delSelected() {
  const ns = selNodes(), sh = new Set(selShapes().map(s => s.id));
  if (!ns.length && !sh.size) return;
  snap();
  for (const f0 of ns) {
    const f = find(f0.n.id); if (!f || !f.p) continue;
    if (f.s) { f.p.sums = f.p.sums.filter(x => x !== f.s); continue; }
    f.p.children.splice(f.p.children.indexOf(f.n), 1);
    if (f.p.sums) f.p.sums = f.p.sums.filter(s => f.p.children.some(c => c.id === s.a) && f.p.children.some(c => c.id === s.b));
  }
  map.shapes = map.shapes.filter(s => !sh.has(s.id));
  clearMulti(); multiOn = false; ssel = null; sel = map.root.id; commit(); toast('Đã xóa. Bấm hoàn tác nếu cần.');
}
function dupShapes(list) {
  const out = [];
  snap();
  for (const s of list) {
    const c = deep(s); c.id = rid(); delete c.wrap;
    ['x', 'y'].forEach(q => { if (c[q] != null) c[q] += 24; });
    if (c.pts) c.pts = c.pts.map(p => ({x: p.x + 24, y: p.y + 24}));
    for (const q of ['a', 'b', 'tip']) if (c[q] && !c[q].n) { c[q].x += 24; c[q].y += 24; }
    map.shapes.push(c); out.push(c.id);
  }
  clearMulti();
  if (out.length > 1) out.forEach(id => msel.s.add(id)); else ssel = out[0];
  commit();
}
function doBrace() {
  const ns = selNodes();
  if (ns.length <= 1) return openBrace();
  if (ns.some(f => !f.p)) return toast('Ý trung tâm không đặt ngoặc được');
  if (ns.some(f => f.s)) return toast('Không ngoặc được ô tổng kết');
  const p = ns[0].p;
  if (ns.some(f => f.p !== p)) return toast('Chỉ ngoặc được các ý cùng một nhánh cha');
  const idx = ns.map(f => p.children.indexOf(f.n)), a = Math.min(...idx), b = Math.max(...idx);
  if (p === map.root && map.layout === 'balanced' && new Set(p.children.slice(a, b + 1).map(c => c.side || 'R')).size > 1) return toast('Các ý đang ở hai phía khác nhau của ý trung tâm, chưa ngoặc chung được');
  if ((p.sums || []).some(s => s.a === p.children[a].id && s.b === p.children[b].id)) return toast('Các ý này đã có dấu ngoặc');
  snap(); const s = {id: rid(), a: p.children[a].id, b: p.children[b].id, node: N('Tổng kết')};
  (p.sums || (p.sums = [])).push(s);
  clearMulti(); multiOn = false; sel = s.node.id; ssel = null; commit();
  if (b - a + 1 > ns.length) toast('Đã ngoặc ' + (b - a + 1) + ' ý liền nhau, gồm cả các ý nằm giữa');
  reveal(sel); edit(sel, true);
}
function groupDone() {
  const ns = selNodes().filter(f => f.p && !f.s); if (!ns.length) return;
  snap(); const all = ns.every(f => f.n.done);
  ns.forEach(f => { if (all) delete f.n.done; else f.n.done = true; });
  if (!map.check) { map.check = true; toast('Đã bật chế độ việc cần làm'); }
  commit();
}
function groupFold() {
  const ns = selNodes().filter(f => f.p && f.n.children.length); if (!ns.length) return toast('Các ý đã chọn chưa có ý con');
  snap(); const anyOpen = ns.some(f => !f.n.collapsed);
  ns.forEach(f => { f.n.collapsed = anyOpen; }); commit();
}

/* ================= Nút bấm ================= */
barEl.addEventListener('click', e => {
  const a = e.target.closest('button')?.dataset.a; if (!a || ro) return;
  if (a === 'multi') {
    if (multiOn) { multiOn = false; render(); return; }
    multiOn = true; if (!selCount()) { if (ssel) msel.s.add(ssel); else if (sel) msel.n.add(sel); }
    render(); return;
  }
  if (a.startsWith('m-')) {
    const k = a.slice(2);
    if (k === 'brace') doBrace();
    else if (k === 'fmt') openFP(msel.s.size ? 'shape' : 'node');
    else if (k === 'color') openColor();
    else if (k === 'icon') openIcons();
    else if (k === 'done') groupDone();
    else if (k === 'fold') groupFold();
    else if (k === 'del') delSelected();
    else if (k === 'dup') dupShapes(selShapes());
    else if (k === 'clear') { clearMulti(); multiOn = false; closeFP(); render(); }
    return;
  }
  if (a.startsWith('t-')) {
    const t = a.slice(2), nt = t === 'sel' ? 'select' : t;
    if (t === 'snap') { snapOn = !snapOn; toast(snapOn ? 'Đã bật bắt điểm' : 'Đã tắt bắt điểm, hình đặt tự do'); }
    else if (t === 'off') { drawOn = false; tool = 'select'; polyDraft = null; draft = null; }
    else if (t === 'finish') closePoly();
    else if (t === 'cancel') { polyDraft = null; draft = null; snapMark = null; }
    else if (tool === nt && nt !== 'select') { tool = 'select'; polyDraft = null; draft = null; snapMark = null; }
    else { tool = nt; polyDraft = null; draft = null; ssel = null; clearMulti(); closeFP(); if (tool !== 'select') sel = null; }
    render(); return;
  }
  if (a.startsWith('s-')) { shapeAct(a.slice(2)); return; }
  if (a.startsWith('g-')) {
    const k = a.slice(2);
    if (k === 'add') { sel = map.root.id; return addNode('child'); }
    if (k === 'draw') { drawOn = true; tool = 'select'; render(); return; }
    if (k === 'fit') return fit();
    if (k === 'open') { snap(); walk(map.root, n => { delete n.collapsed; }); commit(); return; }
    if (k === 'l1') { snap(); walk(map.root, (n, p, d) => { if (d >= 1 && n.children.length) n.collapsed = true; }); commit(); if (view === 'map') fit(); return; }
    if (k === 'exp') return window.MMX && MMX.openExport();
  }
  if (a === 'fmt') return openFP('node');
  ({child: () => addNode('child'), sib: () => addNode('after'), edit: () => edit(sel), color: openColor, icon: openIcons, note: openNote, link: openLink, img: openImg, file: openFiles, brace: doBrace, fold: () => fold(), del: delNode, more: openMore})[a]?.();
});
function shapeAct(k) {
  const s = shapeById(ssel); if (!s) return;
  if (k === 'fmt') openFP('shape');
  if (k === 'edit') editShape(s.id);
  if (k === 'dup') dupShapes([s]);
  if (k === 'front') { snap(); map.shapes = map.shapes.filter(x => x !== s).concat(s); commit(); }
  if (k === 'back') { snap(); map.shapes = [s].concat(map.shapes.filter(x => x !== s)); commit(); }
  if (k === 'free') { snap(); delete s.wrap; ['a', 'b', 'tip'].forEach(q => { if (s[q] && s[q].n) s[q] = {x: s[q].x, y: s[q].y}; }); commit(); toast('Hình đã đứng tự do'); }
  if (k === 'del') { snap(); map.shapes = map.shapes.filter(x => x !== s); ssel = null; commit(); }
  if (k === 'done') { ssel = null; closeFP(); render(); }
}
$('#bUndo').addEventListener('click', undo);
$('#bRedo').addEventListener('click', redo);
function setView(v) { if (ed) endEdit(); view = v; listEl.hidden = v !== 'map' ? false : true; svg.style.visibility = v === 'map' ? '' : 'hidden'; if (v !== 'map') { drawOn = false; ssel = null; polyDraft = null; draft = null; clearMulti(); multiOn = false; closeFP(); } render(); if (v === 'map') reveal(sel); }
$('#vMap').addEventListener('click', () => setView('map'));
$('#vList').addEventListener('click', () => setView('list'));
$('#bCheck').addEventListener('click', () => { map.check = !map.check; if (!ro) save(); render(); });
$('#bDraw').addEventListener('click', () => { if (view !== 'map' || ro) return; drawOn = !drawOn; tool = 'select'; polyDraft = null; draft = null; snapMark = null; ssel = null; clearMulti(); multiOn = false; closeFP(); render(); });

/* ================= Menu chuột phải ================= */
const ctxEl = $('#ctx');
let ctxAt = null;
function closeCtx() { if (!ctxEl.hidden) { ctxEl.hidden = true; ctxEl.innerHTML = ''; } }
const cRow = (a, label, cls = '', dis = false) => `<button data-c="${a}" class="${cls}"${dis ? ' disabled' : ''}>${label}</button>`;
let lastPT = 'mouse';
svg.addEventListener('pointerdown', e => { lastPT = e.pointerType; }, true);
svg.addEventListener('contextmenu', e => {
  e.preventDefault();
  // Máy Android báo "chuột phải" khi giữ lâu ngón tay: bỏ qua, app tự xử lý việc giữ lâu
  if (lastPT !== 'mouse') return;
  if (view !== 'map' || ro) return;
  cancelGesture();
  openCtx(e.target.closest('[data-g]')?.dataset.g || '', e.clientX, e.clientY);
});
function openCtx(G, cx, cy) {
  if (view !== 'map' || ro) return;
  if (ed) { edEl.blur(); endEdit(); }
  const kind = G.split(':')[0], id = G.split(':').pop(), e = {clientX: cx, clientY: cy};
  const isN = ['n', 'ic', 'ck', 'bd', 'tg'].includes(kind) && find(id), isS = kind === 's' && shapeById(id);
  let h = '';
  ctxAt = toW(e.clientX, e.clientY);
  if ((isN && msel.n.has(id)) || (isS && msel.s.has(id))) {
    const nn = msel.n.size, ns = msel.s.size;
    h = `<div class="ch">Đang chọn ${nn + ns}</div>` + (nn && !ns ? cRow('m-brace', 'Ngoặc') : '') + cRow('m-fmt', 'Định dạng') + (nn && !ns ? cRow('m-color', 'Màu nhánh') + cRow('m-icon', 'Biểu tượng') : '') + (ns && !nn ? cRow('m-dup', 'Nhân bản') : '') + '<hr>' + cRow('m-del', 'Xóa', 'dng');
  } else if (isN) {
    clearMulti(); sel = id; ssel = null; if (drawOn) { drawOn = false; tool = 'select'; } render(); fpSync();
    const f = find(id), root = !f.p, sum = f.s, kids = f.n.children.length;
    h = cRow('child', 'Ý con', '', sum) + cRow('before', 'Cùng cấp phía trên', '', root || sum) + cRow('after', 'Cùng cấp phía dưới', '', root || sum) + '<hr>' +
      cRow('edit', 'Sửa chữ') + cRow('fmt', 'Định dạng') + cRow('color', 'Màu nhánh') + cRow('icon', 'Biểu tượng') + cRow('note', 'Ghi chú') + cRow('link', 'Link') + '<hr>' +
      cRow('brace', 'Ngoặc', '', root) + cRow('fold', f.n.collapsed ? 'Mở ra' : 'Thu gọn', '', !kids || root) + cRow('dup', 'Nhân bản nhánh', '', root || sum) + '<hr>' + cRow('del', 'Xóa', 'dng', root);
  } else if (isS) {
    clearMulti(); ssel = id; sel = null; drawOn = true; tool = 'select'; render(); fpSync();
    const s = shapeById(id);
    h = cRow('s-fmt', 'Định dạng') + (s.t === 'text' || s.t === 'call' ? cRow('s-edit', 'Sửa chữ') : '') + cRow('s-dup', 'Nhân bản') + cRow('s-front', 'Lên trên cùng') + cRow('s-back', 'Xuống dưới cùng') + (attached(s) ? cRow('s-free', 'Bỏ bám ô') : '') + '<hr>' + cRow('s-del', 'Xóa', 'dng');
  } else {
    h = cRow('bg-text', 'Thêm chữ tại đây') + cRow('bg-draw', drawOn ? 'Tắt vẽ hình' : 'Vẽ hình') + '<hr>' + cRow('bg-fit', 'Vừa màn hình') + cRow('bg-open', 'Mở hết nhánh') + cRow('bg-l1', 'Thu về cấp 1') + '<hr>' + cRow('bg-exp', 'Xuất PDF / PNG');
  }
  ctxEl.innerHTML = h; ctxEl.hidden = false; ctxAtT = Date.now();
  const W = innerWidth, H = innerHeight, w = ctxEl.offsetWidth, hh = ctxEl.offsetHeight;
  ctxEl.style.left = Math.max(6, Math.min(e.clientX, W - w - 6)) + 'px'; ctxEl.style.top = Math.max(6, Math.min(e.clientY, H - hh - 6)) + 'px';
}
ctxEl.addEventListener('contextmenu', e => e.preventDefault());
// Nhả tay sau khi giữ lâu, trình duyệt có thể sinh thêm một cú bấm trúng ngay dòng đầu menu: bỏ qua
let ctxAtT = 0;
ctxEl.addEventListener('click', e => {
  const a = e.target.closest('[data-c]')?.dataset.c; if (!a) return;
  if (Date.now() - ctxAtT < 350) return;
  closeCtx();
  if (a.startsWith('m-')) return ctxMulti(a);
  if (a.startsWith('s-')) return shapeAct(a.slice(2));
  if (a.startsWith('bg-')) {
    const k = a.slice(3);
    if (k === 'text') return placeTextShape(ctxAt);
    if (k === 'draw') { drawOn = !drawOn; tool = 'select'; ssel = null; render(); return; }
    if (k === 'fit') return fit();
    if (k === 'open') { snap(); walk(map.root, n => { delete n.collapsed; }); commit(); return; }
    if (k === 'l1') { snap(); walk(map.root, (n, p, d) => { if (d >= 1 && n.children.length) n.collapsed = true; }); commit(); fit(); return; }
    if (k === 'exp') return window.MMX && MMX.openExport();
  }
  ({child: () => addNode('child'), before: () => addNode('before'), after: () => addNode('after'), edit: () => edit(sel), fmt: () => openFP('node'), color: openColor, icon: openIcons, note: openNote, link: openLink, brace: doBrace, fold: () => fold(), dup: dupNode, del: delNode})[a]?.();
});
function ctxMulti(a) {
  const k = a.slice(2);
  if (k === 'brace') doBrace(); else if (k === 'fmt') openFP(msel.s.size && !msel.n.size ? 'shape' : 'node'); else if (k === 'color') openColor(); else if (k === 'icon') openIcons(); else if (k === 'dup') dupShapes(selShapes()); else if (k === 'del') delSelected();
}
addEventListener('pointerdown', e => { if (!ctxEl.hidden && !e.target.closest('#ctx')) closeCtx(); }, true);

/* ================= Bàn phím ================= */
function nav(key) {
  const o = L.get(sel); if (!o) return;
  const v = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[key];
  const ox = o.x + o.w / 2, oy = o.y + o.h / 2; let best = null, bs = 1e9;
  for (const q of L.values()) {
    if (q === o) continue;
    const dx = q.x + q.w / 2 - ox, dy = q.y + q.h / 2 - oy, along = dx * v[0] + dy * v[1];
    if (along <= 0) continue;
    const s = along + Math.abs(dx * v[1] - dy * v[0]) * 2.5; if (s < bs) { bs = s; best = q; }
  }
  if (best) { sel = best.n.id; render(); reveal(sel); }
}
addEventListener('keydown', e => {
  if (!$('#drawer').hidden && e.key === 'Escape') return closeDrawer();
  if (!$('#home').hidden || !$('#drawer').hidden) return;
  if (ed || !$('#scrim').hidden || e.target.closest('input,textarea,[contenteditable]')) { if (e.key === 'Escape' && !$('#scrim').hidden) closeSheet(); return; }
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  // Command + Delete hoặc Shift + Delete (phím delete của Mac) cũng xoá ô đang chọn
  if (k === 'Backspace' && (e.metaKey || e.shiftKey) && !e.ctrlKey && !e.altKey && !ro && !e.isComposing && e.keyCode !== 229) {
    if (isMulti() || ssel) { e.preventDefault(); if (isMulti()) delSelected(); else shapeAct('del'); return; }
    if (sel) { e.preventDefault(); delNode(); return; }
  }
  if (mod || ro) return;
  // Chỉ phím Delete mới xóa. Bỏ phím xóa lùi vì bộ gõ tiếng Việt tự gửi phím này khi gõ dấu.
  if (e.isComposing || k === 'Process' || e.keyCode === 229) return;
  if (k === 'Escape' && !icfPop.hidden) { icfPop.hidden = true; return; }
  if (k === 'Escape') { closeCtx(); if (draft) { draft = null; snapMark = null; } else if (polyDraft) polyDraft = null; else if (isMulti() || multiOn) { clearMulti(); multiOn = false; } else if (fpOn) closeFP(); else if (ssel) ssel = null; else if (drawOn) { drawOn = false; tool = 'select'; } else sel = null; render(); return; }
  if (k === 'F2' && ssel) { e.preventDefault(); editShape(ssel); return; }
  if (k === 'Delete' && (isMulti() || ssel)) { e.preventDefault(); if (isMulti()) delSelected(); else shapeAct('del'); return; }
  if (k === 'Enter' && polyDraft) { e.preventDefault(); closePoly(); return; }
  if (!sel) return;
  if (k === 'Tab') { e.preventDefault(); addNode('child'); }
  else if (k === 'Enter') { e.preventDefault(); addNode(e.shiftKey ? 'before' : 'after'); }
  else if (k === 'Delete') { e.preventDefault(); delNode(); }
  else if (k === 'F2' || k === ' ') { e.preventDefault(); edit(sel); }
  else if (k.startsWith('Arrow') && view === 'map') { e.preventDefault(); nav(k); }
});

/* ================= Màn hình chính và nhiều sơ đồ ================= */
const TPLSVG = {
  right: '<rect x="14" y="44" width="34" height="14" rx="5" style="fill:var(--root)"/><path d="M48 51C62 51 60 24 74 24M48 51H74M48 51C62 51 60 78 74 78" stroke="#e5484d" stroke-width="2.2" fill="none"/><rect x="74" y="18" width="30" height="12" rx="4" fill="#e5484d"/><rect x="74" y="45" width="30" height="12" rx="4" fill="#30a46c"/><rect x="74" y="72" width="30" height="12" rx="4" fill="#0090ff"/><path d="M104 24h12M104 78h12" stroke="#0090ff" stroke-width="1.6"/><rect x="116" y="19" width="26" height="10" rx="3" fill="none" stroke="#e5484d" stroke-width="1.4"/><rect x="116" y="73" width="26" height="10" rx="3" fill="none" stroke="#0090ff" stroke-width="1.4"/>',
  left: '<rect x="112" y="44" width="34" height="14" rx="5" style="fill:var(--root)"/><path d="M112 51C98 51 100 24 86 24M112 51H86M112 51C98 51 100 78 86 78" stroke="#e5484d" stroke-width="2.2" fill="none"/><rect x="56" y="18" width="30" height="12" rx="4" fill="#e5484d"/><rect x="56" y="45" width="30" height="12" rx="4" fill="#30a46c"/><rect x="56" y="72" width="30" height="12" rx="4" fill="#0090ff"/><path d="M56 24H44M56 78H44" stroke="#0090ff" stroke-width="1.6"/><rect x="18" y="19" width="26" height="10" rx="3" fill="none" stroke="#e5484d" stroke-width="1.4"/><rect x="18" y="73" width="26" height="10" rx="3" fill="none" stroke="#0090ff" stroke-width="1.4"/>',
  balanced: '<rect x="62" y="44" width="36" height="14" rx="5" style="fill:var(--root)"/><path d="M98 51C110 51 108 36 118 36M98 51C110 51 108 66 118 66M62 51C50 51 52 36 42 36M62 51C50 51 52 66 42 66M80 44V26M80 58V76" stroke="#6e56cf" stroke-width="2" fill="none"/><rect x="118" y="30" width="28" height="11" rx="4" fill="#e5484d"/><rect x="118" y="61" width="28" height="11" rx="4" fill="#f76b15"/><rect x="14" y="30" width="28" height="11" rx="4" fill="#30a46c"/><rect x="14" y="61" width="28" height="11" rx="4" fill="#0090ff"/><rect x="66" y="14" width="28" height="11" rx="4" fill="#6e56cf"/><rect x="66" y="76" width="28" height="11" rx="4" fill="#d6409f"/>',
  down: '<rect x="62" y="12" width="36" height="14" rx="5" style="fill:var(--root)"/><path d="M80 26C80 38 34 34 34 48M80 26V48M80 26C80 38 126 34 126 48" stroke="#6e56cf" stroke-width="2" fill="none"/><rect x="20" y="48" width="28" height="12" rx="4" fill="#e5484d"/><rect x="66" y="48" width="28" height="12" rx="4" fill="#30a46c"/><rect x="112" y="48" width="28" height="12" rx="4" fill="#0090ff"/><path d="M34 60C34 70 24 68 24 76M34 60C34 70 44 68 44 76M126 60V76" stroke="#8b8d98" stroke-width="1.4" fill="none"/><rect x="14" y="76" width="20" height="9" rx="3" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="36" y="76" width="20" height="9" rx="3" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="116" y="76" width="20" height="9" rx="3" fill="none" stroke="#0090ff" stroke-width="1.3"/>',
  org: '<rect x="62" y="12" width="36" height="14" rx="2" style="fill:var(--root)"/><path d="M80 26V36H34V48M80 36V48M80 36H126V48" stroke="#8b8d98" stroke-width="1.6" fill="none"/><rect x="20" y="48" width="28" height="12" rx="2" fill="#e5484d"/><rect x="66" y="48" width="28" height="12" rx="2" fill="#30a46c"/><rect x="112" y="48" width="28" height="12" rx="2" fill="#0090ff"/><path d="M34 60V68H24V76M34 68H44V76M126 60V76" stroke="#8b8d98" stroke-width="1.4" fill="none"/><rect x="14" y="76" width="20" height="9" rx="2" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="36" y="76" width="20" height="9" rx="2" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="116" y="76" width="20" height="9" rx="2" fill="none" stroke="#0090ff" stroke-width="1.3"/>'
};
const tplCard = (id, name, sub) => `<button class="tcard" data-tpl="${id}" title="${sub}"><span class="tv"><svg viewBox="0 0 160 100">${TPLSVG[id]}</svg></span><b>${name}</b></button>`;
// Màn hình đầu: 4 mẫu hay dùng. Bố cục Tổ chức vẫn chọn được trong menu ⋯ của sơ đồ
$('#tpl').innerHTML = LAYS.filter(l => l[0] !== 'org').map(l => tplCard(l[0], l[1], l[2])).join('');
let fsel = 'all';
const fname = id => store.folders.find(f => f.id === id)?.name;
const norm = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();
const mTitle = m => m.root.text.split('\n')[0];
const fmtT = t => { if (!t) return 'Mẫu'; const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? 'Hôm nay ' + d.toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'}) : d.toLocaleDateString('vi-VN'); };
/* Mỗi sơ đồ luôn nằm trong một thư mục. Lần đầu tạo sẵn 3 thư mục. */
function initFolders() {
  if (!store.fInit) {
    for (const nm of ['Cá nhân', 'Công việc', 'Khác']) if (!store.folders.some(f => norm(f.name) === norm(nm))) store.folders.push({id: rid(), name: nm});
    store.fInit = 1;
  }
  if (!store.folders.length) store.folders.push({id: rid(), name: 'Khác'});
  for (const m of Object.values(store.maps)) if (!fname(m.folder)) m.folder = fallbackFolder();
  if (!fname(store.target)) store.target = store.folders[0].id;
  saveLocal();
}
const fallbackFolder = skip => (store.folders.find(f => f.id !== skip && norm(f.name) === 'khac') || store.folders.find(f => f.id !== skip)).id;
initFolders();
// Ảnh thu nhỏ của chính sơ đồ, nhớ lại theo lần sửa cuối
const thumbC = new Map();
function thumb(m) {
  const k = m.id + ':' + m.updated + ':' + m.layout; if (thumbC.has(k)) return thumbC.get(k);
  let out = '';
  try {
    const r = build(m), B = {...r.B};
    const sb = shapeBoxes(m, r.L, {}); for (const b of Object.values(sb)) { B.x0 = Math.min(B.x0, b.x); B.y0 = Math.min(B.y0, b.y); B.x1 = Math.max(B.x1, b.x + b.w); B.y1 = Math.max(B.y1, b.y + b.h); }
    const pd = 30, w = B.x1 - B.x0 + pd * 2, h = B.y1 - B.y0 + pd * 2;
    out = `<svg viewBox="${B.x0 - pd} ${B.y0 - pd} ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${toSVG(scene(m, r.L, {}), {})}</svg>`;
  } catch (x) {}
  if (thumbC.size > 200) thumbC.clear();
  thumbC.set(k, out); return out;
}
function mapCard(m, hit, showF) {
  const meta = hit ? '<span class="hit">Có ý: ' + esc(hit.slice(0, 40)) + '</span>' : `${count(m.root)} ý · ${fmtT(m.updated)}`;
  return `<div class="mcard${m.pin ? ' pin' : ''}"><button class="mth" data-open="${m.id}" tabindex="-1" aria-hidden="true">${thumb(m)}</button><div class="mmeta"><button class="mt" data-open="${m.id}"><b>${m.pin ? '<span class="pin">Ghim</span>' : ''}${esc(mTitle(m))}</b><small>${showF ? esc(fname(m.folder)) + ' · ' : ''}${meta}</small></button><button class="ib" data-act="${m.id}" aria-label="Thao tác với sơ đồ"><svg class="i" viewBox="0 0 24 24" style="stroke-width:3"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button></div></div>`;
}
function mapRow(m, hit, showF) {
  const meta = hit ? '<span class="hit">Có ý: ' + esc(hit.slice(0, 40)) + '</span>' : `${count(m.root)} ý · ${fmtT(m.updated)}`;
  return `<div class="mrow${m.id === map.id && !ro ? ' on' : ''}"><button class="row" data-open="${m.id}"><span class="t"><b>${m.pin ? '<span class="pin">Ghim</span>' : ''}${esc(mTitle(m))}</b><small>${showF ? '<span class="fn">' + esc(fname(m.folder)) + '</span> · ' : ''}<span class="lay">${LAYN[m.layout]}</span> · ${meta}</small></span></button><button class="ib" data-act="${m.id}" aria-label="Thao tác với sơ đồ"><svg class="i" viewBox="0 0 24 24" style="stroke-width:3"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button></div>`;
}
function searchMaps(ms, q, hits) {
  return ms.filter(m => { if (norm(mTitle(m)).includes(q)) return true; let h = null; walk(m.root, n => { if (!h && (norm(n.text).includes(q) || (n.note && norm(n.note).includes(q)))) h = n.text; }); if (h) hits[m.id] = h; return !!h; });
}
function drawHome() {
  if (!fname(store.target)) store.target = store.folders[0].id;
  bkBanner();
  const all = Object.values(store.maps), cnt = f => all.filter(m => m.folder === f).length, cur = store.target;
  $('#target').innerHTML = store.folders.map(f => `<button data-t="${f.id}" class="${cur === f.id ? 'on' : ''}">${esc(f.name)}<small>${cnt(f.id)}</small></button>`).join('') + '<button data-t="add" class="add" aria-label="Thêm thư mục">+ Thư mục</button>';
  $('#saveTo').innerHTML = 'Lưu vào thư mục <b>' + esc(fname(cur)) + '</b>';
  const q = norm($('#hq').value.trim()), hits = {};
  let ms;
  if (q) { ms = searchMaps(all, q, hits); $('#hfT').textContent = 'Kết quả tìm kiếm'; $('#hfN').textContent = ms.length + ' sơ đồ'; $('#ftabs').hidden = true; }
  else { ms = all.filter(m => m.folder === cur); $('#hfT').textContent = 'Sơ đồ của bạn'; $('#hfN').textContent = ''; $('#ftabs').hidden = false; }
  ms.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.updated - a.updated);
  $('#recent').innerHTML = ms.length ? ms.map(m => mapCard(m, hits[m.id], !!q)).join('') : `<p class="empty">${q ? 'Không tìm thấy sơ đồ nào' : 'Thư mục này chưa có sơ đồ. Chọn một mẫu để tạo sơ đồ đầu tiên.'}</p>`;
}
function drawDrawer() {
  if (fsel !== 'all' && !fname(fsel)) fsel = 'all';
  const all = Object.values(store.maps), cnt = f => all.filter(m => m.folder === f).length;
  $('#chips').innerHTML = [`<button data-f="all" class="${fsel === 'all' ? 'on' : ''}">Tất cả · ${all.length}</button>`,
    ...store.folders.map(f => `<button data-f="${f.id}" class="${fsel === f.id ? 'on' : ''}">${esc(f.name)} · ${cnt(f.id)}</button>`),
    '<button data-f="add" class="add">+ Thư mục</button>'].join('');
  $('#fbar').hidden = !fname(fsel); if (fname(fsel)) $('#fname').textContent = 'Thư mục: ' + fname(fsel);
  $('#fDel').disabled = store.folders.length < 2;
  const q = norm($('#q').value.trim()), hits = {};
  let ms = all.filter(m => fsel === 'all' || m.folder === fsel);
  if (q) ms = searchMaps(ms, q, hits);
  ms.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.updated - a.updated);
  $('#mlist').innerHTML = ms.length ? ms.map(m => mapRow(m, hits[m.id], fsel === 'all')).join('') : `<p class="empty">${q ? 'Không tìm thấy sơ đồ nào' : 'Thư mục này chưa có sơ đồ'}</p>`;
}
const redraw = () => { if (!$('#home').hidden) drawHome(); if (!$('#drawer').hidden) drawDrawer(); };
function showHome() { if (window.MMUP && MMUP.waiting) return location.reload(); if (ed) endEdit(); closeSheet(); closeDrawer(); drawHome(); $('#home').hidden = false; $('#home').scrollTop = 0; }
function openDrawer() { if (ed) endEdit(); drawDrawer(); $('#drawer').hidden = false; }
function closeDrawer() { $('#drawer').hidden = true; }
function openMap(id) {
  if (ed) endEdit();
  closeDrawer();
  if (/^#[vm]=/.test(location.hash)) history.replaceState(null, '', location.pathname);
  map = migrate(store.maps[id]); store.cur = id; saveLocal(); ro = false;
  sel = map.root.id; ssel = null; hist = []; fut = []; drawOn = false; tool = 'select'; polyDraft = null;
  $('#home').hidden = true; loadImgs(map).then(() => render());
  setView(view); fit();
}
function blankMap(layout, text = 'Chủ đề chính') { return {id: rid(), root: N(text), layout, shapes: [], updated: Date.now()}; }
function addMap(m) { migrate(m); if (!fname(m.folder)) m.folder = fname(store.target) ? store.target : fallbackFolder(); store.maps[m.id] = m; m.updated = Date.now(); saveLocal(); openMap(m.id); }
const tplClick = e => { const b = e.target.closest('[data-tpl]'); if (!b) return; const m = blankMap(b.dataset.tpl); addMap(m); setView('map'); fit(); edit(m.root.id, true); toast('Đã tạo trong thư mục ' + fname(m.folder)); };
$('#tpl').addEventListener('click', tplClick);
$('#bHome').addEventListener('click', openDrawer);
$('#hMenu').addEventListener('click', openDrawer);
$('#hq').addEventListener('input', drawHome);
$('#hImp2').addEventListener('click', () => $('#hImp').click());
$('#hBackup').addEventListener('click', () => openBackup());
$('#hfAct').addEventListener('click', () => folderMenu(store.target));
function folderMenu(id) {
  const f = store.folders.find(x => x.id === id); if (!f) return;
  sheet('Thư mục “' + f.name + '”', `<button class="row" data-a="ren"><span class="t">Đổi tên thư mục</span></button><button class="row dng" data-a="del"${store.folders.length < 2 ? ' disabled' : ''}><span class="t">Xóa thư mục</span><small>Sơ đồ bên trong được giữ lại, chuyển sang thư mục khác</small></button>`, a => {
    closeSheet();
    if (a === 'ren') ask('Đổi tên thư mục', f.name, v => { f.name = v.slice(0, 60); saveLocal(); redraw(); });
    if (a === 'del') delFolder(f);
  });
}
function delFolder(f) {
  if (!f || store.folders.length < 2) return;
  const n = Object.values(store.maps).filter(m => m.folder === f.id).length, to = fallbackFolder(f.id);
  confirmBox('Xóa thư mục “' + f.name + '”?', n ? n + ' sơ đồ bên trong vẫn được giữ, chuyển sang thư mục “' + fname(to) + '”.' : 'Thư mục đang trống.', 'Xóa thư mục', () => {
    store.folders = store.folders.filter(x => x.id !== f.id); Object.values(store.maps).forEach(m => { if (m.folder === f.id) m.folder = to; });
    if (fsel === f.id) fsel = 'all'; if (store.target === f.id) store.target = to; saveLocal(); redraw();
  });
}
$('#dClose').addEventListener('click', closeDrawer);
$('#dScrim').addEventListener('click', closeDrawer);
$('#dNew').addEventListener('click', () => { if (fname(fsel)) store.target = fsel; saveLocal(); showHome(); });
$('#dBackup').addEventListener('click', () => { closeDrawer(); openBackup(); });
$('#q').addEventListener('input', drawDrawer);
const newFolder = then => ask('Thư mục mới', '', v => { const n = {id: rid(), name: v.slice(0, 60)}; store.folders.push(n); saveLocal(); then(n.id); }, 'Ví dụ: Tên người hoặc dự án');
$('#target').addEventListener('click', e => {
  const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return;
  if (t === 'add') return newFolder(id => { store.target = id; saveLocal(); drawHome(); });
  store.target = t; $('#hq').value = ''; saveLocal(); drawHome();
});
$('#chips').addEventListener('click', e => {
  const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return;
  if (f === 'add') return newFolder(id => { fsel = id; drawDrawer(); });
  fsel = f; if (fname(f)) { store.target = f; saveLocal(); } drawDrawer();
});
$('#fRen').addEventListener('click', () => { const f = store.folders.find(x => x.id === fsel); if (f) ask('Đổi tên thư mục', f.name, v => { f.name = v.slice(0, 60); saveLocal(); redraw(); }); });
$('#fDel').addEventListener('click', () => delFolder(store.folders.find(x => x.id === fsel)));
const listClick = e => {
  const o = e.target.closest('[data-open]'), a = e.target.closest('[data-act]');
  if (o) openMap(o.dataset.open);
  if (a) mapActions(a.dataset.act);
};
$('#mlist').addEventListener('click', listClick);
$('#recent').addEventListener('click', listClick);
function mapActions(id) {
  const m = store.maps[id]; if (!m) return;
  sheet(mTitle(m), `<button class="row" data-a="open"><span class="t">Mở sơ đồ</span></button><button class="row" data-a="ren"><span class="t">Đổi tên</span></button>
    <button class="row" data-a="pin"><span class="t">${m.pin ? 'Bỏ ghim' : 'Ghim lên đầu'}</span></button><button class="row" data-a="move"><span class="t">Chuyển sang thư mục khác<small>Đang ở: ${esc(fname(m.folder))}</small></span></button>
    <button class="row" data-a="dup"><span class="t">Nhân bản sơ đồ</span></button><button class="row dng" data-a="del"><span class="t">Xóa sơ đồ</span></button>`, a => {
    if (a === 'open') { closeSheet(); openMap(id); }
    if (a === 'ren') ask('Đổi tên sơ đồ', mTitle(m), v => { m.root.text = v; m.updated = Date.now(); delete m.sample; saveLocal(); redraw(); if (m === map) render(); });
    if (a === 'pin') { if (m.pin) delete m.pin; else m.pin = true; saveLocal(); closeSheet(); redraw(); }
    if (a === 'dup') { const c = deep(m); c.id = rid(); delete c.pin; delete c.sample; walk(c.root, n => { n.id = rid(); }); c.root.text = mTitle(m) + ' (bản sao)'; c.updated = Date.now(); store.maps[c.id] = c; saveLocal(); closeSheet(); redraw(); toast('Đã nhân bản'); }
    if (a === 'move') {
      sheet('Chuyển “' + mTitle(m).slice(0, 40) + '” sang', store.folders.map(f => `<button class="row${m.folder === f.id ? ' on' : ''}" data-a="to:${f.id}"><span class="t">${esc(f.name)}${m.folder === f.id ? '<small>Đang ở đây</small>' : ''}</span></button>`).join('') + '<button class="row" data-a="new"><span class="t"><b>+ Thư mục mới</b></span></button>', b => {
        const put = fid => { m.folder = fid; saveLocal(); closeSheet(); redraw(); toast('Đã chuyển sang ' + fname(fid)); };
        if (b === 'new') newFolder(put);
        else put(b.slice(3));
      });
    }
    if (a === 'del') confirmBox('Xóa sơ đồ này?', '“' + mTitle(m) + '” sẽ chuyển vào Thùng rác. Trong 30 ngày vẫn khôi phục được.', 'Xóa', () => {
      toTrash(m); delete store.maps[m.id];
      if (!Object.keys(store.maps).length) { const b = blankMap('right'); b.folder = m.folder; store.maps[b.id] = b; }
      if (m.id === map.id) { map = migrate(store.maps[newest()]); store.cur = map.id; sel = map.root.id; hist = []; fut = []; render(); fit(); }
      saveLocal(); redraw();
    });
  });
}
$('#hImp').addEventListener('click', () => {
  sheet('Tạo sơ đồ từ dàn ý', `<textarea class="big" id="impTa" placeholder="Chủ đề chính&#10;- Ý lớn 1&#10;  - Ý nhỏ&#10;- Ý lớn 2"></textarea><p class="hint">Mỗi dòng là một ý. Thụt đầu dòng hoặc dùng #, - để tạo cấp con.</p><h3>Mẫu bố cục</h3>${opt('lay', LAYS.map(l => [l[0], l[1]]), 'balanced')}<div class="btns"><button class="b pri" data-a="ok">Tạo sơ đồ</button><button class="b" data-close>Hủy</button></div>`, (a, b) => {
    if (a.startsWith('lay:')) { $$('#shB [data-a^="lay:"]').forEach(x => x.classList.toggle('on', x === b)); return; }
    if (a !== 'ok') return;
    const r = parseOutline($('#impTa').value); if (!r) return toast('Chưa có nội dung để tạo sơ đồ');
    const lay = ($('#shB [data-a^="lay:"].on')?.dataset.a || 'lay:balanced').slice(4);
    closeSheet(); const m = {id: rid(), root: r, layout: lay, shapes: [], updated: Date.now()};
    if (lay === 'balanced') { map = m; r.children.forEach(k => { k.side = chooseSide(); }); }
    addMap(m); toast('Đã tạo sơ đồ ' + (count(r) + 1) + ' ý');
  });
  setTimeout(() => $('#impTa').focus(), 60);
});
function parseOutline(txt) {
  const top = N(''), st = [{i: -1e9, n: top}];
  for (let raw of String(txt).replace(/\r/g, '').split('\n')) {
    if (!raw.trim()) continue;
    raw = raw.replace(/\t/g, '    ');
    let ind = raw.match(/^ */)[0].length, t = raw.trim(); const h = t.match(/^(#{1,6})\s+/);
    if (h) { ind = -1000 + h[1].length * 10; t = t.slice(h[0].length); }
    else t = t.replace(/^([-*+•–]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, '');
    t = t.replace(/\*\*(.+?)\*\*/g, '$1').trim(); if (!t) continue;
    while (st[st.length - 1].i >= ind) st.pop();
    const c = N(t.slice(0, 300)); st[st.length - 1].n.children.push(c); st.push({i: ind, n: c});
  }
  if (!top.children.length) return null;
  return top.children.length === 1 ? top.children[0] : N('Sơ đồ nhập', top.children);
}
function outline(n, d = 0) {
  const line = d === 0 ? '# ' + n.text.replace(/\n/g, ' ') : '  '.repeat(d - 1) + '- ' + (map.check && n.done ? '[x] ' : map.check ? '[ ] ' : '') + n.text.replace(/\n/g, ' ');
  const extra = [n.note ? '> ' + n.note.replace(/\n/g, ' ') : '', n.link ? '<' + n.link + '>' : ''].filter(Boolean).map(x => (d === 0 ? '' : '  '.repeat(d)) + x);
  return [line, ...extra, ...n.children.map(c => outline(c, d + 1)), ...(n.sums || []).map(s => '  '.repeat(Math.max(0, d)) + '- (Tổng kết) ' + s.node.text)].join('\n');
}

/* ================= Menu, sao lưu ================= */
$('#bMenu').addEventListener('click', () => {
  if (ro) return sheet('Sơ đồ chia sẻ', `<button class="row" data-a="copy"><span class="t">Sao chép dàn ý</span></button><button class="row" data-a="exp"><span class="t">Xuất PDF hoặc PNG</span></button>`, a => menuAct(a));
  sheet('Sơ đồ này', `<h3>Mẫu bố cục</h3><div class="tpl" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">${LAYS.map(l => tplCard(l[0], l[1], '', map.layout === l[0]).replace('data-tpl', 'data-a="lay" data-l')).join('')}</div>
    <h3>Thao tác</h3>
    <button class="row" data-a="expand"><span class="t">Mở rộng tất cả nhánh</span></button>
    <button class="row" data-a="collapse"><span class="t">Thu gọn về cấp 1</span></button>
    <button class="row" data-a="copy"><span class="t">Sao chép dàn ý<small>Dán vào Zalo, Word, email…</small></span></button>
    <button class="row" data-a="exp"><span class="t">Xuất PDF hoặc PNG</span></button>
    <button class="row" data-a="md"><span class="t">Xuất dàn ý Markdown</span></button>
    <button class="row" data-a="bkmenu"><span class="t">Sao lưu và khôi phục<small>Sao lưu ra file, bản tự lưu, thùng rác</small></span></button>
    <label class="row" for="file"><span class="t">Mở file sao lưu hoặc dàn ý<small>.json, .md, .txt</small></span></label>
    <p class="hint">Máy tính: Tab = ý con, Enter = ý cùng cấp phía sau, Shift+Enter = phía trước, F2 = sửa, Delete = xóa, mũi tên để di chuyển, Ctrl+Z hoàn tác.</p>`, (a, b) => menuAct(a, b));
});
async function menuAct(a, b) {
  if (a === 'lay') { setLayout(b.dataset.l); closeSheet(); return; }
  if (a === 'expand' || a === 'collapse') { snap(); walk(map.root, (n, p, d) => { if (a === 'expand') delete n.collapsed; else if (d >= 1 && n.children.length) n.collapsed = true; }); commit(); closeSheet(); fit(); return; }
  if (a === 'copy') { try { await navigator.clipboard.writeText(outline(map.root)); toast('Đã sao chép dàn ý'); } catch (x) { toast('Trình duyệt chặn sao chép'); } closeSheet(); return; }
  if (a === 'exp') { closeSheet(); window.MMX.openExport(); return; }
  if (a === 'md') { saveFile({filename: fileName() + '.md', data: new Blob([outline(map.root)], {type: 'text/markdown'})}); return; }
  if (a === 'backup') return backupNow();
  if (a === 'bkmenu') return openBackup();
}
const fileName = (m = map) => (mTitle(m).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'so-do').slice(0, 50);
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const t = await f.text(); closeSheet();
  try {
    const j = JSON.parse(t);
    const r = await mergeBackup(j, j.at || f.lastModified || Date.now());
    if (!r.n && r.same) { redraw(); return toast('Các sơ đồ trong file đều đã có sẵn'); }
    if (!r.n) throw 0;
    openMap(r.last); toast('Đã mở ' + r.n + ' sơ đồ' + (r.copies ? ', trong đó ' + r.copies + ' bản riêng có ghi ngày sao lưu' : ''));
  } catch (x) {
    const r = parseOutline(t); if (!r) return toast('Không đọc được file này');
    const m = blankMap('balanced'); m.root = r; map = m; r.children.forEach(k => { k.side = chooseSide(); }); addMap(m); toast('Đã tạo sơ đồ từ dàn ý');
  }
});

/* ================= Lưu file (Chia sẻ của iPhone) ================= */
let ready = null;
async function saveFile(f, done) {
  const file = new File([f.data], f.filename, {type: f.data.type || 'application/octet-stream'});
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file]}); closeSheet(); done && done(); return; }
    catch (e) {
      if (e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') {
        ready = file;
        sheet('Tệp đã sẵn sàng', `<p class="hint" style="font-size:15px">${esc(f.filename)}</p><div class="btns"><button class="b pri" data-a="go">Lưu hoặc chia sẻ</button><button class="b" data-close>Đóng</button></div>`, async a => { if (a === 'go') { try { await navigator.share({files: [ready]}); done && done(); } catch (x) {} closeSheet(); } });
        return;
      }
    }
  }
  const u = URL.createObjectURL(file), a = document.createElement('a');
  a.href = u; a.download = f.filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 8000); closeSheet(); done && done();
}

/* ================= Chép link (chỉ xem) ================= */
const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const ub64 = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
// Link gọn: mã ô và mã hình đổi thành số ngắn, ô viết dạng mảng [mã, chữ, thuộc tính, con]
function compactMap(m) {
  const ids = new Map(); let k = 0; const nid = id => { if (!ids.has(id)) ids.set(id, (k++).toString(36)); return ids.get(id); };
  walk(m.root, n => nid(n.id)); for (const s of m.shapes || []) nid(s.id);
  const cn = n => { const {id, text, children, img, files, ...rest} = n; const o = [ids.get(id), text]; const has = Object.keys(rest).length; if (has || children.length) o.push(has ? rest : 0); if (children.length) o.push(children.map(cn)); return o; };
  const p = {r: cn(m.root), l: m.layout}; if (m.shapes && m.shapes.length) p.s = m.shapes; if (m.check) p.c = 1;
  return JSON.stringify(p).replace(/"([a-z0-9]{6,12})"/g, (x, id) => ids.has(id) ? '"' + ids.get(id) + '"' : x);
}
const unNode = a => { const n = {id: a[0], text: a[1], children: (a[3] || []).map(unNode)}; if (a[2]) Object.assign(n, a[2]); return n; };
async function packMap(m) {
  const enc = new TextEncoder().encode(compactMap(m));
  if (window.CompressionStream) { const cs = new Blob([enc]).stream().pipeThrough(new CompressionStream('deflate-raw')); return 'y' + b64u(new Uint8Array(await new Response(cs).arrayBuffer())); }
  return 'x' + b64u(enc);
}
async function unpack(s) {
  const k = s[0], u = ub64(s.slice(1));
  const bytes = k === 'z' || k === 'y' ? new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : u;
  const j = JSON.parse(new TextDecoder().decode(bytes));
  if (Array.isArray(j.r)) j.r = unNode(j.r);
  return migrate({id: 'shared', root: j.r, layout: j.l || 'balanced', shapes: j.s || [], check: !!j.c, updated: 0});
}
// Link ngắn: gửi link đầy đủ cho dịch vụ rút gọn is.gd (dự phòng v.gd). Lỗi hoặc mất mạng thì dùng link đầy đủ
function jsonp(url, ms = 7000) {
  return new Promise((res, rej) => {
    const cb = 'mmcb' + rid(), sc = document.createElement('script');
    const fin = () => { clearTimeout(t); delete window[cb]; sc.remove(); };
    const t = setTimeout(() => { fin(); rej(new Error('timeout')); }, ms);
    window[cb] = d => { fin(); res(d); }; sc.onerror = () => { fin(); rej(new Error('net')); };
    sc.src = url + '&callback=' + cb; document.head.appendChild(sc);
  });
}
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + s.length.toString(36); };
async function shorten(link) {
  const key = hashStr(link), c = store.short || {};
  if (c[key]) return c[key];
  if (navigator.onLine === false) return null;
  let u = null;
  const q = encodeURIComponent(link);
  if (link.length < 4900) for (const h of ['is.gd', 'v.gd']) {
    try { const d = await jsonp(`https://${h}/create.php?format=json&logstats=0&url=${q}`); if (d && d.shorturl) { u = d.shorturl; break; } } catch (x) {}
  }
  if (u) {
    const ks = Object.keys(c); if (ks.length > 40) delete c[ks[0]];
    c[key] = u; store.short = c; saveLocal();
  }
  return u;
}
$('#bShare').addEventListener('click', async () => {
  const full = location.origin + location.pathname + '#v=' + await packMap(map);
  let link = full;
  const hasImg = (() => { let x = false; walk(map.root, n => { if (n.img || (n.files && n.files.length)) x = true; }); return x; })();
  const box = sheet('Link chỉ xem', `<p class="hint" style="margin-top:0">Ai có link này đều mở xem được sơ đồ, không sửa được.${hasImg ? ' Ảnh và tệp đính kèm không đi kèm link.' : ''}</p><div class="linkbox" id="lnk">Đang tạo link ngắn…</div><div class="btns"><button class="b pri" data-a="copy" disabled>Sao chép link</button>${navigator.share ? '<button class="b" data-a="share" disabled>Chia sẻ…</button>' : ''}<button class="b" data-close>Đóng</button></div><p class="hint" id="lnkH"></p>`, async a => {
    if (a === 'copy') { try { await navigator.clipboard.writeText(link); toast('Đã sao chép link'); closeSheet(); } catch (x) { toast('Trình duyệt chặn sao chép, hãy dùng Chia sẻ'); } }
    if (a === 'share') { try { await navigator.share({title: mTitle(map), url: link}); closeSheet(); } catch (x) {} }
  });
  const u = await shorten(full);
  if (!box.querySelector('#lnk')) return;   // đã đóng
  if (u) link = u;
  const lb = box.querySelector('#lnk'); lb.title = link; lb.textContent = u ? u.replace(/^https?:\/\//, '') : full.replace(/^https?:\/\//, '').slice(0, 70) + '…';
  if (!u) box.querySelector('#lnkH').textContent = navigator.onLine === false ? 'Đang mất mạng nên dùng link đầy đủ. Link này vẫn mở xem được bình thường.' : 'Chưa tạo được link ngắn nên dùng link đầy đủ. Link này vẫn mở xem được bình thường.';
  box.querySelectorAll('[data-a]').forEach(b => b.disabled = false);
});
let homeMap = null;
async function openShared() {
  const h = location.hash, file = /^#m=([a-z0-9-]+)$/.exec(h); if (!file && !h.startsWith('#v=')) return false;
  try {
    // #m=ten: sơ đồ soạn sẵn dạng dàn ý trong thư mục so-do/ của kho này. #v=...: sơ đồ nằm trọn trong link.
    let m;
    if (file) {
      const res = await fetch('so-do/' + file[1] + '.md', {cache: 'no-store'}); if (!res.ok) throw 0;
      m = {id: 'shared', root: parseOutline(await res.text()), layout: 'balanced', shapes: [], updated: 0};
    } else m = await unpack(h.slice(3));
    homeMap = map; map = m;
    if (file) { const w = {R: 0, L: 0}; m.root.children.forEach(k => { k.side = w.L < w.R ? 'L' : 'R'; w[k.side] += count(k) + 1; }); } ro = true; sel = m.root.id; ssel = null; hist = []; fut = []; drawOn = false;
    $('#home').hidden = true; view = 'map'; listEl.hidden = true; svg.style.visibility = ''; render(); fit(); return true;
  } catch (x) { toast('Link chia sẻ bị hỏng hoặc không đầy đủ'); history.replaceState(null, '', location.pathname); return false; }
}
function leaveShared() { history.replaceState(null, '', location.pathname); ro = false; map = homeMap || store.maps[store.cur]; sel = map.root.id; showHome(); }
$('#bnSave').addEventListener('click', () => {
  const m = deep(map); m.id = rid(); m.updated = Date.now(); m.folder = fname(store.target) ? store.target : fallbackFolder(); history.replaceState(null, '', location.pathname); ro = false;
  store.maps[m.id] = m; saveLocal(); openMap(m.id); toast('Đã lưu vào sơ đồ của bạn');
});
$('#bnClose').addEventListener('click', leaveShared);
addEventListener('hashchange', () => { if (/^#[vm]=/.test(location.hash)) openShared(); });

/* ================= Sao lưu ================= */
const p2 = n => String(n).padStart(2, '0');
const stamp = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`; };
const viTime = t => { const d = new Date(t); return `${p2(d.getHours())}:${p2(d.getMinutes())} ngày ${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; };
const viTag = t => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const userMaps = () => Object.values(store.maps).filter(m => !m.sample);
const dataHash = () => hashStr(JSON.stringify([store.folders, userMaps()]));
const DAY = 864e5;
if (!store.firstUse) { store.firstUse = Date.now(); saveLocal(); }
async function backupBlob(t) {
  const ms = userMaps(), assets = {};
  for (const m of ms) walk(m.root, n => { if (n.img) assets['a:' + n.img.id] = 1; (n.files || []).forEach(f => { assets['f:' + f.id] = 1; }); });
  for (const k of Object.keys(assets)) { const v = await idb.get(k).catch(() => null); if (!v) { delete assets[k]; continue; } assets[k] = typeof v === 'string' ? v : await fileToDataURL(v); }
  return new Blob([JSON.stringify({app: 'mindmap', v: 3, at: t, folders: store.folders, maps: ms, assets})], {type: 'application/json'});
}
function markBackup(t, h) { store.lastBk = t; store.lastBkHash = h; delete store.bkSnooze; saveLocal(); redraw(); }
// Sao lưu ra file: mỗi lần một tên riêng có ngày giờ, không đè file cũ
async function backupNow() {
  const t = Date.now(), h = dataHash();
  saveFile({filename: 'so-do-tu-duy-sao-luu-' + stamp(t) + '.json', data: await backupBlob(t)}, () => { markBackup(t, h); toast('Đã sao lưu'); });
}
const contentKey = m => hashStr(JSON.stringify([m.root, m.shapes || [], m.layout || '']));
// Gộp bản sao lưu vào máy. Sơ đồ trùng mà khác nội dung thì thêm thành bản riêng có ghi ngày, không đè
async function mergeBackup(j, at) {
  const list = Array.isArray(j) ? j : j.maps || (j.root ? [j] : []);
  if (!list.length) return {n: 0, same: 0};
  await autoSnap();   // giữ lại hiện trạng trước khi gộp
  if (Array.isArray(j.folders)) for (const fo of j.folders) if (fo && fo.id && fo.name && !fname(fo.id)) store.folders.push({id: String(fo.id), name: String(fo.name).slice(0, 60)});
  if (j.assets) for (const [k, v] of Object.entries(j.assets)) { if (typeof v !== 'string' || !/^data:/.test(v)) continue; if (k.startsWith('a:')) await idb.put(k, v); else if (k.startsWith('f:')) { const blob = await (await fetch(v)).blob().catch(() => null); if (blob) await idb.put(k, blob); } }
  const have = new Set(Object.values(store.maps).map(contentKey));
  let n = 0, same = 0, copies = 0, last = null;
  for (const m of list) if (m && m.root && m.root.text != null) {
    const ck = contentKey(m), old = m.id && store.maps[m.id];
    if (have.has(ck)) { same++; continue; }
    let id = m.id || rid(), root = m.root;
    if (old) {
      root = deep(m.root); root.text = String(root.text || 'Sơ đồ') + ' · bản ' + viTag(at);
      if (have.has(contentKey({root, shapes: m.shapes, layout: m.layout}))) { same++; continue; }
      id = rid(); copies++;
    }
    const nm = migrate({id, root, layout: m.layout, shapes: m.shapes, check: m.check, updated: m.updated || Date.now()});
    nm.folder = fname(String(m.folder)) ? String(m.folder) : fallbackFolder(); if (m.pin) nm.pin = true;
    store.maps[id] = nm; have.add(contentKey(nm)); n++; last = id;
  }
  saveLocal();
  return {n, same, copies, last};
}

/* Bản tự lưu trong máy: mỗi lần thoát app, giữ 10 bản gần nhất và 1 bản mỗi ngày của 7 ngày trước */
let snapBusy = false;
async function autoSnap() {
  if (snapBusy || ro || !userMaps().length) return; snapBusy = true;
  try {
    const h = dataHash(); if (h === localStorage.getItem('mm.snapH')) return;
    const t = Date.now();
    await idb.put('snap:' + t, JSON.stringify({at: t, folders: store.folders, maps: userMaps()}));
    localStorage.setItem('mm.snapH', h);
    const ks = (await idb.keys()).filter(k => /^snap:/.test(k)).map(k => +k.slice(5)).sort((a, b) => b - a);
    const keep = new Set(ks.slice(0, 10)), days = new Set([...keep].map(k => new Date(k).toDateString()));
    for (const k of ks.slice(10)) { const d = new Date(k).toDateString(); if (!days.has(d) && days.size < 17) { days.add(d); keep.add(k); } }
    for (const k of ks) if (!keep.has(k)) await idb.del('snap:' + k);
  } catch (x) {} finally { snapBusy = false; }
}
async function listSnaps() { try { return (await idb.keys()).filter(k => /^snap:/.test(k)).map(k => +k.slice(5)).sort((a, b) => b - a); } catch (x) { return []; } }

/* Thùng rác: giữ 30 ngày */
function toTrash(m) { idb.put('trash:' + m.id, {at: Date.now(), map: deep(m)}).catch(() => {}); }
async function listTrash() {
  const out = [];
  try { for (const k of await idb.keys()) if (/^trash:/.test(k)) { const v = await idb.get(k); if (!v || Date.now() - v.at > 30 * DAY) { await idb.del(k); continue; } out.push({k, ...v}); } } catch (x) {}
  return out.sort((a, b) => b.at - a.at);
}

/* Máy tính (Chrome, Edge): tự ghi file sao lưu vào một thư mục đã chọn */
const canDir = 'showDirectoryPicker' in window && !coarse;
let bkDir = null, dirOk = false, dirLast = 0;
async function initDir() {
  if (!canDir) return;
  try { bkDir = await idb.get('cfg:bkdir') || null; } catch (x) {}
  if (bkDir) dirOk = (await bkDir.queryPermission({mode: 'readwrite'}).catch(() => 'denied')) === 'granted';
  redraw();
}
async function pickDir() {
  try {
    const d = await showDirectoryPicker({id: 'sodo-sao-luu', mode: 'readwrite', startIn: 'documents'});
    await idb.put('cfg:bkdir', d); bkDir = d; dirOk = true; store.dirName = d.name; delete store.dirHash; saveLocal();
    await dirBackup(true); toast('Đã bật tự sao lưu vào thư mục “' + d.name + '”'); openBackup();
  } catch (e) { if (e.name !== 'AbortError') toast('Không chọn được thư mục này, hãy chọn thư mục khác'); }
}
async function resumeDir() {
  if (!bkDir) return;
  dirOk = (await bkDir.requestPermission({mode: 'readwrite'}).catch(() => 'denied')) === 'granted';
  if (dirOk) { await dirBackup(true); toast('Đã tiếp tục tự sao lưu'); } redraw();
}
async function stopDir() { bkDir = null; dirOk = false; await idb.del('cfg:bkdir').catch(() => {}); delete store.dirName; delete store.dirAt; delete store.dirHash; saveLocal(); redraw(); }
let dirBusy = false;
async function dirBackup(force) {
  if (!bkDir || !dirOk || dirBusy || ro) return; dirBusy = true;
  try {
    const h = dataHash(); if (!force && h === store.dirHash) return;
    const t = Date.now(), fh = await bkDir.getFileHandle('so-do-tu-duy-tu-dong-' + stamp(t) + '.json', {create: true});
    const w = await fh.createWritable(); await w.write(await backupBlob(t)); await w.close();
    store.dirHash = h; store.dirAt = t; dirLast = t; markBackup(t, h);
    // giữ 30 file tự động mới nhất do app tạo, file khác trong thư mục không đụng tới
    const names = []; for await (const [nm, x] of bkDir.entries()) if (x.kind === 'file' && /^so-do-tu-duy-tu-dong-[\d_-]+\.json$/.test(nm)) names.push(nm);
    for (const nm of names.sort().reverse().slice(30)) await bkDir.removeEntry(nm).catch(() => {});
  } catch (x) { dirOk = false; redraw(); } finally { dirBusy = false; }
}
function onLeave(closing) {
  if (ed) endEdit();
  autoSnap();
  if (closing || Date.now() - dirLast > 2 * 6e4) dirBackup();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') onLeave(false); });
addEventListener('pagehide', () => onLeave(true));
setInterval(() => { autoSnap(); dirBackup(); }, 10 * 6e4);

/* Nhắc sao lưu ở màn hình đầu */
function bkBanner() {
  const el = $('#bk'); if (!el) return;
  let h = '';
  const now = Date.now(), changed = userMaps().length && dataHash() !== store.lastBkHash;
  if (bkDir && !dirOk) h = `<span>Tự sao lưu vào thư mục “${esc(store.dirName || '')}” đang tạm dừng.</span><button class="b pri" data-bk="resume">Tiếp tục</button>`;
  else if (!(bkDir && dirOk) && changed && !(store.bkSnooze > now)) {
    const since = store.lastBk || store.firstUse || now, d = Math.floor((now - since) / DAY);
    if (d >= 3) h = `<span>${store.lastBk ? 'Đã ' + d + ' ngày chưa sao lưu ra ngoài máy.' : 'Chưa có bản sao lưu nào ra ngoài máy.'} Nên cất một bản lên iCloud, Google Drive hoặc Zalo.</span><button class="b pri" data-bk="now">Sao lưu ngay</button><button class="b" data-bk="later">Để sau</button>`;
  }
  el.innerHTML = h; el.hidden = !h;
}
$('#bk').addEventListener('click', e => {
  const a = e.target.closest('[data-bk]')?.dataset.bk;
  if (a === 'now') backupNow(); if (a === 'resume') resumeDir();
  if (a === 'later') { store.bkSnooze = Date.now() + DAY; saveLocal(); bkBanner(); }
});

/* Bảng Sao lưu và khôi phục */
async function openBackup() {
  const sn = await listSnaps(), tr = await listTrash();
  const dir = !canDir ? '' : bkDir
    ? `<div class="bkd"><b>Tự sao lưu vào thư mục: ${dirOk ? 'đang bật' : 'tạm dừng'}</b><small>Thư mục “${esc(store.dirName || '')}”${store.dirAt ? ' · lần gần nhất ' + viTime(store.dirAt) : ''}. Mỗi lần rời app sẽ ghi thêm một file mới có ngày giờ, giữ 30 file gần nhất.</small><div class="btns">${dirOk ? '' : '<button class="b pri" data-a="dres">Tiếp tục</button>'}<button class="b" data-a="dpick">Đổi thư mục</button><button class="b" data-a="doff">Tắt</button></div></div>`
    : `<div class="bkd"><b>Tự sao lưu vào thư mục trên máy tính</b><small>Chọn một thư mục, tốt nhất là thư mục Google Drive hoặc OneDrive. Mỗi lần rời app, app tự ghi một file sao lưu mới vào đó, không cần bấm.</small><div class="btns"><button class="b" data-a="dpick">Chọn thư mục</button></div></div>`;
  sheet('Sao lưu và khôi phục', `<p class="hint" style="margin-top:0">${store.lastBk ? 'Lần sao lưu ra ngoài gần nhất: <b>' + viTime(store.lastBk) + '</b>.' : 'Chưa có bản sao lưu nào ra ngoài máy.'} Sơ đồ chỉ nằm trong trình duyệt của máy này, xóa dữ liệu trình duyệt là mất, nên hãy cất file sao lưu lên iCloud Drive, Google Drive hoặc Zalo.</p>
    <div class="btns"><button class="b pri" data-a="now">Sao lưu ra file ngay</button><label class="b" for="file">Mở file sao lưu</label></div>
    ${dir}
    <button class="row" data-a="snaps"><span class="t">Bản tự lưu trên máy (${sn.length})<small>Tự lưu mỗi lần thoát app. Lấy lại khi xóa nhầm hoặc sửa hỏng</small></span></button>
    <button class="row" data-a="trash"><span class="t">Thùng rác (${tr.length})<small>Sơ đồ đã xóa, giữ 30 ngày</small></span></button>`, a => {
    if (a === 'now') backupNow();
    if (a === 'dpick') pickDir(); if (a === 'doff') { stopDir(); openBackup(); } if (a === 'dres') resumeDir().then(openBackup);
    if (a === 'snaps') openSnaps(); if (a === 'trash') openTrash();
  });
}
async function openSnaps() {
  const sn = await listSnaps();
  sheet('Bản tự lưu trên máy', (sn.length ? sn.map(t => `<button class="row" data-a="s${t}"><span class="t">${viTime(t)}</span></button>`).join('') : '<p class="hint">Chưa có bản tự lưu nào. App tự lưu mỗi lần rời app sau khi có thay đổi.</p>') +
    `<p class="hint">Khôi phục sẽ không đè sơ đồ đang có: sơ đồ bị xóa sẽ quay lại, sơ đồ đã sửa khác đi thì có thêm một bản riêng ghi ngày giờ của bản tự lưu.</p><div class="btns"><button class="b" data-a="back">Quay lại</button></div>`, async a => {
    if (a === 'back') return openBackup();
    if (a[0] === 's') { const t = +a.slice(1); confirmBox('Khôi phục bản ' + viTag(t) + '?', 'Sơ đồ đang có vẫn giữ nguyên, không bị đè.', 'Khôi phục', async () => {
      let v = await idb.get('snap:' + t).catch(() => null); if (typeof v === 'string') v = JSON.parse(v); if (!v) return toast('Không đọc được bản này');
      const r = await mergeBackup(v, t); redraw();
      toast(r.n ? 'Đã khôi phục ' + r.n + ' sơ đồ' : 'Các sơ đồ trong bản này đều đã có sẵn');
    }, false); }
  });
}
async function openTrash() {
  const tr = await listTrash();
  sheet('Thùng rác', (tr.length ? tr.map(x => `<div class="trow"><span class="t">${esc(mTitle(x.map))}<small>Xóa lúc ${viTime(x.at)}</small></span><button class="b" data-a="r${x.k}">Khôi phục</button><button class="b dng" data-a="d${x.k}">Xóa hẳn</button></div>`).join('') : '<p class="hint">Thùng rác trống.</p>') +
    `<div class="btns"><button class="b" data-a="back">Quay lại</button>${tr.length ? '<button class="b dng" data-a="empty">Dọn sạch thùng rác</button>' : ''}</div>`, async a => {
    if (a === 'back') return openBackup();
    if (a === 'empty') return confirmBox('Dọn sạch thùng rác?', 'Các sơ đồ trong thùng rác sẽ bị xóa hẳn, không lấy lại được.', 'Dọn sạch', async () => { for (const x of tr) await idb.del(x.k); toast('Đã dọn thùng rác'); });
    const k = a.slice(1), x = tr.find(y => y.k === k); if (!x) return;
    if (a[0] === 'd') return confirmBox('Xóa hẳn sơ đồ này?', '“' + mTitle(x.map) + '” sẽ bị xóa hẳn, không lấy lại được.', 'Xóa hẳn', async () => { await idb.del(k); openTrash(); });
    const m = x.map;
    if (Object.values(store.maps).some(y => contentKey(y) === contentKey(m))) { await idb.del(k); toast('Sơ đồ này đã có sẵn trong máy'); return openTrash(); }
    if (store.maps[m.id]) m.id = rid();
    if (!fname(m.folder)) m.folder = fallbackFolder();
    store.maps[m.id] = m; saveLocal(); await idb.del(k); redraw(); toast('Đã khôi phục “' + mTitle(m) + '” vào thư mục ' + fname(m.folder)); openTrash();
  });
}

/* ================= Ảnh ================= */
async function loadImgs(m) {
  const need = []; walk(m.root, n => { if (n.img && !imgs[n.img.id]) need.push(n.img.id); });
  await Promise.all(need.map(async id => { try { const v = await idb.get('a:' + id); if (v) imgs[id] = v; } catch (x) {} }));
}
async function gcAssets() {
  try {
    const used = new Set(), mark = m => m && m.root && walk(m.root, n => { if (n.img) used.add('a:' + n.img.id); (n.files || []).forEach(f => used.add('f:' + f.id)); });
    Object.values(store.maps).forEach(mark);
    const ks = await idb.keys();
    // ảnh còn dùng trong thùng rác và bản tự lưu thì giữ lại
    for (const k of ks) if (/^(trash|snap):/.test(k)) { let v = await idb.get(k); if (typeof v === 'string') v = JSON.parse(v); if (v) (v.map ? [v.map] : v.maps || []).forEach(mark); }
    for (const k of ks) if (/^[af]:/.test(k) && !used.has(k)) await idb.del(k);
  } catch (x) {}
}

/* ================= Khởi động ================= */
window.MM = {get map() { return map; }, commit, render, get L() { return L; }, get sel() { return sel; }, get ro() { return ro; }, store, build, scene, shapeBoxes, imgs, find, deep, walk, count, sheet, closeSheet, toast, saveFile, opt, esc, fileName, mTitle, loadImgs, FF, compactMap, packMap, unpack, bk: {autoSnap, listSnaps, listTrash, openBackup, mergeBackup, dirBackup, onLeave, get dir() { return bkDir; }}};
try { navigator.storage?.persist?.(); } catch (x) {}
/* Tự cập nhật: mỗi lần mở hoặc quay lại app (có mạng) thì hỏi bản mới.
   Có bản mới: vừa mở app hoặc đang ở màn hình chính thì tải lại ngay; đang làm dở thì đợi lần quay lại app. */
const APPV = 20;
$('#ver').textContent = 'Phiên bản ' + APPV;
if ('serviceWorker' in navigator && isSecureContext) {
  const hadCtl = !!navigator.serviceWorker.controller, t0 = Date.now();
  let reg = null, waitReload = false, reloading = false;
  const check = () => { if (reg && navigator.onLine) reg.update().catch(() => {}); };
  const reload = () => { if (reloading) return; reloading = true; try { if (ed) endEdit(); } catch (x) {} location.reload(); };
  const calm = () => !ed && $('#scrim').hidden && !g;
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => { reg = r; check(); }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCtl) return;
    if ((Date.now() - t0 < 20000 || !$('#home').hidden) && calm()) reload(); else waitReload = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (waitReload && calm()) return reload();
    check();
  });
  addEventListener('online', check);
  setInterval(check, 30 * 60 * 1000);
  window.MMUP = {check, get waiting() { return waitReload; }};
}
new ResizeObserver(() => { if (view === 'map' && L.size) apply(); }).observe(main);
if (window.visualViewport) visualViewport.addEventListener('resize', () => { if (ed) { placeEd(); keepEdVisible(); } });
const boot = async () => {
  gcAssets(); initDir(); setTimeout(autoSnap, 4000); listTrash();
  await loadImgs(map);
  render(); fit();
  if (!(await openShared())) showHome();
};
(document.fonts?.ready || Promise.resolve()).then(boot, boot);
})();
