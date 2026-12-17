"use strict";

function setupVideoExport({ canvas, prepareSound, startPlayback, setCaptureQuality }) {
  const toggle = $("#export-toggle");
  const panel = $("#export-panel");
  const record = $("#record-clip");
  const save = $("#save-clip");
  const length = $("#clip-length");
  const includeAudio = $("#clip-audio");
  const status = $("#export-status");
  let session;
  let downloadURL;

  const supported = Boolean(window.MediaRecorder && canvas.captureStream);
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  });
  if (!supported) {
    record.disabled = true;
    status.textContent = "This browser cannot record the stage. Open the studio in a browser with canvas video recording.";
  }

  function paint() {
    if (!session?.context) return;
    const { context, surface } = session;
    const now = performance.now();
    if (now - session.lastFrame < 1000 / 32) return;
    session.lastFrame = now;
    const scale = Math.min(surface.width / canvas.width, surface.height / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    context.fillStyle = "#080913";
    context.fillRect(0, 0, surface.width, surface.height);
    context.drawImage(canvas, (surface.width - w) / 2, (surface.height - h) / 2, w, h);
    const size = Math.max(12, Math.round(Math.min(surface.width, surface.height) * 0.036));
    const pad = size * 0.8;
    context.font = "bold " + size + "px Outfit, sans-serif";
    context.textBaseline = "bottom";
    context.textAlign = "right";
    context.shadowColor = "#000";
    context.shadowBlur = size * 0.24;
    context.fillStyle = "rgba(245,246,255,0.83)";
    context.fillText("mõdPülsär", surface.width - pad, surface.height - pad);
    context.shadowBlur = 0;
  }

  function finish(take) {
    clearTimeout(take.timeout);
    clearInterval(take.ticker);
    take.stream?.getTracks().forEach((track) => track.stop());
    if (take.destination) take.masterOutput.disconnect(take.destination);
    take.restore?.();
    record.disabled = false;
    length.disabled = includeAudio.disabled = false;
    save.hidden = !downloadURL;
    record.textContent = "Record clip";
    toggle.textContent = "Export video";
    toggle.classList.remove("recording");
    session = undefined;
    setCaptureQuality(false);
  }

  function stop() {
    if (session?.recorder?.state === "recording") {
      record.disabled = true;
      session.recorder.stop();
    }
  }

  record.addEventListener("click", async () => {
    if (session) { stop(); return; }
    const take = { lastFrame: -Infinity };
    session = take;
    save.hidden = true;
    record.disabled = length.disabled = includeAudio.disabled = true;
    status.textContent = "Preparing clip…";
    try {
      const withSound = includeAudio.checked;
      const sound = withSound ? await prepareSound() : null;
      setCaptureQuality(true);
      take.surface = document.createElement("canvas");
      const scale = Math.min(1, 1920 / Math.max(canvas.width, canvas.height));
      take.surface.width = Math.max(2, 2 * Math.round(canvas.width * scale / 2));
      take.surface.height = Math.max(2, 2 * Math.round(canvas.height * scale / 2));
      take.context = take.surface.getContext("2d", { alpha: false });
      take.stream = take.surface.captureStream(30);
      if (sound) {
        take.masterOutput = sound.masterOutput;
        take.destination = sound.audio.createMediaStreamDestination();
        take.masterOutput.connect(take.destination);
        take.stream.addTrack(take.destination.stream.getAudioTracks()[0]);
      }
      const mimeType = [withSound ? "video/mp4;codecs=avc1.42E01E,mp4a.40.2" : "video/mp4;codecs=avc1.42E01E",
        "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/mp4", "video/webm"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(take.stream, mimeType ? { mimeType, videoBitsPerSecond: 6000000 } : undefined);
      take.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => {
        take.failed = true;
        status.textContent = "Recording failed. Try a shorter clip or turn off Include sound.";
        stop();
      };
      recorder.onstop = () => {
        finish(take);
        if (take.failed) return;
        if (!chunks.length) {
          status.textContent = "The browser returned an empty clip. Try recording again.";
          return;
        }
        const type = recorder.mimeType || chunks[0].type;
        const extension = type.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chunks, { type });
        if (downloadURL) URL.revokeObjectURL(downloadURL);
        downloadURL = URL.createObjectURL(blob);
        save.href = downloadURL;
        save.download = "modpulsar-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + extension;
        save.textContent = "Download " + extension.toUpperCase();
        save.hidden = false;
        status.textContent = "Clip ready · " + take.surface.width + " × " + take.surface.height + " · " + (blob.size / 1000000).toFixed(1) + " MB";
        panel.hidden = false;
        toggle.setAttribute("aria-expanded", "true");
      };
      take.restore = startPlayback(withSound);
      recorder.start(250);
      renderFrame();
      const duration = Number(length.value);
      const started = performance.now();
      const showTime = () => {
        const left = Math.max(0, Math.ceil(duration - (performance.now() - started) / 1000));
        toggle.textContent = "Recording · " + left + " s";
      };
      showTime();
      take.ticker = setInterval(showTime, 250);
      take.timeout = setTimeout(stop, duration * 1000);
      record.disabled = false;
      record.textContent = "Finish clip";
      toggle.classList.add("recording");
      status.textContent = "Recording the live stage. You can change the scene and effects.";
    } catch (error) {
      finish(take);
      status.textContent = error.message || "The browser could not start recording.";
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return { paint, get recording() { return session?.recorder?.state === "recording"; } };
}
