import { useState } from 'react';
import {
  getAnalyticsConsent,
  type AnalyticsConsentStatus,
  type AnalyticsController
} from '../../infrastructure/analytics.js';
import {
  describeConsentStatus,
  getAnalyticsUiCopy
} from '../../infrastructure/analytics-consent-ui.js';
import { useI18n } from '../../i18n/context.js';

interface AnalyticsConsentControlsProps {
  controller: AnalyticsController;
  pagePath: string;
  pageTitle: string;
}

export function AnalyticsConsentBanner({
  controller,
  pagePath,
  pageTitle
}: AnalyticsConsentControlsProps) {
  const { locale } = useI18n();
  const [consent, setConsent] = useState<AnalyticsConsentStatus>(() => controller.getConsent());
  const copy = getAnalyticsUiCopy(locale);

  if (!controller.isConfigured() || consent !== 'unset') {
    return null;
  }

  return (
    <aside
      role="region"
      aria-label={copy.bannerTitle}
      data-analytics-consent-banner="true"
      className="no-print fixed inset-x-3 bottom-3 z-40 mx-auto max-w-3xl rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:inset-x-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-xs">
          <p className="font-bold text-stone-900">{copy.bannerTitle}</p>
          <p className="leading-relaxed text-stone-600">{copy.bannerBody}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              controller.setConsent('denied');
              setConsent('denied');
            }}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            {copy.declineBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              controller.setConsent('granted');
              controller.trackPageView(pagePath, pageTitle);
              setConsent('granted');
            }}
            className="rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            {copy.acceptBtn}
          </button>
        </div>
      </div>
    </aside>
  );
}

export function AnalyticsPrivacyTrigger({
  controller,
  pagePath,
  pageTitle
}: AnalyticsConsentControlsProps) {
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState<AnalyticsConsentStatus>(() =>
    controller.isConfigured() ? getAnalyticsConsent() : 'denied'
  );
  const copy = getAnalyticsUiCopy(locale);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setConsent(controller.isConfigured() ? getAnalyticsConsent() : 'denied');
          setOpen(true);
        }}
        className="hover:text-stone-900 hover:underline"
      >
        {copy.privacyLinkLabel}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.modalTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 text-left shadow-2xl">
            <h2 className="text-base font-bold text-stone-900">{copy.modalTitle}</h2>
            <p className="mt-2 text-xs leading-relaxed text-stone-600">{copy.modalIntro}</p>
            <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-800">
              {describeConsentStatus(controller.isConfigured(), consent, copy)}
            </p>

            <div className="mt-3 space-y-1">
              <h3 className="text-xs font-bold text-emerald-900">{copy.collectedTitle}</h3>
              <ul className="list-disc space-y-1 pl-4 text-xs text-stone-600">
                {copy.collectedItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="mt-3 space-y-1">
              <h3 className="text-xs font-bold text-stone-900">{copy.neverCollectedTitle}</h3>
              <ul className="list-disc space-y-1 pl-4 text-xs text-stone-600">
                {copy.neverCollectedItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {controller.isConfigured() && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      controller.setConsent('denied');
                      setConsent('denied');
                      setOpen(false);
                    }}
                    className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    {copy.revokeStatsBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      controller.setConsent('granted');
                      controller.trackPageView(pagePath, pageTitle);
                      setConsent('granted');
                      setOpen(false);
                    }}
                    className="rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {copy.acceptStatsBtn}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                {copy.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
