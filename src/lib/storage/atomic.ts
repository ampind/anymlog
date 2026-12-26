import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Keyed Async Mutex: serializes read-modify-write sequences per file path
 * so concurrent requests never overwrite each other's updates.
 */
class KeyedMutex {
  private queues = new Map<string, Promise<unknown>>();

  async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const normalizedKey = path.resolve(key);
    const prev = this.queues.get(normalizedKey) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const nextChain = prev.then(() => gate, () => gate);
    this.queues.set(normalizedKey, nextChain);

    await prev.catch(() => {});
    try {
      return await fn();
    } finally {
      release();
      if (this.queues.get(normalizedKey) === nextChain) {
        this.queues.delete(normalizedKey);
      }
    }
  }
}

export const fileMutex = new KeyedMutex();

type AtomicWriteListener = (resolvedPath: string) => void;
const writeListeners = new Set<AtomicWriteListener>();

export function registerAtomicWriteListener(listener: AtomicWriteListener): () => void {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}

/**
 * Crash-safe atomic write: writes to a temporary sibling file, flushes via fsync,
 * and atomically renames over the target path.
 */
export async function atomicWriteFile(filePath: string, content: string | Buffer): Promise<void> {
  const resolved = path.resolve(filePath);
  const dir = path.dirname(resolved);
  await fs.mkdir(dir, { recursive: true });

  const tmpName = `.tmp-${path.basename(resolved)}-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);

  const handle = await fs.open(tmpPath, 'w', 0o600);
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }

  try {
    await fs.rename(tmpPath, resolved);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }

  for (const listener of writeListeners) {
    try {
      listener(resolved);
    } catch (listenerErr) {
      console.warn('[atomic] write listener error:', (listenerErr as Error)?.message || listenerErr);
    }
  }
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const payload = JSON.stringify(data, null, 2) + '\n';
  await atomicWriteFile(filePath, payload);
}

export async function readJsonIfExists<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return fallback;
    }
    throw err;
  }
}

export async function updateJsonLocked<T>(
  filePath: string,
  fallback: T,
  mutator: (current: T) => T | Promise<T>
): Promise<T> {
  return fileMutex.runExclusive(filePath, async () => {
    const current = await readJsonIfExists<T>(filePath, structuredClone(fallback));
    const updated = await mutator(current);
    await atomicWriteJson(filePath, updated);
    return updated;
  });
}
