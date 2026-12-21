// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// Local first (rule 4, §11.1): the profile and the signing keys live in this
// browser's IndexedDB and nowhere else. If IndexedDB is not there, the app
// keeps them in memory for this visit and says so.

const DB = "my-sign-names";
const STORE = "kv";
let memory: Map<string, unknown> | null = null;

/** Open the database. Some browsers never answer (private windows, some headless modes): give up after 2 s. */
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("IndexedDB did not answer.")), 2000);
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => (clearTimeout(timer), resolve(req.result));
    req.onerror = () => (clearTimeout(timer), reject(req.error));
    req.onblocked = () => (clearTimeout(timer), reject(new Error("IndexedDB is blocked.")));
  });
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = f(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(r.result);
    };
    t.onerror = () => reject(t.error);
  });
}

/** True when the app can keep things between visits. */
export async function persistent(): Promise<boolean> {
  if (memory) return false;
  try {
    await tx("readonly", (s) => s.count());
    return true;
  } catch {
    memory = new Map();
    return false;
  }
}

export async function get<T>(key: string): Promise<T | undefined> {
  if (memory || !(await persistent())) return memory!.get(key) as T | undefined;
  return tx("readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
}

export async function set(key: string, value: unknown): Promise<void> {
  if (memory || !(await persistent())) {
    memory!.set(key, value);
    return;
  }
  await tx("readwrite", (s) => s.put(value, key));
}

export async function clearAll(): Promise<void> {
  if (memory) {
    memory.clear();
    return;
  }
  await tx("readwrite", (s) => s.clear());
}
