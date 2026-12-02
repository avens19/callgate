/**
 * Whether voip.ms is accepting API calls from this server, so the UI can
 * warn when the homelab's public IP changes and drops off voip.ms's API
 * whitelist (every API call then fails with `ip_not_enabled`).
 *
 * In-memory on purpose: the checker re-establishes it within seconds of
 * boot, and every real API call keeps it current in between.
 */

export type ApiAccessStatus = 'unknown' | 'ok' | 'ip_not_enabled';

export interface ApiAccessState {
  status: ApiAccessStatus;
  /** This server's public IP as voip.ms sees it, from the last getIP. */
  publicIp: string | null;
  /** The public IP at the last moment API calls were known to work. */
  lastOkIp: string | null;
  /** When the current status began (ISO). */
  since: string | null;
  checkedAt: string | null;
}

// getIP answers even from a non-whitelisted IP, so its success says nothing
// about whether the whitelist still includes us.
const METHODS_NOT_PROVING_ACCESS = new Set(['getIP']);

let state: ApiAccessState = initialState();
let rejectionListener: (() => void) | null = null;

function initialState(): ApiAccessState {
  return { status: 'unknown', publicIp: null, lastOkIp: null, since: null, checkedAt: null };
}

function setStatus(status: ApiAccessStatus): void {
  if (state.status !== status) {
    state = { ...state, status, since: new Date().toISOString() };
  }
}

export function getApiAccess(): ApiAccessState {
  return { ...state };
}

/** Called by the API client after every voip.ms response. */
export function noteApiResult(method: string, responseStatus: string): void {
  if (responseStatus === 'ip_not_enabled') {
    const wasRejected = state.status === 'ip_not_enabled';
    setStatus('ip_not_enabled');
    if (!wasRejected) rejectionListener?.();
    return;
  }
  if (responseStatus === 'success' && !METHODS_NOT_PROVING_ACCESS.has(method)) {
    setStatus('ok');
    if (state.publicIp) state = { ...state, lastOkIp: state.publicIp };
  }
}

export function notePublicIp(ip: string): void {
  // Deliberately does not touch lastOkIp: a new IP is only "ok" once a
  // whitelist-gated call succeeds from it (see noteApiResult).
  state = { ...state, publicIp: ip, checkedAt: new Date().toISOString() };
}

/** Lets the checker refresh the public IP as soon as a rejection is seen. */
export function onFirstRejection(listener: () => void): void {
  rejectionListener = listener;
}

export function resetForTests(): void {
  state = initialState();
  rejectionListener = null;
}
