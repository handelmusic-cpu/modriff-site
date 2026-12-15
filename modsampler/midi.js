// MIDI input. Channel 10 notes 36-51 play pads 1-16 of the current bank; every other note plays the
// keyboard for the selected pad. Channel messages only, never system-exclusive data.
export function setupMidi({ pad, noteOn, noteOff, status }) {
  if (!navigator.requestMIDIAccess) {
    status('MIDI input is not available in this browser.', false);
    return null;
  }
  const receive = ({ data }) => {
    const [byte, number, value] = data;
    const kind = byte >> 4, channel = byte & 15;
    if (kind !== 8 && kind !== 9) return;
    const on = kind === 9 && value > 0;
    if (channel === 9 && number >= 36 && number <= 51) {
      if (on) pad(number - 36, value / 127);
      return;
    }
    if (on) noteOn(number, value / 127);
    else noteOff(number);
  };
  return async () => {
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      const bind = () => {
        for (const input of access.inputs.values()) input.onmidimessage = receive;
        const names = [...access.inputs.values()].map(i => i.name).filter(Boolean);
        status(names.length ? 'MIDI: ' + names.join(', ') : 'Waiting for a MIDI keyboard or controller.', true);
      };
      access.onstatechange = bind;
      bind();
    } catch {
      status('MIDI access was refused. Check the browser permission and try again.', false);
    }
  };
}
