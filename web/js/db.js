// Stockage local (IndexedDB) : audits et photos, sur l'appareil uniquement.
const DB_NAME = 'audit-eaje';
const DB_VERSION = 2;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('audits')) db.createObjectStore('audits', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('photos')) {
        const s = db.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('auditId', 'auditId');
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction annulée'));
  }));
}

const req2p = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const db = {
  listAudits: () => tx('audits', 'readonly', (s) => req2p(s.getAll())),
  getAudit: (id) => tx('audits', 'readonly', (s) => req2p(s.get(id))),
  putAudit: (a) => tx('audits', 'readwrite', (s) => { s.put(a); }),
  async deleteAudit(id) {
    const photos = await this.photosOf(id);
    await tx('photos', 'readwrite', (s) => photos.forEach((p) => s.delete(p.id)));
    await tx('audits', 'readwrite', (s) => { s.delete(id); });
  },
  putPhoto: (p) => tx('photos', 'readwrite', (s) => { s.put(p); }),
  getPhoto: (id) => tx('photos', 'readonly', (s) => req2p(s.get(id))),
  deletePhoto: (id) => tx('photos', 'readwrite', (s) => { s.delete(id); }),
  getSetting: (key) => tx('settings', 'readonly', (s) => req2p(s.get(key))).then((r) => r?.value),
  setSetting: (key, value) => tx('settings', 'readwrite', (s) => { s.put({ key, value }); }),
  photosOf: (auditId) => tx('photos', 'readonly', (s) => req2p(s.index('auditId').getAll(auditId))),
};

// Demande au navigateur de ne pas effacer les données en cas de manque d'espace.
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* non supporté */ }
}

export async function storageEstimate() {
  try { return await navigator.storage.estimate(); } catch { return null; }
}
