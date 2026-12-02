import { config } from '../config';
import { request, VoipMsApiError } from './client';
import type { CdrEntry, VoipMsResponse } from './types';
import type { NewCallLogEntry } from '../db/callLog.repo';
import { extractNumber, parseCdrDate } from './cdrParse';

interface CdrResponse extends VoipMsResponse {
  cdr?: CdrEntry[];
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD, voip.ms date param format
}

/**
 * Field shapes confirmed against the live API on 2026-12-02, e.g.
 *   { uniqueid: "4930554786", date: "2026-11-27 21:00:46",
 *     callerid: "\"TELUS\" <8333903721>", destination: "5878854210",
 *     account: "575931", disposition: "NO ANSWER", duration: "00:00:00",
 *     seconds: "0", description: "Inbound DID", ... }
 * getCDR refuses to run without at least one call-status flag, and answers
 * status "no_cdr" (not "success") for an empty range.
 */
export async function fetchCdr(from: Date, to: Date): Promise<NewCallLogEntry[]> {
  let res: CdrResponse;
  try {
    res = await request<CdrResponse>('getCDR', {
      date_from: formatDate(from),
      date_to: formatDate(to),
      timezone: '0', // dates come back in this offset; parsed as UTC below
      answered: '1',
      noanswer: '1',
      busy: '1',
      failed: '1',
    });
  } catch (err) {
    if (err instanceof VoipMsApiError && err.status === 'no_cdr') return [];
    throw err;
  }

  const rows = res.cdr ?? [];
  return rows.map((row) => toCallLogEntry(row));
}

export function toCallLogEntry(row: CdrEntry): NewCallLogEntry {
  const isInbound = row.destination === config.voipms.did || row.description === 'Inbound DID';
  const direction: 'inbound' | 'outbound' = isInbound ? 'inbound' : 'outbound';
  const otherNumber = extractNumber(direction === 'inbound' ? row.callerid : row.destination);
  const cdrId = row.uniqueid ? String(row.uniqueid) : `${row.date}-${row.callerid}-${row.destination}`;
  const seconds = Number(row.seconds);

  return {
    voipmsCdrId: cdrId,
    direction,
    otherNumber,
    startedAt: parseCdrDate(row.date),
    durationSeconds: Number.isFinite(seconds) ? seconds : null,
    disposition: row.disposition ?? null,
    wasAllowed: true, // actual check against the whitelist happens where this is inserted
    rawJson: JSON.stringify(row),
  };
}
