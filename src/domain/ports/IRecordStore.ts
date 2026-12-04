export interface BestRecords {
  bestWave: number;
  bestScore: number;
}

/**
 * Pure domain port for persisting high score and highest wave cleared.
 */
export interface IRecordStore {
  loadBestRecords(): BestRecords;
  saveBestRecords(records: BestRecords): void;
}
