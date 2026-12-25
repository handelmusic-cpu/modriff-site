/* booklet.js — the printed version of one review packet (booklet.html?p=sax): the same
   notes as review.html, on US Letter pages, unsure notes marked with a star. */
(function () {
  var MF = window.MF, S = MF.sheet, esc = S.esc;
  var root = document.getElementById('sheet');
  var packet = MF.packetById(new URLSearchParams(location.search).get('p'));
  if (!packet) { location.replace('review.html'); return; }
  document.title = 'mõdFïnger review — ' + packet.name;

  // Most boxes per page by chart shape: [columns, rows].
  var GRID = { keys: [5, 4], valves: [5, 7], slide: [4, 7], fingerboard: [5, 5], fretboard: [4, 7], keyboard: [4, 8], mallet: [4, 8], harp: [4, 8], timpani: [4, 7] };
  var pages = [];
  function page(kind, head, grid, foot) {
    pages.push('<section class="page k-' + kind + '">' + head + grid + foot + '<p class="foot"><span>mõdFïnger review: ' + esc(packet.name) + '</span><span>Page ' + (pages.length + 1) + '</span></p></section>');
  }

  var unsure = packet.sections.some(function (s) { return s.unsure.length; });
  var intro = '<h1>' + esc(packet.name) + '</h1><p class="who">Checked by ______________________________ &nbsp; Date ______________</p>' +
    '<p class="first">These charts are for a free fingering app for students, and no player has checked them yet. Tick OK or write the fix in the box. ' +
    (unsure ? '<b>★ marks the notes we are least sure of. Start there.</b> ' : '') + 'Small numbered lines are alternates. Then send photos of your pages to the person who gave you this.</p>' +
    packet.ask.map(function (q) { return '<p class="q">' + esc(q) + '<br><span></span></p>'; }).join('') +
    '<table class="facts"><tr><th>Instrument</th><th>Range in the app</th><th>Beginner range (shaded)</th><th></th><th>OK?</th></tr>' +
    S.facts(packet).map(function (f) { return '<tr><td>' + esc(f.name) + '</td><td>' + f.full + '</td><td>' + f.beginner + '</td><td>' + esc(f.sounds) + '</td><td>□</td></tr>'; }).join('') + '</table>';

  packet.sections.forEach(function (sec, si) {
    var inst = MF.byId(sec.inst), rows = S.sectionRows(sec), kind = MF.KEYSETS[inst.chart] ? 'keys' : inst.chart;
    var cols = GRID[kind][0], per = cols * GRID[kind][1], at = 0, p = 0;
    if (packet.sections.length > 3) { // short sections share one page
      pages.mallets = (pages.mallets || '') + '<h2>' + esc(inst.name) + '</h2>' + grid(sec, inst, rows, 4, 1, 'short');
      if (si === packet.sections.length - 1) page(kind, intro, '<div class="stack">' + pages.mallets + '</div>', '');
      return;
    }
    var firstRows = si ? GRID[kind][1] : Math.max(1, Math.floor(GRID[kind][1] * 0.62));
    while (at < rows.length) {
      var room = p ? per : cols * firstRows, part = rows.slice(at, at + room);
      var r = Math.max(Math.ceil(part.length / cols), Math.min(Math.ceil(room / cols), 3));
      page(kind, (si || p ? '' : intro) + '<h2>' + esc(sec.title || inst.name) + (p ? ', continued' : '') + '</h2>', grid(sec, inst, part, cols, r, ''), S.legend(inst));
      at += room; p++;
    }
  });
  function grid(sec, inst, rows, cols, r, cls) {
    return '<div class="grid ' + cls + '" style="--cols:' + cols + ';--rows:' + r + '">' + rows.map(function (row) {
      return S.cell(inst, row, { unsure: S.isUnsure(sec, row), noSounds: !!sec.covers });
    }).join('') + '</div>';
  }

  root.innerHTML = '<p class="noprint tools"><button onclick="print()">Print</button> <a href="review.html?p=' + packet.id + '">Answer on screen instead</a></p>' + pages.join('');
})();
