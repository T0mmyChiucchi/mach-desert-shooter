import type { BestRecords, IRecordStore } from '../../domain/ports/IRecordStore.ts';

const STORAGE_KEY = 'mach-desert-shooter:records:v1';

/**
 * Persists best wave reached and best score in browser localStorage safely.
 */
export class LocalStorageRecordStore implements IRecordStore {
  public loadBestRecords(): BestRecords {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return { bestWave: 1, bestScore: 0 };
      const parsed = JSON.parse(raw) as Partial<BestRecords>;
      return {
        bestWave:
          typeof parsed.bestWave === 'number' && Number.isFinite(parsed.bestWave)
            ? Math.max(1, Math.floor(parsed.bestWave))
            : 1,
        bestScore:
          typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore)
            ? Math.max(0, Math.floor(parsed.bestScore))
            : 0,
      };
    } catch {
      return { bestWave: 1, bestScore: 0 };
    }
  }

  public saveBestRecords(records: BestRecords): void {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          bestWave: Math.max(1, Math.floor(records.bestWave)),
          bestScore: Math.max(0, Math.floor(records.bestScore)),
        }),
      );
    } catch {
      // Ignore storage quota or private-mode access errors
    }
  }
}
