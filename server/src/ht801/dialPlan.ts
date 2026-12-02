import { numberVariants } from '../lib/phoneNumber';
import { hashNumbers } from '../lib/hashNumbers';

// Hardcoded, never DB-sourced, never user-editable: a kids' phone must
// always be able to dial 911 regardless of what's in the editable list.
export const EMERGENCY_NUMBER = '911';


/**
 * Builds the HT801 FXS "Dial Plan" string: an exact-match whitelist of the
 * given numbers, each with and without a leading 1, plus the emergency
 * number, e.g. "{5551234567 | 15551234567 | 911}".
 */
export function buildDialPlan(allowedNumbers: string[]): string {
  const normalized = allowedNumbers.flatMap(numberVariants).filter(Boolean);
  const entries = [...new Set([...normalized, EMERGENCY_NUMBER])];
  return `{${entries.join(' | ')}}`;
}

/**
 * Fingerprint of the dial plan as the device would receive it. Hashing the
 * rendered plan (not just the numbers) means a change in how numbers are
 * rendered also counts as a change that needs applying.
 */
export function dialPlanHash(allowedNumbers: string[]): string {
  return hashNumbers([buildDialPlan(allowedNumbers)]);
}
