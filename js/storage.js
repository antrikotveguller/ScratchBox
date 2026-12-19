const DB_NAME = 'ScratchHtmlStudioDB';
const STORE_NAME = 'engines';
const memoryCache = new Map();
const persistedKeys = new Set();
const keyVersions = new Map();

function bumpKeyVersion(key) {
  keyVersions.set(key, (keyVersions.get(key) || 0) + 1);
}

function getKeyVersion(key) {
  return keyVersions.get(key) || 0;
}

export function safeGet(key, fallback = '') {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const val = localStorage.getItem(key);
    return val !== null && val !== '' ? val : fallback;
  } catch {
    return fallback;
  }
}

export function safeSet(key, value) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function isQuotaExceededError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '');
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014 ||
    /quota/i.test(msg)
  );
}

const OPEN_TIMEOUT_MS = 5000;

function isValidKey(key) {
  return typeof key === 'string' && key.length > 0;
}

function closeDbQuietly(db) {
  try {
    if (db) db.close();
  } catch {
    // Ignore close errors
  }
}

export function openDB() {
  return new Promise((resolve, reject) => {
    let openTimer = null;
    try {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable in this environment.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      let settled = false;
      const clearTimer = () => {
        if (openTimer !== null) {
          clearTimeout(openTimer);
          openTimer = null;
        }
      };
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimer();
        closeDbQuietly(req.result);
        reject(err instanceof Error ? err : new Error(String(err || 'IndexedDB open failed.')));
      };

      openTimer = setTimeout(() => {
        fail(new Error('IndexedDB open timed out.'));
      }, OPEN_TIMEOUT_MS);

      req.onblocked = () => {
        fail(new Error('IndexedDB open blocked by another open session.'));
      };

      req.onupgradeneeded = () => {
        const upgradeTx = req.transaction;
        if (upgradeTx) {
          upgradeTx.onabort = () => fail(upgradeTx.error || new Error('IndexedDB upgrade aborted.'));
          upgradeTx.onerror = () => fail(upgradeTx.error || new Error('IndexedDB upgrade failed.'));
        }
        try {
          if (!req.result.objectStoreNames.contains(STORE_NAME)) {
            req.result.createObjectStore(STORE_NAME);
          }
        } catch (err) {
          try {
            upgradeTx?.abort();
          } catch {
            // Ignore abort error
          }
          fail(err);
        }
      };

      req.onsuccess = () => {
        clearTimer();
        if (settled) {
          closeDbQuietly(req.result);
          return;
        }
        settled = true;
        const db = req.result;
        db.onversionchange = () => {
          closeDbQuietly(db);
        };
        resolve(db);
      };

      req.onerror = () => fail(req.error || new Error('Failed to open IndexedDB.'));
    } catch (err) {
      if (openTimer !== null) clearTimeout(openTimer);
      reject(err);
    }
  });
}

export async function dbGet(key, validate = null) {
  if (!isValidKey(key)) return null;
  const startVersion = getKeyVersion(key);
  let db = null;
  try {
    db = await openDB();
    const val = await new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error || new Error('IndexedDB read failed.'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB read transaction aborted.'));
      } catch (err) {
        reject(err);
      }
    });
    // If a concurrent write/delete occurred while reading, prefer the newer in-memory state
    if (getKeyVersion(key) !== startVersion) {
      return memoryCache.has(key) ? memoryCache.get(key) : null;
    }
    if (val !== null) {
      if (typeof validate === 'function' && !validate(val)) {
        await dbDelete(key);
        return null;
      }
      memoryCache.set(key, val);
      persistedKeys.add(key);
      return val;
    }
  } catch (err) {
    console.warn('IndexedDB read fallback to memory:', err instanceof Error ? err.message : String(err));
  } finally {
    closeDbQuietly(db);
  }
  if (!memoryCache.has(key)) return null;
  const cached = memoryCache.get(key);
  if (typeof validate === 'function' && !validate(cached)) {
    bumpKeyVersion(key);
    memoryCache.delete(key);
    persistedKeys.delete(key);
    return null;
  }
  return cached;
}

/**
 * Atomically puts multiple [key, value] entries and deletes deleteKeys in a single IndexedDB transaction.
 * Keeps memoryCache and persistedKeys consistent with transaction outcome.
 * @param {Array<[string, unknown]>} entries
 * @param {string[]} [deleteKeys=[]]
 */
export async function dbSetMany(entries, deleteKeys = []) {
  if (!Array.isArray(entries) || !Array.isArray(deleteKeys)) {
    return {
      ok: false,
      fallback: false,
      quotaExceeded: false,
      error: new Error('Invalid IndexedDB batch arguments.')
    };
  }
  for (const pair of entries) {
    if (!Array.isArray(pair) || pair.length !== 2 || !isValidKey(pair[0]) || pair[1] === undefined) {
      return {
        ok: false,
        fallback: false,
        quotaExceeded: false,
        error: new Error('Invalid IndexedDB key or value.')
      };
    }
  }
  for (const dk of deleteKeys) {
    if (!isValidKey(dk)) {
      return {
        ok: false,
        fallback: false,
        quotaExceeded: false,
        error: new Error('Invalid IndexedDB delete key.')
      };
    }
  }

  // Keep session-only memory fallback when IndexedDB is unavailable
  if (typeof indexedDB === 'undefined') {
    for (const dk of deleteKeys) {
      bumpKeyVersion(dk);
      memoryCache.delete(dk);
      persistedKeys.delete(dk);
    }
    for (const [k, v] of entries) {
      bumpKeyVersion(k);
      memoryCache.set(k, v);
      persistedKeys.delete(k);
    }
    const error = new Error('IndexedDB is unavailable in this environment.');
    console.warn('IndexedDB write fallback to memory:', error.message);
    return {
      ok: false,
      fallback: true,
      quotaExceeded: false,
      error
    };
  }

  let db = null;
  try {
    db = await openDB();
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err || 'IndexedDB write failed.')));
      };
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const dk of deleteKeys) {
          const delReq = store.delete(dk);
          delReq.onerror = () => {
            const err = delReq.error || tx.error || new Error('IndexedDB delete failed.');
            fail(err);
            try {
              tx.abort();
            } catch {
              // Ignore abort errors
            }
          };
        }
        for (const [k, v] of entries) {
          const putReq = store.put(v, k);
          putReq.onerror = () => {
            const err = putReq.error || tx.error || new Error('IndexedDB put failed.');
            fail(err);
            try {
              tx.abort();
            } catch {
              // Ignore abort errors
            }
          };
        }
        tx.oncomplete = () => {
          if (!settled) {
            settled = true;
            for (const dk of deleteKeys) {
              bumpKeyVersion(dk);
              memoryCache.delete(dk);
              persistedKeys.delete(dk);
            }
            for (const [k, v] of entries) {
              bumpKeyVersion(k);
              memoryCache.set(k, v);
              persistedKeys.add(k);
            }
            resolve();
          }
        };
        tx.onerror = () => fail(tx.error || new Error('IndexedDB write failed.'));
        tx.onabort = () => fail(tx.error || new Error('IndexedDB transaction aborted.'));
      } catch (err) {
        fail(err);
      }
    });
    return { ok: true, fallback: false, quotaExceeded: false, error: null };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.warn('IndexedDB write failed; previous cache state preserved:', error.message);
    return {
      ok: false,
      fallback: false,
      quotaExceeded: isQuotaExceededError(error),
      error
    };
  } finally {
    closeDbQuietly(db);
  }
}

export async function dbSet(key, val) {
  return dbSetMany([[key, val]]);
}

export async function dbDeleteMany(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return false;
  for (const k of keys) {
    if (!isValidKey(k)) return false;
  }
  if (typeof indexedDB === 'undefined') {
    for (const k of keys) {
      bumpKeyVersion(k);
      memoryCache.delete(k);
      persistedKeys.delete(k);
    }
    console.warn('IndexedDB delete failed: IndexedDB is unavailable in this environment.');
    return false;
  }
  let db = null;
  try {
    db = await openDB();
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err || 'IndexedDB delete failed.')));
      };
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const k of keys) {
          const delReq = store.delete(k);
          delReq.onerror = () => {
            const err = delReq.error || tx.error || new Error('IndexedDB delete failed.');
            fail(err);
            try {
              tx.abort();
            } catch {
              // Ignore abort errors
            }
          };
        }
        tx.oncomplete = () => {
          if (!settled) {
            settled = true;
            for (const k of keys) {
              bumpKeyVersion(k);
              memoryCache.delete(k);
              persistedKeys.delete(k);
            }
            resolve();
          }
        };
        tx.onerror = () => fail(tx.error || new Error('IndexedDB delete failed.'));
        tx.onabort = () => fail(tx.error || new Error('IndexedDB delete aborted.'));
      } catch (err) {
        fail(err);
      }
    });
    return true;
  } catch (err) {
    console.warn('IndexedDB delete failed:', err instanceof Error ? err.message : String(err));
    return false;
  } finally {
    closeDbQuietly(db);
  }
}

export async function dbDelete(key) {
  return dbDeleteMany([key]);
}

export function isKeyPersisted(key) {
  return persistedKeys.has(key);
}

export function clearMemoryCache() {
  for (const k of memoryCache.keys()) bumpKeyVersion(k);
  for (const k of persistedKeys) bumpKeyVersion(k);
  memoryCache.clear();
  persistedKeys.clear();
}
