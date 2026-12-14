/**
 * FolioPress — Couche de persistance 100 % locale via IndexedDB.
 * Stores : articles, annotations, queue (file hors-ligne), feeds (RSS),
 *          translationCache, liveItems (cache du kiosque d'actualités en direct).
 */

const DB_NAME = 'FolioPressDB';
const DB_VERSION = 2;

let dbPromise = null;

/**
 * Ouvre (ou met à jour) la base IndexedDB locale.
 */
export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('articles')) {
        const articles = db.createObjectStore('articles', { keyPath: 'id' });
        articles.createIndex('createdAt', 'createdAt', { unique: false });
        articles.createIndex('status', 'status', { unique: false });
      }

      if (!db.objectStoreNames.contains('annotations')) {
        const annotations = db.createObjectStore('annotations', { keyPath: 'id' });
        annotations.createIndex('articleId', 'articleId', { unique: false });
        annotations.createIndex('category', 'category', { unique: false });
        annotations.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('queue')) {
        const queue = db.createObjectStore('queue', { keyPath: 'id' });
        queue.createIndex('articleId', 'articleId', { unique: false });
        queue.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('feeds')) {
        const feeds = db.createObjectStore('feeds', { keyPath: 'id' });
        feeds.createIndex('name', 'name', { unique: false });
      }

      if (!db.objectStoreNames.contains('translationCache')) {
        db.createObjectStore('translationCache', { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains('liveItems')) {
        const liveItems = db.createObjectStore('liveItems', { keyPath: 'id' });
        liveItems.createIndex('publishedAt', 'publishedAt', { unique: false });
        liveItems.createIndex('source', 'source', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Impossible d’ouvrir IndexedDB'));
  });

  return dbPromise;
}

/**
 * Exécute une opération sur un store IndexedDB dans une transaction propre.
 */
async function withStore(storeName, mode, callback) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;

    try {
      result = callback(store, tx);
    } catch (err) {
      reject(err);
      return;
    }

    if (result && typeof result.onsuccess !== 'undefined') {
      result.onsuccess = () => resolve(result.result);
      result.onerror = () => reject(result.error);
    } else {
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
    }
  });
}

/* ==========================================================================
   ARTICLES (Bibliothèque locale permanente)
   ========================================================================== */

export async function getAllArticles() {
  const items = await withStore('articles', 'readonly', (s) => s.getAll());
  return items.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
}

export async function getArticle(id) {
  return withStore('articles', 'readonly', (s) => s.get(id));
}

export async function findArticleByUrl(url) {
  if (!url) return null;
  const all = await getAllArticles();
  return all.find((a) => a.url && a.url === url) || null;
}

export async function saveArticle(article) {
  const now = Date.now();
  const record = {
    ...article,
    createdAt: article.createdAt || now,
    updatedAt: now
  };
  await withStore('articles', 'readwrite', (s) => s.put(record));
  return record;
}

export async function updateArticleProgress(id, updates) {
  const existing = await getArticle(id);
  if (!existing) return null;
  const updated = {
    ...existing,
    ...updates,
    updatedAt: Date.now()
  };
  await withStore('articles', 'readwrite', (s) => s.put(updated));
  return updated;
}

export async function deleteArticleCascade(articleId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['articles', 'annotations', 'queue'], 'readwrite');
    tx.objectStore('articles').delete(articleId);

    const annIndex = tx.objectStore('annotations').index('articleId');
    const annReq = annIndex.openCursor(IDBKeyRange.only(articleId));
    annReq.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };

    const qIndex = tx.objectStore('queue').index('articleId');
    const qReq = qIndex.openCursor(IDBKeyRange.only(articleId));
    qReq.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ==========================================================================
   KIOSQUE D'ACTUALITÉS EN DIRECT (liveItems)
   ========================================================================== */

export async function getAllLiveItems() {
  const items = await withStore('liveItems', 'readonly', (s) => s.getAll());
  return items.sort((a, b) => (b.publishedAt || b.fetchedAt || 0) - (a.publishedAt || a.fetchedAt || 0));
}

export async function replaceLiveItems(items) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('liveItems', 'readwrite');
    const store = tx.objectStore('liveItems');
    store.clear();
    for (const item of items) {
      if (item && item.id) store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateLiveItem(item) {
  await withStore('liveItems', 'readwrite', (s) => s.put(item));
  return item;
}

/* ==========================================================================
   ANNOTATIONS (GLOSSAIRE)
   ========================================================================== */

export async function getAllAnnotations() {
  const items = await withStore('annotations', 'readonly', (s) => s.getAll());
  return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function getAnnotationsByArticle(articleId) {
  const items = await withStore('annotations', 'readonly', (s) =>
    s.index('articleId').getAll(IDBKeyRange.only(articleId))
  );
  return items.sort((a, b) => (a.startWordIndex ?? 0) - (b.startWordIndex ?? 0));
}

export async function saveAnnotation(annotation) {
  const now = Date.now();
  const record = {
    ...annotation,
    createdAt: annotation.createdAt || now,
    updatedAt: now
  };
  await withStore('annotations', 'readwrite', (s) => s.put(record));
  return record;
}

export async function deleteAnnotation(id) {
  return withStore('annotations', 'readwrite', (s) => s.delete(id));
}

/* ==========================================================================
   FILE D'ATTENTE HORS-LIGNE (QUEUE)
   ========================================================================== */

export async function getAllQueueItems() {
  const items = await withStore('queue', 'readonly', (s) => s.getAll());
  return items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function getQueueItemsByArticle(articleId) {
  return withStore('queue', 'readonly', (s) =>
    s.index('articleId').getAll(IDBKeyRange.only(articleId))
  );
}

export async function saveQueueItem(item) {
  const record = {
    ...item,
    status: item.status || 'pending',
    createdAt: item.createdAt || Date.now()
  };
  await withStore('queue', 'readwrite', (s) => s.put(record));
  return record;
}

export async function deleteQueueItem(id) {
  return withStore('queue', 'readwrite', (s) => s.delete(id));
}

/* ==========================================================================
   FLUX RSS ANGLOPHONES
   ========================================================================== */

export async function getAllFeeds() {
  const items = await withStore('feeds', 'readonly', (s) => s.getAll());
  return items.sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
}

export async function saveFeed(feed) {
  await withStore('feeds', 'readwrite', (s) => s.put(feed));
  return feed;
}

export async function deleteFeed(id) {
  return withStore('feeds', 'readwrite', (s) => s.delete(id));
}

/* ==========================================================================
   CACHE DE TRADUCTION LOCAL
   ========================================================================== */

export async function getCachedTranslation(key) {
  return withStore('translationCache', 'readonly', (s) => s.get(key));
}

export async function setCachedTranslation(entry) {
  return withStore('translationCache', 'readwrite', (s) =>
    s.put({ ...entry, updatedAt: Date.now() })
  );
}

/* ==========================================================================
   SAUVEGARDE & RESTAURATION COMPLÈTE JSON
   ========================================================================== */

export async function dumpDatabase() {
  const [articles, annotations, queue, feeds] = await Promise.all([
    getAllArticles(),
    getAllAnnotations(),
    getAllQueueItems(),
    getAllFeeds()
  ]);
  return { articles, annotations, queue, feeds };
}

export async function restoreDatabase(payload, mode = 'merge') {
  const db = await openDB();
  const stores = ['articles', 'annotations', 'queue', 'feeds'];

  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');

    if (mode === 'replace') {
      for (const name of stores) {
        tx.objectStore(name).clear();
      }
    }

    for (const name of stores) {
      const list = Array.isArray(payload[name]) ? payload[name] : [];
      const store = tx.objectStore(name);
      for (const record of list) {
        if (record && record.id) {
          store.put(record);
        }
      }
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
