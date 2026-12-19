/* booklet.js — every instrument's fingerings as one printable review booklet.
   Print booklet.html to PDF: cover with contents, then each instrument on its own pages. */
(function () {
  var MF = window.MF, T = MF.theory, S = MF.sheet, esc = S.esc;

  // Most boxes per page by chart shape: [columns, rows].
  var GRID = { keys: [5, 4], valves: [5, 7], slide: [4, 7], fingerboard: [5, 5], fretboard: [4, 7], keyboard: [4, 8], mallet: [4, 8], harp: [4, 8] };

  // What we are least sure of, so a reviewer can start there.
  var FLUTE = 'B♭: we show the thumb B♭ first; is one-and-one the better first choice? Also ';
  var CLAR = 'E3–G♯3, where we filled in the right hand ourselves; ';
  var SAX = 'B♭: we show bis first, with side B♭ and one-and-one as alternates; is that the right order?';
  var LOW4 = 'the lowest notes on the 4th valve (1-2-3-4 and nearby), which depend on the horn.';
  var UPPER = 'Notes above 1st position. These follow a standard hand pattern, not a printed chart.';
  var FIRST = {
    piccolo: FLUTE + 'the notes from B♭6 up, since piccolo can differ from flute there.',
    flute: FLUTE + 'C♯6, B♭6, B6 and C7.',
    oboe: 'F♯6 and G6.',
    'english-horn': 'All of it, lightly: we used the oboe fingerings. Does English horn differ anywhere?',
    bassoon: 'B4–E5, and which F♯4 fingering should come first.',
    'eb-clarinet': CLAR + 'and the highest notes.',
    clarinet: CLAR + 'and G♯6–C7.',
    'bass-clarinet': CLAR + 'the low E♭; and the highest notes.',
    'soprano-sax': SAX, 'alto-sax': SAX + ' Also high F♯.', 'tenor-sax': SAX + ' Also high F♯.',
    'bari-sax': SAX + ' Also low A and high F♯.',
    trumpet: 'C♯6 and D6.',
    'piccolo-trumpet-4v': 'Everything below F♯3, and ' + LOW4,
    'piccolo-trumpet-3v': 'The highest notes. The fingerings are the same as B♭ trumpet.',
    flugelhorn: 'The highest notes. The fingerings are the same as B♭ trumpet.',
    mellophone: 'The highest notes. The fingerings are the same as B♭ trumpet.',
    horn: 'The B♭-side (thumb) alternates. We show the F side first; should B♭ come first on high notes?',
    'euphonium-tc-3v': 'The highest notes.', 'euphonium-bc-3v': 'The highest notes; C5 is shown as 1, with open as an alternate.',
    'euphonium-tc-4v': 'The highest notes, and ' + LOW4, 'euphonium-bc-4v': 'C5 (shown as 1, with open as an alternate), and ' + LOW4,
    'tuba-3v': 'The highest and lowest notes.', 'tuba-4v': 'The highest notes, and ' + LOW4,
    trombone: 'The highest notes, and which alternate positions are worth showing.',
    'bass-trombone': 'The highest notes, and which alternate positions are worth showing.',
    'bass-trombone-trigger': 'The trigger positions (T1–T6). C3, B2, F2 and E2 show the trigger first.',
    violin: UPPER, viola: UPPER, cello: 'Notes above 1st position, and the extensions.',
    'double-bass': 'Half position against 1st position, especially G on the E string (2 or 4), and the upper notes.',
    guitar: 'Which string and fret we show first for each note.', 'bass-guitar': 'Which string and fret we show first for each note.',
    ukulele: 'Which string and fret we show first for each note.',
    piano: 'The key location. We show no finger numbers, because single notes have no fixed fingering. Grey keys are not on the instrument.',
    glockenspiel: 'The range and the bar location. Grey bars are not on the instrument.', xylophone: 'The range and the bar location. Grey bars are not on the instrument.',
    marimba: 'The range and the bar location. Grey bars are not on the instrument.', vibraphone: 'The range and the bar location. Grey bars are not on the instrument.',
    harp: 'The pedal settings for sharps and flats.'
  };

  function plainSource(s) {
    return s.replace(/Builder-made from/g, 'Worked out from').replace(/builder-written/g, 'written out by us').replace(/by the builder/g, 'added by us');
  }

  function kindOf(inst) {
    return MF.KEYSETS[inst.chart] ? 'keys' : inst.chart;
  }

  var pages = [], contents = [];
  MF.FAMILIES.forEach(function (fam) {
    var rows = [];
    MF.instruments.filter(function (i) { return i.family === fam.id; }).forEach(function (inst) {
      var notes = S.notes(inst), kind = kindOf(inst), cols = GRID[kind][0], rowsPer = GRID[kind][1];
      var count = Math.ceil(notes.length / (cols * rowsPer));
      // same page count, biggest boxes: use no more rows than the notes need
      rowsPer = Math.ceil(notes.length / count / cols);
      var per = cols * rowsPer, start = pages.length + 2;
      rows.push('<li><a href="#' + inst.id + '"><span>' + esc(inst.name) + '</span><i></i><b>' + start + (count > 1 ? '–' + (start + count - 1) : '') + '</b></a></li>');
      for (var p = 0; p < count; p++) {
        var out = ['<section class="page k-' + kind + '"' + (p ? '' : ' id="' + inst.id + '"') + '>'];
        if (p) {
          out.push('<p class="cont"><b>' + esc(inst.name) + '</b>, page ' + (p + 1) + ' of ' + count + '</p>');
        } else {
          out.push('<h2>' + esc(inst.name) + '</h2>' +
            '<p class="who">Checked by ______________________________ &nbsp; Date ______________</p>' +
            '<p class="first"><b>Please check first:</b> ' + esc(FIRST[inst.id]) + '</p>' +
            '<p class="meta">Full range ' + T.pretty(T.parse(inst.range.full[0])) + '–' + T.pretty(T.parse(inst.range.full[1])) +
            ', written pitch. Shaded = beginner range, ' + T.pretty(T.parse(inst.range.beginner[0])) + '–' + T.pretty(T.parse(inst.range.beginner[1])) +
            '; is that about right?<br>Source: ' + esc(plainSource(inst.source)) + '</p>');
        }
        out.push('<div class="grid" style="--cols:' + cols + ';--rows:' + rowsPer + '">');
        notes.slice(p * per, (p + 1) * per).forEach(function (n) { out.push(S.cell(inst, n)); });
        out.push('</div>' + S.legend(inst) + '<p class="foot"><span>mõdFïnger fingering review</span><span>' + (pages.length + 2) + '</span></p></section>');
        pages.push(out.join(''));
      }
    });
    if (rows.length) contents.push('<div class="fam"><h3>' + esc(fam.name) + '</h3><ul>' + rows.join('') + '</ul></div>');
  });

  var sample = S.cell(MF.byId('trumpet'), T.parse('F#4'));
  document.getElementById('sheet').innerHTML = '<section class="page cover"><h1>mõdFïnger fingering review</h1>' +
    '<p class="lead">These charts are for a free fingering app for students. No player has checked them yet. Please look over the instruments you play and tell us what is wrong.</p>' +
    '<div class="how"><div class="sample">' + sample + '</div><ol>' +
    '<li><b>Go to your instrument.</b> Skip the rest.</li>' +
    '<li><b>Start with “Please check first”</b> at the top of its first page. Those are the notes we are least sure of.</li>' +
    '<li><b>Tick OK, or write the fix</b> in the box. The picture is the fingering a student sees first. The small numbered lines under it are alternates. Tell us if a different one should come first.</li>' +
    '<li><b>Add your name</b>, then send your pages back, or photos of them, to the person who gave you this. A message like “alto sax, B♭4: show side B♭ first” is fine too.</li></ol></div>' +
    '<p class="meta">Notes are named as written for the instrument, and “sounds” gives concert pitch. Middle C is C4. Filled keys, valves and holes are pressed or covered. Sharps stand for their flats too, except on strings and harp, where both are shown.</p>' +
    '<div class="toc">' + contents.join('') + '</div></section>' + pages.join('');
  document.documentElement.dataset.ready = pages.length + 1;
})();
