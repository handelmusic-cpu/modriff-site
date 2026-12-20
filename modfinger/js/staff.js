/* staff.js — one five-line staff with a clef and a single quarter note, as SVG.
   pos = half staff-spaces above the bottom line (0 = bottom line, 8 = top line). */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  function posOf(note, clef) {
    var c = MF.clefs[clef];
    return 2 * (c.line - 1) + (note.step - T.parse(c.ref).step);
  }

  function layout(note, clef) {
    var pos = posOf(note, clef), ledgers = [], p;
    for (p = -2; p >= pos; p -= 2) ledgers.push(p);
    for (p = 10; p <= pos; p += 2) ledgers.push(p);
    return { pos: pos, ledgers: ledgers, stemUp: pos < 4 };
  }

  // The clef the books use for this written note, unless the student pinned one of
  // the instrument's own clefs.
  function pickClef(inst, note, pinned) {
    var list = inst.clefs;
    for (var i = 0; i < list.length; i++) if (list[i].clef === pinned) return pinned;
    for (i = 0; i < list.length; i++) {
      var c = list[i];
      if ((!c.from || note.midi >= T.parse(c.from).midi) && (!c.to || note.midi <= T.parse(c.to).midi)) return c.clef;
    }
    return list[0].clef;
  }

  function f(n) { return Math.round(n * 100) / 100; }

  // Accidental glyphs drawn as plain strokes (no font needed), centred on (x, y), size S = staff space.
  function accidental(acc, x, y, S, color) {
    var s = 'stroke="' + color + '" fill="none" stroke-linecap="round"';
    if (acc === 1) {
      return '<g ' + s + '><path stroke-width="' + f(S * 0.1) + '" d="M' + f(x - S * 0.18) + ' ' + f(y - S * 1.1) + 'V' + f(y + S * 1.2) +
        'M' + f(x + S * 0.18) + ' ' + f(y - S * 1.2) + 'V' + f(y + S * 1.1) + '"/>' +
        '<path stroke-width="' + f(S * 0.26) + '" d="M' + f(x - S * 0.42) + ' ' + f(y - S * 0.2) + 'L' + f(x + S * 0.42) + ' ' + f(y - S * 0.5) +
        'M' + f(x - S * 0.42) + ' ' + f(y + S * 0.5) + 'L' + f(x + S * 0.42) + ' ' + f(y + S * 0.2) + '"/></g>';
    }
    if (acc === -1) {
      return '<g ' + s + ' stroke-width="' + f(S * 0.12) + '"><path d="M' + f(x - S * 0.3) + ' ' + f(y - S * 1.7) + 'V' + f(y + S * 0.5) +
        'C' + f(x + S * 0.2) + ' ' + f(y + S * 0.1) + ' ' + f(x + S * 0.55) + ' ' + f(y - S * 0.45) + ' ' + f(x + S * 0.15) + ' ' + f(y - S * 0.5) +
        'C' + f(x - S * 0.05) + ' ' + f(y - S * 0.52) + ' ' + f(x - S * 0.2) + ' ' + f(y - S * 0.35) + ' ' + f(x - S * 0.3) + ' ' + f(y - S * 0.2) + '"/></g>';
    }
    if (acc === 0) {
      return '<g ' + s + '><path stroke-width="' + f(S * 0.1) + '" d="M' + f(x - S * 0.25) + ' ' + f(y - S * 1.3) + 'V' + f(y + S * 0.45) +
        'M' + f(x + S * 0.25) + ' ' + f(y - S * 0.45) + 'V' + f(y + S * 1.3) + '"/>' +
        '<path stroke-width="' + f(S * 0.24) + '" d="M' + f(x - S * 0.25) + ' ' + f(y - S * 0.25) + 'L' + f(x + S * 0.25) + ' ' + f(y - S * 0.45) +
        'M' + f(x - S * 0.25) + ' ' + f(y + S * 0.45) + 'L' + f(x + S * 0.25) + ' ' + f(y + S * 0.25) + '"/></g>';
    }
    return '';
  }

  // opts: S (staff space px, default 14), width, minPos/maxPos (vertical room in pos units),
  // showNatural (draw ♮ on naturals), color, noteColor, className,
  // also (the same pitch's other spelling, drawn beside the note).
  function svg(note, clef, opts) {
    opts = opts || {};
    var S = opts.S || 14, color = opts.color || '#2b2140', noteColor = opts.noteColor || color;
    var notes = [note].concat(opts.also ? [opts.also] : []), lays = notes.map(function (n) { return layout(n, clef); });
    var minPos = opts.minPos != null ? opts.minPos : -6, maxPos = opts.maxPos != null ? opts.maxPos : 14;
    lays.forEach(function (l) { minPos = Math.min(minPos, l.pos - 8); maxPos = Math.max(maxPos, l.pos + 8); });
    var H = f((maxPos - minPos) / 2 * S + S);
    var W = opts.width || S * 12;
    var yOf = function (p) { return f(S / 2 + (maxPos - p) * S / 2); };
    var x0 = S * 0.4, x1 = W - S * 0.4;
    var out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f(W) + ' ' + H + '" width="' + f(W) + '" height="' + H + '"' +
      (opts.className ? ' class="' + opts.className + '"' : '') + ' role="img" aria-label="' + notes.map(T.pretty).join(' or ') + ' on a ' + MF.clefs[clef].label.toLowerCase() + ' staff">'];
    for (var p = 0; p <= 8; p += 2) out.push('<line x1="' + f(x0) + '" x2="' + f(x1) + '" y1="' + yOf(p) + '" y2="' + yOf(p) + '" stroke="' + color + '" stroke-width="' + f(S * 0.08) + '"/>');
    var c = MF.clefs[clef];
    out.push('<path fill="' + color + '" d="' + c.shape.d + '" transform="translate(' + f(x0 + S * 0.5) + ' ' + yOf(2 * (c.line - 1)) + ') scale(' + S + ')"/>');
    notes.forEach(function (n, i) {
      var lay = lays[i], nx = W * (notes.length > 1 ? [0.5, 0.86][i] : 0.62), ny = yOf(lay.pos), rx = S * 0.66, ry = S * 0.46;
      lay.ledgers.forEach(function (lp) {
        out.push('<line x1="' + f(nx - rx * 1.7) + '" x2="' + f(nx + rx * 1.7) + '" y1="' + yOf(lp) + '" y2="' + yOf(lp) + '" stroke="' + color + '" stroke-width="' + f(S * 0.1) + '"/>');
      });
      if (n.acc !== 0 || opts.showNatural) out.push(accidental(n.acc, nx - rx - S * 0.9, ny, S, noteColor));
      out.push('<ellipse cx="' + f(nx) + '" cy="' + ny + '" rx="' + f(rx) + '" ry="' + f(ry) + '" fill="' + noteColor + '" transform="rotate(-20 ' + f(nx) + ' ' + ny + ')"/>');
      // Stem: 3.5 spaces, extended to the middle line for notes far from the staff.
      var sw = f(S * 0.1), endPos;
      if (lay.stemUp) {
        endPos = Math.max(lay.pos + 7, 4);
        out.push('<line x1="' + f(nx + rx - sw / 2) + '" x2="' + f(nx + rx - sw / 2) + '" y1="' + f(ny - S * 0.15) + '" y2="' + yOf(endPos) + '" stroke="' + noteColor + '" stroke-width="' + sw + '"/>');
      } else {
        endPos = Math.min(lay.pos - 7, 4);
        out.push('<line x1="' + f(nx - rx + sw / 2) + '" x2="' + f(nx - rx + sw / 2) + '" y1="' + f(ny + S * 0.15) + '" y2="' + yOf(endPos) + '" stroke="' + noteColor + '" stroke-width="' + sw + '"/>');
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  MF.staff = { layout: layout, pickClef: pickClef, svg: svg, posOf: posOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
