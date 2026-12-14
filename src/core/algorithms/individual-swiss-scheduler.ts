import { DomainValidationError, SwissPairingError } from '../domain/errors.js';
import type {
  CompletedRound,
  FairnessMetrics,
  GeneratedMatch,
  GeneratedRound,
  Participant,
  StandingRow
} from '../domain/types.js';
import { validateSeed } from '../domain/validation.js';
import { SeededRng } from '../prng/seeded-rng.js';
import { findMaximumMatching, type SwissRoundsPlan } from './fixed-pairs-swiss-scheduler.js';

export interface GenerateIndividualSwissCycleInput {
  participants: readonly Participant[];
  completedRounds: readonly CompletedRound[];
  cycleNumber: number;
  totalLogicalRounds: number;
  maxPhysicalTables: number | null;
  seed: string;
  startingSequentialRoundNumber?: number;
  maxSearchNodes?: number;
}

export interface IndividualSwissCycleResult {
  cycleNumber: number;
  tablesPerTurn: number;
  byesInCycle: number;
  rounds: GeneratedRound[];
}

interface MutableIndSwissStats {
  participant: Participant;
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  byes: number;
}

const EPSILON = 1e-9;
const SMALL_INDIVIDUAL_LOOKAHEAD_ACTIVE_LIMIT = 12;

export function getIndividualSwissRoundsPlan(participantCount: number): SwissRoundsPlan {
  if (!Number.isInteger(participantCount) || participantCount < 4) {
    throw new DomainValidationError(
      `El método suizo individual requiere al menos 4 participantes activos (actuales: ${participantCount}).`
    );
  }

  const recommendedRounds =
    participantCount <= 8
      ? 3
      : participantCount <= 16
        ? 4
        : participantCount <= 32
          ? 5
          : participantCount <= 64
            ? 6
            : 7;

  return {
    minRounds: 2,
    recommendedRounds,
    maxRounds: Math.min(participantCount - 1, recommendedRounds + 2)
  };
}

function compareDesc(a: number, b: number): number {
  if (Math.abs(a - b) <= EPSILON) return 0;
  return b - a;
}

function compareIndividualSwissPrimary(a: StandingRow, b: StandingRow): number {
  const byMatchPts = compareDesc(a.matchPoints, b.matchPoints);
  if (byMatchPts !== 0) return byMatchPts;

  const byDiff = compareDesc(a.pointDiff, b.pointDiff);
  if (byDiff !== 0) return byDiff;

  const byPF = compareDesc(a.pointsFor, b.pointsFor);
  if (byPF !== 0) return byPF;

  return compareDesc(a.wins, b.wins);
}

/**
 * Pure standings calculation for Individual Swiss — Rotating Partners:
 * - Recalculates from scratch from confirmed rounds (never incremental counters).
 * - Win = 1, Draw = 0.5, Loss = 0, Competitive Bye = 1 (without GP or invented score points).
 * - Ordering: Match Points -> Point Differential -> Points For -> Wins.
 * - Ties at identical primary criteria share the exact same rank (`isTied = true`), with NO Buchholz.
 */
export function calculateIndividualSwissStandings(input: {
  participants: readonly Participant[];
  completedRounds: readonly CompletedRound[];
}): StandingRow[] {
  const statsMap = new Map<string, MutableIndSwissStats>();
  for (const p of input.participants) {
    statsMap.set(p.id, {
      participant: p,
      gamesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      byes: 0
    });
  }

  for (const round of input.completedRounds) {
    const byeSeenInRound = new Set<string>();
    for (const byeId of round.byes) {
      if (byeSeenInRound.has(byeId)) continue;
      byeSeenInRound.add(byeId);
      const st = statsMap.get(byeId);
      if (st) st.byes += 1;
    }

    for (const match of round.matches) {
      if (match.status !== 'completed') continue;
      const isDraw = match.outcome === 'draw' || match.winnerPair === null;
      const pairAWon = match.outcome === 'pair_a_win' || match.winnerPair === 'A';

      for (const pid of match.pairA) {
        const st = statsMap.get(pid);
        if (!st) continue;
        st.gamesPlayed += 1;
        if (isDraw) st.draws += 1;
        else if (pairAWon) st.wins += 1;
        else st.losses += 1;
        st.pointsFor += match.pairAScore;
        st.pointsAgainst += match.pairBScore;
      }

      for (const pid of match.pairB) {
        const st = statsMap.get(pid);
        if (!st) continue;
        st.gamesPlayed += 1;
        if (isDraw) st.draws += 1;
        else if (!pairAWon) st.wins += 1;
        else st.losses += 1;
        st.pointsFor += match.pairBScore;
        st.pointsAgainst += match.pairAScore;
      }
    }
  }

  const rawRows: StandingRow[] = [...statsMap.values()].map((s) => {
    const pointDiff = s.pointsFor - s.pointsAgainst;
    const matchPoints = s.wins + 0.5 * s.draws + s.byes;
    const winRate = s.gamesPlayed > 0 ? (s.wins + 0.5 * s.draws) / s.gamesPlayed : 0;
    const avgPointDiff = s.gamesPlayed > 0 ? pointDiff / s.gamesPlayed : 0;
    const avgPointsFor = s.gamesPlayed > 0 ? s.pointsFor / s.gamesPlayed : 0;

    return {
      rank: 1,
      isTied: false,
      participantId: s.participant.id,
      participantNumber: s.participant.number,
      displayName: s.participant.displayName,
      status: s.participant.status,
      ...(s.participant.isSubstitute !== undefined ? { isSubstitute: s.participant.isSubstitute } : {}),
      gamesPlayed: s.gamesPlayed,
      wins: s.wins,
      draws: s.draws,
      losses: s.losses,
      matchPoints: Number(matchPoints.toFixed(2)),
      winRate: Number(winRate.toFixed(6)),
      pointsFor: s.pointsFor,
      pointsAgainst: s.pointsAgainst,
      pointDiff,
      avgPointDiff: Number(avgPointDiff.toFixed(4)),
      avgPointsFor: Number(avgPointsFor.toFixed(4)),
      byes: s.byes
    };
  });

  rawRows.sort((a, b) => {
    const primary = compareIndividualSwissPrimary(a, b);
    if (primary !== 0) return primary;
    return a.participantNumber - b.participantNumber;
  });

  const resolved: StandingRow[] = [];
  let cursor = 0;
  while (cursor < rawRows.length) {
    let end = cursor + 1;
    while (
      end < rawRows.length &&
      compareIndividualSwissPrimary(rawRows[cursor]!, rawRows[end]!) === 0
    ) {
      end += 1;
    }
    const rank = resolved.length + 1;
    const isTied = end - cursor > 1;
    for (let i = cursor; i < end; i += 1) {
      resolved.push({
        ...rawRows[i]!,
        rank,
        isTied
      });
    }
    cursor = end;
  }

  return resolved;
}

function validateActiveParticipants(participants: readonly Participant[]): Participant[] {
  const active = participants
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.number - b.number);
  if (active.length < 4) {
    throw new DomainValidationError(
      `El método suizo individual requiere al menos 4 participantes activos (actuales: ${active.length}).`
    );
  }
  const seenIds = new Set<string>();
  for (const p of active) {
    if (seenIds.has(p.id)) {
      throw new DomainValidationError(`ID de participante duplicado: "${p.id}".`);
    }
    seenIds.add(p.id);
  }
  return active;
}

function hasPerfectPartnerMatching(
  indices: readonly number[],
  partnerPlayed: ReadonlyArray<ReadonlyArray<boolean>>
): Array<[number, number]> | null {
  const k = indices.length;
  if (k % 2 === 1) return null;
  if (k === 0) return [];

  const adj: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < k; i += 1) {
    const u = indices[i]!;
    for (let j = i + 1; j < k; j += 1) {
      const v = indices[j]!;
      if (!partnerPlayed[u]![v]) {
        adj[i]!.push(j);
        adj[j]!.push(i);
      }
    }
  }

  const mate = findMaximumMatching(k, adj);
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < k; i += 1) {
    const j = mate[i]!;
    if (j === -1) return null;
    if (i < j) {
      pairs.push([indices[i]!, indices[j]!]);
    }
  }
  return pairs;
}

function selectSmallActiveLookaheadMatching(input: {
  activeOrdered: readonly number[];
  partnerPlayed: boolean[][];
  costPair: (u: number, v: number) => number;
  remainingAfter: number;
  maxSearchNodes: number;
}): Array<[number, number]> | null {
  const { activeOrdered, partnerPlayed, costPair, remainingAfter, maxSearchNodes } = input;
  const k = activeOrdered.length;
  const used = new Array<boolean>(partnerPlayed.length).fill(false);

  const candidates = new Map<number, number[]>();
  for (const u of activeOrdered) {
    const list = activeOrdered
      .filter((v) => v !== u && !partnerPlayed[u]![v])
      .sort((a, b) => costPair(u, a) - costPair(u, b));
    candidates.set(u, list);
  }

  let bestViable: Array<[number, number]> | null = null;
  let bestViableCost = Number.POSITIVE_INFINITY;
  let bestImmediate: Array<[number, number]> | null = null;
  let bestImmediateCost = Number.POSITIVE_INFINITY;
  let nodes = 0;
  let hitBudget = false;
  const picked: Array<[number, number]> = [];

  const isFutureViable = (pairs: ReadonlyArray<[number, number]>): boolean => {
    if (remainingAfter <= 0) return true;
    for (const [u, v] of pairs) {
      partnerPlayed[u]![v] = true;
      partnerPlayed[v]![u] = true;
    }

    let ok = true;
    for (const u of activeOrdered) {
      let deg = 0;
      for (const v of activeOrdered) {
        if (u !== v && !partnerPlayed[u]![v]) deg += 1;
      }
      if (deg < remainingAfter) {
        ok = false;
        break;
      }
    }
    if (ok) {
      ok = hasPerfectPartnerMatching(activeOrdered, partnerPlayed) !== null;
    }

    for (const [u, v] of pairs) {
      partnerPlayed[u]![v] = false;
      partnerPlayed[v]![u] = false;
    }
    return ok;
  };

  const dfs = (rem: number, accCost: number): void => {
    if (hitBudget) return;
    nodes += 1;
    if (nodes > maxSearchNodes) {
      hitBudget = true;
      return;
    }
    const bound = bestViable !== null ? bestViableCost : Number.POSITIVE_INFINITY;
    if (accCost >= bound - 1e-9) return;

    if (rem === 0) {
      if (accCost < bestImmediateCost) {
        bestImmediateCost = accCost;
        bestImmediate = picked.map(([a, b]) => [a, b]);
      }
      if (isFutureViable(picked)) {
        if (accCost < bestViableCost) {
          bestViableCost = accCost;
          bestViable = picked.map(([a, b]) => [a, b]);
        }
      }
      return;
    }

    let chosenU = -1;
    let minDeg = Number.POSITIVE_INFINITY;
    for (const u of activeOrdered) {
      if (used[u]) continue;
      let deg = 0;
      for (const v of candidates.get(u) ?? []) {
        if (!used[v]) deg += 1;
      }
      if (deg === 0) return;
      if (deg < minDeg) {
        minDeg = deg;
        chosenU = u;
        if (deg === 1) break;
      }
    }
    if (chosenU === -1) return;

    used[chosenU] = true;
    for (const v of candidates.get(chosenU) ?? []) {
      if (used[v]) continue;
      used[v] = true;
      picked.push([chosenU, v]);
      dfs(rem - 2, accCost + costPair(chosenU, v));
      picked.pop();
      used[v] = false;
      if (hitBudget) break;
    }
    used[chosenU] = false;
  };

  dfs(k, 0);
  return bestViable ?? bestImmediate;
}

function solveCompetitivePartnerMatching(input: {
  activeOrdered: readonly number[];
  partnerPlayed: boolean[][];
  costPair: (u: number, v: number) => number;
  remainingAfter: number;
  maxSearchNodes: number;
}): Array<[number, number]> | null {
  const { activeOrdered, partnerPlayed, costPair, remainingAfter, maxSearchNodes } = input;
  const k = activeOrdered.length;
  if (k % 2 === 1) return null;
  if (k === 0) return [];

  if (k <= SMALL_INDIVIDUAL_LOOKAHEAD_ACTIVE_LIMIT && remainingAfter > 0) {
    const smallSolution = selectSmallActiveLookaheadMatching({
      activeOrdered,
      partnerPlayed,
      costPair,
      remainingAfter,
      maxSearchNodes
    });
    if (smallSolution) return smallSolution;
  }

  // Ordered Blossom: adjacency per vertex sorted by competitive proximity ensures
  // Edmonds' Blossom naturally matches close-standings players first and still guarantees a
  // perfect matching whenever one exists.
  const adj: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < k; i += 1) {
    const u = activeOrdered[i]!;
    const neighbors: Array<{ idx: number; cost: number }> = [];
    for (let j = 0; j < k; j += 1) {
      if (i === j) continue;
      const v = activeOrdered[j]!;
      if (!partnerPlayed[u]![v]) {
        neighbors.push({ idx: j, cost: costPair(u, v) });
      }
    }
    neighbors.sort((a, b) => a.cost - b.cost);
    adj[i] = neighbors.map((n) => n.idx);
  }

  const mate = findMaximumMatching(k, adj);
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < k; i += 1) {
    const j = mate[i]!;
    if (j === -1) return null;
    if (i < j) {
      pairs.push([activeOrdered[i]!, activeOrdered[j]!]);
    }
  }

  // Local bounded 2-opt competitive tightening while strictly preserving zero partner repeats
  const rankMap = new Map<number, number>();
  activeOrdered.forEach((v, idx) => rankMap.set(v, idx));
  pairs.sort((p1, p2) => {
    const min1 = Math.min(rankMap.get(p1[0])!, rankMap.get(p1[1])!);
    const min2 = Math.min(rankMap.get(p2[0])!, rankMap.get(p2[1])!);
    return min1 - min2;
  });

  const pairCount = pairs.length;
  for (let pass = 0; pass < 2; pass += 1) {
    let improved = false;
    for (let i = 0; i < pairCount; i += 1) {
      const limit = Math.min(pairCount, i + 12);
      for (let j = i + 1; j < limit; j += 1) {
        const [a, b] = pairs[i]!;
        const [c, d] = pairs[j]!;
        const baseCost = costPair(a, b) + costPair(c, d);

        if (!partnerPlayed[a]![c] && !partnerPlayed[b]![d]) {
          const alt1 = costPair(a, c) + costPair(b, d);
          if (alt1 + 1e-6 < baseCost) {
            pairs[i] = [a, c];
            pairs[j] = [b, d];
            improved = true;
            continue;
          }
        }
        if (!partnerPlayed[a]![d] && !partnerPlayed[b]![c]) {
          const alt2 = costPair(a, d) + costPair(b, c);
          if (alt2 + 1e-6 < baseCost) {
            pairs[i] = [a, d];
            pairs[j] = [b, c];
            improved = true;
          }
        }
      }
    }
    if (!improved) break;
  }

  return pairs;
}

function selectByeSubsetWithValidMatching(input: {
  byeCount: number;
  allOrderedByRank: readonly number[];
  byeCounts: ReadonlyArray<number>;
  partnerPlayed: ReadonlyArray<ReadonlyArray<boolean>>;
}):
  | { ok: true; byeIndices: number[]; activeIndices: number[] }
  | { ok: false; exhausted: boolean } {
  const { byeCount, allOrderedByRank, byeCounts, partnerPlayed } = input;
  if (byeCount === 0) {
    const activeIndices = [...allOrderedByRank];
    if (!hasPerfectPartnerMatching(activeIndices, partnerPlayed)) {
      return { ok: false, exhausted: true };
    }
    return { ok: true, byeIndices: [], activeIndices };
  }

  // Sort candidates from lowest bye count, then lowest standing rank (bottom-ranked rest first)
  const byePriority = [...allOrderedByRank].sort((a, b) => {
    const diffBye = byeCounts[a]! - byeCounts[b]!;
    if (diffBye !== 0) return diffBye;
    return (
      allOrderedByRank.indexOf(b) - allOrderedByRank.indexOf(a)
    );
  });

  // Strict fairness: determine allowed bye bucket composition
  const minByes = Math.min(...byeCounts);
  const minBucket = byePriority.filter((idx) => byeCounts[idx] === minByes);
  const candidatesPool =
    minBucket.length >= byeCount
      ? minBucket
      : [
          ...minBucket,
          ...byePriority.filter((idx) => byeCounts[idx] === minByes + 1)
        ];

  const chosen: number[] = [];
  let checks = 0;
  let hitLimit = false;
  const MAX_CHECKS = 500;

  const tryPick = (
    startIdx: number,
    mustUseFromPrefix: number
  ): { ok: true; byeIndices: number[]; activeIndices: number[] } | null => {
    if (checks >= MAX_CHECKS) {
      hitLimit = true;
      return null;
    }
    if (chosen.length === byeCount) {
      checks += 1;
      const chosenSet = new Set(chosen);
      const activeIndices = allOrderedByRank.filter((idx) => !chosenSet.has(idx));
      if (hasPerfectPartnerMatching(activeIndices, partnerPlayed)) {
        return { ok: true, byeIndices: [...chosen], activeIndices };
      }
      return null;
    }

    const needed = byeCount - chosen.length;
    for (let i = startIdx; i <= candidatesPool.length - needed; i += 1) {
      const candidate = candidatesPool[i]!;
      // Respect strict fairness: cannot pick from minByes+1 before exhausting minBucket
      if (minBucket.length >= byeCount && i >= minBucket.length) break;
      if (minBucket.length < byeCount && mustUseFromPrefix > 0 && i >= minBucket.length) break;

      chosen.push(candidate);
      const nextPrefixNeed =
        i < minBucket.length ? Math.max(0, mustUseFromPrefix - 1) : mustUseFromPrefix;
      const found = tryPick(i + 1, nextPrefixNeed);
      if (found) return found;
      if (hitLimit) {
        chosen.pop();
        return null;
      }
      chosen.pop();
    }
    return null;
  };

  const found = tryPick(0, Math.min(byeCount, minBucket.length));
  return found ?? { ok: false, exhausted: !hitLimit };
}

function buildIndividualTurnsForCycle(input: {
  tables: ReadonlyArray<{ pairA: [Participant, Participant]; pairB: [Participant, Participant] }>;
  byeParticipants: readonly Participant[];
  cycleNumber: number;
  maxPhysicalTables: number | null;
  startingSequentialRoundNumber: number;
  competitiveSpreadAvg: number;
}): IndividualSwissCycleResult {
  const tablesPerCycle = input.tables.length;
  const tablesPerTurn =
    input.maxPhysicalTables !== null
      ? Math.max(1, Math.min(input.maxPhysicalTables, tablesPerCycle))
      : tablesPerCycle;
  const turnsInCycle = Math.ceil(tablesPerCycle / tablesPerTurn);

  const rounds: GeneratedRound[] = [];
  let seqRound = input.startingSequentialRoundNumber;

  for (let turnIdx = 0; turnIdx < turnsInCycle; turnIdx += 1) {
    const slice = input.tables.slice(turnIdx * tablesPerTurn, (turnIdx + 1) * tablesPerTurn);
    const turnNumber = turnIdx + 1;
    const stageName =
      turnsInCycle > 1
        ? `Jornada ${input.cycleNumber} · Turno ${turnNumber}`
        : `Jornada ${input.cycleNumber}`;

    const matches: GeneratedMatch[] = slice.map((table, idx) => ({
      tableNumber: idx + 1,
      pairA: [table.pairA[0].id, table.pairA[1].id],
      pairB: [table.pairB[0].id, table.pairB[1].id]
    }));

    const byes = turnNumber === 1 ? input.byeParticipants.map((p) => p.id) : [];
    const byeNames = input.byeParticipants.map((p) => `#${p.number} ${p.displayName}`).join(', ');
    const explanation =
      byes.length > 0
        ? `${stageName}: ${matches.length} mesa(s). Descansan (+1 pt): ${byeNames}.`
        : `${stageName}: ${matches.length} mesa(s).`;

    const metrics: FairnessMetrics = {
      repeatedPartnersInRound: 0,
      repeatedOpponentsInRound: 0,
      cumulativeMaxPartnerRepeats: 0,
      cumulativeMaxOpponentRepeats: 0,
      cumulativeByeSpread: 0,
      consecutiveByesCount: 0,
      competitiveSpreadAvg: input.competitiveSpreadAvg,
      allHardConstraintsSatisfied: true
    };

    rounds.push({
      roundNumber: seqRound,
      phase: 'regular',
      stageName,
      cycleNumber: input.cycleNumber,
      turnNumber,
      matches,
      byes,
      metrics,
      explanations: [explanation]
    });
    seqRound += 1;
  }

  return {
    cycleNumber: input.cycleNumber,
    tablesPerTurn,
    byesInCycle: input.byeParticipants.length,
    rounds
  };
}

/**
 * Generates the next Individual Swiss jornada (split into turns if constrained by maxPhysicalTables):
 * - Jornada 1 uses a reproducible seeded draw.
 * - Jornadas 2..K strictly forbid repeated partners using Edmonds' Blossom + lookahead on small rosters,
 *   explicitly ALLOW repeated opponents and former opponents partnering, and match close standings.
 */
export function generateIndividualSwissCycle(
  input: GenerateIndividualSwissCycleInput
): IndividualSwissCycleResult {
  const active = validateActiveParticipants(input.participants);
  const seed = validateSeed(input.seed);

  if (
    input.maxPhysicalTables !== null &&
    (!Number.isInteger(input.maxPhysicalTables) || input.maxPhysicalTables < 1)
  ) {
    throw new DomainValidationError(
      'El límite máximo de mesas físicas debe ser nulo o un entero mayor o igual a 1.'
    );
  }

  if (!Number.isInteger(input.totalLogicalRounds) || input.totalLogicalRounds < 1) {
    throw new DomainValidationError(
      `Cantidad de jornadas suizas inválida (${input.totalLogicalRounds}).`
    );
  }

  if (
    !Number.isInteger(input.cycleNumber) ||
    input.cycleNumber < 1 ||
    input.cycleNumber > input.totalLogicalRounds
  ) {
    throw new DomainValidationError(
      `Jornada suiza fuera de rango: ${input.cycleNumber} (total planificado: ${input.totalLogicalRounds}).`
    );
  }

  const startingSeq = input.startingSequentialRoundNumber ?? 1;
  const n = active.length;
  const byesNeeded = n % 4;

  if (input.cycleNumber === 1) {
    const rng = new SeededRng(`${seed}::individual-swiss::C1`);
    const shuffled = rng.shuffle(active);
    const byeParticipants = byesNeeded > 0 ? shuffled.slice(n - byesNeeded) : [];
    const playing = byesNeeded > 0 ? shuffled.slice(0, n - byesNeeded) : shuffled;

    const tables: Array<{ pairA: [Participant, Participant]; pairB: [Participant, Participant] }> =
      [];
    for (let i = 0; i < playing.length; i += 4) {
      tables.push({
        pairA: [playing[i]!, playing[i + 1]!],
        pairB: [playing[i + 2]!, playing[i + 3]!]
      });
    }

    return buildIndividualTurnsForCycle({
      tables,
      byeParticipants,
      cycleNumber: 1,
      maxPhysicalTables: input.maxPhysicalTables,
      startingSequentialRoundNumber: startingSeq,
      competitiveSpreadAvg: 0
    });
  }

  const idxById = new Map(active.map((p, idx) => [p.id, idx]));
  const partnerPlayed: boolean[][] = Array.from({ length: n }, () =>
    new Array<boolean>(n).fill(false)
  );
  const opponentCounts: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const byeCyclesByIdx = Array.from({ length: n }, () => new Set<number>());

  for (const round of input.completedRounds) {
    const cycleKey = round.cycleNumber ?? round.roundNumber;
    for (const byeId of round.byes) {
      const idx = idxById.get(byeId);
      if (idx !== undefined) byeCyclesByIdx[idx]!.add(cycleKey);
    }
    for (const m of round.matches) {
      if (m.status !== 'completed') continue;
      const a0 = idxById.get(m.pairA[0]);
      const a1 = idxById.get(m.pairA[1]);
      const b0 = idxById.get(m.pairB[0]);
      const b1 = idxById.get(m.pairB[1]);
      if (a0 !== undefined && a1 !== undefined && a0 !== a1) {
        partnerPlayed[a0]![a1] = true;
        partnerPlayed[a1]![a0] = true;
      }
      if (b0 !== undefined && b1 !== undefined && b0 !== b1) {
        partnerPlayed[b0]![b1] = true;
        partnerPlayed[b1]![b0] = true;
      }
      for (const ia of [a0, a1]) {
        for (const ib of [b0, b1]) {
          if (ia !== undefined && ib !== undefined && ia !== ib) {
            opponentCounts[ia]![ib]! += 1;
            opponentCounts[ib]![ia]! += 1;
          }
        }
      }
    }
  }

  const standings = calculateIndividualSwissStandings({
    participants: input.participants,
    completedRounds: input.completedRounds
  });
  const standingByIdx = active.map((p) => standings.find((s) => s.participantId === p.id)!);

  const tieRng = new SeededRng(`${seed}::individual-swiss::C${input.cycleNumber}`);
  const tieOrder = tieRng.shuffle(active.map((_, idx) => idx));
  const tieBreakerByIdx = new Array<number>(n).fill(0);
  tieOrder.forEach((pIdx, pos) => {
    tieBreakerByIdx[pIdx] = pos;
  });

  const allOrderedByRank = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const sa = standingByIdx[a]!;
    const sb = standingByIdx[b]!;
    const primary = compareIndividualSwissPrimary(sa, sb);
    if (primary !== 0) return primary;
    return tieBreakerByIdx[a]! - tieBreakerByIdx[b]!;
  });

  const byeCounts = byeCyclesByIdx.map((set) => set.size);
  const byeSelection = selectByeSubsetWithValidMatching({
    byeCount: byesNeeded,
    allOrderedByRank,
    byeCounts,
    partnerPlayed
  });

  if (!byeSelection.ok) {
    if (!byeSelection.exhausted) {
      throw new SwissPairingError(
        'search_limit_exceeded',
        `Límite de búsqueda superado en la Jornada ${input.cycleNumber} al evaluar descansos rotativos sin repetir compañeros.`
      );
    }
    throw new SwissPairingError(
      'proven_impossible',
      `Imposibilidad matemática demostrada en la Jornada ${input.cycleNumber}: ninguna combinación elegible permite emparejar a los jugadores sin repetir compañeros.`
    );
  }

  const activeIndices = byeSelection.activeIndices;
  const activeRankPos = new Map<number, number>();
  activeIndices.forEach((pIdx, pos) => activeRankPos.set(pIdx, pos));

  const costPair = (u: number, v: number): number => {
    const su = standingByIdx[u]!;
    const sv = standingByIdx[v]!;
    const ptsDiff = Math.abs(su.matchPoints - sv.matchPoints);
    const diffGap = Math.abs(su.pointDiff - sv.pointDiff);
    const rankGap = Math.abs((activeRankPos.get(u) ?? 0) - (activeRankPos.get(v) ?? 0));
    const seedTie = Math.abs(tieBreakerByIdx[u]! - tieBreakerByIdx[v]!) * 1e-6;
    return ptsDiff * 1000 + rankGap * 10 + diffGap * 0.5 + seedTie;
  };

  const remainingAfter = Math.max(0, input.totalLogicalRounds - input.cycleNumber);
  const maxSearchNodes = input.maxSearchNodes ?? 50_000;
  const matchedPairs = solveCompetitivePartnerMatching({
    activeOrdered: activeIndices,
    partnerPlayed,
    costPair,
    remainingAfter,
    maxSearchNodes
  });

  if (!matchedPairs) {
    throw new SwissPairingError(
      'proven_impossible',
      `Imposibilidad matemática demostrada en la Jornada ${input.cycleNumber}: no existe emparejamiento válido sin repetir compañeros.`
    );
  }

  // Sort formed pairs by combined strength and pair adjacent pairs into balanced 2v2 tables
  const orderedPairs = [...matchedPairs].sort((p1, p2) => {
    const pts1 = standingByIdx[p1[0]]!.matchPoints + standingByIdx[p1[1]]!.matchPoints;
    const pts2 = standingByIdx[p2[0]]!.matchPoints + standingByIdx[p2[1]]!.matchPoints;
    if (Math.abs(pts2 - pts1) > EPSILON) return pts2 - pts1;
    const diff1 = standingByIdx[p1[0]]!.pointDiff + standingByIdx[p1[1]]!.pointDiff;
    const diff2 = standingByIdx[p2[0]]!.pointDiff + standingByIdx[p2[1]]!.pointDiff;
    if (diff2 !== diff1) return diff2 - diff1;
    return (
      Math.min(activeRankPos.get(p1[0]) ?? 0, activeRankPos.get(p1[1]) ?? 0) -
      Math.min(activeRankPos.get(p2[0]) ?? 0, activeRankPos.get(p2[1]) ?? 0)
    );
  });

  const tables: Array<{ pairA: [Participant, Participant]; pairB: [Participant, Participant] }> =
    [];
  let spreadSum = 0;

  for (let i = 0; i < orderedPairs.length; i += 2) {
    const [u1, v1] = orderedPairs[i]!;
    const [u2, v2] = orderedPairs[i + 1]!;

    // Consider all 3 2v2 partitions of {u1, v1, u2, v2} where both partner pairs are unused
    const candidates: Array<[[number, number], [number, number]]> = [
      [
        [u1, v1],
        [u2, v2]
      ],
      [
        [u1, u2],
        [v1, v2]
      ],
      [
        [u1, v2],
        [v1, u2]
      ]
    ];

    let bestSplit = candidates[0]!;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const [teamA, teamB] of candidates) {
      if (partnerPlayed[teamA[0]]![teamA[1]] || partnerPlayed[teamB[0]]![teamB[1]]) {
        continue;
      }
      const ptsA = standingByIdx[teamA[0]]!.matchPoints + standingByIdx[teamA[1]]!.matchPoints;
      const ptsB = standingByIdx[teamB[0]]!.matchPoints + standingByIdx[teamB[1]]!.matchPoints;
      const diffA = standingByIdx[teamA[0]]!.pointDiff + standingByIdx[teamA[1]]!.pointDiff;
      const diffB = standingByIdx[teamB[0]]!.pointDiff + standingByIdx[teamB[1]]!.pointDiff;
      const oppRepeats =
        opponentCounts[teamA[0]]![teamB[0]]! +
        opponentCounts[teamA[0]]![teamB[1]]! +
        opponentCounts[teamA[1]]![teamB[0]]! +
        opponentCounts[teamA[1]]![teamB[1]]!;

      const score = Math.abs(ptsA - ptsB) * 1000 + Math.abs(diffA - diffB) * 2 + oppRepeats * 0.5;
      if (score < bestScore) {
        bestScore = score;
        bestSplit = [teamA, teamB];
      }
    }

    const [bestA, bestB] = bestSplit;
    const swapSides = (input.cycleNumber + i / 2) % 2 === 1;
    const pairAIdx = swapSides ? bestB : bestA;
    const pairBIdx = swapSides ? bestA : bestB;

    const ptsAvgA =
      (standingByIdx[pairAIdx[0]]!.matchPoints + standingByIdx[pairAIdx[1]]!.matchPoints) / 2;
    const ptsAvgB =
      (standingByIdx[pairBIdx[0]]!.matchPoints + standingByIdx[pairBIdx[1]]!.matchPoints) / 2;
    spreadSum += Math.abs(ptsAvgA - ptsAvgB);

    tables.push({
      pairA: [active[pairAIdx[0]]!, active[pairAIdx[1]]!],
      pairB: [active[pairBIdx[0]]!, active[pairBIdx[1]]!]
    });
  }

  const byeParticipants = byeSelection.byeIndices.map((idx) => active[idx]!);
  const spreadAvg = tables.length > 0 ? Number((spreadSum / tables.length).toFixed(3)) : 0;

  return buildIndividualTurnsForCycle({
    tables,
    byeParticipants,
    cycleNumber: input.cycleNumber,
    maxPhysicalTables: input.maxPhysicalTables,
    startingSequentialRoundNumber: startingSeq,
    competitiveSpreadAvg: spreadAvg
  });
}
