import { config } from '../config';
import { request, VoipMsApiError } from './client';
import type { CallerIdFilteringEntry, VoipMsResponse } from './types';

// "account:<id>" matches the routing syntax getDIDsInfo returns for the DID
// itself (e.g. "account:575931"). The filter entry field names are still
// unconfirmed: round-trip a test entry before relying on this (README step 2).
function routingTargetForSubaccount(): string {
  return `account:${config.voipms.subaccount}`;
}

interface ListResponse extends VoipMsResponse {
  callerid_filtering?: CallerIdFilteringEntry[];
}

export async function listFilters(): Promise<CallerIdFilteringEntry[]> {
  try {
    const res = await request<ListResponse>('getCallerIDFiltering');
    return res.callerid_filtering ?? [];
  } catch (err) {
    // voip.ms answers "no_filter" rather than an empty success when the
    // account has no CallerID Filtering entries at all.
    if (err instanceof VoipMsApiError && err.status === 'no_filter') return [];
    throw err;
  }
}

export interface SyncResult {
  added: string[];
  removed: string[];
  failed: Array<{ number: string; error: string }>;
}

/**
 * Makes the set of CallerID Filtering entries routed to our subaccount match
 * `desiredNumbers` exactly, leaving unrelated entries (if any pre-existed on
 * the account for other reasons) untouched.
 */
export async function syncFilters(desiredNumbers: string[]): Promise<SyncResult> {
  const existing = await listFilters();
  const existingForUs = existing.filter((e) => e.routing === routingTargetForSubaccount());
  const existingNumbers = new Set(existingForUs.map((e) => e.filter).filter(Boolean) as string[]);
  const desired = new Set(desiredNumbers);

  const toAdd = desiredNumbers.filter((n) => !existingNumbers.has(n));
  const toRemove = existingForUs.filter((e) => e.filter && !desired.has(e.filter));

  const result: SyncResult = { added: [], removed: [], failed: [] };

  for (const entry of toRemove) {
    try {
      await request('delCallerIDFiltering', { filtering: String(entry.filtering) });
      result.removed.push(entry.filter!);
    } catch (err) {
      result.failed.push({ number: entry.filter!, error: (err as Error).message });
    }
  }

  for (const number of toAdd) {
    try {
      await request('setCallerIDFiltering', {
        filter: number,
        routing: routingTargetForSubaccount(),
        description: 'callgate whitelist',
      });
      result.added.push(number);
    } catch (err) {
      result.failed.push({ number, error: (err as Error).message });
    }
  }

  return result;
}
