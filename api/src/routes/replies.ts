import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { syncRepliesForUser } from "../jobs/checkReplies.js";
import { followUpSubject } from "../jobs/util.js";
import { uid } from "../lib/auth.js";
import { env } from "../lib/env.js";
import { HttpError, parseQuery, validateBody } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { rateLimit } from "../middleware/security.js";
import { CONTACT_KINDS, professorSummarySelect } from "../services/core/schemas.js";
import { isGmailConnected, sendEmail } from "../services/gmail/mailer.js";

export const repliesRouter = Router();

const syncLimiter = rateLimit({ capacity: 4, refillPerMinute: 1 });

const replyProfessorSelect = {
  ...professorSummarySelect,
  country: true,
} as const;

const replyInclude = {
  professor: { select: replyProfessorSelect },
  email: { select: { id: true, subject: true, sentAt: true, followUpNo: true } },
} as const;

const listQuery = z.object({
  unreadOnly: z.enum(["true", "false", ""]).optional(),
  kind: z.enum(CONTACT_KINDS).optional().or(z.literal("").transform(() => undefined)),
  professorId: z.string().trim().optional(),
  q: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

repliesRouter.get("/", async (req, res) => {
  const { unreadOnly, kind, professorId, q, limit } = parseQuery(listQuery, req.query);
  const userId = uid(req);
  const where: Prisma.ReplyWhereInput = { userId };
  if (unreadOnly === "true") where.readAt = null;
  if (professorId) where.professorId = professorId;
  if (kind) where.professor = { kind };
  if (q) {
    where.OR = [
      { subject: { contains: q, mode: "insensitive" } },
      { fromEmail: { contains: q, mode: "insensitive" } },
      { fromName: { contains: q, mode: "insensitive" } },
      { snippet: { contains: q, mode: "insensitive" } },
      { bodyText: { contains: q, mode: "insensitive" } },
      { professor: { name: { contains: q, mode: "insensitive" } } },
      { professor: { university: { contains: q, mode: "insensitive" } } },
      { professor: { role: { contains: q, mode: "insensitive" } } },
    ];
  }

  const [replies, unreadCount, totalCount] = await Promise.all([
    prisma.reply.findMany({
      where,
      include: replyInclude,
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
      take: limit,
    }),
    prisma.reply.count({ where: { userId, readAt: null } }),
    prisma.reply.count({ where: { userId } }),
  ]);

  res.json({ replies, unreadCount, totalCount });
});

repliesRouter.get("/unread-count", async (req, res) => {
  const unreadCount = await prisma.reply.count({ where: { userId: uid(req), readAt: null } });
  res.json({ unreadCount });
});

repliesRouter.post("/mark-all-read", async (req, res) => {
  const r = await prisma.reply.updateMany({
    where: { userId: uid(req), readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ updated: r.count });
});

repliesRouter.post("/sync", syncLimiter, async (req, res) => {
  const userId = uid(req);
  if (!env.DRY_RUN && !(await isGmailConnected(userId))) {
    throw new HttpError(409, "Gmail is not connected");
  }
  const result = await syncRepliesForUser(userId);
  res.json(result);
});

repliesRouter.get("/:id", async (req, res) => {
  const userId = uid(req);
  const reply = await prisma.reply.findFirst({
    where: { id: req.params.id, userId },
    include: replyInclude,
  });
  if (!reply) throw new HttpError(404, "Reply not found");

  const [threadEmails, threadReplies] = await Promise.all([
    prisma.email.findMany({
      where: { userId, professorId: reply.professorId },
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
    }),
    prisma.reply.findMany({
      where: { userId, professorId: reply.professorId },
      orderBy: [{ receivedAt: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  res.json({ reply, threadEmails, threadReplies });
});

const readSchema = z.object({
  read: z.boolean().default(true),
});

repliesRouter.patch("/:id/read", validateBody(readSchema), async (req, res) => {
  const userId = uid(req);
  const id = req.params.id as string;
  const { read } = req.body as z.infer<typeof readSchema>;
  const existing = await prisma.reply.findFirst({ where: { id, userId }, select: { id: true, readAt: true } });
  if (!existing) throw new HttpError(404, "Reply not found");
  const updated = await prisma.reply.update({
    where: { id },
    data: { readAt: read ? (existing.readAt ?? new Date()) : null },
    include: replyInclude,
  });
  res.json(updated);
});

const sendReplySchema = z.object({
  subject: z.string().trim().min(1).max(300).optional(),
  body: z
    .string()
    .refine((s) => s.trim() !== "", "Reply message is required")
    .pipe(z.string().max(50_000)),
});

repliesRouter.post("/:id/reply", validateBody(sendReplySchema), async (req, res) => {
  const userId = uid(req);
  const id = req.params.id as string;
  const { subject: rawSubject, body } = req.body as z.infer<typeof sendReplySchema>;
  const reply = await prisma.reply.findFirst({
    where: { id, userId },
    include: { professor: true },
  });
  if (!reply) throw new HttpError(404, "Reply not found");
  if (!env.DRY_RUN && !(await isGmailConnected(userId))) {
    throw new HttpError(409, "Gmail is not connected");
  }

  const subject = rawSubject || followUpSubject(reply.subject);
  const sentChain = reply.gmailThreadId
    ? await prisma.email.findMany({
        where: { userId, gmailThreadId: reply.gmailThreadId, status: "SENT", messageIdHeader: { not: null } },
        orderBy: { sentAt: "asc" },
        select: { messageIdHeader: true },
      })
    : [];
  const references = [
    ...sentChain.map((c) => c.messageIdHeader ?? "").filter(Boolean),
    ...(reply.messageIdHeader ? [reply.messageIdHeader] : []),
  ];

  const now = new Date();
  const sent = await sendEmail(userId, {
    to: reply.fromEmail,
    subject,
    body,
    isHtml: false,
    threadId: reply.gmailThreadId,
    inReplyTo: reply.messageIdHeader,
    references,
    sentAt: now,
  });

  const [email] = await prisma.$transaction([
    prisma.email.create({
      data: {
        userId,
        professorId: reply.professorId,
        subject,
        body,
        isHtml: false,
        status: "SENT",
        scheduledAt: now,
        sentAt: now,
        repliedAt: reply.receivedAt,
        followUpNo: -1,
        parentId: reply.emailId,
        gmailThreadId: sent.gmailThreadId,
        gmailMessageId: sent.gmailMessageId,
        messageIdHeader: sent.messageIdHeader,
      },
      include: { professor: { select: professorSummarySelect } },
    }),
    ...(reply.readAt
      ? []
      : [prisma.reply.update({ where: { id: reply.id }, data: { readAt: now } })]),
  ]);

  res.status(201).json({ email, dryRun: sent.dryRun });
});
