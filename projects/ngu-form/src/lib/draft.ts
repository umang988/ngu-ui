import { computed, effect, signal, untracked, type CreateEffectOptions, type Signal } from '@angular/core';
import type { Field } from '@angular/forms/signals';
import { clone, deepEqual, isDate, isPlainObject } from './internal';
import type { DraftOptions, DraftStorage, FormDefinition, FormDraft, LeafDef } from './types';
import { isDevMode, nguWarn } from './diagnostics';

const PREFIX = 'ngu-form:draft:';
const VERSION = 1;

/** What is stored: the value (dates encoded) and when it was saved. */
interface Envelope {
  readonly v: number;
  readonly savedAt: number;
  readonly value: unknown;
}

function webStorage(kind: 'local' | 'session'): DraftStorage {
  const store = (): Storage | undefined => {
    // Never on the server: Node's own localStorage, where it exists, is shared by every request.
    if (typeof window === 'undefined') {
      return undefined;
    }
    try {
      return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    } catch {
      return undefined; // blocked by privacy settings
    }
  };
  return {
    load(key) {
      try {
        const raw = store()?.getItem(PREFIX + key);
        return raw ? JSON.parse(raw) : undefined;
      } catch {
        return undefined;
      }
    },
    save(key, value) {
      try {
        store()?.setItem(PREFIX + key, JSON.stringify(value));
      } catch {
        // Quota exceeded or storage blocked: drafts are best effort.
      }
    },
    remove(key) {
      try {
        store()?.removeItem(PREFIX + key);
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Draft storage in IndexedDB, for large forms or when localStorage is full.
 *
 * ```ts
 * defineForm(initial, spec, { draft: { key: 'claim', storage: nguIndexedDbDrafts() } })
 * ```
 */
export function nguIndexedDbDrafts(database = 'ngu-form', store = 'drafts'): DraftStorage {
  let db: Promise<IDBDatabase> | undefined;
  /** Opens the database, adding the store with a version bump when another store came first. */
  const connect = (version?: number): Promise<IDBDatabase> =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, version);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(store)) {
          request.result.createObjectStore(store);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).then((d: IDBDatabase) => {
      if (d.objectStoreNames.contains(store)) {
        return d;
      }
      d.close();
      return connect(d.version + 1);
    });
  const open = () => (db ??= connect());
  const run = <T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const request = op(d.transaction(store, mode).objectStore(store));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }),
    );
  const available = typeof indexedDB !== 'undefined';
  return {
    load: (key) => (available ? run('readonly', (s) => s.get(key)).catch(() => undefined) : undefined),
    save: (key, value) => (available ? run('readwrite', (s) => s.put(value, key)).then(() => undefined, () => undefined) : undefined),
    remove: (key) => (available ? run('readwrite', (s) => s.delete(key)).then(() => undefined, () => undefined) : undefined),
  };
}

function resolveStorage(storage: DraftOptions['storage']): DraftStorage {
  if (storage === undefined || storage === 'local') {
    return webStorage('local');
  }
  return storage === 'session' ? webStorage('session') : storage;
}

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

/** Dates become `{ $date: iso }` so the draft survives JSON. */
function encode(value: unknown): unknown {
  if (isDate(value)) {
    return { $date: value.toISOString() };
  }
  if (Array.isArray(value)) {
    return value.map(encode);
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
  }
  return value;
}

function decode(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(decode);
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === '$date' && typeof value['$date'] === 'string') {
      return new Date(value['$date']);
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  }
  return value;
}

/** Secrets and single-use values: passwords, one-time codes and captcha tokens. */
const SECRET_TYPES = new Set(['password', 'otp', 'captcha']);
const keepsOut = (def: LeafDef) => SECRET_TYPES.has(def.type) || def.persist === false;

/** Values a draft can hold: JSON data and dates. Files, blobs and class instances are left out. */
function storable(value: unknown): boolean {
  if (value === null || typeof value !== 'object') {
    return typeof value !== 'function' && typeof value !== 'symbol' && typeof value !== 'bigint';
  }
  if (isDate(value)) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(storable);
  }
  return isPlainObject(value) && Object.values(value).every(storable);
}

/** The value without passwords, one-time codes, captcha tokens and fields with `persist: false`. */
export function persistable(fields: FormDefinition, value: unknown): Record<string, unknown> {
  const source = (isPlainObject(value) ? value : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(fields)) {
    const v = source[key];
    switch (def.__ngu) {
      case 'static':
        continue;
      case 'leaf':
        if (!keepsOut(def) && storable(v)) {
          out[key] = v;
        }
        continue;
      case 'group':
        out[key] = persistable(def.fields, v);
        continue;
      case 'array':
        if (!Array.isArray(v)) {
          continue;
        }
        if (def.item.__ngu === 'leaf') {
          if (!keepsOut(def.item as LeafDef) && storable(v)) {
            out[key] = v;
          }
        } else {
          out[key] = v.map((item) => persistable(def.item as FormDefinition, item));
        }
        continue;
      case 'dynamic': {
        const entries = untracked(def.entries);
        out[key] = Object.fromEntries(
          Object.entries(isPlainObject(v) ? v : {}).filter(([k]) => {
            const entry = entries.get(k);
            return !entry || !keepsOut(entry.leaf);
          }),
        );
        continue;
      }
    }
  }
  return out;
}

/** Same kind of value, so a draft from an older form version cannot put a string in a number field. */
function compatible(stored: unknown, current: unknown): boolean {
  if (stored === null || current === null || stored === undefined) {
    return stored !== undefined;
  }
  if (isDate(current) || isDate(stored)) {
    return isDate(current) && isDate(stored);
  }
  if (Array.isArray(current) || Array.isArray(stored)) {
    return Array.isArray(current) && Array.isArray(stored);
  }
  return typeof stored === typeof current;
}

/**
 * Lays a stored draft over the current value, key by key along the definition. Keys the
 * form no longer has are dropped; fields left out of drafts keep their current value.
 */
export function fitDraft(fields: FormDefinition, stored: unknown, current: unknown): unknown {
  const from = (isPlainObject(stored) ? stored : {}) as Record<string, unknown>;
  const base = (isPlainObject(current) ? current : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...base };
  for (const [key, def] of Object.entries(fields)) {
    if (def.__ngu === 'static' || !(key in from)) {
      continue;
    }
    const s = from[key];
    const c = base[key];
    switch (def.__ngu) {
      case 'leaf':
        if (!keepsOut(def) && compatible(s, c)) {
          out[key] = s;
        }
        continue;
      case 'group':
        out[key] = fitDraft(def.fields, s, c);
        continue;
      case 'array':
        if (Array.isArray(s)) {
          const item = def.item;
          out[key] =
            item.__ngu === 'leaf'
              ? keepsOut(item as LeafDef)
                ? c
                : s
              : s.map((row) => fitDraft(item as FormDefinition, row, def.newItem()));
        }
        continue;
      case 'dynamic':
        if (isPlainObject(s)) {
          out[key] = { ...(isPlainObject(c) ? c : {}), ...s };
        }
        continue;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

export interface DraftHandle extends FormDraft {
  /**
   * The form was saved or reset: drop the stored draft and any pending save now, rather than
   * in a later effect, so navigating away right after a submit cannot leave a stale draft.
   */
  settle(): void;
}

/** Draft keys of the forms alive now, with a count, to spot two forms writing one draft. */
const liveKeys = new Map<string, number>();

/** Counts a live form on `key`, warning about a second one. Returns the release. */
function watchDraftKey(where: string, key: string): () => void {
  const id = `${where}:${key}`;
  const count = (liveKeys.get(id) ?? 0) + 1;
  liveKeys.set(id, count);
  if (count > 1) {
    nguWarn(
      'NGU-401',
      `two forms use the draft key "${key}" at the same time, so each overwrites the other's draft. Include the record id, as in "profile:42".`,
      id,
    );
  }
  return () => {
    const left = (liveKeys.get(id) ?? 1) - 1;
    if (left > 0) {
      liveKeys.set(id, left);
    } else {
      liveKeys.delete(id);
    }
  };
}

/**
 * Restores a saved draft once the form is ready (after `load`, if any) and has a key, then
 * saves changes after a pause and removes the draft when nothing is left unsaved. A key
 * function is followed: each new key starts over, as if the form had just opened with it.
 */
export function setupDraft(args: {
  readonly options: DraftOptions;
  readonly fields: FormDefinition;
  readonly root: Field<any>;
  readonly model: { (): unknown; set(value: any): void };
  readonly changed: Signal<boolean>;
  readonly ready: Signal<boolean>;
  /** Back to the saved value: `def.reset()`. */
  readonly discard: () => void;
  /** Clears dirty (and touched) state and keeps the values. */
  readonly markClean: () => void;
  readonly effectOptions: CreateEffectOptions | undefined;
  readonly onDestroy: (fn: () => void) => void;
}): DraftHandle {
  const { options, fields, root, model, changed, ready } = args;
  const storage = resolveStorage(options.storage);
  const keyOption = options.key;
  /** The storage key now. `null`: no draft, and storage is not touched. */
  const key: Signal<string | null> =
    typeof keyOption === 'function' ? computed(() => keyOption() ?? null) : computed(() => keyOption);

  if (isDevMode()) {
    const where = typeof options.storage === 'object' ? 'custom' : (options.storage ?? 'local');
    if (typeof keyOption === 'function') {
      let release: (() => void) | undefined;
      effect(() => {
        const k = key();
        untracked(() => {
          release?.();
          release = k === null ? undefined : watchDraftKey(where, k);
        });
      }, args.effectOptions);
      args.onDestroy(() => release?.());
    } else {
      args.onDestroy(watchDraftKey(where, keyOption));
    }
  }

  const delay = options.debounce ?? 800;
  const restoredAt = signal<Date | undefined>(undefined);
  const savedAt = signal<Date | undefined>(undefined);
  /** 'waiting' until the form is ready and has a key, 'restoring' while the stored draft loads, then 'active'. */
  const phase = signal<'waiting' | 'restoring' | 'active'>('waiting');
  /** The key the current round of restore and saves belongs to. */
  let current: string | null = null;
  /** Bumped when the key changes, so a draft still loading for the old key is ignored. */
  let generation = 0;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: (() => void) | undefined;
  const runPending = () => {
    clearTimeout(timer);
    timer = undefined;
    const run = pending;
    pending = undefined;
    run?.();
  };
  const schedule = (fn: () => void, wait: number) => {
    clearTimeout(timer);
    pending = fn;
    timer = setTimeout(runPending, wait);
  };
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  };

  // Follow the key, and restore once the form is ready.
  effect(() => {
    const k = key();
    const isReady = ready();
    phase();
    untracked(() => {
      if (k !== current) {
        // Another key, or none: a fresh start. The old key's pending save is dropped rather
        // than written, and its stored draft stays under its own key.
        cancel();
        current = k;
        generation++;
        restoredAt.set(undefined);
        savedAt.set(undefined);
        phase.set('waiting');
      }
      if (k === null || !isReady || phase() !== 'waiting') {
        return;
      }
      // A key that arrives after the user typed keeps what is on screen; the next save then
      // replaces the stored draft.
      if (changed()) {
        phase.set('active');
        return;
      }
      phase.set('restoring');
      const run = generation;
      const before = clone(model());
      Promise.resolve()
        .then(() => storage.load(k))
        .then((envelope) => {
          const stored = readEnvelope(envelope);
          // Skip when the key changed, or the user started typing, while the draft loaded.
          if (run === generation && stored && deepEqual(model(), before)) {
            // Laid over the current value, which is the loaded record when there is a `load`.
            const next = fitDraft(fields, decode(stored.value), before);
            if (!deepEqual(next, before)) {
              model.set(next);
              root().markAsDirty();
              restoredAt.set(new Date(stored.savedAt));
              savedAt.set(new Date(stored.savedAt));
            }
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (run === generation) {
            phase.set('active');
          }
        });
    });
  }, args.effectOptions);

  /** The model value the save step last handled, so `flush()` can tell a change it missed. */
  let handled: unknown;
  /** Schedules a save of `value`, or removes the stored draft when nothing is unsaved. */
  const step = (value: unknown, hasChanges: boolean) => {
    handled = value;
    const k = current;
    if (k === null) {
      return;
    }
    if (!hasChanges) {
      cancel();
      if (savedAt()) {
        savedAt.set(undefined);
        void storage.remove(k);
      }
      return;
    }
    const snapshot = persistable(fields, value);
    schedule(() => {
      const now = Date.now();
      const envelope: Envelope = { v: VERSION, savedAt: now, value: encode(snapshot) };
      void storage.save(k, envelope);
      savedAt.set(new Date(now));
    }, delay);
  };

  // Save after a pause; remove when there is nothing unsaved.
  effect(() => {
    if (phase() !== 'active') {
      return;
    }
    const value = model();
    const hasChanges = changed();
    untracked(() => step(value, hasChanges));
  }, args.effectOptions);

  /** Writes the pending save now, including a change made since effects last ran. */
  const flush = () => {
    untracked(() => {
      if (phase() === 'active' && model() !== handled) {
        step(model(), changed());
      }
    });
    runPending();
  };

  // Leaving the page must not lose the last keystrokes.
  if (typeof document !== 'undefined') {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    args.onDestroy(() => {
      document.removeEventListener('visibilitychange', onHide);
      flush();
    });
  }

  return {
    restoredAt: restoredAt.asReadonly(),
    savedAt: savedAt.asReadonly(),
    discard() {
      settle();
      args.discard();
    },
    flush,
    forget() {
      settle();
      args.markClean();
    },
    settle,
  };

  function settle(): void {
    cancel();
    // A draft still loading is dropped too: a reset, a submit or forget() has the last word.
    if (untracked(phase) === 'restoring') {
      generation++;
      phase.set('active');
    }
    restoredAt.set(undefined);
    savedAt.set(undefined);
    const k = untracked(key);
    if (k !== null) {
      void storage.remove(k);
    }
  }
}

function readEnvelope(value: unknown): Envelope | undefined {
  return isPlainObject(value) && value['v'] === VERSION && typeof value['savedAt'] === 'number' && 'value' in value
    ? (value as unknown as Envelope)
    : undefined;
}

/** A `FormDraft` that does nothing, for forms without `draft`. */
export function inertDraft(): DraftHandle {
  const none = computed(() => undefined);
  const nothing = () => undefined;
  return { restoredAt: none, savedAt: none, discard: nothing, flush: nothing, forget: nothing, settle: nothing };
}
