import test from 'node:test';
import assert from 'node:assert/strict';
import { formatContactTable } from './contactTable';

test('pads columns to the widest cell', () => {
  const table = formatContactTable([
    { label: 'Grandma', number: '5145551234', always_allowed: 1 },
    { label: null, number: '15145559876', always_allowed: 0 },
  ]);
  assert.equal(
    table,
    [
      'Name    | Number            | Always allowed',
      '--------+-------------------+---------------',
      'Grandma | (514) 555-1234    | yes',
      '        | +1 (514) 555-9876 | no',
    ].join('\n')
  );
});

test('empty list', () => {
  assert.equal(formatContactTable([]), '(no contacts)');
});
