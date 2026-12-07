import type {
  SaveTournamentOptions,
  TournamentRecord,
  TournamentRepository
} from '../application/ports/tournament-repository.js';
import { StorageConflictError } from './browser-local-repository.js';

function cloneRecord(record: TournamentRecord): TournamentRecord {
  return structuredClone(record);
}

export class InMemoryTournamentRepository implements TournamentRepository {
  private readonly records = new Map<string, TournamentRecord>();

  public async save(record: TournamentRecord, options?: SaveTournamentOptions): Promise<void> {
    const existing = this.records.get(record.id);
    if (
      options?.expectedUpdatedAt !== undefined &&
      (!existing || existing.updatedAt !== options.expectedUpdatedAt)
    ) {
      throw new StorageConflictError(
        `Conflicto de concurrencia: "${record.name}" fue actualizado simultáneamente.`
      );
    }
    this.records.set(record.id, cloneRecord(record));
  }

  public async getById(id: string): Promise<TournamentRecord | null> {
    const found = this.records.get(id);
    return found ? cloneRecord(found) : null;
  }

  public async list(): Promise<TournamentRecord[]> {
    return [...this.records.values()]
      .map(cloneRecord)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async delete(id: string): Promise<void> {
    this.records.delete(id);
  }
}
