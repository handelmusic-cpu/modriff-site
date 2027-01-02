// The OS pairs the pedal. Learn only channel note/CC messages from
// already connected MIDI inputs, never system-exclusive data.
// `allowed()` gates Connect (the app's unlock); `bluetooth` opens the system's
// Bluetooth MIDI pairing, where there is one (the app).
export function setupPedals(perform, pads, allowed = () => true, bluetooth = null, more = []) {
  const $ = id => document.getElementById(id);
  const status = text => $('midiStatus').textContent = text;
  if (!navigator.requestMIDIAccess) {
    $('connect').hidden = true;
    status('MIDI input is unavailable in this browser. You can still use the touch controls or number keys.');
    return;
  }
  let mappings = {}, learning = false;
  const held = new Set();
  const actions = [...pads.map((p, i) => ['pad', i, (i + 1) + ' · ' + p.name]),
    ['undo', null, 'Undo'], ['stop', null, 'Stop all'], ['play', null, 'Play all'], ['click', null, 'Click'],
    // Added at the end: a learned pedal is kept by its place in this list.
    ...more];
  actions.forEach(([, , name], i) => $('assignment').add(new Option(name, i)));
  try { mappings = JSON.parse(localStorage.getItem('modloop-midi')) || {}; } catch {}
  function save() {
    try { localStorage.setItem('modloop-midi', JSON.stringify(mappings)); } catch {}
  }
  function forget() {
    for (const key of Object.keys(mappings)) if (mappings[key] === $('assignment').selectedIndex) delete mappings[key];
  }
  function describe() {
    learning = false;
    $('learn').textContent = 'Learn';
    const key = Object.keys(mappings).find(k => mappings[k] === $('assignment').selectedIndex);
    status(key ? 'Assigned to ' + key : 'Choose an action and press Learn.');
    $('forget').disabled = !key;
  }
  function receive({ data }) {
    const [byte, number, value] = data;
    const kind = byte >> 4;
    if (![8,9,11].includes(kind)) return;
    const id = (kind === 11 ? 'CC ' : 'Note ') + number + ' · channel ' + (1 + (byte & 15));
    if (kind === 8 || !value || (kind === 11 && value < 64)) return held.delete(id);
    if (held.has(id)) return;
    held.add(id);
    if ($('config').open && learning) {
      forget();
      mappings[id] = $('assignment').selectedIndex;
      save();
      describe();
    } else if (!document.querySelector('dialog[open]') && actions[mappings[id]]) {
      const [action, index] = actions[mappings[id]];
      perform(action, index);
    }
  }
  $('connect').onclick = async () => {
    if (!allowed()) return;
    try {
      const access = await navigator.requestMIDIAccess({ sysex:false });
      const bind = () => {
        held.clear();
        for (const input of access.inputs.values()) input.onmidimessage = receive;
        $('learnRow').hidden = !access.inputs.size;
        if (access.inputs.size) describe();
        else status('Waiting for a MIDI input. Pair or connect a controller to this device.');
        $('pair').hidden = !bluetooth;
      };
      $('connect').hidden = true;
      access.onstatechange = bind;
      bind();
    } catch { status('MIDI access was unavailable. Check permissions and reconnect.'); }
  };
  if (bluetooth) $('pair').onclick = bluetooth;
  $('assignment').onchange = describe;
  $('learn').onclick = () => {
    if (learning) return describe();
    learning = true;
    $('learn').textContent = 'Cancel';
    status('Press and release a footswitch or key.');
  };
  $('forget').onclick = () => { forget(); save(); describe(); };
  $('config').addEventListener('close', () => { if (learning) describe(); });
}
