// Stockage local (IndexedDB) : audits, photos et réglages, sur l'appareil uniquement.
const DB_NAME = 'audit-eaje';
const DB_VERSION = 3;
let dbPromise;

function open() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result, t = req.transaction;
      if (!e.oldVersion) {
        db.createObjectStore('audits', { keyPath: 'id' });
        db.createObjectStore('photos', { keyPath: 'id' }).createIndex('auditId', 'auditId');
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      // Avant la version 3, les audits avaient un autre format. Aucun n'était réel : ils ne sont pas repris.
      if (e.oldVersion && e.oldVersion < 3) {
        t.objectStore('audits').clear();
        t.objectStore('photos').clear();
        for (const k of ['socle', 'listeCriteres', 'quizPack', 'kahootLiens']) t.objectStore('settings').delete(k);
      }
    };
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Fermez les autres onglets de l’outil d’audit, puis rechargez.'));
  });
  return dbPromise;
}

async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = fn(...[stores].flat().map((s) => t.objectStore(s)));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('Enregistrement annulé'));
  });
}

const effacerPhotos = (photos, auditId) => {
  photos.index('auditId').openKeyCursor(IDBKeyRange.only(auditId)).onsuccess = (e) => {
    const c = e.target.result;
    if (c) { photos.delete(c.primaryKey); c.continue(); }
  };
};

export const db = {
  listAudits: () => tx('audits', 'readonly', (s) => s.getAll()),
  getAudit: (id) => tx('audits', 'readonly', (s) => s.get(id)),
  putAudit: (a) => tx('audits', 'readwrite', (s) => { s.put(a); }),
  deleteAudit: (id) => tx(['audits', 'photos'], 'readwrite', (a, p) => { a.delete(id); effacerPhotos(p, id); }),
  // Remplace un audit et toutes ses photos en une seule opération.
  restaurer: (audit, photos) => tx(['audits', 'photos'], 'readwrite', (a, p) => {
    p.index('auditId').getAllKeys(audit.id).onsuccess = (e) => { e.target.result.forEach((k) => p.delete(k)); photos.forEach((x) => p.put(x)); };
    a.put(audit);
  }),
  photosOf: (auditId) => tx('photos', 'readonly', (s) => s.index('auditId').getAll(auditId)),
  putPhoto: (p) => tx('photos', 'readwrite', (s) => { s.put(p); }),
  deletePhoto: (id) => tx('photos', 'readwrite', (s) => { s.delete(id); }),
  getSetting: (key) => tx('settings', 'readonly', (s) => s.get(key)).then((r) => r?.value),
  setSetting: (key, value) => tx('settings', 'readwrite', (s) => { s.put({ key, value }); }),
};

export async function loadSettings() {
  const cles = ['consultante', 'structure', 'logo', 'iaUrl', 'iaCode'];
  const v = await Promise.all(cles.map((k) => db.getSetting(k)));
  return Object.fromEntries(cles.map((k, i) => [k, v[i] || '']));
}

// Demande au navigateur de ne pas effacer les données en cas de manque d'espace.
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* non supporté */ }
}
