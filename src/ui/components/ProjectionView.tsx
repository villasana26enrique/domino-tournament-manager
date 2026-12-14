import { useEffect, useState } from 'react';
import { Coffee, GitBranch, LayoutGrid, Minimize2 } from 'lucide-react';
import { computeTimerSnapshot, formatPlayerSeatCode, type RoundTimerState, type StandingRow } from '../../core/index.js';
import {
  getTournamentModality,
  type PersistedRound,
  type TournamentRecord
} from '../../application/ports/tournament-repository.js';
import type { ClubBranding } from '../../infrastructure/club-branding-store.js';
import { useI18n } from '../../i18n/context.js';
import {
  formatCycleTurnProgress,
  localizeStageName,
  resolveRoundCycleMeta
} from '../../i18n/domain-labels.js';
import { EliminationBracketView } from './EliminationBracketView.js';

interface ProjectionViewProps {
  tournamentName: string;
  round: PersistedRound;
  warningBeforeEndSeconds: number;
  nameOf: (participantId: string) => string;
  onExit: () => void;
  tournament?: TournamentRecord;
  standings?: StandingRow[];
  clubBranding?: ClubBranding;
}

export function ProjectionView({
  tournamentName,
  round,
  warningBeforeEndSeconds,
  nameOf,
  onExit,
  tournament,
  standings = [],
  clubBranding
}: ProjectionViewProps) {
  const { locale, t } = useI18n();
  const [nowUtcMs, setNowUtcMs] = useState(() => Date.now());
  const [viewMode, setViewMode] = useState<'tables' | 'bracket'>('tables');
  const isFixedPairs = tournament !== undefined && getTournamentModality(tournament) === 'fixed_pairs';
  const participantById = new Map((tournament?.participants ?? []).map((p) => [p.id, p]));
  const seatDisplayName = (participantId: string, side: 'A' | 'B') => {
    if (isFixedPairs) return nameOf(participantId);
    const p = participantById.get(participantId);
    return p ? `${formatPlayerSeatCode(p.number, side)} · ${p.displayName}` : nameOf(participantId);
  };
  const pairById = new Map((tournament?.fixedPairs ?? []).map((p) => [p.id, p]));
  const pairHeaderLabel = (pairId: string | undefined, fallback: string) => {
    if (!isFixedPairs || !pairId) return fallback;
    const pair = pairById.get(pairId);
    return pair ? `#${pair.number} · ${fallback}` : fallback;
  };
  const hasBracket =
    !isFixedPairs &&
    tournament !== undefined &&
    tournament.config.format === 'qualifying_elimination' &&
    tournament.eliminationStages !== null;

  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [onExit]);

  useEffect(() => {
    if (round.timerStartedAtUtcMs === null) return;
    const id = window.setInterval(() => setNowUtcMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [round.timerStartedAtUtcMs]);

  const timerState: RoundTimerState = {
    durationSeconds: round.durationSeconds,
    warningBeforeEndSeconds,
    elapsedBeforeRunMs: round.elapsedBeforeRunMs,
    timerStartedAtUtcMs: round.timerStartedAtUtcMs,
    warningFiredAtUtcMs: round.warningFiredAtUtcMs,
    expiredFiredAtUtcMs: round.expiredFiredAtUtcMs
  };
  const snap = computeTimerSnapshot(timerState, nowUtcMs);
  const isExpired = snap.isExpired || round.status === 'time_expired';
  const isWarning = !isExpired && snap.isWarningZone;

  const cycleMeta = tournament ? resolveRoundCycleMeta(tournament, round) : null;
  const headerStageTitle = cycleMeta
    ? formatCycleTurnProgress(cycleMeta, locale)
    : localizeStageName(round.stageName, locale);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-950 p-4 text-white sm:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {clubBranding?.logoDataUrl && (
              <img
                src={clubBranding.logoDataUrl}
                alt={clubBranding.clubName || tournamentName}
                className="h-12 w-12 shrink-0 rounded-xl border border-white/20 bg-white/10 object-cover"
              />
            )}
            <div>
              {clubBranding?.clubName && (
                <p className="text-xs font-extrabold tracking-wider text-amber-300 uppercase">
                  {clubBranding.clubName}
                </p>
              )}
              <p className="text-xs font-bold tracking-widest text-emerald-400 uppercase">
                {tournamentName}
              </p>
              <h2 className="text-xl font-bold sm:text-2xl">
                {headerStageTitle}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasBracket && (
              <div className="inline-flex rounded-xl border border-white/15 bg-white/5 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('tables')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === 'tables'
                      ? 'bg-emerald-700 text-white'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  {t.projection.tablesAndClock}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('bracket')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === 'bracket'
                      ? 'bg-emerald-700 text-white'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  {t.projection.liveBracket}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Minimize2 className="h-4 w-4" />
              {t.projection.exitProjection}
            </button>
          </div>
        </div>

        {/* High-Contrast Clock */}
        <div
          className={`rounded-3xl border text-center ${
            viewMode === 'bracket' ? 'p-4 sm:p-5' : 'p-6 sm:p-10'
          } ${
            isExpired
              ? 'border-rose-400 bg-rose-950/90'
              : isWarning
                ? 'border-amber-400 bg-amber-950/90'
                : 'border-emerald-800 bg-emerald-950/80'
          }`}
        >
          <p
            className={`font-mono font-black tracking-tight tabular-nums ${
              viewMode === 'bracket' ? 'text-4xl sm:text-5xl' : 'text-7xl sm:text-9xl'
            }`}
          >
            {snap.formatted}
          </p>
          <p className="mt-2 text-xs font-semibold tracking-wide text-white/85 uppercase sm:text-sm">
            {isExpired
              ? t.projection.expiredStatus
              : isWarning
                ? t.projection.warningStatus
                : snap.isRunning
                  ? t.projection.runningStatus
                  : t.projection.pausedStatus}
          </p>
          <div className="mx-auto mt-4 h-2.5 max-w-2xl overflow-hidden rounded-full bg-white/15">
            <div
              className={`h-full transition-all duration-300 ${
                isExpired ? 'bg-rose-400' : isWarning ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ width: `${Math.round(snap.progressRatio * 100)}%` }}
            />
          </div>
        </div>

        {viewMode === 'bracket' && tournament ? (
          <EliminationBracketView
            tournament={tournament}
            standings={standings}
            nameOf={nameOf}
            theme="dark"
          />
        ) : (
          <>
            {/* Active Tables Grid */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {round.matches.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-stone-800 bg-stone-900 p-4 shadow-md"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="rounded-lg bg-emerald-700 px-3 py-1 text-sm font-bold text-white">
                      {t.projection.tableBadge(m.tableNumber)}
                    </span>
                    <span className="text-sm font-bold text-amber-300">
                      {m.status === 'completed'
                        ? `${m.pairAScore} - ${m.pairBScore}`
                        : t.projection.playingBadge}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:text-sm">
                    <div className="rounded-xl bg-stone-800/90 p-2.5">
                      <p className="text-[10px] font-bold text-emerald-400 uppercase">
                        {pairHeaderLabel(m.pairAId, t.projection.pairA)}
                      </p>
                      <p className="mt-1 truncate font-medium">{seatDisplayName(m.pairA[0], 'A')}</p>
                      <p className="truncate font-medium">{seatDisplayName(m.pairA[1], 'A')}</p>
                    </div>
                    <div className="rounded-xl bg-stone-800/90 p-2.5">
                      <p className="text-[10px] font-bold text-stone-400 uppercase">
                        {pairHeaderLabel(m.pairBId, t.projection.pairB)}
                      </p>
                      <p className="mt-1 truncate font-medium">{seatDisplayName(m.pairB[0], 'B')}</p>
                      <p className="truncate font-medium">{seatDisplayName(m.pairB[1], 'B')}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {round.byes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-950/50 px-4 py-3 text-xs sm:text-sm">
                <Coffee className="h-4 w-4 text-amber-300" />
                <span className="font-bold text-amber-200">{t.projection.byesLabel}</span>
                {isFixedPairs && (round.byePairIds?.length ?? 0) > 0
                  ? round.byePairIds!.map((pairId) => {
                      const pair = pairById.get(pairId);
                      return (
                        <span key={pairId} className="rounded-lg bg-white/10 px-2.5 py-1 font-medium">
                          {pair ? `#${pair.number} ${pair.displayName}` : pairId}
                        </span>
                      );
                    })
                  : round.byes.map((id) => (
                      <span key={id} className="rounded-lg bg-white/10 px-2.5 py-1 font-medium">
                        {nameOf(id)}
                      </span>
                    ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
