import { useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Dices,
  Info,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import type { PairFormationMode } from '../../core/index.js';
import {
  getTournamentModality,
  type TournamentRecord
} from '../../application/ports/tournament-repository.js';
import { useI18n } from '../../i18n/context.js';
import { FREE_MAX_PLAYERS } from '../../infrastructure/commercial-config.js';

interface RegistrationScreenProps {
  tournament: TournamentRecord;
  busy: boolean;
  isPro: boolean;
  onBackHome: () => void;
  onAddParticipant: (name: string) => Promise<void>;
  onAddBulk: (rawLines: string) => Promise<void>;
  onUpdateParticipant: (participantId: string, newName: string) => Promise<void>;
  onRemoveParticipant: (participantId: string) => Promise<void>;
  onSetPairFormationMode?: (mode: PairFormationMode) => Promise<void>;
  onAddFixedPair?: (player1Name: string, player2Name: string) => Promise<void>;
  onAddFixedPairsBulk?: (rawLines: string) => Promise<void>;
  onUpdateFixedPair?: (pairId: string, player1Name: string, player2Name: string) => Promise<void>;
  onRemoveFixedPair?: (pairId: string) => Promise<void>;
  onDrawFixedPairs?: (regenerateSeed?: boolean) => Promise<void>;
  onGoToPreview: () => Promise<void>;
  onOpenProModal: (reason?: 'player_limit') => void;
}

const SAMPLE_NAMES = [
  'Carlos Mendoza',
  'María González',
  'José Rodríguez',
  'Ana Pérez',
  'Luis Hernández',
  'Carmen Díaz',
  'Pedro Castillo',
  'Rosa Morales',
  'Jorge Vargas',
  'Elena Herrera',
  'Miguel Rojas',
  'Lucía Torres',
  'Rafael Silva',
  'Patricia Núñez',
  'Andrés Romero',
  'Sofía Navarro',
  'Fernando Gil',
  'Valeria Méndez',
  'Gabriel Peña',
  'Daniela Castro',
  'Héctor León',
  'Isabel Ruiz',
  'Raúl Ortega',
  'Claudia Paredes',
  'Óscar Delgado'
];

const SAMPLE_PAIR_LINES = [
  'José / Pedro',
  'Luis / Carlos',
  'Miguel / Ramón',
  'Ana / María',
  'Jorge / Elena',
  'Rafael / Sofía',
  'Andrés / Lucía',
  'Héctor / Isabel'
];

function matchesRosterQuery(query: string, itemNumber: number, label: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (q.startsWith('#')) {
    const numQuery = q.slice(1).trim();
    if (!numQuery) return true;
    return String(itemNumber) === numQuery;
  }
  if (/^\d+$/.test(q)) {
    return String(itemNumber) === q || label.toLowerCase().includes(q);
  }
  return label.toLowerCase().includes(q);
}

export function RegistrationScreen({
  tournament,
  busy,
  isPro,
  onBackHome,
  onAddParticipant,
  onAddBulk,
  onUpdateParticipant,
  onRemoveParticipant,
  onSetPairFormationMode,
  onAddFixedPair,
  onAddFixedPairsBulk,
  onUpdateFixedPair,
  onRemoveFixedPair,
  onDrawFixedPairs,
  onGoToPreview,
  onOpenProModal
}: RegistrationScreenProps) {
  const { locale, t } = useI18n();
  const [singleName, setSingleName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [showSamples, setShowSamples] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  // Fixed-pairs state
  const [pairP1, setPairP1] = useState('');
  const [pairP2, setPairP2] = useState('');
  const [bulkPairsText, setBulkPairsText] = useState('');
  const [showBulkPairs, setShowBulkPairs] = useState(false);
  const [showSamplePairs, setShowSamplePairs] = useState(false);
  const [editingPairId, setEditingPairId] = useState<string | null>(null);
  const [editingPairP1, setEditingPairP1] = useState('');
  const [editingPairP2, setEditingPairP2] = useState('');
  const [rosterQuery, setRosterQuery] = useState('');
  const singleInputRef = useRef<HTMLInputElement | null>(null);
  const pairP1InputRef = useRef<HTMLInputElement | null>(null);

  const isFixedPairs = getTournamentModality(tournament) === 'fixed_pairs';
  const formationMode: PairFormationMode = tournament.pairFormationMode ?? 'manual';
  const fixedPairs = tournament.fixedPairs ?? [];
  const participantById = new Map(tournament.participants.map((p) => [p.id, p]));

  const count = tournament.participants.length;

  async function handleAddSingle(e: FormEvent) {
    e.preventDefault();
    const submitted = singleName;
    if (!submitted.trim()) return;
    await onAddParticipant(submitted);
    setSingleName((cur) => (cur === submitted ? '' : cur));
    singleInputRef.current?.focus();
  }

  async function handleAddBulk(e: FormEvent) {
    e.preventDefault();
    if (!bulkText.trim()) return;
    await onAddBulk(bulkText);
    setBulkText('');
  }

  async function handleSaveEdit(participantId: string) {
    if (!editingName.trim()) return;
    await onUpdateParticipant(participantId, editingName);
    setEditingId(null);
    setEditingName('');
  }

  async function handleQuickSample(sampleCount: number) {
    const names = SAMPLE_NAMES.slice(0, sampleCount).join('\n');
    await onAddBulk(names);
  }

  async function handleAddSinglePair(e: FormEvent) {
    e.preventDefault();
    const submittedP1 = pairP1;
    const submittedP2 = pairP2;
    if (!onAddFixedPair || !submittedP1.trim() || !submittedP2.trim()) return;
    await onAddFixedPair(submittedP1, submittedP2);
    setPairP1((cur) => (cur === submittedP1 ? '' : cur));
    setPairP2((cur) => (cur === submittedP2 ? '' : cur));
    pairP1InputRef.current?.focus();
  }

  async function handleAddBulkPairs(e: FormEvent) {
    e.preventDefault();
    if (!onAddFixedPairsBulk || !bulkPairsText.trim()) return;
    await onAddFixedPairsBulk(bulkPairsText);
    setBulkPairsText('');
  }

  async function handleSavePairEdit(pairId: string) {
    if (!onUpdateFixedPair || !editingPairP1.trim() || !editingPairP2.trim()) return;
    await onUpdateFixedPair(pairId, editingPairP1, editingPairP2);
    setEditingPairId(null);
    setEditingPairP1('');
    setEditingPairP2('');
  }

  async function handleQuickSamplePairs(pairsCount: number) {
    if (!onAddFixedPairsBulk) return;
    await onAddFixedPairsBulk(SAMPLE_PAIR_LINES.slice(0, pairsCount).join('\n'));
  }

  if (isFixedPairs) {
    const pairsCount = fixedPairs.length;
    const isEvenRoster = count >= 4 && count % 2 === 0;
    const canGenerateFixedPairs =
      formationMode === 'manual' ? pairsCount >= 2 : isEvenRoster;
    const projectedPairs = formationMode === 'manual' ? pairsCount : Math.floor(count / 2);
    const projectedMatches =
      projectedPairs >= 2 ? (projectedPairs * (projectedPairs - 1)) / 2 : 0;
    const projectedTables = Math.floor(projectedPairs / 2);

    const mobileSummaryLabel =
      formationMode === 'manual'
        ? pairsCount >= 2
          ? t.registration.fixedPairs.pairsRosterTitle(pairsCount)
          : t.registration.fixedPairs.needMorePairs(2 - pairsCount)
        : isEvenRoster
          ? `${count} ${t.registration.registeredPlural} · ${t.home.pairsCount(projectedPairs)}`
          : t.registration.fixedPairs.randomNeedEvenHint(count);

    return (
      <div className="space-y-4 pb-24 sm:space-y-6 sm:pb-0">
        {/* Header + Single Responsive Primary Action */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <button
              type="button"
              onClick={onBackHome}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.registration.backHome}
            </button>
            <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
              {t.registration.fixedPairs.title}
            </h1>
            <p className="text-xs text-stone-500 sm:text-sm">
              {t.registration.tournamentLabel}{' '}
              <span className="font-semibold text-stone-800">{tournament.name}</span>
            </p>
          </div>

          <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-stone-200 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
            <span className="min-w-0 truncate text-xs font-medium text-stone-700 sm:hidden">
              {mobileSummaryLabel}
            </span>
            <button
              type="button"
              disabled={busy || !canGenerateFixedPairs}
              onClick={() => void onGoToPreview()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 sm:py-3"
            >
              {t.registration.generateButton}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Pair formation toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-3">
          <span className="text-xs font-semibold text-stone-700">
            {t.registration.fixedPairs.formationLabel}
          </span>
          <div className="inline-flex flex-wrap gap-2">
            {(
              [
                { id: 'manual', label: t.registration.fixedPairs.formationManual },
                { id: 'random_draw', label: t.registration.fixedPairs.formationRandom }
              ] as const
            ).map((opt) => {
              const active = formationMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={active}
                  onClick={() => void onSetPairFormationMode?.(opt.id)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-emerald-700 bg-emerald-800 text-white'
                      : 'border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Concise Status Banner */}
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
            !canGenerateFixedPairs
              ? 'border-stone-200 bg-white text-stone-600'
              : 'border-emerald-200 bg-emerald-50 text-emerald-950'
          }`}
        >
          {canGenerateFixedPairs ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-amber-600" />
          )}
          <p className="font-medium">
            {formationMode === 'manual'
              ? pairsCount >= 2
                ? t.registration.fixedPairs.readyBannerTitle(
                    pairsCount,
                    projectedMatches,
                    projectedTables
                  )
                : t.registration.fixedPairs.needMorePairs(2 - pairsCount)
              : isEvenRoster
                ? `${count} ${t.registration.registeredPlural} · ${t.home.pairsCount(projectedPairs)} · ${projectedMatches} ${
                    locale === 'en' ? 'matches' : 'partidos'
                  }`
                : t.registration.fixedPairs.randomNeedEvenHint(count)}
          </p>
        </div>

        {formationMode === 'manual' ? (
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="space-y-3 lg:col-span-2">
              {/* Single Pair Form (Primary) */}
              <form
                onSubmit={handleAddSinglePair}
                className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold text-stone-800">
                    <span>{t.registration.fixedPairs.player1Label}</span>
                    <input
                      ref={pairP1InputRef}
                      type="text"
                      value={pairP1}
                      onChange={(e) => setPairP1(e.target.value)}
                      placeholder={t.registration.fixedPairs.player1Placeholder}
                      maxLength={80}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-normal text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-stone-800">
                    <span>{t.registration.fixedPairs.player2Label}</span>
                    <input
                      type="text"
                      value={pairP2}
                      onChange={(e) => setPairP2(e.target.value)}
                      placeholder={t.registration.fixedPairs.player2Placeholder}
                      maxLength={80}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-normal text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy || !pairP1.trim() || !pairP2.trim()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
                >
                  <UserPlus className="h-4 w-4" />
                  {t.registration.fixedPairs.addPairButton}
                </button>
              </form>

              {/* Collapsible Bulk Paste Pairs */}
              <div className="rounded-2xl border border-stone-200 bg-white shadow-xs">
                <button
                  type="button"
                  aria-expanded={showBulkPairs}
                  onClick={() => setShowBulkPairs((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-stone-700 transition hover:text-stone-900"
                >
                  <span>{t.registration.fixedPairs.bulkToggleLabel}</span>
                  {showBulkPairs ? (
                    <ChevronUp className="h-4 w-4 text-stone-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-stone-400" />
                  )}
                </button>
                {showBulkPairs && (
                  <form onSubmit={handleAddBulkPairs} className="space-y-3 border-t border-stone-100 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <label
                        htmlFor="bulk-fixed-pairs-list"
                        className="block text-xs font-semibold text-stone-800"
                      >
                        {t.registration.fixedPairs.bulkLabel}
                      </label>
                      <span className="text-[11px] text-stone-400">
                        {t.registration.fixedPairs.bulkHint}
                      </span>
                    </div>
                    <textarea
                      id="bulk-fixed-pairs-list"
                      rows={4}
                      value={bulkPairsText}
                      onChange={(e) => setBulkPairsText(e.target.value)}
                      placeholder={t.registration.fixedPairs.bulkPlaceholder}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                    <button
                      type="submit"
                      disabled={busy || bulkPairsText.trim().length === 0}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-40"
                    >
                      {t.registration.fixedPairs.addBulkPairsButton}
                    </button>
                  </form>
                )}
              </div>

              {pairsCount === 0 && (
                <div className="rounded-2xl border border-stone-200 bg-stone-100/70">
                  <button
                    type="button"
                    aria-expanded={showSamplePairs}
                    onClick={() => setShowSamplePairs((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-stone-600 transition hover:text-stone-900"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                      {t.registration.fixedPairs.sampleToggleLabel}
                    </span>
                    {showSamplePairs ? (
                      <ChevronUp className="h-4 w-4 text-stone-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-stone-400" />
                    )}
                  </button>
                  {showSamplePairs && (
                    <div className="flex flex-wrap gap-2 border-t border-stone-200/70 px-4 py-3">
                      {[4, 6, 8].map((n) => (
                        <button
                          key={n}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickSamplePairs(n)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-emerald-500 hover:text-emerald-800"
                        >
                          {t.registration.fixedPairs.quickSamplePairs(n)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Registered Pairs Roster */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-3">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
                  <Users className="h-4 w-4 text-emerald-700" />
                  {t.registration.fixedPairs.pairsRosterTitle(pairsCount)}
                </h2>
                {pairsCount >= 8 && (
                  <div className="relative w-full sm:w-56">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <input
                      type="search"
                      value={rosterQuery}
                      onChange={(e) => setRosterQuery(e.target.value)}
                      placeholder={t.registration.rosterSearchPlaceholder}
                      aria-label={t.registration.rosterSearchAria}
                      className="w-full rounded-xl border border-stone-300 bg-white py-1.5 pr-3 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                )}
              </div>

              {pairsCount === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 py-14 text-center text-sm text-stone-400">
                  {t.registration.fixedPairs.emptyPairsRoster}
                </div>
              ) : (() => {
                const filteredPairs = fixedPairs.filter((pair) =>
                  matchesRosterQuery(rosterQuery, pair.number, pair.displayName)
                );
                if (filteredPairs.length === 0) {
                  return (
                    <div className="rounded-xl border border-dashed border-stone-200 py-8 text-center text-xs text-stone-500">
                      {t.registration.rosterSearchNoMatches}
                    </div>
                  );
                }
                return (
                <ul className="divide-y divide-stone-100">
                  {filteredPairs.map((pair) => {
                    const isEditing = editingPairId === pair.id;
                    const p1Name = participantById.get(pair.playerIds[0])?.displayName ?? '';
                    const p2Name = participantById.get(pair.playerIds[1])?.displayName ?? '';
                    return (
                      <li
                        key={pair.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xs font-bold text-stone-700">
                            #{pair.number}
                          </span>
                          {isEditing ? (
                            <div className="grid flex-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                aria-label={t.registration.fixedPairs.player1Label}
                                value={editingPairP1}
                                onChange={(e) => setEditingPairP1(e.target.value)}
                                className="w-full rounded-lg border border-emerald-500 px-2.5 py-1 text-sm text-stone-900 focus:outline-none"
                              />
                              <input
                                type="text"
                                aria-label={t.registration.fixedPairs.player2Label}
                                value={editingPairP2}
                                onChange={(e) => setEditingPairP2(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSavePairEdit(pair.id);
                                  if (e.key === 'Escape') setEditingPairId(null);
                                }}
                                className="w-full rounded-lg border border-emerald-500 px-2.5 py-1 text-sm text-stone-900 focus:outline-none"
                              />
                            </div>
                          ) : (
                            <span className="break-words text-sm font-medium text-stone-800">
                              {pair.displayName}
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() => void handleSavePairEdit(pair.id)}
                              aria-label={t.registration.saveNameAria}
                              className="rounded-lg bg-emerald-700 p-1.5 text-white hover:bg-emerald-600"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPairId(pair.id);
                                setEditingPairP1(p1Name);
                                setEditingPairP2(p2Name);
                              }}
                              aria-label={t.registration.fixedPairs.editPairAria(pair.displayName)}
                              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onRemoveFixedPair?.(pair.id)}
                            aria-label={t.registration.fixedPairs.removePairAria(pair.displayName)}
                            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                );
              })()}
            </section>
          </div>
        ) : (
          /* Random Draw Mode: Register individual players + Draw / Redraw pairs */
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="space-y-3 lg:col-span-2">
              <form
                onSubmit={handleAddSingle}
                className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
              >
                <label
                  htmlFor="single-participant-name"
                  className="block text-sm font-semibold text-stone-900"
                >
                  {t.registration.singleNameLabel}
                </label>
                <div className="flex gap-2">
                  <input
                    ref={singleInputRef}
                    id="single-participant-name"
                    type="text"
                    value={singleName}
                    onChange={(e) => setSingleName(e.target.value)}
                    placeholder={t.registration.singleNamePlaceholder}
                    maxLength={80}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <button
                    type="submit"
                    disabled={busy || singleName.trim().length === 0}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
                  >
                    <UserPlus className="h-4 w-4" />
                    {t.registration.addPlayerButton}
                  </button>
                </div>
              </form>

              <div className="rounded-2xl border border-stone-200 bg-white shadow-xs">
                <button
                  type="button"
                  aria-expanded={showBulk}
                  onClick={() => setShowBulk((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-stone-700 transition hover:text-stone-900"
                >
                  <span>{t.registration.bulkToggleLabel}</span>
                  {showBulk ? (
                    <ChevronUp className="h-4 w-4 text-stone-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-stone-400" />
                  )}
                </button>
                {showBulk && (
                  <form onSubmit={handleAddBulk} className="space-y-3 border-t border-stone-100 p-4">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="bulk-participant-list"
                        className="block text-xs font-semibold text-stone-800"
                      >
                        {t.registration.bulkLabel}
                      </label>
                      <span className="text-[11px] text-stone-400">{t.registration.bulkHint}</span>
                    </div>
                    <textarea
                      id="bulk-participant-list"
                      rows={4}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={t.registration.bulkPlaceholder}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                    <button
                      type="submit"
                      disabled={busy || bulkText.trim().length === 0}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-40"
                    >
                      {t.registration.addListButton}
                    </button>
                  </form>
                )}
              </div>

              {count === 0 && (
                <div className="rounded-2xl border border-stone-200 bg-stone-100/70">
                  <button
                    type="button"
                    aria-expanded={showSamples}
                    onClick={() => setShowSamples((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-stone-600 transition hover:text-stone-900"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                      {t.registration.sampleToggleLabel}
                    </span>
                    {showSamples ? (
                      <ChevronUp className="h-4 w-4 text-stone-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-stone-400" />
                    )}
                  </button>
                  {showSamples && (
                    <div className="flex flex-wrap gap-2 border-t border-stone-200/70 px-4 py-3">
                      {[8, 12, 16].map((n) => (
                        <button
                          key={n}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickSample(n)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-emerald-500 hover:text-emerald-800"
                        >
                          {t.registration.quickSamplePlayers(n)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-5 lg:col-span-3">
              {/* Drawn Pairs Result Card */}
              <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
                      <Dices className="h-4 w-4 text-emerald-700" />
                      {t.registration.fixedPairs.drawnPairsPreviewTitle(fixedPairs.length)}
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-500">
                      {t.registration.fixedPairs.drawSeedHint(tournament.seed)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !isEvenRoster}
                    onClick={() => void onDrawFixedPairs?.(fixedPairs.length > 0)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    {fixedPairs.length > 0
                      ? t.registration.fixedPairs.redrawPairsButton
                      : t.registration.fixedPairs.drawPairsButton}
                  </button>
                </div>

                {fixedPairs.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-stone-200 p-4 text-xs text-stone-500">
                    {t.registration.fixedPairs.drawnPairsPendingHint}
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {fixedPairs.map((pair) => (
                      <div
                        key={pair.id}
                        className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs"
                      >
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-800 font-bold text-white">
                          #{pair.number}
                        </span>
                        <span className="break-words font-semibold text-stone-900">
                          {pair.displayName}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Individual Players Roster */}
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
                    <Users className="h-4 w-4 text-emerald-700" />
                    {t.registration.rosterTitle(count)}
                  </h2>
                  {count >= 10 && (
                    <div className="relative w-full sm:w-56">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                      <input
                        type="search"
                        value={rosterQuery}
                        onChange={(e) => setRosterQuery(e.target.value)}
                        placeholder={t.registration.rosterSearchPlaceholder}
                        aria-label={t.registration.rosterSearchAria}
                        className="w-full rounded-xl border border-stone-300 bg-white py-1.5 pr-3 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  )}
                </div>

                {count === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-200 py-10 text-center text-sm text-stone-400">
                    {t.registration.emptyRoster}
                  </div>
                ) : (() => {
                  const filteredParticipants = tournament.participants.filter((p) =>
                    matchesRosterQuery(rosterQuery, p.number, p.displayName)
                  );
                  if (filteredParticipants.length === 0) {
                    return (
                      <div className="rounded-xl border border-dashed border-stone-200 py-8 text-center text-xs text-stone-500">
                        {t.registration.rosterSearchNoMatches}
                      </div>
                    );
                  }
                  return (
                  <ul className="divide-y divide-stone-100">
                    {filteredParticipants.map((p) => {
                      const isEditing = editingId === p.id;
                      return (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xs font-bold text-stone-700">
                              #{p.number}
                            </span>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveEdit(p.id);
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                autoFocus
                                className="w-full rounded-lg border border-emerald-500 px-2.5 py-1 text-sm text-stone-900 focus:outline-none"
                              />
                            ) : (
                              <span className="truncate text-sm font-medium text-stone-800">
                                {p.displayName}
                              </span>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {isEditing ? (
                              <button
                                type="button"
                                onClick={() => void handleSaveEdit(p.id)}
                                aria-label={t.registration.saveNameAria}
                                className="rounded-lg bg-emerald-700 p-1.5 text-white hover:bg-emerald-600"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(p.id);
                                  setEditingName(p.displayName);
                                }}
                                aria-label={t.registration.editPlayerAria(p.displayName)}
                                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void onRemoveParticipant(p.id)}
                              aria-label={t.registration.removePlayerAria(p.displayName)}
                              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  );
                })()}
              </section>
            </div>
          </div>
        )}
      </div>
    );
  }

  const canGenerate = count >= 4;
  const isMultipleOf4 = count >= 4 && count % 4 === 0;

  return (
    <div className="space-y-4 pb-24 sm:space-y-6 sm:pb-0">
      {/* Header + Single Responsive Primary Action */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.registration.backHome}
          </button>
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">{t.registration.title}</h1>
          <p className="text-xs text-stone-500 sm:text-sm">
            {t.registration.tournamentLabel}{' '}
            <span className="font-semibold text-stone-800">{tournament.name}</span>
          </p>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-stone-200 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
          <span className="min-w-0 truncate text-xs font-medium text-stone-700 sm:hidden">
            {count}{' '}
            {count === 1 ? t.registration.registeredSingular : t.registration.registeredPlural}
            {canGenerate ? ` · ${t.registration.tablesCount(Math.floor(count / 4))}` : ''}
          </span>
          <button
            type="button"
            disabled={busy || !canGenerate}
            onClick={() => void onGoToPreview()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 sm:py-3"
          >
            {t.registration.generateButton}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Concise Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
          !canGenerate
            ? 'border-stone-200 bg-white text-stone-600'
            : isMultipleOf4
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-amber-200 bg-amber-50 text-amber-950'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {isMultipleOf4 ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-amber-600" />
          )}
          <p className="font-medium">
            {count}{' '}
            {count === 1 ? t.registration.registeredSingular : t.registration.registeredPlural}
            {canGenerate
              ? ` · ${t.registration.tablesCount(Math.floor(count / 4))}`
              : ` · ${t.registration.needMorePlayers(4 - count)}`}
          </p>
        </div>

        {!isPro && (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium opacity-90">
              {count >= FREE_MAX_PLAYERS
                ? t.registration.freeLimitReached(FREE_MAX_PLAYERS)
                : t.registration.freeLimitHint(count, FREE_MAX_PLAYERS)}
            </span>
            <button
              type="button"
              onClick={() => onOpenProModal('player_limit')}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-stone-950 transition hover:bg-amber-300"
            >
              <Crown className="h-3 w-3" />
              {t.registration.upgradeProShort}
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Input Forms */}
        <div className="space-y-3 lg:col-span-2">
          <form
            onSubmit={handleAddSingle}
            className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
          >
            <label
              htmlFor="single-participant-name"
              className="block text-sm font-semibold text-stone-900"
            >
              {t.registration.singleNameLabel}
            </label>
            <div className="flex gap-2">
              <input
                ref={singleInputRef}
                id="single-participant-name"
                type="text"
                value={singleName}
                onChange={(e) => setSingleName(e.target.value)}
                placeholder={t.registration.singleNamePlaceholder}
                maxLength={80}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              <button
                type="submit"
                disabled={busy || singleName.trim().length === 0}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
              >
                <UserPlus className="h-4 w-4" />
                {t.registration.addPlayerButton}
              </button>
            </div>
          </form>

          {/* Collapsible Bulk Paste */}
          <div className="rounded-2xl border border-stone-200 bg-white shadow-xs">
            <button
              type="button"
              aria-expanded={showBulk}
              onClick={() => setShowBulk((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-stone-700 transition hover:text-stone-900"
            >
              <span>{t.registration.bulkToggleLabel}</span>
              {showBulk ? (
                <ChevronUp className="h-4 w-4 text-stone-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-stone-400" />
              )}
            </button>
            {showBulk && (
              <form onSubmit={handleAddBulk} className="space-y-3 border-t border-stone-100 p-4">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="bulk-participant-list"
                    className="block text-xs font-semibold text-stone-800"
                  >
                    {t.registration.bulkLabel}
                  </label>
                  <span className="text-[11px] text-stone-400">{t.registration.bulkHint}</span>
                </div>
                <textarea
                  id="bulk-participant-list"
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={t.registration.bulkPlaceholder}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
                <button
                  type="submit"
                  disabled={busy || bulkText.trim().length === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-40"
                >
                  {t.registration.addListButton}
                </button>
              </form>
            )}
          </div>

          {count === 0 && (
            <div className="rounded-2xl border border-stone-200 bg-stone-100/70">
              <button
                type="button"
                aria-expanded={showSamples}
                onClick={() => setShowSamples((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-stone-600 transition hover:text-stone-900"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  {t.registration.sampleToggleLabel}
                </span>
                {showSamples ? (
                  <ChevronUp className="h-4 w-4 text-stone-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-stone-400" />
                )}
              </button>
              {showSamples && (
                <div className="flex flex-wrap gap-2 border-t border-stone-200/70 px-4 py-3">
                  {[12, 15, 16, 25].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickSample(n)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-emerald-500 hover:text-emerald-800"
                    >
                      {t.registration.quickSamplePlayers(n)}
                      {!isPro && n > FREE_MAX_PLAYERS && (
                        <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                          {t.registration.proTag}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Registered Roster */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-3">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <Users className="h-4 w-4 text-emerald-700" />
              {t.registration.rosterTitle(count)}
            </h2>
            {count >= 10 && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder={t.registration.rosterSearchPlaceholder}
                  aria-label={t.registration.rosterSearchAria}
                  className="w-full rounded-xl border border-stone-300 bg-white py-1.5 pr-3 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            )}
          </div>

          {count === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-200 py-14 text-center text-sm text-stone-400">
              {t.registration.emptyRoster}
            </div>
          ) : (() => {
            const filteredParticipants = tournament.participants.filter((p) =>
              matchesRosterQuery(rosterQuery, p.number, p.displayName)
            );
            if (filteredParticipants.length === 0) {
              return (
                <div className="rounded-xl border border-dashed border-stone-200 py-8 text-center text-xs text-stone-500">
                  {t.registration.rosterSearchNoMatches}
                </div>
              );
            }
            return (
            <ul className="divide-y divide-stone-100">
              {filteredParticipants.map((p) => {
                const isEditing = editingId === p.id;
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xs font-bold text-stone-700">
                        #{p.number}
                      </span>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveEdit(p.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          className="w-full rounded-lg border border-emerald-500 px-2.5 py-1 text-sm text-stone-900 focus:outline-none"
                        />
                      ) : (
                        <span className="truncate text-sm font-medium text-stone-800">
                          {p.displayName}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {isEditing ? (
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(p.id)}
                          aria-label={t.registration.saveNameAria}
                          className="rounded-lg bg-emerald-700 p-1.5 text-white hover:bg-emerald-600"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(p.id);
                            setEditingName(p.displayName);
                          }}
                          aria-label={t.registration.editPlayerAria(p.displayName)}
                          className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onRemoveParticipant(p.id)}
                        aria-label={t.registration.removePlayerAria(p.displayName)}
                        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            );
          })()}
        </section>
      </div>
    </div>
  );
}
