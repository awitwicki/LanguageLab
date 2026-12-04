import { useCallback, useEffect, useState } from 'react'
import { LanguagePicker } from './account/LanguagePicker'
import { LearnerLanguageContext, preselect } from './account/learnerLanguage'
import { api, type DictionaryListItem, type DrillQuery, type Language, type TrainingStarted } from './api/client'
import { useAuth } from './auth/useAuth'
import { AppShell } from './layout/AppShell'
import { modeOf, type AppMode } from './layout/mode'
import { Sidebar } from './layout/Sidebar'
import { ALL_DICTIONARIES } from './lib/labels'
import { takeLaunchTarget } from './lib/launch'
import { HomeScreen } from './screens/HomeScreen'
import { ImportScreen } from './screens/ImportScreen'
import { DictionaryScreen } from './screens/DictionaryScreen'
import { SortingScreen } from './screens/SortingScreen'
import { TrainingStartScreen } from './screens/TrainingStartScreen'
import { TrainingScreen } from './screens/TrainingScreen'
import { LoginScreen } from './screens/LoginScreen'
import { BannedScreen } from './screens/BannedScreen'
import { AdminScreen } from './screens/AdminScreen'
import { PersonalDictionaryScreen } from './screens/PersonalDictionaryScreen'
import { VerbsScreen } from './verbs/VerbsScreen'
import { VerbStageScreen } from './verbs/VerbStageScreen'
import { VerbDrillScreen } from './verbs/VerbDrillScreen'
import { GrammarScreen } from './grammar/GrammarScreen'
import { GrammarTopicScreen } from './grammar/GrammarTopicScreen'
import type { SavedSession } from './verbs/savedSession'
import { StreakStartScreen } from './streak/StreakStartScreen'
import { PronunciationFamiliesScreen } from './pronunciation/PronunciationFamiliesScreen'
import { PronunciationFamilyScreen } from './pronunciation/PronunciationFamilyScreen'
import { IpaAlphabetScreen } from './pronunciation/IpaAlphabetScreen'
import { ReaderLibraryScreen } from './reader/ReaderLibraryScreen'
import { ReaderScreen } from './reader/ReaderScreen'
import { useBookStore } from './reader/useBookStore'

type Route =
  | { name: 'home' }
  | { name: 'import' }
  | { name: 'dictionary'; id: number }
  | { name: 'personal' }
  | { name: 'sorting'; id: number; chapterIds: number[] | null; scopeTitle: string }
  | { name: 'training-start'; dictionaryId: number; chapterIds: number[] | null; scopeTitle: string }
  | {
      name: 'training'
      /** null for a review across every book, started from the home screen. */
      dictionaryId: number | null
      scopeTitle: string
      chapterIds: number[] | null
      batchSize: number | null
      started: TrainingStarted
    }
  | { name: 'verbs' }
  | { name: 'verbs-stage'; group: number }
  | { name: 'verbs-drill'; query: DrillQuery; title: string; resume?: SavedSession; autoStart?: boolean }
  /** The daily streak's way in: pick an exercise and go. */
  | { name: 'streak' }
  | { name: 'grammar' }
  | { name: 'grammar-topic'; key: string }
  | { name: 'pronunciation' }
  | { name: 'pronunciation-family'; key: string }
  | { name: 'pronunciation-alphabet' }
  /** continueHash: a book the home screen sent here for its file, which is on another device. */
  | { name: 'reader'; continueHash?: string }
  /** Full screen, outside the app shell — the reader has its own header. */
  | { name: 'reader-book'; hash: string }
  | { name: 'admin' }
  /** back: where Save or Back returns to — the screen the account menu was opened over. */
  | { name: 'language'; back: Route }

const REVIEW_TITLE = 'Review'
const STREAK_TITLE = 'Daily streak'
const ALL_WORDS = 'All words'

const MODE_LANDING: Record<AppMode, Route> = {
  words: { name: 'home' },
  reading: { name: 'reader' },
  pronunciation: { name: 'pronunciation' },
  verbs: { name: 'verbs' },
  grammar: { name: 'grammar' },
}

// Read once, at module load: the bot's button opens /?start=streak, and the target has to
// survive the sign-in and the language picker without firing again on a reload.
const launchTarget = takeLaunchTarget()

export default function App() {
  const { state, loginFailed, insideTelegram, signInWithTelegram, signOut, deleteAccount, dismissBanned, refreshUser } =
    useAuth()

  const [route, setRoute] = useState<Route>(launchTarget === 'streak' ? { name: 'streak' } : { name: 'home' })
  const [dictionaries, setDictionaries] = useState<DictionaryListItem[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  // The language catalog, for the account menu's "Language  Polski ›" row.
  const [languages, setLanguages] = useState<Language[] | null>(null)

  // Opened once here so the library and the reader share one store (and one memory fallback).
  const books = useBookStore()

  const reload = useCallback(
    () =>
      api
        .listDictionaries()
        .then((items) => {
          setDictionaries(items)
          setListError(null)
        })
        .catch((e) => setListError(String(e))),
    [],
  )

  // The dictionary the current screen belongs to: sidebar highlight and "back".
  const activeId = 'id' in route ? route.id : 'dictionaryId' in route ? route.dictionaryId : null

  // The sidebar progress must reflect what was just sorted, not the state at
  // startup — so the list reloads on every route change.
  const routeKey = activeId === null ? route.name : `${route.name}:${activeId}`

  // null until signed in *and* a language is picked — GET /api/dictionaries requires one and
  // answers 409 otherwise. Also a dependency below, so picking a language re-triggers the load
  // that a 409 while the picker was still up left undone.
  const reloadLanguage = state.status === 'signed-in' ? state.user.language : null

  useEffect(() => {
    if (state.status !== 'signed-in' || reloadLanguage === null) {
      return
    }

    void reload()
  }, [reload, routeKey, state.status, reloadLanguage])

  useEffect(() => {
    if (state.status !== 'signed-in') {
      return
    }

    api.listLanguages().then(setLanguages, () => setLanguages(null))
  }, [state.status])

  // The verb catalog's translations are Ukrainian, so the trainer is too. A learner who
  // switches away while on a verbs screen, or lands on one somehow, goes home.
  useEffect(() => {
    if (state.status === 'signed-in' && state.user.language !== 'uk' && route.name.startsWith('verbs')) {
      setRoute({ name: 'home' })
    }
  }, [state, route.name])

  const activeName = dictionaries?.find((d) => d.id === activeId)?.name ?? 'Dictionary'
  const mode = modeOf(route.name)

  // The personal dictionary has its own screen: coming back from its exercises must land
  // there, not on the book screen.
  const openDictionary = (id: number) =>
    setRoute(dictionaries?.find((d) => d.id === id)?.isPersonal ? { name: 'personal' } : { name: 'dictionary', id })

  // A chapter (or the whole book) can be sorted, trained or reviewed from the book page and,
  // for starred chapters, from the home screen — the same three transitions either way.
  const sortScope = (dictionaryId: number, chapterIds: number[] | null, scopeTitle: string) =>
    setRoute({ name: 'sorting', id: dictionaryId, chapterIds, scopeTitle })

  const trainScope = (dictionaryId: number, chapterIds: number[] | null, scopeTitle: string) =>
    setRoute({ name: 'training-start', dictionaryId, chapterIds, scopeTitle })

  const reviewScope = (started: TrainingStarted, dictionaryId: number, scopeTitle?: string) =>
    setRoute({
      name: 'training',
      dictionaryId,
      scopeTitle: scopeTitle ? `${REVIEW_TITLE} · ${scopeTitle}` : REVIEW_TITLE,
      chapterIds: null,
      batchSize: null,
      started,
    })

  // The shell only makes sense for someone signed in: the sidebar lists their dictionaries
  // and every API call behind it needs the cookie.
  if (state.status === 'loading') {
    return <main className="boot" aria-busy="true" />
  }

  if (state.status === 'banned') {
    return <BannedScreen onBack={dismissBanned} />
  }

  if (state.status === 'anonymous') {
    return (
      <LoginScreen
        loginFailed={loginFailed}
        onTelegramSignIn={insideTelegram ? () => void signInWithTelegram() : null}
      />
    )
  }

  // A brand-new account picks its language before anything else: every translation depends on it.
  if (state.user.language === null) {
    return <LanguagePicker initial={preselect(state.user)} firstRun onSaved={() => void refreshUser()} />
  }

  const learnerLanguage = state.user.language
  const languageName = languages?.find((l) => l.code === learnerLanguage)?.nativeName ?? learnerLanguage
  const verbsAllowed = learnerLanguage === 'uk'

  if (route.name === 'reader-book') {
    return (
      <LearnerLanguageContext.Provider value={learnerLanguage}>
        {books ? (
          <ReaderScreen
            key={route.hash}
            hash={route.hash}
            store={books.store}
            onBack={() => setRoute({ name: 'reader' })}
            onOpenDictionary={(id) => setRoute({ name: 'dictionary', id })}
          />
        ) : (
          <main className="boot" aria-busy="true" />
        )}
      </LearnerLanguageContext.Provider>
    )
  }

  return (
    <LearnerLanguageContext.Provider value={learnerLanguage}>
      <AppShell
        user={state.user}
        mode={mode}
        onSelectMode={(next) => setRoute(MODE_LANDING[next])}
        screenKey={routeKey}
        onHome={() => setRoute({ name: 'home' })}
        onAdmin={() => setRoute({ name: 'admin' })}
        onLanguage={() => setRoute({ name: 'language', back: route.name === 'language' ? route.back : route })}
        languageName={languageName}
        onSignOut={() => void signOut()}
        onDeleteAccount={deleteAccount}
        sidebar={
          mode === 'words' ? (
            <Sidebar
              items={dictionaries}
              error={listError}
              activeId={activeId}
              importActive={route.name === 'import'}
              onSelect={openDictionary}
              onImport={() => setRoute({ name: 'import' })}
              personalActive={route.name === 'personal'}
              onOpenPersonal={() => setRoute({ name: 'personal' })}
            />
          ) : null
        }
      >
        {route.name === 'home' && (
          <HomeScreen
            hasDictionaries={(dictionaries?.filter((d) => !d.isPersonal).length ?? 0) > 0}
            onImport={() => setRoute({ name: 'import' })}
            onStartStreak={() => setRoute({ name: 'streak' })}
            onReview={(started) =>
              setRoute({
                name: 'training',
                dictionaryId: null,
                scopeTitle: REVIEW_TITLE,
                chapterIds: null,
                batchSize: null,
                started,
              })
            }
            onSort={sortScope}
            onTrain={trainScope}
            onChapterReview={reviewScope}
            bookStore={books?.store ?? null}
            onOpenBook={(hash) => setRoute({ name: 'reader-book', hash })}
            onOpenLibrary={(hash) => setRoute({ name: 'reader', continueHash: hash })}
          />
        )}

        {route.name === 'import' && (
          <ImportScreen onImported={openDictionary} role={state.user.role} bookStore={books?.store} />
        )}

        {route.name === 'personal' && (
          <PersonalDictionaryScreen
            onTrain={(dictionaryId) =>
              setRoute({ name: 'training-start', dictionaryId, chapterIds: null, scopeTitle: ALL_WORDS })
            }
            onReview={(started, dictionaryId) =>
              setRoute({
                name: 'training',
                dictionaryId,
                scopeTitle: REVIEW_TITLE,
                chapterIds: null,
                batchSize: null,
                started,
              })
            }
            onChanged={() => void reload()}
          />
        )}

        {route.name === 'dictionary' && (
          <DictionaryScreen
            id={route.id}
            role={state.user.role}
            onSort={(chapterIds, scopeTitle) => sortScope(route.id, chapterIds, scopeTitle)}
            onTrain={(chapterIds, scopeTitle) => trainScope(route.id, chapterIds, scopeTitle)}
            onReview={(started, scopeTitle) => reviewScope(started, route.id, scopeTitle)}
            onDeleted={() => {
              setRoute({ name: 'home' })
              void reload()
            }}
          />
        )}

        {route.name === 'sorting' && (
          <SortingScreen
            dictionaryId={route.id}
            dictionaryName={activeName}
            chapterIds={route.chapterIds}
            scopeTitle={route.scopeTitle}
            onBack={() => openDictionary(route.id)}
          />
        )}

        {route.name === 'training-start' && (
          <TrainingStartScreen
            dictionaryId={route.dictionaryId}
            dictionaryName={activeName}
            chapterIds={route.chapterIds}
            scopeTitle={route.scopeTitle}
            onStarted={(started, batchSize) =>
              setRoute({
                name: 'training',
                dictionaryId: route.dictionaryId,
                scopeTitle: route.scopeTitle,
                chapterIds: route.chapterIds,
                batchSize,
                started,
              })
            }
            onBack={() => openDictionary(route.dictionaryId)}
          />
        )}

        {route.name === 'training' && (
          <TrainingScreen
            key={route.started.trainingId}
            dictionaryId={route.dictionaryId}
            dictionaryName={route.dictionaryId === null ? ALL_DICTIONARIES : activeName}
            scopeTitle={route.scopeTitle}
            chapterIds={route.chapterIds}
            batchSize={route.batchSize}
            started={route.started}
            onBack={() => {
              if (route.dictionaryId === null) setRoute({ name: 'home' })
              else openDictionary(route.dictionaryId)
            }}
          />
        )}

        {route.name === 'streak' && (
          <StreakStartScreen
            onStartWords={(started) =>
              setRoute({
                name: 'training',
                dictionaryId: null,
                scopeTitle: STREAK_TITLE,
                chapterIds: null,
                batchSize: null,
                started,
              })
            }
            onStartVerbs={(query, title) => setRoute({ name: 'verbs-drill', query, title, autoStart: true })}
            onBack={() => setRoute({ name: 'home' })}
          />
        )}

        {route.name === 'admin' && <AdminScreen meId={state.user.id} />}

        {route.name === 'language' && (
          <LanguagePicker
            initial={learnerLanguage}
            firstRun={false}
            onBack={() => setRoute(route.back)}
            onSaved={() => {
              void refreshUser()
              setRoute(route.back.name.startsWith('verbs') ? { name: 'home' } : route.back)
            }}
          />
        )}

        {verbsAllowed && route.name === 'verbs' && (
          <VerbsScreen
            userId={state.user.id}
            onResume={(saved) => setRoute({ name: 'verbs-drill', query: saved.query, title: saved.title, resume: saved })}
            onOpenStage={(group) => setRoute({ name: 'verbs-stage', group })}
            onStartDrill={(query, title) => setRoute({ name: 'verbs-drill', query, title })}
          />
        )}

        {verbsAllowed && route.name === 'verbs-stage' && (
          <VerbStageScreen
            group={route.group}
            onStartDrill={(query, title) => setRoute({ name: 'verbs-drill', query, title })}
            onBack={() => setRoute({ name: 'verbs' })}
          />
        )}

        {verbsAllowed && route.name === 'verbs-drill' && (
          <VerbDrillScreen
            query={route.query}
            title={route.title}
            userId={state.user.id}
            resume={route.resume}
            autoStart={route.autoStart}
            wordCount={state.user.verbsWordCount}
            onWordCountSaved={() => void refreshUser()}
            onStartDrill={(query, title) => setRoute({ name: 'verbs-drill', query, title })}
            onBack={() =>
              setRoute(
                route.query.group === undefined
                  ? { name: 'verbs' }
                  : { name: 'verbs-stage', group: route.query.group },
              )
            }
          />
        )}

        {route.name === 'grammar' && (
          <GrammarScreen
            goal={state.user.grammarGoal}
            onGoalSaved={() => void refreshUser()}
            onOpenTopic={(key) => setRoute({ name: 'grammar-topic', key })}
          />
        )}

        {route.name === 'grammar-topic' && (
          <GrammarTopicScreen topicKey={route.key} onBack={() => setRoute({ name: 'grammar' })} />
        )}

        {route.name === 'pronunciation' && (
          <PronunciationFamiliesScreen
            onOpenFamily={(key) => setRoute({ name: 'pronunciation-family', key })}
            onOpenAlphabet={() => setRoute({ name: 'pronunciation-alphabet' })}
          />
        )}

        {route.name === 'pronunciation-alphabet' && (
          <IpaAlphabetScreen
            onBack={() => setRoute({ name: 'pronunciation' })}
            onOpenFamily={(key) => setRoute({ name: 'pronunciation-family', key })}
          />
        )}

        {route.name === 'pronunciation-family' && (
          <PronunciationFamilyScreen
            key={route.key}
            familyKey={route.key}
            onBack={() => setRoute({ name: 'pronunciation' })}
          />
        )}

        {route.name === 'reader' && books && (
          <ReaderLibraryScreen
            store={books.store}
            persistent={books.persistent}
            onOpen={(hash) => setRoute({ name: 'reader-book', hash })}
            continueHash={route.continueHash ?? null}
          />
        )}
      </AppShell>
    </LearnerLanguageContext.Provider>
  )
}
