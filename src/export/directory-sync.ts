import type { Entry } from '../domain/types';
import {
  markdownFileNameForEntry,
  serializeEntryToMarkdown,
} from './markdown-serializer';

export interface WritableFileLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}

export interface FileHandleLike {
  createWritable(): Promise<WritableFileLike>;
}

export interface DirectoryHandleLike {
  readonly name?: string;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileHandleLike>;
  queryPermission?: (descriptor: {
    mode: 'read' | 'readwrite';
  }) => Promise<PermissionState>;
  requestPermission?: (descriptor: {
    mode: 'read' | 'readwrite';
  }) => Promise<PermissionState>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<DirectoryHandleLike>;
  }
}

export type PickDirectoryResult =
  | { status: 'picked'; handle: DirectoryHandleLike }
  | { status: 'cancelled' }
  | { status: 'unsupported' };

export function isDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showDirectoryPicker === 'function'
  );
}

export async function pickDirectoryHandle(): Promise<PickDirectoryResult> {
  if (!window.showDirectoryPicker) return { status: 'unsupported' };
  try {
    const handle = await window.showDirectoryPicker({
      id: 'ai-wiki-tutor-markdown',
      mode: 'readwrite',
    });
    return { status: 'picked', handle };
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: string }).name === 'AbortError'
    ) {
      return { status: 'cancelled' };
    }
    throw error;
  }
}

/**
 * Checks whether the stored/selected directory can still be written. Requesting
 * permission requires a user gesture, so background auto-sync only queries it.
 */
export async function ensureDirectoryWritable(
  handle: DirectoryHandleLike,
  options: { request?: boolean } = {},
): Promise<boolean> {
  if (!handle.queryPermission) return true;
  try {
    let state = await handle.queryPermission({ mode: 'readwrite' });
    if (state === 'granted') return true;
    if (!options.request || !handle.requestPermission) return false;
    state = await handle.requestPermission({ mode: 'readwrite' });
    return state === 'granted';
  } catch {
    return false;
  }
}

export async function writeEntryToDirectoryHandle(
  entry: Entry,
  directory: DirectoryHandleLike,
): Promise<void> {
  const fileHandle = await directory.getFileHandle(markdownFileNameForEntry(entry), {
    create: true,
  });
  const writable = await fileHandle.createWritable();
  await writable.write(serializeEntryToMarkdown(entry));
  await writable.close();
}

export async function writeEntriesToDirectoryHandle(
  entries: readonly Entry[],
  directory: DirectoryHandleLike,
): Promise<number> {
  for (const entry of entries) {
    await writeEntryToDirectoryHandle(entry, directory);
  }
  return entries.length;
}

const SYNC_DB_NAME = 'ai-wiki-tutor-markdown-sync';
const SYNC_DB_VERSION = 1;
const SYNC_STORE_NAME = 'handles';
const DIRECTORY_HANDLE_KEY = 'export-directory';

function openSyncDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SYNC_DB_NAME, SYNC_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SYNC_STORE_NAME)) {
        db.createObjectStore(SYNC_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open Markdown sync DB'));
  });
}

export async function saveStoredDirectoryHandle(
  handle: DirectoryHandleLike,
): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SYNC_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to store export folder handle'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Failed to store export folder handle'));
      tx.objectStore(SYNC_STORE_NAME).put(handle, DIRECTORY_HANDLE_KEY);
    });
  } finally {
    db.close();
  }
}

export async function getStoredDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  const db = await openSyncDb();
  try {
    return await new Promise<DirectoryHandleLike | null>((resolve, reject) => {
      const tx = db.transaction(SYNC_STORE_NAME, 'readonly');
      const request = tx.objectStore(SYNC_STORE_NAME).get(DIRECTORY_HANDLE_KEY);
      request.onsuccess = () =>
        resolve((request.result as DirectoryHandleLike | undefined) ?? null);
      request.onerror = () =>
        reject(request.error ?? new Error('Failed to read export folder handle'));
    });
  } finally {
    db.close();
  }
}

export async function clearStoredDirectoryHandle(): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SYNC_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to clear export folder handle'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Failed to clear export folder handle'));
      tx.objectStore(SYNC_STORE_NAME).delete(DIRECTORY_HANDLE_KEY);
    });
  } finally {
    db.close();
  }
}
