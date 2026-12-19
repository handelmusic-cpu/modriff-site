/* sheet.js — one note's printed review box, shared by the check sheets and the booklet. */
(function () {
  var MF = window.MF, T = MF.theory;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  // Chromatic full range; spelling-aware instruments also get the flat spelling.
  function notes(inst) {
    var out = [];
    MF.notesInRange(inst, 'full').forEach(function (n) {
      out.push(n);
      if (inst.spellingAware && n.acc === 1) out.push(T.fromMidiFlat(n.midi));
    });
    return out;
  }

  function cell(inst, n) {
    var fs = MF.fingerings(inst, n), c = T.concertLabel(inst, n), out = [];
    out.push('<div class="cell' + (MF.inRange(inst, n, 'beginner') ? ' beg' : '') + (fs[0] && fs[0].kind === 'keys' ? ' tall' : '') + '">');
    out.push('<div class="cell-top"><div class="nm"><b>' + T.pretty(n) + '</b>' + (c.same ? '' : ' <span>sounds ' + c.pretty + '</span>') + '</div>' +
      '<div class="ok">OK □</div></div>');
    out.push('<div class="mid"><div class="mini-staff">' +
      MF.staff.svg(n, MF.staff.pickClef(inst, n, null), { S: 6, width: 54, minPos: -4, maxPos: 12 }) + '</div>' +
      '<div class="ch">' + (fs[0] ? MF.charts.svg(inst, fs[0]) : '') + '</div></div>');
    if (fs[0]) out.push('<div class="tx">' + esc(MF.charts.text(inst, fs[0])) + '</div>');
    if (fs.length > 1) {
      out.push('<div class="al">' + fs.slice(1).map(function (fg, i) {
        return (i + 1) + ': ' + esc(MF.charts.text(inst, fg)) + (fg.label ? ' <i>(' + esc(fg.label) + ')</i>' : '');
      }).join('<br>') + '</div>');
    }
    out.push('</div>');
    return out.join('');
  }

  function legend(inst) {
    var keyset = MF.KEYSETS[inst.chart];
    if (!keyset) return '';
    return '<p class="legend"><b>Key names:</b> ' + Object.keys(keyset).map(function (k) {
      return '<b>' + esc(k) + '</b> ' + esc(keyset[k]);
    }).join(' · ') + '. Filled = closed/pressed.</p>';
  }

  MF.sheet = { esc: esc, notes: notes, cell: cell, legend: legend };
})();
