/* Xuất sơ đồ ra PDF (dạng vector, chữ chọn được) hoặc PNG.
   Dùng chung "cảnh" do js/app.js dựng, nên file xuất ra giống hệt những gì đang thấy. */
(function () {
'use strict';
const M = window.MM, $ = s => document.querySelector(s);
const LIGHT = {'@ink': '#16181c', '@paper': '#ffffff', '@root': '#16181c', '@rootInk': '#ffffff', '@mute': '#6a6f78', '@sel': '#0b6bcb'};
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const v = parseInt(h.slice(0, 6), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
function rgb(c) {
  if (c == null || c === 'transparent' || c === 'none') return null;
  if (typeof c === 'object') { const a = hex(LIGHT[c.mix] || c.mix); return a.map(v => Math.round(v * c.a + 255 * (1 - c.a))); }
  if (c[0] === '@') c = LIGHT[c] || '#16181c';
  return hex(c);
}
const css = a => `rgb(${a[0]},${a[1]},${a[2]})`;

/* ---------- Chọn phần cần xuất ---------- */
function collect(scope) {
  const map = M.map, r = M.build(map), L = r.L;
  const items = M.scene(map, L, {ui: 0, check: map.check, ro: true});
  let keep = null, skipEdge = null;
  if (scope === 'branch' && M.sel && M.sel !== map.root.id) {
    const f = M.find(M.sel); keep = new Set();
    if (f) M.walk(f.n, n => { keep.add(n.id); });
    skipEdge = M.sel;
  }
  const out = [];
  for (const it of items) {
    const [k, ...rest] = String(it.g).split(':'), id = rest.pop();
    if (it.ui) continue;
    if (keep) {
      if (k === 's') continue;
      if (!keep.has(id) || (k === 'e' && id === skipEdge)) continue;
    }
    out.push(it);
  }
  // hình vẽ khi xuất một nhánh: giữ những hình nằm gọn trong nhánh
  if (keep) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const id of keep) { const o = L.get(id); if (o) { x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h); } }
    const sb = M.shapeBoxes(map, L, {}), ok = new Set();
    for (const s of map.shapes || []) { const b = sb[s.id]; if (b && b.x >= x0 - 60 && b.y >= y0 - 60 && b.x + b.w <= x1 + 60 && b.y + b.h <= y1 + 60) ok.add(s.id); }
    const sh = items.filter(it => !it.ui && String(it.g).startsWith('s:') && ok.has(String(it.g).slice(2)));
    const under = sh.filter(it => { const s = map.shapes.find(q => 's:' + q.id === it.g); return s && /rect|ell|poly/.test(s.t); });
    out.unshift(...under); out.push(...sh.filter(it => !under.includes(it)));
  }
  return {items: out, bounds: boundsOf(out)};
}
function boundsOf(items) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const add = (x, y, p = 0) => { x0 = Math.min(x0, x - p); y0 = Math.min(y0, y - p); x1 = Math.max(x1, x + p); y1 = Math.max(y1, y + p); };
  for (const it of items) {
    if (it.t === 'p') { const p = (it.w || 0) / 2 + (it.sh ? 8 : 0); for (const c of it.c) for (let i = 1; i < c.length; i += 2) add(c[i], c[i + 1], p); }
    else if (it.t === 'i') { add(it.x, it.y); add(it.x + it.w, it.y + it.h); }
    else if (it.t === 't') { const w = it.s.length * it.z * .62, g = it.gl ? it.gl.w : 0; const xa = it.a === 'middle' ? it.x - w / 2 : it.a === 'end' ? it.x - w : it.x; add(xa - g, it.y - it.z - g); add(xa + w + g, it.y + it.z * .35 + g); }
  }
  if (x0 > x1) { x0 = y0 = 0; x1 = y1 = 100; }
  return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
}
// Chỉnh lại khung theo độ rộng chữ thật
function measureFix(items, b, measure) {
  let {x, y, w, h} = b, x1 = x + w, y1 = y + h;
  for (const it of items) if (it.t === 't') {
    const tw = measure(it), g = it.gl ? it.gl.w : 0, xa = it.a === 'middle' ? it.x - tw / 2 : it.a === 'end' ? it.x - tw : it.x;
    x = Math.min(x, xa - g); x1 = Math.max(x1, xa + tw + g);
  }
  return {x, y, w: x1 - x, h: y1 - y};
}

/* ---------- Vẽ ra canvas (PNG) ---------- */
const FF = '"Be Vietnam Pro",system-ui,sans-serif';
function cpath(ctx, c) {
  ctx.beginPath();
  for (const a of c) {
    if (a[0] === 'M') ctx.moveTo(a[1], a[2]); else if (a[0] === 'L') ctx.lineTo(a[1], a[2]);
    else if (a[0] === 'C') ctx.bezierCurveTo(a[1], a[2], a[3], a[4], a[5], a[6]); else if (a[0] === 'Q') ctx.quadraticCurveTo(a[1], a[2], a[3], a[4]);
    else if (a[0] === 'Z') ctx.closePath();
  }
}
async function toPNG(sc, mult) {
  const fonts = new Set(sc.items.filter(i => i.t === 't').map(i => `${i.it ? 'italic ' : ''}${i.b} 16px "Be Vietnam Pro"`));
  await Promise.all([...fonts].map(f => document.fonts.load(f, 'Aă').catch(() => {})));
  const m0 = document.createElement('canvas').getContext('2d');
  const b0 = measureFix(sc.items, sc.bounds, it => { m0.font = `${it.it ? 'italic ' : ''}${it.b} ${it.z}px ${FF}`; return m0.measureText(it.s).width; });
  const pad = 36, W = b0.w + pad * 2, H = b0.h + pad * 2;
  let k = mult; const maxPx = 16e6, maxSide = 16000;
  if (W * H * k * k > maxPx) k = Math.sqrt(maxPx / (W * H));
  k = Math.min(k, maxSide / W, maxSide / H);
  const cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.scale(k, k); ctx.translate(pad - b0.x, pad - b0.y);
  const imgs = {};
  await Promise.all(sc.items.filter(i => i.t === 'i' && i.src).map(i => new Promise(r => { const im = new Image(); im.onload = () => { imgs[i.src] = im; r(); }; im.onerror = r; im.src = i.src; })));
  for (const it of sc.items) {
    if (it.t === 'p') {
      const f = rgb(it.f), s = rgb(it.s);
      if (!f && !(s && it.w)) continue;
      cpath(ctx, it.c);
      ctx.save();
      if (it.sh) { ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 8 * k; ctx.shadowOffsetY = 3 * k; }
      if (f) { ctx.fillStyle = css(f); ctx.fill(); }
      if (it.sh && f) { ctx.shadowColor = 'transparent'; }
      if (s && it.w) { ctx.strokeStyle = css(s); ctx.lineWidth = it.w; ctx.lineCap = it.cap || 'butt'; ctx.lineJoin = it.join || 'miter'; ctx.setLineDash(it.dash || []); ctx.stroke(); }
      ctx.restore();
    } else if (it.t === 't') {
      ctx.font = `${it.it ? 'italic ' : ''}${it.b} ${it.z}px ${FF}`; ctx.textAlign = it.a === 'middle' ? 'center' : it.a === 'end' ? 'right' : 'left'; ctx.textBaseline = 'alphabetic';
      if (it.gl) { ctx.strokeStyle = it.gl.c; ctx.lineWidth = it.gl.w; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.strokeText(it.s, it.x, it.y); }
      ctx.fillStyle = css(rgb(it.f) || [22, 24, 28]); ctx.fillText(it.s, it.x, it.y);
    } else if (it.t === 'i') {
      const im = imgs[it.src];
      if (im) { const r = Math.max(it.w / im.naturalWidth, it.h / im.naturalHeight), sw = it.w / r, sh = it.h / r; ctx.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, it.x, it.y, it.w, it.h); }
    }
  }
  return new Promise(r => cv.toBlob(r, 'image/png'));
}

/* ---------- Vẽ ra PDF ---------- */
let libP = null;
const loadLib = () => libP || (libP = new Promise((res, rej) => {
  if (window.jspdf) return res(window.jspdf);
  const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = () => res(window.jspdf); s.onerror = () => { libP = null; rej(new Error('lib')); }; document.head.appendChild(s);
}));
const FONTS = {'400': 'Regular', '500': 'Medium', '600': 'SemiBold', '700': 'Bold', 'i400': 'Italic', 'i700': 'BoldItalic'};
const fontCache = {};
const fkey = it => it.it ? (it.b >= 600 ? 'i700' : 'i400') : String(it.b >= 650 ? 700 : it.b >= 550 ? 600 : it.b >= 450 ? 500 : 400);
async function fontB64(k) {
  if (fontCache[k]) return fontCache[k];
  const buf = new Uint8Array(await (await fetch('pdf-fonts/BeVietnamPro-' + FONTS[k] + '.ttf')).arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
  return (fontCache[k] = btoa(s));
}
const PAPER = {fit: null, a4l: [841.89, 595.28], a4p: [595.28, 841.89], a3l: [1190.55, 841.89]};
async function toPDF(sc, paper, title) {
  const {jsPDF} = await loadLib();
  const keys = [...new Set(sc.items.filter(i => i.t === 't').map(fkey))];
  const b64 = {}; for (const k of keys) b64[k] = await fontB64(k);
  const mk = (w, h) => new jsPDF({unit: 'pt', format: [w, h], orientation: w > h ? 'l' : 'p', compress: true});
  let doc = mk(100, 100);
  const reg = d => { for (const k of keys) { d.addFileToVFS('BVP' + k + '.ttf', b64[k]); d.addFont('BVP' + k + '.ttf', 'BVP' + k, 'normal', 'Identity-H'); } };
  reg(doc);
  const meas = it => { doc.setFont('BVP' + fkey(it), 'normal'); doc.setFontSize(it.z); return doc.getTextWidth(it.s); };
  const b0 = measureFix(sc.items, sc.bounds, meas);
  let pw, ph, s, ox, oy;
  if (!PAPER[paper]) { s = .75; const pad = 28; pw = b0.w * s + pad * 2; ph = b0.h * s + pad * 2; const mx = 14000; if (Math.max(pw, ph) > mx) { const f = mx / Math.max(pw, ph); s *= f; pw = b0.w * s + pad * 2; ph = b0.h * s + pad * 2; } ox = pad; oy = pad; }
  else { [pw, ph] = PAPER[paper]; const pad = 30; s = Math.min((pw - pad * 2) / b0.w, (ph - pad * 2) / b0.h, 1.2); ox = (pw - b0.w * s) / 2; oy = (ph - b0.h * s) / 2; }
  doc = mk(pw, ph); reg(doc);
  doc.setProperties({title, creator: 'Sơ đồ tư duy'});
  const X = x => ox + (x - b0.x) * s, Y = y => oy + (y - b0.y) * s;
  const path = (c, dx = 0, dy = 0) => {
    let cx = 0, cy = 0, sx = 0, sy = 0;
    for (const a of c) {
      if (a[0] === 'M') { doc.moveTo(X(a[1]) + dx, Y(a[2]) + dy); cx = sx = a[1]; cy = sy = a[2]; }
      else if (a[0] === 'L') { doc.lineTo(X(a[1]) + dx, Y(a[2]) + dy); cx = a[1]; cy = a[2]; }
      else if (a[0] === 'C') { doc.curveTo(X(a[1]) + dx, Y(a[2]) + dy, X(a[3]) + dx, Y(a[4]) + dy, X(a[5]) + dx, Y(a[6]) + dy); cx = a[5]; cy = a[6]; }
      else if (a[0] === 'Q') { const q1x = cx + 2 / 3 * (a[1] - cx), q1y = cy + 2 / 3 * (a[2] - cy), q2x = a[3] + 2 / 3 * (a[1] - a[3]), q2y = a[4] + 2 / 3 * (a[2] - a[4]); doc.curveTo(X(q1x) + dx, Y(q1y) + dy, X(q2x) + dx, Y(q2y) + dy, X(a[3]) + dx, Y(a[4]) + dy); cx = a[3]; cy = a[4]; }
      else if (a[0] === 'Z') { doc.close(); cx = sx; cy = sy; }
    }
  };
  const CAP = {round: 'round', butt: 'butt', square: 'square'}, JOIN = {round: 'round', miter: 'miter', bevel: 'bevel'};
  for (const it of sc.items) {
    if (it.t === 'p') {
      const f = rgb(it.f), st = rgb(it.s), w = (it.w || 0) * s;
      if (!f && !(st && w)) continue;
      if (it.sh && f) { doc.setFillColor(226, 226, 226); doc.setLineDashPattern([], 0); path(it.c, 0, 2.6 * s); doc.fill(); }
      if (f) doc.setFillColor(...f);
      if (st && w) { doc.setDrawColor(...st); doc.setLineWidth(w); doc.setLineCap(CAP[it.cap] || 'butt'); doc.setLineJoin(JOIN[it.join] || 'miter'); doc.setLineDashPattern(it.dash ? it.dash.map(v => Math.max(.01, v * s)) : [], 0); }
      path(it.c);
      if (f && st && w) doc.fillStroke(); else if (f) doc.fill(); else doc.stroke();
    } else if (it.t === 't') {
      doc.setFont('BVP' + fkey(it), 'normal'); doc.setFontSize(it.z * s);
      const opt = {align: it.a === 'middle' ? 'center' : it.a === 'end' ? 'right' : 'left', baseline: 'alphabetic'};
      if (it.gl) { doc.setLineDashPattern([], 0); doc.setDrawColor(...rgb(it.gl.c)); doc.setLineWidth(it.gl.w * s); doc.setLineJoin('round'); doc.text(it.s, X(it.x), Y(it.y), Object.assign({renderingMode: 'stroke'}, opt)); }
      doc.setTextColor(...(rgb(it.f) || [22, 24, 28]));
      doc.text(it.s, X(it.x), Y(it.y), Object.assign({renderingMode: 'fill'}, opt));
    } else if (it.t === 'i' && it.src) {
      try { doc.addImage(it.src, /^data:image\/png/.test(it.src) ? 'PNG' : 'JPEG', X(it.x), Y(it.y), it.w * s, it.h * s); } catch (e) {}
    }
  }
  return new Blob([doc.output('arraybuffer')], {type: 'application/pdf'});
}

/* ---------- Bảng xuất file ---------- */
const st = {fmt: 'pdf', scope: 'all', paper: 'fit', mult: 2};
function openExport() {
  const branchOK = M.sel && M.sel !== M.map.root.id && !!M.find(M.sel);
  if (!branchOK) st.scope = 'all';
  const draw = () => {
    const f = branchOK ? M.find(M.sel) : null;
    M.sheet('Xuất sơ đồ', `<h3>Định dạng</h3>${M.opt('fmt', [['pdf', 'PDF (vector, nét căng)'], ['png', 'Ảnh PNG']], st.fmt)}
      <h3>Phạm vi</h3>${M.opt('scope', [['all', 'Cả sơ đồ'], ...(branchOK ? [['branch', 'Nhánh đang chọn']] : [])], st.scope)}
      ${st.scope === 'branch' && f ? `<p class="hint">Nhánh “${M.esc(f.n.text.slice(0, 40))}”</p>` : ''}
      ${st.fmt === 'pdf' ? `<h3>Khổ giấy</h3>${M.opt('paper', [['fit', 'Vừa sơ đồ'], ['a4l', 'A4 ngang'], ['a4p', 'A4 dọc'], ['a3l', 'A3 ngang']], st.paper)}` : `<h3>Độ nét</h3>${M.opt('mult', [[2, 'Gấp 2 (rõ)'], [4, 'Gấp 4 (in to)']], st.mult)}`}
      <p class="hint">Xuất đúng như đang thấy: bố cục, màu, dấu ngoặc, nhánh đang thu gọn${M.map.check ? ', ô đánh dấu checklist' : ''}. Nền trắng.</p>
      <div class="btns"><button class="b pri" data-a="go">Xuất file</button><button class="b" data-close>Hủy</button></div>`, async a => {
      if (a === 'go') return go();
      const [k, v] = a.split(':'); st[k] = k === 'mult' ? +v : v; draw();
    });
  };
  draw();
}
let busy = false;
async function go() {
  if (busy) return; busy = true;
  const btn = $('#shB [data-a="go"]'); if (btn) { btn.disabled = true; btn.textContent = 'Đang tạo file…'; }
  try {
    const sc = collect(st.scope), name = M.fileName() + (st.scope === 'branch' ? '-nhanh' : '');
    const blob = st.fmt === 'pdf' ? await toPDF(sc, st.paper, M.mTitle(M.map)) : await toPNG(sc, st.mult);
    if (!blob) throw new Error('blob');
    await M.saveFile({filename: name + '.' + st.fmt, data: blob});
  } catch (e) {
    console.error(e); M.toast('Chưa tạo được file, thử lại nhé'); if (btn) { btn.disabled = false; btn.textContent = 'Xuất file'; }
  } finally { busy = false; }
}
window.MMX = {openExport, collect, toPNG, toPDF};
$('#bExport').addEventListener('click', openExport);
})();
