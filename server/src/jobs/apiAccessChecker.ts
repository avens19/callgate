import { request, VoipMsApiError } from '../voipms/client';
import { notePublicIp, onFirstRejection } from '../voipms/apiAccess';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
// voip.ms stalls non-whitelisted callers for 20-40s before answering
// ip_not_enabled, so a short timeout would never see the actual verdict.
const CHECK_TIMEOUT_MS = 60 * 1000;

let running = false;

async function checkOnce(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const ipRes = await request<{ status: string; ip?: string }>('getIP', {}, CHECK_TIMEOUT_MS);
    if (ipRes.ip) notePublicIp(ipRes.ip);
    // Any whitelist-gated method works; getBalance is read-only and cheap.
    // Its outcome is recorded by the client itself via noteApiResult.
    await request('getBalance', {}, CHECK_TIMEOUT_MS);
  } catch (err) {
    if (!(err instanceof VoipMsApiError && err.status === 'ip_not_enabled')) {
      console.error('voip.ms API access check failed:', (err as Error).message);
    }
  } finally {
    running = false;
  }
}

export function startApiAccessChecker(): void {
  onFirstRejection(() => {
    void checkOnce();
  });
  void checkOnce();
  setInterval(() => void checkOnce(), CHECK_INTERVAL_MS);
}
