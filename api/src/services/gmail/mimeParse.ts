/**
 * Lightweight RFC 5322 / MIME parser for inbound replies fetched over IMAP.
 * Extracts subject, sender/recipient headers, plain text and HTML bodies without external deps.
 */
import { htmlToText } from "../../lib/template.js";
import { parseFromAddress } from "./mime.js";

export interface ParsedMimeEmail {
  subject: string;
  fromRaw: string;
  fromEmail: string;
  fromName: string | null;
  toEmail: string | null;
  messageIdHeader: string | null;
  inReplyTo: string | null;
  date: Date | null;
  bodyText: string | null;
  bodyHtml: string | null;
  snippet: string;
}

function decodeCharset(bytes: Uint8Array, charset: string): string {
  const norm = charset.trim().toLowerCase().replace(/^["']|["']$/g, "");
  const mapped = norm === "us-ascii" || norm === "ascii" ? "utf-8" : norm === "latin1" ? "iso-8859-1" : norm || "utf-8";
  try {
    return new TextDecoder(mapped).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function decodeQuotedPrintableBytes(input: string): Uint8Array {
  const cleaned = input.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]!;
    if (ch === "=" && /^[0-9a-fA-F]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      out.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      out.push(cleaned.charCodeAt(i) & 0xff);
    }
  }
  return new Uint8Array(out);
}

/** Decode RFC 2047 encoded words (=?UTF-8?B?...?= / =?UTF-8?Q?...?=). */
export function decodeRfc2047(value: string): string {
  // Collapse linear whitespace strictly between consecutive encoded words per RFC 2047 §6.2.
  const collapsed = value.replace(/(=\?[^?]+\?[bqBQ]\?[^?]*\?=)\s+(?==\?[^?]+\?[bqBQ]\?[^?]*\?=)/g, "$1");
  return collapsed.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (full, charset: string, enc: string, data: string) => {
    try {
      if (enc.toUpperCase() === "B") {
        return decodeCharset(Buffer.from(data, "base64"), charset);
      }
      const q = data.replace(/_/g, " ");
      return decodeCharset(decodeQuotedPrintableBytes(q), charset);
    } catch {
      return full;
    }
  });
}

/** Parse `"Dr. Ada" <ada@uni.edu>` into `{ name, email }`. */
export function parseAddressHeader(raw: string): { name: string | null; email: string } {
  const decoded = decodeRfc2047(raw).trim();
  const email = parseFromAddress(decoded);
  const angleIdx = decoded.indexOf("<");
  if (angleIdx > 0) {
    const name = decoded
      .slice(0, angleIdx)
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();
    return { name: name || null, email };
  }
  return { name: null, email };
}

function splitHeadersBody(raw: string): { headerBlock: string; bodyBlock: string } {
  const match = /\r?\n\r?\n/.exec(raw);
  if (!match) return { headerBlock: raw, bodyBlock: "" };
  return { headerBlock: raw.slice(0, match.index), bodyBlock: raw.slice(match.index + match[0].length) };
}

function parseHeaders(headerBlock: string): Map<string, string> {
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  const map = new Map<string, string>();
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (!map.has(key)) map.set(key, val);
  }
  return map;
}

function headerParam(headerVal: string, paramName: string): string | null {
  const re = new RegExp(`(?:^|;)\\s*${paramName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^;\\s]*))`, "i");
  const m = re.exec(headerVal);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : null;
}

function decodeBody(rawBody: string, transferEncoding: string | undefined, charset: string): string {
  const enc = (transferEncoding ?? "").trim().toLowerCase();
  if (enc === "base64") {
    const cleaned = rawBody.replace(/\s+/g, "");
    return decodeCharset(Buffer.from(cleaned, "base64"), charset);
  }
  if (enc === "quoted-printable") {
    return decodeCharset(decodeQuotedPrintableBytes(rawBody), charset);
  }
  // 7bit / 8bit / binary
  return decodeCharset(Buffer.from(rawBody, "latin1"), charset);
}

interface ExtractedBodies {
  text: string | null;
  html: string | null;
}

function extractEntity(rawEntity: string, depth = 0): ExtractedBodies {
  if (depth > 8) return { text: null, html: null };
  const { headerBlock, bodyBlock } = splitHeadersBody(rawEntity);
  const headers = parseHeaders(headerBlock);
  const ct = headers.get("content-type") ?? "text/plain; charset=utf-8";
  const mimeType = ct.split(";")[0]!.trim().toLowerCase();
  const disposition = (headers.get("content-disposition") ?? "").split(";")[0]!.trim().toLowerCase();
  if (disposition === "attachment") return { text: null, html: null };

  if (mimeType.startsWith("multipart/")) {
    const boundary = headerParam(ct, "boundary");
    if (!boundary) return { text: null, html: null };
    const delim = `--${boundary}`;
    const segments = bodyBlock.split(delim);
    let text: string | null = null;
    let html: string | null = null;
    for (let i = 1; i < segments.length; i++) {
      let part = segments[i]!;
      if (part.startsWith("--")) break; // closing --boundary--
      part = part.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
      if (!part) continue;
      const sub = extractEntity(part, depth + 1);
      if (!text && sub.text) text = sub.text;
      if (!html && sub.html) html = sub.html;
      if (text && html) break;
    }
    return { text, html };
  }

  const charset = headerParam(ct, "charset") ?? "utf-8";
  const cte = headers.get("content-transfer-encoding");
  if (mimeType === "text/plain" || mimeType === "") {
    const decoded = decodeBody(bodyBlock, cte, charset).trim();
    return { text: decoded || null, html: null };
  }
  if (mimeType === "text/html") {
    const decoded = decodeBody(bodyBlock, cte, charset).trim();
    return { text: null, html: decoded || null };
  }
  return { text: null, html: null };
}

export function buildSnippet(bodyText: string | null, bodyHtml: string | null, max = 240): string {
  const plain = bodyText?.trim() || (bodyHtml ? htmlToText(bodyHtml) : "");
  const collapsed = plain.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  return collapsed.length > max ? `${collapsed.slice(0, max - 1).trimEnd()}…` : collapsed;
}

export function parseMimeMessage(raw: string | Buffer): ParsedMimeEmail {
  const rawStr = typeof raw === "string" ? raw : raw.toString("latin1");
  const { headerBlock } = splitHeadersBody(rawStr);
  const headers = parseHeaders(headerBlock);

  const fromRaw = decodeRfc2047(headers.get("from") ?? "").trim();
  const parsedFrom = parseAddressHeader(fromRaw);
  const toRaw = headers.get("to") ?? "";
  const toEmail = parseFromAddress(toRaw) || null;
  const subject = decodeRfc2047(headers.get("subject") ?? "").trim() || "(no subject)";
  const messageIdHeader = headers.get("message-id")?.trim() || null;
  const inReplyTo = headers.get("in-reply-to")?.trim() || null;
  const dateRaw = headers.get("date");
  const parsedDate = dateRaw ? new Date(dateRaw) : null;
  const date = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

  const { text, html } = extractEntity(rawStr);
  const snippet = buildSnippet(text, html);

  return {
    subject,
    fromRaw: fromRaw || parsedFrom.email,
    fromEmail: parsedFrom.email,
    fromName: parsedFrom.name,
    toEmail,
    messageIdHeader,
    inReplyTo,
    date,
    bodyText: text,
    bodyHtml: html,
    snippet,
  };
}
