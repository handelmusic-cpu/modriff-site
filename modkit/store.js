// IndexedDB database `modkit`: store `project` holds the one current project (key "current"),
// store `audio` holds recordings and loaded files as { rate, channels: [Float32Array] } by id, and store `mine` the
// list of them, My samples: { id, name, root, fine, c, secs, mark, added }.
// Nothing here leaves the browser.

let opening;
function db() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) return reject(new Error('This browser cannot store work.'));
      const req = indexedDB.open('modkit', 2);
      req.onupgradeneeded = () => {
        for (const s of ['project', 'audio', 'mine']) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      // A page left open on an older version would hold this one up for good.
      req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; resolve(req.result); };
      req.onblocked = () => reject(new Error('mõdKït is open in another tab.'));
      req.onerror = () => reject(req.error);
    });
    opening.catch(() => { opening = null; });
  }
  return opening;
}

async function run(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const loadProject = () => run('project', 'readonly', s => s.get('current'));
export const saveProject = p => run('project', 'readwrite', s => s.put(p, 'current'));
export const loadAudio = id => run('audio', 'readonly', s => s.get(id));
export const saveAudio = (id, sound) => run('audio', 'readwrite', s => s.put({ rate: sound.rate, channels: sound.channels }, id));
export const audioIds = () => run('audio', 'readonly', s => s.getAllKeys());
export const deleteAudio = id => run('audio', 'readwrite', s => s.delete(id));
export const loadMine = () => run('mine', 'readonly', s => s.getAll());
export const saveMine = m => run('mine', 'readwrite', s => s.put(m, m.id));
export const deleteMine = id => run('mine', 'readwrite', s => s.delete(id));
export const clearAll = () => Promise.all([
  run('project', 'readwrite', s => s.clear()), run('audio', 'readwrite', s => s.clear()), run('mine', 'readwrite', s => s.clear())]);
