import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Coffee,
  Download,
  Edit3,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  Maximize2,
  ScrollText,
  Search,
  ShieldCheck,
  Table2,
  UserMinus,
  UserPlus,
  Users
} from 'lucide-react';
import { formatPlayerSeatCode, type FixedPairStandingRow, type MatchEndReason, type StandingRow } from '../../core/index.js';
import {
  getTournamentModality,
  type PersistedMatch,
  type TournamentRecord
} from '../../application/ports/tournament-repository.js';
import type { RecordMatchResultInput, SyncTimerOutcome } from '../../application/tournament-service.js';
import type { ClubBranding } from '../../infrastructure/club-branding-store.js';
import { downloadRulesPdf, downloadTableSheetsPdf } from '../../infrastructure/pdf-exporter.js';
import { setKeepAwake } from '../../infrastructure/power-manager.js';
import { useI18n } from '../../i18n/context.js';
import {
  formatActiveRoundProgress,
  localizeRulesDocument,
  localizeStageName
} from '../../i18n/domain-labels.js';
import { AssignmentsModal } from '../components/AssignmentsModal.js';
import { EliminationBracketView } from '../components/EliminationBracketView.js';
import { MatchResultModal } from '../components/MatchResultModal.js';
import { ProjectionView } from '../components/ProjectionView.js';
import { RoundTimerPanel } from '../components/RoundTimerPanel.js';
import { StandingsTable, TeamStandingsTable } from '../components/StandingsTable.js';

type TabId = 'tables' | 'standings' | 'bracket' | 'participants' | 'rules_audit';

interface ActiveTournamentScreenProps {
  tournament: TournamentRecord;
  standings: StandingRow[];
  fixedPairStandings?: FixedPairStandingRow[];
  swissPairingBlocked?: boolean;
  busy: boolean;
  isPro?: boolean;
  clubBranding?: ClubBranding;
  showDemoTools?: boolean;
  onRequestLeave: () => void;
  onStartRoundTimer: () => Promise<void>;
  onPauseRoundTimer: () => Promise<void>;
  onExpireRoundTimer: () => Promise<void>;
  onSyncRoundTimer: () => Promise<SyncTimerOutcome | null>;
  onRecordMatchResult: (input: RecordMatchResultInput) => Promise<boolean>;
  onSimulateRoundResults: () => Promise<void>;
  onCompleteRound: () => Promise<void>;
  onFinalizeSwissEarly?: () => Promise<void>;
  onSubstitutePlayer: (participantId: string, substituteName: string) => Promise<void>;
  onWithdrawPlayer: (participantId: string) => Promise<void>;
}

export function ActiveTournamentScreen({
  tournament,
  standings,
  fixedPairStandings = [],
  swissPairingBlocked = false,
  busy,
  isPro = false,
  clubBranding,
  showDemoTools = false,
  onRequestLeave,
  onStartRoundTimer,
  onPauseRoundTimer,
  onExpireRoundTimer,
  onSyncRoundTimer,
  onRecordMatchResult,
  onSimulateRoundResults,
  onCompleteRound,
  onFinalizeSwissEarly,
  onSubstitutePlayer,
  onWithdrawPlayer
}: ActiveTournamentScreenProps) {
  const { locale, t } = useI18n();
  const [activeTab, setActiveTab] = useState<TabId>('tables');
  const [editingMatch, setEditingMatch] = useState<PersistedMatch | null>(null);
  const [confirmEarlyOpen, setConfirmEarlyOpen] = useState(false);
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const [tableFilter, setTableFilter] = useState('');
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [subTargetId, setSubTargetId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [withdrawTargetId, setWithdrawTargetId] = useState<string | null>(null);
  const tableButtonRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const advanceButtonRef = useRef<HTMLButtonElement | null>(null);

  const isFixedPairs = getTournamentModality(tournament) === 'fixed_pairs';
  const isSwiss = isFixedPairs && tournament.fixedPairsFormat === 'swiss';
  const isIndividualSwiss = !isFixedPairs && tournament.config.format === 'individual_swiss';
  const isProgressiveSwiss = isSwiss || isIndividualSwiss;

  useEffect(() => {
    if (!swissPairingBlocked) {
      setConfirmEarlyOpen(false);
    }
  }, [swissPairingBlocked]);
  const participantById = new Map(tournament.participants.map((p) => [p.id, p]));
  const pairById = new Map((tournament.fixedPairs ?? []).map((pair) => [pair.id, pair]));
  const nameOf = (id: string) => {
    const p = participantById.get(id);
    return p ? `#${p.number} ${p.displayName}` : id;
  };
  const seatDisplayName = (participantId: string, side: 'A' | 'B') => {
    const p = participantById.get(participantId);
    if (!p) return participantId;
    if (isFixedPairs) return `#${p.number} ${p.displayName}`;
    return `${formatPlayerSeatCode(p.number, side)} · ${p.displayName}`;
  };
  const pairSideLabel = (pairId: string | undefined, fallback: string) => {
    if (!isFixedPairs || !pairId) return fallback;
    const pair = pairById.get(pairId);
    return pair ? t.active.pairLabel(pair.number) : fallback;
  };

  const currentRound =
    tournament.rounds.find((r) => r.roundNumber === tournament.currentRoundNumber) ??
    tournament.rounds[tournament.rounds.length - 1];
  const roundByNumber = new Map(tournament.rounds.map((r) => [r.roundNumber, r]));

  const currentStageName = localizeStageName(
    currentRound?.stageName ?? `Ronda ${tournament.currentRoundNumber}`,
    locale
  );

  const isTimerRunning =
    currentRound?.timerStartedAtUtcMs !== null && currentRound?.timerStartedAtUtcMs !== undefined;

  useEffect(() => {
    const shouldKeepAwake = isTimerRunning || projectionOpen;
    void setKeepAwake(shouldKeepAwake);
    return () => {
      void setKeepAwake(false);
    };
  }, [isTimerRunning, projectionOpen]);

  const pendingMatchesCount = currentRound
    ? currentRound.matches.filter((m) => m.status !== 'completed').length
    : 0;
  const allMatchesRecorded = currentRound !== undefined && pendingMatchesCount === 0;

  const isFinalStage =
    currentRound !== undefined &&
    (currentRound.phase === 'final' ||
      currentRound.roundNumber >= tournament.plannedRounds);

  const hasBracket =
    !isFixedPairs &&
    tournament.config.format === 'qualifying_elimination' &&
    tournament.eliminationStages !== null;

  const localizedRules = tournament.ruleSnapshot
    ? localizeRulesDocument(
        tournament.ruleSnapshot,
        tournament.config,
        tournament.eliminationStages,
        locale
      )
    : null;

  async function handleSaveMatchResult(input: {
    matchId: string;
    pairAScore: number;
    pairBScore: number;
    endedBy: MatchEndReason;
    reason?: string;
  }): Promise<boolean> {
    if (!editingMatch) return false;
    const ok = await onRecordMatchResult({ ...input, expectedRecordedAt: editingMatch.recordedAt });
    if (ok) {
      setEditingMatch(null);
      window.requestAnimationFrame(() => {
        const matches = currentRound?.matches ?? [];
        const otherPending = matches.find(
          (m) => m.id !== input.matchId && m.status !== 'completed'
        );
        const target = otherPending
          ? tableButtonRefs.current.get(otherPending.id)
          : tableButtonRefs.current.get(input.matchId) ?? advanceButtonRef.current;
        target?.focus({ preventScroll: true });
      });
    }
    return ok;
  }

  async function handleConfirmSubstitute(e: FormEvent) {
    e.preventDefault();
    if (!subTargetId || !subName.trim()) return;
    await onSubstitutePlayer(subTargetId, subName);
    setSubTargetId(null);
    setSubName('');
  }

  async function handleConfirmWithdraw(participantId: string) {
    await onWithdrawPlayer(participantId);
    setWithdrawTargetId(null);
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      {/* Compact Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 sm:items-center">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onRequestLeave}
            className="mb-1 inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.active.leaveHome}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-bold text-stone-900 sm:text-2xl">
              {tournament.name}
            </h1>
            <span className="hidden items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 sm:inline-flex">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t.active.startedBadge}
            </span>
            <span className="hidden items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-medium text-emerald-900 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
              {t.active.autoSaveBadge}
            </span>
          </div>

          <p className="mt-0.5 text-xs text-stone-500 sm:text-sm">
            {formatActiveRoundProgress(
              tournament,
              currentRound,
              locale,
              tournament.config.targetScore,
              t.active.roundProgress
            )}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
          {currentRound && (
            <>
              <button
                type="button"
                onClick={() => setAssignmentsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 shadow-xs transition hover:bg-stone-100 sm:px-3.5 sm:py-2"
              >
                <ClipboardList className="h-3.5 w-3.5 text-emerald-700" />
                {t.active.viewAssignmentsButton}
              </button>
              <button
                type="button"
                onClick={() => setProjectionOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 shadow-xs transition hover:bg-stone-100 sm:px-3.5 sm:py-2"
              >
                <Maximize2 className="h-3.5 w-3.5 text-emerald-700" />
                {t.active.projectionButton}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Persistent Round Timer */}
      {currentRound && (
        <RoundTimerPanel
          round={currentRound}
          warningBeforeEndSeconds={tournament.config.warningBeforeEndSeconds}
          busy={busy}
          onStartOrResume={onStartRoundTimer}
          onPause={onPauseRoundTimer}
          onExpireNow={onExpireRoundTimer}
          onSyncTimer={onSyncRoundTimer}
        />
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-stone-200 pb-1.5 sm:gap-2 sm:pb-2">
        {(
          [
            { id: 'tables', label: t.active.tabs.tables, icon: Table2 },
            { id: 'standings', label: t.active.tabs.standings, icon: Award },
            ...(hasBracket
              ? [{ id: 'bracket', label: t.active.tabs.bracket, icon: GitBranch } as const]
              : []),
            {
              id: 'participants',
              label: isFixedPairs ? t.active.tabs.fixedPairsTab : t.active.tabs.participants,
              icon: Users
            },
            { id: 'rules_audit', label: t.active.tabs.rulesAudit, icon: ScrollText }
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition sm:px-4 sm:py-2 ${
                active
                  ? 'bg-emerald-900 text-white shadow-xs'
                  : 'bg-white text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              {tab.id === 'rules_audit' && tournament.resultAuditLogs.length > 0 && (
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                  {tournament.resultAuditLogs.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Tables FIRST, then byes & single Advance Bar at bottom */}
      {activeTab === 'tables' && currentRound && (
        <div className={`space-y-4 ${allMatchesRecorded ? 'pb-24 sm:pb-0' : ''}`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {currentRound.matches
              .filter((m) => {
                const q = tableFilter.trim().toLowerCase();
                if (!q) return true;
                const haystack = [
                  `mesa ${m.tableNumber}`,
                  `table ${m.tableNumber}`,
                  seatDisplayName(m.pairA[0], 'A'),
                  seatDisplayName(m.pairA[1], 'A'),
                  seatDisplayName(m.pairB[0], 'B'),
                  seatDisplayName(m.pairB[1], 'B')
                ]
                  .join(' ')
                  .toLowerCase();
                return haystack.includes(q);
              })
              .map((m) => {
              const completed = m.status === 'completed';
              const isDraw = m.outcome === 'draw';
              return (
                <article
                  key={m.id}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 shadow-xs ${
                    completed ? 'border-emerald-200 bg-white' : 'border-stone-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-emerald-900 px-2.5 py-0.5 text-xs font-bold text-white">
                        {t.active.tableLabel(m.tableNumber)}
                      </span>
                      {completed ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          {isDraw
                            ? t.active.drawScore(m.pairAScore ?? 0, m.pairBScore ?? 0)
                            : `${m.pairAScore} - ${m.pairBScore}`}
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                          {t.active.pendingBadge}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div
                        className={`flex items-center justify-between rounded-xl px-2.5 py-2 ${
                          m.winnerPair === 'A'
                            ? 'bg-emerald-100/80 ring-1 ring-emerald-300'
                            : 'bg-emerald-50/70'
                        }`}
                      >
                        <div>
                          <p className="text-[10px] font-bold text-emerald-800 uppercase">
                            {pairSideLabel(m.pairAId, t.active.pairA)}{' '}
                            {m.winnerPair === 'A' ? t.active.winnerTag : ''}
                          </p>
                          <p className="font-medium text-stone-900">{seatDisplayName(m.pairA[0], 'A')}</p>
                          <p className="font-medium text-stone-900">{seatDisplayName(m.pairA[1], 'A')}</p>
                        </div>
                        {completed && (
                          <span className="text-xl font-extrabold text-stone-900 tabular-nums">
                            {m.pairAScore}
                          </span>
                        )}
                      </div>

                      <div
                        className={`flex items-center justify-between rounded-xl px-2.5 py-2 ${
                          m.winnerPair === 'B'
                            ? 'bg-emerald-100/80 ring-1 ring-emerald-300'
                            : 'bg-stone-100'
                        }`}
                      >
                        <div>
                          <p className="text-[10px] font-bold text-stone-600 uppercase">
                            {pairSideLabel(m.pairBId, t.active.pairB)}{' '}
                            {m.winnerPair === 'B' ? t.active.winnerTag : ''}
                          </p>
                          <p className="font-medium text-stone-900">{seatDisplayName(m.pairB[0], 'B')}</p>
                          <p className="font-medium text-stone-900">{seatDisplayName(m.pairB[1], 'B')}</p>
                        </div>
                        {completed && (
                          <span className="text-xl font-extrabold text-stone-900 tabular-nums">
                            {m.pairBScore}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    ref={(el) => {
                      tableButtonRefs.current.set(m.id, el);
                    }}
                    type="button"
                    disabled={busy}
                    onClick={() => setEditingMatch(m)}
                    className={`mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      completed
                        ? 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                        : 'bg-emerald-800 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {completed ? (
                      <>
                        <Edit3 className="h-3.5 w-3.5" />
                        {t.active.correctResult}
                      </>
                    ) : (
                      t.active.recordResult
                    )}
                  </button>
                </article>
              );
            })}
          </div>

          {currentRound.byes.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5">
              <p className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <Coffee className="h-4 w-4 text-amber-700" />
                {isFixedPairs
                  ? t.active.restingPairTitle(currentStageName)
                  : tournament.config.format === 'qualifying_elimination' &&
                      currentRound.roundNumber === 1
                    ? t.active.r1ByesQualifying
                    : t.active.byesRegular(currentStageName)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {isFixedPairs && (currentRound.byePairIds?.length ?? 0) > 0
                  ? currentRound.byePairIds!.map((pairId) => {
                      const pair = pairById.get(pairId);
                      return (
                        <span
                          key={pairId}
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800"
                        >
                          {pair ? `#${pair.number} ${pair.displayName}` : pairId}
                        </span>
                      );
                    })
                  : currentRound.byes.map((id) => (
                      <span
                        key={id}
                        className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800"
                      >
                        {nameOf(id)}
                      </span>
                    ))}
              </div>
            </div>
          )}

          {/* Same-jornada completed turns (allows correction before next jornada is generated) */}
          {isProgressiveSwiss &&
            (() => {
              const currentCycle = currentRound.cycleNumber ?? currentRound.roundNumber;
              const earlierTurnsInCycle = tournament.rounds.filter(
                (r) =>
                  r.roundNumber < currentRound.roundNumber &&
                  (r.cycleNumber ?? r.roundNumber) === currentCycle
              );
              if (earlierTurnsInCycle.length === 0) return null;
              return (
                <details className="group rounded-2xl border border-stone-200 bg-white">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-stone-700">
                    <span>{t.active.previousTurnsToggle(earlierTurnsInCycle.length)}</span>
                    <ChevronDown className="h-4 w-4 text-stone-400 transition group-open:rotate-180" />
                  </summary>
                  <div className="space-y-2 border-t border-stone-100 p-3.5">
                    {earlierTurnsInCycle.map((turnRound) => (
                      <div key={turnRound.id} className="space-y-1.5">
                        <p className="text-[11px] font-bold text-stone-500 uppercase">
                          {localizeStageName(turnRound.stageName, locale)}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {turnRound.matches.map((m) => (
                            <div
                              key={m.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-stone-900">
                                  {t.active.tableLabel(m.tableNumber)}: {pairSideLabel(m.pairAId, t.active.pairA)}{' '}
                                  {m.pairAScore}-{m.pairBScore} {pairSideLabel(m.pairBId, t.active.pairB)}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setEditingMatch(m)}
                                className="shrink-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                              >
                                {t.active.correctResult}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              );
            })()}

          {/* Exceptional Early Termination on Proven Mathematical Impossibility */}
          {isProgressiveSwiss && swissPairingBlocked && onFinalizeSwissEarly && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <p className="font-bold">{t.active.swissEarlyTitle}</p>
                    <p className="mt-0.5 leading-relaxed text-amber-900">
                      {isIndividualSwiss ? t.active.individualSwissEarlyBody : t.active.swissEarlyBody}
                    </p>
                  </div>

                  {!confirmEarlyOpen ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmEarlyOpen(true)}
                      className="rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-xs hover:bg-amber-100"
                    >
                      {t.active.swissEarlyAction}
                    </button>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-amber-300 bg-white p-3">
                      <p className="font-semibold text-stone-900">{t.active.swissEarlyConfirmTitle}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onFinalizeSwissEarly()}
                          className="rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-800"
                        >
                          {t.active.swissEarlyConfirmAction}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmEarlyOpen(false)}
                          className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                        >
                          {t.active.swissEarlyCancel}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Optional secondary sheets shortcut (below tables to keep mobile play focused) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs">
            {currentRound.matches.length >= 10 ? (
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={tableFilter}
                  onChange={(e) => setTableFilter(e.target.value)}
                  placeholder={t.active.quickTableFilterPlaceholder}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pr-3 pl-8 text-base text-stone-900 sm:text-xs"
                />
              </div>
            ) : (
              <span className="text-[11px] text-stone-500">{t.active.optionalPrintHint}</span>
            )}
            <button
              type="button"
              disabled={currentRound.matches.length === 0}
              onClick={() =>
                void downloadTableSheetsPdf(tournament, {
                  locale,
                  roundNumber: currentRound.roundNumber,
                  scope: isProgressiveSwiss ? 'jornada' : 'turn',
                  isPro,
                  ...(clubBranding ? { clubBranding } : {})
                })
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
            >
              <FileText className="h-3.5 w-3.5 text-emerald-700" />
              {t.active.downloadTableSheetsPdf}
            </button>
          </div>

          {/* Single Advance Action below tables (sticky bottom bar on mobile once ready) */}
          <div
            className={
              allMatchesRecorded
                ? 'fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-emerald-200 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:static sm:z-auto sm:rounded-2xl sm:border sm:border-emerald-200 sm:bg-white sm:p-4 sm:shadow-xs sm:backdrop-blur-none'
                : 'flex flex-col justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 sm:flex-row sm:items-center sm:p-4'
            }
          >
            <div className="min-w-0 text-xs text-stone-600">
              {allMatchesRecorded ? (
                <span className="block truncate font-semibold text-emerald-800">
                  {t.active.allMatchesDone(currentStageName)}
                </span>
              ) : (
                <span>{t.active.pendingMatches(pendingMatchesCount)}</span>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              {!allMatchesRecorded && showDemoTools && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSimulateRoundResults()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-amber-600" />
                  {t.active.simulateButton}
                </button>
              )}

              <button
                ref={advanceButtonRef}
                type="button"
                disabled={busy || !allMatchesRecorded}
                onClick={() => void onCompleteRound()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
              >
                {isFinalStage ? t.active.finalizeTournament : t.active.closeAndAdvance}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Live standings */}
      {activeTab === 'standings' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">{t.active.standingsTitle}</h2>
            <span className="text-xs text-stone-500">{t.active.standingsHint}</span>
          </div>
          {isFixedPairs ? (
            <TeamStandingsTable
              rows={fixedPairStandings}
              highlightTopCount={1}
              showBuchholz={isSwiss}
            />
          ) : (
            <StandingsTable
              rows={standings}
              highlightTopCount={
                tournament.config.format === 'qualifying_elimination' &&
                tournament.eliminationStages?.[
                  currentRound?.roundNumber ? currentRound.roundNumber - 1 : 0
                ]
                  ? tournament.eliminationStages[currentRound!.roundNumber - 1]!.advancesCount
                  : 1
              }
            />
          )}
        </div>
      )}

      {/* Tab 2b: Visual Bracket */}
      {activeTab === 'bracket' && hasBracket && (
        <EliminationBracketView
          tournament={tournament}
          standings={standings}
          nameOf={nameOf}
          theme="light"
        />
      )}

      {/* Tab 3: Players / Fixed Pairs */}
      {activeTab === 'participants' && isFixedPairs && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 text-xs text-stone-600">
            {isSwiss ? t.active.fixedPairsHelpSwiss : t.active.fixedPairsHelp}
          </div>
          <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
            {(tournament.fixedPairs ?? []).map((pair) => (
              <div
                key={pair.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <div className="flex items-center gap-2.5">
                  <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs font-bold text-stone-700">
                    #{pair.number}
                  </span>
                  <span className="text-sm font-semibold text-stone-900">{pair.displayName}</span>
                </div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                  {t.active.statusActive}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'participants' && !isFixedPairs && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 text-xs text-stone-600">
            {t.active.participantsHelp}
          </div>

          <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
            {tournament.participants.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs font-bold text-stone-700">
                    #{p.number}
                  </span>
                  <span className="text-sm font-semibold text-stone-900">{p.displayName}</span>
                  {p.status === 'active' && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                      {t.active.statusActive}
                    </span>
                  )}
                  {p.status === 'eliminated' && (
                    <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                      {t.active.statusEliminated(p.eliminatedAfterRound ?? 0)}
                    </span>
                  )}
                  {p.status === 'withdrawn' && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                      {t.active.statusWithdrawn(p.withdrawnAfterRound ?? 0)}
                    </span>
                  )}
                  {p.isSubstitute && (
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                      {t.active.substitutedFor(p.substitutedForName ?? '')}
                    </span>
                  )}
                </div>

                {p.status === 'active' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSubTargetId(p.id);
                        setSubName('');
                        setWithdrawTargetId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-emerald-700" />
                      {t.active.substituteBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setWithdrawTargetId(p.id);
                        setSubTargetId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      {t.active.withdrawBtn}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {subTargetId && (
            <form
              onSubmit={handleConfirmSubstitute}
              className="flex flex-col gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 sm:flex-row sm:items-end"
            >
              <label className="flex-1 space-y-1 text-xs font-semibold text-emerald-950">
                <span>{t.active.subNameLabel(nameOf(subTargetId))}</span>
                <input
                  type="text"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder={t.active.subPlaceholder}
                  className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-stone-900"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSubTargetId(null)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700"
                >
                  {t.active.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy || !subName.trim()}
                  className="rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
                >
                  {t.active.confirmSub}
                </button>
              </div>
            </form>
          )}

          {withdrawTargetId && (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 sm:flex-row sm:items-center">
              <p className="text-xs text-rose-900">
                {t.active.withdrawConfirmPrefix} <strong>{nameOf(withdrawTargetId)}</strong>?{' '}
                {t.active.withdrawConfirmSuffix}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setWithdrawTargetId(null)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
                >
                  {t.active.cancel}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmWithdraw(withdrawTargetId)}
                  className="rounded-xl bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  {t.active.confirmWithdraw}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Locked Rules & Audit Log */}
      {activeTab === 'rules_audit' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {localizedRules && (
            <section className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
                  <ScrollText className="h-4 w-4 text-emerald-700" />
                  {t.active.frozenRulesTitle}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    downloadRulesPdf(tournament.name, localizedRules, tournament.seed, locale, {
                      isPro,
                      ...(clubBranding ? { clubBranding } : {})
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.active.downloadRulesPdf}
                </button>
              </div>
              <p className="mt-2 rounded-xl bg-stone-50 p-3 text-xs leading-relaxed text-stone-700">
                {localizedRules.summary}
              </p>
              <div className="mt-4 space-y-3">
                {localizedRules.sections.map((sec) => (
                  <div key={sec.id} className="space-y-1">
                    <h3 className="text-xs font-bold text-stone-900">{sec.title}</h3>
                    <ul className="space-y-1 pl-4 text-xs text-stone-600">
                      {sec.items.map((item) => (
                        <li key={item} className="list-disc">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <History className="h-4 w-4 text-emerald-700" />
              {t.active.auditTitle}
            </h2>
            {tournament.resultAuditLogs.length === 0 ? (
              <p className="mt-3 text-xs text-stone-500">{t.active.noAuditLogs}</p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-xs">
                {[...tournament.resultAuditLogs].reverse().map((log) => {
                  const roundForLog = roundByNumber.get(log.roundNumber);
                  const stageLabel =
                    roundForLog?.cycleNumber !== undefined
                      ? localizeStageName(roundForLog.stageName, locale)
                      : undefined;
                  return (
                    <li
                      key={log.id}
                      className={`rounded-xl border p-3 ${
                        log.action === 'corrected'
                          ? 'border-amber-200 bg-amber-50/70'
                          : 'border-stone-100 bg-stone-50'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          {log.action === 'corrected'
                            ? t.active.auditCorrectionLabel(log.roundNumber, log.tableNumber, stageLabel)
                            : t.active.auditRecordLabel(log.roundNumber, log.tableNumber, stageLabel)}
                        </span>
                        <span className="font-mono">
                          {log.newPairAScore} - {log.newPairBScore}
                        </span>
                      </div>
                      {log.action === 'corrected' && (
                        <p className="mt-1 text-stone-700">
                          {t.active.auditPrevDetail(
                            log.prevPairAScore ?? 0,
                            log.prevPairBScore ?? 0,
                            log.reason ?? ''
                          )}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {editingMatch && (
        <MatchResultModal
          match={editingMatch}
          targetScore={tournament.config.targetScore}
          defaultEndedBy={
            currentRound?.status === 'time_expired' ? 'time_expired' : 'target_score'
          }
          nameOf={nameOf}
          pairALabel={pairSideLabel(editingMatch.pairAId, t.matchModal.pairA)}
          pairBLabel={pairSideLabel(editingMatch.pairBId, t.matchModal.pairB)}
          busy={busy}
          onClose={() => setEditingMatch(null)}
          onSubmit={handleSaveMatchResult}
        />
      )}

      {projectionOpen && currentRound && (
        <ProjectionView
          tournamentName={tournament.name}
          round={currentRound}
          warningBeforeEndSeconds={tournament.config.warningBeforeEndSeconds}
          nameOf={nameOf}
          tournament={tournament}
          standings={standings}
          {...(clubBranding ? { clubBranding } : {})}
          onExit={() => setProjectionOpen(false)}
        />
      )}

      <AssignmentsModal
        tournament={tournament}
        open={assignmentsOpen}
        isPro={isPro}
        {...(clubBranding ? { clubBranding } : {})}
        onClose={() => setAssignmentsOpen(false)}
      />
    </div>
  );
}
