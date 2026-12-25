import { useI18n } from './lib/i18n';
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
// Only first-time visitors and people redoing setup need the wizard.
const SetupWizard = lazy(() => import('./components/setup/SetupWizard'));
import {
  Activity,
  BookOpen,
  Check,
  ChevronRight,
  Dumbbell,
  HardDrive,
  House,
  Info,
  RefreshCw,
  Settings,
  ShieldCheck,
  Timer,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { today, initialState, type State, type Session } from './lib/training';
import {
  classicPlan,
  planWeek as weekOfPlan,
  setsFor,
  workoutById,
  workoutExercises,
  type Plan,
  type PlanExercise,
  type Profile,
} from './lib/plan';

import { LogoMark } from './components/Logo';
import { createSampleState } from './lib/sample';
import { loadState, parseState, saveState } from './lib/storage';
import {
  changePassword,
  loginAccount,
  logoutAccount,
  probeSync,
  registerAccount,
  SyncEngine,
  type SyncStatus,
} from './lib/sync';
import {
  accountMarker,
  ACCOUNT_MARKER_KEY,
  AUTH_TOKEN_KEY,
  isEmptyState,
  isValidPassword,
  normalizePhone,
  PHONE_TAIL_KEY,
  phoneTail,
} from './lib/sync-core';
import { downloadBackup, exportCsv, initials, uid } from './lib/export';
import TodayTab from './components/tabs/TodayTab';
import type { BuilderItem } from './lib/builder';
import PlanTab from './components/tabs/PlanTab';
import QuickTab from './components/tabs/QuickTab';
import MovesTab from './components/tabs/MovesTab';
import ProgressTab from './components/tabs/ProgressTab';
import CoursesPage from './components/tabs/CoursesPage';
import ExerciseModal from './components/modals/ExerciseModal';
import ReadyModal from './components/modals/ReadyModal';
import FinishModal from './components/modals/FinishModal';
import SettingsModal from './components/modals/SettingsModal';
import ConfirmModal from './components/modals/ConfirmModal';
const tabs = [
  { id: 'today', label: 'Today', short: 'Today', icon: House },
  { id: 'plan', label: 'Programme', short: 'Plan', icon: Dumbbell },
  { id: 'quick', label: 'Quick workouts', short: 'Quick', icon: Zap },
  { id: 'moves', label: 'Movement lab', short: 'Guides', icon: Activity },
  { id: 'progress', label: 'Your progress', short: 'Progress', icon: TrendingUp },
  { id: 'courses', label: 'Courses', short: 'Courses', icon: BookOpen },
] as const;
type Tab = Exclude<(typeof tabs)[number]['id'], 'courses'>;
function exerciseRest(plan: Plan | undefined, id: string) {
  return (plan ?? classicPlan()).exercises.find((e) => e.id === id)?.restSec ?? 90;
}
function subscribeToHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export default function App() {
  const showingCourses = useSyncExternalStore(subscribeToHash, () => location.hash === '#courses');
  return (
    <>
      <div hidden={showingCourses}>
        <WorkoutApp />
      </div>
      {showingCourses && <CoursesPage />}
    </>
  );
}

function WorkoutApp() {
  const { t } = useI18n();
  const [data, setData] = useState<State | null>(null),
    [tab, setTab] = useState<Tab>('today'),
    [error, setError] = useState('');
  // Latest state, read by handlers that may fire before React re-renders.
  const snapshot = useRef<State | null>(null);
  const [modal, setModal] = useState<PlanExercise | null>(null),
    [showSettings, setShowSettings] = useState(false),
    [ready, setReady] = useState<string | null>(null),
    [trainingWeek, setTrainingWeek] = useState(1),
    [sleep, setSleep] = useState(8),
    [back, setBack] = useState(0),
    [warm, setWarm] = useState<boolean[]>([]);
  const [finish, setFinish] = useState(false),
    [after, setAfter] = useState(0),
    [energy, setEnergy] = useState(3),
    [notes, setNotes] = useState(''),
    [restEnd, setRestEnd] = useState(0),
    [now, setNow] = useState(Date.now()),
    [walkMinutes, setWalkMinutes] = useState(20),
    [toast, setToast] = useState(''),
    [filter, setFilter] = useState('All'),
    [planWeek, setPlanWeek] = useState(1),
    [selectedProgress, setSelectedProgress] = useState('press'),
    [expanded, setExpanded] = useState<string | null>(null);
  const [startInput, setStartInput] = useState(''),
    [nameInput, setNameInput] = useState(''),
    [deleteId, setDeleteId] = useState<string | null>(null),
    [discard, setDiscard] = useState(false),
    [confirmReset, setConfirmReset] = useState(false),
    [setupOpen, setSetupOpen] = useState(false);
  // Identity is a phone-number account; no member list or names in the UI,
  // only the signed-in phone tail digits to help confirm the account.
  const [authToken, setAuthToken] = useState<string | null>(null),
    [signedInTail, setSignedInTail] = useState<string | null>(null),
    [authGate, setAuthGate] = useState(false),
    [authMode, setAuthMode] = useState<'login' | 'register'>('login'),
    [authBusy, setAuthBusy] = useState(false),
    [phoneInput, setPhoneInput] = useState(''),
    [passwordInput, setPasswordInput] = useState(''),
    [confirmPasswordInput, setConfirmPasswordInput] = useState(''),
    [inviteCodeInput, setInviteCodeInput] = useState(''),
    [rememberInput, setRememberInput] = useState(true),
    [syncStatus, setSyncStatus] = useState<SyncStatus>({ kind: 'syncing' }),
    // Until the first pull settles, hold the setup wizard back: the server
    // copy may already hold this person's plan.
    [syncBooted, setSyncBooted] = useState(false);
  const engineRef = useRef<SyncEngine | null>(null);
  function applyRemote(next: State) {
    snapshot.current = next;
    setData(next);
    saveState(next);
    setPlanWeek(weekOfPlan(next.plan ?? classicPlan(), next.startDate, today()));
    setStartInput(next.startDate);
    setNameInput(next.name ?? '');
  }
  function startEngine(token: string, seedLocal: boolean) {
    engineRef.current?.dispose();
    const engine = new SyncEngine({
      authToken: token,
      getLocal: () => snapshot.current ?? initialState(),
      applyRemote,
      onStatus: setSyncStatus,
      seedLocal,
      onUnauthorized: () => {
        // Session expired/revoked: drop the token and ask for login again.
        // The local log is kept and merges back into the same account.
        clearStoredToken();
        setAuthToken(null);
        setAuthGate(true);
        setError('Your session has expired. Log in again to keep syncing.');
      },
    });
    engineRef.current = engine;
    return engine;
  }
  function clearStoredToken() {
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      sessionStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem('hermes-workout:device-token');
    } catch {
      // Storage unavailable; nothing persisted to clear.
    }
  }
  async function flushEngine(): Promise<boolean> {
    const engine = engineRef.current;
    if (!engine?.isDirty) return true;
    await engine.flush();
    if (engine.isDirty) {
      setError('Could not finish syncing while offline. Your changes are kept on this device.');
      return false;
    }
    return true;
  }
  /**
   * Adopt a freshly issued session. The local log is tagged with an
   * irreversible account marker: logging into the same account merges as
   * before; a different account asks before merging, so logs never cross
   * accounts silently.
   */
  async function adoptSession(token: string, phone: string, remember: boolean) {
    const marker = await accountMarker(phone);
    let previousMarker: string | null = null;
    try {
      previousMarker = localStorage.getItem(ACCOUNT_MARKER_KEY);
    } catch {
      // Marker simply will not persist on this device.
    }
    const local = snapshot.current ?? initialState();
    let seedLocal = true;
    if (previousMarker && previousMarker !== marker && !isEmptyState(local)) {
      seedLocal = window.confirm(
        t(
          'The log on this device belongs to a different account. Merge it into the account you just signed in to? Choose Cancel to start from that account’s own data instead.',
        ),
      );
      if (!seedLocal) applyRemote(initialState());
    }
    try {
      clearStoredToken();
      (remember ? localStorage : sessionStorage).setItem(AUTH_TOKEN_KEY, token);
      localStorage.setItem(ACCOUNT_MARKER_KEY, marker);
      localStorage.setItem(PHONE_TAIL_KEY, phoneTail(phone));
    } catch {
      // Session simply will not persist on this device.
    }
    setAuthToken(token);
    setSignedInTail(phoneTail(phone));
    setAuthGate(false);
    setPasswordInput('');
    setConfirmPasswordInput('');
    setInviteCodeInput('');
    setSyncBooted(false);
    const engine = startEngine(token, seedLocal);
    void engine.start().finally(() => setSyncBooted(true));
  }
  function authErrorMessage(error: string, message?: string): string {
    if (message) return message;
    switch (error) {
      case 'invalid_credentials':
        return 'Phone number or password is incorrect.';
      case 'account_locked':
        return 'Too many attempts. This account is locked for 15 minutes.';
      case 'registration_not_allowed':
        return 'This phone number is not open for registration yet. Ask the admin, or enter an invite code.';
      case 'registration_conflict':
        return 'Registration could not be completed. Check the phone number, or log in instead.';
      case 'invalid_phone':
        return 'Enter a valid phone number.';
      case 'invalid_password':
        return 'Password must be at least 8 characters.';
      case 'member_limit':
        return 'Account limit reached. Ask the admin.';
      case 'too_many_attempts':
        return 'Too many attempts. Please try again later.';
      case 'local':
        return 'Sync is not available on this server.';
      default:
        return 'Could not reach the server. Check your connection and try again.';
    }
  }
  async function handleLogin(): Promise<boolean> {
    if (authBusy) return false;
    const phone = normalizePhone(phoneInput);
    if (!phone) {
      setError('Enter a valid phone number.');
      return false;
    }
    setAuthBusy(true);
    try {
      if (!(await flushEngine())) return false;
      const result = await loginAccount(phone, passwordInput, rememberInput);
      if (!result.ok) {
        setError(authErrorMessage(result.error, result.message));
        return false;
      }
      await adoptSession(result.token, phone, rememberInput);
      setToast('Signed in. Your data will sync automatically.');
      return true;
    } finally {
      setAuthBusy(false);
    }
  }
  async function handleRegister(): Promise<boolean> {
    if (authBusy) return false;
    const phone = normalizePhone(phoneInput);
    if (!phone) {
      setError('Enter a valid phone number.');
      return false;
    }
    if (!isValidPassword(passwordInput)) {
      setError('Password must be at least 8 characters.');
      return false;
    }
    if (passwordInput !== confirmPasswordInput) {
      setError('The two passwords do not match.');
      return false;
    }
    setAuthBusy(true);
    try {
      if (!(await flushEngine())) return false;
      const result = await registerAccount(phone, passwordInput, inviteCodeInput);
      if (!result.ok) {
        setError(authErrorMessage(result.error, result.message));
        return false;
      }
      await adoptSession(result.token, phone, true);
      setToast('Account created. Your data will sync automatically.');
      return true;
    } finally {
      setAuthBusy(false);
    }
  }
  async function handleLogout() {
    const token = authToken;
    await flushEngine();
    engineRef.current?.dispose();
    engineRef.current = null;
    if (token) void logoutAccount(token);
    clearStoredToken();
    setAuthToken(null);
    setSignedInTail(null);
    setSyncStatus({ kind: 'signed-out' });
    setShowSettings(false);
    setAuthGate(true);
    setToast('Signed out. Your local log is kept on this device.');
  }
  async function handleChangePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<boolean> {
    if (!authToken) return false;
    const result = await changePassword(authToken, currentPassword, newPassword);
    if (!result.ok) {
      setError(authErrorMessage(result.error, result.message));
      return false;
    }
    setToast('Password changed. Other devices have been signed out.');
    return true;
  }
  useEffect(() => {
    const { state, error } = loadState();
    snapshot.current = state;
    setData(state);
    setPlanWeek(weekOfPlan(state.plan ?? classicPlan(), state.startDate, today()));
    setStartInput(state.startDate);
    setNameInput(state.name ?? '');
    if (error) setError(error);
    let token: string | null = null;
    try {
      token = localStorage.getItem(AUTH_TOKEN_KEY) ?? sessionStorage.getItem(AUTH_TOKEN_KEY);
      setSignedInTail(localStorage.getItem(PHONE_TAIL_KEY));
      // Retire older identity storage; accounts are phone + password now.
      localStorage.removeItem('hermes-workout:sync-member');
      localStorage.removeItem('hermes-workout:sync-members');
      localStorage.removeItem('hermes-workout:device-token');
    } catch {
      // No persisted token; the probe below decides what to show.
    }
    if (token) {
      setAuthToken(token);
      const engine = startEngine(token, true);
      void engine.start().finally(() => setSyncBooted(true));
    } else {
      // No session: show the login page only when sync is actually
      // configured. Local-only hosting (501/404) keeps the old behaviour;
      // offline/unknown stays usable locally with login in Settings.
      void probeSync().then((probe) => {
        if (probe === 'configured') {
          setSyncStatus({ kind: 'signed-out' });
          setAuthGate(true);
        } else if (probe === 'local') {
          setSyncStatus({ kind: 'local' });
        } else {
          setSyncStatus({ kind: 'signed-out' });
        }
        setSyncBooted(true);
      });
    }
    return () => engineRef.current?.dispose();
    // Runs once on mount; sign-in changes create their own engine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const flush = () => void engineRef.current?.flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', flush);
    };
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  function save(d: State) {
    snapshot.current = d;
    setData(d);
    if (!saveState(d))
      setError('Your browser could not save this change. Export a backup to keep your log safe.');
    engineRef.current?.markDirty();
  }
  /** Swap in a whole new log (import, sample data or reset) and sync dependent form state. */
  function replaceState(next: State) {
    save(next);
    setPlanWeek(weekOfPlan(next.plan ?? classicPlan(), next.startDate, today()));
    setStartInput(next.startDate);
    setNameInput(next.name ?? '');
    setRestEnd(0);
    setError('');
  }
  function loadSample() {
    const current = snapshot.current;
    replaceState({
      ...createSampleState(today(), current?.plan ?? classicPlan()),
      name: current?.name,
      profile: current?.profile,
    });
    setToast('Sample log loaded. Reset it any time in Settings.');
  }
  async function importBackup(file: File) {
    try {
      replaceState(parseState(JSON.parse(await file.text())));
      setToast('Backup imported');
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? 'That file is not valid JSON.'
          : e instanceof Error
            ? e.message
            : 'Could not import that file.',
      );
    }
  }
  /** Adopt a new plan from setup. The programme restarts today; logged history is kept. */
  function adoptPlan(profile: Profile | undefined, plan: Plan) {
    const current = snapshot.current ?? initialState();
    replaceState({
      ...current,
      profile: profile ?? current.profile,
      plan,
      name: current.name ?? profile?.name,
      startDate: today(),
      draft: null,
    });
    setSetupOpen(false);
    setTab('today');
    setToast(
      plan.source === 'classic' ? 'Keeping your current programme' : 'Your new plan is ready',
    );
  }
  /** Start a one-off session (generated today / hand-built) as extra exercises. */
  function quickStart(items: BuilderItem[]) {
    const current = snapshot.current ?? initialState();
    if (current.draft) {
      setError('Finish or discard the current session first.');
      setSetupOpen(false);
      setTab('today');
      return;
    }
    save({
      ...current,
      draft: {
        id: uid(),
        date: today(),
        type: 'TODAY',
        week: weekOfPlan(current.plan ?? classicPlan(), current.startDate, today()),
        startedAt: Date.now(),
        sleep: 8,
        backBefore: 0,
        sets: {},
        extra: items.slice(0, 20).map((item) => ({
          id: uid(),
          name: item.exercise.name.slice(0, 80),
          sets: Array.from({ length: item.sets }, () => ({
            kg: item.exercise.startKg ?? 0,
            reps: item.exercise.reps[0],
            done: false,
          })),
        })),
      },
    });
    setSetupOpen(false);
    setTab('today');
    setToast('Today’s workout is ready');
  }
  const d = data;
  const day = today();
  const plan = d?.plan ?? classicPlan();
  const week = d ? weekOfPlan(plan, d.startDate, day) : 1;
  const draft = d?.draft;
  const rest = Math.max(0, Math.ceil((restEnd - now) / 1000));
  useEffect(() => {
    if (ready && data) {
      setTrainingWeek(weekOfPlan(data.plan ?? classicPlan(), data.startDate, today()));
      setWarm(Array((data.plan ?? classicPlan()).warmup.length).fill(false));
    }
  }, [ready]);
  function begin() {
    if (!d || !ready || back > 0) return;
    const w = trainingWeek;
    const workout = workoutById(plan, ready);
    if (!workout) return;
    const sets: Session['sets'] = {};
    workoutExercises(plan, workout).forEach((ex) => {
      const prev = [...d.sessions].reverse().find((s) => s.sets[ex.id]?.length);
      sets[ex.id] = Array.from({ length: setsFor(plan, w, ex) }, () => ({
        kg: ex.weighted ? prev?.sets[ex.id][0]?.kg || ex.startKg || 0 : 0,
        reps: ex.reps[0],
        done: false,
      }));
    });
    save({
      ...d,
      draft: {
        id: uid(),
        date: day,
        type: ready,
        week: w,
        startedAt: Date.now(),
        sleep,
        backBefore: back,
        sets,
      },
    });
    setReady(null);
    setTab('today');
  }
  function updateSet(
    id: string,
    index: number,
    field: 'kg' | 'reps' | 'done',
    value: number | boolean,
  ) {
    if (!snapshot.current?.draft) return;
    const state = snapshot.current;
    const s = state.draft!;
    const sets = {
      ...s.sets,
      [id]: s.sets[id].map((x, i) => (i === index ? { ...x, [field]: value } : x)),
    };
    save({ ...state, draft: { ...s, sets } });
    if (field === 'done' && value) {
      const rest = exerciseRest(snapshot.current.plan, id);
      setRestEnd(Date.now() + rest * 1000);
    }
  }
  useEffect(() => {
    const open = !!(modal || ready || finish || showSettings || deleteId || discard);
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModal(null);
        setReady(null);
        setFinish(false);
        setShowSettings(false);
        setDeleteId(null);
        setDiscard(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener('keydown', key);
    };
  }, [modal, ready, finish, showSettings, deleteId, discard]);
  function complete() {
    if (!d || !draft) return;
    const session = { ...draft, finishedAt: Date.now(), backAfter: after, energy, notes };
    save({ ...d, draft: null, sessions: [...d.sessions, session] });
    setFinish(false);
    setRestEnd(0);
    setNotes('');
    setToast('Session saved. A little stronger today.');
    setTab('progress');
  }
  function startWorkout(type: string) {
    setWarm(Array((snapshot.current?.plan ?? classicPlan()).warmup.length).fill(false));
    setReady(type);
    setBack(0);
  }
  if (!d || (!d.plan && !setupOpen && !syncBooted))
    return (
      <div className="loading">
        <LogoMark size={52} />
        <p>{t('Getting your training ready…')}</p>
      </div>
    );
  const authModal = (
    <div className="modal-overlay">
      <section
        className="modal small-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(authMode === 'login' ? 'Log in' : 'Create account')}
      >
        <h2>{t(authMode === 'login' ? 'Log in' : 'Create account')}</h2>
        <p>
          {t(
            authMode === 'login'
              ? 'Log in with your phone number to load your training data on this device. Nothing is shared with anyone else.'
              : 'Register with your phone number and a password you choose. Registration is invite-only: your number must be approved by the admin, or enter a family invite code if you have one.',
          )}
        </p>
        {error && <p className="small danger">{t(error)}</p>}
        <label>
          {t('Phone number')}
          <input
            type="tel"
            value={phoneInput}
            placeholder="1xxxxxxxxxx"
            autoComplete="tel"
            inputMode="tel"
            onChange={(event) => setPhoneInput(event.target.value)}
          />
        </label>
        <label>
          {t(authMode === 'register' ? 'Set password' : 'Password')}
          <input
            type="password"
            value={passwordInput}
            autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
            onChange={(event) => setPasswordInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && authMode === 'login') void handleLogin();
            }}
          />
        </label>
        {authMode === 'register' && (
          <>
            <label>
              {t('Confirm password')}
              <input
                type="password"
                value={confirmPasswordInput}
                autoComplete="new-password"
                onChange={(event) => setConfirmPasswordInput(event.target.value)}
              />
            </label>
            <label>
              {t('Invite code (if you have one)')}
              <input
                type="text"
                value={inviteCodeInput}
                autoComplete="off"
                onChange={(event) => setInviteCodeInput(event.target.value)}
              />
            </label>
          </>
        )}
        {authMode === 'login' && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={rememberInput}
              onChange={(event) => setRememberInput(event.target.checked)}
            />
            {t('Remember this device for 30 days')}
          </label>
        )}
        <button
          className="primary wide"
          disabled={authBusy || !phoneInput.trim() || !passwordInput}
          onClick={() => void (authMode === 'login' ? handleLogin() : handleRegister())}
        >
          {t(authMode === 'login' ? 'Log in' : 'Create account')}
        </button>
        <button
          className="secondary wide"
          disabled={authBusy}
          onClick={() => {
            setError('');
            setAuthMode(authMode === 'login' ? 'register' : 'login');
          }}
        >
          {t(authMode === 'login' ? 'No account yet? Register' : 'Already have an account? Log in')}
        </button>
        <button className="secondary wide" onClick={() => setAuthGate(false)}>
          {t('Continue on this device only')}
        </button>
      </section>
    </div>
  );
  if (authGate)
    return (
      <div className="loading">
        <LogoMark size={52} />
        {authModal}
      </div>
    );
  if ((!d.plan && !d.draft) || setupOpen)
    return (
      <Suspense
        fallback={
          <div className="loading">
            <LogoMark size={52} />
          </div>
        }
      >
        <SetupWizard
          initialProfile={d.profile}
          hasExistingLog={!d.plan && d.sessions.length > 0}
          onComplete={(profile, next) => adoptPlan(profile, next)}
          onQuickStart={quickStart}
          onKeepClassic={() => adoptPlan(undefined, classicPlan())}
          onCancel={d.plan || d.draft ? () => setSetupOpen(false) : undefined}
        />
      </Suspense>
    );
  const draftSetLogs = draft
      ? [...Object.values(draft.sets).flat(), ...(draft.extra ?? []).flatMap((e) => e.sets)]
      : [],
    doneSets = draftSetLogs.filter((s) => s.done).length,
    totalSets = draftSetLogs.length;
  const syncLabel =
    syncStatus.kind === 'local'
      ? t('Local mode')
      : syncStatus.kind === 'syncing'
        ? t('Syncing…')
        : syncStatus.kind === 'offline'
          ? t('Offline · will retry')
          : syncStatus.kind === 'signed-out'
            ? t('Not signed in')
            : t('Synced {time}', {
                time: new Intl.DateTimeFormat(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                }).format(syncStatus.at),
              });
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label={t('Keep Healthy home')}>
          <LogoMark className="brand-symbol" size={40} />
          <span>
            KEEP HEALTHY<span className="brand-sub">{t('HOME STRENGTH, EVERY WEEK')}</span>
          </span>
        </a>
        <div className="sidebar-label">{t('YOUR TRAINING SPACE')}</div>
        <nav>
          {tabs.map((item) => (
            <button
              key={item.id}
              className={tab === item.id ? 'active' : ''}
              onClick={() =>
                item.id === 'courses' ? (location.hash = 'courses') : setTab(item.id)
              }
            >
              <item.icon size={20} />
              <span>{t(item.label)}</span>
              {tab === item.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <div className="small-icon">
            <ShieldCheck size={20} />
          </div>
          <strong>{t('Consistency over intensity.')}</strong>
          <p>{t('Strong enough for the life you love. One session at a time.')}</p>
        </div>
        <button className="profile" onClick={() => setShowSettings(true)}>
          <span className="avatar">{initials(d?.name)}</span>
          <div>
            <strong>{d?.name || t('Your profile')}</strong>
            <span>{t('Your personal programme')}</span>
          </div>
          <Settings size={18} />
        </button>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="mobile-brand">
            <LogoMark className="brand-symbol" size={40} />
            <b>KEEP HEALTHY</b>
          </div>
          <div className="breadcrumb">
            {t('Your training')} <ChevronRight size={13} />{' '}
            <span>{t(tabs.find((item) => item.id === tab)?.label ?? '')}</span>
          </div>
          <div className="sync-controls">
            <div
              className="sync-state"
              title={
                syncStatus.kind === 'local'
                  ? t('Your log is stored only in this browser')
                  : t('Your log syncs across your devices')
              }
            >
              <HardDrive size={15} />
              <span>{syncLabel}</span>
            </div>
            {syncStatus.kind !== 'local' && (
              <button
                className="icon-button sync-button"
                aria-label={t('Sync now')}
                title={t('Sync now')}
                onClick={() => void engineRef.current?.syncNow()}
              >
                <RefreshCw size={16} className={syncStatus.kind === 'syncing' ? 'spin' : ''} />
              </button>
            )}
          </div>
          <button
            className="icon-button"
            aria-label={t('Settings')}
            onClick={() => setShowSettings(true)}
          >
            <Settings size={19} />
          </button>
        </header>
        <main>
          {error && (
            <div className="error-banner">
              <Info size={18} />
              <div>
                {t(error)} <button onClick={() => downloadBackup(d)}>{t('Export backup')}</button>{' '}
                <button onClick={() => setError('')}>{t('Dismiss')}</button>
              </div>
            </div>
          )}
          {tab === 'today' && (
            <TodayTab
              plan={plan}
              data={d}
              save={save}
              day={day}
              now={now}
              planWeek={planWeek}
              draft={draft}
              doneSets={doneSets}
              totalSets={totalSets}
              walkMinutes={walkMinutes}
              onWalkMinutesChange={setWalkMinutes}
              modalOpen={!!modal}
              onOpenPlan={(w) => {
                setPlanWeek(w);
                setTab('plan');
              }}
              onStartWorkout={startWorkout}
              onOpenExercise={setModal}
              onUpdateSet={updateSet}
              onDiscard={() => setDiscard(true)}
              onFinish={() => {
                setAfter(0);
                setEnergy(3);
                setFinish(true);
              }}
              onOpenSettings={() => setShowSettings(true)}
              onToast={setToast}
            />
          )}
          {tab === 'plan' && (
            <PlanTab
              plan={plan}
              data={d}
              draft={draft}
              planWeek={planWeek}
              onPlanWeekChange={setPlanWeek}
              onStartWorkout={startWorkout}
              onOpenExercise={setModal}
              onUpdateSet={updateSet}
              onCreatePlan={() => setSetupOpen(true)}
              onSavePlan={(next) => save({ ...d, plan: next })}
            />
          )}
          {tab === 'quick' && (
            <QuickTab
              profileEquipment={d.profile?.equipment ?? []}
              onStart={quickStart}
              onOpenExercise={setModal}
            />
          )}
          {tab === 'moves' && (
            <MovesTab
              plan={plan}
              data={d}
              save={save}
              filter={filter}
              onFilterChange={setFilter}
              onOpenExercise={setModal}
              onToast={setToast}
            />
          )}
          {tab === 'progress' && (
            <ProgressTab
              plan={plan}
              data={d}
              save={save}
              selectedProgress={selectedProgress}
              onSelectedProgressChange={setSelectedProgress}
              expanded={expanded}
              onExpandedChange={setExpanded}
              onExportCsv={() => exportCsv(d.sessions, plan)}
              onGoToday={() => setTab('today')}
              onLoadSample={loadSample}
              onRequestDelete={setDeleteId}
            />
          )}
          <footer className="page-footer">
            <span>{t('KEEP HEALTHY · OPEN SOURCE · YOUR DATA STAYS ON THIS DEVICE')}</span>
            <span>{t('One session at a time.')}</span>
          </footer>
        </main>
      </div>
      <nav className="mobile-nav">
        {tabs.map((item) => (
          <button
            className={tab === item.id ? 'active' : ''}
            key={item.id}
            onClick={() => (item.id === 'courses' ? (location.hash = 'courses') : setTab(item.id))}
          >
            <item.icon size={21} />
            <span>{t(item.short)}</span>
          </button>
        ))}
      </nav>
      {restEnd > 0 && draft && (
        <div className="rest-timer" role="status">
          <Timer size={22} />
          <div>
            <strong>
              {rest
                ? `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`
                : t('Ready when you are')}
            </strong>
            <span>{t(rest ? 'REST · BREATHE & RECOVER' : 'Rest longer if you need to')}</span>
          </div>
          <button
            aria-label={t('Add 30 seconds rest')}
            onClick={() => setRestEnd(Math.max(Date.now(), restEnd) + 30000)}
          >
            +30s
          </button>
          <button
            className="icon-button"
            aria-label={t('Dismiss rest timer')}
            onClick={() => setRestEnd(0)}
          >
            <X size={18} />
          </button>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {t(toast)}
        </div>
      )}
      {modal && <ExerciseModal exercise={modal} onClose={() => setModal(null)} />}
      {ready && (
        <ReadyModal
          plan={plan}
          type={ready}
          sessions={d.sessions}
          day={day}
          week={week}
          sleep={sleep}
          onSleepChange={setSleep}
          back={back}
          onBackChange={setBack}
          trainingWeek={trainingWeek}
          onTrainingWeekChange={setTrainingWeek}
          warm={warm}
          onWarmChange={setWarm}
          onBegin={begin}
          onClose={() => setReady(null)}
        />
      )}
      {finish && (
        <FinishModal
          checkInLabel={plan.checkInLabel}
          doneSets={doneSets}
          totalSets={totalSets}
          after={after}
          onAfterChange={setAfter}
          energy={energy}
          onEnergyChange={setEnergy}
          notes={notes}
          onNotesChange={setNotes}
          onComplete={complete}
          onClose={() => setFinish(false)}
        />
      )}
      {showSettings && (
        <SettingsModal
          plan={plan}
          onRedoSetup={() => {
            setShowSettings(false);
            setSetupOpen(true);
          }}
          onLoadSample={() => {
            loadSample();
            setShowSettings(false);
            setTab('progress');
          }}
          onReset={() => setConfirmReset(true)}
          data={d}
          save={save}
          startInput={startInput}
          onStartInputChange={setStartInput}
          nameInput={nameInput}
          onNameInputChange={setNameInput}
          onSaveStartDate={() => {
            save({ ...d, startDate: startInput });
            setPlanWeek(weekOfPlan(plan, startInput, day));
            setToast('Programme start updated');
          }}
          onImport={importBackup}
          signedIn={!!authToken}
          phoneTail={signedInTail}
          onOpenLogin={() => {
            setShowSettings(false);
            setAuthGate(true);
          }}
          onLogout={() => void handleLogout()}
          onChangePassword={handleChangePassword}
          onClose={() => setShowSettings(false)}
        />
      )}
      {(deleteId || discard) && (
        <ConfirmModal
          title={discard ? 'Discard this session?' : 'Remove this entry?'}
          body="This removes the entry from your log on this device."
          onCancel={() => {
            setDeleteId(null);
            setDiscard(false);
          }}
          onConfirm={() => {
            if (discard) {
              save({ ...d, draft: null });
              setRestEnd(0);
            } else if (deleteId?.startsWith('walk:'))
              save({ ...d, walks: d.walks.filter((w) => w.id !== deleteId.slice(5)) });
            else save({ ...d, sessions: d.sessions.filter((s) => s.id !== deleteId) });
            setDeleteId(null);
            setDiscard(false);
          }}
        />
      )}
      {confirmReset && (
        <ConfirmModal
          title={t('Reset all data?')}
          body="This permanently clears every session, walk and setting stored in this browser. Export a backup first if you want to keep them."
          confirmLabel="Reset"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            replaceState({ ...initialState(), name: d.name, profile: d.profile, plan: d.plan });
            setConfirmReset(false);
            setShowSettings(false);
            setTab('today');
            setToast('Your log has been reset');
          }}
        />
      )}
    </div>
  );
}
