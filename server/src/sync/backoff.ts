const STEPS_MS = [60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000];
const CAP_MS = 15 * 60_000;

/** Delay before retry number `failures` (1-based): 1m, 2m, 5m, 10m, then 15m. */
export function nextRetryDelayMs(failures: number): number {
  if (failures < 1) return STEPS_MS[0];
  return STEPS_MS[failures - 1] ?? CAP_MS;
}
