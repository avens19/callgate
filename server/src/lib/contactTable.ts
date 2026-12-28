export interface ContactRow {
  label: string | null;
  number: string;
  always_allowed: number;
}

// Mirrors formatNumber() in public/app.js so the CLI and the web UI agree.
export function formatPhoneNumber(n: string): string {
  const digits = n.replace(/[^0-9]/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return n;
}

/** Render contacts as a plain-text table with columns sized to their contents. */
export function formatContactTable(contacts: ContactRow[]): string {
  if (contacts.length === 0) return '(no contacts)';

  const headers = ['Name', 'Number', 'Always allowed'];
  const rows = contacts.map((c) => [
    c.label ?? '',
    formatPhoneNumber(c.number),
    c.always_allowed ? 'yes' : 'no',
  ]);

  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((cell, i) => cell.padEnd(widths[i])).join(' | ').trimEnd();
  const divider = widths.map((w) => '-'.repeat(w)).join('-+-');

  return [line(headers), divider, ...rows.map(line)].join('\n');
}
