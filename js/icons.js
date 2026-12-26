// Bộ biểu tượng chèn vào ô. Mỗi biểu tượng vẽ trên lưới 24×24 bằng các phần tử đơn giản
// để hiển thị trên màn hình và xuất PDF/PNG giống hệt nhau.
// Phần tử: {d: đường SVG chỉ gồm M L C Q Z, f: màu tô, s: màu nét, w: độ dày}
//          {c: [cx, cy, r], f, s, w}  hình tròn
//          {t: 'chữ', x, y, z: cỡ, f, b: độ đậm}
(function () {
  const Y = '#f5b301', R = '#e5484d', G = '#30a46c', B = '#0090ff', K = '#16181c', W = '#ffffff', O = '#f76b15', GR = '#8b8d98';
  const oct = (cx, cy, r) => { let d = ''; for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; d += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2) + ' '; } return d + 'Z'; };
  const star = (cx, cy, R1, r1) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r1 : R1; d += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(2) + ' ' + (cy + rr * Math.sin(a)).toFixed(2) + ' '; } return d + 'Z'; };
  const pie = p => { // vòng tiến độ p ∈ [0,1]
    const out = [{c: [12, 12, 10], f: W, s: G, w: 2}];
    if (p >= 1) out.push({c: [12, 12, 7], f: G});
    else if (p > 0) {
      const a = -Math.PI / 2 + p * 2 * Math.PI, x = 12 + 7 * Math.cos(a), y = 12 + 7 * Math.sin(a);
      // cung xấp xỉ bằng nhiều đoạn thẳng nhỏ để tương thích mọi nơi vẽ
      let d = 'M12 12 L12 5 ';
      const n = Math.max(2, Math.ceil(p * 24));
      for (let i = 1; i <= n; i++) { const t = -Math.PI / 2 + (p * 2 * Math.PI) * i / n; d += 'L' + (12 + 7 * Math.cos(t)).toFixed(2) + ' ' + (12 + 7 * Math.sin(t)).toFixed(2) + ' '; }
      out.push({d: d + 'Z', f: G});
      void x; void y;
    }
    return out;
  };
  const prio = (n, col) => [{c: [12, 12, 10.2], f: col, s: W, w: 1.6}, {t: String(n), x: 12, y: 16.6, z: 13, f: W, b: 700}];

  const I = {
    star: {n: 'Ngôi sao', g: [{d: star(12, 12.6, 10.5, 4.6), f: Y, s: '#d99a00', w: 1}]},
    bolt: {n: 'Tia sét', g: [{d: 'M13.5 2 L4.5 13.5 L11 13.5 L9.5 22 L19.5 9.5 L13 9.5 Z', f: Y, s: '#d99a00', w: 1}]},
    flag: {n: 'Cờ', g: [{d: 'M5 22 L5 3', s: K, w: 2}, {d: 'M5.5 3.5 C9 2 11.5 6 15 4.5 C16.6 3.8 18 3.6 19.5 4 L19.5 13 C18 12.6 16.6 12.8 15 13.5 C11.5 15 9 11 5.5 12.5 Z', f: R}]},
    heart: {n: 'Trái tim', g: [{d: 'M12 21 C6 16.6 2.5 13.2 2.5 8.8 C2.5 5.9 4.7 3.8 7.4 3.8 C9.4 3.8 11 4.9 12 6.6 C13 4.9 14.6 3.8 16.6 3.8 C19.3 3.8 21.5 5.9 21.5 8.8 C21.5 13.2 18 16.6 12 21 Z', f: R}]},
    bulb: {n: 'Ý tưởng', g: [{d: 'M12 2.5 C8 2.5 5 5.4 5 9.2 C5 11.8 6.4 13.6 8 15 L8.8 17 L15.2 17 L16 15 C17.6 13.6 19 11.8 19 9.2 C19 5.4 16 2.5 12 2.5 Z', f: Y, s: '#d99a00', w: 1}, {d: 'M9 18.5 L15 18.5 L14.4 21.5 L9.6 21.5 Z', f: GR}]},

    warn: {n: 'Cảnh báo', g: [{d: 'M12 2.5 L22.5 20.5 L1.5 20.5 Z', f: Y, s: '#c78f00', w: 1.2}, {d: 'M12 8.5 L12 14', s: K, w: 2.4}, {c: [12, 17.3, 1.4], f: K}]},
    stop: {n: 'Dừng lại', g: [{d: oct(12, 12, 10.6), f: R}, {d: oct(12, 12, 8.8), s: W, w: 1.3}]},
    siren: {n: 'Báo động', g: [{d: 'M6 17 L6 12 C6 8.4 8.7 5.8 12 5.8 C15.3 5.8 18 8.4 18 12 L18 17 Z', f: R}, {d: 'M4 17 L20 17 L20 21 L4 21 Z', f: GR}, {d: 'M9 12.5 C9 10.3 10.3 9 12 9', s: W, w: 1.6}, {d: 'M12 1.5 L12 3.5 M4.5 4.5 L6 6 M19.5 4.5 L18 6', s: R, w: 1.6}]},
    sos: {n: 'SOS', g: [{d: 'M3 5 L21 5 C22.1 5 23 5.9 23 7 L23 17 C23 18.1 22.1 19 21 19 L3 19 C1.9 19 1 18.1 1 17 L1 7 C1 5.9 1.9 5 3 5 Z', f: R}, {t: 'SOS', x: 12, y: 15.4, z: 9.5, f: W, b: 700}]},
    work: {n: 'Đang thi công', g: [{d: 'M12 1.5 L22.5 12 L12 22.5 L1.5 12 Z', f: O, s: '#c95100', w: 1}, {c: [10.5, 7.6, 1.5], f: K}, {d: 'M9.5 10 L12 10.5 L13.5 14 L15.6 16.6 M12.4 13 L9.6 14.6 L8 17.2 M14 10.6 L16.6 9', s: K, w: 1.6}]},

    noent: {n: 'Cấm vào', g: [{c: [12, 12, 10.5], f: R}, {d: 'M6 10.4 L18 10.4 L18 13.6 L6 13.6 Z', f: W}]},
    ban: {n: 'Cấm', g: [{c: [12, 12, 9], s: R, w: 3}, {d: 'M5.6 5.6 L18.4 18.4', s: R, w: 3}]},
    xx: {n: 'Hủy', g: [{d: 'M4.5 4.5 L19.5 19.5 M19.5 4.5 L4.5 19.5', s: R, w: 3.6}]},

    done: {n: 'Xong', g: [{c: [12, 12, 10.5], f: G}, {d: 'M7 12.4 L10.5 15.8 L17.2 8.6', s: W, w: 2.4}]},
    doing: {n: 'Đang làm', g: [{c: [12, 12, 10.5], f: B}, {d: 'M9.5 7.5 L17 12 L9.5 16.5 Z', f: W}]},
    pause: {n: 'Tạm dừng', g: [{c: [12, 12, 10.5], f: GR}, {d: 'M8.6 7.5 L11 7.5 L11 16.5 L8.6 16.5 Z M13 7.5 L15.4 7.5 L15.4 16.5 L13 16.5 Z', f: W}]},
    p1: {n: 'Ưu tiên 1', g: prio(1, R)}, p2: {n: 'Ưu tiên 2', g: prio(2, O)}, p3: {n: 'Ưu tiên 3', g: prio(3, '#d99a00')},
    p4: {n: 'Ưu tiên 4', g: prio(4, B)}, p5: {n: 'Ưu tiên 5', g: prio(5, GR)},
    g0: {n: 'Tiến độ 0%', g: pie(0)}, g25: {n: 'Tiến độ 25%', g: pie(.25)}, g50: {n: 'Tiến độ 50%', g: pie(.5)},
    g75: {n: 'Tiến độ 75%', g: pie(.75)}, g100: {n: 'Tiến độ 100%', g: pie(1)}
  };
  const GROUPS = [
    ['Đánh dấu', ['star', 'bolt', 'flag', 'heart', 'bulb']],
    ['Cảnh báo', ['warn', 'stop', 'siren', 'sos', 'work']],
    ['Cấm, hủy', ['noent', 'ban', 'xx']],
    ['Trạng thái', ['done', 'doing', 'pause']],
    ['Ưu tiên', ['p1', 'p2', 'p3', 'p4', 'p5']],
    ['Tiến độ', ['g0', 'g25', 'g50', 'g75', 'g100']]
  ];
  window.MM_ICONS = {I, GROUPS};
})();
