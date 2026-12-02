/**
 * North American numbers can be written with or without the leading 1
 * (4035551234 vs 14035551234). callgate stores one canonical form (10
 * digits) and matches both forms wherever a number is compared: the HT801
 * dial plan (outgoing), voip.ms CallerID Filtering (incoming) and the call
 * log's "Allowed?" check.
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
