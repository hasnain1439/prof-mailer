/**
 * Bounce (non-delivery report) parsing. Only structured fields are trusted, so a bounce for a CC
 * address never marks the To address: the quoted original message in the bounce also lists it.
 *  - X-Failed-Recipients header (Gmail's own bounces when the receiving server rejects the address)
 *  - RFC 3464 delivery-status blocks: Final-Recipient / Original-Recipient with "Action: failed"
 *    ("Action: delayed" is a temporary delay, not a bounce).
 */

const ADDRESS = /[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const RECIPIENT_FIELD = /^(?:final|original)-recipient:\s*rfc822\s*;\s*<?([^\s<>;]+@[^\s<>;]+)>?/im;
const ACTION_FIELD = /^action:\s*([a-z]+)/im;
const FAILED_HEADER = /^x-failed-recipients:(.*)$/gim;

/** Lower-cased addresses that permanently failed according to this raw bounce message. */
export function failedRecipients(raw: string): string[] {
  // Unfold folded header lines so a header value is on one line.
  const text = raw.replace(/\r?\n[ \t]+/g, " ");
  const out = new Set<string>();

  const headerEnd = text.search(/\r?\n\r?\n/);
  const head = headerEnd >= 0 ? text.slice(0, headerEnd) : text;
  for (const m of head.matchAll(FAILED_HEADER)) {
    for (const a of m[1]!.match(ADDRESS) ?? []) out.add(a.toLowerCase());
  }

  for (const block of text.split(/\r?\n\r?\n/)) {
    const rcpt = RECIPIENT_FIELD.exec(block);
    if (!rcpt) continue;
    const action = ACTION_FIELD.exec(block)?.[1]?.toLowerCase();
    if (action === "failed") out.add(rcpt[1]!.toLowerCase());
  }
  return [...out];
}

export interface BounceMessage {
  date: Date;
  /** Addresses this bounce reports as permanently failed. */
  failed: string[];
}
