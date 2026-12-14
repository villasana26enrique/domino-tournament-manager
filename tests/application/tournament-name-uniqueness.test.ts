import { beforeEach, describe, expect, it } from 'vitest';
import { DomainValidationError } from '../../src/core/index.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';

function createService() {
  const repository = new InMemoryTournamentRepository();
  let seq = 1;
  let utc = 1_700_500_000_000;
  const service = new TournamentService({
    repository,
    generateId: (prefix) => `${prefix}-uniq-${seq++}`,
    nowIso: () => new Date((utc += 1000)).toISOString(),
    nowUtcMs: () => (utc += 1000)
  });
  return { service, repository };
}

describe('TournamentService draft name uniqueness (TDD — PR-A)', () => {
  beforeEach(() => {
    // fresh service per test
  });

  it('rejects duplicate names (case- and whitespace-insensitive) against active or draft tournaments', async () => {
    const { service } = createService();

    const first = await service.createDraft('Copa Vecinos');
    await expect(service.createDraft('  copa vecinos  ')).rejects.toThrow(DomainValidationError);

    // Move first tournament to in_progress -> still blocked
    await service.addParticipantsBulk(first.id, 'A\nB\nC\nD');
    await service.confirmAndStartTournament(first.id);

    await expect(service.createDraft('COPA VECINOS')).rejects.toThrow(
      /activo o en borrador/i
    );
  });

  it('allows reusing a tournament name once the prior tournament is completed or deleted', async () => {
    const { service } = createService();

    const first = await service.createDraft('Copa Club');
    await service.addParticipantsBulk(first.id, 'A\nB\nC\nD');
    await service.confirmAndStartTournament(first.id);

    // Play all 3 rounds to completion
    let current = await service.getTournament(first.id);
    while (current && current.status === 'in_progress') {
      current = await service.simulateCurrentRoundResults(first.id);
      current = await service.completeRoundAndAdvance(first.id);
    }
    expect(current?.status).toBe('completed');

    // Reusing completed name MUST succeed
    const reused = await service.createDraft('Copa Club');
    expect(reused.name).toBe('Copa Club');
    expect(reused.id).not.toBe(first.id);

    // Deleting the active draft also frees the name
    await service.deleteTournament(reused.id);
    const recreated = await service.createDraft('Copa Club');
    expect(recreated.name).toBe('Copa Club');
    expect(recreated.id).not.toBe(reused.id);
  });
});
