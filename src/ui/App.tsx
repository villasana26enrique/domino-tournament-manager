import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Crown,
  Download,
  Home,
  Moon,
  Sun,
  X
} from 'lucide-react';
import {
  SwissPairingError,
  type FixedPairsFormat,
  type PairFormationMode,
  type TournamentConfig,
  type TournamentModality,
  type TournamentPlan
} from '../core/index.js';
import { getTournamentModality, type TournamentRecord } from '../application/ports/tournament-repository.js';
import type { RecordMatchResultInput, TournamentService } from '../application/tournament-service.js';
import { I18nProvider, useI18n } from '../i18n/context.js';
import type { Locale } from '../i18n/locale.js';
import {
  APP_AUTHOR,
  APP_COPYRIGHT_YEAR,
  APP_VERSION
} from '../infrastructure/app-metadata.js';
import {
  createClubBrandingStore,
  type ClubBranding
} from '../infrastructure/club-branding-store.js';
import {
  FREE_MAX_PLAYERS,
  PRO_MONETIZATION_ENABLED
} from '../infrastructure/commercial-config.js';
import {
  createLicenseStore,
  type LicenseState
} from '../infrastructure/license-store.js';
import { isTauriRuntime } from '../infrastructure/runtime-repository.js';
import { getAnalyticsController, initAnalytics } from '../infrastructure/analytics.js';
import { resolveSiteRootPrefix } from '../infrastructure/site-paths.js';
import {
  applyThemeToDocument,
  detectInitialTheme,
  saveTheme,
  type ThemeMode
} from '../infrastructure/theme-store.js';
import { usePwaInstall } from './hooks/usePwaInstall.js';
import {
  AnalyticsConsentBanner,
  AnalyticsPrivacyTrigger
} from './components/AnalyticsConsentBanner.js';
import { BackupModal } from './components/BackupModal.js';
import { DeleteTournamentModal } from './components/DeleteTournamentModal.js';
import { DominoLogo } from './components/DominoLogo.js';
import { LeaveTournamentModal } from './components/LeaveTournamentModal.js';
import {
  ProLicenseModal,
  type ProModalGateReason
} from './components/ProLicenseModal.js';
import { ActiveTournamentScreen } from './screens/ActiveTournamentScreen.js';
import { CompletedTournamentScreen } from './screens/CompletedTournamentScreen.js';
import { HomeScreen } from './screens/HomeScreen.js';
import { ModalitiesScreen } from './screens/ModalitiesScreen.js';
import { PreviewScreen } from './screens/PreviewScreen.js';
import { RegistrationScreen } from './screens/RegistrationScreen.js';

type Screen = 'home' | 'register' | 'preview' | 'active' | 'completed' | 'modalities';

function isDemoQueryParam(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
}

export interface AppProps {
  service: TournamentService;
  runtimeLabel: string;
  initialLocale?: Locale;
  licensePublicKey?: string;
  monetizationEnabled?: boolean;
  showDemoTools?: boolean;
}

export function App({
  service,
  runtimeLabel: _runtimeLabel,
  initialLocale,
  licensePublicKey,
  monetizationEnabled,
  showDemoTools
}: AppProps) {
  return (
    <I18nProvider {...(initialLocale ? { initialLocale } : {})}>
      <AppContent
        service={service}
        {...(licensePublicKey ? { licensePublicKey } : {})}
        {...(monetizationEnabled !== undefined ? { monetizationEnabled } : {})}
        {...(showDemoTools !== undefined ? { showDemoTools } : {})}
      />
    </I18nProvider>
  );
}

function AppContent({
  service,
  licensePublicKey,
  monetizationEnabled,
  showDemoTools
}: {
  service: TournamentService;
  licensePublicKey?: string;
  monetizationEnabled?: boolean;
  showDemoTools?: boolean;
}) {
  const { locale, setLocale, t } = useI18n();
  const [theme, setTheme] = useState<ThemeMode>(() => detectInitialTheme());
  const { canInstall, promptInstall } = usePwaInstall();
  const isTauri = isTauriRuntime();
  const rootPrefix = resolveSiteRootPrefix();
  const analyticsController = useMemo(() => getAnalyticsController(), []);
  const appAnalyticsPath =
    typeof window !== 'undefined' ? window.location.pathname : '/app/';
  const appAnalyticsTitle = 'Domino Tournament Manager App';

  useEffect(() => {
    if (isTauri) return;
    initAnalytics({
      pathname: appAnalyticsPath,
      safeTitle: appAnalyticsTitle
    });
  }, [appAnalyticsPath, isTauri]);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    setTheme(next);
  };
  const [screen, setScreen] = useState<Screen>('home');
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [current, setCurrent] = useState<TournamentRecord | null>(null);
  const [previewPlan, setPreviewPlan] = useState<TournamentPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<Screen | null>(null);
  const [pendingDeleteTournament, setPendingDeleteTournament] =
    useState<TournamentRecord | null>(null);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [swissPairingBlocked, setSwissPairingBlocked] = useState(false);

  const licenseStore = useMemo(() => createLicenseStore(undefined, licensePublicKey), [licensePublicKey]);
  const brandingStore = useMemo(() => createClubBrandingStore(), []);
  const [licenseState, setLicenseState] = useState<LicenseState>({ tier: 'free', license: null });
  const [clubBranding, setClubBranding] = useState<ClubBranding>(() => brandingStore.load());
  const [proModalState, setProModalState] = useState<{ reason?: ProModalGateReason } | null>(null);

  const monetizationActive = monetizationEnabled ?? PRO_MONETIZATION_ENABLED;
  const hasProAccess = !monetizationActive || licenseState.tier === 'pro';
  const effectiveBranding =
    monetizationActive && hasProAccess ? clubBranding : undefined;

  useEffect(() => {
    if (!monetizationActive) return;
    let active = true;
    void licenseStore.loadVerifiedLicense().then((state) => {
      if (active) setLicenseState(state);
    });
    return () => {
      active = false;
    };
  }, [licenseStore, monetizationActive]);

  const openProModal = useCallback(
    (reason?: ProModalGateReason) => {
      if (!monetizationActive) return;
      setProModalState(reason ? { reason } : {});
    },
    [monetizationActive]
  );

  const demoToolsEnabled = showDemoTools ?? (import.meta.env.DEV || isDemoQueryParam());

  const refreshList = useCallback(async () => {
    const items = await service.listTournaments();
    setTournaments(items);
  }, [service]);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  const currentRef = useRef<TournamentRecord | null>(null);
  currentRef.current = current;

  useEffect(() => {
    return service.subscribeExternalChanges(() => {
      void (async () => {
        await refreshList();
        const active = currentRef.current;
        if (!active) return;
        const latest = await service.getTournament(active.id);
        if (!latest) {
          setCurrent(null);
          setPreviewPlan(null);
          setScreen('home');
          return;
        }
        if (latest.updatedAt >= active.updatedAt) {
          setCurrent(latest);
        }
      })();
    });
  }, [refreshList, service]);

  const currentRoundRunning = useMemo(() => {
    if (!current || current.status !== 'in_progress') return false;
    const round = current.rounds.find((r) => r.roundNumber === current.currentRoundNumber);
    return round?.timerStartedAtUtcMs !== null && round?.timerStartedAtUtcMs !== undefined;
  }, [current]);

  useEffect(() => {
    if (screen !== 'active' || !currentRoundRunning) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [screen, currentRoundRunning]);

  const liveStandings = useMemo(() => {
    if (!current) return [];
    return service.computeStandingsForRecord(current);
  }, [current, service]);

  const liveFixedPairStandings = useMemo(() => {
    if (!current || getTournamentModality(current) !== 'fixed_pairs') return [];
    return service.computeFixedPairStandingsForRecord(current);
  }, [current, service]);

  async function runAction<T>(fn: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setErrorMessage(null);
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.app.unexpectedError;
      setErrorMessage(msg);
      return null;
    } finally {
      setBusy(false);
    }
  }

  function navigateWithGuard(target: Screen) {
    setErrorMessage(null);
    if (screen === 'active' && current?.status === 'in_progress') {
      setPendingLeaveTarget(target);
      return;
    }
    setScreen(target);
  }

  async function handleCreateTournament(
    name: string,
    options?: {
      modality?: TournamentModality;
      pairFormationMode?: PairFormationMode;
    }
  ): Promise<boolean> {
    const created = await runAction(() => service.createDraft(name, options));
    if (!created) return false;
    const modality = getTournamentModality(created);
    analyticsController.trackKeyEvent({
      name: 'tournament_created',
      modality,
      ...(modality === 'fixed_pairs' && created.pairFormationMode
        ? { pairFormationMode: created.pairFormationMode }
        : {})
    });
    setCurrent(created);
    setPreviewPlan(null);
    await refreshList();
    setScreen('register');
    return true;
  }

  function handleOpenTournament(record: TournamentRecord) {
    setErrorMessage(null);
    setSwissPairingBlocked(false);
    setCurrent(record);
    setPreviewPlan(null);
    if (record.status === 'completed') {
      setScreen('completed');
    } else if (record.status === 'in_progress') {
      setScreen('active');
    } else {
      setScreen('register');
    }
  }

  async function handleConfirmDeleteTournament() {
    if (!pendingDeleteTournament) return;
    const targetId = pendingDeleteTournament.id;
    await runAction(async () => {
      await service.deleteTournament(targetId);
      if (current?.id === targetId) {
        setCurrent(null);
        setPreviewPlan(null);
      }
      await refreshList();
      setPendingDeleteTournament(null);
    });
  }

  async function handleExportBackup() {
    return runAction(() => service.exportBackupPayload());
  }

  async function handleImportBackup(rawJson: string) {
    const summary = await service.importBackupPayload(rawJson);
    await refreshList();
    return summary;
  }

  async function handleAddParticipant(name: string) {
    if (!current) return;
    if (!hasProAccess && current.participants.length >= FREE_MAX_PLAYERS) {
      openProModal('player_limit');
      return;
    }
    const updated = await runAction(() => service.addParticipant(current.id, name));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleAddBulk(rawLines: string) {
    if (!current) return;
    const incomingCount = rawLines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0).length;
    if (!hasProAccess && current.participants.length + incomingCount > FREE_MAX_PLAYERS) {
      openProModal('player_limit');
      return;
    }
    const updated = await runAction(() => service.addParticipantsBulk(current.id, rawLines));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleUpdateParticipant(participantId: string, newName: string) {
    if (!current) return;
    const updated = await runAction(() =>
      service.updateParticipantName(current.id, participantId, newName)
    );
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleRemoveParticipant(participantId: string) {
    if (!current) return;
    const updated = await runAction(() => service.removeParticipant(current.id, participantId));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleSetPairFormationMode(mode: PairFormationMode) {
    if (!current) return;
    const updated = await runAction(() => service.setPairFormationMode(current.id, mode));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleAddFixedPair(player1Name: string, player2Name: string) {
    if (!current) return;
    if (!hasProAccess && current.participants.length + 2 > FREE_MAX_PLAYERS) {
      openProModal('player_limit');
      return;
    }
    const updated = await runAction(() =>
      service.addFixedPair(current.id, player1Name, player2Name)
    );
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleAddFixedPairsBulk(rawLines: string) {
    if (!current) return;
    const incomingLines = rawLines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0).length;
    if (!hasProAccess && current.participants.length + incomingLines * 2 > FREE_MAX_PLAYERS) {
      openProModal('player_limit');
      return;
    }
    const updated = await runAction(() => service.addFixedPairsBulk(current.id, rawLines));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleUpdateFixedPair(pairId: string, player1Name: string, player2Name: string) {
    if (!current) return;
    const updated = await runAction(() =>
      service.updateFixedPair(current.id, pairId, player1Name, player2Name)
    );
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleRemoveFixedPair(pairId: string) {
    if (!current) return;
    const updated = await runAction(() => service.removeFixedPair(current.id, pairId));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleDrawFixedPairs(regenerateSeed = false) {
    if (!current) return;
    const updated = await runAction(() =>
      service.generateRandomFixedPairs(current.id, { regenerateSeed })
    );
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleGoToPreview() {
    if (!current) return;
    const plan = await runAction(() => service.previewTournament(current.id));
    if (plan) {
      const refreshed = await service.getTournament(current.id);
      if (refreshed) {
        setCurrent(refreshed);
        await refreshList();
      }
      setPreviewPlan(plan);
      setScreen('preview');
    }
  }

  async function handleSelectFixedPairsFormat(format: FixedPairsFormat) {
    if (!current) return;
    const result = await runAction(async () => {
      const updated = await service.setFixedPairsFormat(current.id, format);
      const plan = await service.previewTournament(updated.id);
      return { updated, plan };
    });
    if (result) {
      setCurrent(result.updated);
      setPreviewPlan(result.plan);
      await refreshList();
    }
  }

  async function handleUpdateConfig(
    patch: Partial<TournamentConfig>,
    overrideRounds?: number | null
  ) {
    if (!current) return;
    const result = await runAction(async () => {
      const updated = await service.updateConfig(current.id, patch, overrideRounds);
      const plan = await service.previewTournament(updated.id);
      return { updated, plan };
    });
    if (result) {
      setCurrent(result.updated);
      setPreviewPlan(result.plan);
      await refreshList();
    }
  }

  async function handleRegenerateSeed() {
    if (!current) return;
    const result = await runAction(async () => {
      const updated = await service.regenerateSeed(current.id);
      const plan = await service.previewTournament(updated.id);
      return { updated, plan };
    });
    if (result) {
      setCurrent(result.updated);
      setPreviewPlan(result.plan);
      await refreshList();
    }
  }

  async function handleConfirmAndStart() {
    if (!current) return;
    const started = await runAction(() => service.confirmAndStartTournament(current.id));
    if (started) {
      analyticsController.trackKeyEvent({
        name: 'tournament_started',
        modality: getTournamentModality(started),
        playerCount: started.participants.length
      });
      setCurrent(started);
      await refreshList();
      setScreen('active');
    }
  }

  async function handleStartRoundTimer() {
    if (!current) return;
    const updated = await runAction(() => service.startRoundTimer(current.id));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handlePauseRoundTimer() {
    if (!current) return;
    const updated = await runAction(() => service.pauseRoundTimer(current.id));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleExpireRoundTimer() {
    if (!current) return;
    const updated = await runAction(() => service.expireRoundTimerNow(current.id));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  const handleSyncRoundTimer = useCallback(async () => {
    if (!current || current.status !== 'in_progress') return null;
    const outcome = await service.syncRoundTimer(current.id).catch(async (error: unknown) => {
      if (!(error instanceof Error) || error.name !== 'StorageConflictError') throw error;
      // A concurrent score or timer event won. Refresh before evaluating alarms again.
      const latest = await service.getTournament(current.id);
      if (latest && currentRef.current?.id === current.id) setCurrent(latest);
      return null;
    });
    if (!outcome) return null;
    if (outcome.warningTriggered || outcome.expiredTriggered) {
      setCurrent(outcome.record);
      await refreshList();
    }
    return outcome;
  }, [current, refreshList, service]);

  async function handleRecordMatchResult(input: RecordMatchResultInput): Promise<boolean> {
    if (!current) return false;
    setSwissPairingBlocked(false);
    const updated = await runAction(() => service.recordMatchResult(current.id, input));
    if (updated) {
      setCurrent(updated);
      await refreshList();
      return true;
    }
    const latest = await service.getTournament(current.id);
    if (latest && currentRef.current?.id === current.id) setCurrent(latest);
    return false;
  }

  async function handleSimulateRoundResults() {
    if (!current) return;
    setSwissPairingBlocked(false);
    const updated = await runAction(() => service.simulateCurrentRoundResults(current.id));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleCompleteRound() {
    if (!current) return;
    setBusy(true);
    setErrorMessage(null);
    setSwissPairingBlocked(false);
    try {
      const updated = await service.completeRoundAndAdvance(current.id, {
        expectedRoundNumber: current.currentRoundNumber
      });
      setCurrent(updated);
      await refreshList();
      if (updated.status === 'completed') {
        analyticsController.trackKeyEvent({
          name: 'tournament_completed',
          modality: getTournamentModality(updated),
          roundsPlayed: updated.rounds.length
        });
        setScreen('completed');
      }
    } catch (err) {
      if (err instanceof SwissPairingError && err.reason === 'proven_impossible') {
        setSwissPairingBlocked(true);
      }
      const msg = err instanceof Error ? err.message : t.app.unexpectedError;
      setErrorMessage(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalizeSwissEarly() {
    if (!current) return;
    const completed = await runAction(() => service.finalizeSwissTournamentEarly(current.id));
    if (completed) {
      setSwissPairingBlocked(false);
      setCurrent(completed);
      await refreshList();
      analyticsController.trackKeyEvent({
        name: 'tournament_completed',
        modality: getTournamentModality(completed),
        roundsPlayed: completed.rounds.length
      });
      setScreen('completed');
    }
  }

  async function handleSubstitutePlayer(participantId: string, substituteName: string) {
    if (!current) return;
    const updated = await runAction(() =>
      service.substituteActivePlayer(current.id, participantId, substituteName)
    );
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  async function handleWithdrawPlayer(participantId: string) {
    if (!current) return;
    const updated = await runAction(() => service.withdrawActivePlayer(current.id, participantId));
    if (updated) {
      setCurrent(updated);
      await refreshList();
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900">
      {/* Top Navigation */}
      <header className="no-print sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-2 px-3 py-2 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-3">
          <button
            type="button"
            onClick={() => navigateWithGuard('home')}
            aria-label={t.app.title}
            className="flex min-w-0 items-center gap-2 text-left sm:gap-3"
          >
            <DominoLogo className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
            <div className="min-w-0">
              <p className="text-xs font-bold leading-tight tracking-tight text-stone-900 sm:text-sm">
                {t.app.title}
              </p>
              <p className="hidden truncate text-[11px] text-stone-500 md:block">
                {t.app.subtitle}
              </p>
            </div>
          </button>

          <nav className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 sm:ml-0 sm:flex-nowrap sm:gap-2">
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                aria-label={t.app.installApp}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-100 sm:gap-1.5 sm:px-3 sm:text-xs"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>{t.app.installApp}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateWithGuard('home')}
              aria-label={t.app.homeNav}
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                screen === 'home'
                  ? 'bg-emerald-900 text-white'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Home className="h-3.5 w-3.5 shrink-0" />
              <span>{t.app.homeNav}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateWithGuard('modalities')}
              aria-label={t.app.modalitiesNav}
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                screen === 'modalities'
                  ? 'bg-emerald-900 text-white'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">{t.app.modalitiesShortNav}</span>
              <span className="hidden sm:inline">{t.app.modalitiesNav}</span>
            </button>

            {monetizationActive && (
              <button
                type="button"
                onClick={() => openProModal()}
                aria-label={hasProAccess ? t.app.proActive : t.app.getPro}
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-bold transition sm:gap-1.5 sm:px-3 ${
                  hasProAccess
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    : 'bg-amber-400 text-stone-950 hover:bg-amber-300'
                }`}
              >
                <Crown className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {hasProAccess ? t.app.proActive : t.app.getPro}
                </span>
                <span className="sm:hidden">{t.app.proActive}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.app.switchToLight : t.app.switchToDark}
              title={theme === 'dark' ? t.app.switchToLight : t.app.switchToDark}
              aria-pressed={theme === 'dark'}
              className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-stone-100 p-1.5 text-stone-600 transition hover:bg-stone-200 hover:text-stone-900"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-stone-700" />
              )}
            </button>

            <div
              role="group"
              aria-label="Language / Idioma"
              className="inline-flex rounded-xl border border-stone-200 bg-stone-100 p-0.5 text-[11px] font-bold"
            >
              {(['en', 'es'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={locale === code}
                  onClick={() => setLocale(code)}
                  className={`rounded-lg px-1.5 py-1 uppercase transition sm:px-2 ${
                    locale === code
                      ? 'bg-white text-emerald-900 shadow-xs'
                      : 'text-stone-500 hover:text-stone-900'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-3 py-5 sm:px-6 sm:py-8">
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label={t.app.closeAlert}
              className="rounded-lg p-1 hover:bg-rose-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {screen === 'home' && (
          <HomeScreen
            tournaments={tournaments}
            busy={busy}
            isPro={hasProAccess}
            showProCard={monetizationActive}
            onCreateTournament={handleCreateTournament}
            onOpenTournament={handleOpenTournament}
            onRequestDeleteTournament={(item) => setPendingDeleteTournament(item)}
            onOpenBackup={() => setBackupModalOpen(true)}
            onOpenModalities={() => setScreen('modalities')}
            onOpenProModal={(reason) => openProModal(reason)}
          />
        )}

        {screen === 'register' && current && (
          <RegistrationScreen
            tournament={current}
            busy={busy}
            isPro={hasProAccess}
            onBackHome={() => setScreen('home')}
            onAddParticipant={handleAddParticipant}
            onAddBulk={handleAddBulk}
            onUpdateParticipant={handleUpdateParticipant}
            onRemoveParticipant={handleRemoveParticipant}
            onSetPairFormationMode={handleSetPairFormationMode}
            onAddFixedPair={handleAddFixedPair}
            onAddFixedPairsBulk={handleAddFixedPairsBulk}
            onUpdateFixedPair={handleUpdateFixedPair}
            onRemoveFixedPair={handleRemoveFixedPair}
            onDrawFixedPairs={handleDrawFixedPairs}
            onGoToPreview={handleGoToPreview}
            onOpenProModal={(reason) => openProModal(reason)}
          />
        )}

        {screen === 'preview' && current && previewPlan && (
          <PreviewScreen
            tournament={current}
            plan={previewPlan}
            busy={busy}
            isPro={hasProAccess}
            {...(effectiveBranding ? { clubBranding: effectiveBranding } : {})}
            onEditParticipants={() => setScreen('register')}
            onSelectFixedPairsFormat={handleSelectFixedPairsFormat}
            onUpdateConfig={handleUpdateConfig}
            onRegenerateSeed={handleRegenerateSeed}
            onConfirmAndStart={handleConfirmAndStart}
          />
        )}

        {screen === 'active' && current && (
          <ActiveTournamentScreen
            tournament={current}
            standings={liveStandings}
            fixedPairStandings={liveFixedPairStandings}
            swissPairingBlocked={swissPairingBlocked}
            busy={busy}
            isPro={hasProAccess}
            {...(effectiveBranding ? { clubBranding: effectiveBranding } : {})}
            showDemoTools={demoToolsEnabled}
            onRequestLeave={() => navigateWithGuard('home')}
            onStartRoundTimer={handleStartRoundTimer}
            onPauseRoundTimer={handlePauseRoundTimer}
            onExpireRoundTimer={handleExpireRoundTimer}
            onSyncRoundTimer={handleSyncRoundTimer}
            onRecordMatchResult={handleRecordMatchResult}
            onSimulateRoundResults={handleSimulateRoundResults}
            onCompleteRound={handleCompleteRound}
            onFinalizeSwissEarly={handleFinalizeSwissEarly}
            onSubstitutePlayer={handleSubstitutePlayer}
            onWithdrawPlayer={handleWithdrawPlayer}
          />
        )}

        {screen === 'completed' && current && (
          <CompletedTournamentScreen
            tournament={current}
            standings={liveStandings}
            fixedPairStandings={liveFixedPairStandings}
            isPro={hasProAccess}
            {...(effectiveBranding ? { clubBranding: effectiveBranding } : {})}
            onBackHome={() => setScreen('home')}
            onExportBackup={handleExportBackup}
            onOpenProModal={(reason) => openProModal(reason)}
          />
        )}

        {screen === 'modalities' && <ModalitiesScreen onBackHome={() => setScreen('home')} />}
      </main>

      <footer className="no-print border-t border-stone-200 bg-white/80">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-3 py-4 text-center text-xs text-stone-500 sm:flex-row sm:px-6 sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 sm:justify-start">
            <p className="font-medium text-stone-600">
              {t.app.title} · v{APP_VERSION}
            </p>
            <p>
              © {APP_COPYRIGHT_YEAR} {APP_AUTHOR} · {t.app.footerLicense}
            </p>
          </div>
          {!isTauri && (
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <a
                href={locale === 'es' ? `${rootPrefix}?view=landing` : `${rootPrefix}en/`}
                className="font-medium text-emerald-800 hover:underline"
              >
                {t.app.footerAbout}
              </a>
              <a
                href={locale === 'es' ? `${rootPrefix}guia/` : `${rootPrefix}en/guide/`}
                className="hover:text-stone-900 hover:underline"
              >
                {t.app.footerGuide}
              </a>
              <AnalyticsPrivacyTrigger
                controller={analyticsController}
                pagePath={appAnalyticsPath}
                pageTitle={appAnalyticsTitle}
              />
            </div>
          )}
        </div>
      </footer>

      {!isTauri && (
        <AnalyticsConsentBanner
          controller={analyticsController}
          pagePath={appAnalyticsPath}
          pageTitle={appAnalyticsTitle}
        />
      )}

      {pendingLeaveTarget && current && (
        <LeaveTournamentModal
          tournamentName={current.name}
          timerRunning={currentRoundRunning}
          onStay={() => setPendingLeaveTarget(null)}
          onConfirmLeave={() => {
            const target = pendingLeaveTarget;
            setPendingLeaveTarget(null);
            setScreen(target);
          }}
        />
      )}

      {pendingDeleteTournament && (
        <DeleteTournamentModal
          tournament={pendingDeleteTournament}
          busy={busy}
          onCancel={() => setPendingDeleteTournament(null)}
          onConfirmDelete={handleConfirmDeleteTournament}
        />
      )}

      {backupModalOpen && (
        <BackupModal
          busy={busy}
          tournamentCount={tournaments.length}
          onClose={() => setBackupModalOpen(false)}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
        />
      )}

      {monetizationActive && proModalState && (
        <ProLicenseModal
          isPro={licenseState.tier === 'pro'}
          license={licenseState.license}
          clubBranding={clubBranding}
          {...(proModalState.reason ? { reason: proModalState.reason } : {})}
          onClose={() => setProModalState(null)}
          onActivateLicense={async (rawKey) => {
            const res = await licenseStore.activateLicense(rawKey);
            if (res.valid) {
              setLicenseState({ tier: 'pro', license: res.license });
            }
            return res;
          }}
          onDeactivateLicense={() => {
            licenseStore.clearLicense();
            setLicenseState({ tier: 'free', license: null });
          }}
          onSaveClubBranding={(branding) => {
            const saved = brandingStore.save(branding);
            setClubBranding(saved);
          }}
        />
      )}
    </div>
  );
}
