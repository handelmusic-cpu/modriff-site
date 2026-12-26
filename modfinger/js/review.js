/* review.js — the page friends use to check fingerings: pick an instrument, tap Right or
   Needs a fix on each note, send the result as a message. Answers stay on the device until
   the reviewer sends them; the page itself sends nothing anywhere. */
(function () {
  var MF = window.MF, S = MF.sheet, R = MF.review, esc = S.esc;
  var $ = function (id) { return document.getElementById(id); };
  var app = $('app'), packet = MF.packetById(new URLSearchParams(location.search).get('p'));
  var MAIL = 'support@modriff.com';

  function load(id) {
    try { return JSON.parse(localStorage.getItem('modfinger.review.' + id)); } catch (e) { return null; }
  }

  if (!packet) { picker(); return; }

  var a = Object.assign({ name: '', marks: {}, notes: {}, asks: {} }, load(packet.id));
  if (!a.name) { try { a.name = localStorage.getItem('modfinger.review-name') || ''; } catch (e) { /* private mode */ } }
  var list = R.items(packet), byKey = {}, saved = true;
  list.forEach(function (i) { byKey[i.key] = i; });

  function save() {
    try {
      localStorage.setItem('modfinger.review.' + packet.id, JSON.stringify(a));
      localStorage.setItem('modfinger.review-name', a.name);
      saved = true;
    } catch (e) { saved = false; }
  }

  function picker() {
    app.innerHTML = '<header class="hero"><h1>Can you check our fingerings?</h1>' +
      '<p>mõdFïnger is a free fingering app for students. No player has checked its charts yet. Pick what you play, then tap Right or Needs a fix. Each one starts with the few notes we are unsure of, so stop whenever you like.</p><p><a href="quick.html">All the doubtful notes on one page</a></p></header>' +
      MF.FAMILIES.map(function (f) {
        return '<h2>' + esc(f.name) + '</h2><div class="picks">' + MF.PACKETS.filter(function (p) { return p.family === f.id; }).map(function (p) {
          var l = R.items(p), t = R.tally(l, Object.assign({ marks: {} }, load(p.id))), done = t.total - t.open;
          return '<a class="pick" href="?p=' + p.id + '"><b>' + esc(p.name) + '</b><span>' + (done ? done + ' of ' + t.total + ' done' : t.total + ' things to check') + '</span></a>';
        }).join('') + '</div>';
      }).join('');
  }

  function card(i) {
    var id = 'n-' + i.key.replace(/[^A-Za-z0-9]/g, function (c) { return '_' + c.charCodeAt(0); });
    var body;
    if (i.type === 'fact') {
      body = '<div class="fact"><b>' + esc(i.fact.name) + '</b><p>Range ' + i.fact.full + '<br>Beginner range ' + i.fact.beginner +
        (i.fact.sounds ? '<br>' + esc(i.fact.sounds.charAt(0).toUpperCase() + i.fact.sounds.slice(1)) : '') + '</p></div>';
    } else {
      var sec = packet.sections[i.sec];
      body = S.cell(i.inst, i.row, { noOk: true, noSounds: !!sec.covers });
    }
    // a wrong main fingering is often just the wrong order: offer the alternates as one-tap answers
    var alts = i.type === 'note' ? MF.fingerings(i.inst, i.row[0]).slice(1).map(function (f, n) {
      return '<button type="button" class="chip" data-chip="Show alternate ' + (n + 1) + ' first (' + esc(MF.charts.text(i.inst, f)) + ')">Alternate ' + (n + 1) + ' first</button>';
    }).join('') : '';
    return '<article class="card" data-key="' + esc(i.key) + '">' + body +
      '<div class="marks" role="group" aria-label="' + esc(i.label) + '"><button type="button" data-mark="ok">Right</button><button type="button" data-mark="fix">Needs a fix</button></div>' +
      '<div class="fix"><label for="' + id + '">What should it be?</label>' + (alts ? '<div class="chips">' + alts + '</div>' : '') +
      '<textarea id="' + id + '" rows="2">' + esc(a.notes[i.key] || '') + '</textarea></div></article>';
  }
  function group(id, title, sub, items) {
    return '<section class="group" id="' + id + '"><h2>' + title + '</h2>' + (sub ? '<p class="sub">' + sub + '</p>' : '') +
      '<div class="cards">' + items.map(card).join('') + '</div>' +
      (items.length > 1 ? '<button type="button" class="rest" data-rest="' + id + '"></button>' : '') + '</section>';
  }

  function page() {
    document.title = 'mõdFïnger — check ' + packet.name;
    var unsure = list.filter(function (i) { return i.unsure; }), facts = list.filter(function (i) { return i.type === 'fact'; });
    var html = ['<header class="hero"><p><a href="review.html">← All instruments</a></p><h1>' + esc(packet.name) + '</h1>' +
      '<p>Tap <b>Right</b> or <b>Needs a fix</b> under each note. The big picture is what students see first; small numbered lines are alternates. Press Finish whenever you have had enough. Every note helps.</p>' +
      '<p class="hint">Notes are as written for the instrument, and middle C is C4. ' +
      (MF.KEYSETS[MF.byId(packet.sections[0].inst).chart] ? 'Filled keys are pressed. ' : '') +
      'Your answers are kept on this device. <a href="booklet.html?p=' + packet.id + '">Print this instead</a></p>'];
    packet.sections.some(function (s) { var l = S.legend(MF.byId(s.inst)); if (l) html.push('<details class="keys"><summary>What the key names mean</summary>' + l + '</details>'); return l; });
    html.push('</header>');
    var why = packet.sections.map(function (s) { return s.why ? esc(s.why) : ''; }).filter(Boolean).join(' ');
    if (unsure.length) html.push(group('first', 'Start here: ' + unsure.length + ' we are unsure of', why + ' Short on time? Just do these.', unsure));
    html.push('<section class="group"><h2>' + (packet.ask.length > 1 ? 'Questions' : 'One question') + '</h2>' + packet.ask.map(function (q, n) {
      return '<div class="ask"><label for="ask' + n + '">' + esc(q) + '</label><textarea id="ask' + n + '" data-ask="' + n + '" rows="2">' + esc(a.asks[n] || '') + '</textarea></div>';
    }).join('') + '</section>');
    packet.sections.forEach(function (sec, si) {
      var rest = list.filter(function (i) { return i.type === 'note' && i.sec === si && !i.unsure; });
      if (!rest.length) return;
      var inst = MF.byId(sec.inst);
      html.push(group('s' + si, esc(sec.title || inst.name) + (unsure.length ? ': the other notes' : ''),
        (sec.ends ? 'The lowest and highest notes, and the beginner range. ' : '') + (sec.covers ? 'These fingerings are also used for ' + sec.covers.map(function (c) { return esc(MF.byId(c.inst).name); }).join(', ') + '. ' : '') +
        'Source: ' + esc(S.plainSource(inst.source)), rest));
    });
    html.push(group('facts', 'Ranges', 'What we let students pick in the app.', facts));
    app.innerHTML = html.join('');
    list.forEach(function (i) { paint(i.key); });
    $('bar').hidden = false;
    $('name').value = a.name;
    count();
  }

  function cardOf(key) { return app.querySelector('[data-key="' + key + '"]'); }
  function paint(key) {
    var el = cardOf(key), m = a.marks[key];
    el.classList.toggle('is-ok', m === 'ok'); el.classList.toggle('is-fix', m === 'fix');
    el.querySelectorAll('[data-mark]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.mark === m)); });
  }
  function openIn(sec) {
    return Array.prototype.map.call(sec.querySelectorAll('.card'), function (c) { return c.dataset.key; }).filter(function (k) { return !a.marks[k]; });
  }
  function count() {
    var t = R.tally(list, a), done = t.total - t.open;
    $('count').textContent = done + ' of ' + t.total + ' checked' + (t.fix ? ', ' + t.fix + ' to fix' : '') + (saved ? '' : '. Not saved on this device');
    $('fill').style.width = 100 * done / t.total + '%';
    app.querySelectorAll('.rest').forEach(function (b) {
      var left = openIn(b.parentNode).length;
      b.hidden = !left;
      b.textContent = 'I looked at the rest: all ' + left + ' right';
    });
  }

  app.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var c = b.closest('.card'), key = c && c.dataset.key;
    if (b.dataset.mark) {
      if (a.marks[key] === b.dataset.mark) delete a.marks[key]; else a.marks[key] = b.dataset.mark;
      paint(key);
      if (a.marks[key] === 'fix') c.querySelector('textarea').focus({ preventScroll: true });
    } else if (b.dataset.chip) {
      var t = c.querySelector('textarea');
      t.value = b.dataset.chip; a.notes[key] = t.value;
    } else if (b.dataset.rest) {
      openIn(b.parentNode).forEach(function (k) { a.marks[k] = 'ok'; paint(k); });
    }
    save(); count();
  });
  app.addEventListener('input', function (e) {
    var t = e.target, c = t.closest('.card');
    if (t.dataset.ask) a.asks[t.dataset.ask] = t.value;
    else if (c) a.notes[c.dataset.key] = t.value;
    save(); count();
  });

  // ---- sending: the reviewer's own share sheet, mail app or clipboard ------------------
  var dlg = $('send'), NOTE = $('send-note').textContent;
  function refresh() {
    var t = R.tally(list, a), m = R.message(packet, a);
    $('send-sum').textContent = t.ok + ' right, ' + t.fix + ' to fix' + (t.open ? ', ' + t.open + ' not checked (that is fine)' : '') + '.';
    $('msg').textContent = m;
    $('mail').href = 'mailto:' + MAIL + '?subject=' + encodeURIComponent('mõdFïnger review: ' + packet.name) + '&body=' + encodeURIComponent(m);
  }
  $('finish').addEventListener('click', function () { $('send-note').textContent = NOTE; refresh(); dlg.showModal(); });
  $('close').addEventListener('click', function () { dlg.close(); });
  $('name').addEventListener('input', function () { a.name = $('name').value; save(); refresh(); });
  $('share').hidden = !navigator.share;
  $('share').addEventListener('click', function () { navigator.share({ text: R.message(packet, a) }).catch(function () { /* closed */ }); });
  $('copy').addEventListener('click', function () {
    var say = function (s) { $('send-note').textContent = s; };
    navigator.clipboard.writeText(R.message(packet, a)).then(function () { say('Copied. Paste it into a text or email to the person who asked you.'); },
      function () { dlg.querySelector('details').open = true; say('Could not copy. Select the message below and copy it.'); });
  });

  page();
})();
