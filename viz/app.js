"use strict";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const TAU = 2 * Math.PI;
const colors = ["#5fdc6a", "#b46bff", "#2ad4c8", "#ffd23f", "#ff9a3c", "#3a9bff", "#ff5a5f", "#6f7bff"];
const rgb = ["95, 220, 106", "180, 107, 255", "42, 212, 200", "255, 210, 63", "255, 154, 60", "58, 155, 255", "255, 90, 95", "111, 123, 255"];
const sphereColors = [
  ["#eaffed", "#a1f8a8", "#329b4c", "#174321"],
  ["#fbf1ff", "#e1b9ff", "#7435b4", "#352153"],
  ["#e2fffb", "#91f5e6", "#208b87", "#123f45"],
  ["#fffae1", "#ffe693", "#b48524", "#503818"],
  ["#fff5e5", "#ffcd98", "#b9571e", "#592b14"],
];
const defaultCamera = { yaw: -0.36, pitch: 0.26 };
const viewCameras = {
  traces: { yaw: -0.12, pitch: 0.10 },
  wave: { yaw: -0.57, pitch: 0.4 },
  rings: { yaw: -0.12, pitch: 0.09 },
  wheel: { yaw: 0, pitch: 0 },
  rain: { yaw: -0.25, pitch: 0.22 },
};
const savedCameras = new Map();
const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const letters = Object.keys(natural);
const play = $("#play");
const sound = $("#sound");
const tempo = $("#tempo");
const chordType = $("#chord-type");
const pitchRoot = $("#root-note");
const beatLane = $("#beat-lane");
const rateUnit = $("#rate-unit");
const traceAxes = [$("#trace-x"), $("#trace-y"), $("#trace-z")];
const canvas = $("#cradle");
const simulator = $(".simulator");
const viewport = $("#viewport");
const stageCtx = canvas.getContext("2d", { alpha: false });
const sceneLayer = document.createElement("canvas");
const ctx = sceneLayer.getContext("2d");
const pulseMap = $(".pulse-map");
const laneCount = $("#lane-count");
const lanePulses = $("#lane-pulses");
// Up to 64 lanes of up to 1,000 pulses each (it was 30 lanes of 64: room for long
// cycles like 999:1000 and for wide ladders, which is what a study of near-unisons needs).
const maxLanes = 64;
const maxPulses = 1000;
// Above this many pulses a lane's grid row is drawn as a fine comb in CSS, not one
// element per pulse: 64 lanes of 1,000 marks would be 64,000 elements.
const gridMarkLimit = 128;
const laneNames = Array.from({ length: maxLanes }, (_, lane) => String(lane + 1));
const laneSettings = [3, 2, 5, 7, 11, ...Array.from({ length: maxLanes - 5 }, (_, index) => index + 12)];
const tracks = [];
const laneDegrees = [];
const speedStrip = $("#speed-strip");
const speedTape = $("#speed-tape");
const cradleGuide = "A flash as a ball passes through the middle of its swing marks a strike. Watch for different colors flashing together. Faster swings travel a shorter arc. The colored trail shows the arc swept by each ball.";
const sceneGuides = {
  interference: {
    caption: "One colored wave per lane. White shows their average.",
    explanation: "The stage spans one vibration of the first lane. Each colored ribbon follows a sine wave at its lane’s rate. The white line adds the waves at equal strength and divides by the lane count.",
    watch: "The vertical line marks the present moment. When waves crest together, they reinforce each other. Opposite peaks and troughs cancel in the white line.",
    fast: "Fast waves are sampled on first-lane beats",
  },
  traces: {
    title: "Phase traces",
    caption: "Two lanes draw one path.",
    explanation: "The Horizontal lane moves the white dot side to side. The Vertical lane moves it up and down. Each pulse drives one full back-and-forth motion. Choose Depth to add a third lane, then drag to see it in 3D.",
    watch: "The bright trail is where the dot just traveled. The faint outline shows more of its route. When the motions repeat together, the outline closes. Changing a lane changes the shape.",
    fast: "Fast traces leave a longer afterimage",
  },
  wave: {
    title: "Pendulum wave",
    caption: "Each pendulum swings at its lane’s rate.",
    explanation: "Each pendulum sounds at one end of its swing. Pendulums running at different rates pull into and out of alignment, making a wave across the row.",
    watch: "Slow pendulums swing wide. Faster ones tighten into a short colored arc. Follow the bright end of a trail to see where its pendulum is now.",
    fast: "Faster swings leave shorter, denser trails",
  },
  rings: {
    title: "Pulse rings",
    caption: "One lap around a ring is one pulse.",
    explanation: "Each ring is a lane with a dot that moves at its own rate. The lane strikes when its dot crosses the line that runs out from the center.",
    watch: "Two rings lighting up at that line together are playing at the same instant.",
    fast: "Fast trails wrap around the rings",
  },
  wheel: {
    title: "Pulse wheel",
    caption: "Every pulse is a point. One line sweeps them all.",
    explanation: "Each ring is a lane, with its pulses spaced evenly around it. The line turns at a steady speed, and a lane strikes each time the line reaches one of its points.",
    watch: "Points that line up along the line play at the same instant. In pure tuning or your own pulse counts, one lap is one full cycle and every lane lines up at the top. In equal tuning the pattern never quite closes, so the points drift from lap to lap.",
    fast: "At speed the line blurs into a disc",
  },
  rain: {
    title: "Pulse rain",
    caption: "Each drop lands on its lane’s pulse.",
    explanation: "Each lane repeats a fall at its pulse rate. When a drop lands, a ripple marks the strike and the next drop begins.",
    watch: "Look for ripples appearing together at the bottom, even when the other drops are at different heights.",
    fast: "Fast drops leave continuous streams",
  },
  parallel: {
    title: "Rhythm cradle",
    caption: "Parallel rails line up the swings.",
    explanation: "Each color is a lane. Small patterns can spread one lane’s pulses across several balls, while larger patterns use one ball per lane.",
    watch: cradleGuide,
  },
  crossed: {
    title: "Crossed cradle",
    caption: "The rails angle across each other.",
    explanation: "The angled rails let you watch the lanes swing along different paths. Color connects each ball to its lane.",
    watch: cradleGuide,
  },
  orbit: {
    title: "Orbit cradle",
    caption: "The pendulums swing from a circular frame.",
    explanation: "The circle is a frame for the pendulums. Follow a color to see how its swings line up with the lanes around it.",
    watch: cradleGuide,
  },

};
const compare = $("#compare");
const frequencyMap = $("#frequency-map");
const state = {
  mode: "frequency",
  tuning: "pure",
  anchorRate: 0,
  frequency: null,
  shownWindow: -1,
  ratio: [3, 2],
  beatLane: 0,
  // How far below pitch it plays: every lane runs at its pitch divided by this. One number
  // for the whole range, so ÷60 means the same thing for every chord, and halving it is
  // one octave closer to pitch. (It replaced a tempo plus a ÷1,000/÷100/÷10 multiplier:
  // the useful range fell between those steps.)
  slowdown: 120,
  view: "rings",
  camera: { ...viewCameras.rings },
  // "pulse": a click per strike that becomes a pulse wave at pitch (the default: you hear
  // the rhythm turn into the chord); "rates": a tap per strike, crossfading to a sine at
  // pitch; "notes": each strike plays its note of the pitch set.
  soundMode: "pulse",
  rhythmNotes: [],
  playing: false,
  sound: false,
  anchorTime: 0,
  anchorCycle: 0,
};

let audio;
let bus;
let masterOutput;
let frequencyNode;
let loadingFrequencyAudio;
let soundRequested;
let soundRequest = 0;
let audioRevision = 0;
let frameDirty = true;
const audioPhases = [];
const voices = new Set();
const mod = (x, n) => ((x % n) + n) % n;
const clock = () => performance.now() / 1000;
// var, not const: formatRhythmTime (far above) may run before a const here is set.
var compactNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const frequencyMode = () => state.mode === "frequency";
const pulseRates = () => frequencyMode()
  ? state.frequency.notes.map((note) => note[state.tuning] / state.frequency.referenceHz)
  : state.ratio;
const pitchRate = () => frequencyMode() ? state.frequency.referenceHz : fullPitch(pitchOf(pitchRoot.value)) / Math.min(...state.ratio);
const rhythmAtPitch = () => state.slowdown <= 1;
// Speed positions are log-scaled, 100 steps a decade, with pitch at 500 (the old range
// slider's right end). The speed strip has no ends, so a position can be anything from
// a trillion times slower than pitch to the top of the audible range above it.
const speedSteps = 100;
const speedTop = 500;
const slowdownOf = (value) => 10 ** ((speedTop - value) / speedSteps);
const sliderOf = (slowdown) => speedTop - Math.log10(slowdown) * speedSteps;
const maxSlowdown = 1e12;
// Above pitch the strip stops where speeding up stops changing anything: the highest lane
// reaches the 4 kHz ceiling in cyclesPerSecond.
const minSlowdown = () => Math.min(1, Math.max(1 / 16, pitchRate() * Math.max(...pulseRates()) / 4000));
const cyclesPerSecond = () => {
  const rates = pulseRates();
  return Math.min(pitchRate() / state.slowdown, 4000 / Math.max(...rates));
};
const speedGlide = 0.04;
const elapsedFromAnchor = (now) => Math.max(0, now - state.anchorTime);

function currentRate(now) {
  const target = cyclesPerSecond();
  return target + (state.anchorRate - target) * Math.exp(-elapsedFromAnchor(now) / speedGlide);
}

function position(now = clock()) {
  if (!state.playing) return state.anchorCycle;
  const elapsed = elapsedFromAnchor(now);
  const target = cyclesPerSecond();
  const ramp = (state.anchorRate - target) * speedGlide * -Math.expm1(-elapsed / speedGlide);
  return state.anchorCycle + elapsed * target + ramp;
}

function pitchOf([letter, accidental]) {
  return natural[letter] + (accidental === "♯" ? 1 : accidental === "♭" ? -1 : 0);
}

function spellNote(tonic, degree, semitone) {
  const noteLetter = letters[(letters.indexOf(tonic[0]) + degree) % 7];
  const alteration = mod(semitone - natural[noteLetter] + 6, 12) - 6;
  return noteLetter + (alteration < 0 ? "♭".repeat(-alteration) : "♯".repeat(alteration));
}

const fullPitch = (semitone) => 440 * 2 ** ((semitone - 9) / 12);

function setupPitchOptions() {
  for (const { label, sets } of pitchGroups) {
    const group = document.createElement("optgroup");
    group.label = label;
    group.append(...Object.entries(sets).map(([id, set]) => new Option(set.label, id)));
    chordType.append(group);
  }
}

function pitchSetName(root, collection) {
  return root + collection.suffix;
}

function updateFrequencyChord() {
  const rootName = $("#root-note").value;
  const chord = pitchSets[chordType.value];
  const root = pitchOf(rootName);
  const rootHz = fullPitch(root);
  state.frequency = {
    name: pitchSetName(rootName, chord),
    referenceHz: rootHz / chord.ratios[0],
    notes: chord.semitones.map((interval, lane) => ({
      name: spellNote(rootName, chord.degrees[lane], root + interval),
      pure: rootHz * chord.ratios[lane] / chord.ratios[0],
      equal: fullPitch(root + interval),
    })),
  };

}

function formatTime(seconds) {
  if (seconds > 0 && seconds < 0.1) return Math.round(seconds * 1000) + " ms";
  return seconds.toLocaleString("en", { maximumFractionDigits: seconds < 10 ? 2 : 1 }) + " s";
}

function formatRhythmTime(seconds) {
  if (seconds < 60) return formatTime(seconds);
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  if (minutes < 60) {
    const remaining = whole % 60;
    return `${minutes}m${remaining ? ` ${remaining}s` : ""}`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const remaining = minutes % 60;
    return `${hours}h${remaining ? ` ${remaining}m` : ""}`;
  }
  // The speed strip goes on to a trillion times slower than pitch: days, then years.
  const days = seconds / 86400;
  if (days < 730) return `${Math.floor(days)}d${hours % 24 ? ` ${hours % 24}h` : ""}`;
  const years = days / 365.25;
  return `${years < 1e4 ? Math.round(years).toLocaleString("en") : compactNumber.format(years)} years`;
}

function formatHz(hertz) {
  return hertz.toFixed(hertz < 1 ? 3 : hertz < 10 ? 2 : 1);
}

function updateFrequencyLabels(speedOnly = false) {
  if (!frequencyMode()) return;
  const isPure = state.tuning === "pure";
  const { ratios, tuningNote } = pitchSets[chordType.value];
  const length = 1 / cyclesPerSecond();
  $("#stage-chord").textContent = state.frequency.name;
  $("#frequency-ratio").textContent = isPure
    ? ratios.join(":")
    : state.frequency.notes.map((note) => (note.equal / state.frequency.notes[0].equal).toFixed(3).replace(/0+$/, "").replace(/\.$/, "")).join(":");
  $("#window-length").textContent = (isPure ? "SHARED CYCLE" : "PURE REFERENCE WINDOW") + " · " + formatTime(length);
  $("#tuning-description").textContent = isPure
    ? `In this pure tuning, the notes complete ${ratios.join(", ")} vibrations and meet again every ${formatTime(length)}.`
    : "In equal temperament, the notes drift past the pure-tuned alignment and never share an exact repeat.";
  if (tuningNote && isPure) $("#tuning-description").textContent += " " + tuningNote;
  $("#comparison-key").hidden = !compare.checked;
  $("#comparison-label").textContent = isPure ? "Equal temperament" : "Pure tuning";
  if (speedOnly === true) {
    $("#window-end").textContent = formatTime(length);
    frequencyMap.querySelectorAll(".frequency-value b").forEach((value, lane) => {
      // Between a chord change and the rows being redrawn there can be more rows than notes.
      const note = state.frequency.notes[lane];
      if (note) value.textContent = formatHz(note[state.tuning] * cyclesPerSecond() / state.frequency.referenceHz) + " Hz";
    });
  } else {
    state.shownWindow = -1;
    drawFrequencyWindow(Math.floor(position()));
  }
  if (speedOnly !== true) updateTraceGuide();
}

function marksInWindow(track, rate, windowIndex, alternate) {
  const first = Math.ceil(windowIndex * rate - 1e-8);
  if (rate > 45) {
    const row = document.createElement("span");
    row.className = alternate ? "frequency-dense alternate" : "frequency-dense";
    row.style.setProperty("--period", (100 / rate) + "%");
    row.style.transform = `translateX(${Math.max(0, first / rate - windowIndex) * 100}%)`;
    track.append(row);
    return;
  }
  const limit = (windowIndex + 1) * rate - 1e-8;
  for (let pulse = first; pulse < limit; pulse++) {
    const phase = Math.max(0, pulse / rate - windowIndex);
    const tick = document.createElement("span");
    tick.className = alternate ? "frequency-hit alternate" : "frequency-hit";
    tick.style.left = (phase * 100) + "%";
    if (!alternate) tick.dataset.phase = phase;
    tick.setAttribute("aria-hidden", "true");
    track.append(tick);
  }
}

function drawFrequencyWindow(windowIndex) {
  if (windowIndex === state.shownWindow) return;
  state.shownWindow = windowIndex;
  const length = 1 / cyclesPerSecond();
  $("#window-start").textContent = "0 s";
  $("#window-end").textContent = formatTime(length);
  frequencyMap.replaceChildren();
  frameDirty = true;
  const reference = state.frequency.referenceHz;
  state.frequency.notes.forEach((note, lane) => {
    const label = document.createElement("span");
    label.className = "frequency-lane";
    label.style.setProperty("--lane", frequencyColor(lane));
    label.dataset.lane = lane;
    label.append(document.createElement("i"), note.name);
    const track = document.createElement("div");
    track.className = "frequency-track";
    track.dataset.rate = note[state.tuning] / reference;
    track.classList.toggle("dense", note[state.tuning] / reference > 45);
    track.style.setProperty("--lane", frequencyColor(lane));
    const normal = note[state.tuning];
    const other = state.tuning === "pure" ? "equal" : "pure";
    marksInWindow(track, normal / reference, windowIndex, false);
    if (compare.checked) marksInWindow(track, note[other] / reference, windowIndex, true);
    const values = document.createElement("span");
    values.className = "frequency-value";
    values.style.setProperty("--lane", frequencyColor(lane));
    const slowed = document.createElement("b");
    slowed.textContent = `${formatHz(normal * cyclesPerSecond() / state.frequency.referenceHz)} Hz`;
    values.append(`${formatHz(normal)} → `, slowed);
    frequencyMap.append(label, track, values);
  });
}

function refreshFrequency() {
  updateFrequencyChord();
  updateStrikeNotes();
  if (!frequencyMode()) updateRhythmReadout();
  updatePatternControls();
  updateFrequencyLabels();
  updateTraceSelectors();
  jumpTo(0);
}

function setMode(mode) {
  if (mode === state.mode) return;
  state.mode = mode;
  state.beatLane = frequencyMode() ? 0 : Math.min(1, state.ratio.length - 1);
  $$("[data-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  $$("[data-frequency], [data-rhythm]").forEach((element) => {
    element.hidden = frequencyMode() ? element.hasAttribute("data-rhythm") : element.hasAttribute("data-frequency");
  });
  updatePatternControls();
  updateFrequencyLabels();
  updateTraceSelectors();
  jumpTo(0);
}

function setAnchor(cycle) {
  state.anchorTime = clock();
  state.anchorCycle = cycle;
  state.anchorRate = cyclesPerSecond();
  cancelVoices();
  syncPulseAudio(cycle);
}

function updateRhythmReadout(rate = cyclesPerSecond()) {
  const pitched = rhythmAtPitch();
  const useNotes = state.soundMode === "notes";
  $("#stage-chord").textContent = state.ratio.length > 6 ? state.ratio.length + " lanes" : state.ratio.join(":");
  tracks.forEach((track, lane) => {
    const detail = track.previousElementSibling.querySelector(".lane-note");
    const hz = state.ratio[lane] * rate;
    const reading = rateText(hz * Number(rateUnit.value)) + " " + rateUnit.selectedOptions[0].textContent;
    detail.textContent = !pitched && useNotes ? `${state.rhythmNotes[lane]?.name ?? ""} · ${reading}` : reading;
  });
  $("#rhythm-grid-description").textContent = pitched
    ? "The pitch beside each lane comes from its pulse rate."
    : "Each row is a lane. Dots mark its strikes within the shared cycle.";
}

function updateStrikeNotes(refreshOptions = true) {
  const collection = pitchSets[chordType.value];
  const root = pitchOf(pitchRoot.value);
  state.rhythmNotes = state.ratio.map((_, lane) => {
    const chosen = laneDegrees[lane];
    const degree = chosen < collection.semitones.length ? chosen : lane % collection.semitones.length;
    const octave = Math.floor(lane / collection.semitones.length) % 2 ? 1 : 0;
    const semitone = root + collection.semitones[degree];
    return {
      name: spellNote(pitchRoot.value, collection.degrees[degree], semitone),
      hertz: state.frequency.notes[degree][state.tuning] * (octave ? 1 : 0.5),
    };
  });
  if (!refreshOptions) return;
  for (const select of lanePulses.querySelectorAll("select")) {
    const lane = Number(select.dataset.lane);
    select.replaceChildren(...state.frequency.notes.map((note, index) => new Option(note.name, index)));
    const chosen = laneDegrees[lane];
    select.value = chosen < select.options.length ? chosen : lane % select.options.length;
  }
}

function renderRhythmGrid() {
  tracks.forEach((track, lane) => {
    const count = state.ratio[lane];
    track.litMark = undefined;
    track.classList.toggle("comb", count > gridMarkLimit);
    track.style.setProperty("--pulses", count);
    if (count > gridMarkLimit) {
      track.replaceChildren();
      return;
    }
    track.replaceChildren(...Array.from({ length: count }, (_, pulse) => {
      const mark = document.createElement("span");
      mark.className = "pulse-mark";
      mark.style.left = `${100 * pulse / count}%`;
      mark.append(document.createElement("i"));
      mark.title = `Pulse ${pulse + 1} of ${count}`;
      return mark;
    }));
  });
  updateRhythmReadout();
}

function jumpTo(cycle) {
  setAnchor(cycle);
  if (frequencyMode()) drawFrequencyWindow(Math.floor(cycle));
}

function togglePlay() {
  const cycle = playbackPhase(clock()).cycle;
  resetPerformanceClock();
  state.playing = !state.playing;
  setAnchor(cycle);
  if (state.playing && soundRequested !== false) {
    if (!state.sound || audio?.state !== "running") requestSound(true, cycle);
  }
  play.classList.toggle("is-playing", state.playing);
  $("#play-label").textContent = state.playing ? "Pause" : "Play";
  $(".chord-status span").textContent = state.playing ? "NOW PLAYING" : "PATTERN";
}

function setSound(enabled, cycle) {
  state.sound = enabled;
  sound.setAttribute("aria-pressed", String(enabled));
  $("#sound-label").textContent = enabled ? "Sound on" : "Sound off";
  if (!enabled) cancelVoices();
  syncPulseAudio(cycle);
}

function syncPulseAudio(cycle) {
  if (!frequencyNode) return;
  const enabled = state.playing && state.sound;
  if (enabled) {
    const now = clock();
    audioPhases.length = 0;
    frequencyNode.port.postMessage({
      type: "transport",
      revision: ++audioRevision,
      cycle: cycle ?? position(now),
      rate: currentRate(now),
      targetRate: cyclesPerSecond(),
      ratios: pulseRates(),
      pitchNotes: strikePitches(),
      pulse: state.soundMode === "pulse",
      addOvertones: true,
    });
  }
  frequencyNode.port.postMessage({ type: "volume", enabled });
}

async function preparePulseAudio() {
  if (!audio.audioWorklet || !window.AudioWorkletNode) return false;
  if (!loadingFrequencyAudio) {
    loadingFrequencyAudio = audio.audioWorklet.addModule("./pulse-processor.js?v=r2").then(() => {
      frequencyNode = new AudioWorkletNode(audio, "continuous-pulses", {
        numberOfInputs: 0,
        outputChannelCount: [2],
      });
      frequencyNode.port.onmessage = ({ data }) => {
        if (data.type !== "phase" || data.revision !== audioRevision) return;
        audioPhases.push(data);
        if (audioPhases.length > 64) audioPhases.shift();
      };
      frequencyNode.connect(masterOutput);
      return true;
    }).catch(() => {
      loadingFrequencyAudio = undefined;
      return false;
    });
  }
  return loadingFrequencyAudio;
}

async function readyAudio() {
  const AudioEngine = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioEngine) return false;
  try {
    if (!audio) {
      audio = new AudioEngine();
      bus = audio.createDynamicsCompressor();
      masterOutput = audio.createGain();
      masterOutput.connect(audio.destination);
      bus.connect(masterOutput);
    }
    await audio.resume();
    return audio.state === "running";
  } catch {
    return false;
  }
}

async function requestSound(enabled, resumeAt) {
  const request = ++soundRequest;
  soundRequested = enabled;
  if (!enabled) {
    setSound(false);
    return;
  }
  $("#sound-label").textContent = "Loading sound…";
  const ready = await readyAudio() && await preparePulseAudio();
  if (request !== soundRequest) return;
  if (ready && state.playing && resumeAt !== undefined) {
    resumeAt = state.anchorCycle;
    state.anchorTime = clock();
    state.anchorRate = cyclesPerSecond();
  }
  setSound(ready, resumeAt);
  if (!ready) $("#sound-label").textContent = "Audio unavailable";
}

function toggleSound() {
  requestSound(!soundRequested);
}

async function auditionFrequencyChord() {
  if (!await readyAudio()) {
    $("#audition").textContent = "Audio unavailable";
    return;
  }
  cancelVoices();
  const when = audio.currentTime + 0.025;
  const pitches = frequencyMode()
    ? state.frequency.notes.map((note) => note[state.tuning])
    : [...new Set(state.rhythmNotes.map((note) => note.hertz))];
  previewNotes(pitches, frequencyMode() && pitchSets[chordType.value].scale, when);
}

function previewNotes(frequencies, isScale, when) {
  frequencies.forEach((hertz, index) => {
    playVoice(when + (isScale ? index * 0.17 : index * 0.018), hertz, isScale ? 0.61 : 1.15,
      "sine", isScale ? 0.19 : 0.12, 0.018);
  });
}

function cancelVoices() {
  if (!audio) return;
  audio.hush?.();
  const now = audio.currentTime;
  for (const voice of voices) {
    if (voice.start > now) {
      voice.oscillator.stop(now);
      continue;
    }
    const level = voice.gain.gain;
    if (typeof level.cancelAndHoldAtTime === "function") level.cancelAndHoldAtTime(now);
    else {
      level.cancelScheduledValues(now);
      level.setValueAtTime(level.value, now);
    }
    level.setTargetAtTime(0, now, 0.008);
    voice.oscillator.stop(now + 0.04);
  }
  voices.clear();
}

function playVoice(when, frequency, duration, type, peak, attack) {
  // In the app its own engine sings it (native.js).
  if (audio.voice) { audio.voice(when, frequency, duration, peak, attack); return; }
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(peak, when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  oscillator.connect(gain);
  gain.connect(bus);
  const voice = { oscillator, gain, start: when };
  voices.add(voice);
  oscillator.onended = () => {
    voices.delete(voice);
    oscillator.disconnect();
    gain.disconnect();
  };
  oscillator.start(when);
  oscillator.stop(when + duration + 0.02);
}

play.addEventListener("click", togglePlay);
document.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.defaultPrevented || event.isComposing) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && target !== play &&
      (target.isContentEditable || target.closest('input:not([type="range"]), textarea, select, button, a[href], summary'))) return;
  event.preventDefault();
  if (!event.repeat) togglePlay();
});
sound.addEventListener("click", toggleSound);
$("#audition").addEventListener("click", auditionFrequencyChord);
const soundModeHints = {
  pulse: "Each strike is a click. Speed up and the clicks run together into a buzz, then a tone: the rhythm becomes the chord.",
  rates: "Each strike is a soft tap. Near pitch the taps fade into pure sine tones.",
  notes: "Each strike plays its note of the pitch set, so slow rhythms sound like an arpeggio.",
};
function setRhythmSoundMode(mode) {
  if (state.soundMode === mode) return;
  state.soundMode = mode;
  $$("[data-sound-mode]").forEach((option) => option.setAttribute("aria-pressed", String(option.dataset.soundMode === mode)));
  $("#sound-source-hint").textContent = soundModeHints[mode];
  updateRhythmReadout();
  updateVoicing();
}

for (const button of $$("[data-sound-mode]")) {
  button.addEventListener("click", () => setRhythmSoundMode(button.dataset.soundMode));
}
$("#hear-lane-chord").addEventListener("click", () => {
  setSlowdown(1);
  const wasPlaying = state.playing;
  if (!wasPlaying) togglePlay();
  if (!state.sound && (wasPlaying || soundRequested === false)) {
    requestSound(true, wasPlaying ? undefined : state.anchorCycle);
  }
});
$("#chord-type").addEventListener("change", refreshFrequency);
$("#root-note").addEventListener("change", refreshFrequency);
compare.addEventListener("change", updateFrequencyLabels);
for (const button of $$("[data-mode]")) {
  button.addEventListener("click", () => setMode(button.dataset.mode));
}
for (const button of $$("[data-tuning]")) {
  button.addEventListener("click", () => {
    if (state.tuning === button.dataset.tuning) return;
    state.tuning = button.dataset.tuning;
    $$("[data-tuning]").forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
    refreshFrequency();
  });
}
function glideSpeed(update) {
  const now = clock();
  const cycle = position(now);
  const rate = currentRate(now);
  update();
  state.anchorCycle = cycle;
  state.anchorTime = now;
  state.anchorRate = state.playing ? rate : cyclesPerSecond();
  frequencyNode?.port.postMessage({ type: "speed", rate: cyclesPerSecond() });
}

$("#restart").addEventListener("click", () => {
  performanceTime = 0;
  performanceAnchor = clock();
  const sweep = speedSweep;
  if (sweep.duration) {
    sweep.start = 0;
    sweep.phase = 0;
    advanceSweep(0, true);
  }
  jumpTo(0);
});
$("#camera-reset").addEventListener("click", () => {
  state.camera = { ...(viewCameras[state.view] ?? defaultCamera) };
  lens.panX = lens.panY = 0;
  room.view = { yaw: 0, pitch: 0 };
  frameDirty = true;
});
function slowdownText(slowdown, compact = false) {
  if (Math.abs(slowdown - 1) < 1e-9) return "Pitch";
  if (slowdown < 1) return "×" + Number((1 / slowdown).toPrecision(3));
  if (compact || slowdown >= 1e7) return "÷" + compactNumber.format(slowdown);
  const digits = slowdown < 10 ? 2 : slowdown < 100 ? 1 : 0;
  return "÷" + slowdown.toLocaleString("en", { maximumFractionDigits: digits });
}

function updateRhythmSpeedLabels() {
  const slowdown = state.slowdown;
  const rate = cyclesPerSecond();
  const octaves = Math.log2(slowdown);
  const octaveText = Math.abs(octaves).toLocaleString("en", { maximumFractionDigits: 1 });
  $("#rhythm-speed-label").textContent = slowdownText(slowdown);
  $("#speed-octaves").textContent = Math.abs(octaves) < 0.05 ? "at pitch"
    : `${octaveText} octaves ${octaves > 0 ? "below" : "above"} pitch`;
  speedStrip.setAttribute("aria-valuenow", (-octaves).toFixed(2));
  speedStrip.setAttribute("aria-valuetext", Math.abs(octaves) < 0.05 ? "At pitch"
    : octaves < 0 ? `${octaveText} octaves above pitch` : `Pitch divided by ${Math.round(slowdown).toLocaleString("en")}`);
  drawSpeedTape();
  $$("[data-slowdown]").forEach((button) => {
    button.setAttribute("aria-pressed", String(Math.abs(Number(button.dataset.slowdown) / slowdown - 1) < 0.002));
  });
  const rates = pulseRates();
  const low = Math.min(...rates) * rate;
  const high = Math.max(...rates) * rate;
  $("#grid-duration").textContent = "CYCLE · " + formatRhythmTime(1 / rate);
  // Below a hundredth of a hertz the Hz figures read 0.000; a time between strikes says more.
  $("#rhythm-hz").textContent = high < 0.01
    ? (low === high ? `a strike every ${formatRhythmTime(1 / low)}` : `a strike every ${formatRhythmTime(1 / high)} to ${formatRhythmTime(1 / low)} across lanes`)
    : low === high ? `${formatHz(low)} Hz` : `${formatHz(low)}–${formatHz(high)} Hz across lanes`;
  $("#harmonic-hint").textContent = "At pitch, each lane sounds at its own pulse rate.";
  showRate();
  if (frequencyMode() && state.shownWindow !== -1) updateFrequencyLabels(true);
  else if (!frequencyMode()) updateRhythmReadout(rate);
}

function setSlowdown(slowdown, { keepSweep = false } = {}) {
  if (!keepSweep) stopSweep();
  const value = Math.max(minSlowdown(), Math.min(maxSlowdown, slowdown));
  glideSpeed(() => { state.slowdown = value; });
  if (rhythmAtPitch()) cancelVoices();
  updateRhythmSpeedLabels();
  return value;
}

// The speed strip: an endless ruler of octaves under a fixed needle, slower to the left,
// faster to the right. It replaced a range slider that stopped at ÷100,000 and at pitch;
// a ruler can be dragged (and flung) as far as you like, because it is the ruler that
// moves. Dragging it left brings faster speeds under the needle, as on any ruler picker.
const tapeOctave = 64;
const speedFling = { velocity: 0, frame: 0, last: 0 };

function drawSpeedTape() {
  const w = speedTape.clientWidth, h = speedTape.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (speedTape.width !== Math.round(w * dpr) || speedTape.height !== Math.round(h * dpr)) {
    speedTape.width = Math.round(w * dpr);
    speedTape.height = Math.round(h * dpr);
  }
  const tape = speedTape.getContext("2d");
  tape.setTransform(dpr, 0, 0, dpr, 0, 0);
  tape.clearRect(0, 0, w, h);
  const style = getComputedStyle(speedStrip);
  const ink = style.color;
  const current = Math.log2(state.slowdown);
  const centre = w / 2;
  const xOf = (octave) => centre - (octave - current) * tapeOctave;
  const lowest = Math.log2(minSlowdown()), highest = Math.log2(maxSlowdown);
  // Shade what lies past the ends (above the audible top, or past a trillion).
  tape.fillStyle = "rgba(0, 0, 0, 0.28)";
  if (xOf(lowest) < w) tape.fillRect(Math.max(0, xOf(lowest)), 0, w, h);
  if (xOf(highest) > 0) tape.fillRect(0, 0, Math.min(w, xOf(highest)), h);
  const reach = w / 2 / tapeOctave + 1;
  tape.font = "600 10.5px system-ui, sans-serif";
  tape.textAlign = "center";
  tape.textBaseline = "top";
  for (let quarter = Math.floor((current - reach) * 4); quarter <= Math.ceil((current + reach) * 4); quarter++) {
    const octave = quarter / 4;
    if (octave < lowest - 1e-9 || octave > highest + 1e-9) continue;
    const x = Math.round(xOf(octave)) + 0.5;
    const whole = quarter % 4 === 0;
    tape.strokeStyle = ink;
    tape.globalAlpha = whole ? 0.75 : 0.32;
    tape.beginPath();
    tape.moveTo(x, h);
    tape.lineTo(x, h - (whole ? 15 : 8));
    tape.stroke();
    if (whole) {
      tape.globalAlpha = octave === 0 ? 1 : 0.8;
      tape.fillStyle = octave === 0 ? style.getPropertyValue("--accent") || ink : ink;
      tape.fillText(slowdownText(2 ** octave, true), x, 7);
    }
  }
  tape.globalAlpha = 1;
}

function moveSpeedBy(octaves) {
  const before = state.slowdown;
  const after = setSlowdown(before * 2 ** octaves);
  return after !== before * 2 ** octaves;
}

function stopSpeedFling() {
  cancelAnimationFrame(speedFling.frame);
  speedFling.velocity = 0;
}

let speedDrag;
speedStrip.addEventListener("pointerdown", (event) => {
  if (speedDrag || event.button !== 0) return;
  stopSpeedFling();
  speedDrag = { id: event.pointerId, x: event.clientX, t: event.timeStamp, velocity: 0 };
  speedStrip.setPointerCapture(event.pointerId);
  speedStrip.classList.add("dragging");
});
speedStrip.addEventListener("pointermove", (event) => {
  if (event.pointerId !== speedDrag?.id) return;
  const dx = event.clientX - speedDrag.x;
  const dt = Math.max(1, event.timeStamp - speedDrag.t);
  speedDrag.velocity = speedDrag.velocity * 0.6 + (dx / dt) * 0.4;
  speedDrag.x = event.clientX;
  speedDrag.t = event.timeStamp;
  if (dx) moveSpeedBy(dx / tapeOctave);
});
speedStrip.addEventListener("lostpointercapture", (event) => {
  if (event.pointerId !== speedDrag?.id) return;
  const idle = event.timeStamp - speedDrag.t;
  const velocity = idle < 80 ? speedDrag.velocity : 0;
  speedDrag = undefined;
  speedStrip.classList.remove("dragging");
  // A flick keeps the ruler running and slows it like friction (about a second).
  if (Math.abs(velocity) < 0.15) return;
  speedFling.velocity = velocity;
  speedFling.last = performance.now();
  const glide = (now) => {
    const dt = Math.min(50, now - speedFling.last);
    speedFling.last = now;
    const stopped = moveSpeedBy(speedFling.velocity * dt / tapeOctave);
    speedFling.velocity *= Math.exp(-dt / 320);
    if (!stopped && Math.abs(speedFling.velocity) > 0.02) speedFling.frame = requestAnimationFrame(glide);
  };
  speedFling.frame = requestAnimationFrame(glide);
});
speedStrip.addEventListener("wheel", (event) => {
  event.preventDefault();
  stopSpeedFling();
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  moveSpeedBy(-delta * (event.deltaMode === 1 ? 16 : 1) / tapeOctave);
}, { passive: false });
speedStrip.addEventListener("keydown", (event) => {
  const step = { ArrowRight: -1 / 12, ArrowUp: -1 / 12, ArrowLeft: 1 / 12, ArrowDown: 1 / 12, PageUp: -1, PageDown: 1 }[event.key];
  if (event.key === "Home") {
    event.preventDefault();
    stopSpeedFling();
    setSlowdown(1);
    return;
  }
  if (step === undefined) return;
  event.preventDefault();
  stopSpeedFling();
  moveSpeedBy(step);
});
new ResizeObserver(drawSpeedTape).observe(speedTape);
for (const button of $$("[data-slowdown]")) {
  button.addEventListener("click", () => {
    stopSpeedFling();
    setSlowdown(Number(button.dataset.slowdown));
  });
}
// − and + move one octave: half or twice as fast.
for (const button of $$("[data-speed-step]")) {
  button.addEventListener("click", () => {
    stopSpeedFling();
    setSlowdown(state.slowdown * 2 ** -Number(button.dataset.speedStep));
  });
}

function rateText(rate) {
  return Number(rate.toPrecision(5)).toLocaleString("en", { maximumFractionDigits: 12 });
}

function showRate() {
  const hz = cyclesPerSecond() * pulseRates()[state.beatLane];
  if (document.activeElement !== tempo) tempo.value = Number((hz * Number(rateUnit.value)).toPrecision(7));
  $("#rate-equivalents").textContent = `${rateText(hz)} Hz · ${rateText(hz * 60)} BPM · ${rateText(hz * 3600)} BPH`;
}

function updatePatternControls() {
  const rates = pulseRates();
  $("#audition").textContent = frequencyMode() ? "Preview selected notes" : "Preview lane notes";
  $("#pitch-role").textContent = frequencyMode() ? "These intervals set the pulse ratios." : "With Notes selected, this pitch set voices the slower strikes. At pitch, pulse rates become tones.";
  state.beatLane = Math.min(state.beatLane, rates.length - 1);
  beatLane.replaceChildren(...rates.map((_, lane) => new Option(
    frequencyMode() ? state.frequency.notes[lane].name : "Lane " + (lane + 1), lane)));
  beatLane.value = state.beatLane;
  makeStrikeRow(rates);
  updateRhythmSpeedLabels();
  frameDirty = true;
}

tempo.addEventListener("change", () => {
  const value = tempo.valueAsNumber;
  if (Number.isFinite(value) && value > 0) {
    // A typed rate is the same control seen another way: the slowdown that puts the
    // reference lane at that rate.
    setSlowdown(pitchRate() * pulseRates()[state.beatLane] / (value / Number(rateUnit.value)));
  }
  tempo.value = Number((cyclesPerSecond() * pulseRates()[state.beatLane] * Number(rateUnit.value)).toPrecision(7));
});
rateUnit.addEventListener("change", updateRhythmSpeedLabels);
beatLane.addEventListener("change", () => {
  state.beatLane = Number(beatLane.value);
  showRate();
});

function numberWithin(input, fallback) {
  const value = input.valueAsNumber;
  return Number.isFinite(value)
    ? Math.max(Number(input.min), Math.min(Number(input.max), Math.round(value)))
    : fallback;
}

function buildRhythmLanes() {
  const labels = [];
  const controls = [];
  tracks.length = 0;
  state.ratio.forEach((count, lane) => {
    const control = document.createElement("div");
    control.className = "lane-control";
    const input = document.createElement("input");
    input.type = "number";
    input.min = 1;
    input.max = maxPulses;
    input.inputMode = "numeric";
    input.value = count;
    input.setAttribute("aria-label", `Lane ${laneNames[lane]} pulses per cycle`);
    input.addEventListener("change", () => {
      laneSettings[lane] = numberWithin(input, laneSettings[lane]);
      updateRhythm();
    });
    const select = document.createElement("select");
    select.dataset.lane = lane;
    select.setAttribute("aria-label", `Lane ${laneNames[lane]} strike note`);
    select.addEventListener("change", () => {
      laneDegrees[lane] = Number(select.value);
      updateStrikeNotes(false);
      updateRhythmReadout();
      updateVoicing();
    });
    control.append(document.createElement("i"), `Lane ${laneNames[lane]}`, select, input);
    controls.push(control);

    const label = document.createElement("span");
    label.className = "pulse-label rhythm-lane";
    const note = document.createElement("span");
    note.className = "lane-note";
    label.append(document.createElement("i"), `Lane ${laneNames[lane]}`, note);
    const track = document.createElement("div");
    track.className = "pulse-track";
    track.setAttribute("aria-label", `Lane ${laneNames[lane]} timing`);
    labels.push(label, track);
    tracks.push(track);

    for (const element of [control, label, track]) {
      element.dataset.lane = lane;
      element.style.setProperty("--lane", rhythmColor(lane));
    }
  });
  lanePulses.replaceChildren(...controls);
  pulseMap.replaceChildren(...labels);
}

function updateRhythm(cycle = frequencyMode() ? 0 : Math.floor(position())) {
  laneCount.value = numberWithin(laneCount, state.ratio.length);
  state.ratio = laneSettings.slice(0, Number(laneCount.value));
  const many = state.ratio.length > 6;
  lanePulses.classList.toggle("is-many", many);
  pulseMap.classList.toggle("is-many", many);
  if (tracks.length !== state.ratio.length) buildRhythmLanes();
  const selected = state.ratio.join(":");
  $$("[data-ratio]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.ratio === selected)));
  const ratioDisplay = $("#ratio-display");
  ratioDisplay.replaceChildren();
  $("#ratio-label").textContent = many ? "Pulses per cycle" : "Pulse ratio";
  state.ratio.forEach((count, lane) => {
    const value = document.createElement("b");
    value.textContent = count;
    value.style.setProperty("--lane", rhythmColor(lane));
    if (!many && lane > 0) {
      const divider = document.createElement("i");
      divider.textContent = ":";
      ratioDisplay.append(divider);
    }
    if (!many) ratioDisplay.append(value);
    lanePulses.children[lane].querySelector("input").value = count;
    tracks[lane].classList.toggle("dense", count >= 8);
    tracks[lane].classList.toggle("compact", count > 15 || many);
  });
  if (many) {
    ratioDisplay.textContent = `${Math.min(...state.ratio)}–${Math.max(...state.ratio)}`;
  }
  updateStrikeNotes();
  renderRhythmGrid();
  syncQuickBar();
  if (!frequencyMode()) {
    updatePatternControls();
    updateTraceSelectors();
    jumpTo(cycle);
  }
}

laneCount.addEventListener("change", () => updateRhythm());
// The quick bar under the stage: the controls people look for first, without opening a
// tab. The lane count used to live only in the Pattern tab, after switching to Pulse
// counts and below the ratio presets, and took an owner "forever" to find.
function stepLanes(step) {
  laneCount.value = String(Math.max(1, Math.min(Number(laneCount.max), state.ratio.length + step)));
  updateRhythm();
}
$("#quick-lanes-down").addEventListener("click", () => stepLanes(-1));
$("#quick-lanes-up").addEventListener("click", () => stepLanes(1));
const quickChord = $("#quick-chord");
quickChord.addEventListener("change", () => {
  chordType.value = quickChord.value;
  chordType.dispatchEvent(new Event("change"));
});
chordType.addEventListener("change", () => { quickChord.value = chordType.value; });
function syncQuickBar() {
  $("#quick-lane-count").textContent = String(state.ratio.length);
  $("#quick-lanes-down").disabled = state.ratio.length <= 1;
  $("#quick-lanes-up").disabled = state.ratio.length >= Number(laneCount.max);
  if (quickChord.options.length !== chordType.options.length) {
    quickChord.replaceChildren(...[...chordType.children].map((child) => child.cloneNode(true)));
  }
  quickChord.value = chordType.value;
}
for (const button of $$("[data-ratio]")) {
  button.addEventListener("click", () => {
    const pair = button.dataset.ratio.split(":").map(Number);
    laneSettings.splice(0, pair.length, ...pair);
    if (Number(laneCount.value) < 2) laneCount.value = "2";
    updateRhythm();
  });
}

function setView(view) {
  if (view === state.view) return;
  savedCameras.set(state.view, state.camera);
  state.camera = { ...(savedCameras.get(view) ?? viewCameras[view] ?? defaultCamera) };
  state.view = view;
  updateViewGuide();
  $("#scene-view").value = view;
}

function updateViewGuide() {
  const guide = sceneGuides[state.view];
  $("#view-caption").textContent = guide.caption;
  $("#visual-vibration").textContent = guide.fast ?? "Fast lanes show vibration";
  $("#view-guide-explanation").textContent = guide.explanation;
  $("#view-guide-watch").textContent = guide.watch;
  $("#trace-options").hidden = state.view !== "traces";
  $("#guide-axes").hidden = state.view !== "traces";
  syncMirrorControls();
  updateTraceGuide();
}

function updateTraceGuide() {
  if (state.view !== "traces") return;
  const rates = pulseRates();
  const axes = ["Horizontal", "Vertical", "Depth"];
  const equal = frequencyMode() && state.tuning === "equal";
  const cards = [];
  traceAxes.forEach((select, axis) => {
    const lane = Number(select.value);
    if (select.value === "" || lane < 0 || !rates[lane]) return;
    const source = frequencyMode() ? state.frequency.notes[lane].name : `Lane ${laneNames[lane]}`;
    const rate = equal ? `${formatHz(rates[lane] * cyclesPerSecond())} Hz` : `${Math.round(rates[lane])} pulses per cycle`;
    const card = document.createElement("li");
    const direction = document.createElement("strong");
    direction.textContent = axes[axis];
    direction.style.color = laneColor(lane);
    const detail = document.createElement("span");
    detail.textContent = `${source} · ${rate}`;
    card.append(direction, detail);
    cards.push(card);
  });
  $("#guide-axes").replaceChildren(...cards);
}

$("#view-guide-toggle").addEventListener("click", (event) => {
  const guide = $("#view-guide");
  guide.hidden = !guide.hidden;
  event.currentTarget.setAttribute("aria-expanded", String(!guide.hidden));
});

$("#scene-view").addEventListener("change", (event) => setView(event.target.value));
for (const button of $$("[data-pattern]")) {
  button.addEventListener("click", () => {
    const wave = button.dataset.pattern === "wave";
    const counts = Array.from({ length: wave ? 30 : 12 }, (_, lane) => lane + (wave ? 16 : 1));
    laneSettings.splice(0, counts.length, ...counts);
    laneCount.value = counts.length;
    $("#sequence-start").value = counts[0];
    $("#sequence-step").value = 1;
    $("#sequence-message").hidden = true;
    $(".pulse-editor").open = false;
    stopSweep();
    setView(button.dataset.pattern);
    updateRhythm(0);
  });
}

$("#sequential").addEventListener("submit", (event) => {
  event.preventDefault();
  const first = $("#sequence-start").valueAsNumber;
  const step = $("#sequence-step").valueAsNumber;
  const total = state.ratio.length;
  const message = $("#sequence-message");
  if (first + (total - 1) * step > maxPulses) {
    message.hidden = false;
    message.textContent = `The final lane would exceed ${maxPulses.toLocaleString("en")} pulses. Lower the start or step.`;
    return;
  }
  message.hidden = true;
  frameDirty = true;
  laneSettings.splice(0, total, ...Array.from({ length: total }, (_, lane) => first + lane * step));
  updateRhythm(0);
});

function updateTraceSelectors() {
  const names = frequencyMode() ? state.frequency.notes.map((note) => note.name) : laneNames.slice(0, state.ratio.length);
  const rates = pulseRates();
  traceAxes.forEach((select, axis) => {
    const previous = select.value;
    const optional = axis === 2;
    select.replaceChildren(...(optional ? [new Option("Flat", "-1")] : []));
    names.forEach((name, index) => {
      const label = frequencyMode() ? name : `${name} · ${rates[index]}`;
      select.add(new Option(label, index));
    });
    const fallback = optional ? "-1" : String(Math.min(axis, names.length - 1));
    select.value = previous !== "" && [...select.options].some((option) => option.value === previous) ? previous : fallback;
    colorTraceAxis(select);
  });
  updateTraceGuide();
}

function colorTraceAxis(select) {
  const lane = Number(select.value);
  select.style.setProperty("--axis-color", lane < 0 ? "var(--white)" : laneColor(lane));
}

traceAxes.forEach((axis) => axis.addEventListener("change", () => {
  colorTraceAxis(axis);
  updateTraceGuide();
  frameDirty = true;
}));

function strikePitches() {
  const notes = frequencyMode() ? state.frequency.notes : state.rhythmNotes;
  return state.soundMode === "notes" ? notes.map((note) => frequencyMode() ? note[state.tuning] : note.hertz) : null;
}

function updateVoicing() {
  frequencyNode?.port.postMessage({
    type: "voicing",
    pitchNotes: strikePitches(),
    pulse: state.soundMode === "pulse",
  });
}

const expand = $("#expand");
function syncExpand() {
  const expanded = document.fullscreenElement === simulator || simulator.classList.contains("is-expanded");
  expand.setAttribute("aria-label", expanded ? "Exit expanded cradle" : "Expand cradle");
  expand.title = expand.getAttribute("aria-label");
  document.body.classList.toggle("has-expanded-view", expanded);
}
function fallbackExpand() {
  simulator.classList.toggle("is-expanded");
  syncExpand();
}
expand.addEventListener("click", async () => {
  if (document.fullscreenElement === simulator) await document.exitFullscreen();
  else if (simulator.classList.contains("is-expanded") || !simulator.requestFullscreen) fallbackExpand();
  else {
    try { await simulator.requestFullscreen(); }
    catch { fallbackExpand(); }
  }
});
document.addEventListener("fullscreenchange", syncExpand);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && simulator.classList.contains("is-expanded")) fallbackExpand();
});

function turnInRoom(dx, dy, shift) {
  if ((room.drag === "look") !== shift) turnRoomView(-dx * 0.6, -dy * 0.6);
  else rotate(dx, dy);
}

function rotate(dx, dy) {
  state.camera.yaw = mod(state.camera.yaw + dx + Math.PI, TAU) - Math.PI;
  state.camera.pitch = Math.min(1.54, Math.max(-1.54, state.camera.pitch + dy));
}

function moveLens(dx, dy) {
  lens.panX = mod(lens.panX + dx, 2);
  lens.panY = mod(lens.panY + dy, 2);
  frameDirty = true;
}
let drag;
canvas.addEventListener("pointerdown", (event) => {
  if (drag || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove", (event) => {
  if (event.pointerId !== drag?.id) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (lens.enabled && !event.shiftKey) moveLens(dx / width * 1.6, -dy / height * 1.6);
  else if (room.enabled) turnInRoom(dx * 0.009, dy * 0.009, event.shiftKey && !lens.enabled);
  else rotate(dx * 0.009, dy * 0.009);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
canvas.addEventListener("lostpointercapture", () => {
  drag = undefined;
  canvas.classList.remove("dragging");
});
canvas.addEventListener("keydown", (event) => {
  const delta = { ArrowLeft: [-0.11, 0], ArrowRight: [0.11, 0], ArrowUp: [0, -0.11], ArrowDown: [0, 0.11] }[event.key];
  if (!delta) return;
  event.preventDefault();
  if (lens.enabled && !event.shiftKey) moveLens(delta[0], -delta[1]);
  else if (room.enabled) turnInRoom(...delta, event.shiftKey && !lens.enabled);
  else rotate(...delta);
});

let width = 0;
let height = 0;
let scale = 64;
let fullQualityCapture = false;
let lightPreview = false;

function resize() {
  const bounds = viewport.getBoundingClientRect();
  lightPreview = !fullQualityCapture && (bounds.width < 600 || matchMedia("(pointer: coarse)").matches);
  const dpr = Math.min(window.devicePixelRatio || 1, lightPreview ? 1 : 2);
  if (bounds.width === width && bounds.height === height && canvas.width === Math.round(width * dpr)) return;
  width = bounds.width;
  height = bounds.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  for (const layer of [sceneLayer]) {
    layer.width = canvas.width;
    layer.height = canvas.height;
  }
  for (const context of [ctx, stageCtx]) context.setTransform(dpr, 0, 0, dpr, 0, 0);
  scale = Math.min(width / 8.2, height / 4.75);
  renderFrame();
}
new ResizeObserver(resize).observe(viewport);

function rhythmColor(lane, alpha = 1) {
  if (state.ratio.length <= 5) return `rgba(${rgb[lane]}, ${alpha})`;
  const hue = 3 + 279 * lane / (state.ratio.length - 1);
  return `hsla(${hue}, 92%, 70%, ${alpha})`;
}

function frequencyColor(lane) {
  return colors[lane];
}

function laneColor(lane) {
  return frequencyMode() ? frequencyColor(lane) : rhythmColor(lane);
}

function rgba(lane, alpha) {
  return frequencyMode() ? `rgba(${rgb[lane]}, ${alpha})` : rhythmColor(lane, alpha);
}

function projector() {
  const yCos = Math.cos(state.camera.yaw);
  const ySin = Math.sin(state.camera.yaw);
  const pCos = Math.cos(state.camera.pitch);
  const pSin = Math.sin(state.camera.pitch);
  return ([x, y, z]) => {
    const horizontal = x * yCos - z * ySin;
    const depth = x * ySin + z * yCos;
    const vertical = y * pCos + depth * pSin;
    const forward = depth * pCos - y * pSin;
    const perspective = 13 / (13 + forward);
    return {
      x: width / 2 + horizontal * perspective * scale,
      y: height * 0.49 - vertical * perspective * scale,
      depth: forward,
      scale: perspective * scale,
    };
  };
}

function path(points, color, weight = 1, target = ctx) {
  target.beginPath();
  points.forEach((point, index) => {
    if (index === 0) target.moveTo(point.x, point.y);
    else target.lineTo(point.x, point.y);
  });
  target.strokeStyle = color;
  target.lineWidth = weight;
  target.stroke();
}

function circle(x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function glow(x, y, radius, color) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "transparent");
  circle(x, y, radius, gradient);
}

const backdrop = document.createElement("canvas");
const backdropCtx = backdrop.getContext("2d");
let backdropKey = "";

function drawBackdrop(project) {
  const key = [width, height, state.camera.yaw, state.camera.pitch].join("/");
  if (key !== backdropKey) {
    backdropKey = key;
    backdrop.width = Math.ceil(width);
    backdrop.height = Math.ceil(height);
    const fill = backdropCtx.createRadialGradient(width * 0.5, height * 0.45, 5, width * 0.5, height * 0.45, Math.max(width * 0.52, height * 0.65));
    fill.addColorStop(0, "#191b30");
    fill.addColorStop(0.52, "#0e1021");
    fill.addColorStop(1, "#060608");
    backdropCtx.fillStyle = fill;
    backdropCtx.fillRect(0, 0, width, height);
    for (let x = -7; x <= 7; x += 0.51) {
      for (let z = -6; z <= 6; z += 0.51) {
        const fade = Math.max(0, 0.38 - Math.hypot(x / 8, z / 6) * 0.34);
        if (!fade) continue;
        const dot = project([x, -1.53, z]);
        backdropCtx.beginPath();
        backdropCtx.arc(dot.x, dot.y, Math.max(0.55, dot.scale * 0.011), 0, TAU);
        backdropCtx.fillStyle = `rgba(151,158,181,${fade})`;
        backdropCtx.fill();
      }
    }
  }
  stageCtx.drawImage(backdrop, 0, 0, width, height);
}

function singleBobGeometry(lane, count) {
  if (state.view === "orbit") {
    const radius = 1.7;
    const angle = lane * TAU / count + 0.33;
    const at = (offset) => [
      radius * Math.cos(angle + offset), 1.39, radius * Math.sin(angle + offset),
    ];
    return {
      rail: Array.from({ length: 20 }, (_, i) => at((i / 19 - 0.5) * TAU / count * 0.91)),
      bobs: [{
        pivot: at(0),
        along: [-Math.sin(angle), 0, Math.cos(angle)],
        swing: [Math.cos(angle), 0, Math.sin(angle)],
      }],
    };
  }

  const x = count === 1 ? 0 : (2 * lane / (count - 1) - 1) * 2.24;
  const alternating = lane % 2 === 0 ? -1 : 1;
  const crossed = state.view === "crossed";
  const angle = crossed ? alternating * 0.8 : 0;
  const span = Math.min(1.2, 2.05 / Math.max(1, count - 1));
  const along = [Math.cos(angle), 0, Math.sin(angle)];
  const pivot = [x, 1.47 - lane * 0.09, crossed ? alternating * 0.78 : alternating * 0.4];
  return {
    rail: [offsetPoint(pivot, along, -span), offsetPoint(pivot, along, span)],
    bobs: [{ pivot, along, swing: [-Math.sin(angle), 0, Math.cos(angle)] }],
  };
}

function laneGeometry(lane, count) {
  const y = lane === 0 ? 1.54 : 1.21;
  const z = lane === 0 ? -0.84 : 0.83;
  if (state.view === "orbit") {
    const radius = lane === 0 ? 1.78 : 1.13;
    const offset = lane * 0.46 - Math.PI / 2;
    const at = (angle) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
    return {
      rail: Array.from({ length: 61 }, (_, i) => at(offset + TAU * i / 60)),
      bobs: Array.from({ length: count }, (_, i) => {
        const angle = offset + i * TAU / count;
        return { pivot: at(angle), along: [-Math.sin(angle), 0, Math.cos(angle)], swing: [Math.cos(angle), 0, Math.sin(angle)] };
      }),
    };
  }

  const angle = state.view === "crossed" ? (lane === 0 ? -0.63 : 0.82) : 0;
  const halfWidth = 2.51;
  const at = (dist) => [dist * Math.cos(angle), y, dist * Math.sin(angle) + (state.view === "crossed" ? z * 0.43 : z)];
  return {
    rail: [at(-halfWidth), at(halfWidth)],
    bobs: Array.from({ length: count }, (_, i) => ({
      pivot: at((2 * i / (count - 1) - 1) * 1.81),
      along: [Math.cos(angle), 0, Math.sin(angle)],
      swing: [-Math.sin(angle), 0, Math.cos(angle)],
    })),
  };
}

function offsetPoint(point, direction, distance) {
  return point.map((value, index) => value + direction[index] * distance);
}

function bobAt(bob, angle, length) {
  const [x, y, z] = offsetPoint(bob.pivot, bob.swing, Math.sin(angle) * length);
  return [x, y - Math.cos(angle) * length, z];
}

function drawCradle(cycle, project, motionRate) {
  const bobs = [];
  const rates = pulseRates();
  const singleBob = frequencyMode() || rates.length !== 2 || rates.some((count) => count < 2 || count > 7);
  rates.forEach((count, lane) => {
    const geometry = singleBob ? singleBobGeometry(lane, rates.length) : laneGeometry(lane, count);
    const hertz = motionRate * (singleBob ? count : 1);
    const swingHz = hertz / 2;
    const motion = legibleMotion(swingHz);
    const rail = geometry.rail.map(project);
    path(rail, rgba(lane, 0.07), 10);
    path(rail, rgba(lane, 0.24), 3.2);
    path(rail, rgba(lane, 0.65), 1);
    for (const end of (state.view === "orbit" ? [rail[0]] : [rail[0], rail.at(-1)])) {
      glow(end.x, end.y, 8, rgba(lane, 0.25));
      circle(end.x, end.y, 2.5, laneColor(lane));
    }

    geometry.bobs.forEach((bob, index) => {
      const swingCycle = singleBob ? cycle * count : cycle - index / count;
      const phase = mod(swingCycle, 1);
      const direction = (index + lane) % 2 === 0 ? 1 : -1;
      const peak = direction * (lane === 0 ? 0.65 : 0.78) * (state.view === "orbit" ? 0.78 : 1);
      const length = lane === 0 ? 2.36 : 2.27;
      const trail = pendulumTrail(swingCycle / 2, swingHz, peak, (angle) => bobAt(bob, angle, length));
      const location = trail.at(-1);
      const point = project(location);
      const brightness = motion * Math.exp(-phase * Math.max(14 / hertz, 4));
      bobs.push({ bob, point, lane, length, location, brightness, trail: trail.map(project) });
    });
  });

  for (const { bob, location, lane, length, brightness } of bobs) {
    const shadow = project([location[0], -1.52, location[2]]);
    glow(shadow.x, shadow.y, shadow.scale * 0.55, rgba(lane, 0.063 + brightness * 0.08));
    const guide = Array.from({ length: 19 }, (_, index) => project(bobAt(bob, (index / 18 - 0.5) * 1.52, length)));
    ctx.setLineDash([2, 4]);
    path(guide, rgba(lane, 0.26));
    ctx.setLineDash([]);
    const strikePoint = project(bobAt(bob, 0, length));
    if (brightness > 0.08) {
      ctx.beginPath();
      ctx.arc(strikePoint.x, strikePoint.y, strikePoint.scale * (0.19 + 0.43 * (1 - brightness)), 0, TAU);
      ctx.strokeStyle = rgba(lane, brightness * 0.45);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  bobs.sort((first, second) => second.point.depth - first.point.depth);
  for (const { bob, point, lane, brightness, trail } of bobs) {
    const radius = Math.max(3, point.scale * (singleBob ? Math.min(0.27, 1.6 / rates.length) : lane === 0 ? 0.215 : 0.234));
    const anchor = project(bob.pivot);
    for (const side of [-1, 1]) {
      const edge = project(offsetPoint(bob.pivot, bob.along, side * 0.085));
      path([edge, { x: point.x + side * radius * 0.19, y: point.y - radius * 0.25 }], rgba(lane, 0.41), 0.85);
    }
    drawSwingTrail(trail, lane, radius);
    circle(anchor.x, anchor.y, 2.7, rgba(lane, 0.95));
    glow(point.x, point.y, radius * 2.7, rgba(lane, 0.26 + brightness * 0.26));
    const sphere = ctx.createRadialGradient(point.x - radius * 0.36, point.y - radius * 0.47, radius * 0.07, point.x, point.y, radius * 1.05);
    const [highlight, light, shade, dark] = sphereColors[lane] ?? ["#ffffff", "#eee8ff", rgba(lane, 0.52), "#100e17"];
    sphere.addColorStop(0, highlight);
    sphere.addColorStop(0.32, light);
    sphere.addColorStop(0.66, laneColor(lane));
    sphere.addColorStop(0.87, shade);
    sphere.addColorStop(1, dark);
    circle(point.x, point.y, radius, sphere);
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius - 0.7, Math.PI * 0.95, Math.PI * 1.54);
    ctx.strokeStyle = rgba(lane, 0.85);
    ctx.lineWidth = 1;
    ctx.stroke();
    if (brightness > 0.07) glow(point.x - radius * 0.24, point.y - radius * 0.32, radius, `rgba(255, 255, 255, ${brightness * 0.58})`);
  }
}

let timelineUpdate = -Infinity;

function playbackPhase(now) {
  const estimated = { cycle: position(now), rate: state.playing ? currentRate(now) : cyclesPerSecond() };
  if (!state.playing || !state.sound || audio?.state !== "running" || !audioPhases.length) return estimated;

  const stamp = audio.getOutputTimestamp?.();
  const outputTime = stamp?.performanceTime
    ? stamp.contextTime + (now - stamp.performanceTime / 1000)
    : audio.currentTime - (audio.baseLatency ?? 0) - (audio.outputLatency ?? 0);
  const last = audioPhases.at(-1);
  if (outputTime - last.time > 0.18) return estimated;
  for (let index = audioPhases.length - 2; index >= 0; index--) {
    const start = audioPhases[index];
    if (start.time > outputTime) continue;
    const end = audioPhases[index + 1];
    if (outputTime > end.time) break;
    const step = (outputTime - start.time) / (end.time - start.time);
    return { cycle: start.cycle + step * (end.cycle - start.cycle), rate: start.rate + step * (end.rate - start.rate) };
  }
  const closest = outputTime < audioPhases[0].time ? audioPhases[0] : last;
  return { cycle: Math.max(0, closest.cycle + (outputTime - closest.time) * closest.rate), rate: closest.rate };
}

function renderFrequencyTiming(cycle, rate, now) {
  const repeating = state.tuning === "pure" && !compare.checked;
  if (now - timelineUpdate > 0.1 || !state.playing) {
    drawFrequencyWindow(repeating ? 0 : Math.floor(cycle));
    timelineUpdate = now;
  }
  const phase = mod(cycle, 1);
  frequencyMap.style.setProperty("--phase", `${(phase * 100).toFixed(3)}%`);
  frequencyMap.classList.toggle("fast", rate > 8);
  for (const track of frequencyMap.querySelectorAll(".frequency-track")) {
    if (track.litMark) track.litMark.classList.remove("is-strike");
    const laneRate = Number(track.dataset.rate);
    if (laneRate * rate >= vibrationHz) continue;
    const last = Math.floor(cycle) * laneRate;
    const pulse = Math.floor(cycle * laneRate + 1e-8) - Math.ceil(last - 1e-8);
    const mark = track.children[pulse];
    if (mark?.dataset.phase === undefined) continue;
    const age = (phase - Number(mark.dataset.phase)) * laneRate;
    if (age >= 0 && age < Math.min(0.19, 0.15 * laneRate * rate)) {
      mark.classList.add("is-strike");
      track.litMark = mark;
    }
  }
}

function renderRhythmTiming(cycle, rate) {
  const phase = mod(cycle, 1);
  pulseMap.style.setProperty("--phase", `${(phase * 100).toFixed(3)}%`);
  pulseMap.classList.toggle("fast", rate > 8);
  tracks.forEach((track, lane) => {
    const count = state.ratio[lane];
    const pulse = Math.floor(phase * count);
    const age = phase * count - pulse;
    const mark = track.children[pulse];
    const hz = count * rate;
    const strike = hz < vibrationHz && age < Math.min(0.18, 0.15 * hz);
    if (track.litMark && (track.litMark !== mark || !strike)) track.litMark.classList.remove("is-strike");
    if (mark && strike) {
      mark.classList.add("is-strike");
      track.litMark = mark;
    }
  });
}

function drawCurrentScene(cycle, project, rates, rate, now) {
  if (state.view === "interference") drawInterference(cycle, project, rates, rate);
  else if (state.view === "traces") drawTraces(cycle, project, rates, rate);
  else if (state.view === "wave") drawWave(cycle, project, rates, rate);
  else if (state.view === "rings") drawPulseRings(cycle, project, rates, state.playing ? rate : 0, now);
  else if (state.view === "wheel") drawPulseWheel(cycle, project, rates, state.playing ? rate : 0);
  else if (state.view === "rain") drawRain(cycle, project, rates, rate, now);
  else drawCradle(cycle, project, rate);
}

const strikeRow = $("#strike-row");
let strikeLights = [];

function makeStrikeRow(rates) {
  strikeLights = rates.map((_, lane) => {
    const light = document.createElement("span");
    light.className = "strike-light";
    light.style.setProperty("--lane", laneColor(lane));
    light.textContent = frequencyMode() ? state.frequency.notes[lane].name : String(lane + 1);
    return light;
  });
  strikeRow.replaceChildren(...strikeLights);
}

function renderStrikeRow(cycle, rate, rates) {
  strikeLights.forEach((light, lane) => {
    const hz = rates[lane] * rate;
    const age = mod(cycle * rates[lane] + 1e-9, 1) / hz;
    const tone = state.playing && hz >= 22;
    const hitting = state.playing && !tone && age < Math.min(0.115, 0.48 / hz);
    const style = tone ? "tone" : hitting ? "strike" : "";
    if (light.dataset.activity !== style) light.dataset.activity = style;
  });
}

let lastReadout = -Infinity;

function renderFrame(now = clock()) {
  if (!width || !height) return;
  const { cycle, rate } = playbackPhase(now);
  const rates = pulseRates();
  const visibleRates = state.view === "traces" ? traceAxes.map((select) => rates[Number(select.value)] ?? 0)
    : state.view === "wheel" ? [1] : rates; // the wheel's only moving part turns once a cycle
  const vibrating = state.playing && visibleRates.some((count) => count * rate > fullMotionHz);
  $("#visual-vibration").hidden = !vibrating;
  renderStrikeRow(cycle, rate, rates);
  if (now - lastReadout >= (lightPreview ? 0.12 : 0.06) || !state.playing || frameDirty) {
    lastReadout = now;
    if (frequencyMode()) renderFrequencyTiming(cycle, rate, now);
    else renderRhythmTiming(cycle, rate);
    renderAlignment(cycle);
  }

  const seconds = performanceSeconds(now);
  const roomStart = performance.now();
  if (room.enabled) drawMirrorRoom(ctx, (project) => drawCurrentScene(cycle, project, rates, rate, now));
  else {
    const project = projector();
    drawBackdrop(project);
    ctx.clearRect(0, 0, width, height);
    drawCurrentScene(cycle, project, rates, rate, now);
  }
  if (lens.enabled) drawKaleidoscope(stageCtx, sceneLayer, seconds);
  else stageCtx.drawImage(sceneLayer, 0, 0, width, height);
  if (room.enabled) {
    learnRoomCost(performance.now() - roomStart);
  }
  videoExport.paint();
}

// Track elapsed playing time independently of the changing musical tempo.
let performanceTime = 0;
let performanceAnchor = clock();
function performanceSeconds(now) {
  return performanceTime + (state.playing ? Math.max(0, now - performanceAnchor) : 0);
}
function resetPerformanceClock() {
  const now = clock();
  performanceTime = performanceSeconds(now);
  performanceAnchor = now;
}
const speedSweep = { duration: Number($("#speed-sweep").value), min: 0, phase: 0, start: 0 };
let lastSpeedPaint = -Infinity;
function stopSweep() {
  speedSweep.duration = 0;
  $("#speed-sweep").value = "0";
}
// A sweep glides from where the slider is (or ÷1,000 if that is nearer pitch) up to pitch
// and back.
const sweepTop = () => speedTop;
function alignSweep(sweep) {
  const value = Math.min(speedTop, sliderOf(state.slowdown));
  sweep.min = Math.min(sliderOf(1000), value);
  sweep.phase = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (value - sweep.min) / (sweepTop() - sweep.min)))) / TAU;
  sweep.start = performanceSeconds(clock());
  lastSpeedPaint = -Infinity;
}
$("#speed-sweep").addEventListener("change", (event) => {
  speedSweep.duration = Number(event.target.value);
  alignSweep(speedSweep);
});
function advanceSweep(seconds, force = false) {
  const sweep = speedSweep;
  if (!sweep.duration) return;
  const phase = sweep.phase + (seconds - sweep.start) / sweep.duration;
  const value = sweep.min + (sweepTop() - sweep.min) * (1 - Math.cos(TAU * phase)) / 2;
  glideSpeed(() => { state.slowdown = slowdownOf(value); });
  if (force || seconds - lastSpeedPaint >= 0.14) {
    updateRhythmSpeedLabels();
    lastSpeedPaint = seconds;
  } else drawSpeedTape();
}

const videoExport = setupVideoExport({
  canvas,
  setCaptureQuality(enabled) {
    fullQualityCapture = enabled;
    resize();
  },
  prepareSound: async () => {
    if (!await readyAudio() || !await preparePulseAudio()) throw new Error("Studio sound is unavailable. Turn off Include sound to export a silent clip.");
    await audio.prepareClip?.();
    return { audio, masterOutput };
  },
  startPlayback: (includeSound) => {
    const wasPlaying = state.playing;
    const priorSound = soundRequested;
    if (includeSound && !state.sound) {
      soundRequested = true;
      setSound(true, position());
    } else if (!includeSound && !state.playing && priorSound === undefined) {
      soundRequested = false;
    }
    if (!wasPlaying) togglePlay();
    return () => {
      if (!wasPlaying && state.playing) togglePlay();
      if (soundRequested === true && includeSound && priorSound !== true) setSound(false);
      if (soundRequested === includeSound) soundRequested = priorSound;
    };
  },
});
// The studio's tabs. Arrow keys move between them, as tabs do.
// Find a control: type a word (lanes, tuning, BPM, record…) and go straight to the control,
// whatever tab and pattern mode it lives in. Each entry names the words people use for it;
// where it lives is read from the page (its tab, its mode, a closed <details>), so moving a
// control never leaves this list pointing at the wrong place.
const findable = [
  ["Number of lanes", "lanes lane count rhythm tracks voices how many rows more fewer add remove counter", "#lane-count"],
  ["Pulses per lane", "pulse counts pulses beats per cycle notes each lane edit numbers", "#lane-pulses input"],
  ["Ratio presets (3:2, 4:3…)", "ratio polyrhythm 3:2 4:3 5:4 7:5 two against three hemiola", "[data-ratio]"],
  ["Sequence of counts", "sequence series from step harmonic series counting 1 2 3 consecutive", "#sequence-start"],
  ["Multi-lane presets", "30 lane wave ladder 12 ring presets pendulum", "[data-pattern]"],
  ["Chord or scale", "chord scale harmony major minor seventh intervals notes", "#chord-type"],
  ["Root note", "root key note tonic transpose c d e f g a b", "#root-note"],
  ["Tuning", "tuning pure equal temperament just intonation temperament", "[data-tuning]"],
  ["Compare tunings", "compare pure equal beating drift", "#compare"],
  ["Pattern: chord or pulse counts", "mode pattern chord pulse counts rhythm switch", ".mode-picker [data-mode]"],
  ["Speed ruler", "speed slower faster tempo slow down speed up drag ruler slider", "#speed-strip"],
  ["Speed presets", "presets ÷60 ÷120 divide pitch speed buttons", "[data-slowdown]"],
  ["Jump to pitch", "pitch hear chord tone audible jump", "#hear-lane-chord"],
  ["Speed automation (sweep)", "sweep automation glide ramp accelerate rise", "#speed-sweep"],
  ["Type a tempo (BPM, Hz)", "bpm tempo hz hertz per hour beats per minute type exact rate metronome", "#tempo"],
  ["Sound type: click, pulse, notes", "sound click pulse square sine tone notes arpeggio timbre waveform", "[data-sound-mode]"],
  ["Sound on or off", "sound mute volume audio speaker on off", "#sound"],
  ["Play or stop", "play stop pause start", "#play"],
  ["Restart", "restart rewind beginning zero reset time", "#restart"],
  ["View", "view rings wheel circle clock traces pendulum wave rain interference cradle orbit picture scene", "#scene-view"],
  ["Mirror room", "mirror room reflections infinity box", "#room-toggle"],
  ["Kaleidoscope", "kaleidoscope lens folds symmetry", "#kaleido-toggle"],
  ["Reset view", "reset camera view rotate back", "#camera-reset"],
  ["Full screen", "full screen expand fullscreen big", "#expand"],
  ["What am I seeing?", "help guide explain what am i seeing", "#view-guide-toggle"],
  ["Phase alignment", "align alignment phase when do lanes meet coincide line up", "#tab-timing"],
  ["Record a clip", "record clip video export download save movie", "#tab-clip"],
];

function revealControl(selector) {
  const target = $(selector);
  if (!target) return;
  if (target.getAttribute("role") === "tab") {
    target.click();
    target.focus();
    return;
  }
  const mode = target.closest("[data-rhythm]") ? "rhythm" : target.closest("[data-frequency]") ? "frequency" : null;
  if (mode && mode !== state.mode) setMode(mode);
  const pane = target.closest('[role="tabpanel"]');
  if (pane) $(`[aria-controls="${pane.id}"]`).click();
  const details = target.closest("details");
  if (details) details.open = true;
  const spot = target.closest("label, .segmented, .rhythm-controls, .field, .speed-presets, .pattern-presets") || target;
  spot.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  target.focus({ preventScroll: true });
  spot.classList.remove("found");
  void spot.offsetWidth;
  spot.classList.add("found");
  setTimeout(() => spot.classList.remove("found"), 1800);
}

function setupFinder() {
  const input = $("#find");
  const list = $("#find-results");
  let matches = [];
  const show = () => {
    const words = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    matches = !words.length ? [] : findable
      .map(([name, terms, selector]) => {
        const text = (name + " " + terms).toLowerCase();
        const score = words.every((word) => text.includes(word))
          ? words.reduce((sum, word) => sum + (name.toLowerCase().includes(word) ? 2 : 1), 0) : 0;
        return { name, selector, score };
      })
      .filter((match) => match.score && $(match.selector))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
    list.replaceChildren(...matches.map((match, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "find-result";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === 0));
      option.textContent = match.name;
      option.addEventListener("click", () => go(match));
      return option;
    }));
    if (words.length && !matches.length) {
      const none = document.createElement("p");
      none.className = "find-none";
      none.textContent = "Nothing by that name. Try lanes, speed, tuning, sound or record.";
      list.append(none);
    }
    list.hidden = !words.length;
  };
  const go = (match) => {
    input.value = "";
    list.hidden = true;
    revealControl(match.selector);
  };
  input.addEventListener("input", show);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && matches[0]) {
      event.preventDefault();
      go(matches[0]);
    } else if (event.key === "Escape") {
      input.value = "";
      list.hidden = true;
    } else if (event.key === "ArrowDown" && list.firstElementChild) {
      event.preventDefault();
      list.firstElementChild.focus();
    }
  });
  list.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = step > 0 ? document.activeElement.nextElementSibling : document.activeElement.previousElementSibling;
    if (next) next.focus();
    else if (step < 0) input.focus();
  });
  // "/" from anywhere (not while typing) jumps to the finder.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.("input, select, textarea, [contenteditable]")) return;
    event.preventDefault();
    input.focus();
  });
}

function setupTabs() {
  const tabs = $$('[role="tab"]');
  const select = (tab) => {
    for (const other of tabs) {
      const on = other === tab;
      other.setAttribute("aria-selected", String(on));
      other.tabIndex = on ? 0 : -1;
      $("#" + other.getAttribute("aria-controls")).hidden = !on;
    }
    // Redraw now: the phase dials and timelines only paint when visible.
    frameDirty = true;
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const next = tabs[(index + step + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  });
}
setupTabs();
setupFinder();
setupAlignment();
setupMirrorControls();
syncMirrorControls();
setupPitchOptions();
updateFrequencyChord();
updateRhythm();
updatePatternControls();
updateFrequencyLabels();
alignSweep(speedSweep);
updateTraceSelectors();
updateViewGuide();
$(".chord-status span").textContent = "PATTERN";
let lastFrame = [];
let lastPaint = -Infinity;

function animate(timestamp) {
  const rates = pulseRates();
  const values = [
    state.mode, state.anchorCycle, state.playing, state.view, state.camera.yaw, state.camera.pitch,
    state.slowdown, ...rates,
  ];
  const fpsInterval = fullQualityCapture ? 30 : lightPreview ? 30 : rates.length > 12 ? 30 : 12;
  const changed = frameDirty || values.length !== lastFrame.length || values.some((value, index) => value !== lastFrame[index]);
  if (state.playing || videoExport.recording ? timestamp - lastPaint >= fpsInterval : changed) {
    if (state.playing) advanceSweep(performanceSeconds(timestamp / 1000));
    renderFrame(timestamp / 1000);
    lastFrame = values;
    lastPaint = timestamp;
    frameDirty = false;
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
