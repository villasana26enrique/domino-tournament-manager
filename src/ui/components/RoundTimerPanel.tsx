import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  ChevronDown,
  Clock,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
  Volume2
} from 'lucide-react';
import { computeTimerSnapshot, type RoundTimerState } from '../../core/index.js';
import type { PersistedRound } from '../../application/ports/tournament-repository.js';
import { playExpiredAlarm, playWarningChime } from '../../infrastructure/audio-alerts.js';
import { useI18n } from '../../i18n/context.js';
import { localizeStageName } from '../../i18n/domain-labels.js';

interface RoundTimerPanelProps {
  round: PersistedRound;
  warningBeforeEndSeconds: number;
  busy: boolean;
  onStartOrResume: () => Promise<void>;
  onPause: () => Promise<void>;
  onExpireNow: () => Promise<void>;
  onSyncTimer: () => Promise<{ warningTriggered: boolean; expiredTriggered: boolean } | null>;
}

export function RoundTimerPanel({
  round,
  warningBeforeEndSeconds,
  busy,
  onStartOrResume,
  onPause,
  onExpireNow,
  onSyncTimer
}: RoundTimerPanelProps) {
  const { locale, t } = useI18n();
  const [nowUtcMs, setNowUtcMs] = useState(() => Date.now());
  const [muted, setMuted] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [noticeType, setNoticeType] = useState<'warning' | 'expired' | null>(null);
  const syncingRef = useRef(false);

  const timerState: RoundTimerState = {
    durationSeconds: round.durationSeconds,
    warningBeforeEndSeconds,
    elapsedBeforeRunMs: round.elapsedBeforeRunMs,
    timerStartedAtUtcMs: round.timerStartedAtUtcMs,
    warningFiredAtUtcMs: round.warningFiredAtUtcMs,
    expiredFiredAtUtcMs: round.expiredFiredAtUtcMs
  };

  const snap = computeTimerSnapshot(timerState, nowUtcMs);

  useEffect(() => {
    setNowUtcMs(Date.now());
  }, [round.id, round.elapsedBeforeRunMs, round.timerStartedAtUtcMs, round.status]);

  useEffect(() => {
    if (round.timerStartedAtUtcMs === null) return;

    const interval = window.setInterval(() => {
      setNowUtcMs(Date.now());
    }, 250);

    return () => window.clearInterval(interval);
  }, [round.timerStartedAtUtcMs]);

  useEffect(() => {
    if (!snap.shouldFireWarning && !snap.shouldFireExpired) return;
    if (syncingRef.current) return;

    syncingRef.current = true;
    void onSyncTimer()
      .then((res) => {
        if (!res) return;
        if (res.expiredTriggered) {
          if (!muted) playExpiredAlarm();
          setNoticeType('expired');
        } else if (res.warningTriggered) {
          if (!muted) playWarningChime();
          setNoticeType('warning');
        }
      })
      .finally(() => {
        syncingRef.current = false;
      });
  }, [snap.shouldFireWarning, snap.shouldFireExpired, muted, onSyncTimer]);

  const isRunning = snap.isRunning;
  const isExpired = snap.isExpired || round.status === 'time_expired';
  const isWarning = !isExpired && snap.isWarningZone;
  const isCompleted = round.status === 'completed';

  const cardTheme = isExpired
    ? 'border-rose-300 bg-rose-950 text-white'
    : isWarning
      ? 'border-amber-300 bg-amber-950 text-white'
      : 'border-emerald-900 bg-emerald-950 text-white';

  const barColor = isExpired
    ? 'bg-rose-400'
    : isWarning
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const warnMins = Math.max(1, Math.round(warningBeforeEndSeconds / 60));

  return (
    <section
      data-testid="round-timer-panel"
      className={`rounded-2xl border shadow-sm transition-all sm:rounded-3xl ${
        isRunning ? 'px-3.5 py-2.5 sm:px-5 sm:py-4' : 'p-3.5 sm:p-5'
      } ${cardTheme}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        {/* Compact Clock & Stage */}
        <div className="flex min-w-0 items-center gap-3 sm:block sm:space-y-1">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold sm:text-xs">
              <Clock className="h-3 w-3 shrink-0" />
              <span className="truncate">{localizeStageName(round.stageName, locale)}</span>
            </span>
            <span
              className={`hidden rounded-full px-2.5 py-0.5 text-[11px] font-semibold sm:inline-flex ${
                isExpired
                  ? 'bg-rose-500/30 text-rose-100'
                  : isWarning
                    ? 'bg-amber-500/30 text-amber-100'
                    : isRunning
                      ? 'bg-emerald-500/30 text-emerald-100'
                      : 'bg-white/10 text-stone-200'
              }`}
            >
              {t.timer.statusLabels[round.status]}
            </span>
          </div>

          <div className="flex items-baseline gap-2.5 sm:gap-3">
            <p
              aria-label={t.timer.clockAria}
              className={`font-mono font-extrabold tracking-tight tabular-nums ${
                isRunning ? 'text-2xl sm:text-5xl' : 'text-3xl sm:text-5xl'
              }`}
            >
              {snap.formatted}
            </p>
            <p className="hidden text-xs text-white/75 sm:block">
              {t.timer.durationLabel(Math.round(round.durationSeconds / 60))}
            </p>
          </div>
        </div>

        {/* Essential Controls + Clock Options Drawer Toggle */}
        <div className="flex shrink-0 items-center gap-2">
          {!isCompleted && !isExpired && !isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setNoticeType(null);
                void onStartOrResume();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-stone-950 shadow-sm transition hover:bg-amber-300 disabled:opacity-50 sm:px-5 sm:py-2.5 sm:text-sm"
            >
              <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {round.elapsedBeforeRunMs > 0 ? t.timer.resume : t.timer.startRound}
            </button>
          )}

          {!isCompleted && isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onPause()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/25 disabled:opacity-50 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <Pause className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {t.timer.pause}
            </button>
          )}

          <button
            type="button"
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-2.5 py-2 text-xs font-medium text-white/90 transition hover:bg-white/20 sm:px-3 sm:py-2.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{t.timer.optionsLabel}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${optionsOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Collapsible Clock Options (Sound, Test Alarm, Manual Expire) */}
      {optionsOpen && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/15 pt-2.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? t.timer.enableSoundAria : t.timer.muteSoundAria}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white/90 transition hover:bg-white/15"
          >
            {muted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            {muted ? t.timer.mutedLabel : t.timer.soundActiveLabel}
          </button>

          <button
            type="button"
            onClick={() => playWarningChime()}
            aria-label={t.timer.testSoundAria}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white/90 transition hover:bg-white/15"
          >
            <Volume2 className="h-3.5 w-3.5" />
            {t.timer.testSoundLabel}
          </button>

          {!isCompleted && !isExpired && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOptionsOpen(false);
                void onExpireNow();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white/90 transition hover:bg-white/15 disabled:opacity-50"
            >
              <SkipForward className="h-3.5 w-3.5" />
              {t.timer.endTime}
            </button>
          )}
        </div>
      )}

      {/* Progress Bar */}
      <div className={`h-1.5 w-full overflow-hidden rounded-full bg-white/15 ${isRunning ? 'mt-2 sm:mt-3' : 'mt-3 sm:mt-4'}`}>
        <div
          className={`h-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.round(snap.progressRatio * 100)}%` }}
        />
      </div>

      {/* Alert Banners */}
      {(noticeType !== null || isExpired || isWarning || snap.clockMovedBackwards) && (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs font-medium text-white">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            {snap.clockMovedBackwards
              ? t.timer.clockBackwardsNotice
              : isExpired
                ? noticeType === 'expired'
                  ? t.timer.expiredNotice
                  : t.timer.expiredBanner
                : noticeType === 'warning'
                  ? t.timer.warningNotice(warnMins)
                  : t.timer.warningBanner}
          </span>
        </div>
      )}
    </section>
  );
}
