/**
 * QUARK link codes are 8 characters but the QUARK app shows them as "ABCD-EFGH" (9 characters).
 * Cleaning pasted or typed text here keeps a pasted code intact: upper-case, drop everything that is
 * not a letter or digit, keep the first 8. QUARK itself validates the alphabet, so look-alike
 * characters (O/0, I/1) are not rewritten.
 */
export const QUARK_CODE_LENGTH = 8;

export function cleanQuarkCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, QUARK_CODE_LENGTH);
}

/**
 * One sentence about the reward waiting period. `holdHours` comes from the QUARK campaign (set by
 * QUARK admin). Without a trustworthy number no number is shown. The claim window is never quoted
 * because the QUARK API does not return it.
 */
export function describeHold(holdHours: number | null): string {
  if (holdHours === null || !Number.isFinite(holdHours) || holdHours < 0) {
    return 'Rewards unlock after a waiting period once you reach a level.';
  }
  if (holdHours === 0) return 'Rewards unlock as soon as you reach a level.';
  const h = Math.round(holdHours);
  if (h >= 48 && h % 24 === 0) return `Rewards unlock ${h / 24} days after you reach a level.`;
  return `Rewards unlock ${h} ${h === 1 ? 'hour' : 'hours'} after you reach a level.`;
}

export const CLAIM_WINDOW_NOTE =
  'Claim your rewards in the QUARK app before the claim window ends. The QUARK app shows the exact date.';
