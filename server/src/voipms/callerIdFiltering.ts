import { config } from '../config';
import { request, VoipMsApiError } from './client';
import type { CallerIdFilteringEntry, VoipMsResponse } from './types';

// Shapes confirmed by round-tripping a test entry on 2026-12-02:
//   setCallerIDFiltering callerid, did, routing ("account:<subaccount>"),
//     failover_unreachable/busy/noanswer ("none:"), note -> { filtering: <id> }
//   getCallerIDFiltering -> { filtering: [{ filtering, callerid, did,
//     routing, failover_*, note }] }, or status "no_filter" when empty.
function routingTargetForSubaccount(): string {
  return `account:${config.voipms.subaccount}`;
}

interface ListResponse extends VoipMsResponse {
  filtering?: CallerIdFilteringEntry[];
}

export async function listFilters(): Promise<CallerIdFilteringEntry[]> {
  try {
    const res = await request<ListResponse>('getCallerIDFiltering');
    return res.filtering ?? [];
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
  const existingForUs = existing.filter(
    (e) => e.routing === routingTargetForSubaccount() && e.did === config.voipms.did
  );
  const existingNumbers = new Set(existingForUs.map((e) => e.callerid).filter(Boolean) as string[]);
  const desired = new Set(desiredNumbers);

  const toAdd = desiredNumbers.filter((n) => !existingNumbers.has(n));
  const toRemove = existingForUs.filter((e) => e.callerid && !desired.has(e.callerid));

  const result: SyncResult = { added: [], removed: [], failed: [] };

  for (const entry of toRemove) {
    try {
      await request('delCallerIDFiltering', { filtering: String(entry.filtering) });
      result.removed.push(entry.callerid!);
    } catch (err) {
      result.failed.push({ number: entry.callerid!, error: (err as Error).message });
    }
  }

  for (const number of toAdd) {
    try {
      await request('setCallerIDFiltering', {
        callerid: number,
        did: config.voipms.did,
        routing: routingTargetForSubaccount(),
        failover_unreachable: 'none:',
        failover_busy: 'none:',
        failover_noanswer: 'none:',
        note: 'callgate whitelist',
      });
      result.added.push(number);
    } catch (err) {
      result.failed.push({ number, error: (err as Error).message });
    }
  }

  return result;
}
