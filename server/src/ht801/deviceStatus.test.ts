import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getDeviceStatus, isReadyForReboot, noteDeviceReachable, resetDeviceStatusForTests, SETTLE_MS } from './deviceStatus';

beforeEach(() => resetDeviceStatusForTests());

test('since only moves when the status actually changes', () => {
  const t0 = new Date('2026-12-02T10:00:00Z');
  const t1 = new Date('2026-12-02T10:01:00Z');
  noteDeviceReachable(false, t0);
  noteDeviceReachable(false, t1);
  assert.equal(getDeviceStatus().since, t0.toISOString());
  assert.equal(getDeviceStatus().checkedAt, t1.toISOString());
  noteDeviceReachable(true, t1);
  assert.equal(getDeviceStatus().status, 'online');
  assert.equal(getDeviceStatus().since, t1.toISOString());
});

test('never reboots an offline device', () => {
  noteDeviceReachable(false, new Date('2026-12-02T10:00:00Z'));
  assert.equal(isReadyForReboot(getDeviceStatus(), new Date('2026-12-03T10:00:00Z')), false);
});

test('waits for a device that just came back to finish booting', () => {
  const back = new Date('2026-12-02T10:00:00Z');
  noteDeviceReachable(true, back);
  const s = getDeviceStatus();
  assert.equal(isReadyForReboot(s, new Date(back.getTime() + 30_000)), false);
  assert.equal(isReadyForReboot(s, new Date(back.getTime() + SETTLE_MS)), true);
});

test('allows a reboot before the first probe has run', () => {
  assert.equal(isReadyForReboot(getDeviceStatus()), true);
});
