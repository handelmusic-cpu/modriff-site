// IndexedDB database `modsampler`: store `project` holds the one current project (key "current"),
// store `audio` holds recordings and loaded files as { rate, channels: [Float32Array] } by id.
// Nothing here leaves the browser.

let opening;
function db() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) return reject(new Error('This browser cannot store work.'));
      const req = indexedDB.open('modsampler', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('project');
        req.result.createObjectStore('audio');
      };
      req.onsuccess = () => resolve(req.result);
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
export const clearAll = () => Promise.all([
  run('project', 'readwrite', s => s.clear()), run('audio', 'readwrite', s => s.clear())]);
