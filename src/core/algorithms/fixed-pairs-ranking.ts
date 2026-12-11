import type {
  CompletedRound,
  CoreLocale,
  FinalTieBreakerRule,
  FixedPair,
  FixedPairChampionSummary,
  FixedPairStandingRow,
  FixedPairsFormat,
  Participant
} from '../domain/types.js';

interface MutablePairStats {
  pair: FixedPair;
  memberNames: [string, string];
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  byes: number;
  /** Opponent pairIds faced across completed matches (in match order) */
  opponents: string[];
  /** Match points earned directly against a specific opponent pairId */
  headToHeadPoints: Map<string, number>;
}

const EPSILON = 1e-9;

function compareDesc(a: number, b: number): number {
  if (Math.abs(a - b) <= EPSILON) return 0;
  return b - a;
}

function comparePrimaryPairMetrics(a: FixedPairStandingRow, b: FixedPairStandingRow): number {
  const byMatchPts = compareDesc(a.matchPoints, b.matchPoints);
  if (byMatchPts !== 0) return byMatchPts;

  const byDiff = compareDesc(a.pointDiff, b.pointDiff);
  if (byDiff !== 0) return byDiff;

  return compareDesc(a.pointsFor, b.pointsFor);
}

function compareSwissMetrics(a: FixedPairStandingRow, b: FixedPairStandingRow): number {
  const byMatchPts = compareDesc(a.matchPoints, b.matchPoints);
  if (byMatchPts !== 0) return byMatchPts;

  const byBuchholz = compareDesc(a.buchholz ?? 0, b.buchholz ?? 0);
  if (byBuchholz !== 0) return byBuchholz;

  const byDiff = compareDesc(a.pointDiff, b.pointDiff);
  if (byDiff !== 0) return byDiff;

  return compareDesc(a.pointsFor, b.pointsFor);
}

function playerPairLookupKey(ids: readonly [string, string]): string {
  return ids[0] < ids[1] ? `${ids[0]}|${ids[1]}` : `${ids[1]}|${ids[0]}`;
}

/**
 * Computes official Fixed Pairs standings from confirmed match records:
 * - Round Robin (`scoringMode = 'round_robin'`):
 *   1. Match points (Win = 1, Time draw = 0.5, Loss = 0)
 *   2. Point differential
 *   3. Total Points For
 *   4. Direct head-to-head match points among tied pairs
 * - Swiss (`scoringMode = 'swiss'`):
 *   1. Match points (Win = 1, Time draw = 0.5, Loss = 0, Assigned bye = 1)
 *   2. Adjusted Buchholz (sum of real opponents' match points + bye * avg real opponent points)
 *   3. Point differential
 *   4. Total Points For
 * Never breaks ties silently by registration order or pair ID: unresolved ties share the same rank with `isTied = true`.
 */
export function calculateFixedPairStandings(input: {
  pairs: readonly FixedPair[];
  participants: readonly Participant[];
  completedRounds: readonly CompletedRound[];
  scoringMode?: FixedPairsFormat;
}): FixedPairStandingRow[] {
  const { pairs, participants, completedRounds } = input;
  const isSwiss = input.scoringMode === 'swiss';
  const participantMap = new Map(participants.map((p) => [p.id, p.displayName]));

  const statsMap = new Map<string, MutablePairStats>();
  const pairIdByPlayers = new Map<string, string>();
  const byeCyclesSeenByPair = new Map<string, Set<number>>();

  for (const pair of pairs) {
    const m1 = participantMap.get(pair.playerIds[0]) ?? pair.displayName.split('/')[0]?.trim() ?? pair.playerIds[0];
    const m2 = participantMap.get(pair.playerIds[1]) ?? pair.displayName.split('/')[1]?.trim() ?? pair.playerIds[1];

    statsMap.set(pair.id, {
      pair,
      memberNames: [m1, m2],
      gamesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      byes: 0,
      opponents: [],
      headToHeadPoints: new Map<string, number>()
    });
    byeCyclesSeenByPair.set(pair.id, new Set<number>());

    pairIdByPlayers.set(playerPairLookupKey(pair.playerIds), pair.id);
  }

  for (const round of completedRounds) {
    const cycleKey = round.cycleNumber ?? round.roundNumber;
    if (Array.isArray(round.byePairIds) && round.byePairIds.length > 0) {
      for (const byePairId of round.byePairIds) {
        const s = statsMap.get(byePairId);
        const seenCycles = byeCyclesSeenByPair.get(byePairId);
        if (s && seenCycles && !seenCycles.has(cycleKey)) {
          seenCycles.add(cycleKey);
          s.byes += 1;
        }
      }
    } else if (round.byes.length >= 2) {
      const byeSet = new Set(round.byes);
      for (const pair of pairs) {
        if (byeSet.has(pair.playerIds[0]) && byeSet.has(pair.playerIds[1])) {
          const s = statsMap.get(pair.id);
          const seenCycles = byeCyclesSeenByPair.get(pair.id);
          if (s && seenCycles && !seenCycles.has(cycleKey)) {
            seenCycles.add(cycleKey);
            s.byes += 1;
          }
        }
      }
    }

    for (const match of round.matches) {
      if (match.status !== 'completed') continue;

      const pairAId = match.pairAId ?? pairIdByPlayers.get(playerPairLookupKey(match.pairA));
      const pairBId = match.pairBId ?? pairIdByPlayers.get(playerPairLookupKey(match.pairB));
      if (!pairAId || !pairBId) continue;

      const statsA = statsMap.get(pairAId);
      const statsB = statsMap.get(pairBId);
      if (!statsA || !statsB) continue;

      const isDraw = match.outcome === 'draw' || match.winnerPair === null;
      const pairAWon = match.outcome === 'pair_a_win' || match.winnerPair === 'A';

      statsA.gamesPlayed += 1;
      statsB.gamesPlayed += 1;
      statsA.opponents.push(pairBId);
      statsB.opponents.push(pairAId);
      statsA.pointsFor += match.pairAScore;
      statsA.pointsAgainst += match.pairBScore;
      statsB.pointsFor += match.pairBScore;
      statsB.pointsAgainst += match.pairAScore;

      if (isDraw) {
        statsA.draws += 1;
        statsB.draws += 1;
        statsA.headToHeadPoints.set(pairBId, (statsA.headToHeadPoints.get(pairBId) ?? 0) + 0.5);
        statsB.headToHeadPoints.set(pairAId, (statsB.headToHeadPoints.get(pairAId) ?? 0) + 0.5);
      } else if (pairAWon) {
        statsA.wins += 1;
        statsB.losses += 1;
        statsA.headToHeadPoints.set(pairBId, (statsA.headToHeadPoints.get(pairBId) ?? 0) + 1);
      } else {
        statsB.wins += 1;
        statsA.losses += 1;
        statsB.headToHeadPoints.set(pairAId, (statsB.headToHeadPoints.get(pairAId) ?? 0) + 1);
      }
    }
  }

  const rawPointsByPair = new Map<string, number>();
  for (const s of statsMap.values()) {
    const rawPts = s.wins + 0.5 * s.draws + (isSwiss ? s.byes : 0);
    rawPointsByPair.set(s.pair.id, rawPts);
  }

  const rows: FixedPairStandingRow[] = [...statsMap.values()].map((s) => {
    const matchPoints = rawPointsByPair.get(s.pair.id) ?? 0;
    const pointDiff = s.pointsFor - s.pointsAgainst;
    const playedPoints = s.wins + 0.5 * s.draws;
    const winRate = s.gamesPlayed > 0 ? playedPoints / s.gamesPlayed : 0;

    let buchholzValue: number | undefined;
    if (isSwiss) {
      let realSum = 0;
      for (const oppId of s.opponents) {
        realSum += rawPointsByPair.get(oppId) ?? 0;
      }
      const realCount = s.opponents.length;
      const adjusted = realCount > 0 ? realSum + s.byes * (realSum / realCount) : 0;
      buchholzValue = Number(adjusted.toFixed(2));
    }

    return {
      rank: 1,
      isTied: false,
      pairId: s.pair.id,
      pairNumber: s.pair.number,
      displayName: s.pair.displayName,
      memberNames: s.memberNames,
      gamesPlayed: s.gamesPlayed,
      wins: s.wins,
      draws: s.draws,
      losses: s.losses,
      matchPoints: Number(matchPoints.toFixed(2)),
      ...(buchholzValue !== undefined ? { buchholz: buchholzValue } : {}),
      winRate: Number(winRate.toFixed(6)),
      pointsFor: s.pointsFor,
      pointsAgainst: s.pointsAgainst,
      pointDiff,
      byes: s.byes
    };
  });

  if (isSwiss) {
    rows.sort((a, b) => {
      const cmp = compareSwissMetrics(a, b);
      if (cmp !== 0) return cmp;
      return a.pairNumber - b.pairNumber;
    });

    const resolvedSwiss: FixedPairStandingRow[] = [];
    let cursor = 0;
    while (cursor < rows.length) {
      let end = cursor + 1;
      while (end < rows.length && compareSwissMetrics(rows[cursor]!, rows[end]!) === 0) {
        end += 1;
      }
      const rankNumber = resolvedSwiss.length + 1;
      const isTrulyTied = end - cursor > 1;
      for (let k = cursor; k < end; k += 1) {
        resolvedSwiss.push({
          ...rows[k]!,
          rank: rankNumber,
          isTied: isTrulyTied
        });
      }
      cursor = end;
    }

    return resolvedSwiss;
  }

  rows.sort((a, b) => {
    const primary = comparePrimaryPairMetrics(a, b);
    if (primary !== 0) return primary;
    return a.pairNumber - b.pairNumber;
  });

  const resolved: FixedPairStandingRow[] = [];
  let cursor = 0;

  while (cursor < rows.length) {
    let end = cursor + 1;
    while (end < rows.length && comparePrimaryPairMetrics(rows[cursor]!, rows[end]!) === 0) {
      end += 1;
    }

    const group = rows.slice(cursor, end);
    if (group.length > 1) {
      const groupIds = group.map((g) => g.pairId);
      const h2hPoints = new Map<string, number>();

      for (const member of group) {
        const stats = statsMap.get(member.pairId)!;
        let pts = 0;
        for (const otherId of groupIds) {
          if (otherId !== member.pairId) {
            pts += stats.headToHeadPoints.get(otherId) ?? 0;
          }
        }
        h2hPoints.set(member.pairId, pts);
      }

      group.sort((a, b) => {
        const byH2H = compareDesc(
          h2hPoints.get(a.pairId) ?? 0,
          h2hPoints.get(b.pairId) ?? 0
        );
        if (byH2H !== 0) return byH2H;
        return a.pairNumber - b.pairNumber;
      });

      let idxInGroup = 0;
      while (idxInGroup < group.length) {
        const baseScore = h2hPoints.get(group[idxInGroup]!.pairId) ?? 0;
        let subEnd = idxInGroup + 1;
        while (
          subEnd < group.length &&
          Math.abs((h2hPoints.get(group[subEnd]!.pairId) ?? 0) - baseScore) <= EPSILON
        ) {
          subEnd += 1;
        }
        const rankNumber = resolved.length + 1;
        const isTrulyTied = subEnd - idxInGroup > 1;
        for (let k = idxInGroup; k < subEnd; k += 1) {
          const item = group[k]!;
          resolved.push({
            ...item,
            rank: rankNumber,
            isTied: isTrulyTied
          });
        }
        idxInGroup = subEnd;
      }
    } else {
      resolved.push({
        ...group[0]!,
        rank: resolved.length + 1,
        isTied: false
      });
    }

    cursor = end;
  }

  return resolved;
}

/**
 * Resolves the Fixed Pairs tournament champion explicitly without silent tie-breaking.
 */
export function resolveFixedPairChampion(
  standings: readonly FixedPairStandingRow[],
  finalTieBreaker: FinalTieBreakerRule,
  locale: CoreLocale = 'es'
): FixedPairChampionSummary | null {
  const firstPlacePairs = standings.filter(
    (row) => row.rank === 1 && (row.gamesPlayed > 0 || row.matchPoints > 0)
  );
  if (firstPlacePairs.length === 0) {
    return null;
  }

  if (firstPlacePairs.length === 1) {
    const champ = firstPlacePairs[0]!;
    return {
      champions: [champ],
      isSharedTitle: false,
      finalTieBreaker,
      resolutionNote:
        locale === 'en'
          ? `Pair #${champ.pairNumber} (${champ.displayName}) finished outright 1st under official standings criteria.`
          : `La pareja #${champ.pairNumber} (${champ.displayName}) obtuvo el 1.º puesto indiscutido según los criterios oficiales de clasificación.`
    };
  }

  const namesList = firstPlacePairs.map((c) => `#${c.pairNumber} ${c.displayName}`).join(' · ');
  const resolutionNote =
    locale === 'en'
      ? finalTieBreaker === 'playoff_match'
        ? `Exact tie for 1st place across points, point differential, points scored, and head-to-head (${namesList}). An organizer playoff match or shared title is required.`
        : `Co-champions declared after exact tie across all criteria (${namesList}).`
      : finalTieBreaker === 'playoff_match'
        ? `Empate exacto en el 1.º puesto en puntos, diferencia de tantos, tantos a favor y enfrentamiento directo (${namesList}). Requiere partida extra de desempate o proclamación compartida.`
        : `Título compartido declarado tras persistir empate exacto en todos los criterios (${namesList}).`;

  return {
    champions: firstPlacePairs,
    isSharedTitle: true,
    finalTieBreaker,
    resolutionNote
  };
}
