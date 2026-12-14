import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coffee,
  Download,
  Play,
  RefreshCw,
  ScrollText,
  Settings,
  Shuffle,
  Target,
  Trophy,
  Users
} from 'lucide-react';
import type {
  FixedPairsFormat,
  TournamentConfig,
  TournamentFormat,
  TournamentPlan
} from '../../core/index.js';
import type { TournamentRecord } from '../../application/ports/tournament-repository.js';
import type { ClubBranding } from '../../infrastructure/club-branding-store.js';
import { downloadRulesPdf } from '../../infrastructure/pdf-exporter.js';
import { useI18n } from '../../i18n/context.js';
import {
  localizeFixedPairsFormatAvailability,
  localizeFormatAvailability,
  localizeRulesDocument,
  localizeStageName
} from '../../i18n/domain-labels.js';

interface PreviewScreenProps {
  tournament: TournamentRecord;
  plan: TournamentPlan;
  busy: boolean;
  isPro: boolean;
  clubBranding?: ClubBranding;
  onEditParticipants: () => void;
  onSelectFixedPairsFormat?: (format: FixedPairsFormat) => Promise<void>;
  onUpdateConfig: (patch: Partial<TournamentConfig>, overrideRounds?: number | null) => Promise<void>;
  onRegenerateSeed: () => Promise<void>;
  onConfirmAndStart: () => Promise<void>;
}

export function PreviewScreen({
  tournament,
  plan,
  busy,
  isPro,
  clubBranding,
  onEditParticipants,
  onSelectFixedPairsFormat,
  onUpdateConfig,
  onRegenerateSeed,
  onConfirmAndStart
}: PreviewScreenProps) {
  const { locale, t } = useI18n();
  const [customTablesMode, setCustomTablesMode] = useState(
    () => plan.config.maxPhysicalTables !== null
  );
  const [customTablesDraft, setCustomTablesDraft] = useState(() =>
    plan.config.maxPhysicalTables !== null ? String(plan.config.maxPhysicalTables) : '1'
  );

  useEffect(() => {
    if (plan.config.maxPhysicalTables !== null) {
      setCustomTablesMode(true);
      setCustomTablesDraft(String(plan.config.maxPhysicalTables));
    } else {
      setCustomTablesMode(false);
    }
  }, [plan.config.maxPhysicalTables]);
  const participantById = new Map(tournament.participants.map((p) => [p.id, p]));
  const nameOf = (id: string) => {
    const p = participantById.get(id);
    return p ? `#${p.number} ${p.displayName}` : id;
  };

  async function handleSelectFormat(format: TournamentFormat) {
    await onUpdateConfig({ format }, null);
  }

  const localizedFormats = plan.availableFormats.map((option) =>
    localizeFormatAvailability(option, plan.participantCount, locale)
  );
  const localizedRules = localizeRulesDocument(
    plan.rulesDocument,
    plan.config,
    plan.eliminationStages,
    locale
  );

  const renderPhysicalTablesControl = (matchesPerCycleRaw: number) => {
    const matchesPerCycle = Math.max(1, matchesPerCycleRaw);
    const isCustomTables = customTablesMode || plan.config.maxPhysicalTables !== null;
    const effectiveTables =
      plan.config.maxPhysicalTables !== null
        ? Math.max(1, Math.min(matchesPerCycle, plan.config.maxPhysicalTables))
        : matchesPerCycle;
    const turnsInCycle = Math.ceil(matchesPerCycle / effectiveTables);

    return (
      <div className="space-y-1.5 text-xs font-medium text-stone-600">
        <label className="block space-y-1">
          <span>{t.preview.maxTablesLabel}</span>
          <select
            aria-label={t.preview.maxTablesLabel}
            value={isCustomTables ? 'custom' : 'unlimited'}
            onChange={(e) => {
              if (e.target.value === 'unlimited') {
                setCustomTablesMode(false);
                void onUpdateConfig({ maxPhysicalTables: null });
              } else {
                const initialVal = Math.max(
                  1,
                  Math.min(matchesPerCycle, Math.ceil(matchesPerCycle / 2))
                );
                setCustomTablesMode(true);
                setCustomTablesDraft(String(initialVal));
                void onUpdateConfig({ maxPhysicalTables: initialVal });
              }
            }}
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
          >
            <option value="unlimited">{t.preview.maxTablesUnlimited}</option>
            <option value="custom">{t.preview.maxTablesCustomOption}</option>
          </select>
        </label>

        {isCustomTables && (
          <div className="space-y-1">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={500}
              aria-label={t.preview.maxTablesCountLabel}
              value={customTablesDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setCustomTablesDraft(raw);
                const trimmed = raw.trim();
                if (/^\d+$/.test(trimmed)) {
                  const parsed = Number(trimmed);
                  if (parsed >= 1 && parsed <= 500) {
                    void onUpdateConfig({ maxPhysicalTables: parsed });
                  }
                }
              }}
              onBlur={() => {
                const parsed = Number(customTablesDraft.trim());
                if (
                  !customTablesDraft.trim() ||
                  !Number.isInteger(parsed) ||
                  parsed < 1 ||
                  parsed > 500
                ) {
                  setCustomTablesDraft(String(plan.config.maxPhysicalTables ?? 1));
                }
              }}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
            />
            {plan.config.maxPhysicalTables !== null && (
              <p className="text-[11px] font-normal text-stone-500">
                {t.preview.maxTablesTurnsHint(effectiveTables, turnsInCycle)}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  if (plan.modality === 'fixed_pairs') {
    const fixedPairs = plan.fixedPairs ?? tournament.fixedPairs ?? [];
    const pairById = new Map(fixedPairs.map((pair) => [pair.id, pair]));
    const schedule = plan.fixedPairsSchedule ?? [];
    const currentFixedFormat: FixedPairsFormat =
      plan.fixedPairsFormat ?? tournament.fixedPairsFormat ?? 'round_robin';
    const isSwiss = currentFixedFormat === 'swiss';
    const localizedFixedFormats = (plan.fixedPairsFormats ?? []).map((opt) =>
      localizeFixedPairsFormatAvailability(opt, fixedPairs.length, locale)
    );
    const byePairsInFirstTurn = plan.firstRoundPreview.byePairIds?.length ?? 0;
    const swissRoundChoices = plan.swissRoundsRange
      ? Array.from(
          { length: plan.swissRoundsRange.max - plan.swissRoundsRange.min + 1 },
          (_, idx) => plan.swissRoundsRange!.min + idx
        )
      : [];

    const pairTitleOf = (pairId: string | undefined, fallbackPlayers: [string, string]) => {
      if (pairId) {
        const pair = pairById.get(pairId);
        if (pair) return `#${pair.number} ${pair.displayName}`;
      }
      return `${nameOf(fallbackPlayers[0])} / ${nameOf(fallbackPlayers[1])}`;
    };

    return (
      <div className="space-y-4 pb-24 sm:space-y-6 sm:pb-0">
        {/* Header + Single Primary Action */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <button
              type="button"
              onClick={onEditParticipants}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {plan.pairFormationMode === 'random_draw'
                ? t.preview.editParticipants
                : t.preview.editPairs}
            </button>
            <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">{t.preview.title}</h1>
            <p className="text-xs text-stone-500 sm:text-sm">
              {t.preview.subtitlePrefix}{' '}
              <span className="font-semibold text-stone-800">{tournament.name}</span>
            </p>
          </div>

          <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2.5 border-t border-stone-200 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRegenerateSeed()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-40 sm:px-4 sm:text-sm"
            >
              <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {t.preview.regenerateSeed}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onConfirmAndStart()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-40 sm:flex-none"
            >
              <Play className="h-4 w-4" />
              {t.preview.confirmAndStart}
            </button>
          </div>
        </div>

        {/* Compact Format Selector */}
        <section data-testid="preview-format-section" className="space-y-2.5">
          <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
            {t.preview.formatSectionTitle}
          </h2>
          <div className="grid gap-3 md:grid-cols-3">
            {localizedFixedFormats.map((option) => {
              const selected = option.format === currentFixedFormat;
              return (
                <button
                  key={option.format}
                  type="button"
                  disabled={!option.available || busy}
                  aria-disabled={!option.available}
                  aria-pressed={selected}
                  onClick={() => {
                    if (!selected && option.available && onSelectFixedPairsFormat) {
                      void onSelectFixedPairsFormat(option.format);
                    }
                  }}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700/20'
                      : option.available
                        ? 'border-stone-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/30'
                        : 'cursor-not-allowed border-stone-200 bg-stone-100/80 opacity-65'
                  }`}
                >
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-stone-900">{option.title}</span>
                    {selected ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                        <CheckCircle2 className="h-3 w-3" />
                        {t.preview.selectedBadge}
                      </span>
                    ) : !option.available ? (
                      <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                        {option.format === 'swiss'
                          ? t.preview.min4PairsBadge
                          : t.preview.comingSoonBadge}
                      </span>
                    ) : (
                      option.recommended && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          {t.preview.recommendedBadge}
                        </span>
                      )
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-snug text-stone-600">{option.reason}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Compact Summary Strip */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
              <Users className="h-3 w-3 text-emerald-700" />
              {t.preview.tablesCardLabel}
            </p>
            <p className="mt-0.5 text-lg font-bold text-stone-900">
              {plan.tablesPerRound}
              {byePairsInFirstTurn > 0 && (
                <span className="ml-1.5 text-xs font-normal text-stone-500">
                  · {byePairsInFirstTurn} {locale === 'en' ? 'bye' : 'descansa'}
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
              <Trophy className="h-3 w-3 text-amber-600" />
              {t.preview.totalRounds}
            </p>
            <p className="mt-0.5 text-lg font-bold text-stone-900">
              {isSwiss ? (plan.logicalRoundsCount ?? plan.selectedRounds) : plan.selectedRounds}{' '}
              <span className="text-xs font-normal text-stone-500">
                ·{' '}
                {isSwiss
                  ? t.preview.swissSummaryDetail(plan.selectedRounds, plan.totalMatches ?? 0)
                  : t.preview.totalMatchdaysAndMatches(plan.totalMatches ?? 0)}
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
              <Clock className="h-3 w-3 text-emerald-700" />
              {t.preview.estimatedDuration}
            </p>
            <p className="mt-0.5 text-lg font-bold text-stone-900">
              ~{plan.estimatedDurationMinutes} min
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
              <Target className="h-3 w-3 text-emerald-700" />
              {t.preview.matchTarget}
            </p>
            <p className="mt-0.5 text-lg font-bold text-stone-900">
              {t.preview.pointsUnit(plan.config.targetScore)}
            </p>
          </div>
        </section>

        {/* Warnings */}
        {plan.warnings.length > 0 && (
          <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            {plan.warnings.map((w) => (
              <p key={w} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{w}</span>
              </p>
            ))}
          </div>
        )}

        {/* Protagonist: Initial Tables (Round 1 / Turn 1) */}
        <section data-testid="preview-initial-tables-section" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <Shuffle className="h-4 w-4 text-emerald-700" />
              {localizeStageName(
                plan.firstRoundPreview.stageName ?? 'Jornada 1',
                locale
              )}
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plan.firstRoundPreview.matches.map((m) => (
              <div
                key={`init-${m.tableNumber}`}
                className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs text-xs"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="rounded-lg bg-emerald-900 px-2.5 py-0.5 text-xs font-bold text-white">
                    {t.preview.tableLabel(m.tableNumber)}
                  </span>
                  <span className="text-[11px] font-medium text-stone-400">2 vs 2</span>
                </div>
                <p className="break-words rounded-lg bg-emerald-50/80 px-2.5 py-2 font-semibold text-stone-900">
                  {pairTitleOf(m.pairAId, m.pairA)}
                </p>
                <p className="my-1 text-center text-[10px] font-bold text-stone-400">
                  {t.preview.vs}
                </p>
                <p className="break-words rounded-lg bg-stone-100 px-2.5 py-2 font-semibold text-stone-900">
                  {pairTitleOf(m.pairBId, m.pairB)}
                </p>
              </div>
            ))}
          </div>

          {(plan.firstRoundPreview.byePairIds?.length ?? 0) > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Coffee className="h-3.5 w-3.5 text-amber-700" />
                {t.preview.byePairPrefix}{' '}
                {plan.firstRoundPreview.byePairIds!
                  .map((id) => {
                    const p = pairById.get(id);
                    return p ? `#${p.number} ${p.displayName}` : id;
                  })
                  .join(', ')}
              </span>
            </div>
          )}
        </section>

        {/* Collapsible Secondary Sections */}
        <div className="space-y-3">
          {/* Quick Settings & Confirmed Pairs */}
          <details className="group rounded-2xl border border-stone-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-stone-800">
              <span className="inline-flex items-center gap-2">
                <Settings className="h-4 w-4 text-emerald-700" />
                {t.preview.settingsToggleLabel}
                <span className="text-xs font-normal text-stone-500">
                  · {t.preview.pointsUnit(plan.config.targetScore)} ·{' '}
                  {Math.round(plan.config.roundDurationSeconds / 60)} min
                </span>
              </span>
              <ChevronDown className="h-4 w-4 text-stone-400 transition group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-stone-100 p-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.targetScoreLabel}</span>
                  <select
                    value={plan.config.targetScore}
                    onChange={(e) => void onUpdateConfig({ targetScore: Number(e.target.value) })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    {[75, 100, 120, 150, 200].map((pts) => (
                      <option key={pts} value={pts}>
                        {t.preview.pointsOption(pts)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.roundDurationLabel}</span>
                  <select
                    value={plan.config.roundDurationSeconds}
                    onChange={(e) =>
                      void onUpdateConfig({ roundDurationSeconds: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    {[15, 20, 25, 30, 40].map((mins) => (
                      <option key={mins} value={mins * 60}>
                        {t.preview.minutesOption(mins)}
                      </option>
                    ))}
                  </select>
                </label>

                {renderPhysicalTablesControl(Math.floor(fixedPairs.length / 2))}

                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.finalTieBreakerLabel}</span>
                  <select
                    value={plan.config.finalTieBreaker}
                    onChange={(e) =>
                      void onUpdateConfig({
                        finalTieBreaker: e.target.value as TournamentConfig['finalTieBreaker']
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    <option value="shared_title">{t.preview.tieBreakerSharedTitle}</option>
                    <option value="playoff_match">{t.preview.tieBreakerPlayoff}</option>
                  </select>
                </label>

                {isSwiss && plan.swissRoundsRange && swissRoundChoices.length > 0 && (
                  <label className="space-y-1 text-xs font-medium text-stone-600">
                    <span>{t.preview.swissRoundsCountLabel}</span>
                    <select
                      aria-label={t.preview.swissRoundsCountLabel}
                      value={plan.logicalRoundsCount ?? plan.swissRoundsRange.recommended}
                      onChange={(e) => void onUpdateConfig({}, Number(e.target.value))}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                    >
                      {swissRoundChoices.map((roundsCount) => (
                        <option key={roundsCount} value={roundsCount}>
                          {t.preview.swissRoundsOption(
                            roundsCount,
                            roundsCount === plan.swissRoundsRange!.recommended
                          )}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="border-t border-stone-100 pt-3">
                <p className="mb-2 text-xs font-semibold text-stone-700">
                  {t.preview.confirmedPairsTitle(fixedPairs.length)}
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {fixedPairs.map((pair) => (
                    <div
                      key={pair.id}
                      className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-1.5 text-xs"
                    >
                      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-emerald-800 px-1 text-[11px] font-bold text-white">
                        #{pair.number}
                      </span>
                      <span className="break-words font-semibold text-stone-900">
                        {pair.displayName}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </details>

          {/* Complete Round Robin Schedule (omitted for progressive Swiss) */}
          {!isSwiss && schedule.length > 1 && (
            <details className="group rounded-2xl border border-stone-200 bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-stone-800">
                <span className="inline-flex items-center gap-2">
                  <Shuffle className="h-4 w-4 text-emerald-700" />
                  {t.preview.roundRobinCalendarTitle(schedule.length)}
                </span>
                <ChevronDown className="h-4 w-4 text-stone-400 transition group-open:rotate-180" />
              </summary>
              <div className="space-y-3 border-t border-stone-100 p-4">
                {schedule.map((round) => (
                  <article
                    key={round.roundNumber}
                    className="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-stone-900">
                        {localizeStageName(round.stageName ?? `Jornada ${round.roundNumber}`, locale)}
                      </h3>
                      {(round.byePairIds?.length ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          <Coffee className="h-3 w-3 text-amber-700" />
                          {t.preview.byePairPrefix}{' '}
                          {round.byePairIds!
                            .map((id) => {
                              const p = pairById.get(id);
                              return p ? `#${p.number} ${p.displayName}` : id;
                            })
                            .join(', ')}
                        </span>
                      )}
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {round.matches.map((m) => (
                        <div
                          key={`${round.roundNumber}-${m.tableNumber}`}
                          className="rounded-lg border border-stone-200 bg-white p-2.5 text-xs"
                        >
                          <span className="rounded bg-emerald-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {t.preview.tableLabel(m.tableNumber)}
                          </span>
                          <p className="mt-1.5 break-words font-semibold text-stone-900">
                            {pairTitleOf(m.pairAId, m.pairA)}
                          </p>
                          <p className="text-[10px] font-bold text-stone-400">{t.preview.vs}</p>
                          <p className="break-words font-semibold text-stone-900">
                            {pairTitleOf(m.pairBId, m.pairB)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </details>
          )}

          {/* Auto-Generated Official Rules */}
          <details className="group rounded-2xl border border-stone-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-stone-800">
              <span className="inline-flex items-center gap-2">
                <ScrollText className="h-4 w-4 text-emerald-700" />
                {t.preview.rulesToggleLabel}
              </span>
              <ChevronDown className="h-4 w-4 text-stone-400 transition group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-stone-100 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-stone-400">
                  {t.preview.seedLabel(plan.seed)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    downloadRulesPdf(tournament.name, localizedRules, plan.seed, locale, {
                      isPro,
                      ...(clubBranding ? { clubBranding } : {})
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.preview.downloadRulesPdf}
                </button>
              </div>
              <p className="rounded-xl bg-stone-50 p-3 text-xs leading-relaxed text-stone-700">
                {localizedRules.summary}
              </p>
              <div className="space-y-3">
                {localizedRules.sections.map((sec) => (
                  <div key={sec.id} className="space-y-1">
                    <h3 className="text-xs font-bold text-stone-900">{sec.title}</h3>
                    <ul className="space-y-1 pl-4 text-xs leading-relaxed text-stone-600">
                      {sec.items.map((item) => (
                        <li key={item} className="list-disc">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </details>
        </div>
      </div>
    );
  }

  const indSwissRoundChoices = plan.swissRoundsRange
    ? Array.from(
        { length: plan.swissRoundsRange.max - plan.swissRoundsRange.min + 1 },
        (_, idx) => plan.swissRoundsRange!.min + idx
      )
    : [];
  const firstStageName = localizeStageName(
    plan.firstRoundPreview.stageName ?? (plan.format === 'individual_swiss' ? 'Jornada 1' : 'Ronda 1'),
    locale
  );

  return (
    <div className="space-y-4 pb-24 sm:space-y-6 sm:pb-0">
      {/* Header + Single Primary Action */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <button
            type="button"
            onClick={onEditParticipants}
            className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.preview.editParticipants}
          </button>
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">{t.preview.title}</h1>
          <p className="text-xs text-stone-500 sm:text-sm">
            {t.preview.subtitlePrefix}{' '}
            <span className="font-semibold text-stone-800">{tournament.name}</span>
          </p>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2.5 border-t border-stone-200 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRegenerateSeed()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-40 sm:px-4 sm:text-sm"
          >
            <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            {t.preview.regenerateSeed}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirmAndStart()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-40 sm:flex-none"
          >
            <Play className="h-4 w-4" />
            {t.preview.confirmAndStart}
          </button>
        </div>
      </div>

      {/* Compact Format Selector */}
      <section data-testid="preview-format-section" className="space-y-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
          {t.preview.formatSectionTitle}
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {localizedFormats.map((option) => {
            const selected = plan.format === option.format;
            return (
              <button
                key={option.format}
                type="button"
                disabled={!option.available || busy}
                aria-pressed={selected}
                onClick={() => void handleSelectFormat(option.format)}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                  selected
                    ? 'border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700/20'
                    : option.available
                      ? 'border-stone-200 bg-white hover:border-emerald-400'
                      : 'cursor-not-allowed border-stone-200 bg-stone-100/80 opacity-65'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-bold text-stone-900">{option.title}</span>
                  {selected ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                      <CheckCircle2 className="h-3 w-3" />
                      {t.preview.selectedBadge}
                    </span>
                  ) : !option.available ? (
                    <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                      {t.preview.requiresMultipleOf4}
                    </span>
                  ) : (
                    option.recommended && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        {t.preview.recommendedBadge}
                      </span>
                    )
                  )}
                </div>
                <p className="mt-1 text-xs leading-snug text-stone-600">{option.reason}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Compact Summary Strip */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
            <Users className="h-3 w-3 text-emerald-700" />
            {t.preview.tablesCardLabel}
          </p>
          <p className="mt-0.5 text-lg font-bold text-stone-900">
            {plan.tablesPerRound}
            {plan.byesPerRound > 0 && (
              <span className="ml-1.5 text-xs font-normal text-stone-500">
                · {plan.byesPerRound}{' '}
                {locale === 'en'
                  ? plan.byesPerRound === 1
                    ? 'bye'
                    : 'byes'
                  : plan.byesPerRound === 1
                    ? 'descanso'
                    : 'descansos'}
              </span>
            )}
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
            <Trophy className="h-3 w-3 text-amber-600" />
            {t.preview.totalRounds}
          </p>
          <p className="mt-0.5 text-lg font-bold text-stone-900">
            {plan.format === 'individual_swiss'
              ? plan.logicalRoundsCount ?? plan.selectedRounds
              : plan.selectedRounds}
          </p>
          {plan.format === 'individual_swiss' && (
            <p className="text-[11px] text-stone-500">
              {t.preview.swissSummaryDetail(plan.selectedRounds, plan.totalMatches ?? 0)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
            <Clock className="h-3 w-3 text-emerald-700" />
            {t.preview.estimatedDuration}
          </p>
          <p className="mt-0.5 text-lg font-bold text-stone-900">
            ~{plan.estimatedDurationMinutes} min
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
            <Target className="h-3 w-3 text-emerald-700" />
            {t.preview.matchTarget}
          </p>
          <p className="mt-0.5 text-lg font-bold text-stone-900">
            {t.preview.pointsUnit(plan.config.targetScore)}
          </p>
        </div>
      </section>

      {/* Warnings */}
      {plan.warnings.length > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          {plan.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* Protagonist: Round 1 Preview Tables */}
      <section data-testid="preview-initial-tables-section" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
            <Shuffle className="h-4 w-4 text-emerald-700" />
            {t.preview.round1PreviewTitle(firstStageName)}
          </h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plan.firstRoundPreview.matches.map((m) => (
            <div
              key={m.tableNumber}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div className="mb-2.5 flex items-center justify-between">
                <span className="rounded-lg bg-emerald-900 px-2.5 py-0.5 text-xs font-bold text-white">
                  {t.preview.tableLabel(m.tableNumber)}
                </span>
                <span className="text-[11px] font-medium text-stone-400">2 vs 2</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="rounded-xl bg-emerald-50/80 px-2.5 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-emerald-800 uppercase">
                    {t.preview.pairA}
                  </p>
                  <p className="mt-0.5 font-medium text-stone-900">{nameOf(m.pairA[0])}</p>
                  <p className="font-medium text-stone-900">{nameOf(m.pairA[1])}</p>
                </div>
                <div className="text-center text-[10px] font-bold text-stone-400">
                  {t.preview.vs}
                </div>
                <div className="rounded-xl bg-stone-100 px-2.5 py-2">
                  <p className="text-[10px] font-bold tracking-wide text-stone-600 uppercase">
                    {t.preview.pairB}
                  </p>
                  <p className="mt-0.5 font-medium text-stone-900">{nameOf(m.pairB[0])}</p>
                  <p className="font-medium text-stone-900">{nameOf(m.pairB[1])}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {plan.firstRoundPreview.byes.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5">
            <p className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <Coffee className="h-4 w-4 text-amber-700" />
              {plan.format === 'qualifying_elimination'
                ? t.preview.r1ByesQualifying
                : t.preview.r1ByesRegular}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {plan.firstRoundPreview.byes.map((id) => (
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
      </section>

      {/* Collapsible Secondary Sections */}
      <div className="space-y-3">
        {/* Quick Settings & Stages */}
        <details className="group rounded-2xl border border-stone-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-stone-800">
            <span className="inline-flex items-center gap-2">
              <Settings className="h-4 w-4 text-emerald-700" />
              {t.preview.settingsToggleLabel}
              <span className="text-xs font-normal text-stone-500">
                · {t.preview.pointsUnit(plan.config.targetScore)} ·{' '}
                {Math.round(plan.config.roundDurationSeconds / 60)} min
              </span>
            </span>
            <ChevronDown className="h-4 w-4 text-stone-400 transition group-open:rotate-180" />
          </summary>
          <div className="space-y-4 border-t border-stone-100 p-4">
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
              <label className="space-y-1 text-xs font-medium text-stone-600">
                <span>{t.preview.targetScoreLabel}</span>
                <select
                  value={plan.config.targetScore}
                  onChange={(e) => void onUpdateConfig({ targetScore: Number(e.target.value) })}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                >
                  {[75, 100, 120, 150, 200].map((pts) => (
                    <option key={pts} value={pts}>
                      {t.preview.pointsOption(pts)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-stone-600">
                <span>{t.preview.roundDurationLabel}</span>
                <select
                  value={plan.config.roundDurationSeconds}
                  onChange={(e) =>
                    void onUpdateConfig({ roundDurationSeconds: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                >
                  {[15, 20, 25, 30, 40].map((mins) => (
                    <option key={mins} value={mins * 60}>
                      {t.preview.minutesOption(mins)}
                    </option>
                  ))}
                </select>
              </label>

              {plan.format === 'individual_swiss' && plan.swissRoundsRange && indSwissRoundChoices.length > 0 && (
                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.swissRoundsCountLabel}</span>
                  <select
                    aria-label={t.preview.swissRoundsCountLabel}
                    value={plan.logicalRoundsCount ?? plan.swissRoundsRange.recommended}
                    onChange={(e) => void onUpdateConfig({}, Number(e.target.value))}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    {indSwissRoundChoices.map((roundsCount) => (
                      <option key={roundsCount} value={roundsCount}>
                        {t.preview.swissRoundsOption(
                          roundsCount,
                          roundsCount === plan.swissRoundsRange!.recommended
                        )}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {plan.format === 'individual_swiss' &&
                renderPhysicalTablesControl(Math.floor(plan.participantCount / 4))}

              {plan.format === 'individual_swiss' && (
                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.finalTieBreakerLabel}</span>
                  <select
                    value={plan.config.finalTieBreaker}
                    onChange={(e) =>
                      void onUpdateConfig({
                        finalTieBreaker: e.target.value as TournamentConfig['finalTieBreaker']
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    <option value="shared_title">{t.preview.tieBreakerSharedTitle}</option>
                    <option value="playoff_match">{t.preview.tieBreakerPlayoff}</option>
                  </select>
                </label>
              )}

              {plan.format === 'rounds_all_play' && (
                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.roundsCountLabel}</span>
                  <select
                    value={plan.selectedRounds}
                    onChange={(e) => void onUpdateConfig({}, Number(e.target.value))}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    {[3, 4, 5, 6, 7].map((r) => (
                      <option key={r} value={r}>
                        {t.preview.roundsOption(r, r === plan.recommendedRounds)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {plan.format === 'rounds_all_play' && (
                <label className="space-y-1 text-xs font-medium text-stone-600">
                  <span>{t.preview.pairingModeLabel}</span>
                  <select
                    value={plan.config.schedulingMode}
                    onChange={(e) =>
                      void onUpdateConfig({
                        schedulingMode: e.target.value as TournamentConfig['schedulingMode']
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    <option value="hybrid_competitive">{t.preview.pairingHybrid}</option>
                    <option value="fixed_schedule">{t.preview.pairingFixed}</option>
                  </select>
                </label>
              )}
            </div>

            {plan.eliminationStages && (
              <div className="border-t border-stone-100 pt-3">
                <p className="mb-2 text-xs font-semibold text-stone-700">
                  {t.preview.eliminationStagesTitle}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {plan.eliminationStages.map((stage, idx) => (
                    <div key={stage.roundNumber} className="flex items-center gap-2">
                      <div
                        className={`rounded-xl border px-3 py-1.5 text-xs ${
                          stage.phase === 'final'
                            ? 'border-amber-300 bg-amber-50 text-amber-950'
                            : 'border-stone-200 bg-stone-50 text-stone-800'
                        }`}
                      >
                        <p className="font-bold">{localizeStageName(stage.stageName, locale)}</p>
                        <p className="text-[11px] text-stone-500">
                          {t.preview.stageMeta(
                            stage.expectedParticipants,
                            stage.tablesCount,
                            stage.byesCount
                          )}
                        </p>
                      </div>
                      {idx < plan.eliminationStages!.length - 1 && (
                        <span className="text-stone-400">→</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </details>

        {/* Auto-Generated Official Rules */}
        <details className="group rounded-2xl border border-stone-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-stone-800">
            <span className="inline-flex items-center gap-2">
              <ScrollText className="h-4 w-4 text-emerald-700" />
              {t.preview.rulesToggleLabel}
            </span>
            <ChevronDown className="h-4 w-4 text-stone-400 transition group-open:rotate-180" />
          </summary>
          <div className="space-y-4 border-t border-stone-100 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-stone-400">
                {t.preview.seedLabel(plan.seed)}
              </span>
              <button
                type="button"
                onClick={() =>
                  downloadRulesPdf(tournament.name, localizedRules, plan.seed, locale, {
                    isPro,
                    ...(clubBranding ? { clubBranding } : {})
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <Download className="h-3.5 w-3.5" />
                {t.preview.downloadRulesPdf}
              </button>
            </div>
            <p className="rounded-xl bg-stone-50 p-3 text-xs leading-relaxed text-stone-700">
              {localizedRules.summary}
            </p>
            <div className="space-y-3">
              {localizedRules.sections.map((sec) => (
                <div key={sec.id} className="space-y-1">
                  <h3 className="text-xs font-bold text-stone-900">{sec.title}</h3>
                  <ul className="space-y-1 pl-4 text-xs leading-relaxed text-stone-600">
                    {sec.items.map((item) => (
                      <li key={item} className="list-disc">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
