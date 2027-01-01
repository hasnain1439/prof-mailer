/**
 * Does an email domain accept mail at all? Checked with DNS before importing, so an address at a
 * domain that doesn't exist or has no mail server is caught before it bounces. It cannot tell
 * whether a single mailbox exists (that only shows up as a bounce after sending).
 *
 * "Dead" only on a definite DNS answer: the domain doesn't exist, it publishes a null MX (RFC 7505),
 * or it has neither MX nor A/AAAA records. Timeouts and server errors are "unknown" and never block.
 */
import { promises as dns } from "node:dns";

const TIMEOUT_MS = 4000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_DOMAINS = 200;
const CONCURRENCY = 8;

const cache = new Map<string, { dead: boolean; at: number }>();

function withTimeout<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), TIMEOUT_MS);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

const codeOf = (err: unknown) => (err as { code?: string } | null)?.code ?? "";
/** Definite "no such records" answers; anything else (timeout, SERVFAIL, ...) is unknown. */
const NO_RECORDS = new Set(["ENODATA", "ENOTFOUND", "NXDOMAIN"]);

async function hasAddressRecord(domain: string): Promise<boolean | null> {
  for (const lookup of [dns.resolve4, dns.resolve6]) {
    try {
      if ((await withTimeout(lookup(domain))).length > 0) return true;
    } catch (err) {
      if (!NO_RECORDS.has(codeOf(err))) return null;
    }
  }
  return false;
}

/** true = accepts mail (or unknown), false = definitely can't receive email. */
export async function domainAcceptsMail(domain: string): Promise<boolean> {
  const d = domain.trim().toLowerCase();
  const hit = cache.get(d);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return !hit.dead;

  let dead: boolean | null = null;
  try {
    const mx = await withTimeout(dns.resolveMx(d));
    if (mx.length === 0) dead = (await hasAddressRecord(d)) === false;
    else dead = mx.every((r) => r.exchange === "" || r.exchange === "."); // null MX: "this domain takes no mail"
  } catch (err) {
    const code = codeOf(err);
    if (code === "ENOTFOUND" || code === "NXDOMAIN") dead = true;
    else if (code === "ENODATA") dead = (await hasAddressRecord(d)) === false; // no MX: mail goes to the A record
    else dead = null;
  }
  if (dead !== null) cache.set(d, { dead, at: Date.now() });
  return dead !== true;
}

/** Domains (lower-case) of these addresses that definitely can't receive email. */
export async function findDeadDomains(emails: Iterable<string>): Promise<Set<string>> {
  const domains = [
    ...new Set(
      [...emails]
        .map((e) => e.trim().toLowerCase().split("@")[1] ?? "")
        .filter((d) => d.includes(".")),
    ),
  ].slice(0, MAX_DOMAINS);
  const dead = new Set<string>();
  let next = 0;
  async function worker() {
    while (next < domains.length) {
      const d = domains[next++]!;
      if (!(await domainAcceptsMail(d))) dead.add(d);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, domains.length) }, worker));
  return dead;
}
