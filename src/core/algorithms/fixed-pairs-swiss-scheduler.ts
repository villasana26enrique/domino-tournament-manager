import { DomainValidationError, SwissPairingError } from '../domain/errors.js';
import type {
  CompletedRound,
  FairnessMetrics,
  FixedPair,
  FixedPairStandingRow,
  GeneratedMatch,
  GeneratedRound,
  Participant
} from '../domain/types.js';
import { validateSeed } from '../domain/validation.js';
import { SeededRng } from '../prng/seeded-rng.js';
import { calculateFixedPairStandings } from './fixed-pairs-ranking.js';

export interface SwissRoundsPlan {
  minRounds: number;
  recommendedRounds: number;
  maxRounds: number;
}

export interface GenerateFixedPairsSwissCycleInput {
  pairs: readonly FixedPair[];
  participants: readonly Participant[];
  completedRounds: readonly CompletedRound[];
  cycleNumber: number;
  totalLogicalRounds: number;
  maxPhysicalTables: number | null;
  seed: string;
  startingSequentialRoundNumber?: number;
  maxSearchNodes?: number;
}

export interface SwissCycleGenerationResult {
  cycleNumber: number;
  tablesPerTurn: number;
  byesInCycle: number;
  rounds: GeneratedRound[];
}

interface IndexedPairGraph {
  n: number;
  edges: boolean[][];
}

interface SearchOutcome {
  viableMatching: Array<[number, number]> | null;
  immediateMatching: Array<[number, number]> | null;
  exhaustedSearchSpace: boolean;
  nodesVisited: number;
}

const DEFAULT_MAX_SEARCH_NODES = 50_000;
const SMALL_GRAPH_FACTOR_LOOKAHEAD_LIMIT = 10;

export function getSwissRoundsPlan(pairCount: number): SwissRoundsPlan {
  if (!Number.isInteger(pairCount) || pairCount < 4) {
    throw new DomainValidationError(
      `El sistema suizo requiere al menos 4 parejas fijas activas (actuales: ${pairCount}).`
    );
  }

  const recommendedRounds =
    pairCount <= 8
      ? 3
      : pairCount <= 16
        ? 4
        : pairCount <= 32
          ? 5
          : Math.ceil(Math.log2(pairCount));

  return {
    minRounds: 2,
    recommendedRounds,
    maxRounds: Math.min(pairCount - 1, recommendedRounds + 2)
  };
}

/**
 * Edmonds' Blossom algorithm for exact maximum cardinality matching on an arbitrary undirected graph.
 * Returns `match` array of length `vertexCount` where `match[u] = v` or `-1` if unmatched.
 */
export function findMaximumMatching(
  vertexCount: number,
  adjacency: ReadonlyArray<ReadonlyArray<number>>
): number[] {
  const match = new Array<number>(vertexCount).fill(-1);
  const parent = new Array<number>(vertexCount).fill(-1);
  const base = new Array<number>(vertexCount).fill(0);
  const used = new Array<boolean>(vertexCount).fill(false);
  const blossom = new Array<boolean>(vertexCount).fill(false);

  const lca = (aStart: number, bStart: number): number => {
    const visited = new Array<boolean>(vertexCount).fill(false);
    let a = aStart;
    while (true) {
      a = base[a]!;
      visited[a] = true;
      if (match[a] === -1) break;
      a = parent[match[a]!]!;
    }
    let b = bStart;
    while (true) {
      b = base[b]!;
      if (visited[b]) return b;
      b = parent[match[b]!]!;
    }
  };

  const markPath = (vStart: number, bBase: number, childrenStart: number): void => {
    let v = vStart;
    let children = childrenStart;
    while (base[v]! !== bBase) {
      blossom[base[v]!] = true;
      blossom[base[match[v]!]!] = true;
      parent[v] = children;
      children = match[v]!;
      v = parent[match[v]!]!;
    }
  };

  const findAugmentingPath = (root: number): number => {
    used.fill(false);
    parent.fill(-1);
    for (let i = 0; i < vertexCount; i += 1) {
      base[i] = i;
    }

    const queue: number[] = [root];
    used[root] = true;

    for (let qHead = 0; qHead < queue.length; qHead += 1) {
      const v = queue[qHead]!;
      const neighbors = adjacency[v] ?? [];
      for (const to of neighbors) {
        if (base[v] === base[to] || match[v] === to) continue;
        if (to === root || (match[to] !== -1 && parent[match[to]!] !== -1)) {
          const curBase = lca(v, to);
          blossom.fill(false);
          markPath(v, curBase, to);
          markPath(to, curBase, v);
          for (let i = 0; i < vertexCount; i += 1) {
            if (blossom[base[i]!]) {
              base[i] = curBase;
              if (!used[i]) {
                used[i] = true;
                queue.push(i);
              }
            }
          }
        } else if (parent[to] === -1) {
          parent[to] = v;
          if (match[to] === -1) {
            return to;
          }
          const mate = match[to]!;
          used[mate] = true;
          queue.push(mate);
        }
      }
    }
    return -1;
  };

  for (let v = 0; v < vertexCount; v += 1) {
    if (match[v] !== -1) continue;
    for (const to of adjacency[v] ?? []) {
      if (match[to] === -1) {
        match[to] = v;
        match[v] = to;
        break;
      }
    }
  }

  for (let i = 0; i < vertexCount; i += 1) {
    if (match[i] !== -1) continue;
    let v = findAugmentingPath(i);
    while (v !== -1) {
      const pv = parent[v]!;
      const ppv = match[pv]!;
      match[v] = pv;
      match[pv] = v;
      v = ppv;
    }
  }

  return match;
}

function hasPerfectMatching(indices: readonly number[], graph: IndexedPairGraph): boolean {
  const k = indices.length;
  if (k % 2 === 1) return false;
  if (k === 0) return true;

  const adj: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < k; i += 1) {
    const u = indices[i]!;
    for (let j = i + 1; j < k; j += 1) {
      const v = indices[j]!;
      if (graph.edges[u]?.[v]) {
        adj[i]!.push(j);
        adj[j]!.push(i);
      }
    }
  }

  const matching = findMaximumMatching(k, adj);
  return matching.every((mate) => mate !== -1);
}

function hasEvenConnectedComponents(
  indices: readonly number[],
  graph: IndexedPairGraph
): boolean {
  const inSub = new Set(indices);
  const visited = new Set<number>();

  for (const start of indices) {
    if (visited.has(start)) continue;
    let componentSize = 0;
    const queue: number[] = [start];
    visited.add(start);
    for (let q = 0; q < queue.length; q += 1) {
      const u = queue[q]!;
      componentSize += 1;
      for (const v of indices) {
        if (!visited.has(v) && inSub.has(v) && graph.edges[u]?.[v]) {
          visited.add(v);
          queue.push(v);
        }
      }
    }
    if (componentSize % 2 === 1) return false;
  }

  return true;
}

/**
 * Exact bounded k-factor lookahead on small graphs (N <= 10) to avoid multi-round traps
 * (such as K_{3,3} splits in N=6, 5-round Swiss tournaments).
 */
function canCompleteRemainingEvenFactors(
  graph: IndexedPairGraph,
  indices: readonly number[],
  remainingRounds: number,
  budget: { left: number }
): boolean {
  if (remainingRounds <= 0) return true;
  if (budget.left <= 0) return true; // Inconclusive beyond lookahead budget -> don't falsely reject
  budget.left -= 1;

  for (const u of indices) {
    let deg = 0;
    for (const v of indices) {
      if (u !== v && graph.edges[u]?.[v]) deg += 1;
    }
    if (deg < remainingRounds) return false;
  }

  if (!hasEvenConnectedComponents(indices, graph)) return false;
  if (!hasPerfectMatching(indices, graph)) return false;
  if (remainingRounds === 1) return true;

  // Enumerate perfect matchings on `indices` until one extends to `remainingRounds - 1`
  const used = new Array<boolean>(graph.n).fill(false);

  const dfsFactor = (unmatchedCount: number, picked: Array<[number, number]>): boolean => {
    if (budget.left <= 0) return true;
    if (unmatchedCount === 0) {
      for (const [a, b] of picked) {
        graph.edges[a]![b] = false;
        graph.edges[b]![a] = false;
      }
      const ok = canCompleteRemainingEvenFactors(graph, indices, remainingRounds - 1, budget);
      for (const [a, b] of picked) {
        graph.edges[a]![b] = true;
        graph.edges[b]![a] = true;
      }
      return ok;
    }

    let firstIdx = -1;
    let bestDeg = Number.POSITIVE_INFINITY;
    for (const u of indices) {
      if (used[u]) continue;
      let deg = 0;
      for (const v of indices) {
        if (!used[v] && graph.edges[u]?.[v]) deg += 1;
      }
      if (deg === 0) return false;
      if (deg < bestDeg) {
        bestDeg = deg;
        firstIdx = u;
        if (deg === 1) break;
      }
    }
    if (firstIdx === -1) return false;

    used[firstIdx] = true;
    for (const v of indices) {
      if (used[v] || !graph.edges[firstIdx]?.[v]) continue;
      used[v] = true;
      picked.push([firstIdx, v]);
      if (dfsFactor(unmatchedCount - 2, picked)) {
        picked.pop();
        used[v] = false;
        used[firstIdx] = false;
        return true;
      }
      picked.pop();
      used[v] = false;
    }
    used[firstIdx] = false;
    return false;
  };

  return dfsFactor(indices.length, []);
}

function isPostMatchingFutureViable(input: {
  graph: IndexedPairGraph;
  matching: ReadonlyArray<[number, number]>;
  remainingAfter: number;
  byeIndex: number | null;
  byeCounts: ReadonlyArray<number>;
}): boolean {
  const { graph, matching, remainingAfter, byeIndex, byeCounts } = input;
  if (remainingAfter <= 0) return true;

  // Temporarily remove edges of candidate matching
  for (const [u, v] of matching) {
    graph.edges[u]![v] = false;
    graph.edges[v]![u] = false;
  }

  let viable = true;
  const allIndices = Array.from({ length: graph.n }, (_, i) => i);

  if (byeIndex === null) {
    // Even N: every pair plays all remaining rounds
    for (let u = 0; u < graph.n; u += 1) {
      let deg = 0;
      for (let v = 0; v < graph.n; v += 1) {
        if (u !== v && graph.edges[u]?.[v]) deg += 1;
      }
      if (deg < remainingAfter) {
        viable = false;
        break;
      }
    }
    if (viable && !hasEvenConnectedComponents(allIndices, graph)) {
      viable = false;
    }
    if (viable && !hasPerfectMatching(allIndices, graph)) {
      viable = false;
    }
    if (viable && remainingAfter >= 2 && graph.n <= SMALL_GRAPH_FACTOR_LOOKAHEAD_LIMIT) {
      viable = canCompleteRemainingEvenFactors(graph, allIndices, remainingAfter, { left: 400 });
    }
  } else {
    // Odd N: 1 eligible bye per future round
    const nextByes = byeCounts.map((c, idx) => (idx === byeIndex ? c + 1 : c));
    const nextMinByes = Math.min(...nextByes);
    const eligibleNextByes = allIndices.filter((idx) => nextByes[idx] === nextMinByes);

    // Every non-eligible pair (if enough 0-bye pairs remain) must play all remainingAfter rounds
    const eligibleCoversAllRemaining = eligibleNextByes.length >= remainingAfter;
    for (let u = 0; u < graph.n; u += 1) {
      let deg = 0;
      for (let v = 0; v < graph.n; v += 1) {
        if (u !== v && graph.edges[u]?.[v]) deg += 1;
      }
      const maxFutureByesForU =
        nextByes[u] === nextMinByes
          ? 1 + Math.max(0, Math.floor((remainingAfter - eligibleNextByes.length) / graph.n))
          : eligibleCoversAllRemaining
            ? 0
            : 1;
      const minRequiredGames = Math.max(0, remainingAfter - maxFutureByesForU);
      if (deg < minRequiredGames) {
        viable = false;
        break;
      }
    }

    if (viable) {
      let foundNextBye = false;
      for (const candidateNextBye of eligibleNextByes) {
        const sub = allIndices.filter((idx) => idx !== candidateNextBye);
        if (hasEvenConnectedComponents(sub, graph) && hasPerfectMatching(sub, graph)) {
          foundNextBye = true;
          break;
        }
      }
      viable = foundNextBye;
    }
  }

  // Restore edges
  for (const [u, v] of matching) {
    graph.edges[u]![v] = true;
    graph.edges[v]![u] = true;
  }

  return viable;
}

function searchSwissMatching(input: {
  graph: IndexedPairGraph;
  activeIndices: readonly number[];
  standingsByIdx: ReadonlyArray<FixedPairStandingRow>;
  tieBreakerByIdx: ReadonlyArray<number>;
  remainingAfter: number;
  byeIndex: number | null;
  byeCounts: ReadonlyArray<number>;
  maxSearchNodes: number;
}): SearchOutcome {
  const {
    graph,
    activeIndices,
    standingsByIdx,
    tieBreakerByIdx,
    remainingAfter,
    byeIndex,
    byeCounts,
    maxSearchNodes
  } = input;

  const activeSet = new Set(activeIndices);
  const used = new Array<boolean>(graph.n).fill(false);
  let bestViable: Array<[number, number]> | null = null;
  let bestViableCost = Number.POSITIVE_INFINITY;
  let bestImmediate: Array<[number, number]> | null = null;
  let bestImmediateCost = Number.POSITIVE_INFINITY;
  let nodesVisited = 0;
  let hitBudget = false;

  const pairCost = (u: number, v: number): number => {
    const su = standingsByIdx[u]!;
    const sv = standingsByIdx[v]!;
    const ptsDiff = Math.abs(su.matchPoints - sv.matchPoints);
    const buchDiff = Math.abs((su.buchholz ?? 0) - (sv.buchholz ?? 0));
    const scoreDiff = Math.abs(su.pointDiff - sv.pointDiff);
    const seedTie = Math.abs(tieBreakerByIdx[u]! - tieBreakerByIdx[v]!) * 1e-6;
    return ptsDiff * 1000 + buchDiff * 10 + scoreDiff * 0.01 + seedTie;
  };

  // Precompute sorted candidates for each active vertex
  const candidatesByVertex = new Map<number, number[]>();
  for (const u of activeIndices) {
    const list = activeIndices.filter((v) => v !== u && graph.edges[u]?.[v]);
    list.sort((v1, v2) => pairCost(u, v1) - pairCost(u, v2));
    candidatesByVertex.set(u, list);
  }

  const currentPairs: Array<[number, number]> = [];

  const dfs = (remainingCount: number, accCost: number): void => {
    if (hitBudget) return;
    nodesVisited += 1;
    if (nodesVisited > maxSearchNodes) {
      hitBudget = true;
      return;
    }

    const pruneUpperBound =
      bestViable !== null ? bestViableCost : remainingAfter === 0 ? bestImmediateCost : Number.POSITIVE_INFINITY;
    if (accCost >= pruneUpperBound - 1e-9) {
      return;
    }

    if (remainingCount === 0) {
      if (accCost < bestImmediateCost) {
        bestImmediateCost = accCost;
        bestImmediate = currentPairs.map(([a, b]) => [a, b]);
      }

      if (
        isPostMatchingFutureViable({
          graph,
          matching: currentPairs,
          remainingAfter,
          byeIndex,
          byeCounts
        })
      ) {
        if (accCost < bestViableCost) {
          bestViableCost = accCost;
          bestViable = currentPairs.map(([a, b]) => [a, b]);
        }
      }
      return;
    }

    // MRV: pick unmatched vertex with fewest remaining available partners
    let chosenU = -1;
    let bestAvailCount = Number.POSITIVE_INFINITY;
    let bestPrimaryRank = Number.POSITIVE_INFINITY;

    for (const u of activeIndices) {
      if (used[u] || !activeSet.has(u)) continue;
      let avail = 0;
      for (const v of candidatesByVertex.get(u) ?? []) {
        if (!used[v]) avail += 1;
      }
      if (avail === 0) return;
      const rank = standingsByIdx[u]!.rank;
      if (avail < bestAvailCount || (avail === bestAvailCount && rank < bestPrimaryRank)) {
        bestAvailCount = avail;
        bestPrimaryRank = rank;
        chosenU = u;
      }
    }

    if (chosenU === -1) return;

    used[chosenU] = true;
    for (const v of candidatesByVertex.get(chosenU) ?? []) {
      if (used[v]) continue;
      used[v] = true;
      currentPairs.push([chosenU, v]);
      dfs(remainingCount - 2, accCost + pairCost(chosenU, v));
      currentPairs.pop();
      used[v] = false;
      if (hitBudget) break;
    }
    used[chosenU] = false;
  };

  dfs(activeIndices.length, 0);

  return {
    viableMatching: bestViable,
    immediateMatching: bestImmediate,
    exhaustedSearchSpace: !hitBudget,
    nodesVisited
  };
}

function validatePairsCollection(pairs: readonly FixedPair[]): FixedPair[] {
  const activePairs = pairs
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.number - b.number);

  if (activePairs.length < 4) {
    throw new DomainValidationError(
      `El sistema suizo requiere al menos 4 parejas fijas activas (actuales: ${activePairs.length}).`
    );
  }

  const seenPairIds = new Set<string>();
  const seenPlayerIds = new Set<string>();

  for (const pair of activePairs) {
    if (seenPairIds.has(pair.id)) {
      throw new DomainValidationError(`ID de pareja duplicado: "${pair.id}".`);
    }
    seenPairIds.add(pair.id);

    const [p1, p2] = pair.playerIds;
    if (!p1 || !p2 || p1 === p2) {
      throw new DomainValidationError(
        `La pareja #${pair.number} (${pair.displayName}) debe tener dos integrantes distintos.`
      );
    }
    if (seenPlayerIds.has(p1) || seenPlayerIds.has(p2)) {
      throw new DomainValidationError(
        `Un mismo jugador no puede pertenecer a más de una pareja fija (${pair.displayName}).`
      );
    }
    seenPlayerIds.add(p1);
    seenPlayerIds.add(p2);
  }

  return activePairs;
}

function neutralSwissMetrics(competitiveSpreadAvg = 0): FairnessMetrics {
  return {
    repeatedPartnersInRound: 0,
    repeatedOpponentsInRound: 0,
    cumulativeMaxPartnerRepeats: 0,
    cumulativeMaxOpponentRepeats: 0,
    cumulativeByeSpread: 0,
    consecutiveByesCount: 0,
    competitiveSpreadAvg,
    allHardConstraintsSatisfied: true
  };
}

function buildTurnsForCycle(input: {
  matchups: ReadonlyArray<{ a: FixedPair; b: FixedPair }>;
  byePair: FixedPair | null;
  cycleNumber: number;
  maxPhysicalTables: number | null;
  startingSequentialRoundNumber: number;
  competitiveSpreadAvg: number;
}): SwissCycleGenerationResult {
  const matchesPerCycle = input.matchups.length;
  const tablesPerTurn =
    input.maxPhysicalTables !== null
      ? Math.max(1, Math.min(input.maxPhysicalTables, matchesPerCycle))
      : matchesPerCycle;
  const turnsInCycle = Math.ceil(matchesPerCycle / tablesPerTurn);

  const rounds: GeneratedRound[] = [];
  let seqRound = input.startingSequentialRoundNumber;

  for (let turnIdx = 0; turnIdx < turnsInCycle; turnIdx += 1) {
    const slice = input.matchups.slice(turnIdx * tablesPerTurn, (turnIdx + 1) * tablesPerTurn);
    const turnNumber = turnIdx + 1;
    const stageName =
      turnsInCycle > 1 ? `Jornada ${input.cycleNumber} · Turno ${turnNumber}` : `Jornada ${input.cycleNumber}`;

    const generatedMatches: GeneratedMatch[] = slice.map((pairing, idx) => ({
      tableNumber: idx + 1,
      pairA: [...pairing.a.playerIds],
      pairB: [...pairing.b.playerIds],
      pairAId: pairing.a.id,
      pairBId: pairing.b.id
    }));

    const byePairIds = turnNumber === 1 && input.byePair ? [input.byePair.id] : [];
    const byePlayers = turnNumber === 1 && input.byePair ? [...input.byePair.playerIds] : [];
    const explanation =
      input.byePair && turnNumber === 1
        ? `${stageName}: ${generatedMatches.length} mesa(s). Descansa la pareja #${input.byePair.number} (${input.byePair.displayName}, +1 pt).`
        : `${stageName}: ${generatedMatches.length} mesa(s).`;

    rounds.push({
      roundNumber: seqRound,
      phase: 'regular',
      stageName,
      cycleNumber: input.cycleNumber,
      turnNumber,
      matches: generatedMatches,
      byes: byePlayers,
      byePairIds,
      metrics: neutralSwissMetrics(input.competitiveSpreadAvg),
      explanations: [explanation]
    });
    seqRound += 1;
  }

  return {
    cycleNumber: input.cycleNumber,
    tablesPerTurn,
    byesInCycle: input.byePair ? 1 : 0,
    rounds
  };
}

/**
 * Generates the next Swiss logical jornada (1 or more sequential turns if limited by maxPhysicalTables):
 * - Cycle 1 uses a reproducible seeded draw.
 * - Cycles 2..K score-pair active fixed pairs without repeating opponents, using Edmonds' Blossom
 *   mathematical feasibility proofs + future-round viability lookahead.
 */
export function generateFixedPairsSwissCycle(
  input: GenerateFixedPairsSwissCycleInput
): SwissCycleGenerationResult {
  const activePairs = validatePairsCollection(input.pairs);
  const seed = validateSeed(input.seed);

  if (
    input.maxPhysicalTables !== null &&
    (!Number.isInteger(input.maxPhysicalTables) || input.maxPhysicalTables < 1)
  ) {
    throw new DomainValidationError(
      'El límite máximo de mesas físicas debe ser nulo o un entero mayor o igual a 1.'
    );
  }

  const planBounds = getSwissRoundsPlan(activePairs.length);
  if (
    !Number.isInteger(input.totalLogicalRounds) ||
    input.totalLogicalRounds < 1 ||
    input.totalLogicalRounds > activePairs.length - 1
  ) {
    throw new DomainValidationError(
      `Cantidad de jornadas suizas inválida (${input.totalLogicalRounds}). Para ${activePairs.length} parejas el rango permitido es ${planBounds.minRounds}–${planBounds.maxRounds} jornadas.`
    );
  }

  if (!Number.isInteger(input.cycleNumber) || input.cycleNumber < 1 || input.cycleNumber > input.totalLogicalRounds) {
    throw new DomainValidationError(
      `Jornada suiza fuera de rango: ${input.cycleNumber} (total planificado: ${input.totalLogicalRounds}).`
    );
  }

  const startingSeq = input.startingSequentialRoundNumber ?? 1;
  const maxSearchNodes = input.maxSearchNodes ?? DEFAULT_MAX_SEARCH_NODES;

  if (input.cycleNumber === 1) {
    const rng = new SeededRng(`${seed}::fixed-pairs-swiss::C1`);
    const shuffled = rng.shuffle(activePairs);
    const hasOdd = shuffled.length % 2 === 1;
    const byePair = hasOdd ? shuffled[shuffled.length - 1]! : null;
    const playing = hasOdd ? shuffled.slice(0, -1) : shuffled;
    const matchups: Array<{ a: FixedPair; b: FixedPair }> = [];
    for (let i = 0; i < playing.length; i += 2) {
      matchups.push({ a: playing[i]!, b: playing[i + 1]! });
    }
    return buildTurnsForCycle({
      matchups,
      byePair,
      cycleNumber: 1,
      maxPhysicalTables: input.maxPhysicalTables,
      startingSequentialRoundNumber: startingSeq,
      competitiveSpreadAvg: 0
    });
  }

  const n = activePairs.length;
  const idxByPairId = new Map(activePairs.map((p, idx) => [p.id, idx]));
  const played: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const byeCyclesByIdx = Array.from({ length: n }, () => new Set<number>());

  for (const round of input.completedRounds) {
    const cycleKey = round.cycleNumber ?? round.roundNumber;
    for (const byeId of round.byePairIds ?? []) {
      const idx = idxByPairId.get(byeId);
      if (idx !== undefined) byeCyclesByIdx[idx]!.add(cycleKey);
    }
    for (const m of round.matches) {
      if (m.status !== 'completed') continue;
      const ia = m.pairAId ? idxByPairId.get(m.pairAId) : undefined;
      const ib = m.pairBId ? idxByPairId.get(m.pairBId) : undefined;
      if (ia !== undefined && ib !== undefined && ia !== ib) {
        played[ia]![ib] = true;
        played[ib]![ia] = true;
      }
    }
  }

  const graph: IndexedPairGraph = {
    n,
    edges: Array.from({ length: n }, (_, u) =>
      Array.from({ length: n }, (__, v) => u !== v && !played[u]![v]!)
    )
  };

  const standings = calculateFixedPairStandings({
    pairs: activePairs,
    participants: input.participants,
    completedRounds: input.completedRounds,
    scoringMode: 'swiss'
  });
  const standingByIdx = activePairs.map(
    (p) => standings.find((row) => row.pairId === p.id)!
  );

  const tieRng = new SeededRng(`${seed}::fixed-pairs-swiss::C${input.cycleNumber}`);
  const tieOrder = tieRng.shuffle(activePairs.map((_, idx) => idx));
  const tieBreakerByIdx = new Array<number>(n).fill(0);
  tieOrder.forEach((pairIdx, rankPos) => {
    tieBreakerByIdx[pairIdx] = rankPos;
  });

  const byeCounts = byeCyclesByIdx.map((set) => set.size);
  const remainingAfter = Math.max(0, input.totalLogicalRounds - input.cycleNumber);
  const isOdd = n % 2 === 1;

  if (!isOdd) {
    const allIndices = Array.from({ length: n }, (_, i) => i);
    if (!hasPerfectMatching(allIndices, graph)) {
      throw new SwissPairingError(
        'proven_impossible',
        `Imposibilidad matemática demostrada en la Jornada ${input.cycleNumber}: las parejas restantes no admiten un emparejamiento completo sin repetir rivales.`
      );
    }

    const search = searchSwissMatching({
      graph,
      activeIndices: allIndices,
      standingsByIdx: standingByIdx,
      tieBreakerByIdx,
      remainingAfter,
      byeIndex: null,
      byeCounts,
      maxSearchNodes
    });

    const chosen = search.viableMatching ?? (search.exhaustedSearchSpace ? search.immediateMatching : null);
    if (!chosen) {
      throw new SwissPairingError(
        'search_limit_exceeded',
        `El buscador alcanzó el límite de exploración (${maxSearchNodes} nodos) intentando emparejar la Jornada ${input.cycleNumber}. Reintenta sin finalizar anticipadamente.`
      );
    }

    const matchups = buildSortedMatchups(chosen, activePairs, standingByIdx, input.cycleNumber);
    return buildTurnsForCycle({
      matchups,
      byePair: null,
      cycleNumber: input.cycleNumber,
      maxPhysicalTables: input.maxPhysicalTables,
      startingSequentialRoundNumber: startingSeq,
      competitiveSpreadAvg: computeSpreadAvg(chosen, standingByIdx)
    });
  }

  // Odd N: iterate eligible lowest-bye, lowest-score candidates
  const minByes = Math.min(...byeCounts);
  const eligibleByeIndices = Array.from({ length: n }, (_, idx) => idx)
    .filter((idx) => byeCounts[idx] === minByes)
    .sort((a, b) => {
      const sa = standingByIdx[a]!;
      const sb = standingByIdx[b]!;
      if (Math.abs(sa.matchPoints - sb.matchPoints) > 1e-9) {
        return sa.matchPoints - sb.matchPoints;
      }
      if (Math.abs((sa.buchholz ?? 0) - (sb.buchholz ?? 0)) > 1e-9) {
        return (sa.buchholz ?? 0) - (sb.buchholz ?? 0);
      }
      if (sa.pointDiff !== sb.pointDiff) return sa.pointDiff - sb.pointDiff;
      return tieBreakerByIdx[a]! - tieBreakerByIdx[b]!;
    });

  let anyEdmondsFeasible = false;
  let fallbackImmediate: { byeIdx: number; pairs: Array<[number, number]> } | null = null;

  for (const byeIdx of eligibleByeIndices) {
    const remainingIndices = Array.from({ length: n }, (_, i) => i).filter((i) => i !== byeIdx);
    if (!hasPerfectMatching(remainingIndices, graph)) {
      continue;
    }
    anyEdmondsFeasible = true;

    const search = searchSwissMatching({
      graph,
      activeIndices: remainingIndices,
      standingsByIdx: standingByIdx,
      tieBreakerByIdx,
      remainingAfter,
      byeIndex: byeIdx,
      byeCounts,
      maxSearchNodes
    });

    if (search.viableMatching) {
      const matchups = buildSortedMatchups(
        search.viableMatching,
        activePairs,
        standingByIdx,
        input.cycleNumber
      );
      return buildTurnsForCycle({
        matchups,
        byePair: activePairs[byeIdx]!,
        cycleNumber: input.cycleNumber,
        maxPhysicalTables: input.maxPhysicalTables,
        startingSequentialRoundNumber: startingSeq,
        competitiveSpreadAvg: computeSpreadAvg(search.viableMatching, standingByIdx)
      });
    }

    if (search.exhaustedSearchSpace && search.immediateMatching && !fallbackImmediate) {
      fallbackImmediate = { byeIdx, pairs: search.immediateMatching };
    }
  }

  if (!anyEdmondsFeasible) {
    throw new SwissPairingError(
      'proven_impossible',
      `Imposibilidad matemática demostrada en la Jornada ${input.cycleNumber}: ninguna asignación de descanso elegible permite emparejar al resto sin repetir rivales.`
    );
  }

  if (fallbackImmediate) {
    const matchups = buildSortedMatchups(
      fallbackImmediate.pairs,
      activePairs,
      standingByIdx,
      input.cycleNumber
    );
    return buildTurnsForCycle({
      matchups,
      byePair: activePairs[fallbackImmediate.byeIdx]!,
      cycleNumber: input.cycleNumber,
      maxPhysicalTables: input.maxPhysicalTables,
      startingSequentialRoundNumber: startingSeq,
      competitiveSpreadAvg: computeSpreadAvg(fallbackImmediate.pairs, standingByIdx)
    });
  }

  throw new SwissPairingError(
    'search_limit_exceeded',
    `El buscador alcanzó el límite de exploración (${maxSearchNodes} nodos) intentando emparejar la Jornada ${input.cycleNumber}. Reintenta sin finalizar anticipadamente.`
  );
}

function buildSortedMatchups(
  matching: ReadonlyArray<[number, number]>,
  activePairs: readonly FixedPair[],
  standingByIdx: ReadonlyArray<FixedPairStandingRow>,
  cycleNumber: number
): Array<{ a: FixedPair; b: FixedPair }> {
  const ordered = [...matching].sort(([u1, v1], [u2, v2]) => {
    const high1 = Math.max(standingByIdx[u1]!.matchPoints, standingByIdx[v1]!.matchPoints);
    const high2 = Math.max(standingByIdx[u2]!.matchPoints, standingByIdx[v2]!.matchPoints);
    if (Math.abs(high1 - high2) > 1e-9) return high2 - high1;
    const minRank1 = Math.min(standingByIdx[u1]!.rank, standingByIdx[v1]!.rank);
    const minRank2 = Math.min(standingByIdx[u2]!.rank, standingByIdx[v2]!.rank);
    return minRank1 - minRank2;
  });

  return ordered.map(([u, v], idx) => {
    const swap = (cycleNumber + idx) % 2 === 1;
    return swap
      ? { a: activePairs[v]!, b: activePairs[u]! }
      : { a: activePairs[u]!, b: activePairs[v]! };
  });
}

function computeSpreadAvg(
  matching: ReadonlyArray<[number, number]>,
  standingByIdx: ReadonlyArray<FixedPairStandingRow>
): number {
  if (matching.length === 0) return 0;
  let total = 0;
  for (const [u, v] of matching) {
    total += Math.abs(standingByIdx[u]!.matchPoints - standingByIdx[v]!.matchPoints);
  }
  return Number((total / matching.length).toFixed(3));
}
