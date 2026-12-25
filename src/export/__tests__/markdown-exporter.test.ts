import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '../../domain/types';
import {
  ensureDirectoryWritable,
  writeEntriesToDirectoryHandle,
  writeEntryToDirectoryHandle,
  type DirectoryHandleLike,
  type FileHandleLike,
  type WritableFileLike,
} from '../directory-sync';
import {
  autoSyncEntryIfEnabled,
  exportEntriesToMarkdown,
  type MarkdownExportDeps,
} from '../markdown-export-service';
import {
  markdownFileNameForEntry,
  serializeEntryToMarkdown,
} from '../markdown-serializer';
import { buildZipArchive, crc32 } from '../zip';

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'entry-1',
    title: '量子糾纏',
    slug: 'quantum-entanglement',
    tags: ['physics', '量子'],
    summary: '量子糾纏是相關聯的量子態，延伸閱讀 [[量子電腦]]。',
    subQuestions: ['什麼是量子糾纏？', '它與貝爾不等式有何關係？'],
    sections: [
      {
        heading: '核心概念',
        content: '兩個粒子的狀態無法分開描述，參見 [[貝爾不等式]]。',
      },
    ],
    links: ['量子電腦', '貝爾不等式'],
    consensus: '各 Provider 都同意糾纏是非局域關聯。',
    differences: 'Claude 較強調貝爾測試的實驗細節。',
    contradictions: ['有 Provider 誤稱糾纏可以超光速傳遞訊息。'],
    claims: [
      {
        id: 'claim-1',
        claim: '愛因斯坦稱量子糾纏為「鬼魅般的超距作用」。',
        status: 'verified',
        providerId: 'gemini',
        sources: [
          {
            source: 'wikipedia',
            title: 'Wikipedia',
            url: 'https://zh.wikipedia.org/wiki/量子糾纏',
          },
        ],
      },
      {
        id: 'claim-2',
        claim: '糾纏可以超光速傳遞訊息。',
        status: 'disputed',
        providerId: 'chatgpt',
        note: '違反不可通訊定理。',
        sources: [
          {
            source: 'google_ai_mode',
            title: 'Google AI Mode',
            url: 'https://www.google.com/search?q=quantum+entanglement',
          },
        ],
      },
      {
        id: 'claim-3',
        claim: '某個未具名實驗室在 2025 年完成測試。',
        status: 'unverified',
        sources: [],
      },
    ],
    rawResponses: [
      {
        providerId: 'chatgpt',
        content: 'ChatGPT raw answer with [[量子電腦]].',
        collectedAt: Date.UTC(2026, 0, 2, 0, 0, 0),
      },
      {
        providerId: 'claude',
        content: 'Claude raw answer.',
        collectedAt: Date.UTC(2026, 0, 2, 0, 1, 0),
      },
    ],
    studyGuide: {
      analogy: '像一雙總是成對出現的手套。',
      formalConcept: '複合量子系統的希爾伯特空間不可分解為直積。',
      examples: ['EPR 悖論', '貝爾測試'],
      quizzes: [
        {
          id: 'quiz-1',
          question: '量子糾纏能否用來超光速通訊？',
          options: ['可以', '不可以'],
          correctIndex: 1,
          explanation: '量子關聯不能用來傳遞古典訊息。',
          conceptHint: '不可通訊定理',
        },
      ],
    },
    errorLogs: [
      {
        target: 'qwen',
        reason: 'Response timeout',
        timestamp: Date.UTC(2026, 0, 2, 0, 2, 0),
      },
    ],
    updatedAt: Date.UTC(2026, 0, 3, 12, 30, 0),
    latestRunId: 'run-1',
    ...overrides,
  };
}

class MemoryDirectory implements DirectoryHandleLike {
  readonly files = new Map<string, string>();
  readonly name: string;
  private permissionState: PermissionState;

  constructor(name = 'Notes', permissionState: PermissionState = 'granted') {
    this.name = name;
    this.permissionState = permissionState;
  }

  async getFileHandle(
    name: string,
    _options?: { create?: boolean },
  ): Promise<FileHandleLike> {
    const files = this.files;
    return {
      async createWritable(): Promise<WritableFileLike> {
        let buffer = '';
        return {
          async write(data: string): Promise<void> {
            buffer += data;
          },
          async close(): Promise<void> {
            files.set(name, buffer);
          },
        };
      },
    };
  }

  async queryPermission(): Promise<PermissionState> {
    return this.permissionState;
  }

  async requestPermission(): Promise<PermissionState> {
    if (this.permissionState === 'prompt') {
      this.permissionState = 'granted';
    }
    return this.permissionState;
  }
}

describe('Obsidian Markdown serializer', () => {
  it('serializes YAML frontmatter, tags, wiki links, badges with URLs, Study Guide, and raw responses', () => {
    const markdown = serializeEntryToMarkdown(makeEntry());

    expect(markdown.startsWith('---\n')).toBe(true);
    expect(markdown).toContain('title: "量子糾纏"');
    expect(markdown).toContain('slug: "quantum-entanglement"');
    expect(markdown).toContain('tags:\n  - "physics"\n  - "量子"');
    expect(markdown).toContain(
      'links:\n  - "量子電腦"\n  - "貝爾不等式"',
    );
    expect(markdown).toContain('updatedAt: "2026-01-03T12:30:00.000Z"');
    expect(markdown).toContain('runId: "run-1"');
    expect(markdown).toContain('# 量子糾纏');
    expect(markdown).toContain('## Related Entries');
    expect(markdown).toContain('- [[量子電腦]]');
    expect(markdown).toContain('- [[貝爾不等式]]');
    expect(markdown).toContain('## Sub-Questions');
    expect(markdown).toContain('## 核心概念');

    expect(markdown).toContain(
      '- ✓ 已查證 — 愛因斯坦稱量子糾纏為「鬼魅般的超距作用」。 _(Gemini)_ — Sources: [Wikipedia](https://zh.wikipedia.org/wiki/量子糾纏)',
    );
    expect(markdown).toContain(
      '- ⚠ 有爭議或不符 — 糾纏可以超光速傳遞訊息。 _(ChatGPT)_ — Sources: [Google AI Mode](https://www.google.com/search?q=quantum+entanglement) — Note: 違反不可通訊定理。',
    );
    expect(markdown).toContain(
      '- ? 查無來源 — 某個未具名實驗室在 2025 年完成測試。',
    );
    expect(markdown).toContain(
      '- ⚠ 有爭議或不符 — 有 Provider 誤稱糾纏可以超光速傳遞訊息。',
    );
    expect(markdown).not.toContain('??Verified');

    expect(markdown).toContain('## Study Guide');
    expect(markdown).toContain('### Analogy\n\n像一雙總是成對出現的手套。');
    expect(markdown).toContain('### Examples\n\n- EPR 悖論\n- 貝爾測試');
    expect(markdown).toContain('#### 1. 量子糾纏能否用來超光速通訊？');
    expect(markdown).toContain('**Correct Answer:** B. 不可以');
    expect(markdown).toContain('**Explanation:** 量子關聯不能用來傳遞古典訊息。');
    expect(markdown).toContain('**Concept Hint:** 不可通訊定理');

    expect(markdown).toContain('## Raw Provider Responses');
    expect(markdown).toContain(
      '<details>\n<summary>ChatGPT · 2026-01-02T00:00:00.000Z</summary>\n\nChatGPT raw answer with [[量子電腦]].\n\n</details>',
    );
    expect(markdown).toContain(
      '<details>\n<summary>Claude · 2026-01-02T00:01:00.000Z</summary>\n\nClaude raw answer.\n\n</details>',
    );
    expect(markdown).toContain(
      '- [qwen] Response timeout (2026-01-02T00:02:00.000Z)',
    );
  });

  it('uses empty YAML arrays for an Entry without tags or links', () => {
    const markdown = serializeEntryToMarkdown(
      makeEntry({
        tags: [],
        links: [],
        claims: [],
        contradictions: [],
        rawResponses: [],
        studyGuide: undefined,
        errorLogs: [],
      }),
    );

    expect(markdown).toContain('tags: []');
    expect(markdown).toContain('links: []');
    expect(markdown).not.toContain('## Related Entries');
    expect(markdown).not.toContain('## Study Guide');
    expect(markdown).toContain('_No raw responses collected yet._');
  });

  it('sanitizes Entry file names for flat folder export', () => {
    expect(
      markdownFileNameForEntry(
        makeEntry({ slug: 'My / Weird:Slug?', title: 'Ignored' }),
      ),
    ).toBe('my-weird-slug.md');
    expect(
      markdownFileNameForEntry(makeEntry({ slug: '   ', title: '???' })),
    ).toBe('untitled-entry.md');
  });
});

describe('ZIP fallback archive', () => {
  it('computes the standard CRC-32 vector', () => {
    const data = new TextEncoder().encode('123456789');
    expect(crc32(data)).toBe(0xcbf43926);
  });

  it('builds a valid STORE-mode archive with UTF-8 file names and contents', () => {
    const markdown = serializeEntryToMarkdown(makeEntry());
    const bytes = buildZipArchive(
      [
        { name: 'quantum-entanglement.md', content: markdown },
        { name: 'second.md', content: 'Second Entry' },
      ],
      new Date(Date.UTC(2026, 0, 3, 12, 0, 0)),
    );

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint16(8, true)).toBe(0);
    const firstNameLength = view.getUint16(26, true);
    const firstContentLength = view.getUint32(18, true);
    const firstName = new TextDecoder().decode(
      bytes.slice(30, 30 + firstNameLength),
    );
    const firstContent = new TextDecoder().decode(
      bytes.slice(30 + firstNameLength, 30 + firstNameLength + firstContentLength),
    );
    expect(firstName).toBe('quantum-entanglement.md');
    expect(firstContent).toBe(markdown);

    // End-of-central-directory record is last and reports two files.
    const eocdOffset = bytes.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);
  });
});

describe('directory writing and auto-sync', () => {
  it('writes flat Entry markdown files to a directory handle', async () => {
    const directory = new MemoryDirectory();
    const first = makeEntry();
    const second = makeEntry({
      id: 'entry-2',
      title: '貝爾不等式',
      slug: 'bell-inequality',
    });

    const count = await writeEntriesToDirectoryHandle(
      [first, second],
      directory,
    );

    expect(count).toBe(2);
    expect(directory.files.get('quantum-entanglement.md')).toBe(
      serializeEntryToMarkdown(first),
    );
    expect(directory.files.get('bell-inequality.md')).toBe(
      serializeEntryToMarkdown(second),
    );
  });

  it('respects query/request permission for directory handles', async () => {
    const granted = new MemoryDirectory('Notes', 'granted');
    const prompt = new MemoryDirectory('Notes', 'prompt');
    const denied = new MemoryDirectory('Notes', 'denied');

    expect(await ensureDirectoryWritable(granted)).toBe(true);
    expect(await ensureDirectoryWritable(prompt, { request: false })).toBe(
      false,
    );
    expect(await ensureDirectoryWritable(prompt, { request: true })).toBe(
      true,
    );
    expect(await ensureDirectoryWritable(denied, { request: true })).toBe(
      false,
    );
  });

  it('auto-syncs only when enabled, granted, and a folder is chosen', async () => {
    const directory = new MemoryDirectory('Notes', 'granted');
    const writeEntry = vi.fn(async () => {});
    const entry = makeEntry();

    expect(
      await autoSyncEntryIfEnabled(entry, {
        getSettings: async () => ({ autoSyncMarkdown: false }),
        getDirectoryHandle: async () => directory,
        writeEntry,
      }),
    ).toBe(false);
    expect(writeEntry).not.toHaveBeenCalled();

    expect(
      await autoSyncEntryIfEnabled(entry, {
        getSettings: async () => ({ autoSyncMarkdown: true }),
        getDirectoryHandle: async () => null,
        writeEntry,
      }),
    ).toBe(false);
    expect(writeEntry).not.toHaveBeenCalled();

    const deniedDirectory = new MemoryDirectory('Notes', 'denied');
    expect(
      await autoSyncEntryIfEnabled(entry, {
        getSettings: async () => ({ autoSyncMarkdown: true }),
        getDirectoryHandle: async () => deniedDirectory,
        writeEntry,
      }),
    ).toBe(false);
    expect(writeEntry).not.toHaveBeenCalled();

    // Uses the real directory writer when no test double is supplied.
    expect(
      await autoSyncEntryIfEnabled(entry, {
        getSettings: async () => ({ autoSyncMarkdown: true }),
        getDirectoryHandle: async () => directory,
      }),
    ).toBe(true);
    expect(directory.files.get('quantum-entanglement.md')).toBe(
      serializeEntryToMarkdown(entry),
    );
  });

  it('writes a single Entry with the expected file name', async () => {
    const directory = new MemoryDirectory();
    const entry = makeEntry();
    await writeEntryToDirectoryHandle(entry, directory);
    expect(Array.from(directory.files.keys())).toEqual([
      'quantum-entanglement.md',
    ]);
    expect(directory.files.get('quantum-entanglement.md')).toContain(
      '## Verification',
    );
  });
});

describe('one-click export with folder or ZIP fallback', () => {
  it('returns empty without picking or downloading when there are no Entries', async () => {
    const pickDirectory = vi.fn();
    const downloadZip = vi.fn();
    const result = await exportEntriesToMarkdown([], {
      pickDirectory,
      downloadZip,
    });
    expect(result).toEqual({ mode: 'empty' });
    expect(pickDirectory).not.toHaveBeenCalled();
    expect(downloadZip).not.toHaveBeenCalled();
  });

  it('writes all Entries into the picked folder and remembers the handle', async () => {
    const directory = new MemoryDirectory('Obsidian Notes', 'granted');
    const saveHandle = vi.fn(async () => {});
    const downloadZip = vi.fn();
    const entries = [
      makeEntry(),
      makeEntry({ id: 'entry-2', title: '貝爾不等式', slug: 'bell-inequality' }),
    ];

    const result = await exportEntriesToMarkdown(entries, {
      pickDirectory: async () => ({ status: 'picked', handle: directory }),
      saveHandle,
      downloadZip,
    });

    expect(result).toEqual({
      mode: 'directory',
      folderName: 'Obsidian Notes',
      count: 2,
    });
    expect(saveHandle).toHaveBeenCalledWith(directory);
    expect(downloadZip).not.toHaveBeenCalled();
    expect(Array.from(directory.files.keys()).sort()).toEqual([
      'bell-inequality.md',
      'quantum-entanglement.md',
    ]);
  });

  it('does not download a ZIP when the user cancels the folder picker', async () => {
    const downloadZip = vi.fn();
    const result = await exportEntriesToMarkdown([makeEntry()], {
      pickDirectory: async () => ({ status: 'cancelled' }),
      downloadZip,
    });
    expect(result).toEqual({ mode: 'cancelled' });
    expect(downloadZip).not.toHaveBeenCalled();
  });

  it('falls back to a downloadable ZIP when the picker is unsupported', async () => {
    const downloadZip = vi.fn();
    let capturedBytes: Uint8Array | null = null;
    let capturedName = '';
    const result = await exportEntriesToMarkdown([makeEntry()], {
      pickDirectory: async () => ({ status: 'unsupported' }),
      downloadZip: (bytes, name) => {
        capturedBytes = bytes;
        capturedName = name;
        downloadZip(bytes, name);
      },
      now: () => new Date(Date.UTC(2026, 0, 3, 12, 0, 0)),
    });

    expect(result).toEqual({
      mode: 'zip',
      fileName: 'ai-wiki-tutor-markdown-2026-01-03T12-00-00-000Z.zip',
      count: 1,
    });
    expect(downloadZip).toHaveBeenCalledTimes(1);
    expect(capturedName).toBe(result.mode === 'zip' ? result.fileName : '');
    expect(capturedBytes).not.toBeNull();
    expect(new DataView(capturedBytes!.buffer).getUint32(0, true)).toBe(
      0x04034b50,
    );
    expect(new TextDecoder().decode(capturedBytes!)).toContain(
      'quantum-entanglement.md',
    );
  });

  it('falls back to ZIP when write permission to the picked folder is denied', async () => {
    const directory = new MemoryDirectory('Notes', 'denied');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const downloadZip = vi.fn();
    const deps: MarkdownExportDeps = {
      pickDirectory: async () => ({ status: 'picked', handle: directory }),
      downloadZip,
      now: () => new Date(Date.UTC(2026, 0, 3, 12, 0, 0)),
    };

    const result = await exportEntriesToMarkdown([makeEntry()], deps);

    expect(result.mode).toBe('zip');
    expect(directory.files.size).toBe(0);
    expect(downloadZip).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
