/* sheet.js — which notes a review shows and how one note's box is drawn. Shared by the
   check sheets, the review page and its printed version. A row is one box: [F♯4, G♭4]
   together when both are fingered the same, apart when the spelling changes the fingering. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

  function words(inst, n) {
    return MF.fingerings(inst, n).map(function (f) { return MF.charts.text(inst, f) + '|' + f.label; }).join('/');
  }
  function rowsFor(inst, midi) {
    var s = T.fromMidiSharp(midi);
    if (!s.acc) return [[s]];
    var fl = T.fromMidiFlat(midi);
    return words(inst, s) === words(inst, fl) ? [[s, fl]] : [[s], [fl]];
  }
  function rows(inst) {
    return MF.notesInRange(inst, 'full').reduce(function (out, n) { return out.concat(rowsFor(inst, n.midi)); }, []);
  }

  function sectionRows(sec) {
    var inst = MF.byId(sec.inst), all = rows(inst), m = function (s) { return T.parse(s).midi; };
    var keep = null;
    if (sec.only) keep = sec.only.map(m);
    if (sec.ends) keep = inst.range.full.concat(inst.range.beginner).map(m);
    if (sec.from) return all.filter(function (r) { return r[0].midi >= m(sec.from) && r[0].midi <= m(sec.to); });
    return keep ? all.filter(function (r) { return keep.indexOf(r[0].midi) >= 0; }) : all;
  }
  function isUnsure(sec, row) {
    return sec.unsure.some(function (u) { return T.parse(u).midi === row[0].midi && (row.length > 1 || !/b/.test(u) || row[0].acc === -1); });
  }

  function title(row) { return row.map(T.pretty).join(' / '); }

  function cell(inst, row, opts) {
    opts = opts || {};
    var n = row[0], fs = MF.fingerings(inst, n), out = [], pair = row.length > 1;
    var c = T.concertLabel(inst, n), sounds = c.pretty;
    if (pair) {
      var c2 = T.concertLabel(inst, row[1]).pretty;
      if (c2 !== sounds) sounds += '/' + c2;
    }
    out.push('<div class="cell' + (MF.inRange(inst, n, 'beginner') ? ' beg' : '') + (fs[0] && fs[0].kind === 'keys' ? ' tall' : '') +
      (pair ? ' pair' : '') + (opts.unsure ? ' unsure' : '') + ' c-' + (fs[0] ? fs[0].kind : 'none') + '">');
    out.push('<div class="cell-top"><div class="nm"><b>' + title(row) + '</b>' +
      (c.same || opts.noSounds ? '' : ' <span>sounds ' + sounds + '</span>') + '</div>' + (opts.noOk ? '' : '<div class="ok">OK □</div>') + '</div>');
    out.push('<div class="mid"><div class="mini-staff">' +
      MF.staff.svg(n, MF.staff.pickClef(inst, n, null), { S: 6, width: pair ? 78 : 54, minPos: -4, maxPos: 12, also: row[1] }) + '</div>' +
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

  // Every instrument a packet speaks for, with the facts a player can confirm.
  function facts(packet) {
    var ids = [];
    packet.sections.forEach(function (s) {
      [s].concat(s.covers || []).forEach(function (x) { if (ids.indexOf(x.inst) < 0) ids.push(x.inst); });
    });
    return ids.map(function (id) {
      var i = MF.byId(id), span = function (r) { return T.pretty(T.parse(r[0])) + '–' + T.pretty(T.parse(r[1])); };
      var c = T.concertLabel(i, T.parse('C4'));
      return { id: id, name: i.name, full: span(i.range.full), beginner: span(i.range.beginner), sounds: c.same ? '' : 'written C4 sounds ' + c.pretty };
    });
  }

  function plainSource(s) {
    return s.replace(/Builder-made from/g, 'Worked out from').replace(/builder-written/g, 'written out by us').replace(/by the builder/g, 'added by us');
  }

  MF.sheet = { esc: esc, rows: rows, sectionRows: sectionRows, isUnsure: isUnsure, title: title, cell: cell, legend: legend, facts: facts, plainSource: plainSource };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
