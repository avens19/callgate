import { config } from '../config';
import * as allowedNumbers from '../db/allowedNumbers.repo';
import * as syncState from '../db/syncState.repo';
import * as schedule from '../schedule/schedule.repo';
import * as callerIdFiltering from '../voipms/callerIdFiltering';
import { computeEffectiveNumbers } from '../schedule/effectiveNumbers';
import { currentTimeInZone } from '../schedule/clock';
import { sendResyncNotify } from '../ht801/resync';
import { triggerReboot } from '../ht801/reboot';
import { getDeviceStatus, isReadyForReboot } from '../ht801/deviceStatus';
import { checkDevice } from '../ht801/deviceProbe';
import { nextRetryDelayMs } from './backoff';
import { dialPlanHash } from '../ht801/dialPlan';
import { canonicalNumber } from '../lib/phoneNumber';

/**
 * Background reconciler. The local database is the source of truth; this
 * makes voip.ms and the HT801 match it, and keeps retrying until they do.
 *
 * - The HT801 half is local (the device pulls its dial plan from this app),
 *   so it never waits on voip.ms.
 * - The voip.ms half is idempotent (diff remote rules against local, fix the
 *   difference), so it is safe to run as often as we like: after edits, on a
 *   timer to catch drift, on boot, and on a backoff after any failure.
 */

const RECONCILE_INTERVAL_MS = 15 * 60 * 1000;
const BOOT_DELAY_MS = 5_000;

export interface VoipmsSyncInfo {
  lastSuccessAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  nextRetryAt: string | null;
}

let debounceTimer: NodeJS.Timeout | null = null;
let retryTimer: NodeJS.Timeout | null = null;
let running: Promise<void> | null = null;
let rerunRequested = false;
let voipms: VoipmsSyncInfo = { lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null };

export function getVoipmsSyncInfo(): VoipmsSyncInfo {
  return { ...voipms };
}

/** Call after any add/edit/delete of allowed_numbers, or a schedule transition. */
export function requestSync(): void {
  syncState.setStatus('pending');
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void reconcile();
  }, config.sync.applyDebounceMs);
}

/** Bypasses the debounce wait; used by the "Sync now" button. */
export async function syncImmediately(): Promise<void> {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  await reconcile();
  if (voipms.lastError) throw new Error(voipms.lastError);
}

/** Single-flight: a request during a pass queues exactly one more pass. */
function reconcile(): Promise<void> {
  if (running) {
    rerunRequested = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        rerunRequested = false;
        await reconcileOnce();
      } while (rerunRequested);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function reconcileOnce(): Promise<void> {
  syncState.setStatus('applying');

  const allNumbers = allowedNumbers.listAll();
  const settings = schedule.get();
  const nowHHMM = currentTimeInZone(config.displayTimezone);
  const effectiveIncoming = computeEffectiveNumbers('incoming', settings, allNumbers, nowHHMM);
  const effectiveOutgoing = computeEffectiveNumbers('outgoing', settings, allNumbers, nowHHMM);

  // HT801 first: local, fast, and independent of voip.ms. Only nudge the
  // device when the outgoing set actually changed, since applying a new
  // dial plan restarts the phone line. If the device is unplugged, the
  // change waits: it pulls the current plan itself when it boots, and the
  // provisioning route marks it applied then, so no follow-up reboot.
  let ht801Error: string | null = null;
  let waitingForDevice = false;
  const newHash = dialPlanHash(effectiveOutgoing);
  if (newHash !== syncState.get().last_applied_numbers_hash) {
    if (!isReadyForReboot(getDeviceStatus())) {
      waitingForDevice = true;
    } else {
      try {
        await sendResyncNotify();
        await triggerReboot();
        syncState.markApplied(newHash);
      } catch (err) {
        // Distinguish "unplugged" (expected, just wait) from a real failure
        // such as a wrong admin password.
        const device = await checkDevice();
        if (device.status === 'offline') waitingForDevice = true;
        else ht801Error = `HT801: ${(err as Error).message}`;
      }
    }
  }

  let voipmsError: string | null = null;
  try {
    // voip.ms normalizes North American caller ID to 10 digits (NPANXXXXXX)
    // before matching filters, so one canonical rule per number covers
    // callers presenting with or without the leading 1.
    const incomingNumbers = [...new Set(effectiveIncoming.map(canonicalNumber))];
    const result = await callerIdFiltering.syncFilters(incomingNumbers);
    if (result.failed.length > 0) {
      throw new Error(result.failed.map((f) => `${f.number}: ${f.error}`).join('; '));
    }
    voipms = { lastSuccessAt: new Date().toISOString(), lastError: null, consecutiveFailures: 0, nextRetryAt: null };
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  } catch (err) {
    voipmsError = `voip.ms: ${(err as Error).message}`;
    scheduleRetry(voipmsError);
  }

  const errors = [ht801Error, voipmsError].filter(Boolean) as string[];
  if (errors.length) syncState.setStatus('error', errors.join(' | '));
  else if (waitingForDevice) syncState.setStatus('waiting_for_device');
  else syncState.setStatus('idle');
}

/**
 * Called when the HT801 itself downloads its config. Whatever it just got is
 * what it will run (it applies config on fetch), so record that as applied
 * and re-run a pass to clear any "waiting for device" status.
 */
export function noteDeviceFetchedConfig(servedHash: string): void {
  if (servedHash === syncState.get().last_applied_numbers_hash) return;
  syncState.markApplied(servedHash);
  void reconcile();
}

function scheduleRetry(error: string): void {
  const failures = voipms.consecutiveFailures + 1;
  const delay = nextRetryDelayMs(failures);
  voipms = {
    ...voipms,
    lastError: error,
    consecutiveFailures: failures,
    nextRetryAt: new Date(Date.now() + delay).toISOString(),
  };
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void reconcile();
  }, delay);
}

/** Called once at startup: reconcile now, then periodically forever. */
export function startReconciler(): void {
  setTimeout(() => void reconcile(), BOOT_DELAY_MS);
  setInterval(() => void reconcile(), RECONCILE_INTERVAL_MS);
}
