import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  ChevronDown,
  Crown,
  Download,
  GitBranch,
  HardDrive,
  History,
  Printer,
  Share2,
  Trophy,
  Users
} from 'lucide-react';
import {
  computeTournamentStats,
  resolveFixedPairChampion,
  type CompletedRound,
  type FixedPairStandingRow,
  type RecordedMatch,
  type StandingRow
} from '../../core/index.js';
import {
  getTournamentModality,
  type TournamentRecord
} from '../../application/ports/tournament-repository.js';
import type { TournamentBackupPayload } from '../../application/tournament-service.js';
import { downloadBackupPayloadFile } from '../../infrastructure/backup-download.js';
import type { ClubBranding } from '../../infrastructure/club-branding-store.js';
import {
  downloadFinalReportPdf,
  downloadRulesPdf
} from '../../infrastructure/pdf-exporter.js';
import { shareChampionCard } from '../../infrastructure/share-card-exporter.js';
import { useI18n } from '../../i18n/context.js';
import { localizeRulesDocument, localizeStageName } from '../../i18n/domain-labels.js';
import { EliminationBracketView } from '../components/EliminationBracketView.js';
import { StandingsTable, TeamStandingsTable } from '../components/StandingsTable.js';

interface CompletedTournamentScreenProps {
  tournament: TournamentRecord;
  standings: StandingRow[];
  fixedPairStandings?: FixedPairStandingRow[];
  isPro: boolean;
  clubBranding?: ClubBranding;
  onBackHome: () => void;
  onExportBackup?: () => Promise<TournamentBackupPayload | null>;
  onOpenProModal: (reason?: 'share_card') => void;
}

export function CompletedTournamentScreen({
  tournament,
  standings,
  fixedPairStandings = [],
  isPro,
  clubBranding,
  onBackHome,
  onExportBackup,
  onOpenProModal
}: CompletedTournamentScreenProps) {
  const { locale, t } = useI18n();
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [sharingCard, setSharingCard] = useState(false);
  const [savingBackup, setSavingBackup] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);

  const isFixedPairs = getTournamentModality(tournament) === 'fixed_pairs';
  const roundByNumber = new Map(tournament.rounds.map((r) => [r.roundNumber, r]));
  const participantById = new Map(tournament.participants.map((p) => [p.id, p]));
  const pairById = new Map((tournament.fixedPairs ?? []).map((p) => [p.id, p]));
  const nameOf = (id: string) => {
    const p = participantById.get(id);
    return p ? `#${p.number} ${p.displayName}` : id;
  };
  const pairLabelOf = (pairId: string | undefined, playerIds: [string, string]) => {
    if (isFixedPairs && pairId) {
      const pair = pairById.get(pairId);
      if (pair) return `#${pair.number} ${pair.displayName}`;
    }
    return `${nameOf(playerIds[0])} & ${nameOf(playerIds[1])}`;
  };

  const stats = useMemo(() => {
    const completedRounds: CompletedRound[] = tournament.rounds.map((r) => ({
      roundNumber: r.roundNumber,
      phase: r.phase,
      stageName: r.stageName,
      ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
      ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
      byes: r.byes,
      eliminatedParticipantIds: r.eliminatedParticipantIds,
      metrics: r.metrics,
      explanations: r.explanations,
      matches: r.matches
        .filter(
          (m) =>
            m.status === 'completed' &&
            m.pairAScore !== null &&
            m.pairBScore !== null &&
            m.outcome !== null
        )
        .map(
          (m): RecordedMatch => ({
            matchId: m.id,
            roundNumber: r.roundNumber,
            tableNumber: m.tableNumber,
            pairA: m.pairA,
            pairB: m.pairB,
            status: 'completed',
            pairAScore: m.pairAScore!,
            pairBScore: m.pairBScore!,
            winnerPair: m.winnerPair,
            outcome: m.outcome!,
            endedBy: m.endedBy ?? 'target_score'
          })
        )
    }));

    return computeTournamentStats(tournament.participants, completedRounds, standings);
  }, [standings, tournament.participants, tournament.rounds]);

  const localizedRules = tournament.ruleSnapshot
    ? localizeRulesDocument(
        tournament.ruleSnapshot,
        tournament.config,
        tournament.eliminationStages,
        locale
      )
    : null;

  const finalChampion = tournament.finalChampion;
  const topChampion = finalChampion?.individualChampion ?? standings[0];
  const pairChampion = isFixedPairs
    ? tournament.fixedPairChampion ??
      resolveFixedPairChampion(fixedPairStandings, tournament.config.finalTieBreaker, locale)
    : null;
  const pairsCount = tournament.fixedPairs?.length ?? fixedPairStandings.length;
  const isSwiss = isFixedPairs && tournament.fixedPairsFormat === 'swiss';
  const isIndividualSwiss = !isFixedPairs && tournament.config.format === 'individual_swiss';
  const topIndividualTies = isIndividualSwiss
    ? standings.filter((r) => r.rank === 1 && r.gamesPlayed + r.byes > 0)
    : [];
  const isIndividualCoChampions = topIndividualTies.length > 1;
  const cyclesCount = pairsCount % 2 === 0 ? Math.max(1, pairsCount - 1) : Math.max(1, pairsCount);
  const swissCyclesCount =
    tournament.earlyTermination?.completedLogicalRounds ??
    tournament.ruleSnapshot?.parameters?.logicalRoundsCount ??
    tournament.overrideRounds ??
    tournament.rounds.length;

  async function handleShareWhatsAppCard() {
    if (!isPro) {
      onOpenProModal('share_card');
      return;
    }
    setSharingCard(true);
    setShareStatus(null);
    try {
      const outcome = await shareChampionCard({
        tournament,
        standings,
        ...(isFixedPairs ? { fixedPairStandings } : {}),
        stats,
        locale,
        ...(clubBranding ? { clubBranding } : {})
      });
      setShareStatus(
        outcome === 'shared' ? t.completed.shareCardShared : t.completed.shareCardReady
      );
    } catch {
      setShareStatus(t.completed.shareCardError);
    } finally {
      setSharingCard(false);
    }
  }

  async function handleSaveBackup() {
    if (!onExportBackup) return;
    setSavingBackup(true);
    setShareStatus(null);
    try {
      const payload = await onExportBackup();
      if (!payload) return;
      downloadBackupPayloadFile(payload, locale);
      setShareStatus(t.completed.backupSaved(payload.tournaments.length));
    } finally {
      setSavingBackup(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="no-print flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.completed.backHome}
        </button>
      </div>

      {/* Champion Celebration Banner — prominently placed first */}
      <section
        aria-label={
          isFixedPairs
            ? pairChampion?.isSharedTitle
              ? t.completed.coChampionPairsHeading
              : t.completed.championPairHeading
            : t.completed.individualChampion
        }
        className="min-w-0 rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-stone-900 p-5 text-white shadow-lg sm:p-8"
      >
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-semibold text-amber-200">
          <Trophy className="h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{t.completed.finishedBanner(tournament.name)}</span>
        </span>

        {tournament.earlyTermination && (
          <div
            data-testid="early-termination-banner"
            className="mt-3 rounded-2xl border border-amber-300/50 bg-amber-500/20 px-3.5 py-2.5 text-xs font-medium text-amber-100"
          >
            {t.completed.earlyTerminationBanner(
              tournament.earlyTermination.completedLogicalRounds,
              tournament.earlyTermination.plannedLogicalRounds
            )}
          </div>
        )}

        {isFixedPairs ? (
          pairChampion &&
          pairChampion.champions.length > 0 && (
            <div className="mt-5 grid gap-4">
              {!pairChampion.isSharedTitle ? (
                <div className="min-w-0 rounded-2xl bg-white/10 p-4 backdrop-blur-sm sm:p-6">
                  <p className="text-xs font-bold tracking-wide text-amber-300 uppercase">
                    {t.completed.championPairHeading}
                  </p>
                  <p className="mt-2 break-words text-2xl font-extrabold sm:text-3xl">
                    {pairChampion.champions[0]!.memberNames[0]}{' '}
                    {locale === 'es' ? 'y' : '&'}{' '}
                    {pairChampion.champions[0]!.memberNames[1]}
                  </p>
                  <p className="mt-1 text-sm text-emerald-100">
                    {t.completed.championPairRecord(
                      pairChampion.champions[0]!.pairNumber,
                      pairChampion.champions[0]!.wins,
                      pairChampion.champions[0]!.draws,
                      pairChampion.champions[0]!.losses,
                      pairChampion.champions[0]!.matchPoints,
                      pairChampion.champions[0]!.pointDiff >= 0
                        ? `+${pairChampion.champions[0]!.pointDiff}`
                        : String(pairChampion.champions[0]!.pointDiff)
                    )}
                  </p>
                </div>
              ) : (
                <div className="min-w-0 space-y-2 rounded-2xl bg-white/10 p-4 backdrop-blur-sm sm:p-6">
                  <p className="text-xs font-bold tracking-wide text-amber-300 uppercase">
                    {t.completed.coChampionPairsHeading}
                  </p>
                  <div className="space-y-1">
                    {pairChampion.champions.map((champ) => (
                      <p key={champ.pairId} className="break-words text-xl font-extrabold sm:text-2xl">
                        #{champ.pairNumber} {champ.memberNames[0]}{' '}
                        {locale === 'es' ? 'y' : '&'} {champ.memberNames[1]} ({champ.matchPoints} pts)
                      </p>
                    ))}
                  </div>
                  <p className="text-xs text-emerald-100/90">
                    {
                      resolveFixedPairChampion(
                        fixedPairStandings,
                        tournament.config.finalTieBreaker,
                        locale
                      )?.resolutionNote ?? pairChampion.resolutionNote
                    }
                  </p>
                </div>
              )}
            </div>
          )
        ) : (
          <div className="mt-5 grid gap-4 lg:grid-cols-2 lg:gap-5">
            {isIndividualCoChampions ? (
              <div className="min-w-0 space-y-2 rounded-2xl bg-white/10 p-4 backdrop-blur-sm sm:p-6">
                <p className="text-xs font-bold tracking-wide text-amber-300 uppercase">
                  {t.completed.coChampionsIndividualHeading}
                </p>
                <div className="space-y-1">
                  {topIndividualTies.map((champ) => (
                    <p key={champ.participantId} className="break-words text-xl font-extrabold sm:text-2xl">
                      #{champ.participantNumber} {champ.displayName} ({champ.matchPoints} pts)
                    </p>
                  ))}
                </div>
              </div>
            ) : (
              topChampion && (
                <div className="min-w-0 rounded-2xl bg-white/10 p-4 backdrop-blur-sm sm:p-6">
                  <p className="text-xs font-bold tracking-wide text-amber-300 uppercase">
                    {t.completed.individualChampion}
                  </p>
                  <p className="mt-2 break-words text-2xl font-extrabold sm:text-3xl">
                    {topChampion.displayName}
                  </p>
                  <p className="mt-1 text-sm text-emerald-100">
                    {t.completed.championRecord(
                      topChampion.participantNumber,
                      topChampion.wins,
                      topChampion.draws,
                      topChampion.losses,
                      topChampion.pointDiff >= 0
                        ? `+${topChampion.pointDiff}`
                        : String(topChampion.pointDiff)
                    )}
                  </p>
                </div>
              )
            )}

            {finalChampion && (
              <div className="min-w-0 rounded-2xl bg-white/10 p-4 backdrop-blur-sm sm:p-6">
                <p className="text-xs font-bold tracking-wide text-emerald-200 uppercase">
                  {t.completed.winningPairTitle(
                    finalChampion.finalMatch.pairAScore,
                    finalChampion.finalMatch.pairBScore
                  )}
                </p>
                <p className="mt-2 break-words text-xl font-bold">
                  {finalChampion.winningPair[0].displayName} &amp;{' '}
                  {finalChampion.winningPair[1].displayName}
                </p>
                <p className="mt-1 text-xs text-emerald-100/85">
                  {t.completed.winningPairSubtitle}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Export, Print & Backup Actions */}
      <div className="no-print space-y-2.5">
        <div
          data-testid="completed-export-actions"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            disabled={sharingCard}
            onClick={() => void handleShareWhatsAppCard()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              isPro
                ? 'bg-amber-400 text-stone-950 hover:bg-amber-300'
                : 'border border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
            }`}
          >
            {isPro ? <Share2 className="h-3.5 w-3.5" /> : <Crown className="h-3.5 w-3.5 text-amber-700" />}
            {t.completed.shareCardPng}
          </button>

          <button
            type="button"
            onClick={() =>
              downloadFinalReportPdf(tournament, standings, stats, locale, {
                isPro,
                ...(clubBranding ? { clubBranding } : {}),
                ...(isFixedPairs ? { fixedPairStandings } : {})
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Download className="h-3.5 w-3.5" />
            {t.completed.downloadReportPdf}
          </button>

          <button
            type="button"
            aria-expanded={showMoreActions}
            onClick={() => setShowMoreActions((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
          >
            <span>{t.completed.moreOptions}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showMoreActions ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {showMoreActions && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50/70 p-2.5">
            {localizedRules && (
              <button
                type="button"
                onClick={() =>
                  downloadRulesPdf(tournament.name, localizedRules, tournament.seed, locale, {
                    isPro,
                    ...(clubBranding ? { clubBranding } : {}),
                    ...(tournament.earlyTermination
                      ? { earlyTermination: tournament.earlyTermination }
                      : {})
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
              >
                <Download className="h-3.5 w-3.5" />
                {t.completed.downloadRulesPdf}
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
            >
              <Printer className="h-3.5 w-3.5" />
              {t.completed.print}
            </button>

            {onExportBackup && (
              <button
                type="button"
                disabled={savingBackup}
                onClick={() => void handleSaveBackup()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50"
              >
                <HardDrive className="h-3.5 w-3.5 text-emerald-700" />
                {t.completed.saveBackupCopy}
              </button>
            )}
          </div>
        )}
      </div>

      {shareStatus && (
        <div className="no-print rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {shareStatus}
        </div>
      )}

      {/* Tournament Statistics */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
          <BarChart3 className="h-4 w-4 text-emerald-700" />
          {t.completed.statsTitle}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-medium text-stone-500">{t.completed.matchesPlayed}</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">{stats.totalMatches}</p>
            <p className="text-xs text-stone-500">
              {t.completed.timeDrawsCount(stats.drawsCount)}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-medium text-stone-500">{t.completed.totalPoints}</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">{stats.totalPointsScored}</p>
            <p className="text-xs text-stone-500">
              {isFixedPairs
                ? isSwiss
                  ? t.completed.fixedPairsSwissSummary(pairsCount, swissCyclesCount)
                  : t.completed.fixedPairsRoundRobinSummary(pairsCount, cyclesCount)
                : isIndividualSwiss
                  ? t.completed.individualSwissSummary(tournament.participants.length, swissCyclesCount)
                  : stats.repeatedPartnersCount === 0
                    ? t.completed.noRepeatPartners
                    : t.completed.repeatPartners(stats.repeatedPartnersCount)}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-medium text-stone-500">{t.completed.highestScore}</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">
              {stats.highestMatchScore ? `${stats.highestMatchScore.score} pts` : t.completed.noData}
            </p>
            <p className="text-xs text-stone-500">
              {stats.highestMatchScore
                ? t.completed.highestScoreDetail(
                    stats.highestMatchScore.score,
                    stats.highestMatchScore.roundNumber,
                    stats.highestMatchScore.tableNumber,
                    stats.highestMatchScore.loserScore,
                    (isFixedPairs || isIndividualSwiss) && stats.highestMatchScore.stageName
                      ? localizeStageName(stats.highestMatchScore.stageName, locale)
                      : undefined
                  )
                : t.completed.noData}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-medium text-stone-500">{t.completed.largestMargin}</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">
              {stats.largestVictoryMargin
                ? `+${stats.largestVictoryMargin.margin}`
                : t.completed.noData}
            </p>
            <p className="text-xs text-stone-500">
              {stats.largestVictoryMargin
                ? t.completed.largestMarginDetail(
                    stats.largestVictoryMargin.roundNumber,
                    stats.largestVictoryMargin.tableNumber,
                    stats.largestVictoryMargin.winnerScore,
                    stats.largestVictoryMargin.loserScore,
                    (isFixedPairs || isIndividualSwiss) && stats.largestVictoryMargin.stageName
                      ? localizeStageName(stats.largestVictoryMargin.stageName, locale)
                      : undefined
                  )
                : t.completed.noData}
            </p>
          </div>
        </div>
      </section>

      {/* Visual Elimination Bracket (qualifying_elimination only) */}
      {!isFixedPairs &&
        tournament.config.format === 'qualifying_elimination' &&
        tournament.eliminationStages !== null && (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <GitBranch className="h-4 w-4 text-emerald-700" />
              {t.completed.bracketSectionTitle}
            </h2>
            <EliminationBracketView
              tournament={tournament}
              standings={standings}
              nameOf={nameOf}
              theme="light"
            />
          </section>
        )}

      {/* Final Standings */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
          <Award className="h-4 w-4 text-emerald-700" />
          {t.completed.finalStandings}
        </h2>
        {isFixedPairs ? (
          <TeamStandingsTable
            rows={fixedPairStandings}
            highlightTopCount={pairChampion?.champions.length ?? 1}
            showBuchholz={tournament.fixedPairsFormat === 'swiss'}
          />
        ) : (
          <StandingsTable rows={standings} highlightTopCount={finalChampion ? 2 : 3} />
        )}
      </section>

      {/* Rounds History */}
      <section className="min-w-0 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
          <Users className="h-4 w-4 text-emerald-700" />
          {t.completed.roundsSummary}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {tournament.rounds.map((round) => (
            <article
              key={round.id}
              className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <h3 className="text-sm font-bold text-stone-900">
                {localizeStageName(round.stageName, locale)}
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs">
                {round.matches.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-start justify-between gap-2.5 rounded-xl bg-stone-50 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5 text-stone-700">
                      <span className="inline-block font-bold text-stone-900">
                        {t.completed.tableShort(m.tableNumber)}
                      </span>
                      <p className="break-words leading-snug">
                        <span>{pairLabelOf(m.pairAId, m.pairA)}</span>
                        <span className="mx-1 font-semibold text-stone-400">vs</span>
                        <span>{pairLabelOf(m.pairBId, m.pairB)}</span>
                      </p>
                    </div>
                    <span className="shrink-0 self-center rounded-lg border border-stone-200 bg-white px-2 py-1 font-mono text-xs font-bold text-stone-900 tabular-nums">
                      {m.pairAScore}-{m.pairBScore}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {tournament.resultAuditLogs.some((l) => l.action === 'corrected') && (
        <section className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <History className="h-4 w-4 text-amber-600" />
            {t.completed.correctionsTitle}
          </h2>
          <ul className="mt-2 space-y-1.5 text-xs text-stone-700">
            {tournament.resultAuditLogs
              .filter((l) => l.action === 'corrected')
              .map((log) => {
                const roundForLog = roundByNumber.get(log.roundNumber);
                const stageLabel =
                  roundForLog?.cycleNumber !== undefined
                    ? localizeStageName(roundForLog.stageName, locale)
                    : undefined;
                return (
                  <li key={log.id}>
                    {t.completed.correctionItem(
                      log.roundNumber,
                      log.tableNumber,
                      log.prevPairAScore ?? 0,
                      log.prevPairBScore ?? 0,
                      log.newPairAScore,
                      log.newPairBScore,
                      log.reason ?? '',
                      stageLabel
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      )}
    </div>
  );
}
