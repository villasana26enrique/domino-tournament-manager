// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import type { TournamentRecord } from '../../src/application/ports/tournament-repository.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { StorageConflictError } from '../../src/infrastructure/browser-local-repository.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { TauriSqliteRepository } from '../../src/infrastructure/tauri-sqlite-repository.js';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}));

const invokeMock = vi.mocked(invoke);

async function buildSampleSwissRound1PlayedRecord(): Promise<TournamentRecord> {
  let seq = 1;
  let utc = 1_700_300_000_000;
  const memRepo = new InMemoryTournamentRepository();
  const helper = new TournamentService({
    repository: memRepo,
    generateId: (prefix) => `${prefix}-tauri-test-${seq++}`,
    nowIso: () => new Date((utc += 1000)).toISOString(),
    nowUtcMs: () => (utc += 1000)
  });

  const draft = await helper.createDraft('Suizo Tauri CAS', {
    modality: 'fixed_pairs',
    pairFormationMode: 'manual'
  });
  await helper.addFixedPairsBulk(draft.id, 'A1/A2\nB1/B2\nC1/C2\nD1/D2');
  await helper.setFixedPairsFormat(draft.id, 'swiss');
  const started = await helper.confirmAndStartTournament(draft.id);
  return helper.simulateCurrentRoundResults(started.id);
}

describe('TauriSqliteRepository optimistic concurrency (CAS)', () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it('omits expectedUpdatedAt on normal unguarded save for backwards compatibility', async () => {
    const record = await buildSampleSwissRound1PlayedRecord();
    invokeMock.mockResolvedValueOnce(undefined);

    const repo = new TauriSqliteRepository();
    await repo.save(record);

    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [command, payload] = invokeMock.mock.calls[0]!;
    expect(command).toBe('save_tournament');
    const envelope = (payload as { envelope: Record<string, unknown> }).envelope;
    expect('expectedUpdatedAt' in envelope).toBe(false);
    expect(envelope.expectedUpdatedAt).toBeUndefined();
  });

  it('forwards expectedUpdatedAt inside envelope when SaveTournamentOptions specifies it', async () => {
    const record = await buildSampleSwissRound1PlayedRecord();
    invokeMock.mockResolvedValueOnce(undefined);

    const repo = new TauriSqliteRepository();
    await repo.save(record, { expectedUpdatedAt: record.updatedAt });

    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [command, payload] = invokeMock.mock.calls[0]!;
    expect(command).toBe('save_tournament');
    const envelope = (payload as { envelope: Record<string, unknown> }).envelope;
    expect(envelope.expectedUpdatedAt).toBe(record.updatedAt);
  });

  it('translates STORAGE_CONFLICT errors from Tauri backend into StorageConflictError', async () => {
    const record = await buildSampleSwissRound1PlayedRecord();
    invokeMock.mockRejectedValueOnce(
      'STORAGE_CONFLICT: Conflicto de concurrencia al guardar el torneo.'
    );

    const repo = new TauriSqliteRepository();
    await expect(
      repo.save(record, { expectedUpdatedAt: record.updatedAt })
    ).rejects.toBeInstanceOf(StorageConflictError);

    invokeMock.mockRejectedValueOnce(
      new Error('STORAGE_CONFLICT: Conflicto de concurrencia al guardar el torneo.')
    );
    await expect(
      repo.save(record, { expectedUpdatedAt: record.updatedAt })
    ).rejects.toBeInstanceOf(StorageConflictError);
  });

  it('rethrows non-conflict Tauri errors without converting them to StorageConflictError', async () => {
    const record = await buildSampleSwissRound1PlayedRecord();
    invokeMock.mockRejectedValueOnce(new Error('Error de SQLite: database is locked'));

    const repo = new TauriSqliteRepository();
    const err = await repo
      .save(record, { expectedUpdatedAt: record.updatedAt })
      .catch((caught: unknown) => caught);

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(StorageConflictError);
    expect((err as Error).message).toContain('database is locked');
  });

  it('recovers idempotently in completeRoundAndAdvance when Tauri SQLite rejects a concurrent write with STORAGE_CONFLICT', async () => {
    const playedRound1 = await buildSampleSwissRound1PlayedRecord();

    // Build an already-advanced Round 2 snapshot as if another window committed first
    const memRepo = new InMemoryTournamentRepository();
    await memRepo.save(playedRound1);
    let seq = 100;
    let utc = 1_700_400_000_000;
    const otherWindowService = new TournamentService({
      repository: memRepo,
      generateId: (prefix) => `${prefix}-other-${seq++}`,
      nowIso: () => new Date((utc += 1000)).toISOString(),
      nowUtcMs: () => (utc += 1000)
    });
    const advancedByOtherWindow = await otherWindowService.completeRoundAndAdvance(
      playedRound1.id,
      { expectedRoundNumber: 1 }
    );

    const repo = new TauriSqliteRepository();
    let seqLocal = 200;
    let utcLocal = 1_700_400_000_000;
    const svc = new TournamentService({
      repository: repo,
      generateId: (prefix) => `${prefix}-local-${seqLocal++}`,
      nowIso: () => new Date((utcLocal += 1000)).toISOString(),
      nowUtcMs: () => (utcLocal += 1000)
    });

    invokeMock
      .mockResolvedValueOnce(JSON.stringify(playedRound1)) // initial get_tournament
      .mockRejectedValueOnce('STORAGE_CONFLICT: Conflicto de concurrencia al guardar.') // save_tournament loses CAS race
      .mockResolvedValueOnce(JSON.stringify(advancedByOtherWindow)); // conflict recovery re-read

    const result = await svc.completeRoundAndAdvance(playedRound1.id, {
      expectedRoundNumber: 1
    });

    expect(result.currentRoundNumber).toBe(2);
    expect(result.rounds).toHaveLength(2);
    expect(result.rounds[1]!.matches).toEqual(advancedByOtherWindow.rounds[1]!.matches);
  });
});
