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
  const z = s.z === 's' ? .86 : s.z === 'l' ? 1.25 : 1;
  if (z !== 1) { b.s = Math.round(b.s * z); b.lh = Math.round(b.lh * z); b.mw = Math.round(b.mw * z); }
  if (s.b) b.w = 700;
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
  const fm = s.f || (d <= 1 && !o.isSum ? 'solid' : 'white');
  let fill = null, text = '@ink', stroke = null, sw = 0;
  if (fm === 'solid') { fill = base; text = base === '@root' ? '@rootInk' : (lum(base) > .66 ? '#16181c' : '#ffffff'); }
  else if (fm === 'soft') fill = {mix: base === '@root' ? '#16181c' : base, a: .16};
  else if (fm === 'white') fill = '@paper';
  const bd = s.bd || (fm === 'solid' ? 'none' : 'thin');
  if (bd !== 'none') { stroke = base === '@root' ? '@ink' : base; sw = bd === 'thick' ? 3 : 1.6; }
  return {fill, text, stroke, sw, shape: s.sh || 'round', base};
}

/* ================= Bố cục ================= */
function metrics(o, check) {
  const n = o.n, st = o.st, font = fontStr(st.w, st.s);
  let lines, tw, th;
  if (edOv && edOv.id === n.id) { lines = []; tw = edOv.w; th = edOv.h; }
  else { lines = wrap(n.text, font, st.mw); tw = Math.max(8, textW(lines, font)); th = lines.length * st.lh; }
  const ck = check && o.d > 0 && !o.isSum ? 26 : 0;
  const ics = (n.icons || []).filter(k => ICONS[k]), isz = Math.round(st.s * 1.25);
  const icw = ics.length ? ics.length * isz + (ics.length - 1) * 3 + 6 : 0;
  const inds = []; if (n.note) inds.push('note'); if (n.link) inds.push('link'); if (n.files && n.files.length) inds.push('file');
  const indw = inds.length ? 6 + inds.length * 18 - 2 : 0;
  const rowW = ck + icw + tw + indw, rowH = Math.max(th, ics.length ? isz : 0, ck ? 18 : 0);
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
const EW = (k, lay) => lay === 'org' ? (k.d === 1 ? 2.4 : 1.8) : k.d === 1 ? 4.5 : k.d === 2 ? 2.8 : 1.9;
function braceC(b, so) {
  const {or, dir, at, c0, c1} = b, w = 12 * dir, m = (c0 + c1) / 2, r = Math.max(2, Math.min(8, (c1 - c0) / 4)), E = entry(so);
  if (or === 'h') { const xm = at + w / 2, xe = at + w; return [['M', at, c0], ['Q', xm, c0, xm, c0 + r], ['L', xm, m - r], ['Q', xm, m, xe, m], ['Q', xm, m, xm, m + r], ['L', xm, c1 - r], ['Q', xm, c1, at, c1], ['M', xe, m], ['L', E.x, E.y]]; }
  const ym = at + w / 2, ye = at + w; return [['M', c0, at], ['Q', c0, ym, c0 + r, ym], ['L', m - r, ym], ['Q', m, ym, m, ye], ['Q', m, ym, m + r, ym], ['L', c1 - r, ym], ['Q', c1, ym, c1, at], ['M', m, ye], ['L', E.x, E.y]];
}
const togglePos = o => o.lk ? {x: o.x + 12, y: o.y + o.h + 10} : o.or === 'h' ? {x: o.dir > 0 ? o.x + o.w + 10 : o.x - 10, y: o.y + o.h / 2} : {x: o.x + o.w / 2, y: o.dir > 0 ? o.y + o.h + 10 : o.y - 10};

function nodeItems(o, push, op) {
  const n = o.n, lk = look(o), gk = 'n:' + n.id, {x, y, w, h, st} = o;
  if (op.ui && op.sel === n.id) push({t: 'p', c: rrC(x - 5, y - 5, w + 10, h + 10, (lk.shape === 'pill' ? h / 2 : st.r) + 5), s: '@sel', w: 2.5, ui: 1, g: gk});
  if (op.ui && op.drop === n.id) push({t: 'p', c: rrC(x - 6, y - 6, w + 12, h + 12, st.r + 6), s: '#ff5a36', w: 3, ui: 1, g: gk});
  if (lk.shape === 'line') {
    push({t: 'p', c: rrC(x, y, w, h, 4), f: 'transparent', g: gk, ui: 1});
    push({t: 'p', c: [['M', x, y + h], ['L', x + w, y + h]], s: o.color || '@ink', w: 2.5, cap: 'round', g: gk});
  } else {
    const r = lk.shape === 'pill' ? h / 2 : lk.shape === 'rect' ? 3 : st.r;
    push({t: 'p', c: rrC(x, y, w, h, r), f: lk.fill || 'transparent', s: lk.stroke, w: lk.sw, g: gk, sh: n.st && n.st.shd});
  }
  if (o.iw) push({t: 'i', x: x + (w - o.iw) / 2, y: y + st.py, w: o.iw, h: o.ih, src: imgs[n.img.id] || null, g: gk});
  let rx = x + (w - o.rowW) / 2;
  const ry = y + st.py + o.imgH, rc = ry + o.rowH / 2;
  if (o.ck) {
    push({t: 'p', c: rrC(rx, rc - 9, 18, 18, 4.5), f: n.done ? '#30a46c' : '@paper', s: n.done ? '#30a46c' : (lk.fill && lk.text === '#ffffff' ? '#ffffff' : '@mute'), w: 1.6, g: 'ck:' + n.id});
    if (n.done) push({t: 'p', c: [['M', rx + 4.2, rc + .2], ['L', rx + 7.6, rc + 3.6], ['L', rx + 13.8, rc - 3.6]], s: '#ffffff', w: 2.2, cap: 'round', g: 'ck:' + n.id});
    rx += o.ck;
  }
  o.ics.forEach(id => { iconItems(id, rx, rc - o.isz / 2, o.isz, 'ic:' + n.id, push); rx += o.isz + 3; });
  if (o.ics.length) rx += 3;
  o.tx = rx; o.ty = rc - o.th / 2;
  if (!(op.edit === n.id)) {
    const tcol = op.check && n.done ? '@mute' : lk.text;
    o.lines.forEach((l, i) => push({t: 't', x: rx + o.tw / 2, y: o.ty + i * st.lh + st.lh * .74, z: st.s, b: st.w, f: tcol, a: 'middle', s: l, g: gk}));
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
  for (const o of Lm.values()) if (o.parent && !o.isSum) push({t: 'p', c: edgeC(o.parent, o, lay), s: o.color, w: EW(o, lay), cap: 'round', join: 'round', g: 'e:' + o.n.id, np: 1});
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
const fillOf = (s, st) => st.fill ? (s.t === 'rect' || s.t === 'ell' || s.t === 'poly' ? {mix: st.fill, a: .16} : st.fill) : null;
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
      push({t: 'p', c, f: fl, s: col, w: st.w, dash, cap: st.dash === 'dot' ? 'round' : 'butt', join: 'round', g: gk, sh: st.shd, np: 1});
      if (op.ui) push({t: 'p', c, s: 'transparent', w: 18, g: gk, hs: 1, ui: 1});
    } else if (s.t === 'arrow') {
      const A = b.A, Bp = b.B, C = arrowCtl(A, Bp, s.bend || 0);
      let a2 = A, b2 = Bp;
      if (col && (st.head === 'end' || st.head === 'both')) b2 = head(Bp, C, st.w, col, gk, push);
      if (col && (st.head === 'start' || st.head === 'both')) a2 = head(A, C, st.w, col, gk, push);
      const c = [['M', a2.x, a2.y], ['Q', C.x, C.y, b2.x, b2.y]];
      push({t: 'p', c, s: col, w: st.w, dash, cap: 'round', g: gk, np: 1});
      if (op.ui) push({t: 'p', c: [['M', A.x, A.y], ['Q', C.x, C.y, Bp.x, Bp.y]], s: 'transparent', w: 20, g: gk, hs: 1, ui: 1});
    } else if (s.t === 'text') {
      push({t: 'p', c: rrC(b.x, b.y, b.w, b.h, st.r), f: fl || 'transparent', s: st.fill && st.c && st.dash !== 'none' ? st.c : null, w: st.w, dash, g: gk, sh: st.shd && st.fill});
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
function toSVG(items, op) {
  let out = '', cur = null, buf = '';
  const close = () => { if (cur === null) return; const id = cur.split(':').pop(); const fade = op.fade && op.fade.has(id); const tr = op.dragT && cur === 'n:' + op.dragT.id ? ` transform="translate(${op.dragT.dx},${op.dragT.dy})"` : ''; out += `<g data-g="${cur}"${fade ? ' class="fade"' : ''}${tr}>${buf}</g>`; buf = ''; };
  for (const it of items) { if (it.g !== cur) { close(); cur = it.g; } buf += itemSVG(it); }
  close();
  return out;
}

/* ================= Hiển thị ================= */
function render() {
  if (!find(sel) && !ro) sel = map.root.id;
  if (ssel && !map.shapes.find(s => s.id === ssel)) ssel = null;
  if (view === 'map') {
    const r = build(map); L = r.L; B = r.B;
    const op = {ui: 1, sel: ssel ? null : sel, drop: dropId, edit: ed && ed.kind === 'node' ? ed.id : null, editS: ed && ed.kind === 'shape' ? ed.id : null, edSize: ed && ed.kind === 'shape' ? ed.size : null, check: map.check, ro};
    if (drag) { op.fade = drag.skip; op.dragT = {id: drag.id, dx: drag.dx, dy: drag.dy}; }
    const items = scene(map, L, op);
    world.innerHTML = toSVG(items, op);
    apply();
  } else renderList();
  header(); bar();
}
function apply() {
  world.setAttribute('transform', `translate(${vw.x},${vw.y}) scale(${vw.k})`);
  $('#zV').textContent = Math.round(vw.k * 100) + '%';
  drawUI();
  if (ed) placeEd();
}
const S = (x, y) => ({x: vw.x + x * vw.k, y: vw.y + y * vw.k});
function plusH(x, y, h) { return `<g data-h="${h}"><circle cx="${x}" cy="${y}" r="20" fill="transparent"/><circle cx="${x}" cy="${y}" r="12.5" style="fill:var(--paper);stroke:var(--sel);stroke-width:1.8"/><path d="M${x - 5.5} ${y}H${x + 5.5}M${x} ${y - 5.5}V${y + 5.5}" style="stroke:var(--sel);stroke-width:2;stroke-linecap:round"/></g>`; }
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
  const sb = shapeBoxes(map, L, {}), b = sb[s.id]; if (!b) return [];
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
    if (ssel) {
      const s = map.shapes.find(x => x.id === ssel), r = s && shapeHandles(s);
      if (r && r.box) {
        const a = S(r.box.x, r.box.y);
        if (s.t !== 'arrow') h += `<rect x="${a.x - 6}" y="${a.y - 6}" width="${r.box.w * vw.k + 12}" height="${r.box.h * vw.k + 12}" rx="6" style="fill:none;stroke:var(--sel);stroke-width:1.5;stroke-dasharray:5 4" class="np"/>`;
        if (!ro) for (const [x, y, id] of r.hs) { const p = S(x, y), mid = id === 'hm'; h += `<g data-h="${id}"><circle cx="${p.x}" cy="${p.y}" r="18" fill="transparent"/><circle cx="${p.x}" cy="${p.y}" r="${mid ? 8 : 7}" style="fill:${mid ? 'var(--sel)' : 'var(--paper)'};stroke:var(--sel);stroke-width:2"/></g>`; }
      }
    } else if (!ro && !ed && !drag && sel && !(drawOn && tool !== 'select')) {
      const o = L.get(sel);
      if (o) for (const [x, y, id] of nodeHandles(o)) h += plusH(x, y, id);
    }
    if (draft) {
      const st = SDEF[draft.t] || {};
      if (draft.t === 'rect' || draft.t === 'ell') { const a = S(Math.min(draft.x0, draft.x1), Math.min(draft.y0, draft.y1)), w = Math.abs(draft.x1 - draft.x0) * vw.k, hh = Math.abs(draft.y1 - draft.y0) * vw.k; h += draft.t === 'rect' ? `<rect x="${a.x}" y="${a.y}" width="${w}" height="${hh}" rx="${(st.r || 0) * vw.k}" class="np" style="fill:#6e56cf14;stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4"/>` : `<ellipse cx="${a.x + w / 2}" cy="${a.y + hh / 2}" rx="${w / 2}" ry="${hh / 2}" class="np" style="fill:#6e56cf14;stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4"/>`; }
      if (draft.t === 'arrow') { const a = S(draft.x0, draft.y0), b = S(draft.x1, draft.y1); h += `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" class="np" style="stroke:#6e56cf;stroke-width:2;stroke-dasharray:6 4"/>`; }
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
  $('#banner').hidden = !ro;
  const hint = $('#hint');
  if (view === 'map' && drawOn && tool !== 'select') { hint.hidden = false; hint.textContent = HINTS[tool] + (snapOn ? '' : ' (đang tắt bắt điểm)'); } else hint.hidden = true;
}
const HINTS = {rect: 'Kéo để vẽ chữ nhật. Vẽ quanh các ô để khung tự bám theo ô.', ell: 'Kéo để vẽ hình tròn hoặc elip.', poly: 'Chạm từng đỉnh, chạm lại điểm đầu để khép hình.', arrow: 'Kéo từ điểm đầu tới điểm cuối. Thả lên ô để mũi tên bám theo ô.', text: 'Chạm vào chỗ muốn đặt chữ.', call: 'Chạm vào chỗ muốn đặt ghi chú, rồi kéo đầu đuôi tới chỗ cần chỉ.'};

/* ================= Thanh công cụ dưới ================= */
const IC = {
  child: '<path d="M5 4v8a4 4 0 0 0 4 4h10"/><path d="m16 13 3 3-3 3"/>',
  sib: '<path d="M4 7h16M4 17h8"/><path d="M17 14v6M14 17h6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13 7 4 4"/>',
  color: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1.3 1-1.6 2-1.6H18a3 3 0 0 0 3-3C21 6.5 17 3 12 3z"/><path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01"/>',
  style: '<path d="M14 4 20 10l-7 7-6-6z"/><path d="M7 11 4 14c-1 1-1 3 0 4s3 1 4 0l3-3"/>',
  icon: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  note: '<path d="M5 5h14v10l-5 5H5z"/><path d="M14 20v-5h5"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  img: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  file: '<path d="m15 7-6.5 6.5a1.6 1.6 0 0 0 2.3 2.3L17.3 9.3a3.3 3.3 0 0 0-4.6-4.6L6 11.4a5 5 0 0 0 7 7L19.5 12"/>',
  brace: '<path d="M9 4c-2 0-3 1-3 3v2.5C6 11 5 12 3.5 12 5 12 6 13 6 14.5V17c0 2 1 3 3 3"/><path d="M14 12h6"/>',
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
  unpin: '<path d="M8 12h8M4 8l4 4-4 4M20 8l-4 4 4 4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  finish: '<path d="M5 12.5 10 17l9-10"/>'
};
const btn = (a, ic, label, cls = '', dis = false) => `<button data-a="${a}" class="${cls}"${dis ? ' disabled' : ''}><svg class="i" viewBox="0 0 24 24">${IC[ic]}</svg><span>${label}</span></button>`;
function bar() {
  if (ro) { barEl.hidden = true; return; }
  barEl.hidden = false;
  let h = '';
  if (view === 'map' && ssel) {
    const s = map.shapes.find(x => x.id === ssel);
    h = btn('s-fmt', 'fmt', 'Định dạng', 'pri') + (s.t === 'text' || s.t === 'call' ? btn('s-edit', 'edit', 'Sửa chữ') : '') + btn('s-dup', 'dup', 'Nhân bản') + btn('s-front', 'front', 'Lên trên') +
      ((s.wrap && s.wrap.ids && s.wrap.ids.length) || (s.a && s.a.n) || (s.b && s.b.n) || (s.tip && s.tip.n) ? btn('s-free', 'unpin', 'Bỏ bám ô') : '') + btn('s-del', 'del', 'Xóa', 'dng') + btn('s-done', 'done', 'Xong');
  } else if (view === 'map' && drawOn) {
    h = ['sel', 'rect', 'poly', 'ell', 'arrow', 'text', 'call'].map(t => btn('t-' + t, t, t === 'sel' ? 'Chọn' : SNAME[t] === 'Ghi chú có đuôi' ? 'Ghi chú' : SNAME[t], tool === (t === 'sel' ? 'select' : t) ? 'on' : '')).join('') +
      '<span class="sep"></span>' + (polyDraft ? btn('t-finish', 'finish', 'Khép hình', 'pri', polyDraft.pts.length < 3) + btn('t-cancel', 'close', 'Hủy') : '') +
      btn('t-snap', 'snap', snapOn ? 'Bắt điểm: bật' : 'Bắt điểm: tắt', snapOn ? 'pri' : '') + btn('t-off', 'close', 'Tắt vẽ');
  } else {
    const f = find(sel), isRoot = f && !f.p, isSum = f && f.s, hasK = f && f.n.children.length;
    h = btn('child', 'child', 'Ý con', 'pri', !f || isSum) + btn('sib', 'sib', 'Cùng cấp', '', !f || isSum) + btn('edit', 'edit', 'Sửa', '', !f) + btn('color', 'color', 'Màu', '', !f) + btn('style', 'style', 'Kiểu', '', !f) +
      btn('icon', 'icon', 'Biểu tượng', '', !f) + btn('note', 'note', 'Ghi chú', '', !f) + btn('link', 'link', 'Link', '', !f) + btn('img', 'img', 'Ảnh', '', !f) + btn('file', 'file', 'Tệp', '', !f) +
      btn('brace', 'brace', isSum ? 'Ngoặc' : 'Ngoặc', '', !f || isRoot) + btn('fold', f && f.n.collapsed ? 'unfold' : 'fold', f && f.n.collapsed ? 'Mở ra' : 'Thu gọn', '', !hasK || isRoot) +
      btn('del', 'del', 'Xóa', 'dng', !f || isRoot) + btn('more', 'more', 'Thêm', '', !f);
  }
  barEl.innerHTML = h;
}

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
  sel = id; ssel = null;
  const H = main.clientHeight, sy = vw.y + (o.y + o.h / 2) * vw.k;
  if (coarse && (sy > H * .45 || sy < 40)) vw.y += H * .32 - sy;
  const lk = look(o);
  ed = {kind: 'node', id, fresh, before: snapState(), orig: o.n.text};
  edEl.style.font = fontStr(o.st.w, o.st.s); edEl.style.lineHeight = o.st.lh + 'px';
  edEl.style.maxWidth = o.st.mw + 'px'; edEl.style.color = colr(lk.text); edEl.style.textAlign = 'center';
  edEl.textContent = o.n.text; plain(edEl); edEl.hidden = false;
  edOv = {id, w: o.tw, h: o.th};
  render(); edEl.focus(); selectAll(edEl); syncEd();
}
function editShape(id, fresh) {
  if (ro) return;
  const s = map.shapes.find(x => x.id === id); if (!s || (s.t !== 'text' && s.t !== 'call')) return;
  const st = sst(s), {font, lh} = shapeText(s, st);
  ssel = id;
  ed = {kind: 'shape', id, fresh, before: snapState(), orig: s.txt, size: null};
  edEl.style.font = font; edEl.style.lineHeight = lh + 'px'; edEl.style.color = colr(st.tc);
  edEl.style.maxWidth = s.t === 'call' ? Math.max(40, s.w - 28) + 'px' : '1600px';
  edEl.style.textAlign = st.ta === 'left' ? 'left' : st.ta === 'right' ? 'right' : 'center';
  edEl.textContent = s.txt || ''; plain(edEl); edEl.hidden = false;
  ed.size = {w: edEl.offsetWidth, h: edEl.offsetHeight};
  render(); edEl.focus(); selectAll(edEl); syncEd();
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
function endEdit(cancel) {
  if (!ed) return;
  const e = ed; ed = null; edOv = null; edEl.hidden = true;
  const v = readText(edEl).trim();
  edEl.textContent = '';
  if (e.kind === 'node') {
    const f = find(e.id);
    if (f && !cancel) {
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
  render();
}
edEl.addEventListener('input', syncEd);
edEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); const k = ed && ed.kind; endEdit(); if (k === 'node' && !coarse) svg.focus?.(); }
  else if (e.key === 'Escape') { e.preventDefault(); endEdit(true); }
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
  const row = (n, d, s) => {
    const kids = n.children.length, cls = ['lr', 'd' + Math.min(d, 2)];
    if (n.id === sel) cls.push('sel'); if (n.collapsed) cls.push('closed'); if (map.check && n.done && d) cls.push('done'); if (s) cls.push('sum');
    let h = `<div class="${cls.join(' ')}" data-id="${n.id}" style="padding-left:${8 + Math.min(d, 8) * 22}px">`;
    h += kids && d && !s ? `<button class="cv" data-cv="${n.id}" aria-label="Mở hoặc thu nhánh">${CHEV}</button>` : '<span class="sp"></span>';
    if (map.check && d && !s) h += `<span class="ck${n.done ? ' on' : ''}" data-ck="${n.id}" role="checkbox" aria-checked="${!!n.done}"></span>`;
    if (n.icons && n.icons.length) h += `<span class="ics">${n.icons.filter(k => ICONS[k]).map(k => iconSVG(k)).join('')}</span>`;
    h += `<span class="tx">${esc(n.text)}</span>`;
    const meta = [n.note ? 'ghi chú' : '', n.link ? 'link' : '', n.files && n.files.length ? n.files.length + ' tệp' : '', n.img ? 'ảnh' : '', n.collapsed && kids ? count(n) + ' ý' : ''].filter(Boolean).join(' · ');
    if (meta) h += `<span class="meta">${esc(meta)}</span>`;
    rows.push(h + '</div>');
    if (!n.collapsed || !d) { n.children.forEach(c => row(c, d + 1)); (n.sums || []).forEach(x => row(x.node, d + 1, x)); }
  };
  row(map.root, 0);
  listEl.innerHTML = `<div class="wrap"><div class="top"><h1>Danh sách ý</h1><button data-la="open">Mở tất cả</button><button data-la="close">Thu tất cả</button></div><div class="lgrp">${rows.join('')}</div></div>`;
}
listEl.addEventListener('click', e => {
  const la = e.target.closest('[data-la]')?.dataset.la;
  if (la) { snap(); walk(map.root, (n, p, d) => { if (la === 'open') delete n.collapsed; else if (d >= 1 && n.children.length) n.collapsed = true; }); commit(); return; }
  const cv = e.target.closest('[data-cv]'); if (cv) { fold(cv.dataset.cv); return; }
  const ck = e.target.closest('[data-ck]'); if (ck && !ro) { toggleDone(ck.dataset.ck); return; }
  const r = e.target.closest('[data-id]'); if (!r || e.target.closest('[contenteditable]')) return;
  const now = performance.now();
  if (lastTap.id === r.dataset.id && now - lastTap.t < 380) { lastTap = {id: null, t: 0}; edit(r.dataset.id); return; }
  lastTap = {id: r.dataset.id, t: now}; sel = r.dataset.id; render();
});
function editList(id, fresh) {
  sel = id; render();
  const r = listEl.querySelector(`[data-id="${id}"] .tx`); if (!r) return;
  const f = find(id);
  ed = {kind: 'list', id, fresh, before: snapState()};
  plain(r); r.focus(); selectAll(r);
  r.scrollIntoView({block: 'center', behavior: 'smooth'});
  const done = cancel => {
    if (!ed || ed.kind !== 'list') return;
    ed = null; r.removeAttribute('contenteditable');
    const v = readText(r).trim() || 'Ý tưởng mới';
    if (!cancel && f && v !== f.n.text) { if (!fresh) { hist.push(snapState()); fut = []; hist[hist.length - 1] = snapState(); } f.n.text = v; save(); }
    render();
  };
  r.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); done(); } else if (e.key === 'Escape') { e.preventDefault(); done(true); } else if (e.key === 'Tab') { e.preventDefault(); done(); addNode('child'); } };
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
  if (ed) { edEl.blur(); endEdit(); }
  try { svg.setPointerCapture(e.pointerId); } catch (x) {}
  pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pts.size === 2) {
    if (g) clearTimeout(g.timer);
    if (drag) { drag = null; dropId = null; }
    draft = null; snapMark = null;
    const [a, b] = [...pts.values()];
    g = {t: 'pinch', d: dist(a, b) || 1, k: vw.k, c: mid(a, b), vx: vw.x, vy: vw.y}; render(); return;
  }
  if (pts.size > 2) return;
  const H = e.target.closest('[data-h]')?.dataset.h, G = e.target.closest('[data-g]')?.dataset.g || '';
  const w0 = toW(e.clientX, e.clientY);
  g = {t: 'tap', x: e.clientX, y: e.clientY, vx: vw.x, vy: vw.y, w0, mouse: e.pointerType === 'mouse', H, G};
  if (ro) return;
  if (H && /^h/.test(H)) { const s = shapeById(ssel); if (s) { g.t = 'handle'; g.orig = deep(s); snap(); } return; }
  if (H) return;
  if (drawOn && tool !== 'select' && tool !== 'poly' && !G.startsWith('s:')) {
    if (tool === 'rect' || tool === 'ell' || tool === 'arrow') { const p = snapPt(w0.x, w0.y, tool === 'arrow'); g.t = 'draw'; g.p0 = p; draft = {t: tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y}; drawUI(); }
    return;
  }
  const kind = G.split(':')[0], id = G.split(':').pop();
  if (kind === 's') {
    if (ssel === id || g.mouse) g.moveReady = id;
    else g.timer = setTimeout(() => { if (g && g.t === 'tap') { g.moveReady = id; ssel = id; render(); vib(); } }, 380);
  }
  if (kind === 'n' && id !== map.root.id && !find(id)?.s) {
    if (!g.mouse) g.timer = setTimeout(() => { if (g && g.t === 'tap') { startDrag(id); vib(); } }, 380);
  }
});
const vib = () => { try { navigator.vibrate?.(12); } catch (x) {} };
svg.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) { if (polyDraft && e.pointerType === 'mouse') { polyDraft.hover = snapPt(...Object.values(toW(e.clientX, e.clientY))); drawUI(); } return; }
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
    if (!ro && g.moveReady) { const s = shapeById(g.moveReady); if (s) { g.t = 'move'; g.orig = deep(s); ssel = s.id; snap(); } }
    else if (!ro && g.mouse && kind === 'n' && id !== map.root.id && !find(id)?.s) startDrag(id);
    else if (g.H) g.t = 'none';
    else g.t = 'pan';
  }
  if (g.t === 'pan') { vw.x = g.vx + dx; vw.y = g.vy + dy; apply(); }
  else if (g.t === 'drag') {
    drag.dx = dx / vw.k; drag.dy = dy / vw.k;
    let over = null; for (const o of L.values()) if (!drag.skip.has(o.n.id) && !o.isSum && w.x > o.x - 8 && w.x < o.x + o.w + 8 && w.y > o.y - 8 && w.y < o.y + o.h + 8) over = o.n.id;
    dropId = over; render();
  } else if (g.t === 'move') { moveShape(shapeById(ssel), g.orig, w.x - g.w0.x, w.y - g.w0.y); render(); }
  else if (g.t === 'handle') { dragHandle(shapeById(ssel), g.orig, g.H, w); render(); }
  else if (g.t === 'draw') { const p = snapPt(w.x, w.y, tool === 'arrow'); draft.x1 = p.x; draft.y1 = p.y; draft.att1 = p.att; drawUI(); }
});
function startDrag(id) { g.t = 'drag'; sel = id; ssel = null; const skip = new Set(); walk(find(id).n, n => { skip.add(n.id); }); drag = {id, dx: 0, dy: 0, skip}; render(); }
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
    if (over && ok) {
      const f = find(d.id), t = find(over);
      if (f && t && !t.s && f.p !== t.n) {
        snap(); f.p.children.splice(f.p.children.indexOf(f.n), 1);
        if (f.p.sums) f.p.sums = f.p.sums.filter(s => s.a !== f.n.id && s.b !== f.n.id);
        if (t.d === 0 && map.layout === 'balanced') { const o = L.get(t.n.id), wq = toW(e.clientX, e.clientY), ddx = wq.x - (o.x + o.w / 2), ddy = wq.y - (o.y + o.h / 2); f.n.side = Math.abs(ddx) > Math.abs(ddy) ? (ddx > 0 ? 'R' : 'L') : (ddy > 0 ? 'D' : 'U'); }
        else delete f.n.side;
        t.n.children.push(f.n); t.n.collapsed = false; commit(); toast('Đã chuyển vào “' + t.n.text.slice(0, 30) + '”'); return;
      }
    }
    render(); return;
  }
  if (gg.t === 'move' || gg.t === 'handle') { snapMark = null; commit(); return; }
  if (gg.t === 'draw') { finishDraw(); return; }
  if (gg.t !== 'tap' || !ok) return;
  // chạm
  if (gg.H && !ro) {
    if (gg.H.startsWith('side:') || ['child', 'before', 'after'].includes(gg.H)) return addNode(gg.H);
    return;
  }
  const kind = gg.G.split(':')[0], id = gg.G.split(':').pop(), now = performance.now();
  if (drawOn && !ro && tool === 'poly') return polyTap(gg.w0);
  if (drawOn && !ro && (tool === 'text' || tool === 'call') && kind !== 's') return placeTextShape(tool, gg.w0);
  if (kind === 's') {
    if (lastTap.id === 's' + id && now - lastTap.t < 380 && !ro) { lastTap = {id: null, t: 0}; return editShape(id); }
    lastTap = {id: 's' + id, t: now}; ssel = id; render(); return;
  }
  if (kind === 'tg') { if (!ro) fold(id); else { const f = find(id); f.n.collapsed = !f.n.collapsed; render(); } return; }
  if (kind === 'ck') { if (!ro) toggleDone(id); return; }
  if (kind === 'bd') { sel = id; ssel = null; render(); const t = gg.G.split(':')[1]; return t === 'note' ? openNote() : t === 'link' ? openLink() : openFiles(); }
  if (kind === 'ic') { sel = id; ssel = null; render(); if (!ro) openIcons(); return; }
  if (kind === 'n') {
    if (lastTap.id === id && now - lastTap.t < 380) { lastTap = {id: null, t: 0}; if (find(id)?.n.img && gg.w0 && L.get(id) && gg.w0.y < L.get(id).y + L.get(id).st.py + L.get(id).imgH) return viewImg(); return edit(id); }
    lastTap = {id, t: now}; sel = id; ssel = null; render(); return;
  }
  if (ssel) { ssel = null; render(); }
}
svg.addEventListener('pointerup', up);
svg.addEventListener('pointercancel', up);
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
function newShape(t, extra) { const s = Object.assign({id: rid(), t}, extra); snap(); map.shapes.push(s); ssel = s.id; sel = null; return s; }
function finishDraw() {
  const d = draft; draft = null; snapMark = null;
  if (!d) return;
  let x0 = Math.min(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
  const tiny = Math.hypot(w, h) * vw.k < 12;
  if (d.t === 'arrow') {
    const a = g0att(d.x0, d.y0), b = tiny ? {x: d.x0 + 150, y: d.y0} : (d.att1 ? Object.assign({x: d.x1, y: d.y1}, d.att1) : {x: d.x1, y: d.y1});
    newShape('arrow', {a, b, bend: 0});
  } else {
    if (tiny) { w = d.t === 'ell' ? 140 : 180; h = d.t === 'ell' ? 140 : 110; x0 = d.x0 - w / 2; y0 = d.y0 - h / 2; }
    const s = newShape(d.t, {x: x0, y: y0, w, h});
    if (snapOn && !tiny) {
      const ids = [...L.values()].filter(o => o.x >= x0 - 4 && o.y >= y0 - 4 && o.x + o.w <= x0 + w + 4 && o.y + o.h <= y0 + h + 4).map(o => o.n.id);
      if (ids.length) { s.wrap = {ids, pad: 14}; toast('Khung đang bám theo ' + ids.length + ' ô, tự co giãn khi ô thay đổi'); }
    }
  }
  tool = 'select'; commit();
}
let lastDown = null;
function g0att(x, y) { const p = snapPt(x, y, true); snapMark = null; return p.att ? Object.assign({x: p.x, y: p.y}, p.att) : {x, y}; }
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
function placeTextShape(t, w) {
  if (t === 'text') { const s = newShape('text', {x: w.x, y: w.y, txt: 'Tiêu đề'}); tool = 'select'; commit(); editShape(s.id, true); }
  else {
    const at = snapPt(w.x - 130, w.y + 110, true); snapMark = null;
    const s = newShape('call', {x: w.x - 110, y: w.y - 35, w: 220, txt: 'Ghi chú', tip: at.att ? Object.assign({x: at.x, y: at.y}, at.att) : {x: w.x - 130, y: w.y + 110}});
    tool = 'select'; commit(); editShape(s.id, true);
  }
}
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
void lastDown;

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
  const f = find(sel); if (!f) return;
  const draw = () => sheet('Màu nhánh', `<div class="sw"><button class="def${!f.n.color ? ' on' : ''}" data-a="c:" aria-label="Màu mặc định"></button>${PAL.concat(['#16181c', '#8b8d98']).map(c => `<button style="background:${c}" data-a="c:${c}" class="${f.n.color === c ? 'on' : ''}" aria-label="Màu ${c}"></button>`).join('')}</div><p class="hint">Các ý con dùng chung màu với nhánh, trừ khi bạn đặt màu riêng.</p>`, a => {
    snap(); const c = a.slice(2); if (c) f.n.color = c; else delete f.n.color; commit(); closeSheet();
  });
  draw();
}
function opt(key, list, cur) { return `<div class="opts">${list.map(([v, l]) => `<button data-a="${key}:${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function openStyle() {
  const f = find(sel); if (!f) return;
  const draw = () => {
    const s = f.n.st || {};
    sheet('Kiểu ô', `<h3>Hình dạng</h3>${opt('sh', [['round', 'Bo góc'], ['pill', 'Viên thuốc'], ['rect', 'Vuông'], ['line', 'Gạch chân']], s.sh || 'round')}
      <h3>Nền</h3>${opt('f', [['', 'Mặc định'], ['solid', 'Đậm'], ['soft', 'Nhạt'], ['white', 'Trắng'], ['none', 'Không nền']], s.f || '')}
      <h3>Viền</h3>${opt('bd', [['', 'Mặc định'], ['none', 'Không'], ['thin', 'Mảnh'], ['thick', 'Dày']], s.bd || '')}
      <h3>Chữ</h3>${opt('z', [['s', 'Nhỏ'], ['', 'Vừa'], ['l', 'Lớn']], s.z || '')}<div style="height:8px"></div>${opt('b', [['1', 'Chữ đậm']], s.b ? '1' : '')}
      <h3>Đổ bóng</h3>${opt('shd', [['', 'Không'], ['1', 'Có']], s.shd ? '1' : '')}
      <div class="btns"><button class="b" data-a="reset">Đặt lại mặc định</button><button class="b pri" data-close>Xong</button></div>`, a => {
      snap();
      if (a === 'reset') delete f.n.st;
      else { const [k, v] = a.split(':'); const st = f.n.st || (f.n.st = {}); if (k === 'b') st.b = !st.b; else if (v) st[k] = k === 'shd' ? true : v; else delete st[k]; if (!st.b) delete st.b; if (!Object.keys(st).length) delete f.n.st; }
      commit(); draw();
    });
  };
  draw();
}
function openIcons() {
  const f = find(sel); if (!f) return;
  const draw = () => {
    const on = new Set(f.n.icons || []);
    sheet('Biểu tượng', ICON_GROUPS.map(([gname, ids]) => `<h3>${gname}</h3><div class="icg">${ids.map(id => `<button data-a="i:${id}" class="${on.has(id) ? 'on' : ''}" aria-label="${ICONS[id].n}" title="${ICONS[id].n}">${iconSVG(id, 28)}</button>`).join('')}</div>`).join('') +
      `<div class="btns"><button class="b" data-a="clear"${on.size ? '' : ' disabled'}>Gỡ hết</button><button class="b pri" data-close>Xong</button></div><p class="hint">Chạm để gắn, chạm lần nữa để gỡ. Một ô gắn được nhiều biểu tượng.</p>`, a => {
      snap();
      if (a === 'clear') delete f.n.icons;
      else { const id = a.slice(2), arr = f.n.icons || (f.n.icons = []), i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); else { if (arr.length >= 6) arr.shift(); arr.push(id); } if (!arr.length) delete f.n.icons; }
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

/* ================= Bảng định dạng hình vẽ ================= */
function openFormat() {
  const s = shapeById(ssel); if (!s) return;
  const draw = () => {
    const st = sst(s), t = s.t, box = t === 'rect' || t === 'ell' || t === 'poly', txt = t === 'text' || t === 'call';
    const sw = (key, list, cur, none) => `<div class="sw">${none ? `<button class="none${!cur ? ' on' : ''}" data-a="${key}:" aria-label="Không"></button>` : ''}${list.map(c => `<button style="background:${c}" class="${cur === c ? 'on' : ''}" data-a="${key}:${c}" aria-label="${c}"></button>`).join('')}</div>`;
    let h = '';
    if (t !== 'text') h += `<h3>Kiểu nét</h3>${opt('dash', [['solid', 'Liền'], ['dash', 'Gạch'], ['dot', 'Chấm'], ...(t === 'arrow' ? [] : [['none', 'Không nét']])], st.dash)}<h3>Độ dày nét</h3>${opt('w', [[1, '1'], [1.5, '1,5'], [2, '2'], [3, '3'], [5, '5'], [8, '8']], st.w)}<h3>Màu nét</h3>${sw('c', [...PAL, '#16181c', '#3b3b3b', '#8b8d98'], st.c)}`;
    if (t === 'arrow') h += `<h3>Đầu mũi tên</h3>${opt('head', [['end', 'Một đầu'], ['both', 'Hai đầu'], ['none', 'Không']], st.head)}`;
    if (box) h += `<h3>Nền</h3>${sw('fill', PAL, st.fill, true)}`;
    if (txt) h += `<h3>Nền</h3>${sw('fill', SOFT, st.fill, t === 'text')}`;
    if (t === 'rect' || t === 'poly' || t === 'call' || t === 'text') h += `<h3>Bo góc</h3>${opt('r', [[0, 'Vuông'], [6, 'Ít'], [12, 'Vừa'], [20, 'Nhiều'], [32, 'Rất tròn']], st.r)}`;
    if (t !== 'arrow') h += `<h3>Đổ bóng</h3>${opt('shd', [[0, 'Không'], [1, 'Có']], st.shd ? 1 : 0)}`;
    if (t === 'call') h += `<h3>Gốc đuôi</h3>${opt('tw', [[10, 'Hẹp'], [18, 'Vừa'], [30, 'Rộng']], st.tw)}`;
    if (txt) h += `<h3>Chữ</h3>${opt('ts', [[14, '14'], [18, '18'], [22, '22'], [28, '28'], [36, '36'], [48, '48'], [64, '64']], st.ts)}<div style="height:8px"></div>${opt('tf', [['tb', 'Đậm'], ['ti', 'Nghiêng'], ['tg', 'Viền sáng']], '')}<div style="height:8px"></div>${opt('ta', [['left', 'Căn trái'], ['center', 'Căn giữa'], ['right', 'Căn phải']], st.ta)}<h3>Màu chữ</h3>${sw('tc', ['#16181c', '#ffffff', ...PAL], st.tc)}`;
    if (s.wrap && s.wrap.ids && s.wrap.ids.length) h += `<p class="hint">Khung đang bám theo ${s.wrap.ids.length} ô. Kéo hoặc đổi cỡ khung để bỏ bám.</p>`;
    h += '<div class="btns"><button class="b pri" data-close>Xong</button></div>';
    sheet('Định dạng ' + SNAME[t].toLowerCase(), h, a => {
      const [k, v] = a.split(':'); snap(); const o = s.st || (s.st = {});
      if (k === 'tf') o[v] = !st[v];
      else if (['w', 'r', 'ts', 'tw'].includes(k)) o[k] = +v;
      else if (k === 'shd') o.shd = v === '1';
      else o[k] = v === '' ? null : v;
      if (k === 'fill' && t === 'text' && v && !st.c) o.c = null;
      commit(); draw();
    });
    // đánh dấu các nút bật/tắt
    $$('[data-a^="tf:"]').forEach(b => b.classList.toggle('on', !!st[b.dataset.a.slice(3)]));
  };
  draw();
}
const $$ = s => [...document.querySelectorAll(s)];

/* ================= Nút bấm ================= */
barEl.addEventListener('click', e => {
  const a = e.target.closest('button')?.dataset.a; if (!a || ro) return;
  if (a.startsWith('t-')) {
    const t = a.slice(2);
    if (t === 'snap') { snapOn = !snapOn; toast(snapOn ? 'Đã bật bắt điểm' : 'Đã tắt bắt điểm, hình đặt tự do'); }
    else if (t === 'off') { drawOn = false; tool = 'select'; polyDraft = null; }
    else if (t === 'finish') closePoly();
    else if (t === 'cancel') polyDraft = null;
    else { tool = t === 'sel' ? 'select' : t; polyDraft = null; ssel = null; if (tool !== 'select') sel = null; }
    render(); return;
  }
  if (a.startsWith('s-')) {
    const s = shapeById(ssel); if (!s) return;
    const k = a.slice(2);
    if (k === 'fmt') openFormat();
    if (k === 'edit') editShape(s.id);
    if (k === 'dup') { const c = deep(s); c.id = rid(); delete c.wrap; ['x', 'y'].forEach(q => { if (c[q] != null) c[q] += 24; }); if (c.pts) c.pts = c.pts.map(p => ({x: p.x + 24, y: p.y + 24})); if (c.a) { if (!c.a.n) { c.a.x += 24; c.a.y += 24; } if (!c.b.n) { c.b.x += 24; c.b.y += 24; } } snap(); map.shapes.push(c); ssel = c.id; commit(); }
    if (k === 'front') { snap(); map.shapes = map.shapes.filter(x => x !== s).concat(s); commit(); }
    if (k === 'free') { snap(); delete s.wrap; ['a', 'b', 'tip'].forEach(q => { if (s[q] && s[q].n) s[q] = {x: s[q].x, y: s[q].y}; }); commit(); toast('Hình đã đứng tự do'); }
    if (k === 'del') { snap(); map.shapes = map.shapes.filter(x => x !== s); ssel = null; commit(); }
    if (k === 'done') { ssel = null; render(); }
    return;
  }
  ({child: () => addNode('child'), sib: () => addNode('after'), edit: () => edit(sel), color: openColor, style: openStyle, icon: openIcons, note: openNote, link: openLink, img: openImg, file: openFiles, brace: openBrace, fold: () => fold(), del: delNode, more: openMore})[a]?.();
});
$('#bUndo').addEventListener('click', undo);
$('#bRedo').addEventListener('click', redo);
function setView(v) { if (ed) endEdit(); view = v; listEl.hidden = v !== 'map' ? false : true; svg.style.visibility = v === 'map' ? '' : 'hidden'; if (v !== 'map') { drawOn = false; ssel = null; polyDraft = null; } render(); if (v === 'map') reveal(sel); }
$('#vMap').addEventListener('click', () => setView('map'));
$('#vList').addEventListener('click', () => setView('list'));
$('#bCheck').addEventListener('click', () => { map.check = !map.check; if (!ro) save(); render(); });
$('#bDraw').addEventListener('click', () => { if (view !== 'map' || ro) return; drawOn = !drawOn; tool = 'select'; polyDraft = null; if (drawOn) { ssel = null; } render(); });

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
  if (mod || ro) return;
  if (ssel && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); snap(); map.shapes = map.shapes.filter(x => x.id !== ssel); ssel = null; commit(); return; }
  if (k === 'Escape') { if (polyDraft) polyDraft = null; else if (ssel) ssel = null; else if (drawOn) { drawOn = false; tool = 'select'; } else sel = map.root.id; render(); return; }
  if (k === 'Enter' && polyDraft) { e.preventDefault(); closePoly(); return; }
  if (!sel) return;
  if (k === 'Tab') { e.preventDefault(); addNode('child'); }
  else if (k === 'Enter') { e.preventDefault(); addNode(e.shiftKey ? 'before' : 'after'); }
  else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); delNode(); }
  else if (k === 'F2' || k === ' ') { e.preventDefault(); edit(sel); }
  else if (k.startsWith('Arrow') && view === 'map') { e.preventDefault(); nav(k); }
});

/* ================= Màn hình chính và nhiều sơ đồ ================= */
const TPLSVG = {
  right: '<rect x="14" y="44" width="34" height="14" rx="5" fill="#16181c"/><path d="M48 51C62 51 60 24 74 24M48 51H74M48 51C62 51 60 78 74 78" stroke="#e5484d" stroke-width="2.2" fill="none"/><rect x="74" y="18" width="30" height="12" rx="4" fill="#e5484d"/><rect x="74" y="45" width="30" height="12" rx="4" fill="#30a46c"/><rect x="74" y="72" width="30" height="12" rx="4" fill="#0090ff"/><path d="M104 24h12M104 78h12" stroke="#0090ff" stroke-width="1.6"/><rect x="116" y="19" width="26" height="10" rx="3" fill="none" stroke="#e5484d" stroke-width="1.4"/><rect x="116" y="73" width="26" height="10" rx="3" fill="none" stroke="#0090ff" stroke-width="1.4"/>',
  left: '<rect x="112" y="44" width="34" height="14" rx="5" fill="#16181c"/><path d="M112 51C98 51 100 24 86 24M112 51H86M112 51C98 51 100 78 86 78" stroke="#e5484d" stroke-width="2.2" fill="none"/><rect x="56" y="18" width="30" height="12" rx="4" fill="#e5484d"/><rect x="56" y="45" width="30" height="12" rx="4" fill="#30a46c"/><rect x="56" y="72" width="30" height="12" rx="4" fill="#0090ff"/><path d="M56 24H44M56 78H44" stroke="#0090ff" stroke-width="1.6"/><rect x="18" y="19" width="26" height="10" rx="3" fill="none" stroke="#e5484d" stroke-width="1.4"/><rect x="18" y="73" width="26" height="10" rx="3" fill="none" stroke="#0090ff" stroke-width="1.4"/>',
  balanced: '<rect x="62" y="44" width="36" height="14" rx="5" fill="#16181c"/><path d="M98 51C110 51 108 36 118 36M98 51C110 51 108 66 118 66M62 51C50 51 52 36 42 36M62 51C50 51 52 66 42 66M80 44V26M80 58V76" stroke="#6e56cf" stroke-width="2" fill="none"/><rect x="118" y="30" width="28" height="11" rx="4" fill="#e5484d"/><rect x="118" y="61" width="28" height="11" rx="4" fill="#f76b15"/><rect x="14" y="30" width="28" height="11" rx="4" fill="#30a46c"/><rect x="14" y="61" width="28" height="11" rx="4" fill="#0090ff"/><rect x="66" y="14" width="28" height="11" rx="4" fill="#6e56cf"/><rect x="66" y="76" width="28" height="11" rx="4" fill="#d6409f"/>',
  down: '<rect x="62" y="12" width="36" height="14" rx="5" fill="#16181c"/><path d="M80 26C80 38 34 34 34 48M80 26V48M80 26C80 38 126 34 126 48" stroke="#6e56cf" stroke-width="2" fill="none"/><rect x="20" y="48" width="28" height="12" rx="4" fill="#e5484d"/><rect x="66" y="48" width="28" height="12" rx="4" fill="#30a46c"/><rect x="112" y="48" width="28" height="12" rx="4" fill="#0090ff"/><path d="M34 60C34 70 24 68 24 76M34 60C34 70 44 68 44 76M126 60V76" stroke="#8b8d98" stroke-width="1.4" fill="none"/><rect x="14" y="76" width="20" height="9" rx="3" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="36" y="76" width="20" height="9" rx="3" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="116" y="76" width="20" height="9" rx="3" fill="none" stroke="#0090ff" stroke-width="1.3"/>',
  org: '<rect x="62" y="12" width="36" height="14" rx="2" fill="#16181c"/><path d="M80 26V36H34V48M80 36V48M80 36H126V48" stroke="#8b8d98" stroke-width="1.6" fill="none"/><rect x="20" y="48" width="28" height="12" rx="2" fill="#e5484d"/><rect x="66" y="48" width="28" height="12" rx="2" fill="#30a46c"/><rect x="112" y="48" width="28" height="12" rx="2" fill="#0090ff"/><path d="M34 60V68H24V76M34 68H44V76M126 60V76" stroke="#8b8d98" stroke-width="1.4" fill="none"/><rect x="14" y="76" width="20" height="9" rx="2" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="36" y="76" width="20" height="9" rx="2" fill="none" stroke="#e5484d" stroke-width="1.3"/><rect x="116" y="76" width="20" height="9" rx="2" fill="none" stroke="#0090ff" stroke-width="1.3"/>'
};
const tplCard = (id, name, sub, on) => `<button data-tpl="${id}" class="${on ? 'on' : ''}"><svg viewBox="0 0 160 100">${TPLSVG[id]}</svg><span><b>${name}</b><small>${sub}</small></span></button>`;
$('#tpl').innerHTML = LAYS.slice(0, 2).map(l => tplCard(l[0], l[1], l[2])).join('');
$('#tpl2').innerHTML = LAYS.slice(2).map(l => tplCard(l[0], l[1], l[2])).join('');
let fsel = 'all';
const fname = id => store.folders.find(f => f.id === id)?.name;
const norm = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();
const mTitle = m => m.root.text.split('\n')[0];
const fmtT = t => { if (!t) return 'Mẫu'; const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? 'Hôm nay ' + d.toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'}) : d.toLocaleDateString('vi-VN'); };
/* Mỗi sơ đồ luôn nằm trong một thư mục. Lần đầu tạo sẵn 3 thư mục. */
function initFolders() {
  if (!store.fInit) {
    for (const nm of ['Hongvv', 'Minh Châu', 'Khác']) if (!store.folders.some(f => norm(f.name) === norm(nm))) store.folders.push({id: rid(), name: nm});
    store.fInit = 1;
  }
  if (!store.folders.length) store.folders.push({id: rid(), name: 'Khác'});
  for (const m of Object.values(store.maps)) if (!fname(m.folder)) m.folder = fallbackFolder();
  if (!fname(store.target)) store.target = store.folders[0].id;
  saveLocal();
}
const fallbackFolder = skip => (store.folders.find(f => f.id !== skip && norm(f.name) === 'khac') || store.folders.find(f => f.id !== skip)).id;
initFolders();
function mapRow(m, hit, showF) {
  const meta = hit ? '<span class="hit">Có ý: ' + esc(hit.slice(0, 40)) + '</span>' : `${count(m.root)} ý · ${fmtT(m.updated)}`;
  return `<div class="mrow${m.id === map.id && !ro ? ' on' : ''}"><button class="row" data-open="${m.id}"><span class="t"><b>${m.pin ? '<span class="pin">Ghim</span>' : ''}${esc(mTitle(m))}</b><small>${showF ? '<span class="fn">' + esc(fname(m.folder)) + '</span> · ' : ''}<span class="lay">${LAYN[m.layout]}</span> · ${meta}</small></span></button><button class="ib" data-act="${m.id}" aria-label="Thao tác với sơ đồ"><svg class="i" viewBox="0 0 24 24" style="stroke-width:3"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button></div>`;
}
function searchMaps(ms, q, hits) {
  return ms.filter(m => { if (norm(mTitle(m)).includes(q)) return true; let h = null; walk(m.root, n => { if (!h && (norm(n.text).includes(q) || (n.note && norm(n.note).includes(q)))) h = n.text; }); if (h) hits[m.id] = h; return !!h; });
}
function drawHome() {
  if (!fname(store.target)) store.target = store.folders[0].id;
  $('#target').innerHTML = store.folders.map(f => `<button data-t="${f.id}" class="${store.target === f.id ? 'on' : ''}">${esc(f.name)}</button>`).join('') + '<button data-t="add" class="add">+ Thư mục</button>';
  const ms = Object.values(store.maps).filter(m => !m.sample || Object.keys(store.maps).length < 3).sort((a, b) => b.updated - a.updated).slice(0, 6);
  $('#recH').hidden = !ms.length;
  $('#recent').innerHTML = ms.map(m => mapRow(m, null, true)).join('');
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
function showHome() { if (ed) endEdit(); closeSheet(); closeDrawer(); drawHome(); $('#home').hidden = false; $('#home').scrollTop = 0; }
function openDrawer() { if (ed) endEdit(); drawDrawer(); $('#drawer').hidden = false; }
function closeDrawer() { $('#drawer').hidden = true; }
function openMap(id) {
  if (ed) endEdit();
  closeDrawer();
  if (location.hash.startsWith('#v=')) history.replaceState(null, '', location.pathname);
  map = migrate(store.maps[id]); store.cur = id; saveLocal(); ro = false;
  sel = map.root.id; ssel = null; hist = []; fut = []; drawOn = false; tool = 'select'; polyDraft = null;
  $('#home').hidden = true; loadImgs(map).then(() => render());
  setView(view); fit();
}
function blankMap(layout, text = 'Chủ đề chính') { return {id: rid(), root: N(text), layout, shapes: [], updated: Date.now()}; }
function addMap(m) { migrate(m); if (!fname(m.folder)) m.folder = fname(store.target) ? store.target : fallbackFolder(); store.maps[m.id] = m; m.updated = Date.now(); saveLocal(); openMap(m.id); }
const tplClick = e => { const b = e.target.closest('[data-tpl]'); if (!b) return; const m = blankMap(b.dataset.tpl); addMap(m); setView('map'); fit(); edit(m.root.id, true); toast('Đã tạo trong thư mục ' + fname(m.folder)); };
$('#tpl').addEventListener('click', tplClick);
$('#tpl2').addEventListener('click', tplClick);
$('#bHome').addEventListener('click', openDrawer);
$('#hMenu').addEventListener('click', openDrawer);
$('#hAll').addEventListener('click', openDrawer);
$('#dClose').addEventListener('click', closeDrawer);
$('#dScrim').addEventListener('click', closeDrawer);
$('#dNew').addEventListener('click', () => { if (fname(fsel)) store.target = fsel; saveLocal(); showHome(); });
$('#dBackup').addEventListener('click', () => menuAct('backup'));
$('#q').addEventListener('input', drawDrawer);
const newFolder = then => ask('Thư mục mới', '', v => { const n = {id: rid(), name: v.slice(0, 60)}; store.folders.push(n); saveLocal(); then(n.id); }, 'Ví dụ: Tên người hoặc dự án');
$('#target').addEventListener('click', e => {
  const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return;
  if (t === 'add') return newFolder(id => { store.target = id; saveLocal(); drawHome(); });
  store.target = t; saveLocal(); drawHome();
});
$('#chips').addEventListener('click', e => {
  const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return;
  if (f === 'add') return newFolder(id => { fsel = id; drawDrawer(); });
  fsel = f; drawDrawer();
});
$('#fRen').addEventListener('click', () => { const f = store.folders.find(x => x.id === fsel); if (f) ask('Đổi tên thư mục', f.name, v => { f.name = v.slice(0, 60); saveLocal(); redraw(); }); });
$('#fDel').addEventListener('click', () => {
  const f = store.folders.find(x => x.id === fsel); if (!f || store.folders.length < 2) return;
  const n = Object.values(store.maps).filter(m => m.folder === f.id).length, to = fallbackFolder(f.id);
  confirmBox('Xóa thư mục “' + f.name + '”?', n ? n + ' sơ đồ bên trong vẫn được giữ, chuyển sang thư mục “' + fname(to) + '”.' : 'Thư mục đang trống.', 'Xóa thư mục', () => {
    store.folders = store.folders.filter(x => x.id !== f.id); Object.values(store.maps).forEach(m => { if (m.folder === f.id) m.folder = to; }); fsel = 'all'; saveLocal(); redraw();
  });
});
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
    if (a === 'del') confirmBox('Xóa sơ đồ này?', '“' + mTitle(m) + '” và ' + count(m.root) + ' ý bên trong sẽ bị xóa hẳn.', 'Xóa', () => {
      delete store.maps[m.id];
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
    <button class="row" data-a="backup"><span class="t">Sao lưu tất cả sơ đồ<small>Gồm cả thư mục, ảnh và tệp đính kèm</small></span></button>
    <label class="row" for="file"><span class="t">Mở file sao lưu hoặc dàn ý<small>.json, .md, .txt</small></span></label>
    <p class="hint">Máy tính: Tab = ý con, Enter = ý cùng cấp phía sau, Shift+Enter = phía trước, F2 = sửa, Delete = xóa, mũi tên để di chuyển, Ctrl+Z hoàn tác.</p>`, (a, b) => menuAct(a, b));
});
async function menuAct(a, b) {
  if (a === 'lay') { setLayout(b.dataset.l); closeSheet(); return; }
  if (a === 'expand' || a === 'collapse') { snap(); walk(map.root, (n, p, d) => { if (a === 'expand') delete n.collapsed; else if (d >= 1 && n.children.length) n.collapsed = true; }); commit(); closeSheet(); fit(); return; }
  if (a === 'copy') { try { await navigator.clipboard.writeText(outline(map.root)); toast('Đã sao chép dàn ý'); } catch (x) { toast('Trình duyệt chặn sao chép'); } closeSheet(); return; }
  if (a === 'exp') { closeSheet(); window.MMX.openExport(); return; }
  if (a === 'md') { saveFile({filename: fileName() + '.md', data: new Blob([outline(map.root)], {type: 'text/markdown'})}); return; }
  if (a === 'backup') {
    const ms = Object.values(store.maps).filter(m => !m.sample), assets = {};
    for (const m of ms) walk(m.root, n => { if (n.img) assets['a:' + n.img.id] = 1; (n.files || []).forEach(f => { assets['f:' + f.id] = 1; }); });
    for (const k of Object.keys(assets)) { const v = await idb.get(k).catch(() => null); if (!v) { delete assets[k]; continue; } assets[k] = typeof v === 'string' ? v : await fileToDataURL(v); }
    saveFile({filename: 'so-do-tu-duy-sao-luu-' + new Date().toLocaleDateString('vi-VN').replace(/\//g, '-') + '.json', data: new Blob([JSON.stringify({app: 'mindmap', v: 3, folders: store.folders, maps: ms, assets})], {type: 'application/json'})});
  }
}
const fileName = (m = map) => (mTitle(m).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'so-do').slice(0, 50);
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const t = await f.text(); closeSheet();
  try {
    const j = JSON.parse(t), list = Array.isArray(j) ? j : j.maps || (j.root ? [j] : []);
    if (Array.isArray(j.folders)) for (const fo of j.folders) if (fo && fo.id && fo.name && !fname(fo.id)) store.folders.push({id: String(fo.id), name: String(fo.name).slice(0, 60)});
    if (j.assets) for (const [k, v] of Object.entries(j.assets)) { if (typeof v !== 'string' || !/^data:/.test(v)) continue; if (k.startsWith('a:')) await idb.put(k, v); else if (k.startsWith('f:')) { const blob = await (await fetch(v)).blob().catch(() => null); if (blob) await idb.put(k, blob); } }
    let n = 0, same = 0, last = null;
    for (const m of list) if (m && m.root && m.root.text != null) {
      const old = m.id && store.maps[m.id];
      if (old && old.updated >= (m.updated || 0)) { same++; continue; }
      const id = m.id || rid(), nm = migrate({id, root: m.root, layout: m.layout, shapes: m.shapes, check: m.check, updated: m.updated || Date.now()});
      nm.folder = fname(String(m.folder)) ? String(m.folder) : fallbackFolder(); if (m.pin) nm.pin = true;
      store.maps[id] = nm; n++; last = id;
    }
    saveLocal();
    if (!n && same) { redraw(); return toast('Các sơ đồ trong file đều đã có sẵn'); }
    if (!n) throw 0;
    openMap(last); toast('Đã mở ' + n + ' sơ đồ');
  } catch (x) {
    const r = parseOutline(t); if (!r) return toast('Không đọc được file này');
    const m = blankMap('balanced'); m.root = r; map = m; r.children.forEach(k => { k.side = chooseSide(); }); addMap(m); toast('Đã tạo sơ đồ từ dàn ý');
  }
});

/* ================= Lưu file (Chia sẻ của iPhone) ================= */
let ready = null;
async function saveFile(f) {
  const file = new File([f.data], f.filename, {type: f.data.type || 'application/octet-stream'});
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file]}); closeSheet(); return; }
    catch (e) {
      if (e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') {
        ready = file;
        sheet('Tệp đã sẵn sàng', `<p class="hint" style="font-size:15px">${esc(f.filename)}</p><div class="btns"><button class="b pri" data-a="go">Lưu hoặc chia sẻ</button><button class="b" data-close>Đóng</button></div>`, async a => { if (a === 'go') { try { await navigator.share({files: [ready]}); } catch (x) {} closeSheet(); } });
        return;
      }
    }
  }
  const u = URL.createObjectURL(file), a = document.createElement('a');
  a.href = u; a.download = f.filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 8000); closeSheet();
}

/* ================= Chép link (chỉ xem) ================= */
const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const ub64 = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
async function packMap(m) {
  const r = deep(m.root); walk(r, n => { delete n.img; delete n.files; });
  const json = JSON.stringify({r, l: m.layout, s: m.shapes, c: !!m.check});
  const enc = new TextEncoder().encode(json);
  if (window.CompressionStream) { const cs = new Blob([enc]).stream().pipeThrough(new CompressionStream('deflate-raw')); return 'z' + b64u(new Uint8Array(await new Response(cs).arrayBuffer())); }
  return 'j' + b64u(enc);
}
async function unpack(s) {
  const k = s[0], u = ub64(s.slice(1));
  const bytes = k === 'z' ? new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : u;
  const j = JSON.parse(new TextDecoder().decode(bytes));
  return migrate({id: 'shared', root: j.r, layout: j.l || 'balanced', shapes: j.s || [], check: !!j.c, updated: 0});
}
$('#bShare').addEventListener('click', async () => {
  const link = location.origin + location.pathname + '#v=' + await packMap(map);
  const hasImg = (() => { let x = false; walk(map.root, n => { if (n.img || (n.files && n.files.length)) x = true; }); return x; })();
  sheet('Link chỉ xem', `<p class="hint" style="margin-top:0">Ai có link này đều mở xem được sơ đồ, không sửa được. Sơ đồ được nén ngay trong link nên không cần tài khoản.${hasImg ? ' Ảnh và tệp đính kèm không đi kèm link.' : ''}</p><div class="linkbox">${esc(link)}</div><div class="btns"><button class="b pri" data-a="copy">Sao chép link</button>${navigator.share ? '<button class="b" data-a="share">Chia sẻ…</button>' : ''}<button class="b" data-close>Đóng</button></div><p class="hint">Độ dài link: ${link.length.toLocaleString('vi-VN')} ký tự.</p>`, async a => {
    if (a === 'copy') { try { await navigator.clipboard.writeText(link); toast('Đã sao chép link'); closeSheet(); } catch (x) { toast('Trình duyệt chặn sao chép, hãy dùng Chia sẻ'); } }
    if (a === 'share') { try { await navigator.share({title: mTitle(map), url: link}); closeSheet(); } catch (x) {} }
  });
});
let homeMap = null;
async function openShared() {
  const h = location.hash; if (!h.startsWith('#v=')) return false;
  try {
    const m = await unpack(h.slice(3));
    homeMap = map; map = m; ro = true; sel = m.root.id; ssel = null; hist = []; fut = []; drawOn = false;
    $('#home').hidden = true; view = 'map'; listEl.hidden = true; svg.style.visibility = ''; render(); fit(); return true;
  } catch (x) { toast('Link chia sẻ bị hỏng hoặc không đầy đủ'); history.replaceState(null, '', location.pathname); return false; }
}
function leaveShared() { history.replaceState(null, '', location.pathname); ro = false; map = homeMap || store.maps[store.cur]; sel = map.root.id; showHome(); }
$('#bnSave').addEventListener('click', () => {
  const m = deep(map); m.id = rid(); m.updated = Date.now(); m.folder = fname(store.target) ? store.target : fallbackFolder(); history.replaceState(null, '', location.pathname); ro = false;
  store.maps[m.id] = m; saveLocal(); openMap(m.id); toast('Đã lưu vào sơ đồ của bạn');
});
$('#bnClose').addEventListener('click', leaveShared);
addEventListener('hashchange', () => { if (location.hash.startsWith('#v=')) openShared(); });

/* ================= Ảnh ================= */
async function loadImgs(m) {
  const need = []; walk(m.root, n => { if (n.img && !imgs[n.img.id]) need.push(n.img.id); });
  await Promise.all(need.map(async id => { try { const v = await idb.get('a:' + id); if (v) imgs[id] = v; } catch (x) {} }));
}
async function gcAssets() {
  try {
    const used = new Set();
    for (const m of Object.values(store.maps)) walk(m.root, n => { if (n.img) used.add('a:' + n.img.id); (n.files || []).forEach(f => used.add('f:' + f.id)); });
    for (const k of await idb.keys()) if (!used.has(k)) await idb.del(k);
  } catch (x) {}
}

/* ================= Khởi động ================= */
window.MM = {get map() { return map; }, get L() { return L; }, get sel() { return sel; }, get ro() { return ro; }, store, build, scene, shapeBoxes, imgs, find, deep, walk, count, sheet, closeSheet, toast, saveFile, opt, esc, fileName, mTitle, loadImgs, FF};
try { navigator.storage?.persist?.(); } catch (x) {}
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
new ResizeObserver(() => { if (view === 'map' && L.size) apply(); }).observe(main);
if (window.visualViewport) visualViewport.addEventListener('resize', () => { if (ed) placeEd(); });
const boot = async () => {
  gcAssets();
  await loadImgs(map);
  render(); fit();
  if (!(await openShared())) showHome();
};
(document.fonts?.ready || Promise.resolve()).then(boot, boot);
})();
