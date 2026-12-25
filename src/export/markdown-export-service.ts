import type { Entry, Settings } from '../domain/types';
import { defaultKnowledgeStore } from '../storage/indexeddb-knowledge-store';
import {
  ensureDirectoryWritable,
  getStoredDirectoryHandle,
  pickDirectoryHandle,
  saveStoredDirectoryHandle,
  writeEntriesToDirectoryHandle,
  writeEntryToDirectoryHandle,
  type DirectoryHandleLike,
  type PickDirectoryResult,
} from './directory-sync';
import {
  markdownFileNameForEntry,
  serializeEntryToMarkdown,
} from './markdown-serializer';
import { buildZipArchive } from './zip';

export type ManualExportResult =
  | { mode: 'directory'; folderName?: string; count: number }
  | { mode: 'zip'; fileName: string; count: number }
  | { mode: 'cancelled' }
  | { mode: 'empty' };

export interface MarkdownExportDeps {
  pickDirectory?: () => Promise<PickDirectoryResult>;
  saveHandle?: (handle: DirectoryHandleLike) => Promise<void>;
  downloadZip?: (bytes: Uint8Array, fileName: string) => void;
  now?: () => Date;
}

export function downloadZipFile(bytes: Uint8Array, fileName: string): void {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * One-click export of the flat Knowledge Base. Uses the File System Access API
 * folder picker when available and writable; otherwise falls back to a
 * downloadable ZIP archive. Cancelling the picker does not trigger a download.
 */
export async function exportEntriesToMarkdown(
  entries: readonly Entry[],
  deps: MarkdownExportDeps = {},
): Promise<ManualExportResult> {
  if (entries.length === 0) return { mode: 'empty' };

  const pickDirectory = deps.pickDirectory ?? pickDirectoryHandle;
  let picked: PickDirectoryResult;
  try {
    picked = await pickDirectory();
  } catch {
    picked = { status: 'unsupported' };
  }

  if (picked.status === 'cancelled') return { mode: 'cancelled' };

  if (picked.status === 'picked') {
    try {
      const writable = await ensureDirectoryWritable(picked.handle, {
        request: true,
      });
      if (!writable) {
        throw new Error('Folder write permission was not granted');
      }
      const count = await writeEntriesToDirectoryHandle(
        entries,
        picked.handle,
      );
      try {
        await (deps.saveHandle ?? saveStoredDirectoryHandle)(picked.handle);
      } catch {
        // Saving the handle is best-effort; the export itself already succeeded.
      }
      return {
        mode: 'directory',
        folderName: picked.handle.name,
        count,
      };
    } catch (error) {
      console.warn(
        'AI Wiki Tutor: folder export failed, falling back to ZIP download.',
        error,
      );
    }
  }

  const now = deps.now ? deps.now() : new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const fileName = `ai-wiki-tutor-markdown-${stamp}.zip`;
  const zipBytes = buildZipArchive(
    entries.map((entry) => ({
      name: markdownFileNameForEntry(entry),
      content: serializeEntryToMarkdown(entry),
    })),
    now,
  );
  (deps.downloadZip ?? downloadZipFile)(zipBytes, fileName);
  return { mode: 'zip', fileName, count: entries.length };
}

export interface AutoSyncDeps {
  getSettings: () => Promise<Pick<Settings, 'autoSyncMarkdown'>>;
  getDirectoryHandle: () => Promise<DirectoryHandleLike | null>;
  writeEntry?: (
    entry: Entry,
    handle: DirectoryHandleLike,
  ) => Promise<void>;
}

/**
 * Writes a newly saved/updated Entry to the chosen Markdown folder when the
 * autoSyncMarkdown setting is enabled. Returns false when skipped.
 */
export async function autoSyncEntryIfEnabled(
  entry: Entry,
  deps: AutoSyncDeps = {
    getSettings: () => defaultKnowledgeStore.getSettings(),
    getDirectoryHandle: getStoredDirectoryHandle,
  },
): Promise<boolean> {
  const settings = await deps.getSettings();
  if (!settings.autoSyncMarkdown) return false;

  const handle = await deps.getDirectoryHandle();
  if (!handle) return false;

  // Permission requests require a user gesture, so auto-sync only uses an
  // already-granted folder. If it was revoked, skip until re-authorised.
  const writable = await ensureDirectoryWritable(handle, { request: false });
  if (!writable) return false;

  if (deps.writeEntry) {
    await deps.writeEntry(entry, handle);
  } else {
    await writeEntryToDirectoryHandle(entry, handle);
  }
  return true;
}
