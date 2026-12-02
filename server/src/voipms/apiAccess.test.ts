import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getApiAccess, noteApiResult, notePublicIp, onFirstRejection, resetForTests } from './apiAccess';

beforeEach(() => resetForTests());

test('a successful gated call marks access ok and remembers the working IP', () => {
  notePublicIp('50.99.96.163');
  noteApiResult('getBalance', 'success');
  const s = getApiAccess();
  assert.equal(s.status, 'ok');
  assert.equal(s.lastOkIp, '50.99.96.163');
});

test('getIP succeeding does not count as proof the IP is whitelisted', () => {
  noteApiResult('getIP', 'success');
  assert.equal(getApiAccess().status, 'unknown');
});

test('ip_not_enabled flips to rejected and keeps the last working IP for comparison', () => {
  notePublicIp('50.99.96.163');
  noteApiResult('getBalance', 'success');
  noteApiResult('getCDR', 'ip_not_enabled');
  notePublicIp('50.99.1.2');
  const s = getApiAccess();
  assert.equal(s.status, 'ip_not_enabled');
  assert.equal(s.publicIp, '50.99.1.2');
  assert.equal(s.lastOkIp, '50.99.96.163');
});

test('checker seeing a new IP before its gated call still reports the old IP as last working', () => {
  notePublicIp('50.99.96.163');
  noteApiResult('getBalance', 'success');
  notePublicIp('50.99.1.2'); // getIP runs first in the check, status still "ok"
  noteApiResult('getBalance', 'ip_not_enabled');
  const s = getApiAccess();
  assert.equal(s.lastOkIp, '50.99.96.163');
  assert.equal(s.publicIp, '50.99.1.2');
});

test('rejection listener fires once per outage, not on every failed call', () => {
  let calls = 0;
  onFirstRejection(() => calls++);
  noteApiResult('getCDR', 'ip_not_enabled');
  noteApiResult('getCDR', 'ip_not_enabled');
  assert.equal(calls, 1);
  noteApiResult('getBalance', 'success');
  noteApiResult('getCDR', 'ip_not_enabled');
  assert.equal(calls, 2);
});

test('other API errors leave the access status alone', () => {
  noteApiResult('getBalance', 'success');
  noteApiResult('setCallerIDFiltering', 'invalid_did');
  assert.equal(getApiAccess().status, 'ok');
});
