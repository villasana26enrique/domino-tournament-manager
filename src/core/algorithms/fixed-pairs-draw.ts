import { DomainValidationError } from '../domain/errors.js';
import type { FixedPair, Participant } from '../domain/types.js';
import { validateSeed } from '../domain/validation.js';
import { SeededRng } from '../prng/seeded-rng.js';

export function normalizePlayerNameKey(name: string): string {
  return name.trim().toLocaleLowerCase('es');
}

export function formatFixedPairDisplayName(player1Name: string, player2Name: string): string {
  return `${player1Name.trim()} / ${player2Name.trim()}`;
}

/**
 * Parses lines of fixed pairs such as:
 *   José / Pedro
 *   Luis / Carlos
 * Accepts `/` as canonical separator, and falls back to `|`, `&`, or `,` when `/` is absent.
 */
export function parseFixedPairsBulkInput(rawText: string): Array<[string, string]> {
  const result: Array<[string, string]> = [];
  const lines = rawText.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i]!.trim();
    if (trimmed.length === 0) continue;

    let parts: string[] | null = null;
    if (trimmed.includes('/')) {
      parts = trimmed.split('/');
    } else if (trimmed.includes('|')) {
      parts = trimmed.split('|');
    } else if (trimmed.includes('&')) {
      parts = trimmed.split('&');
    } else if (trimmed.includes(',')) {
      parts = trimmed.split(',');
    } else if (/\s+-\s+/.test(trimmed)) {
      parts = trimmed.split(/\s+-\s+/);
    }

    if (!parts || parts.length !== 2) {
      throw new DomainValidationError(
        `Línea ${i + 1} inválida ("${trimmed}"). Usa el formato "Jugador 1 / Jugador 2" por línea.`
      );
    }

    const p1 = parts[0]!.trim();
    const p2 = parts[1]!.trim();
    if (!p1 || !p2) {
      throw new DomainValidationError(
        `Línea ${i + 1} incompleta ("${trimmed}"). Debes indicar los dos integrantes de la pareja.`
      );
    }

    if (normalizePlayerNameKey(p1) === normalizePlayerNameKey(p2)) {
      throw new DomainValidationError(
        `Línea ${i + 1} inválida ("${trimmed}"). Una pareja no puede formarse con el mismo jugador repetido.`
      );
    }

    result.push([p1, p2]);
  }

  return result;
}

/**
 * Generates reproducible random fixed pairs from an even number of individual participants (>= 4).
 * Never runs automatically on reload when pairs are already saved in the tournament record.
 */
export function drawRandomFixedPairs(input: {
  participants: readonly Participant[];
  seed: string;
}): FixedPair[] {
  const seed = validateSeed(input.seed);
  const active = input.participants
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.number - b.number);

  if (active.length < 4) {
    throw new DomainValidationError(
      `Se requieren al menos 4 jugadores individuales activos para sortear 2 parejas (actuales: ${active.length}).`
    );
  }

  if (active.length % 2 !== 0) {
    throw new DomainValidationError(
      `Para el sorteo aleatorio de parejas la cantidad de jugadores debe ser par (actuales: ${active.length}).`
    );
  }

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const player of active) {
    if (seenIds.has(player.id)) {
      throw new DomainValidationError(`ID de jugador duplicado en sorteo: ${player.id}.`);
    }
    const nameKey = normalizePlayerNameKey(player.displayName);
    if (seenNames.has(nameKey)) {
      throw new DomainValidationError(
        `Nombre de jugador duplicado en sorteo: "${player.displayName}".`
      );
    }
    seenIds.add(player.id);
    seenNames.add(nameKey);
  }

  const rng = new SeededRng(`${seed}::fixed-pairs-draw`);
  const shuffled = rng.shuffle(active);
  const pairs: FixedPair[] = [];

  for (let i = 0; i < shuffled.length; i += 2) {
    const p1 = shuffled[i]!;
    const p2 = shuffled[i + 1]!;
    const number = pairs.length + 1;
    pairs.push({
      id: `pair-${number}`,
      number,
      playerIds: [p1.id, p2.id],
      displayName: formatFixedPairDisplayName(p1.displayName, p2.displayName),
      status: 'active'
    });
  }

  return pairs;
}
