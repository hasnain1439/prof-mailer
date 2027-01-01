"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorMessage } from "@/lib/api";
import { formatKarachi } from "@/lib/time";
import {
  PROFESSOR_STATUSES,
  contactHref,
  type ContactKind,
  type Email,
  type ProfessorStatus,
  type Reply,
  type ReplyWithContact,
} from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { EmailBody, HtmlBadge } from "@/components/EmailBody";
import { useGmailStatus } from "@/components/GmailStatus";
import { useUnreadReplies } from "@/components/RepliesBadge";
import { useToast } from "@/components/Toast";
import {
  IconArrowLeft,
  IconBuilding,
  IconCheck,
  IconExternal,
  IconGraduation,
  IconInbox,
  IconMail,
  IconRefresh,
  IconReply,
  IconSearch,
  IconSend,
  IconUsers,
  IconX,
} from "@/components/icons";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CvClip,
  EmailStatusBadge,
  EmptyCard,
  ErrorBox,
  Field,
  Input,
  KindIcon,
  Loading,
  Mono,
  Notice,
  PageHeader,
  ProfessorStatusBadge,
  Select,
  Skeleton,
  Textarea,
  TypeChip,
  btnSecondary,
  btnSmall,
  contactOrg,
  link,
  professorStatusLabel,
} from "@/components/ui";

type InboxTab = "all" | "unread" | ContactKind;

function defaultReplySubject(subject: string): string {
  const s = subject.trim();
  return /^re\s*:/i.test(s) ? s : `Re: ${s}`;
}

type ThreadItem =
  | { kind: "outbound"; at: number; email: Email }
  | { kind: "inbound"; at: number; reply: Reply };

function mergeThread(emails: Email[], replies: Reply[]): ThreadItem[] {
  const items: ThreadItem[] = [
    ...emails.map((email) => ({
      kind: "outbound" as const,
      at: Date.parse(email.sentAt ?? email.scheduledAt) || 0,
      email,
    })),
    ...replies.map((reply) => ({
      kind: "inbound" as const,
      at: Date.parse(reply.receivedAt) || 0,
      reply,
    })),
  ];
  return items.sort((a, b) => a.at - b.at);
}

function ReplyDetailPane({
  replyId,
  readOverride,
  onReadChanged,
  onBack,
  onThreadChanged,
}: {
  replyId: string;
  readOverride: string | null | undefined;
  onReadChanged: (id: string, readAt: string | null) => void;
  onBack: () => void;
  onThreadChanged: () => void;
}) {
  const toast = useToast();
  const gmail = useGmailStatus();
  const detail = useApi(() => api.getReply(replyId), [replyId]);
  const [preferText, setPreferText] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [replySubject, setReplySubject] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [sending, setSending] = useState(false);
  const [busyRead, setBusyRead] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (detail.loading && !detail.data) {
    return (
      <Card>
        <Loading rows={5} />
      </Card>
    );
  }

  if (detail.error && !detail.data) {
    return <ErrorBox error={detail.error} onRetry={detail.reload} />;
  }

  const data = detail.data;
  if (!data) return null;

  const r = data.reply;
  const effectiveReadAt = readOverride !== undefined ? readOverride : r.readAt;
  const isRead = effectiveReadAt !== null;
  const hasHtml = Boolean(r.bodyHtml);
  const hasText = Boolean(r.bodyText);
  const showHtml = hasHtml && (!preferText || !hasText);
  const thread = mergeThread(data.threadEmails, data.threadReplies);
  const canSendLive = Boolean(gmail.data?.dryRun || gmail.data?.connected);

  async function toggleRead() {
    setBusyRead(true);
    setActionError(null);
    try {
      const updated = await api.markReplyRead(r.id, !isRead);
      onReadChanged(r.id, updated.readAt);
      toast(updated.readAt ? "Marked as read." : "Marked as unread.");
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusyRead(false);
    }
  }

  async function changeStatus(status: ProfessorStatus) {
    setBusyStatus(true);
    setActionError(null);
    try {
      await api.updateProfessor(r.professor.id, { status });
      toast(`Status set to ${professorStatusLabel(status, r.professor.kind)}.`);
      detail.reload();
      onThreadChanged();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusyStatus(false);
    }
  }

  function openComposer() {
    setReplySubject(defaultReplySubject(r.subject));
    setActionError(null);
    setComposerOpen(true);
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (!replyBody.trim()) return;
    setSending(true);
    setActionError(null);
    try {
      const res = await api.sendInboxReply(r.id, {
        subject: replySubject.trim() || undefined,
        body: replyBody,
      });
      toast(res.dryRun ? "DRY RUN: reply logged (not sent)." : `Reply sent to ${r.fromEmail}.`);
      setReplyBody("");
      setComposerOpen(false);
      onReadChanged(r.id, new Date().toISOString());
      detail.reload();
      onThreadChanged();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="lg:hidden">
        <Button size="sm" variant="ghost" onClick={onBack}>
          <IconArrowLeft size={14} />
          Back to replies
        </Button>
      </div>

      <ErrorBox error={actionError} />

      <Card flush>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold break-words text-text">{r.subject}</h2>
              {!isRead && <Badge tone="replied">Unread</Badge>}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5 text-text">
                <KindIcon kind={r.professor.kind} size={13} />
                <Link href={contactHref(r.professor)} className="font-medium hover:text-accent hover:underline">
                  {r.professor.name}
                </Link>
              </span>
              <span>{contactOrg(r.professor)}</span>
              {r.professor.country && <span>· {r.professor.country}</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Contact status"
              className="!h-7 !w-auto !text-xs"
              disabled={busyStatus}
              value={r.professor.status}
              onChange={(e) => changeStatus(e.target.value as ProfessorStatus)}
            >
              {PROFESSOR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {professorStatusLabel(s, r.professor.kind)}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={toggleRead} disabled={busyRead}>
              {isRead ? "Mark unread" : "Mark read"}
            </Button>
            <Button size="sm" variant="primary" onClick={openComposer}>
              <IconReply size={14} />
              Reply
            </Button>
            <Link href={contactHref(r.professor)} className={`${btnSecondary} ${btnSmall}`}>
              Contact
              <IconExternal size={12} />
            </Link>
          </div>
        </div>

        <div className="border-b border-border bg-bg px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-text">
                <span className="text-muted">From: </span>
                {r.fromName && <span className="font-medium">{r.fromName} </span>}
                <Mono className="!text-xs text-muted">&lt;{r.fromEmail}&gt;</Mono>
              </p>
              {r.toEmail && (
                <p className="text-muted">
                  To: <Mono className="!text-xs">{r.toEmail}</Mono>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {hasHtml && hasText && (
                <button
                  type="button"
                  className="rounded-sm border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted hover:text-text"
                  onClick={() => setPreferText((v) => !v)}
                >
                  {showHtml ? "View plain text" : "View HTML"}
                </button>
              )}
              <Mono className="!text-xs text-muted">{formatKarachi(r.receivedAt)}</Mono>
            </div>
          </div>
        </div>

        <div className="p-4">
          {showHtml && r.bodyHtml ? (
            <EmailBody body={r.bodyHtml} isHtml title={`Reply: ${r.subject}`} />
          ) : r.bodyText ? (
            <EmailBody body={r.bodyText} isHtml={false} textClassName="text-text" />
          ) : (
            <p className="text-[13px] text-muted">
              No message body was captured for this reply. Click <strong>Check replies</strong> above to sync full content from Gmail.
            </p>
          )}
        </div>
      </Card>

      {composerOpen && (
        <Card
          title={`Reply to ${r.fromName || r.professor.name}`}
          description={
            <>
              To <Mono className="!text-xs">{r.fromEmail}</Mono> in the same thread
            </>
          }
          actions={
            <Button size="sm" variant="ghost" aria-label="Close reply box" onClick={() => setComposerOpen(false)}>
              <IconX size={14} />
            </Button>
          }
        >
          {!canSendLive && (
            <Notice tone="warning" className="mb-3">
              Connect your Gmail account first on the{" "}
              <Link href="/gmail" className={link}>
                Gmail page
              </Link>{" "}
              before sending replies.
            </Notice>
          )}
          {gmail.data?.dryRun && (
            <Notice tone="info" className="mb-3">
              Dry run is on: sending will log the reply instead of delivering a real email.
            </Notice>
          )}
          <form onSubmit={sendReply} className="space-y-3">
            <Field label="Subject" htmlFor="inbox-reply-subject">
              <Input
                id="inbox-reply-subject"
                required
                maxLength={300}
                value={replySubject}
                onChange={(e) => setReplySubject(e.target.value)}
              />
            </Field>
            <Field label="Message" htmlFor="inbox-reply-body">
              <Textarea
                id="inbox-reply-body"
                required
                rows={6}
                placeholder="Write your reply…"
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setComposerOpen(false)} disabled={sending}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={sending || !replyBody.trim() || !canSendLive}>
                <IconSend size={14} />
                {sending ? "Sending…" : "Send reply"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card
        title="Full conversation thread"
        description={
          <>
            <Mono className="!text-xs">{data.threadEmails.length}</Mono> outbound ·{" "}
            <Mono className="!text-xs">{data.threadReplies.length}</Mono> inbound
          </>
        }
        flush
      >
        {thread.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-muted">No thread history found.</p>
        ) : (
          <ol className="divide-y divide-border">
            {thread.map((item) => {
              if (item.kind === "inbound") {
                const tr = item.reply;
                const active = tr.id === r.id;
                return (
                  <li key={`in-${tr.id}`} className={`px-4 py-3 ${active ? "bg-replied-bg/40" : ""}`}>
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <Badge tone="replied" className="gap-1">
                        <IconReply size={11} />
                        Inbound reply
                      </Badge>
                      <span className="font-medium text-text">{tr.fromName || tr.fromEmail}</span>
                      <Mono className="!text-xs text-muted">&lt;{tr.fromEmail}&gt;</Mono>
                      <Mono className="ml-auto !text-xs text-muted">{formatKarachi(tr.receivedAt)}</Mono>
                    </div>
                    <p className="text-[13px] font-medium text-text">{tr.subject}</p>
                    {tr.bodyText ? (
                      <pre className="mt-1.5 font-sans text-[13px] leading-relaxed break-words whitespace-pre-wrap text-text">{tr.bodyText}</pre>
                    ) : tr.bodyHtml ? (
                      <div className="mt-2">
                        <EmailBody body={tr.bodyHtml} isHtml height={260} title={`Thread reply: ${tr.subject}`} />
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-muted">(No text preview)</p>
                    )}
                  </li>
                );
              }

              const e = item.email;
              return (
                <li key={`out-${e.id}`} className="px-4 py-3">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <EmailStatusBadge status={e.status} />
                    <TypeChip followUpNo={e.followUpNo} />
                    {e.isHtml && <HtmlBadge />}
                    {e.attachCv && <CvClip />}
                    <Mono className="ml-auto !text-xs text-muted">
                      {formatKarachi(e.status === "SENT" ? e.sentAt : e.scheduledAt)}
                    </Mono>
                  </div>
                  <p className="text-[13px] font-medium text-text">{e.subject}</p>
                  <div className="mt-1.5">
                    {e.isHtml ? (
                      <EmailBody body={e.body} isHtml height={240} title={`Sent email: ${e.subject}`} />
                    ) : (
                      <pre className="font-sans text-[13px] leading-relaxed break-words whitespace-pre-wrap text-muted">{e.body}</pre>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}

function RepliesInboxInner() {
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const initialId = params.get("id");
  const contactIdFilter = params.get("contactId") ?? "";

  const { setUnreadCount, refreshUnread } = useUnreadReplies();
  const [tab, setTab] = useState<InboxTab>("all");
  const [q, setQ] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [readOverrides, setReadOverrides] = useState<Record<string, string | null>>({});
  const [syncing, setSyncing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const list = useApi(async () => {
    const res = await api.listReplies({
      unreadOnly: tab === "unread",
      kind: tab === "PROFESSOR" || tab === "COMPANY" ? tab : "",
      professorId: contactIdFilter || undefined,
      q: searchQuery || undefined,
    });
    setUnreadCount(res.unreadCount);
    return res;
  }, [tab, contactIdFilter, searchQuery]);

  const replies = list.data?.replies ?? [];
  const unreadCount = list.data
    ? Math.max(
        0,
        list.data.unreadCount +
          Object.entries(readOverrides).reduce((acc, [id, nextReadAt]) => {
            const orig = list.data!.replies.find((x) => x.id === id);
            if (!orig) return acc;
            const wasRead = orig.readAt !== null;
            const nowRead = nextReadAt !== null;
            if (wasRead === nowRead) return acc;
            return acc + (nowRead ? -1 : 1);
          }, 0),
      )
    : 0;

  const effectiveSelectedId =
    selectedId && replies.some((r) => r.id === selectedId)
      ? selectedId
      : contactIdFilter && replies.length > 0
        ? replies[0]!.id
        : null;

  function isUnread(r: ReplyWithContact): boolean {
    const ov = readOverrides[r.id];
    const readAt = ov !== undefined ? ov : r.readAt;
    return readAt === null;
  }

  function selectReply(r: ReplyWithContact) {
    setSelectedId(r.id);
    if (isUnread(r)) {
      const nowIso = new Date().toISOString();
      setReadOverrides((prev) => ({ ...prev, [r.id]: nowIso }));
      void api.markReplyRead(r.id, true).then(
        () => refreshUnread(),
        () => undefined,
      );
    }
  }

  function handleReadChanged(id: string, readAt: string | null) {
    setReadOverrides((prev) => ({ ...prev, [id]: readAt }));
    refreshUnread();
  }

  async function syncNow() {
    setSyncing(true);
    setActionError(null);
    try {
      const res = await api.syncReplies();
      setReadOverrides({});
      list.reload();
      refreshUnread();
      if (res.newRepliesSaved > 0) {
        toast(`Found ${res.newRepliesSaved} new ${res.newRepliesSaved === 1 ? "reply" : "replies"}.`);
      } else {
        toast(`Checked ${res.threadsChecked} thread${res.threadsChecked === 1 ? "" : "s"} — no new replies.`, "info");
      }
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setSyncing(false);
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    setActionError(null);
    try {
      const res = await api.markAllRepliesRead();
      setReadOverrides({});
      setUnreadCount(0);
      list.reload();
      if (res.updated > 0) toast(`Marked ${res.updated} ${res.updated === 1 ? "reply" : "replies"} as read.`);
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setMarkingAll(false);
    }
  }

  const tabs: { key: InboxTab; label: string; icon?: React.ReactNode }[] = [
    { key: "all", label: "All", icon: <IconUsers size={14} /> },
    { key: "unread", label: `Unread${unreadCount > 0 ? ` (${unreadCount})` : ""}`, icon: <IconMail size={14} /> },
    { key: "PROFESSOR", label: "Professors", icon: <IconGraduation size={14} /> },
    { key: "COMPANY", label: "Companies", icon: <IconBuilding size={14} /> },
  ];

  const filtered = tab !== "all" || searchQuery !== "" || contactIdFilter !== "";

  return (
    <div>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            Replies
            {unreadCount > 0 && <Badge tone="replied">{unreadCount} unread</Badge>}
          </span>
        }
        description="Dedicated inbox for replies from professors and companies. Read messages, triage status, and reply in the same thread."
      >
        {unreadCount > 0 && (
          <Button onClick={markAllRead} disabled={markingAll || syncing}>
            <IconCheck size={14} />
            {markingAll ? "Marking…" : "Mark all read"}
          </Button>
        )}
        <Button variant="primary" onClick={syncNow} disabled={syncing}>
          <IconRefresh size={14} className={syncing ? "animate-spin" : undefined} />
          {syncing ? "Checking…" : "Check replies"}
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Filter replies" className="flex gap-1 border-b border-border">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={`-mb-px inline-flex h-8 items-center gap-1.5 border-b-2 px-2.5 text-[13px] font-medium transition-colors ${
                  active ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="relative ml-auto w-full sm:w-72">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            aria-label="Search replies"
            className="pl-8"
            placeholder="Search sender, contact or message"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        {contactIdFilter && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSelectedId(null);
              router.replace("/replies");
            }}
          >
            <IconX size={14} />
            Show all contacts
          </Button>
        )}
      </div>

      <ErrorBox error={actionError} />
      <ErrorBox error={list.error} onRetry={list.reload} />

      {list.loading && !list.data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[24rem_1fr]">
          <Skeleton className="h-96 rounded-md" />
          <Skeleton className="h-96 rounded-md" />
        </div>
      )}

      {list.data && replies.length === 0 && (
        <EmptyCard
          icon={<IconInbox size={20} />}
          title={filtered ? "No replies match your filter" : "No replies in your inbox yet"}
          action={
            filtered ? (
              <Button
                onClick={() => {
                  setTab("all");
                  setQ("");
                  if (contactIdFilter) router.replace("/replies");
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button variant="primary" onClick={syncNow} disabled={syncing}>
                <IconRefresh size={14} className={syncing ? "animate-spin" : undefined} />
                {syncing ? "Checking…" : "Check Gmail for replies"}
              </Button>
            )
          }
        >
          {filtered
            ? "Try switching tabs or clearing the search box."
            : "Whenever a professor or company replies to your outreach, their message appears here automatically."}
        </EmptyCard>
      )}

      {list.data && replies.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[24rem_1fr]">
          <section
            aria-label="Replies list"
            className={`overflow-hidden rounded-md border border-border bg-surface ${effectiveSelectedId ? "hidden lg:block" : ""}`}
          >
            <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs text-muted">
              <span>
                <Mono className="!text-xs text-text">{replies.length}</Mono> {replies.length === 1 ? "reply" : "replies"}
              </span>
              {unreadCount > 0 && <span className="font-medium text-replied-fg">{unreadCount} unread</span>}
            </div>
            <ul className="max-h-[72vh] divide-y divide-border overflow-y-auto">
              {replies.map((r) => {
                const unread = isUnread(r);
                const selected = effectiveSelectedId === r.id;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => selectReply(r)}
                      className={`w-full px-3.5 py-3 text-left transition-colors hover:bg-bg ${
                        selected ? "bg-bg" : unread ? "bg-replied-bg/25" : ""
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="relative mt-0.5 shrink-0">
                          <Avatar name={r.professor.name} size="sm" />
                          {unread && (
                            <span
                              title="Unread"
                              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface bg-replied-fg"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className={`truncate text-[13px] ${unread ? "font-semibold text-text" : "font-medium text-text"}`}>
                              {r.professor.name}
                            </span>
                            <Mono className="shrink-0 !text-[11px] text-muted">{formatKarachi(r.receivedAt).replace(/ PKT$/, "")}</Mono>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                            <KindIcon kind={r.professor.kind} size={12} />
                            <span className="truncate">{contactOrg(r.professor)}</span>
                          </div>
                          <p className={`mt-1 truncate text-[13px] ${unread ? "font-semibold text-text" : "text-text"}`}>
                            {r.subject}
                          </p>
                          {r.snippet && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{r.snippet}</p>}
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <ProfessorStatusBadge status={r.professor.status} kind={r.professor.kind} />
                            {unread && <Badge tone="replied">New</Badge>}
                          </div>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="Reply details" className={!effectiveSelectedId ? "hidden lg:block" : ""}>
            {effectiveSelectedId ? (
              <ReplyDetailPane
                key={effectiveSelectedId}
                replyId={effectiveSelectedId}
                readOverride={readOverrides[effectiveSelectedId]}
                onReadChanged={handleReadChanged}
                onBack={() => setSelectedId(null)}
                onThreadChanged={() => {
                  list.reload();
                  refreshUnread();
                }}
              />
            ) : (
              <EmptyCard icon={<IconInbox size={20} />} title="Select a reply to read">
                Choose a reply from the list on the left to view the full message, check the conversation history, or send a response.
              </EmptyCard>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function RepliesPage() {
  return (
    <Suspense fallback={<Loading rows={5} />}>
      <RepliesInboxInner />
    </Suspense>
  );
}
