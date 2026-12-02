/** `"TELUS" <8333903721>` -> `8333903721`; a bare number passes through. */
export function extractNumber(raw: unknown): string {
  const s = String(raw ?? '');
  const angled = s.match(/<([^>]*)>/);
  return (angled ? angled[1] : s).replace(/[^0-9+*#]/g, '');
}

/** voip.ms "YYYY-MM-DD HH:MM:SS" in the requested offset (UTC) -> ISO. */
export function parseCdrDate(raw: unknown): string {
  const s = String(raw ?? '');
  const m = s.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/);
  const d = m ? new Date(`${m[1]}T${m[2]}Z`) : new Date(s);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
