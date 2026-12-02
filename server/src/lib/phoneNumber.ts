/**
 * North American numbers can be written with or without the leading 1
 * (4035551234 vs 14035551234). callgate stores one canonical form (10
 * digits). The HT801 dial plan (outgoing) accepts both forms; voip.ms
 * normalizes incoming caller ID to 10 digits itself, so its CallerID
 * Filtering rules and the call log use the canonical form only.
 */

export function digitsOnly(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

/** 14035551234 / +1 (403) 555-1234 -> 4035551234. Other lengths pass through. */
export function canonicalNumber(raw: string): string {
  const digits = digitsOnly(raw);
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

/** Every form a stored number can appear in: 10-digit numbers also match with a leading 1. */
export function numberVariants(raw: string): string[] {
  const canonical = canonicalNumber(raw);
  return canonical.length === 10 ? [canonical, `1${canonical}`] : [canonical];
}
