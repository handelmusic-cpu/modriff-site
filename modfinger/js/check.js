/* check.js — printable check sheet: every note of one instrument's full range on one
   page, primary chart drawn, alternates listed, with a box to mark OK or a fix. */
(function () {
  var MF = window.MF, T = MF.theory;
  var root = document.getElementById('sheet');
  var id = new URLSearchParams(location.search).get('i');
  var inst = id && MF.byId(id);

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  if (!inst) {
    var html = ['<h1>mõdFïnger check sheets</h1><p class="intro">One page per instrument. Open one and print it (every note of the full range fits on one page). Mark each box OK or write the fix.</p>'];
    MF.FAMILIES.forEach(function (fam) {
      var list = MF.instruments.filter(function (i) { return i.family === fam.id; });
      if (!list.length) return;
      html.push('<h2>' + esc(fam.name) + '</h2><ul class="index">');
      list.forEach(function (i) {
        html.push('<li><a href="check.html?i=' + encodeURIComponent(i.id) + '">' + esc(i.name) + '</a> <span class="n">' +
          MF.notesInRange(i, 'full').length + ' notes</span>' + (i.verifiedBy ? ' ✓ ' + esc(i.verifiedBy) : '') + '</li>');
      });
      html.push('</ul>');
    });
    html.push('<p class="back"><a href="./">Back to the app</a></p>');
    root.innerHTML = html.join('');
    return;
  }

  document.title = 'mõdFïnger check sheet — ' + inst.name;
  // Notes: chromatic full range; spelling-aware instruments also get the flat spelling.
  var notes = [];
  MF.notesInRange(inst, 'full').forEach(function (n) {
    notes.push(n);
    if (inst.spellingAware && n.acc === 1) notes.push(T.fromMidiFlat(n.midi));
  });
  var cols = Math.max(4, Math.ceil(Math.sqrt(notes.length * 0.9)));
  var rows = Math.ceil(notes.length / cols);

  var out = ['<header class="sheet-head"><h1>' + esc(inst.name) + ' <span class="sub">fingering check sheet</span></h1>',
    '<p class="meta">Written pitch, full range ' + T.pretty(T.parse(inst.range.full[0])) + '–' + T.pretty(T.parse(inst.range.full[1])) +
    ' · beginner ' + T.pretty(T.parse(inst.range.beginner[0])) + '–' + T.pretty(T.parse(inst.range.beginner[1])) +
    ' (shaded) · ' + notes.length + ' notes · Source: ' + esc(inst.source) + '</p>',
    '<p class="meta">Checked by: ____________________ Date: __________ <span class="noprint"> · <a href="check.html">All sheets</a> · <a href="./">App</a> · <button onclick="print()">Print</button></span></p></header>'];
  out.push('<div class="grid" style="--cols:' + cols + ';--rows:' + rows + '">');
  notes.forEach(function (n) {
    var fs = MF.fingerings(inst, n);
    var clef = MF.staff.pickClef(inst, n, null);
    var beg = MF.inRange(inst, n, 'beginner');
    var c = T.concertLabel(inst, n);
    out.push('<div class="cell' + (beg ? ' beg' : '') + (inst.chart === 'keys' || fs[0] && fs[0].kind === 'keys' ? ' tall' : '') + '">');
    out.push('<div class="cell-top"><div class="nm"><b>' + T.pretty(n) + '</b>' + (c.same ? '' : ' <span>sounds ' + c.pretty + '</span>') + '</div>' +
      '<div class="ok">OK □</div></div>');
    out.push('<div class="mid"><div class="mini-staff">' + MF.staff.svg(n, clef, { S: 6, width: 54, minPos: -4, maxPos: 12 }) + '</div>' +
      '<div class="ch">' + (fs[0] ? MF.charts.svg(inst, fs[0]) : '') + '</div></div>');
    if (fs[0]) out.push('<div class="tx">' + esc(MF.charts.text(inst, fs[0])) + '</div>');
    if (fs.length > 1) {
      out.push('<div class="al">' + fs.slice(1).map(function (fg, i) {
        return (i + 1) + ': ' + esc(MF.charts.text(inst, fg)) + (fg.label ? ' <i>(' + esc(fg.label) + ')</i>' : '');
      }).join('<br>') + '</div>');
    }
    out.push('</div>');
  });
  out.push('</div>');
  var keyset = MF.KEYSETS[inst.chart];
  if (keyset) {
    out.push('<p class="legend"><b>Key names:</b> ' + Object.keys(keyset).map(function (k) {
      return '<b>' + esc(k) + '</b> ' + esc(keyset[k]);
    }).join(' · ') + '. Filled = closed/pressed.</p>');
    root.classList.add('has-legend');
  }
  root.innerHTML = out.join('');
})();
