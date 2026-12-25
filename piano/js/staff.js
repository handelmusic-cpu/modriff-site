/* mõdKeys sheet music: draws a few bars at a time with VexFlow (mõdStäff's copy,
   ../score/lib/vexflow.js), treble for the right hand, bass for the left, both
   joined by a brace. Notes can be marked (now, done, on, early, late, miss) by
   their place in the song: hand + index. */
(function (root) {
  function vfKey(name) {   // "F#4" -> "f#/4"
    var m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
    return m[1].toLowerCase() + (m[2] || "") + "/" + m[3];
  }

  // Two staves at full size push the keys off a laptop's screen, so they draw a little smaller there.
  function scaleFor(w, both, score) {
    var s = w >= 700 ? 1.35 : w >= 480 ? 1.15 : 0.95;
    return both && root.innerHeight < 860 ? Math.min(s, root.innerHeight < 540 ? 0.72 : score ? 0.95 : 1.08) : s;
  }

  function setBeats(note, beats) {
    var VF = Vex.Flow;
    note.applyTickMultiplier(Math.round(beats * 96) * VF.RESOLUTION, 384 * note.getTicks().value());
  }

  function scoreVoices(song, bar, hand) {
    var VF = Vex.Flow, clef = hand === "lh" ? "bass" : "treble";
    var lanes = {}, ornaments = {};
    bar.notes.forEach(function (note) {
      var lane = lanes[note.voice] = lanes[note.voice] || [];
      if (note.grace) {
        var key = note.voice + ":" + note.start;
        (ornaments[key] = ornaments[key] || []).push(note);
      } else lane.push(note);
    });
    var ids = Object.keys(lanes), polyphonic = ids.length > 1;
    if (!ids.length) ids.push("0");
    return ids.map(function (id, laneIndex) {
      var tickables = [], notes = [], tuplets = [], triple = [], start = bar.start;
      function gap(beats) {
        if (beats < 1e-8) return;
        triple = [];
        var value;
        try { value = MK.durCode(beats); } catch (e) { value = null; }
        var rest = value && !polyphonic
          ? new VF.StaveNote({ clef: clef, keys: [clef === "bass" ? "d/3" : "b/4"], duration: value + "r" })
          : new VF.GhostNote("q");
        if (value && /d$/.test(value) && !polyphonic) VF.Dot.buildAndAttach([rest], { all: true });
        setBeats(rest, beats);
        tickables.push(rest);
      }
      (lanes[id] || []).forEach(function (n) {
        gap(n.start - start);
        var sn = new VF.StaveNote({ clef: clef, keys: n.names.map(vfKey), duration: n.value,
          auto_stem: !polyphonic, stem_direction: laneIndex ? VF.Stem.DOWN : VF.Stem.UP });
        if (/d$/.test(n.value)) VF.Dot.buildAndAttach([sn], { all: true });
        sn._mk = { hand: hand, i: n.i, rest: false };
        var grace = ornaments[id + ":" + n.start] || [];
        if (grace.length) {
          var graceNotes = grace.map(function (ornament) {
            return new VF.GraceNote({ clef: clef, keys: ornament.names.map(vfKey), duration: ornament.value, slash: true });
          });
          sn.addModifier(new VF.GraceNoteGroup(graceNotes, false), 0);
          sn._mk.grace = grace.map(function (ornament) { return ornament.i; });
        }
        var written = sn.getTicks().value() / (VF.RESOLUTION / 4);
        if (Math.abs(n.beats - written * 2 / 3) < 1e-8) {
          triple.push(sn);
          if (triple.length === 3) {
            tuplets.push(new VF.Tuplet(triple, { num_notes: 3, notes_occupied: 2 }));
            triple = [];
          }
        } else {
          triple = [];
          if (Math.abs(n.beats - written) >= 1e-8) setBeats(sn, n.beats);
        }
        tickables.push(sn); notes.push(sn);
        start = n.start + n.beats;
      });
      gap(bar.start + bar.len - start);
      var voice = new VF.Voice({ num_beats: song.time[0], beat_value: song.time[1] }).setMode(VF.Voice.Mode.SOFT);
      voice.addTickables(tickables);
      return { v: voice, notes: notes, tuplets: tuplets };
    });
  }

  function Staff(el) { this.el = el; this.song = null; this.hands = ["rh"]; this.page = -1; this.els = {}; this.marks = {}; }

  Staff.prototype.set = function (song, hands) {
    this.song = song; this.hands = hands; this.page = -1; this.marks = {};
    this.bars = {}; var self = this;
    hands.forEach(function (h) { self.bars[h] = MK.bars(song, h); });
    this.nBars = this.bars[hands[0]].length;
    // as many bars a line as fit, about 26px a note at the drawing scale, never more
    // than 4 (2 on a phone). Each line is filled on its own, so one busy bar in a long
    // piece doesn't leave every other line with a single bar.
    var w = this.el.clientWidth, sc = scaleFor(w, hands.length > 1, song.score);
    var room = w / sc - 96, most = w < 560 ? 2 : 4;
    this.need = [];
    for (var b = 0; b < this.nBars; b++) {
      var on = {};
      hands.forEach(function (h) {
        var bar = self.bars[h][b];
        if (bar) bar.notes.forEach(function (n) { on[n.start.toFixed(4)] = n.grace ? 14 : 26; });
      });
      this.need.push(30 + Object.keys(on).reduce(function (t, k) { return t + on[k]; }, 0));
    }
    this.lines = [];
    for (var i = 0; i < this.nBars;) {
      var j = i + 1, used = this.need[i];
      while (j < this.nBars && j - i < most && used + this.need[j] <= room) used += this.need[j++];
      this.lines.push([i, j]); i = j;
    }
    this.pages = this.lines.length;
    this.show(0);
  };

  Staff.prototype.pageOf = function (hand, i) {
    var bars = this.bars[hand]; if (!bars) return 0;
    for (var b = 0; b < bars.length; b++) for (var k = 0; k < bars[b].notes.length; k++) if (bars[b].notes[k].i === i) return this.lineOf(b);
    return 0;
  };

  Staff.prototype.lineOf = function (b) {
    for (var p = 0; p < this.lines.length; p++) if (b < this.lines[p][1]) return p;
    return this.lines.length - 1;
  };

  Staff.prototype.show = function (page) {
    if (page === this.page) return;
    this.page = page; this.els = {};
    var VF = Vex.Flow, el = this.el, self = this, song = this.song;
    el.innerHTML = "";
    var both = this.hands.length > 1;
    var scale = scaleFor(el.clientWidth, both, song.score);
    // chord names above the tune from level 2 up, and always on a chart
    var spans = (song.level >= 2 || song.chart) && song.spans ? song.spans : null;
    var first = this.lines[page][0], last = this.lines[page][1];
    var W = el.clientWidth / scale, rowH = 100, top = spans ? 26 : 10;
    if (song.score) {
      var onsets = {};
      this.hands.forEach(function (h) {
        self.bars[h].slice(first, last).forEach(function (bar) {
          bar.notes.forEach(function (n) { onsets[n.playStart.toFixed(4)] = n.grace ? 18 : 30; });
        });
      });
      W = Math.max(W, 96 + Object.values(onsets).reduce(function (sum, width) { return sum + width; }, 0));
      rowH = 125;
      top = 30;
    }
    var H = (both ? rowH * 2 + 10 : rowH) + top + 10;
    var renderer = new VF.Renderer(el, VF.Renderer.Backends.SVG);
    renderer.resize(W * scale, H * scale);
    var ctx = renderer.getContext(); ctx.scale(scale, scale);

    var lead = 70, x = 8, avail = W - x - 8;
    // bars share the line by how many notes they hold
    var needs = this.need.slice(first, last), total = needs.reduce(function (t, n) { return t + n; }, 0);
    var widths = needs.map(function (n) { return (avail - lead) * n / total; });
    var staves = {};
    for (var b = first; b < last; b++) {
      var bw = widths[b - first] + (b === first ? lead : 0), bx = x + (b === first ? 0 : lead);
      for (var q = first; q < b; q++) bx += widths[q - first];
      this.hands.forEach(function (h, row) {
        var st = new VF.Stave(bx, top + row * (rowH + 10), bw);
        if (b === first) { st.addClef(h === "lh" ? "bass" : "treble"); if (page === 0) st.addTimeSignature(song.time[0] + "/" + song.time[1]); }
        if (b === self.nBars - 1) st.setEndBarType(VF.Barline.type.END);
        st.setContext(ctx).draw();
        (staves[h] = staves[h] || []).push(st);
      });
      if (both) {
        var a = staves.rh[staves.rh.length - 1], z = staves.lh[staves.lh.length - 1];
        if (b === first) new VF.StaveConnector(a, z).setType("brace").setContext(ctx).draw();
        new VF.StaveConnector(a, z).setType("singleLeft").setContext(ctx).draw();
        if (b === last - 1) new VF.StaveConnector(a, z).setType(b === self.nBars - 1 ? "boldDoubleRight" : "singleRight").setContext(ctx).draw();
      }
      // notes, both hands formatted together so their beats line up
      var voices = [], perHand = {};
      this.hands.forEach(function (h) {
        var clef = h === "lh" ? "bass" : "treble", bar = self.bars[h][b];
        if (song.score) {
          var editions = scoreVoices(song, bar, h);
          VF.Accidental.applyAccidentals(editions.map(function (entry) { return entry.v; }), "C");
          editions.forEach(function (entry) { voices.push(entry.v); });
          perHand[h] = editions;
          return;
        }
        var notes = bar.notes.map(function (n) {
          var code = MK.durCode(n.beats);
          var dots = code.indexOf("d") > 0 ? 1 : 0, base = code.replace("d", "");
          var sn = new VF.StaveNote({ clef: clef, keys: n.rest ? [clef === "bass" ? "d/3" : "b/4"] : n.names.map(vfKey), duration: base + (dots ? "d" : "") + (n.rest ? "r" : "") });
          n.names.forEach(function (nm, ki) { var acc = /^[A-G](#|b)/.exec(nm); if (acc) sn.addModifier(new VF.Accidental(acc[1]), ki); });
          if (dots) VF.Dot.buildAndAttach([sn], { all: true });
          if (spans && h === self.hands[0]) spans.forEach(function (sp) {
            if (sp.sym && Math.abs(sp.t - n.start) < 1e-9) {
              var an = new VF.Annotation(MK.chordLabel(sp.sym)); an.setFont("Outfit, sans-serif", 12, "bold");
              an.setVerticalJustification(VF.Annotation.VerticalJustify.TOP); sn.addModifier(an, 0);
            }
          });
          sn._mk = { hand: h, i: n.i, rest: n.rest };
          return sn;
        });
        var v = new VF.Voice({ num_beats: song.time[0], beat_value: song.time[1] }).setMode(VF.Voice.Mode.SOFT);
        v.addTickables(notes); voices.push(v); perHand[h] = [{ v: v, notes: notes, tuplets: [] }];
      });
      var st0 = staves[this.hands[0]][staves[this.hands[0]].length - 1];
      var fw = Math.max(40, st0.getNoteEndX() - st0.getNoteStartX() - 12);
      var fmt = new VF.Formatter(); voices.forEach(function (v) { fmt.joinVoices([v]); }); fmt.format(voices, fw);
      this.hands.forEach(function (h) {
        var st = staves[h][staves[h].length - 1];
        perHand[h].forEach(function (entry) {
          var beams = VF.Beam.generateBeams(entry.notes.filter(function (n) { return !n._mk.rest; }), { maintain_stem_directions: song.score });
          entry.v.draw(ctx, st);
          beams.forEach(function (bm) { bm.setContext(ctx).draw(); });
          entry.tuplets.forEach(function (tuplet) { tuplet.setContext(ctx).draw(); });
          entry.notes.forEach(function (sn) {
            var g = sn.getSVGElement && sn.getSVGElement();
            if (!g) return;
            self.els[h + ":" + sn._mk.i] = g;
            (sn._mk.grace || []).forEach(function (i) { self.els[h + ":" + i] = g; });
          });
        });
      });
    }
    this._fingers();
    // put back marks for notes on this page
    for (var k in this.marks) if (this.els[k]) this.els[k].setAttribute("class", (this.els[k].getAttribute("class") || "") + " " + this.marks[k]);
  };

  // Finger numbers beside the noteheads, on the side away from the stem.
  // list: MK.fingerMoments' answer keyed by "hand:index" of the note, or null.
  Staff.prototype.fingers = function (map) { this.fing = map || null; };
  Staff.prototype._fingers = function () {
    if (!this.fing) return;
    var svg = this.el.querySelector("svg"); if (!svg) return;
    for (var k in this.els) {
      var f = this.fing[k]; if (!f) continue;
      var heads = this.els[k].querySelectorAll(".vf-notehead"); if (!heads.length) continue;
      var top = Infinity, bot = -Infinity, x = 0, stem = this.els[k].querySelector(".vf-stem");
      [].forEach.call(heads, function (h) { var b = h.getBBox(); top = Math.min(top, b.y); bot = Math.max(bot, b.y + b.height); x = b.x + b.width / 2; });
      var up = true; if (stem) { var sb = stem.getBBox(); up = sb.y + sb.height / 2 < (top + bot) / 2; }
      var t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", x); t.setAttribute("y", up ? bot + 11 : top - 4); t.setAttribute("class", "mk-finger"); t.textContent = f;
      svg.appendChild(t);
    }
  };

  // mark a note; cls "" clears it
  Staff.prototype.mark = function (hand, i, cls) {
    var k = hand + ":" + i; this.marks[k] = cls;
    var g = this.els[k]; if (!g) return;
    var base = (g.getAttribute("class") || "").replace(/\s*\bmk-\w+/g, "");
    g.setAttribute("class", base + (cls ? " " + cls : ""));
  };
  Staff.prototype.markMoment = function (mom, cls) { var self = this; mom.refs.forEach(function (r) { self.mark(r.hand, r.i, cls); }); };
  Staff.prototype.follow = function (mom) {
    var r = mom.refs[0]; this.show(this.pageOf(r.hand, r.i));
    if (!this.song.score) return;
    var g = this.els[r.hand + ":" + r.i], paper = this.el.parentElement;
    if (!g || paper.scrollWidth <= paper.clientWidth) return;
    var key = g.getBoundingClientRect(), view = paper.getBoundingClientRect();
    if (key.left < view.left || key.right > view.right) paper.scrollLeft += key.left - view.left - 40;
  };
  Staff.prototype.wobble = function (mom) {
    var self = this;
    mom.refs.forEach(function (r) { var g = self.els[r.hand + ":" + r.i]; if (!g) return; g.classList.remove("mk-wobble"); void g.getBBox(); g.classList.add("mk-wobble");
      setTimeout(function () { g.classList.remove("mk-wobble"); }, 420); });
  };
  Staff.prototype.reset = function () { this.marks = {}; var p = this.page; this.page = -1; this.show(Math.max(0, p)); };
  root.MKStaff = Staff;
})(this);
