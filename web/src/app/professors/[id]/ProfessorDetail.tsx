"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { PROFESSOR_STATUSES, type Email, type ProfessorStatus, type Reply } from "@/lib/types";
import { formatKarachi } from "@/lib/time";
import { useApi } from "@/lib/useApi";
import { AiDraftForm } from "@/components/AiDraft";
import { EmailActions } from "@/components/EmailActions";
import { ContactReminders } from "@/components/Reminders";
import { EmailBody, HtmlBadge } from "@/components/EmailBody";
import { useGmailStatus } from "@/components/GmailStatus";
import { IconArrowLeft, IconExternal, IconInbox, IconPencil, IconReply, IconSparkles, IconTrash, IconUpload } from "@/components/icons";
import { ProfessorForm } from "@/components/ProfessorForm";
import { useToast } from "@/components/Toast";
import {
  Button,
  Card,
  CvClip,
  EmailStatusBadge,
  EmptyState,
  ErrorBox,
  KindIcon,
  Modal,
  Mono,
  Notice,
  PageHeader,
  ProfessorStatusBadge,
  Select,
  Skeleton,
  TypeChip,
  btnPrimary,
  btnSmall,
  link,
  professorStatusLabel,
} from "@/components/ui";

/** One key/value row of the profile panel. */
function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 border-b border-border px-4 py-2 last:border-b-0">
      <dt className="text-xs leading-5 font-medium text-muted">{name}</dt>
      <dd className="min-w-0 text-[13px] leading-5 break-words whitespace-pre-wrap text-text">{children || <span className="text-muted">—</span>}</dd>
    </div>
  );
}

function ExternalUrl({ url }: { url: string }) {
  if (!/^https?:\/\/\S+$/i.test(url)) {
    return <span className="font-mono text-[13px] break-all">{url}</span>;
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className={`${link} inline-flex items-center gap-1 font-mono text-[13px] font-normal break-all`}>
      {url.replace(/^https?:\/\//, "")}
      <IconExternal size={12} className="shrink-0" />
    </a>
  );
}

function MessageBlock({ e, sender, onChanged }: { e: Email; sender: string | null; onChanged: () => void }) {
  const cancelled = e.status === "CANCELLED";
  const showActions = e.status === "SCHEDULED" || e.status === "FAILED" || e.status === "CANCELLED";
  return (
    <li className="overflow-hidden rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-bg px-3 py-2">
        <EmailStatusBadge status={e.status} />
        <TypeChip followUpNo={e.followUpNo} />
        {e.isHtml && <HtmlBadge />}
        {e.attachCv && <CvClip />}
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
          {e.status === "SENT" ? (
            <span>
              Sent <Mono className="!text-xs text-text">{formatKarachi(e.sentAt)}</Mono>
            </span>
          ) : (
            <span>
              {cancelled ? "Was scheduled" : "Scheduled"} <Mono className="!text-xs text-text">{formatKarachi(e.scheduledAt)}</Mono>
            </span>
          )}
          {e.status === "SENT" && sender && (
            <span>
              From <Mono className="!text-xs">{sender}</Mono>
            </span>
          )}
          {e.cc && (
            <span>
              CC <Mono className="!text-xs">{e.cc}</Mono>
            </span>
          )}
          {e.status === "SENT" && e.trackOpens && <span>{e.openedAt ? `Opened ${formatKarachi(e.openedAt)}` : "Not opened yet"}</span>}
        </div>
      </div>
      <div className="px-4 py-3">
        <p className={`text-sm font-semibold ${cancelled ? "text-muted line-through" : "text-text"}`}>{e.subject}</p>
        <div className="mt-2">
          {e.isHtml ? (
            <EmailBody body={e.body} isHtml title={`Email: ${e.subject}`} />
          ) : (
            <EmailBody body={e.body} isHtml={false} textClassName={cancelled ? "text-muted" : "text-text"} />
          )}
        </div>
        {(e.status === "FAILED" || e.error?.startsWith("Bounced")) && e.error && (
          <Notice tone="error" className="mt-3">
            {e.error}
          </Notice>
        )}
      </div>
      {showActions && (
        <div className="border-t border-border px-4 py-2">
          <EmailActions email={e} onChanged={onChanged} />
        </div>
      )}
    </li>
  );
}

function ReplyMarker({ name, at }: { name: string; at: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-border bg-replied-bg px-3 py-2 text-[13px] text-replied-fg">
      <IconReply />
      <span className="font-medium">{name} replied</span>
      <Mono className="!text-xs">{formatKarachi(at)}</Mono>
      <Link href="/replies" className="ml-auto text-xs font-medium underline underline-offset-2">
        Open Replies inbox
      </Link>
    </li>
  );
}

function ReplyMessageBlock({ reply }: { reply: Reply }) {
  return (
    <li className="overflow-hidden rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-replied-bg px-3 py-2 text-replied-fg">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
          <IconReply size={13} />
          Reply received
        </span>
        <span className="text-xs">
          from <span className="font-medium">{reply.fromName ? `${reply.fromName} <${reply.fromEmail}>` : reply.fromEmail}</span>
        </span>
        <div className="ml-auto flex items-center gap-3 text-xs">
          <Mono className="!text-xs">{formatKarachi(reply.receivedAt)}</Mono>
          <Link href={`/replies?id=${encodeURIComponent(reply.id)}`} className="font-medium underline underline-offset-2">
            Open in Replies inbox
          </Link>
        </div>
      </div>
      <div className="px-4 py-3">
        <p className="text-sm font-semibold text-text">{reply.subject}</p>
        <div className="mt-2">
          {reply.bodyHtml ? (
            <EmailBody body={reply.bodyHtml} isHtml title={`Reply: ${reply.subject}`} />
          ) : reply.bodyText ? (
            <EmailBody body={reply.bodyText} isHtml={false} textClassName="text-text" />
          ) : (
            <p className="text-xs text-muted">Reply detected. Open Replies inbox to sync full message text.</p>
          )}
        </div>
      </div>
    </li>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-4 space-y-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-3 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_1fr]">
        <Skeleton className="h-72 rounded-md" />
        <Skeleton className="h-72 rounded-md" />
      </div>
    </div>
  );
}

export function ProfessorDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const toast = useToast();
  const gmail = useGmailStatus();
  const { data: prof, error, loading, reload } = useApi(() => api.getProfessor(id), [id]);
  const [editing, setEditing] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const ai = useApi(() => api.aiStatus(), []);
  const [actionError, setActionError] = useState<string | null>(null);

  async function changeStatus(s: ProfessorStatus) {
    setActionError(null);
    try {
      await api.updateProfessor(id, { status: s });
      toast(`Status set to ${professorStatusLabel(s, prof?.kind)}.`);
      reload();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }

  async function remove() {
    if (!prof || !window.confirm(`Delete ${prof.name} and all their emails?`)) return;
    try {
      await api.deleteProfessor(id);
      toast(`${prof.name} deleted.`);
      router.push(prof.kind === "COMPANY" ? "/companies" : "/professors");
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }

  const sender = gmail.data?.connected ? gmail.data.email : null;
  // AI drafts only a first email: hide it once one is scheduled or sent.
  const hasFirstEmail = !!prof?.emails.some((e) => e.followUpNo === 0 && (e.status === "SCHEDULED" || e.status === "SENDING" || e.status === "SENT"));

  return (
    <div>
      <Link
        href={prof?.kind === "COMPANY" ? "/companies" : "/professors"}
        className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-text"
      >
        <IconArrowLeft size={14} />
        {prof?.kind === "COMPANY" ? "Companies" : "Professors"}
      </Link>
      <ErrorBox error={error} onRetry={reload} />
      <ErrorBox error={actionError} />
      {loading && !prof && <DetailSkeleton />}

      {prof && (
        <>
          <PageHeader
            title={
              <span className="flex flex-wrap items-center gap-2">
                <KindIcon kind={prof.kind} size={16} />
                {prof.name}
                <ProfessorStatusBadge status={prof.status} kind={prof.kind} />
              </span>
            }
            description={
              <>
                {prof.university}
                {prof.kind === "COMPANY" && prof.role && ` · ${prof.role}`}
                {prof.country && ` · ${prof.country}`}
              </>
            }
          >
            <Select aria-label="Status" className="!w-auto" value={prof.status} onChange={(e) => changeStatus(e.target.value as ProfessorStatus)}>
              {PROFESSOR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {professorStatusLabel(s, prof.kind)}
                </option>
              ))}
            </Select>
            {ai.data?.enabled && !hasFirstEmail && (
              <Button variant="primary" onClick={() => setAiOpen(true)}>
                <IconSparkles size={14} />
                Write with AI
              </Button>
            )}
            <Button onClick={() => setEditing(true)}>
              <IconPencil size={14} />
              Edit
            </Button>
            <Button variant="danger" onClick={remove}>
              <IconTrash size={14} />
              Delete
            </Button>
          </PageHeader>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[22rem_1fr]">
            <div className="lg:sticky lg:top-4">
              <Card title="Profile" flush>
                <dl>
                  <Row name="Email">
                    <a href={`mailto:${prof.email}`} className={`${link} font-mono text-[13px] font-normal break-all`}>
                      {prof.email}
                    </a>
                  </Row>
                  {prof.kind === "COMPANY" ? (
                    <>
                      <Row name="Company">{prof.university}</Row>
                      <Row name="Role">{prof.role}</Row>
                      <Row name="Contact person">{prof.name}</Row>
                      <Row name="Country">{prof.country}</Row>
                      <Row name="Job link">{prof.jobUrl && <ExternalUrl url={prof.jobUrl} />}</Row>
                      <Row name="Skills / stack">{prof.researchFocus}</Row>
                      <Row name="Why you fit">{prof.whyFits}</Row>
                    </>
                  ) : (
                    <>
                      <Row name="University">{prof.university}</Row>
                      <Row name="Country">{prof.country}</Row>
                      <Row name="Profile">{prof.profileUrl && <ExternalUrl url={prof.profileUrl} />}</Row>
                      <Row name="Research focus">{prof.researchFocus}</Row>
                      <Row name="Why I fit">{prof.whyFits}</Row>
                    </>
                  )}
                  <Row name="Notes">{prof.notes}</Row>
                  <Row name="Added">
                    <Mono>{formatKarachi(prof.createdAt)}</Mono>
                  </Row>
                </dl>
              </Card>
              <ContactReminders contactId={prof.id} />
            </div>

            <section className="min-w-0">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">Conversation</h2>
                <p className="text-xs text-muted">
                  <Mono className="!text-xs">{prof.emails.length}</Mono> email
                  {prof.emails.length === 1 ? "" : "s"}
                  {sender && (
                    <>
                      {" "}
                      · from <Mono className="!text-xs">{sender}</Mono>
                    </>
                  )}
                </p>
              </div>
              {prof.emails.length === 0 && (prof.replies?.length ?? 0) === 0 ? (
                <div className="rounded-md border border-border bg-surface">
                  <EmptyState
                    compact
                    icon={<IconInbox />}
                    title="No emails yet"
                    action={
                      <Link href="/import" className={`${btnPrimary} ${btnSmall}`}>
                        <IconUpload size={14} />
                        Schedule via import
                      </Link>
                    }
                  >
                    Emails to {prof.name} will show up here in order.
                  </EmptyState>
                </div>
              ) : (
                <ol className="space-y-3">
                  {mergeTimeline(prof.emails, prof.replies ?? []).map((item) =>
                    item.kind === "email" ? (
                      <FragmentWithReply
                        key={`email-${item.email.id}`}
                        e={item.email}
                        name={prof.name}
                        sender={sender}
                        hasSavedReplies={(prof.replies?.length ?? 0) > 0}
                        onChanged={reload}
                      />
                    ) : (
                      <ReplyMessageBlock key={`reply-${item.reply.id}`} reply={item.reply} />
                    ),
                  )}
                </ol>
              )}
            </section>
          </div>

          <Modal open={aiOpen} title={`Write with AI · ${prof.name}`} onClose={() => setAiOpen(false)} wide>
            {aiOpen && (
              <AiDraftForm
                contact={prof}
                onCancel={() => setAiOpen(false)}
                onScheduled={() => {
                  setAiOpen(false);
                  reload();
                }}
              />
            )}
          </Modal>

          <Modal open={editing} title={prof.kind === "COMPANY" ? "Edit company" : "Edit professor"} onClose={() => setEditing(false)} wide>
            {editing && (
              <ProfessorForm
                professor={prof}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false);
                  toast("Contact saved.");
                  reload();
                }}
              />
            )}
          </Modal>
        </>
      )}
    </div>
  );
}

function mergeTimeline(emails: Email[], replies: Reply[]) {
  const items: Array<{ kind: "email"; at: number; email: Email } | { kind: "reply"; at: number; reply: Reply }> = [
    ...emails.map((email) => ({ kind: "email" as const, at: Date.parse(email.sentAt ?? email.scheduledAt) || 0, email })),
    ...replies.map((reply) => ({ kind: "reply" as const, at: Date.parse(reply.receivedAt) || 0, reply })),
  ];
  return items.sort((a, b) => a.at - b.at);
}

function FragmentWithReply({
  e,
  name,
  sender,
  hasSavedReplies,
  onChanged,
}: {
  e: Email;
  name: string;
  sender: string | null;
  hasSavedReplies: boolean;
  onChanged: () => void;
}) {
  return (
    <>
      <MessageBlock e={e} sender={sender} onChanged={onChanged} />
      {e.repliedAt && !hasSavedReplies && <ReplyMarker name={name} at={e.repliedAt} />}
    </>
  );
}
