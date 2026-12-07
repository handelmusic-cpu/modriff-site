"use strict";

function alignmentWindow(ratios, turn) {
  const length = ratios[0] / ratios.reduce(greatestCommonDivisor);
  const start = Math.floor(Math.max(0, turn - 1) / length) * length;
  return { start, length };
}

function phaseAtRoot(turn, lane, tuning, set) {
  if (tuning === "pure") return (turn * set.ratios[lane] % set.ratios[0]) / set.ratios[0];
  return (turn * 2 ** (set.semitones[lane] / 12)) % 1;
}

function alignmentSet() {
  return frequencyMode() ? pitchSets[chordType.value] : { ratios: state.ratio };
}

let alignmentKey = "";
let scrubStart;
function renderAlignment(cycle) {
  const set = alignmentSet();
  const turn = Math.floor(cycle * set.ratios[0] + 1e-8);
  const dial = $("#phase-dials");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = dial.clientWidth;
  if (!width) return;
  const pure = !frequencyMode() || state.tuning === "pure";
  const key = [turn, state.mode, ...set.ratios, chordType.value, pure, state.frequency.name, width, dpr].join("/");
  if (key === alignmentKey) return;
  alignmentKey = key;

  const interval = alignmentWindow(set.ratios, turn);
  const start = scrubStart ?? interval.start;
  const length = interval.length;
  const scrub = $("#root-turn");
  scrub.min = start;
  scrub.max = start + length;
  scrub.value = turn;
  const reference = frequencyMode() ? "root" : "lane 1";
  scrub.setAttribute("aria-valuetext", reference + " vibration " + turn);
  scrub.style.setProperty("--fill", ((turn - start) / length * 100) + "%");
  $("#turn-number").textContent = String(turn);
  $("#prev-turn").disabled = turn === 0;
  $("#alignment-period").textContent = pure
    ? "Shared return every " + length + " " + reference + " vibrations."
    : "Equal tuning drifts over the " + length + "-vibration pure reference.";
  $("#return-turn").textContent = pure ? "Next return" : "Next reference";

  const notes = frequencyMode() ? state.frequency.notes : state.ratio.map((_, lane) => ({ name: String(lane + 1) }));
  const columns = Math.min(5, notes.length > 4 ? Math.ceil(notes.length / 2) : notes.length);
  const rowHeight = 56;
  const height = Math.ceil(notes.length / columns) * rowHeight;
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (dial.width !== pixelWidth || dial.height !== pixelHeight) {
    dial.width = pixelWidth;
    dial.height = pixelHeight;
    dial.style.height = height + "px";
  }
  const draw = dial.getContext("2d");
  draw.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw.clearRect(0, 0, width, height);
  draw.font = "600 12px Outfit, sans-serif";
  draw.textAlign = "center";
  draw.lineCap = "round";
  const labels = [];
  notes.forEach((note, lane) => {
    const phase = phaseAtRoot(turn, lane, pure ? "pure" : "equal", set);
    const x = (lane % columns + 0.5) * width / columns;
    const y = Math.floor(lane / columns) * rowHeight + 20;
    const radius = 14;
    const angle = TAU * phase - Math.PI / 2;
    const tipX = x + radius * Math.cos(angle);
    const tipY = y + radius * Math.sin(angle);
    draw.strokeStyle = "#414a67";
    draw.lineWidth = 1;
    draw.beginPath();
    draw.arc(x, y, radius, 0, TAU);
    draw.stroke();
    draw.fillStyle = "#e9eaff";
    draw.fillRect(x - 1, y - radius - 4, 2, 6);
    draw.strokeStyle = draw.fillStyle = laneColor(lane);
    draw.lineWidth = 2;
    draw.beginPath();
    draw.moveTo(x, y);
    draw.lineTo(tipX, tipY);
    draw.stroke();
    draw.beginPath();
    draw.arc(tipX, tipY, 3, 0, TAU);
    draw.fill();
    draw.fillText(note.name, x, y + 29);
    labels.push(note.name + " " + Math.round(360 * phase) + " degrees");
  });
  dial.setAttribute("aria-label", "Phases at " + reference + " vibration " + turn + ". " + labels.join(", "));
}

function setupAlignment() {
  function inspect(turn) {
    if (state.playing) togglePlay();
    jumpTo(Math.max(0, turn) / alignmentSet().ratios[0]);
    renderFrame();
  }
  const scrub = $("#root-turn");
  scrub.addEventListener("pointerdown", (event) => {
    if (state.playing) togglePlay();
    scrubStart = Number(scrub.min);
    scrub.setPointerCapture(event.pointerId);
  });
  scrub.addEventListener("lostpointercapture", () => {
    scrubStart = undefined;
    alignmentKey = "";
    frameDirty = true;
  });
  scrub.addEventListener("input", () => inspect(Number(scrub.value)));
  for (const id of ["prev-turn", "next-turn", "return-turn"]) {
    $("#" + id).addEventListener("click", (event) => {
      const ratios = alignmentSet().ratios;
      const turn = Math.floor(playbackPhase(clock()).cycle * ratios[0] + 1e-8);
      const { length } = alignmentWindow(ratios, turn);
      if (id === "return-turn") inspect((Math.floor(turn / length) + 1) * length);
      else inspect(turn + (id === "prev-turn" ? -1 : 1));
      if (event.detail) canvas.focus({ preventScroll: true });
    });
  }
}
