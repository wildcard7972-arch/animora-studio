const DB_NAME = 'animora-studio-db';
const DB_VERSION = 1;

const STORES = {
  projects: 'projects',
  characters: 'characters',
  assets: 'assets',
  renderedShots: 'renderedShots',
  audioClips: 'audioClips',
  meta: 'meta'
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORES.projects)) {
        const s = db.createObjectStore(STORES.projects, { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.characters)) {
        db.createObjectStore(STORES.characters, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.assets)) {
        db.createObjectStore(STORES.assets, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.renderedShots)) {
        const s = db.createObjectStore(STORES.renderedShots, { keyPath: 'key' });
        s.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.audioClips)) {
        db.createObjectStore(STORES.audioClips, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let result;
    try {
      result = fn(store);
    } catch (err) {
      reject(err);
      return;
    }
    transaction.oncomplete = () => resolve(result?.result !== undefined ? result.result : result);
    transaction.onerror = () => reject(transaction.error);
  });
}

export const db = {
  STORES,

  async put(storeName, value) {
    return tx(storeName, 'readwrite', (store) => store.put(value));
  },

  async get(storeName, key) {
    return tx(storeName, 'readonly', (store) => store.get(key));
  },

  async delete(storeName, key) {
    return tx(storeName, 'readwrite', (store) => store.delete(key));
  },

  async getAll(storeName) {
    return tx(storeName, 'readonly', (store) => store.getAll());
  },

  async clear(storeName) {
    return tx(storeName, 'readwrite', (store) => store.clear());
  },

  async saveProject(project) {
    project.updatedAt = Date.now();
    await this.put(STORES.projects, project);
    await this.put(STORES.meta, { key: 'lastProjectId', value: project.id, updatedAt: Date.now() });
    return project;
  },

  async getProject(id) {
    return this.get(STORES.projects, id);
  },

  async listProjects() {
    const all = await this.getAll(STORES.projects);
    return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },

  async deleteProject(id) {
    await this.delete(STORES.projects, id);
    await this.deleteRenderedShotsForProject(id);
  },

  async saveCharacter(char) {
    char.updatedAt = Date.now();
    await this.put(STORES.characters, char);
    return char;
  },

  async listCharacters() {
    const all = await this.getAll(STORES.characters);
    return all.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  },

  async deleteCharacter(id) {
    return this.delete(STORES.characters, id);
  },

  async saveAsset(asset) {
    return this.put(STORES.assets, asset);
  },

  async getAsset(id) {
    return this.get(STORES.assets, id);
  },

  async listAssets() {
    return this.getAll(STORES.assets);
  },

  async saveRenderedShot(projectId, shotId, blob, metadata = {}) {
    return this.put(STORES.renderedShots, {
      key: `${projectId}::${shotId}`,
      projectId,
      shotId,
      blob,
      size: blob.size,
      mimeType: blob.type,
      ...metadata,
      renderedAt: Date.now()
    });
  },

  async getRenderedShotsForProject(projectId) {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = dbInstance.transaction(STORES.renderedShots, 'readonly');
      const store = transaction.objectStore(STORES.renderedShots);
      const index = store.index('projectId');
      const req = index.getAll(projectId);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  },

  async deleteRenderedShotsForProject(projectId) {
    const shots = await this.getRenderedShotsForProject(projectId);
    for (const s of shots) {
      await this.delete(STORES.renderedShots, s.key);
    }
  },

  async saveAudioClip(clip) {
    return this.put(STORES.audioClips, clip);
  },

  async getAudioClip(id) {
    return this.get(STORES.audioClips, id);
  },

  async listAudioClips() {
    return this.getAll(STORES.audioClips);
  },

  async setMeta(key, value) {
    return this.put(STORES.meta, { key, value, updatedAt: Date.now() });
  },

  async getMeta(key) {
    const row = await this.get(STORES.meta, key);
    return row ? row.value : null;
  },

  async getStorageEstimate() {
    if (navigator.storage && navigator.storage.estimate) {
      return navigator.storage.estimate();
    }
    return { usage: 0, quota: 0 };
  },

  async exportFullBackup() {
    const [projects, characters, audioClips] = await Promise.all([
      this.getAll(STORES.projects),
      this.getAll(STORES.characters),
      this.getAll(STORES.audioClips)
    ]);
    return {
      format: 'animora-studio-backup-v1',
      exportedAt: new Date().toISOString(),
      projects,
      characters: characters.map((c) => ({ ...c, glbArrayBuffer: undefined })),
      audioClipsMeta: audioClips.map((a) => ({ id: a.id, name: a.name, type: a.type, duration: a.duration }))
    };
  }
};
