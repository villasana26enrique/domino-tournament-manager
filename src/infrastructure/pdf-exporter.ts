import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildRoundAssignmentsSummary,
  DomainValidationError,
  resolveFixedPairChampion,
  type AssignmentsScope,
  type CoreLocale,
  type EarlyTerminationInfo,
  type FixedPairStandingRow,
  type RoundAssignmentsSummary,
  type StandingRow,
  type StructuredRulesDocument,
  type TournamentStatistics
} from '../core/index.js';
import {
  getTournamentModality,
  type TournamentRecord
} from '../application/ports/tournament-repository.js';
import { localizeStageName } from '../i18n/domain-labels.js';
import { getAnalyticsController } from './analytics.js';
import type { ClubBranding } from './club-branding-store.js';

export interface PdfExportOptions {
  isPro?: boolean;
  clubBranding?: ClubBranding;
  fixedPairStandings?: readonly FixedPairStandingRow[];
  earlyTermination?: EarlyTerminationInfo | null;
}

export interface TableSheetsPdfOptions extends PdfExportOptions {
  locale?: CoreLocale;
  roundNumber?: number;
  scope?: AssignmentsScope;
}

export interface TableSheetsPdfResult {
  bytes: Uint8Array;
  pageCount: number;
  summary: RoundAssignmentsSummary;
}

function resolveLogoFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  if (dataUrl.startsWith('data:image/png;')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg;') || dataUrl.startsWith('data:image/jpg;')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp;')) return 'WEBP';
  return null;
}

function applyBrandingHeaderExtras(
  doc: jsPDF,
  pageWidth: number,
  margin: number,
  options?: PdfExportOptions
): void {
  if (!options?.isPro) return;
  const branding = options.clubBranding;
  if (!branding) return;

  if (branding.clubName) {
    doc.setTextColor(217, 249, 229);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(sanitizePdfText(branding.clubName), pageWidth - margin, 26, { align: 'right' });
  }

  if (branding.logoDataUrl) {
    const format = resolveLogoFormat(branding.logoDataUrl);
    if (format) {
      try {
        doc.addImage(branding.logoDataUrl, format, pageWidth - margin - 34, 34, 34, 34);
      } catch {
        // Skip invalid image bytes silently so PDF export always succeeds
      }
    }
  }
}

function applyFreeEditionFooter(doc: jsPDF, locale: CoreLocale, options?: PdfExportOptions): void {
  if (options?.isPro) return;
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const label =
    locale === 'en'
      ? 'Domino Tournament Manager - Free Edition'
      : 'Domino Tournament Manager - Free Edition (Edicion gratuita)';

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 113, 108);
    doc.text(label, pageWidth / 2, pageHeight - 20, { align: 'center' });
  }
}

function sanitizePdfText(text: string): string {
  return text
    .replaceAll('→', '->')
    .replaceAll('≥', '>=')
    .replaceAll('≤', '<=')
    .replaceAll('×', 'x')
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replaceAll('“', '"')
    .replaceAll('”', '"');
}

function slugifyFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'tournament'
  );
}

function triggerBrowserDownload(bytes: Uint8Array, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function generateRulesPdfBytes(
  tournamentName: string,
  rules: StructuredRulesDocument,
  seed: string,
  locale: CoreLocale = 'es',
  options?: PdfExportOptions
): Uint8Array {
  const isEn = locale === 'en';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 50;
    }
  };

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 88, 'F');
  applyBrandingHeaderExtras(doc, pageWidth, margin, options);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(
    sanitizePdfText(
      isEn ? `Official Rules - ${tournamentName}` : `Reglamento Oficial - ${tournamentName}`
    ),
    margin,
    38
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(sanitizePdfText(rules.modalityTitle), margin, 58);
  doc.text(
    sanitizePdfText(
      isEn
        ? `Reproducible seed: ${seed} | Version ${rules.version}`
        : `Semilla reproducible: ${seed} | Version ${rules.version}`
    ),
    margin,
    74
  );

  y = 112;
  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(isEn ? 'Overview' : 'Resumen general', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const summaryLines = doc.splitTextToSize(sanitizePdfText(rules.summary), maxWidth) as string[];
  doc.text(summaryLines, margin, y);
  y += summaryLines.length * 14 + 14;

  for (const section of rules.sections) {
    ensureSpace(48);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(6, 78, 59);
    doc.text(sanitizePdfText(section.title), margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(41, 37, 36);

    for (const item of section.items) {
      const wrapped = doc.splitTextToSize(sanitizePdfText(`- ${item}`), maxWidth - 10) as string[];
      ensureSpace(wrapped.length * 14 + 6);
      doc.text(wrapped, margin + 6, y);
      y += wrapped.length * 14 + 5;
    }
    y += 8;
  }

  if (options?.earlyTermination) {
    const et = options.earlyTermination;
    const incidenceTitle = isEn
      ? 'Early termination incidence'
      : 'Incidencia de finalizacion anticipada';
    const incidenceItems = isEn
      ? [
          `Closed exceptionally after ${et.completedLogicalRounds} of ${et.plannedLogicalRounds} planned rounds without altering the frozen initial rules.`,
          `Recorded reason: ${et.note}`
        ]
      : [
          `Torneo finalizado anticipadamente tras ${et.completedLogicalRounds} de ${et.plannedLogicalRounds} jornadas previstas, conservando intacto el reglamento inicial congelado.`,
          `Motivo registrado: ${et.note}`
        ];
    ensureSpace(56);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(180, 83, 9);
    doc.text(sanitizePdfText(incidenceTitle), margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(41, 37, 36);
    for (const item of incidenceItems) {
      const wrapped = doc.splitTextToSize(sanitizePdfText(`- ${item}`), maxWidth - 10) as string[];
      ensureSpace(wrapped.length * 14 + 6);
      doc.text(wrapped, margin + 6, y);
      y += wrapped.length * 14 + 5;
    }
    y += 8;
  }

  applyFreeEditionFooter(doc, locale, options);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function generateFinalReportPdfBytes(
  tournament: TournamentRecord,
  standings: readonly StandingRow[],
  stats: TournamentStatistics,
  locale: CoreLocale = 'es',
  options?: PdfExportOptions
): Uint8Array {
  const isEn = locale === 'en';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 50;

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 86, 'F');
  applyBrandingHeaderExtras(doc, pageWidth, margin, options);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(
    sanitizePdfText(
      isEn ? `Official Report - ${tournament.name}` : `Reporte Oficial - ${tournament.name}`
    ),
    margin,
    36
  );
  const isFixedPairs = getTournamentModality(tournament) === 'fixed_pairs';
  const isSwiss = isFixedPairs && tournament.fixedPairsFormat === 'swiss';
  const isIndividualSwiss = !isFixedPairs && tournament.config.format === 'individual_swiss';
  const teamStandings = options?.fixedPairStandings ?? [];
  const pairCount = tournament.fixedPairs?.length ?? teamStandings.length;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const formatLabel = isFixedPairs
    ? isSwiss
      ? isEn
        ? 'Fixed Pairs - Swiss System'
        : 'Parejas fijas - Sistema suizo'
      : isEn
        ? 'Fixed Pairs - Round Robin'
        : 'Parejas fijas - Todos contra todos'
    : isIndividualSwiss
      ? isEn
        ? 'Individual - Swiss System (Rotating Partners)'
        : 'Individual - Metodo suizo (Companeros rotativos)'
      : isEn
        ? tournament.config.format === 'rounds_all_play'
          ? 'Fixed Rounds (Everyone plays)'
          : 'Qualifying + Knockouts to the Final'
        : tournament.config.format === 'rounds_all_play'
          ? 'Por rondas (todos juegan)'
          : 'Clasificatoria con eliminaciones hasta la Final';
  const logicalRounds =
    tournament.ruleSnapshot?.parameters?.logicalRoundsCount ??
    tournament.overrideRounds ??
    tournament.plannedRounds;
  const swissRoundsDisplay = tournament.earlyTermination
    ? `${tournament.earlyTermination.completedLogicalRounds}/${logicalRounds}`
    : String(logicalRounds);
  doc.text(
    sanitizePdfText(
      isFixedPairs
        ? isSwiss
          ? isEn
            ? `${formatLabel} | ${pairCount} pairs | ${swissRoundsDisplay} rounds (${tournament.rounds.length} turns played)`
            : `${formatLabel} | ${pairCount} parejas | ${swissRoundsDisplay} jornadas (${tournament.rounds.length} turnos jugados)`
          : isEn
            ? `${formatLabel} | ${pairCount} pairs | ${tournament.plannedRounds} turns`
            : `${formatLabel} | ${pairCount} parejas | ${tournament.plannedRounds} turnos`
        : isIndividualSwiss
          ? isEn
            ? `${formatLabel} | ${tournament.participants.length} players | ${swissRoundsDisplay} rounds (${tournament.rounds.length} turns played)`
            : `${formatLabel} | ${tournament.participants.length} jugadores | ${swissRoundsDisplay} jornadas (${tournament.rounds.length} turnos jugados)`
          : isEn
            ? `${formatLabel} | ${tournament.participants.length} players | ${tournament.plannedRounds} rounds`
            : `${formatLabel} | ${tournament.participants.length} participantes | ${tournament.plannedRounds} rondas`
    ),
    margin,
    56
  );
  doc.text(
    sanitizePdfText(isEn ? `Seed: ${tournament.seed}` : `Semilla: ${tournament.seed}`),
    margin,
    72
  );

  y = 108;
  doc.setTextColor(28, 25, 23);

  if (isFixedPairs) {
    const pairChampion =
      tournament.fixedPairChampion ??
      resolveFixedPairChampion(teamStandings, tournament.config.finalTieBreaker, locale);
    if (pairChampion && pairChampion.champions.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      if (!pairChampion.isSharedTitle) {
        const champ = pairChampion.champions[0]!;
        const diffStr = champ.pointDiff >= 0 ? `+${champ.pointDiff}` : String(champ.pointDiff);
        doc.text(
          sanitizePdfText(
            isEn
              ? `Champion Pair: #${champ.pairNumber} ${champ.displayName} (${champ.wins}W-${champ.draws}D-${champ.losses}L, Diff ${diffStr})`
              : `Pareja campeona: #${champ.pairNumber} ${champ.displayName} (${champ.wins}V-${champ.draws}E-${champ.losses}D, Dif ${diffStr})`
          ),
          margin,
          y
        );
        y += 18;
      } else {
        const names = pairChampion.champions.map((c) => `#${c.pairNumber} ${c.displayName}`).join(' & ');
        doc.text(
          sanitizePdfText(
            isEn ? `1st Place Tie: ${names}` : `Empate en 1.o puesto: ${names}`
          ),
          margin,
          y
        );
        y += 14;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const noteLines = doc.splitTextToSize(
          sanitizePdfText(pairChampion.resolutionNote),
          pageWidth - margin * 2
        ) as string[];
        doc.text(noteLines, margin, y);
        y += noteLines.length * 12 + 8;
      }
    }

    if (tournament.earlyTermination) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      const earlyMsg = isEn
        ? `Early termination (${tournament.earlyTermination.completedLogicalRounds} of ${tournament.earlyTermination.plannedLogicalRounds} planned rounds): closed after proven pairing impossibility.`
        : `Finalizacion anticipada (${tournament.earlyTermination.completedLogicalRounds} de ${tournament.earlyTermination.plannedLogicalRounds} jornadas previstas): cerrado por imposibilidad matematica demostrada.`;
      const earlyLines = doc.splitTextToSize(
        sanitizePdfText(earlyMsg),
        pageWidth - margin * 2
      ) as string[];
      doc.text(earlyLines, margin, y);
      y += earlyLines.length * 12 + 6;
    }
  } else {
    const topIndividualTies = isIndividualSwiss
      ? standings.filter((r) => r.rank === 1 && r.gamesPlayed + r.byes > 0)
      : [];
    const topChamp = tournament.finalChampion?.individualChampion ?? standings[0];
    if (topIndividualTies.length > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      const names = topIndividualTies.map((c) => `#${c.participantNumber} ${c.displayName}`).join(' & ');
      doc.text(
        sanitizePdfText(
          isEn ? `1st Place Tie: ${names}` : `Empate en 1.o puesto: ${names}`
        ),
        margin,
        y
      );
      y += 18;
    } else if (topChamp) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      const diffStr = topChamp.pointDiff >= 0 ? `+${topChamp.pointDiff}` : String(topChamp.pointDiff);
      doc.text(
        sanitizePdfText(
          isEn
            ? `Individual Champion: #${topChamp.participantNumber} ${topChamp.displayName} (${topChamp.wins}W-${topChamp.draws}D-${topChamp.losses}L, Diff ${diffStr})`
            : `Campeon Individual: #${topChamp.participantNumber} ${topChamp.displayName} (${topChamp.wins}V-${topChamp.draws}E-${topChamp.losses}D, Dif ${diffStr})`
        ),
        margin,
        y
      );
      y += 18;
    }

    if (tournament.earlyTermination) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      const earlyMsg = isEn
        ? `Early termination (${tournament.earlyTermination.completedLogicalRounds} of ${tournament.earlyTermination.plannedLogicalRounds} planned rounds): closed after proven pairing impossibility.`
        : `Finalizacion anticipada (${tournament.earlyTermination.completedLogicalRounds} de ${tournament.earlyTermination.plannedLogicalRounds} jornadas previstas): cerrado por imposibilidad matematica demostrada.`;
      const earlyLines = doc.splitTextToSize(
        sanitizePdfText(earlyMsg),
        pageWidth - margin * 2
      ) as string[];
      doc.text(earlyLines, margin, y);
      y += earlyLines.length * 12 + 6;
    }

    if (tournament.finalChampion) {
      const fc = tournament.finalChampion;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(
        sanitizePdfText(
          isEn
            ? `Grand Final Winning Pair (${fc.finalMatch.pairAScore} - ${fc.finalMatch.pairBScore}): ${fc.winningPair[0].displayName} & ${fc.winningPair[1].displayName}`
            : `Pareja Ganadora de la Final (${fc.finalMatch.pairAScore} - ${fc.finalMatch.pairBScore}): ${fc.winningPair[0].displayName} & ${fc.winningPair[1].displayName}`
        ),
        margin,
        y
      );
      y += 18;
    }
  }

  // Stats summary block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(isEn ? 'Tournament statistics' : 'Estadisticas del campeonato', margin, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const highestLabelEn =
    (isFixedPairs || isIndividualSwiss) && stats.highestMatchScore?.stageName
      ? localizeStageName(stats.highestMatchScore.stageName, 'en')
      : stats.highestMatchScore
        ? `Round ${stats.highestMatchScore.roundNumber}`
        : '';
  const marginLabelEn =
    (isFixedPairs || isIndividualSwiss) && stats.largestVictoryMargin?.stageName
      ? localizeStageName(stats.largestVictoryMargin.stageName, 'en')
      : stats.largestVictoryMargin
        ? `R${stats.largestVictoryMargin.roundNumber}`
        : '';
  const highestLabelEs =
    (isFixedPairs || isIndividualSwiss) && stats.highestMatchScore?.stageName
      ? localizeStageName(stats.highestMatchScore.stageName, 'es')
      : stats.highestMatchScore
        ? `Ronda ${stats.highestMatchScore.roundNumber}`
        : '';
  const marginLabelEs =
    (isFixedPairs || isIndividualSwiss) && stats.largestVictoryMargin?.stageName
      ? localizeStageName(stats.largestVictoryMargin.stageName, 'es')
      : stats.largestVictoryMargin
        ? `R${stats.largestVictoryMargin.roundNumber}`
        : '';

  const statLines: string[] = isEn
    ? [
        `Matches played: ${stats.totalMatches} | Time draws: ${stats.drawsCount} | Total points scored: ${stats.totalPointsScored}`,
        stats.highestMatchScore
          ? `Highest table score: ${stats.highestMatchScore.score}-${stats.highestMatchScore.loserScore} (${highestLabelEn}, Table ${stats.highestMatchScore.tableNumber})`
          : 'Highest table score: N/A',
        stats.largestVictoryMargin
          ? `Largest victory margin: +${stats.largestVictoryMargin.margin} pts (${stats.largestVictoryMargin.winnerScore}-${stats.largestVictoryMargin.loserScore}, ${marginLabelEn} T${stats.largestVictoryMargin.tableNumber})`
          : 'Largest victory margin: N/A'
      ]
    : [
        `Partidas disputadas: ${stats.totalMatches} | Empates por tiempo: ${stats.drawsCount} | Puntos totales anotados: ${stats.totalPointsScored}`,
        stats.highestMatchScore
          ? `Mayor puntaje en mesa: ${stats.highestMatchScore.score}-${stats.highestMatchScore.loserScore} (${highestLabelEs}, Mesa ${stats.highestMatchScore.tableNumber})`
          : 'Mayor puntaje en mesa: N/A',
        stats.largestVictoryMargin
          ? `Mayor diferencia en una partida: +${stats.largestVictoryMargin.margin} pts (${stats.largestVictoryMargin.winnerScore}-${stats.largestVictoryMargin.loserScore}, ${marginLabelEs} M${stats.largestVictoryMargin.tableNumber})`
          : 'Mayor diferencia en una partida: N/A'
      ];
  for (const line of statLines) {
    doc.text(sanitizePdfText(line), margin, y);
    y += 13;
  }
  y += 8;

  // Standings table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [6, 78, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [
      isFixedPairs
        ? isSwiss
          ? isEn
            ? ['Pos', 'Pair', 'GP', 'W', 'D', 'L', 'Pts', 'Opp', 'Win%', 'PF', 'PA', 'Diff', 'Byes']
            : ['Pos', 'Pareja', 'PJ', 'V', 'E', 'D', 'Pts', 'Rivales', '% Efect', 'TF', 'TC', 'Dif', 'Desc']
          : isEn
            ? ['Pos', 'Pair', 'GP', 'W', 'D', 'L', 'Pts', 'Win%', 'PF', 'PA', 'Diff', 'Byes']
            : ['Pos', 'Pareja', 'PJ', 'V', 'E', 'D', 'Pts', '% Efect', 'TF', 'TC', 'Dif', 'Desc']
        : isEn
          ? ['Pos', 'Player', 'GP', 'W', 'D', 'L', 'Pts', 'Win%', 'PF', 'PA', 'Diff', 'Byes']
          : ['Pos', 'Jugador', 'PJ', 'V', 'E', 'D', 'Pts', '% Efect', 'PF', 'PC', 'Dif', 'Desc']
    ],
    body: isFixedPairs
      ? teamStandings.map((r) =>
          isSwiss
            ? [
                `${r.rank}${r.isTied ? '=' : ''}`,
                sanitizePdfText(`#${r.pairNumber} ${r.displayName}`),
                String(r.gamesPlayed),
                String(r.wins),
                String(r.draws),
                String(r.losses),
                String(r.matchPoints),
                String(r.buchholz ?? 0),
                `${(r.winRate * 100).toFixed(1)}%`,
                String(r.pointsFor),
                String(r.pointsAgainst),
                r.pointDiff > 0 ? `+${r.pointDiff}` : String(r.pointDiff),
                String(r.byes)
              ]
            : [
                `${r.rank}${r.isTied ? '=' : ''}`,
                sanitizePdfText(`#${r.pairNumber} ${r.displayName}`),
                String(r.gamesPlayed),
                String(r.wins),
                String(r.draws),
                String(r.losses),
                String(r.matchPoints),
                `${(r.winRate * 100).toFixed(1)}%`,
                String(r.pointsFor),
                String(r.pointsAgainst),
                r.pointDiff > 0 ? `+${r.pointDiff}` : String(r.pointDiff),
                String(r.byes)
              ]
        )
      : standings.map((r) => [
          `${r.rank}${r.isTied ? '=' : ''}`,
          sanitizePdfText(`#${r.participantNumber} ${r.displayName}`),
          String(r.gamesPlayed),
          String(r.wins),
          String(r.draws),
          String(r.losses),
          String(r.matchPoints),
          `${(r.winRate * 100).toFixed(1)}%`,
          String(r.pointsFor),
          String(r.pointsAgainst),
          r.pointDiff > 0 ? `+${r.pointDiff}` : String(r.pointDiff),
          String(r.byes)
        ])
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 120;
  let nextY = lastTableY + 22;

  const participantById = new Map(tournament.participants.map((p) => [p.id, p]));
  const pairById = new Map((tournament.fixedPairs ?? []).map((pair) => [pair.id, pair]));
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

  if (nextY > doc.internal.pageSize.getHeight() - 80) {
    doc.addPage();
    nextY = 48;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(isEn ? 'Round & table summary' : 'Resumen de mesas por ronda', margin, nextY);
  nextY += 14;

  const matchRows: string[][] = [];
  for (const round of tournament.rounds) {
    for (const m of round.matches) {
      matchRows.push([
        sanitizePdfText(localizeStageName(round.stageName, locale)),
        isEn ? `Table ${m.tableNumber}` : `Mesa ${m.tableNumber}`,
        sanitizePdfText(pairLabelOf(m.pairAId, m.pairA)),
        sanitizePdfText(pairLabelOf(m.pairBId, m.pairB)),
        m.status === 'completed'
          ? `${m.pairAScore} - ${m.pairBScore}`
          : isEn
            ? 'Pending'
            : 'Pendiente'
      ]);
    }
  }

  autoTable(doc, {
    startY: nextY,
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [41, 37, 36], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [
      isEn
        ? ['Round', 'Table', 'Pair A', 'Pair B', 'Score']
        : ['Ronda', 'Mesa', 'Pareja A', 'Pareja B', 'Marcador']
    ],
    body: matchRows
  });

  const corrections = tournament.resultAuditLogs.filter((l) => l.action === 'corrected');
  if (corrections.length > 0) {
    const afterRoundsY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? nextY + 80;
    let auditY = afterRoundsY + 20;
    if (auditY > doc.internal.pageSize.getHeight() - 60) {
      doc.addPage();
      auditY = 48;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(
      isEn ? 'Recorded administrative corrections' : 'Correcciones administrativas registradas',
      margin,
      auditY
    );
    auditY += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    for (const c of corrections) {
      doc.text(
        sanitizePdfText(
          isEn
            ? `- R${c.roundNumber} T${c.tableNumber}: ${c.prevPairAScore}-${c.prevPairBScore} -> ${c.newPairAScore}-${c.newPairBScore} (${c.reason ?? 'No reason'})`
            : `- R${c.roundNumber} M${c.tableNumber}: ${c.prevPairAScore}-${c.prevPairBScore} -> ${c.newPairAScore}-${c.newPairBScore} (${c.reason ?? 'Sin motivo'})`
        ),
        margin,
        auditY
      );
      auditY += 13;
    }
  }

  applyFreeEditionFooter(doc, locale, options);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function downloadRulesPdf(
  tournamentName: string,
  rules: StructuredRulesDocument,
  seed: string,
  locale: CoreLocale = 'es',
  options?: PdfExportOptions
): void {
  const bytes = generateRulesPdfBytes(tournamentName, rules, seed, locale, options);
  const prefix = locale === 'en' ? 'domino-rules' : 'reglamento';
  triggerBrowserDownload(bytes, `${prefix}-${slugifyFilename(tournamentName)}.pdf`);
  getAnalyticsController().trackKeyEvent({ name: 'pdf_exported', pdfType: 'rules' });
}

export function downloadFinalReportPdf(
  tournament: TournamentRecord,
  standings: readonly StandingRow[],
  stats: TournamentStatistics,
  locale: CoreLocale = 'es',
  options?: PdfExportOptions
): void {
  const bytes = generateFinalReportPdfBytes(tournament, standings, stats, locale, options);
  const prefix = locale === 'en' ? 'domino-report' : 'reporte';
  triggerBrowserDownload(bytes, `${prefix}-${slugifyFilename(tournament.name)}.pdf`);
  getAnalyticsController().trackKeyEvent({ name: 'pdf_exported', pdfType: 'final_report' });
}

function formatSignedDiff(diff: number): string {
  return diff > 0 ? `+${diff}` : String(diff);
}

function formatSummaryStageHeading(summary: RoundAssignmentsSummary, locale: CoreLocale): string {
  const isEn = locale === 'en';
  if (summary.hasMultipleTurns && summary.scope === 'turn') {
    return isEn
      ? `ROUND ${summary.cycleNumber} OF ${summary.totalCycles} - TURN ${summary.turnNumber} OF ${summary.turnsInCycle}`
      : `JORNADA ${summary.cycleNumber} DE ${summary.totalCycles} - TURNO ${summary.turnNumber} DE ${summary.turnsInCycle}`;
  }
  return isEn
    ? `ROUND ${summary.cycleNumber} OF ${summary.totalCycles}`
    : `JORNADA ${summary.cycleNumber} DE ${summary.totalCycles}`;
}

export function generateTableSheetsPdf(
  tournament: TournamentRecord,
  options?: TableSheetsPdfOptions
): TableSheetsPdfResult {
  const locale: CoreLocale = options?.locale ?? 'es';
  const isEn = locale === 'en';
  const summary = buildRoundAssignmentsSummary(tournament, {
    ...(options?.roundNumber !== undefined ? { roundNumber: options.roundNumber } : {}),
    scope: options?.scope ?? 'jornada',
    locale
  });

  if (summary.tables.length === 0) {
    throw new DomainValidationError(
      isEn
        ? 'There are no assigned tables to export in this round.'
        : 'No hay mesas asignadas para exportar en esta jornada.'
    );
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  const stageHeading = formatSummaryStageHeading(summary, locale);
  const isFixedPairs = summary.modality === 'fixed_pairs';

  summary.tables.forEach((table, idx) => {
    if (idx > 0) {
      doc.addPage();
    }

    // Header band (kept compact so sheets fit A4 and US Letter cleanly)
    doc.setFillColor(6, 78, 59);
    doc.rect(0, 0, pageWidth, 88, 'F');
    applyBrandingHeaderExtras(doc, pageWidth, margin, options);

    doc.setTextColor(217, 249, 229);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(sanitizePdfText(tournament.name.toUpperCase()), margin, 28);

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(sanitizePdfText(stageHeading), margin, 52);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const metaSub = summary.hasMultipleTurns
      ? isEn
        ? `Turn ${table.turnNumber} of ${summary.turnsInCycle} | Target ${summary.targetScore} pts`
        : `Turno ${table.turnNumber} de ${summary.turnsInCycle} | Meta ${summary.targetScore} pts`
      : isEn
        ? `Target ${summary.targetScore} pts`
        : `Meta ${summary.targetScore} pts`;
    doc.text(sanitizePdfText(metaSub), margin, 72);

    // Prominent Table Badge inside header
    const badgeW = 108;
    const badgeH = 38;
    const badgeX = pageWidth - margin - badgeW;
    const badgeY = 34;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 6, 6, 'F');
    doc.setTextColor(6, 78, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(
      isEn ? `TABLE ${table.tableNumber}` : `MESA ${table.tableNumber}`,
      badgeX + badgeW / 2,
      badgeY + 24,
      { align: 'center' }
    );

    let y = 114;
    doc.setTextColor(87, 83, 78);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(
      sanitizePdfText(
        isEn
          ? 'Confirmed standings prior to this round.'
          : 'Estadisticas confirmadas antes de iniciar esta jornada.'
      ),
      margin,
      y
    );
    y += 14;

    const entityHeader = isFixedPairs
      ? isEn
        ? 'Pair'
        : 'Pareja'
      : isEn
        ? 'Player'
        : 'Jugador';
    const headers = isEn
      ? ['Team', entityHeader, 'W', 'D', 'L', 'Diff']
      : ['Equipo', entityHeader, 'V', 'E', 'D', 'Dif.'];

    const rows = [...table.teamA, ...table.teamB].map((seat) => [
      seat.side,
      sanitizePdfText(`${seat.seatCode} · ${seat.displayName}`),
      String(seat.wins),
      String(seat.draws),
      String(seat.losses),
      formatSignedDiff(seat.pointDiff)
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      headStyles: { fillColor: [6, 78, 59], textColor: 255, fontSize: 9.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 10.5, cellPadding: 8, textColor: [28, 25, 23] },
      columnStyles: {
        0: { cellWidth: 46, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 38, halign: 'center' },
        3: { cellWidth: 38, halign: 'center' },
        4: { cellWidth: 38, halign: 'center' },
        5: { cellWidth: 52, halign: 'center', fontStyle: 'bold' }
      },
      head: [headers],
      body: rows
    });

    const afterTableY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 140;
    const boxTop = afterTableY + 28;
    const boxHeight = 178;

    doc.setDrawColor(168, 162, 158);
    doc.setFillColor(250, 250, 249);
    doc.roundedRect(margin, boxTop, maxWidth, boxHeight, 8, 8, 'FD');

    doc.setTextColor(28, 25, 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      isEn ? 'Table score record' : 'Acta de resultado de mesa',
      margin + 18,
      boxTop + 26
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    const labelA = isEn ? 'Team A Score:' : 'Resultado Equipo A:';
    const labelB = isEn ? 'Team B Score:' : 'Resultado Equipo B:';
    const labelObs = isEn ? 'Notes:' : 'Observaciones:';

    doc.text(labelA, margin + 18, boxTop + 62);
    doc.setDrawColor(120, 113, 108);
    doc.line(margin + 150, boxTop + 64, margin + maxWidth - 22, boxTop + 64);

    doc.text(labelB, margin + 18, boxTop + 98);
    doc.line(margin + 150, boxTop + 100, margin + maxWidth - 22, boxTop + 100);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text(labelObs, margin + 18, boxTop + 134);
    doc.line(margin + 115, boxTop + 136, margin + maxWidth - 22, boxTop + 136);
    doc.line(margin + 18, boxTop + 160, margin + maxWidth - 22, boxTop + 160);

    // Sheet index cleanly inside printable Letter/A4 margin (y = 708 < 756)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 113, 108);
    doc.text(
      isEn
        ? `Sheet ${idx + 1} of ${summary.tables.length}`
        : `Hoja ${idx + 1} de ${summary.tables.length}`,
      margin,
      708
    );
  });

  applyFreeEditionFooter(doc, locale, options);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  return {
    bytes,
    pageCount: summary.tables.length,
    summary
  };
}

export function generateTableSheetsPdfBytes(
  tournament: TournamentRecord,
  options?: TableSheetsPdfOptions
): Uint8Array {
  return generateTableSheetsPdf(tournament, options).bytes;
}

export function downloadTableSheetsPdf(
  tournament: TournamentRecord,
  options?: TableSheetsPdfOptions
): TableSheetsPdfResult {
  const locale: CoreLocale = options?.locale ?? 'es';
  const result = generateTableSheetsPdf(tournament, options);
  const prefix = locale === 'en' ? 'table-sheets' : 'hojas-mesas';
  const cycleTag = locale === 'en' ? `r${result.summary.cycleNumber}` : `j${result.summary.cycleNumber}`;
  triggerBrowserDownload(
    result.bytes,
    `${prefix}-${slugifyFilename(tournament.name)}-${cycleTag}.pdf`
  );
  getAnalyticsController().trackKeyEvent({ name: 'pdf_exported', pdfType: 'table_sheets' });
  return result;
}

export function generateAssignmentsListPdf(
  tournament: TournamentRecord,
  options?: TableSheetsPdfOptions
): TableSheetsPdfResult {
  const locale: CoreLocale = options?.locale ?? 'es';
  const isEn = locale === 'en';
  const summary = buildRoundAssignmentsSummary(tournament, {
    ...(options?.roundNumber !== undefined ? { roundNumber: options.roundNumber } : {}),
    scope: options?.scope ?? 'jornada',
    locale
  });

  if (summary.tables.length === 0) {
    throw new DomainValidationError(
      isEn
        ? 'There are no assigned tables to export in this round.'
        : 'No hay mesas asignadas para exportar en esta jornada.'
    );
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  const stageHeading = formatSummaryStageHeading(summary, locale);

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 84, 'F');
  applyBrandingHeaderExtras(doc, pageWidth, margin, options);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(
    sanitizePdfText(
      isEn ? `Table Assignments - ${tournament.name}` : `Listado de Mesas - ${tournament.name}`
    ),
    margin,
    38
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(sanitizePdfText(stageHeading), margin, 60);

  const head = summary.hasMultipleTurns
    ? isEn
      ? [['Turn', 'Table', 'Team A', 'Team B']]
      : [['Turno', 'Mesa', 'Equipo A', 'Equipo B']]
    : isEn
      ? [['Table', 'Team A', 'Team B']]
      : [['Mesa', 'Equipo A', 'Equipo B']];

  const body = summary.tables.map((t) => {
    const teamAText = sanitizePdfText(t.teamA.map((s) => `${s.seatCode} ${s.displayName}`).join(' / '));
    const teamBText = sanitizePdfText(t.teamB.map((s) => `${s.seatCode} ${s.displayName}`).join(' / '));
    return summary.hasMultipleTurns
      ? [`T${t.turnNumber}`, `${t.tableNumber}`, teamAText, teamBText]
      : [isEn ? `Table ${t.tableNumber}` : `Mesa ${t.tableNumber}`, teamAText, teamBText];
  });

  autoTable(doc, {
    startY: 104,
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [6, 78, 59], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    head,
    body
  });

  if (summary.byes.length > 0) {
    const afterY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;
    let byeY = afterY + 22;
    if (byeY > doc.internal.pageSize.getHeight() - 70) {
      doc.addPage();
      byeY = 50;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(28, 25, 23);
    doc.text(isEn ? 'Resting / Byes (+1 pt)' : 'Descansos asignados (+1 pt)', margin, byeY);
    byeY += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const byeLine = summary.byes.map((b) => b.label).join(', ');
    const lines = doc.splitTextToSize(sanitizePdfText(byeLine), pageWidth - margin * 2) as string[];
    doc.text(lines, margin, byeY);
  }

  applyFreeEditionFooter(doc, locale, options);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  return {
    bytes,
    pageCount: doc.getNumberOfPages(),
    summary
  };
}

export function generateAssignmentsListPdfBytes(
  tournament: TournamentRecord,
  options?: TableSheetsPdfOptions
): Uint8Array {
  return generateAssignmentsListPdf(tournament, options).bytes;
}

export function downloadAssignmentsListPdf(
  tournament: TournamentRecord,
  options?: TableSheetsPdfOptions
): TableSheetsPdfResult {
  const locale: CoreLocale = options?.locale ?? 'es';
  const result = generateAssignmentsListPdf(tournament, options);
  const prefix = locale === 'en' ? 'assignments-list' : 'listado-mesas';
  const cycleTag = locale === 'en' ? `r${result.summary.cycleNumber}` : `j${result.summary.cycleNumber}`;
  triggerBrowserDownload(
    result.bytes,
    `${prefix}-${slugifyFilename(tournament.name)}-${cycleTag}.pdf`
  );
  getAnalyticsController().trackKeyEvent({ name: 'pdf_exported', pdfType: 'assignments_list' });
  return result;
}
