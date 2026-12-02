/**
 * Whether the HT801 is reachable on the LAN (see deviceProbe.ts for how it
 * is checked). Lets the UI say "unplugged" instead of a generic sync error,
 * and keeps the reconciler from rebooting a device that isn't there.
 */

// The web UI comes up partway through boot, before the device has pulled its
// config. Rebooting it in that window would interrupt its own boot-time
// fetch, so only treat it as ready once it has been up this long.
export const SETTLE_MS = 2 * 60_000;

export type DeviceReachability = 'unknown' | 'online' | 'offline';

export interface DeviceStatus {
  status: DeviceReachability;
  /** When the current status began. */
  since: string | null;
  checkedAt: string | null;
}

let state: DeviceStatus = { status: 'unknown', since: null, checkedAt: null };

export function getDeviceStatus(): DeviceStatus {
  return { ...state };
}

export function noteDeviceReachable(reachable: boolean, now = new Date()): void {
  const status: DeviceReachability = reachable ? 'online' : 'offline';
  const iso = now.toISOString();
  state = { status, since: state.status === status ? state.since : iso, checkedAt: iso };
}

/**
 * Whether it is safe to reboot the device to apply a new dial plan right now.
 * 'unknown' (before the first probe) is allowed so a fresh callgate start
 * doesn't stall; the reboot itself fails harmlessly if the device is gone.
 */
export function isReadyForReboot(s: DeviceStatus, now = new Date()): boolean {
  if (s.status === 'offline') return false;
  if (s.status === 'unknown' || !s.since) return true;
  return now.getTime() - new Date(s.since).getTime() >= SETTLE_MS;
}

export function resetDeviceStatusForTests(): void {
  state = { status: 'unknown', since: null, checkedAt: null };
}
