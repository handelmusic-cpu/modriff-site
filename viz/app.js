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
  rain: { yaw: -0.25, pitch: 0.22 },
};
const savedCameras = new Map();
const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const letters = Object.keys(natural);
const play = $("#play");
const sound = $("#sound");
const tempo = $("#tempo");
const chordType = $("#chord-type");
const pitchSet = $("#pitch-set");
const pitchRoot = $("#pitch-root");
const traceAxes = [$("#trace-x"), $("#trace-y"), $("#trace-z")];
const canvas = $("#cradle");
const simulator = $(".simulator");
const viewport = $("#viewport");
const stageCtx = canvas.getContext("2d", { alpha: false });
const sceneLayer = document.createElement("canvas");
const ctx = sceneLayer.getContext("2d");
const hallLayer = document.createElement("canvas");
const hallCtx = hallLayer.getContext("2d");
const pulseMap = $(".pulse-map");
const laneCount = $("#lane-count");
const lanePulses = $("#lane-pulses");
const maxLanes = 30;
const laneNames = Array.from({ length: maxLanes }, (_, lane) => String(lane + 1));
const laneSettings = [3, 2, 5, 7, 11, ...Array.from({ length: maxLanes - 5 }, (_, index) => index + 12)];
const tracks = [];
const rhythmSpeed = $("#rhythm-speed");
const cradleGuide = "A flash as a ball passes through the middle of its swing marks a strike. Watch for different colors flashing together.";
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
    fast: "Fast motion fades to an outline",
  },
  wave: {
    title: "Pendulum wave",
    caption: "Each pendulum swings at its lane’s rate.",
    explanation: "Each pendulum sounds at one end of its swing. Pendulums running at different rates pull into and out of alignment, making a wave across the row.",
    watch: "Watch the bright ends of the trails. Pendulums that reach the same end together strike together.",
  },
  rings: {
    title: "Pulse rings",
    caption: "One lap around a ring is one pulse.",
    explanation: "Each ring is a lane with a dot that moves at its own rate. The lane strikes when its dot crosses the line that runs out from the center.",
    watch: "Two rings lighting up at that line together are playing at the same instant.",
    fast: "Fast rings glow steadily",
  },
  rain: {
    title: "Pulse rain",
    caption: "Each drop lands on its lane’s pulse.",
    explanation: "Each lane repeats a fall at its pulse rate. When a drop lands, a ripple marks the strike and the next drop begins.",
    watch: "Look for ripples appearing together at the bottom, even when the other drops are at different heights.",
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
const modeViews = { frequency: "traces", rhythm: "wave" };

const slowdown = $("#slowdown");
const compare = $("#compare");
const frequencyMap = $("#frequency-map");
const state = {
  mode: "frequency",
  tuning: "pure",
  factor: 10 ** ((300 - Number(slowdown.value)) / 100),
  anchorRate: 0,
  frequency: null,
  shownWindow: -1,
  ratio: [3, 2],
  bpm: Number(tempo.value),
  rhythmSpeed: 0,
  view: "traces",
  camera: { ...viewCameras.traces },
  soundMode: "notes",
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
const frequencyMode = () => state.mode === "frequency";
const tempoRate = () => state.bpm / (60 * (state.ratio[1] ?? state.ratio[0]));
const ratioPitchRate = () => fullPitch(-12) / Math.min(...state.ratio);
const rhythmAtPitch = () => state.rhythmSpeed === Number(rhythmSpeed.max);
const speedMultiplier = () => state.rhythmSpeed < 0
  ? 10 ** (state.rhythmSpeed / 100)
  : (ratioPitchRate() / tempoRate()) ** (state.rhythmSpeed / 300);
const cyclesPerSecond = () => frequencyMode() ? state.frequency.referenceHz / state.factor : tempoRate() * speedMultiplier();
const pulseRates = () => frequencyMode()
  ? state.frequency.notes.map((note) => note[state.tuning] / state.frequency.referenceHz)
  : state.ratio;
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
  for (const select of [chordType, pitchSet]) {
    for (const { label, sets } of pitchGroups) {
      const group = document.createElement("optgroup");
      group.label = label;
      group.append(...Object.entries(sets).map(([id, set]) => new Option(set.label, id)));
      select.append(group);
    }
  }
  pitchRoot.replaceChildren(...[...$("#root-note").options].map((option) => option.cloneNode(true)));
  pitchSet.value = "minorPentatonic";
  pitchRoot.value = "A";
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
  const legend = $("#frequency-legend");
  legend.replaceChildren(...state.frequency.notes.map((note, lane) => {
    const item = document.createElement("span");
    item.className = "lane-label frequency-note";
    item.style.setProperty("--lane", frequencyColor(lane));
    item.dataset.lane = lane;
    item.append(document.createElement("i"), note.name);
    return item;
  }));
  updateFrequencyLabels();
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
  const remaining = minutes % 60;
  return `${Math.floor(minutes / 60)}h${remaining ? ` ${remaining}m` : ""}`;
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
      value.textContent = formatHz(state.frequency.notes[lane][state.tuning] / state.factor) + " Hz";
    });
  } else {
    state.shownWindow = -1;
    drawFrequencyWindow(Math.floor(position()));
  }
  if (speedOnly !== true || !isPure) updateTraceGuide();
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
    slowed.textContent = `${formatHz(normal / state.factor)} Hz`;
    values.append(`${formatHz(normal)} → `, slowed);
    frequencyMap.append(label, track, values);
  });
}

function refreshFrequency() {
  updateFrequencyChord();
  updateTraceSelectors();
  jumpTo(0);
}

function setMode(mode) {
  if (mode === state.mode) return;
  modeViews[state.mode] = state.view;
  state.mode = mode;
  $(".studio").classList.toggle("rhythm-layout", !frequencyMode());
  $$("[data-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  $$("[data-frequency], [data-rhythm]").forEach((element) => {
    element.hidden = frequencyMode() ? element.hasAttribute("data-rhythm") : element.hasAttribute("data-frequency");
  });
  selectSweepMode();
  if (frequencyMode()) {
    updateFrequencyChord();
    $(".chord-status span").textContent = "PITCH SET";
  }
  else updateRhythmReadout();
  setView(modeViews[mode]);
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

function updateRhythmReadout(rate = tempoRate() * speedMultiplier()) {
  const pitched = rhythmAtPitch();
  const useNotes = state.soundMode === "notes";
  if (!frequencyMode()) {
    $(".chord-status span").textContent = pitched ? "HARMONIC SPACING" : "STRIKE SOUND";
    $("#stage-chord").textContent = pitched
      ? `${formatHz(rate)} Hz`
      : useNotes ? pitchSetName(pitchRoot.value, pitchSets[pitchSet.value]) : "Taps";
  }
  tracks.forEach((track, lane) => {
    const detail = track.previousElementSibling.querySelector(".lane-note");
    detail.textContent = pitched ? `${formatHz(state.ratio[lane] * rate)} Hz` : useNotes ? state.rhythmNotes[lane]?.name ?? "" : "";
  });
  $("#rhythm-grid-description").textContent = pitched
    ? "The pitch beside each lane comes from its pulse rate."
    : "Each row is a lane. Dots mark its strikes within the shared cycle.";
}

function renderRhythmGrid() {
  const collection = pitchSets[pitchSet.value];
  const root = pitchOf(pitchRoot.value);
  state.rhythmNotes = state.ratio.map((_, lane) => {
    const degree = lane % collection.semitones.length;
    const semitone = root + collection.semitones[degree] - (Math.floor(lane / collection.semitones.length) % 2 ? 0 : 12);
    return {
      name: spellNote(pitchRoot.value, collection.degrees[degree], semitone),
      hertz: fullPitch(semitone),
    };
  });
  tracks.forEach((track, lane) => {
    const count = state.ratio[lane];
    track.litMark = undefined;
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
  if (frequencyMode()) $(".chord-status span").textContent = state.playing ? "NOW PLAYING" : "PITCH SET";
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
      pitchNotes: !frequencyMode() && state.soundMode === "notes" ? state.rhythmNotes.map((note) => note.hertz) : null,
      addOvertones: frequencyMode(),
    });
  }
  frequencyNode.port.postMessage({ type: "volume", enabled });
}

async function preparePulseAudio() {
  if (!audio.audioWorklet || !window.AudioWorkletNode) return false;
  if (!loadingFrequencyAudio) {
    loadingFrequencyAudio = audio.audioWorklet.addModule("./pulse-processor.js?v=riff").then(() => {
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
    $("#audition-label").textContent = "Audio unavailable";
    return;
  }
  cancelVoices();
  const when = audio.currentTime + 0.025;
  previewNotes(
    state.frequency.notes.map((note) => note[state.tuning]),
    pitchSets[chordType.value].scale, when,
  );
}

async function auditionRhythmSet() {
  if (!await readyAudio()) {
    $("#audition-set-label").textContent = "Audio unavailable";
    return;
  }
  cancelVoices();
  const collection = pitchSets[pitchSet.value];
  const root = pitchOf(pitchRoot.value) - 12;
  previewNotes(collection.semitones.map((step) => fullPitch(root + step)), collection.scale, audio.currentTime + 0.025);
}

function previewNotes(frequencies, isScale, when) {
  frequencies.forEach((hertz, index) => {
    playVoice(when + (isScale ? index * 0.17 : index * 0.018), hertz, isScale ? 0.61 : 1.15,
      "sine", isScale ? 0.19 : 0.12, 0.018);
  });
}

function cancelVoices() {
  if (!audio) return;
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
$("#audition-set").addEventListener("click", auditionRhythmSet);
function setRhythmSoundMode(mode) {
  if (state.soundMode === mode) return;
  state.soundMode = mode;
  $$("[data-sound-mode]").forEach((option) => option.setAttribute("aria-pressed", String(option.dataset.soundMode === mode)));
  const useNotes = mode === "notes";
  $("#pitch-controls").hidden = !useNotes;
  $("#sound-source-hint").textContent = useNotes ? "Each slower strike plays an assigned note from this set." : "Each slower strike plays a short tap.";
  renderRhythmGrid();
  updateVoicing();
}

for (const button of $$("[data-sound-mode]")) {
  button.addEventListener("click", () => setRhythmSoundMode(button.dataset.soundMode));
}
$("#hear-lane-chord").addEventListener("click", () => {
  rhythmSpeed.value = rhythmSpeed.max;
  updateRhythmSpeed();
  const wasPlaying = state.playing;
  if (!wasPlaying) togglePlay();
  if (!state.sound && (wasPlaying || soundRequested === false)) {
    requestSound(true, wasPlaying ? undefined : state.anchorCycle);
  }
});
for (const input of [pitchSet, pitchRoot]) {
  input.addEventListener("change", () => { renderRhythmGrid(); updateVoicing(); });
}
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
    jumpTo(0);
    updateFrequencyLabels();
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

function updateSlowdownLabels() {
  const label = state.factor.toLocaleString("en", { maximumFractionDigits: state.factor < 10 ? 2 : 0 });
  $("#factor").textContent = state.factor === 1 ? "1× · normal pitch" : label + "× slower";
  slowdown.setAttribute("aria-valuetext", state.factor === 1 ? "Normal pitch" : label + " times slower");
  slowdown.style.setProperty("--fill", `${Number(slowdown.value) / 3}%`);
  $$("[data-slow]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.slow === slowdown.value)));
  updateFrequencyLabels(true);
}
function updateSlowdown() {
  stopSweep();
  glideSpeed(() => { state.factor = 10 ** ((300 - Number(slowdown.value)) / 100); });
  updateSlowdownLabels();
}
slowdown.addEventListener("input", updateSlowdown);
for (const button of $$("[data-slow]")) {
  button.addEventListener("click", () => {
    slowdown.value = button.dataset.slow;
    updateSlowdown();
  });
}
$("#restart").addEventListener("click", () => {
  performanceTime = 0;
  performanceAnchor = clock();
  const sweep = sweeps[state.mode];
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
  frameDirty = true;
});
function updateRhythmSpeedLabels() {
  const multiplier = speedMultiplier();
  const slower = multiplier < 1;
  const factor = slower ? 1 / multiplier : multiplier;
  const label = factor.toLocaleString("en", { maximumFractionDigits: factor < 10 ? 2 : factor < 100 ? 1 : 0 });
  const rate = tempoRate() * multiplier;
  const direction = slower ? "slower" : "faster";
  $("#rhythm-speed-label").textContent = multiplier === 1 ? "1× tempo" : `${label}× ${direction}`;
  rhythmSpeed.setAttribute("aria-valuetext", multiplier === 1 ? "Normal tempo" : `${label} times ${direction}`);
  rhythmSpeed.style.setProperty("--fill", (state.rhythmSpeed + 300) / 6 + "%");
  $$("[data-rhythm-speed]").forEach((button) => {
    button.setAttribute("aria-pressed", String(Number(button.dataset.rhythmSpeed) === state.rhythmSpeed));
  });
  const low = Math.min(...state.ratio) * rate;
  const high = Math.max(...state.ratio) * rate;
  $("#grid-duration").textContent = "CYCLE · " + formatRhythmTime(1 / rate);
  if (low < 0.1) {
    const shortest = formatRhythmTime(1 / high);
    const longest = formatRhythmTime(1 / low);
    $("#rhythm-hz").textContent = shortest === longest ? `A pulse every ${shortest}` : `${shortest}–${longest} between pulses, depending on the lane`;
  } else {
    $("#rhythm-hz").textContent = low === high ? `${formatHz(low)} Hz` : `${formatHz(low)}–${formatHz(high)} Hz across lanes`;
  }
  const hint = $("#harmonic-hint");
  hint.textContent = rhythmAtPitch()
    ? `Each pitch is its lane’s pulse count multiplied by ${formatHz(rate)} Hz.`
    : "At Pitch, the rate of each lane becomes its pitch.";
  updateRhythmReadout(rate);
}

function updateRhythmSpeed() {
  stopSweep();
  glideSpeed(() => { state.rhythmSpeed = Number(rhythmSpeed.value); });
  if (rhythmAtPitch()) cancelVoices();
  updateRhythmSpeedLabels();
}
rhythmSpeed.addEventListener("input", updateRhythmSpeed);
for (const button of $$("[data-rhythm-speed]")) {
  button.addEventListener("click", () => {
    rhythmSpeed.value = button.dataset.rhythmSpeed;
    updateRhythmSpeed();
  });
}

tempo.addEventListener("input", () => {
  glideSpeed(() => { state.bpm = Number(tempo.value); });
  $("#tempo-value").textContent = tempo.value;
  tempo.style.setProperty("--fill", `${100 * (tempo.value - tempo.min) / (tempo.max - tempo.min)}%`);
  updateRhythmSpeedLabels();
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
    const control = document.createElement("label");
    control.className = "lane-control";
    const input = document.createElement("input");
    input.type = "number";
    input.min = 1;
    input.max = 64;
    input.inputMode = "numeric";
    input.value = count;
    input.setAttribute("aria-label", `Lane ${laneNames[lane]} pulses per cycle`);
    input.addEventListener("change", () => {
      laneSettings[lane] = numberWithin(input, laneSettings[lane]);
      updateRhythm();
    });
    control.append(document.createElement("i"), `Lane ${laneNames[lane]}`, input);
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
  const legend = $("#rhythm-legend");
  const ratioDisplay = $("#ratio-display");
  legend.replaceChildren();
  ratioDisplay.replaceChildren();
  $("#ratio-label").textContent = many ? "Pulses per cycle" : "Pulse ratio";
  state.ratio.forEach((count, lane) => {
    const item = document.createElement("span");
    item.className = "lane-label rhythm-lane";
    item.dataset.lane = lane;
    item.style.setProperty("--lane", rhythmColor(lane));
    item.append(document.createElement("i"), `${laneNames[lane]} · ${count} ${count === 1 ? "pulse" : "pulses"}`);
    if (!many) legend.append(item);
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
    const badge = document.createElement("span");
    badge.className = "lane-total";
    badge.textContent = `${state.ratio.length} active lanes`;
    legend.append(badge);
    ratioDisplay.textContent = `${Math.min(...state.ratio)}–${Math.max(...state.ratio)}`;
  }
  $("#tempo-hint").textContent = `Lane ${state.ratio.length > 1 ? "2" : "1"} sets the base beat. Playback speed scales all lanes together.`;
  updateRhythmSpeedLabels();
  renderRhythmGrid();
  if (!frequencyMode()) {
    updateTraceSelectors();
    jumpTo(cycle);
  }
}

laneCount.addEventListener("change", () => updateRhythm());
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
    rhythmSpeed.value = "0";
    state.rhythmSpeed = 0;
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
  if (first + (total - 1) * step > 64) {
    message.hidden = false;
    message.textContent = "The final lane would exceed 64 pulses. Lower the start or step.";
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

function updateVoicing() {
  frequencyNode?.port.postMessage({
    type: "voicing",
    pitchNotes: state.soundMode === "notes" ? state.rhythmNotes.map((note) => note.hertz) : null,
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
  if (lens.enabled && !hall.guides && !event.shiftKey) moveLens(dx / width * 1.6, -dy / height * 1.6);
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
  if (lens.enabled && !hall.guides && !event.shiftKey) moveLens(delta[0], -delta[1]);
  else rotate(...delta);
});

let width = 0;
let height = 0;
let scale = 64;

function resize() {
  const bounds = viewport.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = bounds.width;
  height = bounds.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  for (const layer of [sceneLayer, hallLayer]) {
    layer.width = canvas.width;
    layer.height = canvas.height;
  }
  for (const context of [ctx, hallCtx, stageCtx]) context.setTransform(dpr, 0, 0, dpr, 0, 0);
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

function drawCradle(cycle, project, motionRate, now) {
  const bobs = [];
  const rates = pulseRates();
  const singleBob = frequencyMode() || rates.length !== 2 || rates.some((count) => count < 2 || count > 7);
  rates.forEach((count, lane) => {
    const geometry = singleBob ? singleBobGeometry(lane, rates.length) : laneGeometry(lane, count);
    const laneHz = motionRate * count;
    const hertz = motionRate * (singleBob ? count : 1);
    const motion = state.playing ? legibleMotion(laneHz) : 1;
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
      const angle = motion * direction * Math.sin(swingCycle * Math.PI) * (lane === 0 ? 0.65 : 0.78) * (state.view === "orbit" ? 0.78 : 1)
        + (1 - motion) * 0.043 * vibrate(now, lane + index);
      const length = lane === 0 ? 2.36 : 2.27;
      const location = bobAt(bob, angle, length);
      const point = project(location);
      const brightness = motion * Math.exp(-phase * Math.max(14 / hertz, 4));
      bobs.push({ bob, point, lane, length, location, brightness });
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
  for (const { bob, point, lane, brightness } of bobs) {
    const radius = Math.max(3, point.scale * (singleBob ? Math.min(0.27, 1.6 / rates.length) : lane === 0 ? 0.215 : 0.234));
    const anchor = project(bob.pivot);
    for (const side of [-1, 1]) {
      const edge = project(offsetPoint(bob.pivot, bob.along, side * 0.085));
      path([edge, { x: point.x + side * radius * 0.19, y: point.y - radius * 0.25 }], rgba(lane, 0.41), 0.85);
    }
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
  else if (state.view === "traces") drawTraces(cycle, project, rates, rate, now);
  else if (state.view === "wave") drawWave(cycle, project, rates, rate, now);
  else if (state.view === "rings") drawPulseRings(cycle, project, rates, state.playing ? rate : 0, now);
  else if (state.view === "rain") drawRain(cycle, project, rates, rate, now);
  else drawCradle(cycle, project, rate, now);
}

function renderFrame(now = clock()) {
  if (!width || !height) return;
  const { cycle, rate } = playbackPhase(now);
  const rates = pulseRates();
  const visibleRates = state.view === "traces" ? traceAxes.map((select) => rates[Number(select.value)] ?? 0) : rates;
  const vibrating = state.playing && visibleRates.some((count) => count * rate > fullMotionHz);
  $("#visual-vibration").hidden = !vibrating;
  if (frequencyMode()) {
    renderFrequencyTiming(cycle, rate, now);
    renderAlignment(cycle);
  } else renderRhythmTiming(cycle, rate);

  const project = projector();
  drawBackdrop(project);
  const seconds = performanceSeconds(now);
  ctx.clearRect(0, 0, width, height);
  if (hall.enabled) drawMirrorHall(project, (reflection) => drawCurrentScene(cycle, reflection, rates, rate, now));
  drawCurrentScene(cycle, project, rates, rate, now);
  let source = sceneLayer;
  if (hall.enabled) {
    hallCtx.clearRect(0, 0, width, height);
    drawCorridor(hallCtx, source, seconds);
    source = hallLayer;
  }
  if (lens.enabled && !hall.guides) drawKaleidoscope(stageCtx, source, seconds);
  else stageCtx.drawImage(source, 0, 0, width, height);
  videoExport.paint();
  if (hall.enabled) drawMirrorGuides(hall, project);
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
const sweeps = {
  frequency: { duration: 24, min: 0, phase: 0, start: 0 },
  rhythm: { duration: 24, min: 0, phase: 0, start: 0 },
};
let lastSpeedPaint = -Infinity;
function selectSweepMode() {
  const sweep = sweeps[state.mode];
  $("#speed-sweep").value = sweep.duration;
  if (sweep.duration) alignSweep(sweep);
}
function stopSweep() {
  sweeps[state.mode].duration = 0;
  $("#speed-sweep").value = "0";
}
function alignSweep(sweep) {
  const value = Number((frequencyMode() ? slowdown : rhythmSpeed).value);
  sweep.min = Math.min(0, value);
  sweep.phase = Math.acos(1 - 2 * (value - sweep.min) / (300 - sweep.min)) / TAU;
  sweep.start = performanceSeconds(clock());
  lastSpeedPaint = -Infinity;
}
$("#speed-sweep").addEventListener("change", (event) => {
  const sweep = sweeps[state.mode];
  sweep.duration = Number(event.target.value);
  alignSweep(sweep);
});
function advanceSweep(seconds, force = false) {
  const sweep = sweeps[state.mode];
  if (!sweep.duration) return;
  const phase = sweep.phase + (seconds - sweep.start) / sweep.duration;
  const value = sweep.min + (300 - sweep.min) * (1 - Math.cos(TAU * phase)) / 2;
  const slider = frequencyMode() ? slowdown : rhythmSpeed;
  slider.value = value.toFixed(1);
  glideSpeed(() => {
    if (frequencyMode()) state.factor = 10 ** ((300 - Number(slider.value)) / 100);
    else state.rhythmSpeed = Number(slider.value);
  });
  if (force || seconds - lastSpeedPaint >= 0.12) {
    if (frequencyMode()) updateSlowdownLabels();
    else updateRhythmSpeedLabels();
    lastSpeedPaint = seconds;
  }
}

const videoExport = setupVideoExport({
  canvas,
  prepareSound: async () => {
    if (!await readyAudio() || !await preparePulseAudio()) throw new Error("Studio sound is unavailable. Turn off Include sound to export a silent clip.");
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
setupAlignment();
setupMirrorControls();
setupPitchOptions();
updateRhythm();
updateFrequencyChord();
updateSlowdownLabels();
selectSweepMode();
updateTraceSelectors();
updateViewGuide();
$(".chord-status span").textContent = "PITCH SET";
let lastFrame = [];
let lastPaint = -Infinity;

function animate(timestamp) {
  const rates = pulseRates();
  const values = [
    state.mode, state.anchorCycle, state.playing, state.view, state.camera.yaw, state.camera.pitch,
    state.factor, state.rhythmSpeed, state.bpm, ...rates,
  ];
  const fpsInterval = rates.length > 12 ? 30 : 12;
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
