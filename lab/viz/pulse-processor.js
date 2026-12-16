const TAU = 2 * Math.PI;
const glideSeconds = 0.04;
const rateSmoothing = -Math.expm1(-1 / (sampleRate * glideSeconds));
const gainSmoothing = -Math.expm1(-1 / (sampleRate * 0.015));
const phaseReportInterval = Math.round(sampleRate * 0.016);

// How long one strike's pulse stays high, in seconds. Slow, it is a click once per strike;
// as the rate rises the same pulse fills more of each period (its duty cycle), up to half,
// so the clicks fuse into a pulse wave and then a square wave at the lane's pitch. Nothing
// is crossfaded: what you hear at pitch is the very signal that clicked at slow speed.
const pulseSeconds = 0.0012;
const dcPole = 1 - TAU * 2 / sampleRate;

// Band-limited step (polyBLEP): rounds a jump over the sample either side so a pulse
// wave at a high pitch doesn't alias into a whistle. t is the phase since the jump, dt
// the phase advanced per sample.
function blep(t, dt) {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

function toneAmount(hz) {
  const fraction = Math.max(0, Math.min(1, Math.log(hz / 9) / Math.log(130 / 9)));
  return fraction * fraction * (3 - 2 * fraction);
}

class PulseProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rate = 0;
    this.targetRate = 0;
    this.cycle = 0;
    this.voices = [];
    this.gain = 0;
    this.targetGain = 0;
    this.revision = 0;
    this.reportAt = 0;
    this.voicingGain = 1;
    this.pendingVoicing = undefined;
    this.dcLeft = this.dcRight = this.dcLeftIn = this.dcRightIn = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === "speed") {
        this.targetRate = data.rate;
      } else if (data.type === "volume") {
        this.targetGain = data.enabled ? 1 : 0;
      } else if (data.type === "voicing") {
        this.pendingVoicing = { notes: data.pitchNotes, pulse: data.pulse };
      } else {
        this.configure(data);
      }
    };
  }

  configure(data) {
    this.cycle = data.cycle;
    this.rate = data.rate;
    this.targetRate = data.targetRate;
    this.revision = data.revision;
    this.addOvertones = data.addOvertones;
    this.reportAt = currentFrame;
    this.pendingVoicing = undefined;
    this.voicingGain = 1;
    const lanes = data.ratios.length;
    this.voiceGain = Math.min(1, Math.sqrt(4 / lanes));
    this.voices = data.ratios.map((ratio, lane) => {
      const spread = lanes > 1 ? lane / (lanes - 1) : 0.5;
      const phase = this.cycle * ratio;
      const atStrike = Math.abs(phase - Math.round(phase)) < 1e-6;
      const mix = toneAmount(ratio * this.rate);
      return {
        ratio,
        beat: atStrike ? Math.round(phase) : Math.floor(phase),
        age: atStrike ? 0 : sampleRate,
        clickPhase: 0,
        notePhase: lane * 0.31 % TAU,
        toneGain: Math.sqrt(mix),
        tapGain: Math.sqrt(1 - mix),
        clickStep: TAU * (405 * 2.7 ** spread) / sampleRate,
        left: Math.sqrt(1.35 * (0.75 - 0.5 * spread)),
        right: Math.sqrt(1.35 * (0.25 + 0.5 * spread)),
      };
    });
    this.setVoicing({ notes: data.pitchNotes, pulse: data.pulse });
  }

  setVoicing({ notes, pulse }) {
    this.pulse = Boolean(pulse);
    this.voices.forEach((voice, lane) => {
      voice.noteStep = notes?.[lane] ? TAU * notes[lane] / sampleRate : 0;
    });
  }

  process(_inputs, outputs) {
    const [left, right] = outputs[0];
    if (!left || (this.gain === 0 && this.targetGain === 0)) return true;
    const endRate = this.targetRate + (this.rate - this.targetRate) * Math.exp(-left.length / (sampleRate * glideSeconds));

    for (const voice of this.voices) {
      const hz = endRate * voice.ratio;
      const mix = toneAmount(hz);
      voice.toneDelta = (Math.sqrt(mix) - voice.toneGain) / left.length;
      voice.tapDelta = (Math.sqrt(1 - mix) - voice.tapGain) / left.length;
      if (this.addOvertones) {
        voice.harmonic2 = Math.max(0, Math.min(0.19, 2 * (0.46 - 2 * hz / sampleRate)));
        voice.harmonic3 = Math.max(0, Math.min(0.06, 2 * (0.46 - 3 * hz / sampleRate)));
      }
    }

    for (let i = 0; i < left.length; i++) {
      this.gain += (this.targetGain - this.gain) * gainSmoothing;
      if (this.gain < 0.0001 && this.targetGain === 0) {
        this.gain = 0;
        break;
      }
      const changing = this.pendingVoicing !== undefined;
      this.voicingGain = Math.max(0, Math.min(1, this.voicingGain + (changing ? -1 : 1) / (sampleRate * 0.016)));
      if (changing && this.voicingGain === 0) {
        this.setVoicing(this.pendingVoicing);
        this.pendingVoicing = undefined;
      }
      this.rate += (this.targetRate - this.rate) * rateSmoothing;
      this.cycle += this.rate / sampleRate;
      let leftValue = 0;
      let rightValue = 0;

      for (const voice of this.voices) {
        const phase = this.cycle * voice.ratio;
        const beat = Math.floor(phase);
        if (beat > voice.beat) {
          voice.beat = beat;
          voice.age = 0;
          voice.clickPhase = 0;
        }

        voice.toneGain += voice.toneDelta;
        voice.tapGain += voice.tapDelta;
        const age = voice.age++ / sampleRate;
        let signal = 0;
        if (this.pulse) {
          const hz = this.rate * voice.ratio;
          const dt = Math.min(0.5, hz / sampleRate);
          const duty = Math.min(0.5, pulseSeconds * hz);
          const t = phase - beat;
          // High for the first `duty` of each period. Not centred here: subtracting the
          // average left a constant offset between slow clicks; the DC blocker on the
          // output takes the average out instead, and only where there is one (at pitch).
          let value = t < duty ? 1 : 0;
          value += 0.5 * blep(t, dt);
          value -= 0.5 * blep(t - duty < 0 ? t - duty + 1 : t - duty, dt);
          signal = value * 0.3 * this.voicingGain;
          leftValue += signal * voice.left;
          rightValue += signal * voice.right;
          continue;
        }
        if (voice.toneGain > 0.0001) {
          // Sustained pitch always follows the phase that times this lane's strikes.
          const angle = TAU * (phase - beat);
          const fundamental = Math.sin(angle);
          let tone = fundamental;
          if (this.addOvertones) {
            const second = 2 * fundamental * Math.cos(angle);
            const third = fundamental * (3 - 4 * fundamental * fundamental);
            tone += voice.harmonic2 * second + voice.harmonic3 * third;
          }
          signal = tone * 0.15 * voice.toneGain;
        }
        const tapGain = voice.tapGain * this.voicingGain;
        if (voice.noteStep) {
          voice.notePhase += voice.noteStep;
          if (voice.notePhase > TAU) voice.notePhase -= TAU;
          if (age < 0.48 && tapGain > 0.0001) {
            const strike = Math.min(1, age * 250) * Math.exp(-age * 13);
            const sparkle = age < 0.075 ? 0.22 * Math.sin(4 * voice.clickPhase) * Math.exp(-age * 110) : 0;
            const mallet = Math.sin(voice.notePhase) + 0.32 * Math.sin(2 * voice.notePhase) + sparkle;
            signal += strike * tapGain * mallet * 0.22;
          }
        } else if (tapGain > 0.0001 && age < 0.042) {
          const tap = Math.sin(voice.clickPhase) * Math.min(1, age * 850) * Math.exp(-age * 145);
          signal += tap * 0.25 * tapGain;
        }
        voice.clickPhase += voice.clickStep;
        leftValue += signal * voice.left;
        rightValue += signal * voice.right;
      }

      if (this.pulse) {
        // One-pole DC blocker (2 Hz: low enough that the dip after a slow click stays below hearing): a pulse wave's average is its duty cycle.
        const l = leftValue, r = rightValue;
        leftValue = l - this.dcLeftIn + dcPole * this.dcLeft;
        rightValue = r - this.dcRightIn + dcPole * this.dcRight;
        this.dcLeftIn = l; this.dcRightIn = r;
        this.dcLeft = leftValue; this.dcRight = rightValue;
      }
      const gain = this.gain * this.voiceGain;
      left[i] = Math.tanh((right ? leftValue : (leftValue + rightValue) * 0.5) * gain);
      if (right) right[i] = Math.tanh(rightValue * gain);
    }

    const frame = currentFrame + left.length;
    if (this.targetGain > 0 && frame >= this.reportAt) {
      this.port.postMessage({ type: "phase", revision: this.revision, time: frame / sampleRate, cycle: this.cycle, rate: this.rate });
      this.reportAt = frame + phaseReportInterval;
    }
    return true;
  }
}

registerProcessor("continuous-pulses", PulseProcessor);
