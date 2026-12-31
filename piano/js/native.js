/* mõdKeys inside its iPhone, iPad and Mac app (modriff repo, ios/apps/modkeys). On the web
   it defines an empty MKNative, and on modriff.com locks what the app sells (assets/web-free.js).
   In the app it adds the purchase (free: the first tunes, free play and scales; one unlock:
   every other tune, your own files and chord charts), MIDI through CoreMIDI (WebKit has no
   Web MIDI), haptics, keeping the screen on, and app wording; the sound and the microphone
   are js/engine.js. Loaded before app.js, which
   reads navigator.requestMIDIAccess as it starts. */
(function (root) {
  "use strict";
  var C = root.Capacitor;
  var inApp = !!(root.__modApp === "modkeys" && C && C.nativePromise);
  var N = root.MKNative = {
    app: inApp,
    locked: function () { return false; },
    offer: function () {}, haptic: function () {}, awake: function () {}, share: function () {},
    onChange: null, micBlocked: null
  };
  // The first group on the shelf is the free course; scales and reading pieces are tools, free too.
  function paid(song) { return !!song && song.group !== "first" && !/^(scale|read)-/.test(String(song.id)); }
  if (!inApp) {
    // On modriff.com the free page has the app's free course (assets/web-free.js sets ModFree).
    var F = root.ModFree;
    if (!F) return;
    N.locked = paid;
    N.offer = function () { F.offer("This tune is in the app."); };
    ["#song-file", "#chart-file", "#chart-add", "#chart-text"].forEach(function (s) {
      var e = document.querySelector(s); if (!e) return;
      ["click", "paste"].forEach(function (t) {
        e.addEventListener(t, function (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); F.offer("Your own files and chord charts are in the app."); }, true);
      });
    });
    return;
  }

  function call(plugin, method, args) { return C.nativePromise(plugin, method, args || {}); }
  function quiet(p) { p.catch(function () {}); }
  function log() { if (root.__modDebug) console.log.apply(console, ["[mk]"].concat([].slice.call(arguments))); }
  N.log = log; N.call = call;

  // ── the purchase ──
  var owned = (root.__modOwnedCached || []).indexOf("unlock") >= 0, price = "";
  N.locked = function (song) { return !owned && paid(song); };
  N.owned = function () { return owned; };
  function take(st) {
    if (!st) return;
    var p = st.products && st.products.unlock; if (p && p.price) price = p.price;
    var now = (st.owned || []).indexOf("unlock") >= 0, changed = now !== owned;
    owned = now;
    log("billing owned=" + owned + " price=" + price);
    paint();
    if (changed) { if (owned) close(); if (N.onChange) N.onChange(); }
  }

  // ── haptics and the screen staying on ──
  // Never on a note from a piano or the microphone: the buzz would be heard as a strike.
  N.haptic = function (kind) { quiet(call("ModHaptics", "fire", { kind: kind })); };
  // A take saved as MIDI goes out through the system's share sheet (a save panel on the Mac).
  N.share = function (file) {
    var r = new FileReader();
    r.onload = function () { quiet(call("ModEngine", "shareFile", { name: file.name, data: r.result.slice(r.result.indexOf(",") + 1) })); };
    r.readAsDataURL(file);
  };
  var awake = false;
  N.awake = function (on) { if (on === awake) return; awake = on; quiet(call("ModWake", "set", { on: on })); };

  // ── MIDI: the part of Web MIDI that app.js uses ──
  navigator.requestMIDIAccess = function () {
    var access = { inputs: new Map(), onstatechange: null }, ports = {};
    function sync(list) {
      var keep = new Map();
      (list || []).forEach(function (d) {
        // CoreMIDI's network session is there with nothing plugged in, and would make
        // "Piano cable" the chosen input on every launch.
        if (/^(network )?session \d+$/i.test(d.name)) return;
        keep.set(d.id, ports[d.id] = ports[d.id] || { id: d.id, name: d.name, onmidimessage: null });
      });
      access.inputs = keep;
      log("midi inputs: " + [].concat.apply([], [Array.from(keep.values()).map(function (p) { return p.name; })]).join(", "));
    }
    return call("ModMidi", "start").then(function (r) {
      sync(r.inputs);
      C.addListener("ModMidi", "midimessage", function (ev) {
        var p = access.inputs.get(ev.portId);
        if (p && p.onmidimessage) p.onmidimessage({ data: ev.data });
      });
      C.addListener("ModMidi", "statechange", function (ev) {
        sync(ev.inputs);
        if (access.onstatechange) access.onstatechange();
      });
      return access;
    });
  };

  N.micBlocked = root.__modMacApp
    ? "The microphone is blocked. Open System Settings, Privacy & Security, Microphone, and allow mõdKeys. Or choose This screen."
    : "The microphone is blocked. Open Settings, mõdKeys, and turn on Microphone. Or choose This screen.";

  // ── the sheet and the shelf ──
  var sheet, banner;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function close() { if (sheet) sheet.hidden = true; }
  function note(t) { sheet.querySelector(".say").textContent = t || ""; }
  function after(st) {
    take(st);
    if (owned) return;
    if (st.pending) note("Waiting for approval. It opens here when it arrives.");
    else if (st.cancelled) note("");
    else if (st.error) note(st.error === "unavailable" ? "The store is not answering. Check the connection and try again." : "That did not go through. Please try again.");
    else note("No earlier purchase was found on this Apple Account.");
  }
  function buy(method, args) {
    note("One moment…");
    call("ModBilling", method, args).then(after, function () { note("That did not go through. Please try again."); });
  }
  function build() {
    sheet = el("div", "cheer"); sheet.id = "unlock"; sheet.hidden = true;
    sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-labelledby", "unlock-h");
    var box = el("div", "cheer-box");
    var h = el("h2", "", "The full course"); h.id = "unlock-h"; box.appendChild(h);
    box.appendChild(el("p", "", "Every other tune: folk songs, holiday songs and the classics, each at all its levels. Practise your own MIDI and MusicXML files, and chord charts. One purchase, no subscription."));
    var row = el("div", "row center");
    var go = el("button", "mode main buy"); go.appendChild(el("span", "lbl", "Unlock"));
    go.onclick = function () { buy("purchase", { key: "unlock" }); };
    var back = el("button", "seg", "Restore purchase"); back.onclick = function () { buy("restore"); };
    var not = el("button", "seg", "Not now"); not.onclick = close;
    row.appendChild(go); row.appendChild(back); row.appendChild(not); box.appendChild(row);
    var say = el("p", "say"); say.setAttribute("aria-live", "polite"); box.appendChild(say);
    sheet.appendChild(box); document.body.appendChild(sheet);

    banner = el("button", "freeplay unlockbar"); banner.id = "unlockbar";
    banner.onclick = function () { N.offer(); };
    var starts = document.querySelector("#shelf .starts");
    starts.parentNode.insertBefore(banner, starts.nextSibling);

    // your own songs and charts are part of the unlock
    ["#song-file", "#chart-file", "#chart-add", "#chart-text"].forEach(function (s) {
      var e = document.querySelector(s); if (!e) return;
      ["click", "paste"].forEach(function (t) {
        e.addEventListener(t, function (ev) { if (!owned) { ev.preventDefault(); ev.stopImmediatePropagation(); N.offer(); } }, true);
      });
    });
    wording();
    paint();
  }
  function paint() {
    if (!banner) return;
    banner.hidden = owned;
    banner.textContent = "Unlock the full course" + (price ? " · " + price : "");
    sheet.querySelector(".buy .lbl").textContent = "Unlock" + (price ? " · " + price : "");
  }
  N.offer = function () { if (owned || !sheet) return; note(""); sheet.hidden = false; sheet.querySelector(".buy").focus(); };

  // What only makes sense on the web, or names another company's product.
  function wording() {
    var $ = function (s) { return document.querySelector(s); };
    var home = $("#shelf .home"); if (home) home.style.visibility = "hidden";
    var h = $("#charts-h"); if (h) h.textContent = "Chord charts";
    var hint = $("#mine") && $("#mine").previousElementSibling;
    if (hint) hint.textContent = "Open a MIDI or MusicXML file and practise one part of it, with falling notes and stars. Most music apps can export one of these.";
    var add = $("#add-charts");
    if (add) {
      add.querySelector("summary").textContent = "Add chord charts";
      add.querySelector("p").textContent = "Paste an irealb:// chart link here, or pick the HTML file that holds one.";
      var ch = $("#charts-h").nextElementSibling; if (ch) ch.textContent = "Chord charts play as chords in the right hand, with the same four levels.";
    }
    var foot = $("#shelf .foot");
    if (foot) {
      foot.textContent = "Tunes include public-domain scores and mõdKeys arrangements. Pianos: Salamander Grand (CC-BY) and mõd's own concert grand. Your stars stay on this device. ";
      var a = el("a", "", "More mõd apps"); a.href = "https://modriff.com/"; foot.appendChild(document.createElement("br")); foot.appendChild(a);
    }
  }

  build();
  C.addListener("ModBilling", "entitlement", take);
  call("ModBilling", "status").then(take, function (e) { log("billing status failed " + (e && e.message)); });
})(this);
