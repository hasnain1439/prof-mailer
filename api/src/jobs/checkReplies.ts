import { getAppState, setAppState } from "../lib/appState.js";
import { env } from "../lib/env.js";
import { prisma } from "../lib/prisma.js";
import { getSettings } from "../lib/settings.js";
import { renderTemplate } from "../lib/template.js";
import { createThreadReader, isGmailConnected, type ThreadReader } from "../services/gmail/mailer.js";
import { parseFromAddress } from "../services/gmail/mime.js";
import { buildSnippet, parseAddressHeader } from "../services/gmail/mimeParse.js";
import { sendBounceNoticeEmail, sendReplyNoticeEmail, type BounceNotice, type ReplyNotice } from "../services/mail/system.js";
import { DAY_MS, followUpSubject, safeErrorMessage } from "./util.js";
import type { SenderProfile } from "../lib/template.js";
import { loadSenderProfile } from "../services/core/sender.js";

export interface CheckRepliesResult {
  threadsChecked: number;
  repliesFound: number;
  newRepliesSaved: number;
  followUpsCreated: number;
  followUpsCancelled: number;
  bouncesFound: number;
}

const LAST_CHECK_KEY = "lastReplyCheckAt";

let running = false;
const loggedNotConnected = new Set<string>();

/** Cancel SCHEDULED follow-ups for contacts who replied or were marked INTERESTED/INTERVIEW/DECLINED (all users). */
async function cancelFollowUpsForStoppedProfessors(): Promise<number> {
  const r = await prisma.email.updateMany({
    where: {
      status: "SCHEDULED",
      followUpNo: { gt: 0 },
      professor: { status: { in: ["REPLIED", "INTERESTED", "INTERVIEW", "DECLINED", "BOUNCED"] } },
    },
    data: { status: "CANCELLED" },
  });
  return r.count;
}

// Automatic senders that can land in a thread (bounces, delivery reports): never a reply.
const SYSTEM_SENDER = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?)([+.@-]|$)/i;

/**
 * The contact's reply in a thread: a message after our first send from anyone but the user.
 * Contacts often answer from another address than the one we wrote to (a personal Gmail, a
 * different domain or a colleague), so the sender does not have to match the contact's email;
 * an exact match is still preferred.
 */
export function findReply<M extends { from: string; date: Date }>(
  messages: M[],
  contactEmail: string,
  ownAddresses: ReadonlySet<string>,
  firstSentAt: Date,
): M | undefined {
  const contact = contactEmail.trim().toLowerCase();
  const candidates = messages.filter((m) => {
    const from = parseFromAddress(m.from);
    return from !== "" && !ownAddresses.has(from) && !SYSTEM_SENDER.test(from) && m.date.getTime() > firstSentAt.getTime();
  });
  return candidates.find((m) => parseFromAddress(m.from) === contact) ?? candidates[0];
}

/** How far back bounce reports are searched (older sends are assumed delivered). */
const BOUNCE_LOOKBACK_MS = 30 * DAY_MS;
/** Bounces dated a little before the send (clock differences) still count. */
const BOUNCE_CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Marks contacts whose address bounced: status BOUNCED, scheduled emails cancelled, the sent email
 * gets the reason. Only contacts still at SENT are considered (a reply or a manual status wins).
 */
async function checkBouncesForUser(userId: string, reader: ThreadReader, now: Date): Promise<BounceNotice[]> {
  const contacts = await prisma.professor.findMany({
    where: { userId, status: "SENT" },
    select: {
      id: true,
      email: true,
      name: true,
      university: true,
      kind: true,
      emails: { where: { status: "SENT" }, select: { sentAt: true }, orderBy: { sentAt: "asc" }, take: 1 },
    },
  });
  const byEmail = new Map<string, (typeof contacts)[number] & { firstSentAt: Date }>();
  let earliest = now.getTime();
  for (const c of contacts) {
    const firstSentAt = c.emails[0]?.sentAt;
    if (!firstSentAt) continue;
    byEmail.set(c.email.trim().toLowerCase(), { ...c, firstSentAt });
    earliest = Math.min(earliest, firstSentAt.getTime());
  }
  if (byEmail.size === 0) return [];

  const since = new Date(Math.max(earliest - BOUNCE_CLOCK_SKEW_MS, now.getTime() - BOUNCE_LOOKBACK_MS));
  const bounces = await reader.getBounces(since);
  const notices: BounceNotice[] = [];
  const done = new Set<string>();
  for (const b of bounces) {
    for (const address of b.failed) {
      const c = byEmail.get(address);
      if (!c || done.has(c.id)) continue;
      if (b.date.getTime() < c.firstSentAt.getTime() - BOUNCE_CLOCK_SKEW_MS) continue;
      done.add(c.id);
      const [marked] = await prisma.$transaction([
        prisma.professor.updateMany({ where: { id: c.id, userId, status: "SENT" }, data: { status: "BOUNCED" } }),
        prisma.email.updateMany({
          where: { userId, professorId: c.id, status: "SCHEDULED" },
          data: { status: "CANCELLED", error: "Address bounced" },
        }),
        prisma.email.updateMany({
          where: { userId, professorId: c.id, status: "SENT", error: null },
          data: { error: "Bounced: this address could not receive the email" },
        }),
      ]);
      if (marked.count > 0) {
        notices.push({ contactId: c.id, kind: c.kind, name: c.name, org: c.university, email: c.email });
      }
    }
  }
  return notices;
}

/** First existing template among the preferred ids, else any follow-up template. */
async function pickFollowUpTemplate(userId: string, preferredIds: (string | null)[]) {
  for (const id of preferredIds) {
    if (!id) continue;
    const t = await prisma.template.findFirst({ where: { id, userId } });
    if (t) return t;
  }
  return prisma.template.findFirst({ where: { userId, isFollowUp: true }, orderBy: { name: "asc" } });
}

/** Save inbound reply message(s) for a thread into the Reply table, skipping duplicates. */
async function saveThreadReplies(
  userId: string,
  reader: ThreadReader,
  threadId: string,
  professor: { id: string; email: string; name: string },
  head: { id: string; subject: string },
  ownAddresses: ReadonlySet<string>,
  firstSentAt: Date,
  fallbackReply?: { from: string; date: Date; messageIdHeader?: string },
): Promise<number> {
  let details = await reader.getInboundReplies(threadId, professor.email, ownAddresses, firstSentAt).catch(() => []);
  if (details.length === 0 && fallbackReply) {
    const parsedFrom = parseAddressHeader(fallbackReply.from);
    const fromEmail = parsedFrom.email || parseFromAddress(fallbackReply.from);
    if (fromEmail) {
      details = [
        {
          fromRaw: fallbackReply.from,
          fromEmail,
          fromName: parsedFrom.name,
          toEmail: null,
          subject: followUpSubject(head.subject),
          snippet: buildSnippet(null, null),
          bodyText: null,
          bodyHtml: null,
          date: fallbackReply.date,
          messageIdHeader: fallbackReply.messageIdHeader ?? null,
          inReplyTo: null,
        },
      ];
    }
  }
  if (details.length === 0) return 0;

  let saved = 0;
  for (const d of details) {
    if (d.messageIdHeader) {
      const exists = await prisma.reply.findUnique({
        where: { userId_messageIdHeader: { userId, messageIdHeader: d.messageIdHeader } },
        select: { id: true },
      });
      if (exists) continue;
    } else {
      const exists = await prisma.reply.findFirst({
        where: { userId, professorId: professor.id, fromEmail: d.fromEmail, receivedAt: d.date },
        select: { id: true },
      });
      if (exists) continue;
    }
    try {
      await prisma.reply.create({
        data: {
          userId,
          professorId: professor.id,
          emailId: head.id,
          gmailThreadId: threadId,
          messageIdHeader: d.messageIdHeader,
          inReplyTo: d.inReplyTo,
          fromEmail: d.fromEmail,
          fromName: d.fromName,
          fromRaw: d.fromRaw,
          toEmail: d.toEmail,
          subject: d.subject,
          snippet: d.snippet,
          bodyText: d.bodyText,
          bodyHtml: d.bodyHtml,
          receivedAt: d.date,
        },
      });
      saved++;
    } catch (err) {
      // Concurrent insert of the same (userId, messageIdHeader): safe to skip.
      if ((err as { code?: string }).code !== "P2002") throw err;
    }
  }
  return saved;
}

async function checkRepliesForUser(
  userId: string,
  now: Date,
  result: CheckRepliesResult,
  opts: { syncExistingReplied?: boolean } = {},
): Promise<void> {
  if (!env.DRY_RUN && !(await isGmailConnected(userId))) {
    if (!loggedNotConnected.has(userId)) {
      console.warn(`[check-replies] user ${userId}: Gmail is not connected; skipping reply checks`);
      loggedNotConnected.add(userId);
    }
    return;
  }
  loggedNotConnected.delete(userId);

  const settings = await getSettings(userId);
  // The user's own addresses: their messages in a thread are not replies.
  const account = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, gmailAccount: { select: { email: true } } },
  });
  const ownAddresses = new Set(
    [account?.email, account?.gmailAccount?.email].filter((a): a is string => !!a).map((a) => a.trim().toLowerCase()),
  );
  const sent = await prisma.email.findMany({
    where: {
      userId,
      status: "SENT",
      gmailThreadId: { not: null },
      professor: { status: { notIn: ["BOUNCED", "DECLINED"] } },
    },
    orderBy: { sentAt: "asc" },
    include: { professor: true },
  });

  const threads = new Map<string, typeof sent>();
  for (const e of sent) {
    const key = e.gmailThreadId!;
    const list = threads.get(key);
    if (list) list.push(e);
    else threads.set(key, [e]);
  }

  // Follow-up template per contact kind (companies prefer companyFollowUpTemplateId), resolved lazily.
  const templates = new Map<string, Awaited<ReturnType<typeof pickFollowUpTemplate>>>();
  let loggedNoTemplate = false;
  // One reader per user (one Gmail client / IMAP connection), opened lazily and closed after the loop.
  let reader: ThreadReader | null = null;
  // Replies found in this run, emailed to the user once at the end.
  const notices: ReplyNotice[] = [];
  // Sender profile for follow-up templates, loaded on first use.
  let sender: SenderProfile | undefined;
  // Contacts found bounced in this run: no reply check or follow-up for them.
  let bounced: BounceNotice[] = [];

  // Existing replied threads with 0 saved Reply rows (backfill) or recent replies (multi-turn sync).
  let existingReplyCounts: Map<string, number> | null = null;
  if (opts.syncExistingReplied && threads.size > 0) {
    const counts = await prisma.reply.groupBy({
      by: ["gmailThreadId"],
      where: { userId, gmailThreadId: { not: null } },
      _count: { _all: true },
    });
    existingReplyCounts = new Map(counts.filter((c) => c.gmailThreadId).map((c) => [c.gmailThreadId!, c._count._all]));
  }

  try {
    if (threads.size > 0) {
      try {
        reader ??= await createThreadReader(userId);
        bounced = await checkBouncesForUser(userId, reader, now);
        result.bouncesFound += bounced.length;
      } catch (err) {
        console.error(`[check-replies] user ${userId} bounce check failed: ${safeErrorMessage(err)}`);
      }
    }
    const bouncedIds = new Set(bounced.map((b) => b.contactId));

    for (const [threadId, emails] of threads) {
      const alreadyReplied = emails.some((e) => e.repliedAt);
      const head = emails[emails.length - 1]!; // latest SENT (ordered by sentAt asc)
      const root = emails.find((e) => e.followUpNo === 0) ?? emails[0]!;
      const professor = head.professor;
      const firstSentAt = emails[0]!.sentAt ?? head.sentAt ?? now;

      if (alreadyReplied) {
        if (opts.syncExistingReplied) {
          const savedCount = existingReplyCounts?.get(threadId) ?? 0;
          const recentReply = emails.some((e) => e.repliedAt && now.getTime() - e.repliedAt.getTime() <= 30 * DAY_MS);
          if (savedCount === 0 || recentReply) {
            try {
              reader ??= await createThreadReader(userId);
              const added = await saveThreadReplies(userId, reader, threadId, professor, head, ownAddresses, firstSentAt);
              result.newRepliesSaved += added;
            } catch (err) {
              console.error(`[check-replies] user ${userId} sync thread ${threadId} failed: ${safeErrorMessage(err)}`);
            }
          }
        }
        continue;
      }
      if (bouncedIds.has(emails[0]!.professorId)) continue;
      try {
        result.threadsChecked++;
        reader ??= await createThreadReader(userId);
        const messages = await reader.getThreadMessages(threadId);
        // In the thread from anyone but the user; else a new email (not a Reply) from the contact's address.
        const reply =
          findReply(messages, professor.email, ownAddresses, firstSentAt) ??
          findReply(await reader.getMessagesFrom(professor.email, firstSentAt), professor.email, ownAddresses, firstSentAt);

        if (reply) {
          result.repliesFound++;
          await prisma.$transaction([
            prisma.email.updateMany({
              where: { userId, gmailThreadId: threadId, status: "SENT", repliedAt: null },
              data: { repliedAt: reply.date },
            }),
            prisma.professor.updateMany({
              where: { id: professor.id, userId, status: { notIn: ["INTERESTED", "INTERVIEW", "DECLINED", "BOUNCED"] } },
              data: { status: "REPLIED" },
            }),
          ]);
          const c = await prisma.email.updateMany({
            where: { userId, professorId: professor.id, status: "SCHEDULED", followUpNo: { gt: 0 } },
            data: { status: "CANCELLED", error: "Contact already replied" },
          });
          result.followUpsCancelled += c.count;
          result.newRepliesSaved += await saveThreadReplies(
            userId,
            reader,
            threadId,
            professor,
            head,
            ownAddresses,
            firstSentAt,
            reply,
          );
          notices.push({
            contactId: professor.id,
            kind: professor.kind,
            name: professor.name,
            org: professor.university,
            subject: root.subject,
          });
          continue;
        }

        // No reply: maybe schedule a follow-up.
        if (professor.status !== "SENT") continue;
        if (!head.sentAt || now.getTime() - head.sentAt.getTime() < settings.followUpAfterDays * DAY_MS) continue;
        if (head.followUpNo >= settings.maxFollowUps) continue;
        // Any existing child of the head (SCHEDULED/SENDING, or FAILED/CANCELLED by the user) blocks a new one.
        const existing = await prisma.email.count({ where: { parentId: head.id } });
        if (existing > 0) continue;

        let template = templates.get(professor.kind);
        if (template === undefined) {
          const preferred =
            professor.kind === "COMPANY"
              ? [settings.companyFollowUpTemplateId, settings.followUpTemplateId]
              : [settings.followUpTemplateId];
          template = await pickFollowUpTemplate(userId, preferred);
          templates.set(professor.kind, template);
        }
        if (!template) {
          if (!loggedNoTemplate) {
            console.warn(`[check-replies] user ${userId}: follow-up due but no follow-up template exists; skipping`);
          }
          loggedNoTemplate = true;
          continue;
        }
        const body = renderTemplate(
          template.body,
          {
            name: professor.name,
            university: professor.university,
            role: professor.role,
            jobUrl: professor.jobUrl,
            researchFocus: professor.researchFocus,
            whyFits: professor.whyFits,
            sender: (sender ??= await loadSenderProfile(userId)),
          },
          { html: template.isHtml },
        );
        await prisma.email.create({
          data: {
            userId,
            professorId: professor.id,
            templateId: template.id,
            subject: followUpSubject(root.subject),
            body,
            isHtml: template.isHtml,
            attachCv: template.attachCv,
            // Same people copied as on the first email; documents stay with the first email.
            cc: root.cc,
            bcc: root.bcc,
            status: "SCHEDULED",
            scheduledAt: now,
            followUpNo: head.followUpNo + 1,
            parentId: head.id,
            gmailThreadId: threadId,
          },
        });
        result.followUpsCreated++;
      } catch (err) {
        console.error(`[check-replies] user ${userId} thread ${threadId} failed: ${safeErrorMessage(err)}`);
      }
    }
  } finally {
    if (reader) await (reader as ThreadReader).close().catch(() => undefined);
  }

  if (notices.length > 0 || bounced.length > 0) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (user && notices.length > 0) await sendReplyNoticeEmail(user.email, notices);
    if (user && bounced.length > 0) await sendBounceNoticeEmail(user.email, bounced);
  }
}

/** On-demand reply sync for one user (called from the Replies Inbox "Check replies" button). */
export async function syncRepliesForUser(userId: string, now: Date = new Date()): Promise<CheckRepliesResult> {
  const result: CheckRepliesResult = {
    threadsChecked: 0,
    repliesFound: 0,
    newRepliesSaved: 0,
    followUpsCreated: 0,
    followUpsCancelled: 0,
    bouncesFound: 0,
  };
  await checkRepliesForUser(userId, now, result, { syncExistingReplied: true });
  return result;
}

export async function runCheckReplies(now: Date = new Date()): Promise<CheckRepliesResult> {
  const result: CheckRepliesResult = {
    threadsChecked: 0,
    repliesFound: 0,
    newRepliesSaved: 0,
    followUpsCreated: 0,
    followUpsCancelled: 0,
    bouncesFound: 0,
  };
  if (running) {
    console.log("[check-replies] previous run still in progress; skipping");
    return result;
  }
  running = true;
  try {
    await setAppState(LAST_CHECK_KEY, new Date().toISOString());
    result.followUpsCancelled += await cancelFollowUpsForStoppedProfessors();
    const users = await prisma.email.findMany({
      // Blocked users and permanently stopped contacts (BOUNCED/DECLINED) are skipped.
      where: {
        status: "SENT",
        gmailThreadId: { not: null },
        repliedAt: null,
        user: { blockedAt: null },
        professor: { status: { notIn: ["BOUNCED", "DECLINED"] } },
      },
      distinct: ["userId"],
      select: { userId: true },
    });
    for (const { userId } of users) {
      try {
        await checkRepliesForUser(userId, now, result);
      } catch (err) {
        console.error(`[check-replies] user ${userId} failed: ${safeErrorMessage(err)}`);
      }
    }
    return result;
  } finally {
    running = false;
  }
}

/** Runs check-replies only when the last run (persisted in the DB) is at least `minGapMs` old. */
export async function maybeRunCheckReplies(minGapMs: number, now: Date = new Date()): Promise<CheckRepliesResult | null> {
  const last = await getAppState(LAST_CHECK_KEY);
  const lastMs = last ? Date.parse(last) : NaN;
  if (Number.isFinite(lastMs) && Date.now() - lastMs < minGapMs) return null;
  return runCheckReplies(now);
}
