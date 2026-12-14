import { useEffect, useMemo, useState } from 'react';
import { Coffee, Download, FileText, Search, X } from 'lucide-react';
import {
  buildRoundAssignmentsSummary,
  filterRoundAssignments,
  type AssignmentsScope
} from '../../core/index.js';
import type { TournamentRecord } from '../../application/ports/tournament-repository.js';
import type { ClubBranding } from '../../infrastructure/club-branding-store.js';
import {
  downloadAssignmentsListPdf,
  downloadTableSheetsPdf
} from '../../infrastructure/pdf-exporter.js';
import { useI18n } from '../../i18n/context.js';
import { formatCycleTurnProgress, localizeStageName, resolveRoundCycleMeta } from '../../i18n/domain-labels.js';

interface AssignmentsModalProps {
  tournament: TournamentRecord;
  open: boolean;
  isPro?: boolean;
  clubBranding?: ClubBranding;
  onClose: () => void;
}

export function AssignmentsModal({
  tournament,
  open,
  isPro = false,
  clubBranding,
  onClose
}: AssignmentsModalProps) {
  const { locale, t } = useI18n();
  const [scope, setScope] = useState<AssignmentsScope>('turn');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setScope('turn');
    setQuery('');
  }, [tournament.currentRoundNumber]);

  const currentRound =
    tournament.rounds.find((r) => r.roundNumber === tournament.currentRoundNumber) ??
    tournament.rounds[tournament.rounds.length - 1];

  const baseSummary = useMemo(() => {
    if (!open || !currentRound) return null;
    return buildRoundAssignmentsSummary(tournament, {
      roundNumber: currentRound.roundNumber,
      scope,
      locale
    });
  }, [open, tournament, currentRound, scope, locale]);

  const fullJornadaSummary = useMemo(() => {
    if (!open || !currentRound) return null;
    if (scope === 'jornada') return baseSummary;
    return buildRoundAssignmentsSummary(tournament, {
      roundNumber: currentRound.roundNumber,
      scope: 'jornada',
      locale
    });
  }, [open, tournament, currentRound, scope, locale, baseSummary]);

  const filteredSummary = useMemo(() => {
    if (!baseSummary) return null;
    return filterRoundAssignments(baseSummary, query);
  }, [baseSummary, query]);

  if (!open || !currentRound || !baseSummary || !filteredSummary) return null;

  const cycleMeta = resolveRoundCycleMeta(tournament, currentRound);
  const subtitle = cycleMeta
    ? formatCycleTurnProgress(cycleMeta, locale)
    : localizeStageName(currentRound.stageName, locale);
  const fullTablesCount = fullJornadaSummary?.tables.length ?? baseSummary.tables.length;
  const pdfOptions = {
    locale,
    roundNumber: currentRound.roundNumber,
    scope,
    isPro,
    ...(clubBranding ? { clubBranding } : {})
  };

  const formatRecord = (w: number, d: number, l: number, diff: number) => {
    const signed = diff > 0 ? `+${diff}` : String(diff);
    return locale === 'en'
      ? `${w}W-${d}D-${l}L · ${signed}`
      : `${w}V-${d}E-${l}D · ${signed}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.active.assignmentsModalTitle}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-stone-900 sm:text-lg">
              {t.active.assignmentsModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            <X className="h-3.5 w-3.5" />
            <span>{t.active.closeAssignments}</span>
          </button>
        </div>

        {/* Controls: scope + search + optional PDFs */}
        <div className="space-y-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {baseSummary.hasMultipleTurns && (
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-stone-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setScope('turn')}
                  aria-pressed={scope === 'turn'}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    scope === 'turn'
                      ? 'bg-emerald-900 text-white'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {t.active.scopeCurrentTurn(baseSummary.turnNumber, baseSummary.turnsInCycle)}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('jornada')}
                  aria-pressed={scope === 'jornada'}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    scope === 'jornada'
                      ? 'bg-emerald-900 text-white'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {t.active.scopeFullJornada(baseSummary.cycleNumber, fullTablesCount)}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={baseSummary.tables.length === 0}
                onClick={() => void downloadTableSheetsPdf(tournament, pdfOptions)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                {t.active.downloadTableSheetsWithCount(baseSummary.tables.length)}
              </button>
              <button
                type="button"
                disabled={baseSummary.tables.length === 0}
                onClick={() => void downloadAssignmentsListPdf(tournament, pdfOptions)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
              >
                <FileText className="h-3.5 w-3.5 text-emerald-700" />
                {t.active.downloadAssignmentsListPdf}
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.active.searchAssignmentsPlaceholder}
              className="w-full rounded-xl border border-stone-300 bg-white py-2 pr-3 pl-8 text-base text-stone-900 sm:text-xs"
            />
          </div>

          <p className="text-[11px] text-stone-500">{t.active.optionalPrintHint}</p>
        </div>

        {/* Scrollable Assignments Grid */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
          {filteredSummary.tables.length === 0 ? (
            <p className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
              {t.active.noMatchingAssignments}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredSummary.tables.map((table) => (
                <article
                  key={`${table.roundNumber}-${table.tableNumber}`}
                  className="rounded-2xl border border-stone-200 bg-white p-3 text-xs shadow-xs"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-lg bg-emerald-900 px-2.5 py-0.5 font-bold text-white">
                        {t.active.tableLabel(table.tableNumber)}
                      </span>
                      {baseSummary.hasMultipleTurns && baseSummary.scope === 'jornada' && (
                        <span className="rounded-md border border-stone-200 bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                          {t.active.turnBadge(table.turnNumber)}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-stone-500">
                      {table.status === 'completed'
                        ? `${table.pairAScore ?? 0} - ${table.pairBScore ?? 0}`
                        : t.active.pendingBadge}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {(['A', 'B'] as const).map((side) => {
                      const seats = side === 'A' ? table.teamA : table.teamB;
                      return (
                        <div
                          key={side}
                          className={`rounded-xl px-2.5 py-2 ${
                            side === 'A' ? 'bg-emerald-50/80' : 'bg-stone-100/90'
                          }`}
                        >
                          <p
                            className={`text-[10px] font-bold uppercase ${
                              side === 'A' ? 'text-emerald-800' : 'text-stone-600'
                            }`}
                          >
                            {side === 'A' ? t.active.pairA : t.active.pairB}
                          </p>
                          <div className="mt-1 space-y-1">
                            {seats.map((seat) => (
                              <div
                                key={seat.entityId}
                                className="flex items-center justify-between gap-2"
                              >
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-stone-800 ring-1 ring-stone-200">
                                    {seat.seatCode}
                                  </span>
                                  <span className="truncate font-medium text-stone-900">
                                    {seat.displayName}
                                  </span>
                                </div>
                                <span className="shrink-0 text-[11px] text-stone-500 tabular-nums">
                                  {formatRecord(seat.wins, seat.draws, seat.losses, seat.pointDiff)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          )}

          {filteredSummary.byes.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-amber-900">
                <Coffee className="h-3.5 w-3.5 text-amber-700" />
                {t.active.byesSectionTitle}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {filteredSummary.byes.map((b) => (
                  <span
                    key={b.entityId}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-stone-800"
                  >
                    {b.label} · {formatRecord(b.wins, b.draws, b.losses, b.pointDiff)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
