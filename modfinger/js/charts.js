/* charts.js — fingering diagrams as SVG strings, in the style each family's books use.
   MF.charts.svg(inst, fingering, opts) -> '<svg…>'   MF.charts.text(inst, fingering) -> words. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;
  var INK = '#2b2140', PAPER = '#ffffff', ACCENT = '#a06bff', FAINT = '#d9d2e6';

  function f(n) { return Math.round(n * 10) / 10; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function open(w, h, label, cls) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" class="chart ' + (cls || '') +
      '" role="img" aria-label="' + esc(label) + '">';
  }
  function txt(x, y, s, size, opts) {
    opts = opts || {};
    return '<text x="' + f(x) + '" y="' + f(y) + '" font-size="' + size + '" text-anchor="' + (opts.anchor || 'middle') +
      '" fill="' + (opts.fill || INK) + '"' + (opts.bold ? ' font-weight="700"' : '') + ' font-family="system-ui, sans-serif">' + esc(s) + '</text>';
  }

  // ---- Woodwind key layouts: x, y in a 120 x 300 box. h = tone hole (circle), k = key.
  // w/hh = key size; lab = short label drawn on/near the key.
  var L = {};
  L.flute = {
    Bb: { k: 1, x: 18, y: 36, w: 14, hh: 10, lab: 'B♭' }, T: { k: 1, x: 18, y: 56, w: 16, hh: 14, lab: 'T' },
    1: { h: 1, x: 60, y: 50 }, 2: { h: 1, x: 60, y: 80 }, 3: { h: 1, x: 60, y: 110 },
    'G#': { k: 1, x: 90, y: 126, w: 16, hh: 10, lab: 'G♯' },
    Bbs: { k: 1, x: 34, y: 160, w: 10, hh: 14, lab: '' },
    4: { h: 1, x: 60, y: 160 }, Tr1: { k: 1, x: 84, y: 176, w: 10, hh: 10, lab: '' }, 5: { h: 1, x: 60, y: 190 },
    Tr2: { k: 1, x: 84, y: 206, w: 10, hh: 10, lab: '' }, 6: { h: 1, x: 60, y: 220 },
    Eb: { k: 1, x: 90, y: 244, w: 18, hh: 11, lab: 'E♭' },
    'C#': { k: 1, x: 50, y: 272, w: 16, hh: 11, lab: 'C♯' }, C: { k: 1, x: 70, y: 272, w: 16, hh: 11, lab: 'C' }
  };
  L.clarinet = {
    R: { k: 1, x: 18, y: 32, w: 14, hh: 10, lab: 'R' }, T: { h: 1, x: 18, y: 56, r: 8 },
    A: { k: 1, x: 60, y: 22, w: 16, hh: 9, lab: 'A' }, Ab: { k: 1, x: 86, y: 34, w: 14, hh: 9, lab: 'G♯' },
    1: { h: 1, x: 60, y: 58 }, Ebs: { k: 1, x: 80, y: 74, w: 6, hh: 12, lab: '' }, 2: { h: 1, x: 60, y: 88 }, 3: { h: 1, x: 60, y: 118 },
    LAb: { k: 1, x: 38, y: 140, w: 15, hh: 10, lab: 'A♭' }, '2H': { half: '2' }, LCs: { k: 1, x: 18, y: 140, w: 15, hh: 10, lab: 'C♯' },
    LE: { k: 1, x: 18, y: 158, w: 15, hh: 10, lab: 'E' }, LF: { k: 1, x: 38, y: 158, w: 15, hh: 10, lab: 'F' },
    LFs: { k: 1, x: 18, y: 176, w: 15, hh: 10, lab: 'F♯' },
    S1: { k: 1, x: 98, y: 138, w: 9, hh: 12, lab: '' }, S2: { k: 1, x: 98, y: 154, w: 9, hh: 12, lab: '' },
    S3: { k: 1, x: 98, y: 170, w: 9, hh: 12, lab: '' }, S4: { k: 1, x: 98, y: 186, w: 9, hh: 12, lab: '' },
    4: { h: 1, x: 60, y: 172 }, Bs: { k: 1, x: 80, y: 188, w: 6, hh: 12, lab: '' }, 5: { h: 1, x: 60, y: 202 }, 6: { h: 1, x: 60, y: 232 },
    RE: { k: 1, x: 80, y: 258, w: 15, hh: 10, lab: 'E' }, RF: { k: 1, x: 100, y: 258, w: 15, hh: 10, lab: 'F' },
    RFs: { k: 1, x: 80, y: 276, w: 15, hh: 10, lab: 'F♯' }, RAb: { k: 1, x: 100, y: 276, w: 15, hh: 10, lab: 'A♭' },
    LowEb: { k: 1, x: 48, y: 284, w: 18, hh: 10, lab: 'E♭' }
  };
  L.sax = {
    O: { k: 1, x: 16, y: 40, w: 14, hh: 10, lab: '8va' }, LowA: { k: 1, x: 16, y: 60, w: 14, hh: 10, lab: 'A' },
    Ff: { k: 1, x: 60, y: 24, w: 16, hh: 9, lab: 'F' },
    Pd: { k: 1, x: 94, y: 30, w: 14, hh: 10, lab: 'D' }, Pe: { k: 1, x: 104, y: 48, w: 14, hh: 10, lab: 'E♭' }, Pf: { k: 1, x: 94, y: 66, w: 14, hh: 10, lab: 'F' },
    1: { h: 1, x: 60, y: 50 }, Bis: { h: 1, x: 60, y: 67, r: 4 }, 2: { h: 1, x: 60, y: 84 }, 3: { h: 1, x: 60, y: 114 },
    'G#': { k: 1, x: 26, y: 128, w: 16, hh: 10, lab: 'G♯' }, LowCs: { k: 1, x: 18, y: 146, w: 15, hh: 10, lab: 'C♯' },
    LowB: { k: 1, x: 36, y: 146, w: 15, hh: 10, lab: 'B' }, LowBb: { k: 1, x: 27, y: 164, w: 15, hh: 10, lab: 'B♭' },
    Shi: { k: 1, x: 100, y: 158, w: 10, hh: 13, lab: '' }, Se: { k: 1, x: 100, y: 176, w: 10, hh: 13, lab: '' },
    Sb: { k: 1, x: 100, y: 194, w: 10, hh: 13, lab: '' }, Fsh: { k: 1, x: 100, y: 212, w: 10, hh: 13, lab: '' },
    4: { h: 1, x: 60, y: 176 }, 5: { h: 1, x: 60, y: 206 }, Fsalt: { k: 1, x: 80, y: 222, w: 8, hh: 8, lab: '' }, 6: { h: 1, x: 60, y: 236 },
    Eb: { k: 1, x: 70, y: 268, w: 16, hh: 11, lab: 'E♭' }, LowC: { k: 1, x: 90, y: 268, w: 16, hh: 11, lab: 'C' }
  };
  L.oboe = {
    O1: { k: 1, x: 18, y: 40, w: 14, hh: 10, lab: '8va' }, O2: { k: 1, x: 88, y: 36, w: 14, hh: 9, lab: '8va' },
    1: { h: 1, x: 60, y: 55 }, H: { half: '1' }, SB: { k: 1, x: 80, y: 70, w: 8, hh: 8, lab: '' }, 2: { h: 1, x: 60, y: 85 }, 3: { h: 1, x: 60, y: 115 },
    'G#': { k: 1, x: 24, y: 130, w: 16, hh: 10, lab: 'G♯' }, LBb: { k: 1, x: 16, y: 148, w: 15, hh: 10, lab: 'B♭' },
    LB: { k: 1, x: 34, y: 148, w: 15, hh: 10, lab: 'B' }, LEb: { k: 1, x: 16, y: 166, w: 15, hh: 10, lab: 'E♭' },
    LF: { k: 1, x: 34, y: 166, w: 15, hh: 10, lab: 'F' },
    SA: { k: 1, x: 98, y: 160, w: 9, hh: 12, lab: '' }, 'SG#': { k: 1, x: 98, y: 178, w: 9, hh: 12, lab: '' },
    4: { h: 1, x: 60, y: 175 }, 5: { h: 1, x: 60, y: 205 }, FR: { k: 1, x: 80, y: 220, w: 8, hh: 8, lab: '' }, 6: { h: 1, x: 60, y: 235 },
    Ban: { k: 1, x: 82, y: 246, w: 10, hh: 8, lab: '' },
    RC: { k: 1, x: 70, y: 270, w: 15, hh: 10, lab: 'C' }, RCs: { k: 1, x: 88, y: 270, w: 15, hh: 10, lab: 'C♯' },
    REb: { k: 1, x: 79, y: 287, w: 15, hh: 10, lab: 'E♭' }
  };
  L.bassoon = {
    Vd: { k: 1, x: 18, y: 22, w: 14, hh: 9, lab: 'D' }, Vb: { k: 1, x: 18, y: 36, w: 14, hh: 9, lab: 'B' },
    Va: { k: 1, x: 18, y: 50, w: 14, hh: 9, lab: 'A' }, W: { k: 1, x: 18, y: 68, w: 14, hh: 11, lab: 'W' },
    LTcs: { k: 1, x: 36, y: 60, w: 13, hh: 9, lab: 'C♯' },
    LTbb: { k: 1, x: 18, y: 98, w: 14, hh: 9, lab: 'B♭' }, LTb: { k: 1, x: 18, y: 112, w: 14, hh: 9, lab: 'B' },
    LTc: { k: 1, x: 18, y: 126, w: 14, hh: 9, lab: 'C' }, LTd: { k: 1, x: 18, y: 140, w: 14, hh: 9, lab: 'D' },
    1: { h: 1, x: 62, y: 50 }, H: { half: '1' }, Hq: { quarter: '1' }, Ht: { threeq: '1' },
    LEbS: { k: 1, x: 78, y: 66, w: 6, hh: 10, lab: '' }, 2: { h: 1, x: 62, y: 82 }, '2H': { half: '2' }, 3: { h: 1, x: 62, y: 114 },
    LEb: { k: 1, x: 88, y: 124, w: 15, hh: 10, lab: 'E♭' }, LCs: { k: 1, x: 88, y: 140, w: 15, hh: 10, lab: 'C♯' },
    RTe: { k: 1, x: 104, y: 166, w: 13, hh: 10, lab: 'E' }, RTfs: { k: 1, x: 104, y: 182, w: 13, hh: 10, lab: 'F♯' },
    RTgs: { k: 1, x: 104, y: 198, w: 13, hh: 10, lab: 'G♯' }, RTbb: { k: 1, x: 104, y: 214, w: 13, hh: 10, lab: 'B♭' },
    4: { h: 1, x: 62, y: 175 }, 5: { h: 1, x: 62, y: 205 }, RBbS: { k: 1, x: 78, y: 220, w: 6, hh: 10, lab: '' }, 6: { h: 1, x: 62, y: 235 },
    RF: { k: 1, x: 46, y: 268, w: 15, hh: 10, lab: 'F' }, RFs: { k: 1, x: 64, y: 268, w: 15, hh: 10, lab: 'F♯' },
    RGs: { k: 1, x: 82, y: 268, w: 15, hh: 10, lab: 'G♯' }
  };
  MF.KEYLAYOUTS = L;

  function woodwind(inst, fg, label) {
    var lay = L[fg.chart], closed = {}, partial = {};
    fg.keys.forEach(function (k) {
      var d = lay[k];
      if (d && d.half) partial[d.half] = 0.5;
      else if (d && d.quarter) partial[d.quarter] = 0.25;
      else if (d && d.threeq) partial[d.threeq] = 0.75;
      else closed[k] = true;
    });
    var out = [open(120, 300, label, 'chart-woodwind')];
    out.push('<line x1="30" x2="100" y1="146" y2="146" stroke="' + FAINT + '" stroke-dasharray="3 3"/>');
    Object.keys(lay).forEach(function (k) {
      var d = lay[k];
      if (!d.h && !d.k) return;
      if (k === 'LowA' && inst.id !== 'bari-sax') return;
      if (k === 'LowEb' && inst.id !== 'bass-clarinet') return;
      var on = !!closed[k];
      var stroke = 'stroke="' + INK + '" stroke-width="1.6"';
      if (d.h) {
        var r = d.r || 11;
        out.push('<circle cx="' + d.x + '" cy="' + d.y + '" r="' + r + '" fill="' + (on ? INK : PAPER) + '" ' + stroke + '/>');
        if (partial[k] && !on) {
          // partly covered hole: fill the covered share from the bottom
          var frac = partial[k], yTop = d.y + r - 2 * r * frac;
          out.push('<clipPath id="cp' + k + fg.chart + frac * 100 + '"><rect x="' + (d.x - r) + '" y="' + f(yTop) + '" width="' + 2 * r + '" height="' + f(2 * r * frac) + '"/></clipPath>' +
            '<circle cx="' + d.x + '" cy="' + d.y + '" r="' + r + '" fill="' + INK + '" clip-path="url(#cp' + k + fg.chart + frac * 100 + ')"/>');
        }
      } else {
        out.push('<rect x="' + f(d.x - d.w / 2) + '" y="' + f(d.y - d.hh / 2) + '" width="' + d.w + '" height="' + d.hh + '" rx="' +
          f(Math.min(d.w, d.hh) / 2.2) + '" fill="' + (on ? INK : PAPER) + '" ' + stroke + '/>');
        if (d.lab) out.push(txt(d.x, d.y + 3, d.lab, 7, { fill: on ? PAPER : INK }));
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  function valves(inst, fg, label) {
    var n = inst.valveCount || 3, w = 60 + n * 44 + (fg.thumb ? 50 : 0), out = [open(w, 110, label, 'chart-valves')];
    var pressed = fg.valves === '0' ? '' : fg.valves, x0 = 40;
    if (fg.thumb) {
      out.push('<rect x="14" y="30" width="34" height="34" rx="8" fill="' + INK + '" stroke="' + INK + '" stroke-width="2"/>' + txt(31, 52, 'T', 16, { fill: PAPER, bold: 1 }));
      x0 = 90;
    }
    for (var i = 1; i <= n; i++) {
      var on = pressed.indexOf(String(i)) >= 0, x = x0 + (i - 1) * 44;
      out.push('<circle cx="' + x + '" cy="44" r="17" fill="' + (on ? INK : PAPER) + '" stroke="' + INK + '" stroke-width="2.4"/>');
      out.push(txt(x, 50, String(i), 16, { fill: on ? PAPER : INK, bold: 1 }));
    }
    var words = fg.valves === '0' ? 'Open' : fg.valves.split('').join('-');
    out.push(txt(w / 2, 96, (fg.thumb ? 'Thumb + ' : '') + words, 16, { bold: 1 }));
    out.push('</svg>');
    return out.join('');
  }

  function slide(inst, fg, label) {
    var trig = /^T/.test(fg.position), pos = parseInt(fg.position.replace('T', ''), 10);
    var out = [open(300, 110, label, 'chart-slide')];
    out.push('<rect x="16" y="34" width="268" height="14" rx="7" fill="' + PAPER + '" stroke="' + INK + '" stroke-width="2"/>');
    for (var p = 1; p <= 7; p++) {
      var x = 26 + (p - 1) * 42;
      out.push('<line x1="' + x + '" x2="' + x + '" y1="28" y2="54" stroke="' + FAINT + '" stroke-width="2"/>' + txt(x, 70, String(p), 12));
    }
    var mx = 26 + (pos - 1) * 42;
    out.push('<circle cx="' + mx + '" cy="41" r="11" fill="' + (trig ? ACCENT : INK) + '"/>');
    out.push(txt(150, 98, trig ? 'Trigger + position ' + pos + ' (F side)' : 'Position ' + pos, 15, { bold: 1 }));
    out.push('</svg>');
    return out.join('');
  }

  function fingerboard(inst, fg, label) {
    var strings = inst.strings, n = strings.length, out = [open(200, 260, label, 'chart-fingerboard')];
    var x0 = 50, gap = 30;
    out.push('<rect x="' + (x0 - 14) + '" y="20" width="' + (gap * (n - 1) + 28) + '" height="200" rx="6" fill="#f4efe6" stroke="' + INK + '" stroke-width="1.5"/>');
    out.push('<line x1="' + (x0 - 14) + '" x2="' + (x0 + gap * (n - 1) + 14) + '" y1="22" y2="22" stroke="' + INK + '" stroke-width="4"/>');
    for (var i = 0; i < n; i++) {
      var x = x0 + i * gap, on = i === fg.stringIndex;
      out.push('<line x1="' + x + '" x2="' + x + '" y1="22" y2="220" stroke="' + (on ? ACCENT : INK) + '" stroke-width="' + (on ? 3.4 : 1.4) + '"/>');
      out.push(txt(x, 14, T.parse(strings[i]).letter, 12, { bold: on }));
    }
    var sx = x0 + fg.stringIndex * gap;
    if (fg.finger === '0') {
      out.push('<circle cx="' + sx + '" cy="34" r="8" fill="' + PAPER + '" stroke="' + ACCENT + '" stroke-width="3"/>');
    } else {
      var fy = Math.min(206, 26 + (fg.semis || 0) * 9);
      out.push('<circle cx="' + sx + '" cy="' + fy + '" r="13" fill="' + ACCENT + '"/>' + txt(sx, fy + 5, fg.finger.replace(/[^0-9]/g, ''), 14, { fill: PAPER, bold: 1 }));
    }
    var words = fg.finger === '0' ? fg.string + ' string, open' : fg.string + ' string, finger ' + fg.finger;
    out.push(txt(170, 240, words, 12, { anchor: 'end', bold: 1 }));
    out.push(txt(170, 255, fg.position === 'open string' ? '' : fg.position, 10, { anchor: 'end' }));
    out.push('</svg>');
    return out.join('');
  }

  function fretboard(inst, fg, label) {
    var n = inst.strings.length, start = fg.fret <= 4 ? 0 : Math.min(Math.max(1, fg.fret - 2), inst.frets - 5), count = 5;
    var W = 300, x0 = 34, fw = (W - x0 - 14) / count, gap = 16, y0 = 22, H = y0 + gap * (n - 1) + 50;
    var out = [open(W, H, label, 'chart-fretboard')];
    for (var i = 0; i < n; i++) {
      var y = y0 + i * gap, sNum = i + 1, on = sNum === fg.string;
      out.push('<line x1="' + x0 + '" x2="' + (W - 14) + '" y1="' + y + '" y2="' + y + '" stroke="' + (on ? ACCENT : INK) + '" stroke-width="' + (on ? 2.6 : 1.2) + '"/>');
      var o = T.parse(inst.strings[n - 1 - i]);
      out.push(txt(12, y + 4, o.letter, 10, { bold: on }));
    }
    for (var k = 0; k <= count; k++) {
      var x = x0 + k * fw;
      out.push('<line x1="' + f(x) + '" x2="' + f(x) + '" y1="' + y0 + '" y2="' + (y0 + gap * (n - 1)) + '" stroke="' + INK + '" stroke-width="' + (k === 0 && start === 0 ? 4 : 1.2) + '"/>');
      if (k < count) out.push(txt(x + fw / 2, y0 + gap * (n - 1) + 16, String(start + k + 1), 9, { fill: '#7a7090' }));
    }
    var yy = y0 + (fg.string - 1) * gap;
    if (fg.fret === 0) out.push('<circle cx="' + (x0 - 10) + '" cy="' + yy + '" r="5" fill="' + PAPER + '" stroke="' + ACCENT + '" stroke-width="2.4"/>');
    else {
      var cx = x0 + (fg.fret - start - 0.5) * fw;
      out.push('<circle cx="' + f(cx) + '" cy="' + yy + '" r="7" fill="' + ACCENT + '"/>');
    }
    out.push(txt(W / 2, H - 8, 'String ' + fg.string + ' (' + fg.stringName + '), ' + (fg.fret === 0 ? 'open' : 'fret ' + fg.fret), 13, { bold: 1 }));
    out.push('</svg>');
    return out.join('');
  }

  var BLACK = { 1: 1, 3: 1, 6: 1, 8: 1, 10: 1 };
  function keyboard(inst, fg, label, mallet) {
    // two-octave window starting at the C at or below the note (clamped to the range)
    var lo = MF.theory.parse(inst.range.full[0]).midi, hi = MF.theory.parse(inst.range.full[1]).midi;
    var start = fg.midi - (fg.midi % 12) - (fg.midi % 12 < 5 ? 12 : 0);
    start = Math.max(start, lo - (lo % 12));
    var end = Math.min(start + 24, hi);
    var whites = [];
    for (var m = start; m <= end; m++) if (!BLACK[m % 12]) whites.push(m);
    var ww = 300 / whites.length, out = [open(300, 120, label, mallet ? 'chart-mallet' : 'chart-keyboard')];
    var wx = {};
    whites.forEach(function (m, i) {
      var on = m === fg.midi, out_ = m < lo || m > hi;
      wx[m] = i * ww;
      out.push('<rect x="' + f(i * ww + 0.5) + '" y="' + (mallet ? 46 : 10) + '" width="' + f(ww - 1) + '" height="' + (mallet ? 64 : 90) + '" rx="' + (mallet ? 4 : 2) +
        '" fill="' + (on ? ACCENT : out_ ? '#eee' : PAPER) + '" stroke="' + INK + '" stroke-width="1"/>');
      if (m % 12 === 0) out.push(txt(i * ww + ww / 2, mallet ? 104 : 94, 'C' + (Math.floor(m / 12) - 1), 8, { fill: on ? PAPER : '#7a7090' }));
    });
    for (m = start; m <= end; m++) {
      if (!BLACK[m % 12] || wx[m - 1] == null) continue;
      var on = m === fg.midi, out_ = m < lo || m > hi;
      var x = wx[m - 1] + ww * 0.68;
      out.push('<rect x="' + f(x) + '" y="' + (mallet ? 6 : 10) + '" width="' + f(ww * 0.64) + '" height="' + (mallet ? 50 : 56) + '" rx="' + (mallet ? 4 : 2) +
        '" fill="' + (on ? ACCENT : out_ ? '#888' : INK) + '" stroke="' + INK + '" stroke-width="1"/>');
    }
    out.push('</svg>');
    return out.join('');
  }

  var PEDALS = ['D', 'C', 'B', 'E', 'F', 'G', 'A'];
  function harp(inst, fg, label) {
    var out = [open(300, 120, label, 'chart-harp')];
    var Y = { flat: 30, natural: 55, sharp: 80 };
    out.push(txt(18, 34, '♭', 13) + txt(18, 59, '♮', 13) + txt(18, 84, '♯', 13));
    PEDALS.forEach(function (p, i) {
      var x = 50 + i * 34 + (i >= 3 ? 18 : 0), on = p === fg.letter;
      out.push('<line x1="' + x + '" x2="' + x + '" y1="24" y2="86" stroke="' + FAINT + '" stroke-width="6" stroke-linecap="round"/>');
      if (on) out.push('<rect x="' + (x - 11) + '" y="' + (Y[fg.pedal] - 6) + '" width="22" height="12" rx="4" fill="' + ACCENT + '"/>');
      out.push(txt(x, 104, p, 12, { bold: on }));
    });
    out.push(txt(116, 116, 'left foot', 8, { fill: '#7a7090' }) + txt(238, 116, 'right foot', 8, { fill: '#7a7090' }));
    out.push('</svg>');
    return out.join('');
  }

  // Five drums, low to high from the player's left. Drums that reach the note are filled;
  // the dot shows how far up that drum's range the note sits.
  function timpani(inst, fg, label) {
    var out = [open(300, 120, label, 'chart-timpani')], x = 4;
    inst.drums.forEach(function (d) {
      var r = d.size * 0.92, cx = x + r, on = fg.sizes.indexOf(d.size) >= 0;
      var lo = T.parse(d.range[0]), hi = T.parse(d.range[1]);
      out.push('<circle cx="' + f(cx) + '" cy="' + f(66 - r) + '" r="' + f(r) + '" fill="' + (on ? ACCENT : PAPER) + '" stroke="' + (on ? INK : '#b9b0c9') + '" stroke-width="2"/>');
      out.push(txt(cx, 66 - r + 5, d.size + '″', 14, { bold: on, fill: on ? PAPER : '#7a7090' }));
      out.push('<line x1="' + f(cx - 20) + '" x2="' + f(cx + 20) + '" y1="82" y2="82" stroke="' + (on ? INK : FAINT) + '" stroke-width="3" stroke-linecap="round"/>');
      if (on) out.push('<circle cx="' + f(cx - 20 + 40 * (fg.midi - lo.midi) / (hi.midi - lo.midi)) + '" cy="82" r="5.5" fill="' + ACCENT + '" stroke="' + INK + '" stroke-width="1.5"/>');
      out.push(txt(cx, 103, T.pretty(lo) + '–' + T.pretty(hi), 11.5, { bold: on, fill: on ? INK : '#7a7090' }));
      x += 2 * r + 13.2;
    });
    out.push('</svg>');
    return out.join('');
  }

  var KEYNAME = { Eb: 'E♭', 'G#': 'G♯', 'C#': 'C♯', Bb: 'B♭' };
  function text(inst, fg) {
    switch (fg.kind) {
      case 'keys': return fg.keys.length ? fg.keys.map(function (k) { return KEYNAME[k] || k; }).join(' ') : 'All keys open';
      case 'valves': return (fg.thumb ? 'Thumb + ' : '') + (fg.valves === '0' ? 'Open' : (fg.valves.length > 1 ? 'Valves ' : 'Valve ') + fg.valves.split('').join('-'));
      case 'slide': return /^T/.test(fg.position) ? 'Trigger + position ' + fg.position.slice(1) : 'Position ' + fg.position;
      case 'string': return fg.finger === '0' ? fg.string + ' string, open' : fg.string + ' string, finger ' + fg.finger + ', ' + fg.position;
      case 'fret': return 'String ' + fg.string + ' (' + fg.stringName + '), ' + (fg.fret === 0 ? 'open' : 'fret ' + fg.fret);
      case 'key': return 'Key ' + T.bothNames(fg.midi) + (fg.midi === 60 ? ' (middle C)' : '');
      case 'bar': return 'Bar ' + T.bothNames(fg.midi);
      case 'drums': return fg.sizes.map(function (s) { return s + '″'; }).join(' or ') + ' drum';
      case 'harp': return fg.string + ' string, ' + fg.letter + ' pedal ' + fg.pedal;
    }
    return '';
  }

  function svg(inst, fg) {
    var label = text(inst, fg);
    switch (fg.kind) {
      case 'keys': return woodwind(inst, fg, label);
      case 'valves': return valves(inst, fg, label);
      case 'slide': return slide(inst, fg, label);
      case 'string': return fingerboard(inst, fg, label);
      case 'fret': return fretboard(inst, fg, label);
      case 'key': return keyboard(inst, fg, label, false);
      case 'bar': return keyboard(inst, fg, label, true);
      case 'drums': return timpani(inst, fg, label);
      case 'harp': return harp(inst, fg, label);
    }
    return '';
  }

  MF.charts = { svg: svg, text: text };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
