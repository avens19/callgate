import https from 'node:https';
import { config } from '../config';

/**
 * Reboots the HT801 through its own web API so it re-pulls provisioning
 * (it fetches config at boot; a SIP NOTIFY resync alone was confirmed on
 * 2026-12-02 NOT to make it re-fetch). Same calls the device's web UI makes:
 *   POST /cgi-bin/dologin  username, P2=base64(password) -> session_token + session cookie
 *   POST /cgi-bin/rs       session_token                 -> reboot
 * The device refuses while a call is up; that surfaces as an error and the
 * reconciler tries again on its next pass.
 *
 * TLS verification is off because the device only has a self-signed cert;
 * acceptable only because this talks to a fixed LAN IP.
 */
export async function triggerReboot(): Promise<void> {
  if (!config.ht801.requiresExplicitReboot) {
    return;
  }

  const login = await post('/cgi-bin/dologin', {
    username: config.ht801.adminUser,
    P2: Buffer.from(config.ht801.adminPassword, 'utf8').toString('base64'),
  });
  const loginBody = parseJson(login.body);
  const token = loginBody?.body?.session_token;
  if (loginBody?.response !== 'success' || typeof token !== 'string') {
    throw new Error(`HT801 login failed: ${describe(loginBody, login.body)}`);
  }

  const reboot = await post('/cgi-bin/rs', { session_token: token }, login.cookies);
  const rebootBody = parseJson(reboot.body);
  if (rebootBody?.response !== 'success') {
    throw new Error(`HT801 reboot refused: ${describe(rebootBody, reboot.body)}`);
  }
}

interface PostResult {
  body: string;
  cookies: string;
}

function post(path: string, form: Record<string, string>, cookies = ''): Promise<PostResult> {
  const payload = new URLSearchParams(form).toString();
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: config.ht801.ip,
        port: 443,
        path,
        method: 'POST',
        rejectUnauthorized: false,
        timeout: 15_000,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(payload),
          'X-Requested-With': 'XMLHttpRequest',
          ...(cookies ? { Cookie: cookies } : {}),
        },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          const setCookie = res.headers['set-cookie'] ?? [];
          resolve({ body, cookies: setCookie.map((c) => c.split(';')[0]).join('; ') });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error(`HT801 ${path} timed out`)));
    req.on('error', reject);
    req.end(payload);
  });
}

function parseJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function describe(parsed: any, raw: string): string {
  if (parsed?.body && typeof parsed.body === 'string') return parsed.body;
  return raw.slice(0, 120) || 'empty response';
}
