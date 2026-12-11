import { DomainValidationError } from '../domain/errors.js';
import type {
  ConstraintViolation,
  FairnessMetrics,
  FixedPair,
  FixedPairsFormatAvailability,
  GeneratedMatch,
  GeneratedRound
} from '../domain/types.js';
import { validateSeed } from '../domain/validation.js';
import { SeededRng } from '../prng/seeded-rng.js';

export interface FixedPairsSchedule {
  pairCount: number;
  totalMatches: number;
  logicalRoundsCount: number;
  totalTurns: number;
  tablesPerTurn: number;
  byesPerCycle: number;
  estimatedDurationMinutes: number;
  rounds: GeneratedRound[];
}

export function getFixedPairsFormatAvailability(pairCount?: number): FixedPairsFormatAvailability[] {
  const swissAllowed = pairCount === undefined || pairCount >= 4;
  const swissRecommended = pairCount !== undefined && pairCount >= 7;

  return [
    {
      format: 'round_robin',
      title: 'Todos contra todos',
      available: true,
      recommended: !swissRecommended,
      reason:
        'Cada pareja enfrenta exactamente una vez a todas las demás parejas (N × (N − 1) / 2 enfrentamientos), con rotación justa de mesas y descansos si N es impar.'
    },
    {
      format: 'swiss',
      title: 'Sistema suizo',
      available: swissAllowed,
      recommended: swissRecommended,
      reason: swissAllowed
        ? 'Jornadas progresivas por puntos de clasificación similares sin repetir rivales. Descanso rotativo (+1 pt) si N es impar.'
        : 'Requiere al menos 4 parejas fijas para generar emparejamientos suizos.'
    },
    {
      format: 'single_elimination',
      title: 'Eliminación directa',
      available: false,
      recommended: false,
      reason: 'Próximamente disponible para torneos por parejas.'
    }
  ];
}

function neutralFixedPairMetrics(): FairnessMetrics {
  return {
    repeatedPartnersInRound: 0,
    repeatedOpponentsInRound: 0,
    cumulativeMaxPartnerRepeats: 0,
    cumulativeMaxOpponentRepeats: 0,
    cumulativeByeSpread: 0,
    consecutiveByesCount: 0,
    competitiveSpreadAvg: 0,
    allHardConstraintsSatisfied: true
  };
}

function validatePairsCollection(pairs: readonly FixedPair[]): FixedPair[] {
  const activePairs = pairs
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.number - b.number);

  if (activePairs.length < 2) {
    throw new DomainValidationError(
      `Se requieren al menos 2 parejas fijas activas para iniciar un todos contra todos (actuales: ${activePairs.length}).`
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

/**
 * Generates a complete, conflict-free Round Robin schedule for fixed pairs using the standard Circle (Berger) Method.
 * - Produces exact N * (N - 1) / 2 unique matches.
 * - Splits any cycle into consecutive turns when maxPhysicalTables < floor(N / 2).
 * - Assigns balanced single logical byes per cycle when N is odd.
 */
export function generateFixedPairsRoundRobinSchedule(input: {
  pairs: readonly FixedPair[];
  maxPhysicalTables: number | null;
  seed: string;
  roundDurationSeconds: number;
  transitionMinutesBetweenRounds: number;
}): FixedPairsSchedule {
  const activePairs = validatePairsCollection(input.pairs);
  const seed = validateSeed(input.seed);

  if (input.maxPhysicalTables !== null && (!Number.isInteger(input.maxPhysicalTables) || input.maxPhysicalTables < 1)) {
    throw new DomainValidationError(
      'El límite máximo de mesas físicas debe ser nulo o un entero mayor o igual a 1.'
    );
  }

  const n = activePairs.length;
  const rng = new SeededRng(`${seed}::fixed-pairs-rr`);
  const orderedPairs = rng.shuffle(activePairs);

  const isOdd = n % 2 === 1;
  const slots: Array<FixedPair | null> = isOdd ? [...orderedPairs, null] : [...orderedPairs];
  const m = slots.length; // Always even >= 2
  const logicalRoundsCount = m - 1;
  const matchesPerCycle = Math.floor(n / 2);
  const tablesPerTurn =
    input.maxPhysicalTables !== null
      ? Math.max(1, Math.min(input.maxPhysicalTables, matchesPerCycle))
      : matchesPerCycle;

  const rounds: GeneratedRound[] = [];
  let sequentialRoundNumber = 1;

  for (let cycle = 1; cycle <= logicalRoundsCount; cycle += 1) {
    const cycleMatchPairs: Array<{ a: FixedPair; b: FixedPair }> = [];
    let cycleByePair: FixedPair | null = null;

    for (let i = 0; i < m / 2; i += 1) {
      const left = slots[i] ?? null;
      const right = slots[m - 1 - i] ?? null;

      if (!left && right) {
        cycleByePair = right;
      } else if (left && !right) {
        cycleByePair = left;
      } else if (left && right) {
        // Alternate Pair A / Pair B sides across cycles for balanced table assignment
        const swapSides = i === 0 && cycle % 2 === 0;
        cycleMatchPairs.push(swapSides ? { a: right, b: left } : { a: left, b: right });
      }
    }

    const turnsInCycle = Math.ceil(cycleMatchPairs.length / tablesPerTurn);

    for (let turnIdx = 0; turnIdx < turnsInCycle; turnIdx += 1) {
      const slice = cycleMatchPairs.slice(
        turnIdx * tablesPerTurn,
        (turnIdx + 1) * tablesPerTurn
      );
      const turnNumber = turnIdx + 1;

      const generatedMatches: GeneratedMatch[] = slice.map((pairing, idx) => ({
        tableNumber: idx + 1,
        pairA: [...pairing.a.playerIds],
        pairB: [...pairing.b.playerIds],
        pairAId: pairing.a.id,
        pairBId: pairing.b.id
      }));

      // Logical bye is credited once per cycle on its first turn to avoid double-counting when split across turns
      const byePairIds = turnNumber === 1 && cycleByePair ? [cycleByePair.id] : [];
      const byePlayers = turnNumber === 1 && cycleByePair ? [...cycleByePair.playerIds] : [];
      const stageName =
        turnsInCycle > 1 ? `Jornada ${cycle} · Turno ${turnNumber}` : `Jornada ${cycle}`;

      const explanation =
        cycleByePair && turnNumber === 1
          ? `${stageName}: ${generatedMatches.length} mesa(s). Descansa la pareja #${cycleByePair.number} (${cycleByePair.displayName}).`
          : `${stageName}: ${generatedMatches.length} mesa(s).`;

      rounds.push({
        roundNumber: sequentialRoundNumber,
        phase: 'regular',
        stageName,
        cycleNumber: cycle,
        turnNumber,
        matches: generatedMatches,
        byes: byePlayers,
        byePairIds,
        metrics: neutralFixedPairMetrics(),
        explanations: [explanation]
      });

      sequentialRoundNumber += 1;
    }

    // Circle rotation: keep slots[0] anchored and rotate slots[1..m-1] clockwise
    if (m > 2) {
      const last = slots[m - 1] ?? null;
      for (let pos = m - 1; pos >= 2; pos -= 1) {
        slots[pos] = slots[pos - 1] ?? null;
      }
      slots[1] = last;
    }
  }

  const totalMatches = (n * (n - 1)) / 2;
  const totalTurns = rounds.length;
  const minutesPerTurn = Math.round(input.roundDurationSeconds / 60);
  const estimatedDurationMinutes =
    totalTurns * minutesPerTurn +
    Math.max(0, totalTurns - 1) * input.transitionMinutesBetweenRounds;

  return {
    pairCount: n,
    totalMatches,
    logicalRoundsCount,
    totalTurns,
    tablesPerTurn,
    byesPerCycle: isOdd ? 1 : 0,
    estimatedDurationMinutes,
    rounds
  };
}

/**
 * Verifies every mathematical invariant of a Fixed Pairs Round Robin schedule.
 */
export function validateFixedPairsSchedule(
  pairs: readonly FixedPair[],
  schedule: FixedPairsSchedule,
  maxPhysicalTables: number | null
): ConstraintViolation[] {
  const violations: ConstraintViolation[] = [];
  const activePairs = pairs.filter((p) => p.status === 'active');
  const n = activePairs.length;
  const expectedTotalMatches = (n * (n - 1)) / 2;

  const matchupCounts = new Map<string, number>();
  const logicalByesByPair = new Map<string, number>(activePairs.map((p) => [p.id, 0]));
  let observedMatches = 0;

  for (const round of schedule.rounds) {
    if (maxPhysicalTables !== null && round.matches.length > maxPhysicalTables) {
      violations.push({
        code: 'MAX_PHYSICAL_TABLES_EXCEEDED',
        roundNumber: round.roundNumber,
        message: `La ronda ${round.roundNumber} programó ${round.matches.length} mesas, excediendo el límite físico de ${maxPhysicalTables}.`
      });
    }

    const activePairsInTurn = new Set<string>();
    const activePlayersInTurn = new Set<string>();

    for (const match of round.matches) {
      observedMatches += 1;
      const idA = match.pairAId ?? match.pairA.join('|');
      const idB = match.pairBId ?? match.pairB.join('|');

      if (idA === idB) {
        violations.push({
          code: 'SELF_MATCHUP',
          roundNumber: round.roundNumber,
          tableNumber: match.tableNumber,
          message: `La pareja ${idA} fue emparejada contra sí misma.`
        });
      }

      if (activePairsInTurn.has(idA) || activePairsInTurn.has(idB)) {
        violations.push({
          code: 'SIMULTANEOUS_PAIR_CONFLICT',
          roundNumber: round.roundNumber,
          tableNumber: match.tableNumber,
          message: `Una pareja aparece jugando dos partidos simultáneos en el turno ${round.roundNumber}.`
        });
      }
      activePairsInTurn.add(idA);
      activePairsInTurn.add(idB);

      for (const pid of [...match.pairA, ...match.pairB]) {
        if (activePlayersInTurn.has(pid)) {
          violations.push({
            code: 'SIMULTANEOUS_PLAYER_CONFLICT',
            roundNumber: round.roundNumber,
            tableNumber: match.tableNumber,
            message: `Jugador ${pid} duplicado simultáneamente en el turno ${round.roundNumber}.`
          });
        }
        activePlayersInTurn.add(pid);
      }

      const key = idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
      matchupCounts.set(key, (matchupCounts.get(key) ?? 0) + 1);
    }

    for (const byePairId of round.byePairIds ?? []) {
      if (activePairsInTurn.has(byePairId)) {
        violations.push({
          code: 'BYE_AND_PLAY_CONFLICT',
          roundNumber: round.roundNumber,
          message: `La pareja ${byePairId} figura descansando y jugando en el mismo turno ${round.roundNumber}.`
        });
      }
      logicalByesByPair.set(byePairId, (logicalByesByPair.get(byePairId) ?? 0) + 1);
    }
  }

  if (observedMatches !== expectedTotalMatches) {
    violations.push({
      code: 'WRONG_TOTAL_MATCHES',
      message: `Se esperaban ${expectedTotalMatches} enfrentamientos totales pero se generaron ${observedMatches}.`
    });
  }

  for (let i = 0; i < activePairs.length; i += 1) {
    for (let j = i + 1; j < activePairs.length; j += 1) {
      const a = activePairs[i]!.id;
      const b = activePairs[j]!.id;
      const key = a < b ? `${a}::${b}` : `${b}::${a}`;
      const count = matchupCounts.get(key) ?? 0;
      if (count !== 1) {
        violations.push({
          code: 'MISSING_OR_DUPLICATE_MATCHUP',
          message: `El cruce entre ${a} y ${b} ocurrió ${count} veces (debía ser exactamente 1).`
        });
      }
    }
  }

  const byeValues = [...logicalByesByPair.values()];
  if (byeValues.length > 0) {
    const minByes = Math.min(...byeValues);
    const maxByes = Math.max(...byeValues);
    if (n % 2 === 0 && (minByes !== 0 || maxByes !== 0)) {
      violations.push({
        code: 'UNEXPECTED_BYE_FOR_EVEN_PAIRS',
        message: `Con ${n} parejas (par) no deberían existir descansos por jornada.`
      });
    } else if (n % 2 === 1 && (minByes !== 1 || maxByes !== 1 || maxByes - minByes > 1)) {
      violations.push({
        code: 'UNBALANCED_PAIR_BYES',
        message: `Descansos desequilibrados para ${n} parejas (mín: ${minByes}, máx: ${maxByes}).`
      });
    }
  }

  return violations;
}
