import type { AppSettings, Question, QuestionBank, StudySession } from '../types';

const DB_NAME = 'exam_sprint_local_db';
const DB_VERSION = 1;
const FALLBACK_KEY = 'exam_sprint_fallback_v1';

export interface StoredState {
  banks: QuestionBank[];
  questions: Question[];
  settings: AppSettings;
  sessions: StudySession[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  instantSubmitSingle: false,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('banks')) {
        db.createObjectStore('banks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('questions')) {
        const qStore = db.createObjectStore('questions', { keyPath: 'id' });
        qStore.createIndex('bankId', 'bankId', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function readAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function readMeta<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get(key);
    req.onsuccess = () => resolve(req.result?.value as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function loadFallback(): StoredState {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) {
      return { banks: [], questions: [], settings: DEFAULT_SETTINGS, sessions: [] };
    }
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return {
      banks: Array.isArray(parsed.banks) ? parsed.banks : [],
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch {
    return { banks: [], questions: [], settings: DEFAULT_SETTINGS, sessions: [] };
  }
}

function saveFallback(state: StoredState): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in fallback mode
  }
}

export async function loadAppState(): Promise<StoredState> {
  try {
    const db = await openDatabase();
    const [banks, questions, settings, sessions] = await Promise.all([
      readAllFromStore<QuestionBank>(db, 'banks'),
      readAllFromStore<Question>(db, 'questions'),
      readMeta<AppSettings>(db, 'settings'),
      readMeta<StudySession[]>(db, 'sessions'),
    ]);
    db.close();
    return {
      banks: banks.sort((a, b) => b.createdAt - a.createdAt),
      questions: questions.sort((a, b) => a.createdAt - b.createdAt),
      settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}) },
      sessions: Array.isArray(sessions)
        ? sessions.sort((a, b) => b.updatedAt - a.updatedAt)
        : [],
    };
  } catch {
    return loadFallback();
  }
}

export async function saveFullState(state: StoredState): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['banks', 'questions', 'meta'], 'readwrite');
      const bankStore = tx.objectStore('banks');
      const questionStore = tx.objectStore('questions');
      const metaStore = tx.objectStore('meta');

      bankStore.clear();
      for (const bank of state.banks) {
        bankStore.put(bank);
      }

      questionStore.clear();
      for (const q of state.questions) {
        questionStore.put(q);
      }

      metaStore.put({ key: 'settings', value: state.settings });
      metaStore.put({ key: 'sessions', value: state.sessions.slice(0, 40) });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    saveFallback(state);
  }
}
