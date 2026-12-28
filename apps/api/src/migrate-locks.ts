/** How long a migration may queue for a table. Everyone who uses the table waits behind it, so it is short. */
export const LOCK_WAIT_SECONDS = 5;
const TRIES = 12, PAUSE_MS = 5_000;

/** PostgreSQL's answer when a lock was not free in time (lock_not_available). */
const lockWasBusy = (error: unknown) => (error as { code?: string } | null)?.code === '55P03';

/**
 * Runs one migration, and again when a table was in use (a backup reading it, a long report).
 * `run` must undo itself when it fails: every try starts from the beginning.
 */
export async function whenFree(name: string, run: () => Promise<void>, pause = (ms: number) => new Promise<void>(done => { setTimeout(done, ms); })) {
  for (let attempt = 1; ; attempt++) {
    try { return await run(); }
    catch (error) {
      if (!lockWasBusy(error) || attempt === TRIES) throw error;
      process.stdout.write(`${name}: a table is in use, trying again (${attempt} of ${TRIES - 1})\n`);
      await pause(PAUSE_MS);
    }
  }
}
