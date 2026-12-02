import net from 'node:net';
import { config } from '../config';
import { DeviceStatus, getDeviceStatus, noteDeviceReachable } from './deviceStatus';

/**
 * Probes the HT801 by opening a TCP connection to its web UI port. Local and
 * fast, so it works even when voip.ms is down or slow.
 */

const PROBE_INTERVAL_MS = 60_000;
const PROBE_TIMEOUT_MS = 5_000;

export function probeDevice(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: config.ht801.ip, port: 443 });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(PROBE_TIMEOUT_MS, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

export async function checkDevice(): Promise<DeviceStatus> {
  noteDeviceReachable(await probeDevice());
  return getDeviceStatus();
}

export function startDeviceMonitor(): void {
  void checkDevice();
  setInterval(() => void checkDevice(), PROBE_INTERVAL_MS);
}

