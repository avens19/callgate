import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// The frontend is plain JS that tsc never sees, so a syntax error in it
// ships silently and the whole UI stops loading. Catch that here.
test('public/app.js parses', () => {
  const file = path.resolve(__dirname, '../../src/public/app.js');
  assert.ok(fs.existsSync(file), `missing ${file}`);
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
});
