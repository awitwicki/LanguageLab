import { formatShortWait, formatWait } from '../lib/format'

export type UserRole = 'user' | 'admin'

export interface CurrentUser {
  id: number
  telegramUserId: number
  displayName: string
  username: string | null
  photoUrl: string | null
  role: UserRole
  /** The learner's language code; null until they pick one on first sign-in. */
  language: string | null
  /** From Telegram's language_code, only while language is null — preselects the picker. */
  suggestedLanguage: string | null
  /** Word count last chosen for an irregular-verbs round; null until they've started one. */
  verbsWordCount: number | null
  /** The CEFR level Grammar aims for, "A1"…"B2"; A1 until they pick one. */
  grammarGoal: string
  /** IANA zone the daily streak counts days in; null until the browser has reported one. */
  timeZone: string | null
}

/** One entry of the server's language catalog. */
export interface Language {
  code: string
  englishName: string
  nativeName: string
}

/** The admin list's row: the account, without the learner-language, verbs-drill and grammar fields /me carries. */
export interface AdminUser
  extends Omit<CurrentUser, 'language' | 'suggestedLanguage' | 'verbsWordCount' | 'grammarGoal' | 'timeZone'> {
  isBanned: boolean
  createdAt: string
  lastLoginAt: string | null
}

/** One page of the admin list; total counts the whole filtered list, page is 1-based. */
export interface AdminUserPage {
  items: AdminUser[]
  total: number
  page: number
  pageSize: number
}

/** What a Mini App sign-in came back with. 'failed' covers a stale or bad launch and any server error. */
export type WebAppLogin = { status: 'signed-in'; user: CurrentUser } | { status: 'banned' } | { status: 'failed' }

export interface DictionaryListItem {
  id: number
  name: string
  wordsCount: number
  hasChapters: boolean
  sortedCount: number
  /** The user's own "My words" list — pinned in the sidebar, never among the books. */
  isPersonal: boolean
}

/** How a scope's words are spread across the Leitner boxes. boxes: index 0 = box 1, unlearned only; learned ones are in learned. */
export interface LearningProgress {
  notStarted: number
  boxes: number[]
  learned: number
  total: number
}

export interface ChapterView {
  id: number
  order: number
  title: string
  wordsCount: number
  sortedCount: number
  learnableCount: number
  learning: LearningProgress
  /** Words in progress whose Leitner due date has passed — what a chapter "Review" would take. */
  dueCount: number
  /** When the next in-progress word comes due, or null when none is waiting. ISO 8601. */
  nextDueAt: string | null
  /** The caller's own star — listed on the home screen and at the top of the book page. */
  isStarred: boolean
}

/** One row of the home screen's starred list: the chapter plus the book it belongs to. */
export interface StarredChapter {
  dictionaryId: number
  dictionaryName: string
  chapter: ChapterView
}

export interface TopWord {
  wordPairId: number
  word: string
  frequency: number
}

export type PublicationStatus = 'private' | 'pending' | 'published' | 'rejected'

export interface TranslationProgress {
  done: number
  total: number
}

export interface DictionaryDetail {
  id: number
  name: string
  wordsCount: number
  sortedCount: number
  learnableCount: number
  dueCount: number
  learning: LearningProgress
  chapters: ChapterView[]
  topWords: TopWord[]
  status: PublicationStatus
  translation: TranslationProgress | null
}

/** A row in the admin's moderation queue — a dictionary its owner offered for publication. */
export interface PendingDictionary {
  id: number
  name: string
  ownerId: number | null
  ownerName: string
  wordsCount: number
  status: PublicationStatus
  topWords: string[]
}

export interface PendingDictionaryPage {
  items: PendingDictionary[]
  total: number
  page: number
  pageSize: number
}

/** 'rateLimited' reaches the client only in the reader's word panel; GET /api/translate answers it with a 429. */
export type TranslationSource = 'dictionary' | 'llm' | 'none' | 'rateLimited'

export interface TranslationLookup {
  word: string
  translation: string | null
  source: TranslationSource
}

/**
 * The shelf a word sits on, for the word panel's buttons. The highlights know only three states
 * (GET /api/reader/word-statuses) — an ignored word is not marked, the same as a known one — but
 * the panel has to show which button the learner pressed, so it tells the two apart.
 */
export type ReaderWordShelf = 'new' | 'learning' | 'known' | 'ignored'

/** The server's record of a book read in the reader — the file itself stays on the device. */
export interface ReaderBookDto {
  fileHash: string
  title: string
  author: string
  chaptersCount: number
  chapterIndex: number
  paragraphIndex: number
  sentenceIndex: number
  /** 0..1 over the whole book. */
  progress: number
  /** ISO 8601. */
  updatedAt: string
  /** A visible dictionary imported from the same file. */
  dictionaryId: number | null
}

export interface ReaderCapabilities {
  sentenceTranslation: boolean
  importRetryAfterSeconds: number | null
}

export interface WordStatusesDto {
  learning: string[]
  known: string[]
}

/** Where "Add to training" sends a word: this book's dictionary, or "My words". */
export type LearnTarget = 'book' | 'personal'

export interface ReaderWord {
  lemma: string
  translation: string | null
  source: TranslationSource
  shelf: ReaderWordShelf
  /** Whether tapping the marked button undoes it: off for a new word and for one in training. */
  canReset: boolean
  learnTarget: LearnTarget
  /** Set only when source is 'rateLimited': seconds until a lookup may reach the translator again. */
  retryAfterSeconds: number | null
}

export type SentenceTranslationResult =
  | { status: 'ok'; translation: string }
  | { status: 'limit'; retryAfterSeconds: number | null }
  | { status: 'quota' }
  | { status: 'tooLong' }
  | { status: 'failed' }

/** box is null until the word's first exercise; 1..5 while learning; isLearned once graduated. */
export interface PersonalWord {
  wordPairId: number
  word: string
  translation: string
  box: number | null
  isLearned: boolean
}

export interface PersonalDictionary {
  id: number
  name: string
  wordsCount: number
  learnableCount: number
  dueCount: number
  learning: LearningProgress
  words: PersonalWord[]
}

export interface BulkWordEntry {
  word: string
  translation: string
}

/** word/translation echo the normalized input, for rendering a per-line result list. */
export interface BulkWordOutcome {
  word: string
  translation: string
  added: boolean
  error: string | null
}

export interface ImportResult {
  dictionaryId: number
  totalWords: number
  newWords: number
  reusedWords: number
  droppedWords: number
  translationQueued: boolean
}

export interface QueueWord {
  wordPairId: number
  word: string
  translation: string
  frequency: number
}

export interface SortingQueue {
  words: QueueWord[]
  total: number
  sorted: number
  remaining: number
}

export type SortStatus = 'known' | 'unknown' | 'excluded'

/** A row of the shelf admin panel. status is null for a word that has never been sorted. */
export interface ShelfWord {
  wordPairId: number
  word: string
  translation: string
  status: SortStatus | null
}

export interface ShelfWordPage {
  items: ShelfWord[]
  total: number
  page: number
  pageSize: number
}

export interface UndoResult {
  wordPairId: number
  word: string
  translation: string
  previousStatus: SortStatus
}

export interface RecentWord {
  wordPairId: number
  word: string
}

export interface RecentWords {
  known: RecentWord[]
  unknown: RecentWord[]
}

export type TrainingMode = 'newBatch' | 'review' | 'streak'

/** Where the user was working: a whole book, or one of its chapters. */
export interface SortingScope {
  dictionaryId: number
  chapterId: number | null
}

/**
 * The chapter half of a recent scope — enough for a label and a way back, not the standing
 * a `ChapterView` carries. `chapterLabel` reads both.
 */
export interface ScopeChapter {
  id: number
  order: number
  title: string
}

/** A finished session the home screen offers to repeat. A null dictionary was a review across every book. */
export interface RecentExercise {
  trainingId: number
  mode: TrainingMode
  /** ISO 8601. */
  finishedAt: string
  dictionaryId: number | null
  dictionaryName: string | null
  /** null — the whole book, or no book at all. */
  chapter: ScopeChapter | null
  correct: number
  total: number
}

/** A scope the user was sorting and has not finished. */
export interface RecentSorting {
  dictionaryId: number
  dictionaryName: string
  /** null — the whole book. */
  chapter: ScopeChapter | null
  /** ISO 8601. */
  lastSortedAt: string
  total: number
  sorted: number
}

export interface RecentActivity {
  exercises: RecentExercise[]
  sorting: RecentSorting[]
}

export type QuestionDirection = 'enToNative' | 'nativeToEn'

export interface BatchWord {
  wordPairId: number
  word: string
  translation: string
}

/** 'none' — before the subscription began; 'open' — can still be completed. */
export type StreakDayStatus = 'none' | 'done' | 'paused' | 'missed' | 'open'

export interface Streak {
  subscribed: boolean
  currentRun: number
  bestRun: number
  /** Set only while a missed yesterday can still be made up. */
  yesterdayOpenUntilUtc: string | null
  /** Oldest first, ending with the learner's today; day is yyyy-MM-dd. */
  days: { day: string; status: StreakDayStatus }[]
  wordsAvailable: boolean
  verbsAvailable: boolean
}

export interface TrainingStarted {
  trainingId: number
  mode: TrainingMode
  words: BatchWord[]
  totalQuestions: number
}

export interface BatchCandidate {
  wordPairId: number
  word: string
  translation: string
  /** Frequency in the scope being trained: per chapter or per book. */
  frequency: number
}

export interface BatchPreview {
  learning: LearningProgress
  learnableCount: number
  candidates: BatchCandidate[]
}

export interface QuestionOption {
  wordPairId: number
  label: string
}

export interface QuestionDto {
  id: number
  wordPairId: number
  direction: QuestionDirection
  prompt: string
  options: QuestionOption[]
}

export interface NextQuestion {
  question: QuestionDto | null
  answered: number
  total: number
}

export interface AnswerResult {
  isCorrect: boolean
  correctWordPairId: number
  word: string
  translation: string
}

export interface WordResult {
  word: string
  translation: string
  correct: number
  total: number
  box: number
  dueAt: string | null
  isLearned: boolean
}

export interface TrainingSummary {
  correct: number
  total: number
  ratio: number
  passed: boolean
  words: WordResult[]
}

/** The user's Leitner standing across every book. boxCounts: index 0 = box 1, words in progress only. */
export interface TrainingStats {
  boxCounts: number[]
  learned: number
  /** Sorting shelves, global across books: "know" / "don't know" / excluded. */
  known: number
  unknown: number
  excluded: number
  due: number
  correct: number
  wrong: number
}

/** Which of the three forms a card shows. */
export type PromptForm = 'v1' | 'v2' | 'v3'

/** How a card was drawn: the stage's five-word window, or a weighted random run. */
export type DrillMode = 'batch' | 'free'

/** What a free run draws from. */
export type DrillScope = 'stage' | 'cumulative' | 'all'

/** One fill-the-blank card: the sentence around the blank, the options, and the right one. */
export interface VerbExercise {
  form: PromptForm
  before: string
  after: string
  options: string[]
  answer: string
}

/** A verb as a session hands it over: everything to draw its cards, plus the learner's standing. */
export interface SessionVerb {
  v1: string
  v2: string
  v3: string
  translation: string
  group: number
  note: string | null
  /** Each form's exercises, own sentence first; a form's showings walk them in order. */
  exercises: VerbExercise[]
  /** The three forms in this verb's own order; each showing takes the next one. */
  formOrder: PromptForm[]
  mastery: number
  streak: number
  answers: number
}

/** One picked card on its way to the server, which judges `chosen` itself. */
export interface VerbAnswerToPost {
  verb: string
  promptForm: PromptForm
  chosen: string
  responseMs: number
  mode: DrillMode
  group?: number
}

/** One card of a free run's queue; `verb` is the `v1` its data is listed under. */
export interface SessionCard {
  verb: string
  promptForm: PromptForm
}

/** A whole session: the verbs in play, and the play order of a free run. */
export interface VerbSession {
  mode: DrillMode
  verbs: SessionVerb[]
  /** Null for ordinary training, where the browser builds the order itself. */
  queue: SessionCard[] | null
  scope: { passed: number; total: number }
}

/** One row of a stage's table. `passed` is four right picks in a row. */
export interface VerbRow {
  v1: string
  v2: string
  v3: string
  translation: string
  group: number
  mastery: number
  streak: number
  passed: boolean
  answers: number
}

export interface VerbStage {
  group: number
  title: string
  total: number
  passed: number
  mastery: number
}

/** One pick-the-form exercise; `sentence` holds one `___`. */
export interface GrammarExercise {
  sentence: string
  options: string[]
  answer: string
  /** One line shown after a wrong pick. */
  why: string
}

/**
 * A grammar topic from the syllabus; [brackets] in `explanation` and `examples` mark what is shown
 * in bold. A `planned` topic is not written yet: its three lists are empty.
 */
export interface GrammarTopic {
  key: string
  section: string
  level: string
  title: string
  planned: boolean
  explanation: string[]
  examples: string[]
  exercises: GrammarExercise[]
}

export interface VerbsProgress {
  learnedPercent: number
  stages: VerbStage[]
  verbs: VerbRow[]
}

export interface VerbAnswerResult {
  verb: string
  mastery: number
  streak: number
  passed: boolean
}

export interface DrillQuery {
  mode: DrillMode
  group?: number
  scope?: DrillScope
}

export type PronunciationState = 'new' | 'learning' | 'mastered'
export type PronunciationFamilyStatus = 'available' | 'done'
export type PronunciationOutcome = 'correct' | 'wrong'
export type Accent = 'us' | 'uk'

export interface PronunciationWordDto {
  word: string
  ipa: string
  audioUs: string
  audioUk: string
  state: PronunciationState
  streak: number
}

export interface PronunciationFamilyOverview {
  key: string
  title: string
  targetSounds: string[]
  total: number
  mastered: number
  status: PronunciationFamilyStatus
}

export interface PronunciationProgress {
  families: PronunciationFamilyOverview[]
}

export interface PronunciationFamily {
  key: string
  title: string
  targetSounds: string[]
  words: PronunciationWordDto[]
}

export interface PronunciationNextWord {
  word: PronunciationWordDto | null
}

export interface IpaEntry {
  symbol: string
  name: string
  hint: string
  group: string
  inEnglish: boolean
  exampleWord: string | null
  exampleLanguage: string | null
  exampleIpa: string | null
  /** The sound on its own; null when no recording of it was found. */
  soundAudio: string | null
  /** The example word said in full; null when no recording was found. */
  wordAudio: string | null
  /** The trainer family that drills this sound, when one does. */
  familyKey: string | null
  /** Other spellings the same sound is written with — what search also matches on. */
  aliases: string[]
}

export interface IpaSection {
  key: string
  title: string
  note: string
  entries: IpaEntry[]
}

export interface IpaAlphabet {
  sections: IpaSection[]
}

export interface PronunciationAttemptResult {
  outcome: PronunciationOutcome
  score: number
  state: PronunciationState
  streak: number
  familyDone: boolean
}

let unauthorizedHandler: () => void = () => {}

/**
 * Called when any request finds the session gone — banned, signed out elsewhere, expired.
 * `getMe` deliberately does not go through `request`, so the signed-out probe at boot never
 * fires this.
 */
export function setUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler
}

/** A Retry-After header in seconds, or null when it is missing or not a number. */
function retryAfterSeconds(header: string | null): number | null {
  const seconds = header === null ? Number.NaN : Number(header)

  return Number.isFinite(seconds) ? seconds : null
}

// Guarded actions answer 409 with { message }: the reason is written for the user, so show
// it instead of the status code.
async function errorMessage(response: Response, method: string, path: string) {
  if (response.status === 429) {
    const seconds = retryAfterSeconds(response.headers.get('Retry-After'))

    return seconds === null
      ? 'Too many requests. Try again later.'
      : `Too many requests. Try again in ${formatShortWait(seconds)}.`
  }

  try {
    const body = (await response.json()) as { message?: string }

    if (body?.message) {
      return body.message
    }
  } catch {
    // Not a JSON body — fall through to the generic message.
  }

  return `${method} ${path} → ${response.status}`
}

async function request<T>(path: string, init?: RequestInit): Promise<T | null> {
  const response = await fetch(path, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  })

  if (!response.ok) {
    if (response.status === 401) {
      unauthorizedHandler()
    }

    throw new Error(await errorMessage(response, init?.method ?? 'GET', path))
  }

  if (response.status === 204) {
    return null
  }

  return (await response.json()) as T
}

export type UploadProgress = (sent: number, total: number) => void

/**
 * A POST with upload progress. fetch cannot report bytes sent, and a book is a megabyte or
 * two that a phone on mobile data pushes slowly enough for a bare "Uploading…" to look stuck
 * — so this one request goes over XMLHttpRequest. Failures are named: the server's own message
 * when it sends one, the Retry-After header's exact wait on a 429, a size hint for a 413 (the
 * proxy in front of the API refuses big bodies, not the API), and a dropped connection instead
 * of silence.
 */
function uploadForm<T>(path: string, form: FormData, onProgress?: UploadProgress): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest()

    xhr.open('POST', path)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(event.loaded, event.total)
      }
    }

    xhr.onerror = () =>
      reject(new Error('The connection dropped while uploading. Check the network and try again.'))

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T)
        } catch {
          reject(new Error(`POST ${path} → ${xhr.status}, unreadable response`))
        }

        return
      }

      if (xhr.status === 401) {
        unauthorizedHandler()
      }

      reject(new Error(uploadErrorMessage(xhr.status, xhr.responseText, path, xhr.getResponseHeader('Retry-After'))))
    }

    xhr.send(form)
  })
}

function uploadErrorMessage(status: number, body: string, path: string, retryAfterHeader: string | null): string {
  if (status === 429) {
    const seconds = retryAfterSeconds(retryAfterHeader)

    return seconds === null
      ? 'You already imported a book today. Try again later.'
      : `You already imported a book today. Try again in ${formatWait(seconds)}.`
  }

  try {
    const parsed = JSON.parse(body) as { message?: string }

    if (parsed?.message) {
      return parsed.message
    }
  } catch {
    // Not a JSON body — a proxy error page, most likely.
  }

  if (status === 413) {
    return 'The server refused the upload as too large (HTTP 413). Try a book with fewer chapters, or a lower chapter level.'
  }

  return `POST ${path} → ${status}`
}

export const api = {
  listDictionaries: () => request<DictionaryListItem[]>('/api/dictionaries') as Promise<DictionaryListItem[]>,

  getDictionary: (id: number) =>
    request<DictionaryDetail>(`/api/dictionaries/${id}`) as Promise<DictionaryDetail>,

  // Read-only: unlike getDictionary, this never re-enqueues, so the dictionary screen's poll
  // uses this instead of getDictionary (final review, finding 1).
  getTranslationProgress: (id: number) =>
    request<TranslationProgress | null>(`/api/dictionaries/${id}/translation`) as Promise<TranslationProgress | null>,

  deleteDictionary: (id: number) => request<null>(`/api/dictionaries/${id}`, { method: 'DELETE' }),

  /** The owner offers a private (or rejected) dictionary for publication; it becomes pending. */
  requestPublication: (id: number) =>
    request<null>(`/api/dictionaries/${id}/publication`, { method: 'POST' }),

  /** The owner takes back a pending offer; it becomes private again. */
  withdrawPublication: (id: number) =>
    request<null>(`/api/dictionaries/${id}/publication`, { method: 'DELETE' }),

  translate: (word: string) =>
    request<TranslationLookup>(`/api/translate?${new URLSearchParams({ word })}`) as Promise<TranslationLookup>,

  readerCapabilities: () => request<ReaderCapabilities>('/api/reader/capabilities') as Promise<ReaderCapabilities>,

  listReaderBooks: () => request<ReaderBookDto[]>('/api/reader/books') as Promise<ReaderBookDto[]>,

  registerReaderBook: (hash: string, book: { title: string; author: string; chaptersCount: number }) =>
    request<ReaderBookDto>(`/api/reader/books/${hash}`, {
      method: 'PUT',
      body: JSON.stringify(book),
    }) as Promise<ReaderBookDto>,

  saveReaderPosition: (
    hash: string,
    position: {
      chapterIndex: number
      paragraphIndex: number
      sentenceIndex: number
      progress: number
      clientUpdatedAt: string
    },
  ) => request<null>(`/api/reader/books/${hash}/position`, { method: 'PUT', body: JSON.stringify(position) }),

  removeReaderBook: (hash: string) => request<null>(`/api/reader/books/${hash}`, { method: 'DELETE' }),

  getWordStatuses: () => request<WordStatusesDto>('/api/reader/word-statuses') as Promise<WordStatusesDto>,

  /** dictionaryId: the dictionary of the book being read — it decides where Add to training goes. */
  getReaderWord: (lemma: string, dictionaryId: number | null = null) =>
    request<ReaderWord>(
      `/api/reader/words/${encodeURIComponent(lemma)}${
        dictionaryId === null ? '' : `?${new URLSearchParams({ dictionaryId: String(dictionaryId) })}`
      }`,
    ) as Promise<ReaderWord>,

  // 400 carries { message } ("Type a translation first.").
  learnWord: (lemma: string, translation?: string, dictionaryId: number | null = null) =>
    request<null>(`/api/reader/words/${encodeURIComponent(lemma)}/learn`, {
      method: 'POST',
      body: JSON.stringify({ translation: translation ?? null, dictionaryId }),
    }),

  knowWord: (lemma: string) =>
    request<null>(`/api/reader/words/${encodeURIComponent(lemma)}/known`, { method: 'POST' }),

  /** The "exclude" shelf: a name or another non-word the reader should stop highlighting. */
  ignoreWord: (lemma: string) =>
    request<null>(`/api/reader/words/${encodeURIComponent(lemma)}/ignore`, { method: 'POST' }),

  // 409 carries { message }: the word gained a Leitner row since the panel loaded it.
  resetWord: (lemma: string) =>
    request<null>(`/api/reader/words/${encodeURIComponent(lemma)}/shelf`, { method: 'DELETE' }),

  /** Never throws: the reader shows each outcome under the sentence. */
  translateSentence: async (text: string): Promise<SentenceTranslationResult> => {
    let response: Response

    try {
      response = await fetch('/api/translate/sentence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    } catch {
      return { status: 'failed' }
    }

    if (response.ok) {
      try {
        const body = (await response.json()) as { translation: string }
        return { status: 'ok', translation: body.translation }
      } catch {
        return { status: 'failed' }
      }
    }

    if (response.status === 401) {
      unauthorizedHandler()
    }

    if (response.status === 429) {
      return { status: 'limit', retryAfterSeconds: retryAfterSeconds(response.headers.get('Retry-After')) }
    }

    if (response.status === 413) {
      return { status: 'tooLong' }
    }

    return response.status === 503 ? { status: 'quota' } : { status: 'failed' }
  },

  getPersonalDictionary: () =>
    request<PersonalDictionary>('/api/dictionaries/personal') as Promise<PersonalDictionary>,

  // 409 (already there) and 400 (unusable input) carry { message }; request() surfaces it as the Error text.
  addPersonalWord: (word: string, translation: string) =>
    request<PersonalWord>('/api/dictionaries/personal/words', {
      method: 'POST',
      body: JSON.stringify({ word, translation }),
    }) as Promise<PersonalWord>,

  /** Corrects the meaning only; the word, its shelf and its progress stay as they are. */
  updatePersonalWordTranslation: (wordPairId: number, translation: string) =>
    request<PersonalWord>(`/api/dictionaries/personal/words/${wordPairId}`, {
      method: 'PUT',
      body: JSON.stringify({ translation }),
    }) as Promise<PersonalWord>,

  removePersonalWord: (wordPairId: number) =>
    request<null>(`/api/dictionaries/personal/words/${wordPairId}`, { method: 'DELETE' }),

  importPersonalWords: (words: BulkWordEntry[]) =>
    request<BulkWordOutcome[]>('/api/dictionaries/personal/words/import', {
      method: 'POST',
      body: JSON.stringify({ words }),
    }) as Promise<BulkWordOutcome[]>,

  /** onUploadProgress gets the bytes sent so far and the body size, as the browser pushes the book out. */
  importDictionary: (
    file: File,
    options: { chapterMode?: number; requestPublication: boolean },
    onUploadProgress?: UploadProgress,
  ) => {
    const form = new FormData()

    form.append('file', file)

    if (options.chapterMode !== undefined) {
      form.append('chapterMode', String(options.chapterMode))
    }

    form.append('requestPublication', String(options.requestPublication))

    return uploadForm<ImportResult>('/api/dictionaries/import', form, onUploadProgress)
  },

  getQueue: (dictionaryId: number, chapterIds: number[] | null, take = 50) => {
    const params = new URLSearchParams({ dictionaryId: String(dictionaryId), take: String(take) })

    if (chapterIds && chapterIds.length > 0) {
      params.set('chapterIds', chapterIds.join(','))
    }

    return request<SortingQueue>(`/api/sorting/queue?${params}`) as Promise<SortingQueue>
  },

  // scope — where the user was sorting, so the home screen can offer a way back into it.
  // The mark itself does not need it; a missing scope just leaves no trace behind.
  mark: (wordPairId: number, status: SortStatus, scope: SortingScope | null = null) =>
    request<null>('/api/sorting/mark', {
      method: 'POST',
      body: JSON.stringify({
        wordPairId,
        status,
        dictionaryId: scope?.dictionaryId ?? null,
        chapterId: scope?.chapterId ?? null,
      }),
    }),

  undo: () => request<UndoResult>('/api/sorting/undo', { method: 'POST' }),

  getRecent: (take = 10) =>
    request<RecentWords>(`/api/sorting/recent?take=${take}`) as Promise<RecentWords>,

  // 204 (no words / nothing due / no mistakes) arrives as null — a state, not an error.
  // wordPairIds — "you train what the preview showed"; without them the server takes the same frequency top.
  startNewBatch: (dictionaryId: number, chapterIds: number[] | null, batchSize: number, wordPairIds: number[] | null = null) =>
    request<TrainingStarted>('/api/training/new-batch', {
      method: 'POST',
      body: JSON.stringify({
        dictionaryId,
        chapterIds: chapterIds && chapterIds.length > 0 ? chapterIds : null,
        batchSize,
        wordPairIds: wordPairIds && wordPairIds.length > 0 ? wordPairIds : null,
      }),
    }),

  previewBatch: (dictionaryId: number, chapterIds: number[] | null, take: number) => {
    const params = new URLSearchParams({ dictionaryId: String(dictionaryId), take: String(take) })

    if (chapterIds && chapterIds.length > 0) {
      params.set('chapterIds', chapterIds.join(','))
    }

    return request<BatchPreview>(`/api/training/preview?${params}`) as Promise<BatchPreview>
  },

  trainingStats: () => request<TrainingStats>('/api/training/stats') as Promise<TrainingStats>,

  /** Without a scope reviews everything due across all books; with one, only that book or those chapters. */
  startReview: (scope?: { dictionaryId: number; chapterIds: number[] | null }) =>
    request<TrainingStarted>('/api/training/review', {
      method: 'POST',
      body: scope ? JSON.stringify(scope) : undefined,
    }),

  retry: (trainingId: number) =>
    request<TrainingStarted>(`/api/training/${trainingId}/retry`, { method: 'POST' }),

  nextQuestion: (trainingId: number) =>
    request<NextQuestion>(`/api/training/${trainingId}/next`) as Promise<NextQuestion>,

  answer: (trainingId: number, questionId: number, pickedWordPairId: number) =>
    request<AnswerResult>(`/api/training/${trainingId}/answer`, {
      method: 'POST',
      body: JSON.stringify({ questionId, pickedWordPairId }),
    }),

  markKnown: (trainingId: number, questionId: number) =>
    request<{ word: string }>(`/api/training/${trainingId}/known`, {
      method: 'POST',
      body: JSON.stringify({ questionId }),
    }),

  finish: (trainingId: number) =>
    request<TrainingSummary>(`/api/training/${trainingId}/finish`, { method: 'POST' }) as Promise<TrainingSummary>,

  getVerbsProgress: () => request<VerbsProgress>('/api/irregular-verbs/progress') as Promise<VerbsProgress>,

  getGrammarTopics: () => request<GrammarTopic[]>('/api/grammar/topics') as Promise<GrammarTopic[]>,

  /** Null when ordinary training has passed every verb of its stage. */
  getVerbSession: (query: DrillQuery) => {
    const params = new URLSearchParams({ mode: query.mode })
    if (query.group !== undefined) params.set('group', String(query.group))
    if (query.scope !== undefined) params.set('scope', query.scope)

    return request<VerbSession>(`/api/irregular-verbs/session?${params}`)
  },

  postVerbAnswers: (answers: VerbAnswerToPost[]) =>
    request<{ results: VerbAnswerResult[] }>('/api/irregular-verbs/answers', {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }) as Promise<{ results: VerbAnswerResult[] }>,

  getPronunciationProgress: () =>
    request<PronunciationProgress>('/api/pronunciation/progress') as Promise<PronunciationProgress>,

  getIpaAlphabet: () => request<IpaAlphabet>('/api/pronunciation/alphabet') as Promise<IpaAlphabet>,

  getPronunciationFamily: (key: string) =>
    request<PronunciationFamily>(`/api/pronunciation/families/${encodeURIComponent(key)}`) as Promise<PronunciationFamily>,

  nextPronunciationWord: (key: string, includeMastered: boolean) =>
    request<PronunciationNextWord>(
      `/api/pronunciation/families/${encodeURIComponent(key)}/next?includeMastered=${includeMastered}`,
    ) as Promise<PronunciationNextWord>,

  /** Back to New, as if never practised; the attempt log on the server is kept. */
  resetPronunciationWord: (word: string) =>
    request<null>(`/api/pronunciation/words/${encodeURIComponent(word)}/progress`, { method: 'DELETE' }),

  submitPronunciationAttempt: (word: string, accent: Accent, transcript: string) =>
    request<PronunciationAttemptResult>(`/api/pronunciation/words/${encodeURIComponent(word)}/attempts`, {
      method: 'POST',
      body: JSON.stringify({ accent, transcript }),
    }) as Promise<PronunciationAttemptResult>,

  // Raw fetch, not request(): 401 here means "not signed in yet", which is an answer, not a
  // dropped session.
  getMe: async (): Promise<CurrentUser | null> => {
    const response = await fetch('/api/auth/me')

    if (response.status === 401) {
      return null
    }

    if (!response.ok) {
      throw new Error(`GET /api/auth/me → ${response.status}`)
    }

    return (await response.json()) as CurrentUser
  },

  // Raw fetch for the same reason as getMe: a refusal here is a boot-time answer, not a
  // session that died under the app.
  telegramWebAppLogin: async (initData: string): Promise<WebAppLogin> => {
    const response = await fetch('/api/auth/telegram/webapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    })

    if (response.ok) {
      return { status: 'signed-in', user: (await response.json()) as CurrentUser }
    }

    return { status: response.status === 403 ? 'banned' : 'failed' }
  },

  logout: () => request<null>('/api/auth/logout', { method: 'POST' }),

  /** Answers 409 { message } when refused — the last-admin rule. */
  deleteMe: () => request<null>('/api/auth/me', { method: 'DELETE' }),

  listLanguages: () => request<Language[]>('/api/languages') as Promise<Language[]>,

  setLanguage: (code: string) =>
    request<null>('/api/auth/me/language', { method: 'PUT', body: JSON.stringify({ code }) }),

  setVerbsWordCount: (words: number) =>
    request<null>('/api/auth/me/verbs-word-count', { method: 'PUT', body: JSON.stringify({ words }) }),

  setTimeZone: (timeZone: string) =>
    request<null>('/api/auth/me/time-zone', { method: 'PUT', body: JSON.stringify({ timeZone }) }),

  getStreak: () => request<Streak>('/api/streak') as Promise<Streak>,

  setStreakSubscription: (subscribed: boolean) =>
    request<null>('/api/streak/subscription', { method: 'PUT', body: JSON.stringify({ subscribed }) }),

  /** Null when there is nothing to learn. */
  startStreakSession: () => request<TrainingStarted>('/api/streak/session', { method: 'POST' }),

  reportVerbRoundFinished: () => request<null>('/api/irregular-verbs/rounds/finished', { method: 'POST' }),

  setGrammarGoal: (level: string) =>
    request<null>('/api/auth/me/grammar-goal', { method: 'PUT', body: JSON.stringify({ level }) }),

  /** Page size is the server's default; the answer says what it was. */
  listUsers: (params: { search?: string; page: number }) => {
    const query = new URLSearchParams()

    if (params.search) {
      query.set('search', params.search)
    }

    query.set('page', String(params.page))

    return request<AdminUserPage>(`/api/admin/users?${query}`) as Promise<AdminUserPage>
  },

  banUser: (id: number) => request<null>(`/api/admin/users/${id}/ban`, { method: 'POST' }),

  unbanUser: (id: number) => request<null>(`/api/admin/users/${id}/unban`, { method: 'POST' }),

  setUserRole: (id: number, role: UserRole) =>
    request<null>(`/api/admin/users/${id}/role`, {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  deleteUser: (id: number) => request<null>(`/api/admin/users/${id}`, { method: 'DELETE' }),

  deleteUserDictionaries: (id: number) =>
    request<{ count: number }>(`/api/admin/users/${id}/dictionaries`, { method: 'DELETE' }) as Promise<{
      count: number
    }>,

  setDictionaryStatus: (id: number, status: PublicationStatus) =>
    request<null>(`/api/dictionaries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  /** The moderation queue: defaults to the dictionaries waiting for a decision. */
  listPendingDictionaries: (params: { status?: PublicationStatus; page?: number } = {}) => {
    const query = new URLSearchParams()
    if (params.status) query.set('status', params.status)
    if (params.page) query.set('page', String(params.page))

    return request<PendingDictionaryPage>(`/api/admin/dictionaries?${query}`) as Promise<PendingDictionaryPage>
  },

  approveDictionary: (id: number) => request<null>(`/api/admin/dictionaries/${id}/approve`, { method: 'POST' }),

  rejectDictionary: (id: number) => request<null>(`/api/admin/dictionaries/${id}/reject`, { method: 'POST' }),

  /** The shelf admin panel: the signed-in admin's own words. status omitted lists all of them. */
  listShelfWords: (params: { status?: SortStatus; search?: string; page?: number }) => {
    const query = new URLSearchParams()
    if (params.status) query.set('status', params.status)
    if (params.search) query.set('search', params.search)
    if (params.page) query.set('page', String(params.page))

    return request<ShelfWordPage>(`/api/admin/shelf-words?${query}`) as Promise<ShelfWordPage>
  },

  /** Ordered by book name, then chapter order; only books the user can still see. */
  getStarredChapters: () => request<StarredChapter[]>('/api/chapters/starred') as Promise<StarredChapter[]>,

  /** The home screen's two "pick it up again" lists: last exercises, and sorting left unfinished. */
  recentActivity: () => request<RecentActivity>('/api/home/recent') as Promise<RecentActivity>,

  // PUT: starring twice is the same star. 404 = the chapter (or its book) is not visible.
  starChapter: (chapterId: number) => request<null>(`/api/chapters/${chapterId}/star`, { method: 'PUT' }),

  unstarChapter: (chapterId: number) => request<null>(`/api/chapters/${chapterId}/star`, { method: 'DELETE' }),
}
