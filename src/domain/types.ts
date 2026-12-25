export type ProviderId =
  | 'chatgpt'
  | 'claude'
  | 'gemini'
  | 'deepseek'
  | 'qwen';

export const ALL_PROVIDER_IDS: readonly ProviderId[] = [
  'chatgpt',
  'claude',
  'gemini',
  'deepseek',
  'qwen',
] as const;

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
};

export type FactCheckSourceId = 'wikipedia' | 'google_ai_mode';

export type OutputLanguage = 'zh-TW' | 'en';

export type TabMode = 'temp_background' | 'reuse_existing';

export type FloatingIconMode = 'selection_only' | 'always_on' | 'off';

export type VerificationStatus = 'verified' | 'disputed' | 'unverified';

export interface EntrySection {
  heading: string;
  content: string;
}

export interface ClaimSource {
  source: FactCheckSourceId | 'unknown';
  title: string;
  url: string;
  snippet?: string;
}

export interface GroundingArticle {
  language: 'zh' | 'en';
  title: string;
  summary: string;
  url: string;
}

export interface VerificationClaim {
  id: string;
  claim: string;
  status: VerificationStatus;
  sources: ClaimSource[];
  note?: string;
  providerId?: ProviderId;
}

export interface RawProviderResponse {
  providerId: ProviderId;
  content: string;
  collectedAt: number;
}

export interface QuizItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  conceptHint?: string;
}

export interface StudyGuide {
  analogy: string;
  formalConcept: string;
  examples: string[];
  quizzes: QuizItem[];
}

export type ErrorTarget = ProviderId | FactCheckSourceId | 'collector';

export interface ErrorLogEntry {
  target: ErrorTarget;
  reason: string;
  timestamp: number;
}

export interface Entry {
  id: string;
  title: string;
  slug: string;
  tags: string[];
  summary: string;
  activeLead?: ProviderId;
  subQuestions: string[];
  sections: EntrySection[];
  links: string[];
  consensus: string;
  differences: string;
  contradictions: string[];
  /** Verification results aligned with `contradictions` by claim text. */
  contradictionVerifications?: VerificationClaim[];
  claims: VerificationClaim[];
  /** Wikipedia baseline grounding captured before Decomposition. */
  grounding?: GroundingArticle;
  rawResponses: RawProviderResponse[];
  studyGuide?: StudyGuide;
  errorLogs: ErrorLogEntry[];
  updatedAt: number;
  latestRunId: string;
}

export interface EntrySnapshot {
  id: string;
  entryId: string;
  previousTitle: string;
  markdownSnapshot: string;
  archivedAt: number;
}

export type ExpansionRunStatus =
  | 'pending'
  | 'grounding'
  | 'decomposing'
  | 'fanning_out'
  | 'synthesizing'
  | 'verifying'
  | 'completed'
  | 'failed';

export interface ExpansionRun {
  id: string;
  seedInput: string;
  useDecomposition: boolean;
  outputLanguage: OutputLanguage;
  activeLead?: ProviderId;
  status: ExpansionRunStatus;
  entryId?: string;
  errorLogs: ErrorLogEntry[];
  startedAt: number;
  completedAt?: number;
}

export interface Flashcard {
  id: string;
  entryId: string;
  front: string;
  back: string;
  dueAt: number;
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
}

export interface QuizAttempt {
  id: string;
  entryId: string;
  quizId: string;
  selectedIndex: number;
  isCorrect: boolean;
  attemptedAt: number;
}

export interface SocraticMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface SocraticSession {
  id: string;
  entryId: string;
  providerId?: ProviderId;
  messages: SocraticMessage[];
  takeaways?: string;
  startedAt: number;
  updatedAt: number;
  discarded?: boolean;
}

export interface Settings {
  enabledProviders: ProviderId[];
  leadPriority: ProviderId[];
  useDecomposition: boolean;
  outputLanguage: OutputLanguage;
  providerTimeoutMs: number;
  tabMode: TabMode;
  floatingIconMode: FloatingIconMode;
  autoSyncMarkdown: boolean;
  wikiLanguages: ('zh' | 'en')[];
}

export const DEFAULT_SETTINGS: Settings = {
  enabledProviders: ['qwen', 'chatgpt', 'gemini', 'claude', 'deepseek'],
  leadPriority: ['qwen', 'chatgpt', 'gemini', 'claude', 'deepseek'],
  useDecomposition: true,
  outputLanguage: 'zh-TW',
  providerTimeoutMs: 90_000,
  tabMode: 'temp_background',
  floatingIconMode: 'selection_only',
  autoSyncMarkdown: false,
  wikiLanguages: ['zh', 'en'],
};

export type RuntimeMessage =
  | {
      type: 'SUBMIT_SEED_INPUT';
      payload: {
        seedInput: string;
        useDecomposition: boolean;
        outputLanguage: OutputLanguage;
      };
    }
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; payload: Partial<Settings> }
  | { type: 'ENTRY_SAVED'; payload: { entryId: string } }
  | {
      type: 'EXPANSION_PHASE';
      payload: {
        runId: string;
        phase:
          | 'idle'
          | 'grounding'
          | 'decomposing'
          | 'collecting'
          | 'synthesizing'
          | 'verifying'
          | 'study_guide'
          | 'done';
        detail?: string;
      };
    }
  | {
      type: 'EXPANSION_COMPLETED';
      payload: { runId: string; entryId: string };
    }
  | {
      type: 'EXPANSION_FAILED';
      payload: { runId: string; error: string };
    };

export type SubmitSeedInputResponse = {
  ok: true;
  runId: string;
  entryId?: string;
};

export type SettingsResponse = {
  ok: true;
  settings: Settings;
};
