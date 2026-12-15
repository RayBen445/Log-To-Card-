import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronUp,
  Inbox,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  Send,
  User,
} from 'lucide-react';
import {
  apiCommentFeedback,
  apiCreateFeedback,
  apiGetFeedback,
  apiGetOwnerMessages,
  apiReplyOwnerMessage,
  apiSendDirectFeedbackMessage,
  apiUpdateOwnerMessage,
  apiVoteFeedback,
} from '../services/cardRepository';
import {
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
  OwnerMessage,
} from '../types/card';

interface FeedbackPageProps {
  currentUserId?: string | null;
  serverToken?: string | null;
  isSignedIn: boolean;
  isOwner?: boolean;
  onRequireSignIn: () => void;
  onOpenCreatorProfile: (username: string) => void;
}

const CATEGORIES: FeedbackCategory[] = ['Feature', 'Theme', 'Improvement', 'Bug'];
const STATUSES: ('all' | FeedbackStatus)[] = ['all', 'open', 'planned', 'shipped'];

export const FeedbackPage: React.FC<FeedbackPageProps> = ({
  currentUserId,
  serverToken,
  isSignedIn,
  isOwner = false,
  onRequireSignIn,
  onOpenCreatorProfile,
}) => {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FeedbackCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Submit new feedback or direct message to founder
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<'public' | 'direct'>('public');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FeedbackCategory>('Feature');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  // Owner Inbox state (oladoyeheritage445@gmail.com only)
  const [ownerMessages, setOwnerMessages] = useState<OwnerMessage[]>([]);
  const [ownerRecipient, setOwnerRecipient] = useState('oladoyeheritage445@gmail.com');
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyMessageId, setBusyMessageId] = useState<string | null>(null);

  useEffect(() => {
    apiGetFeedback()
      .then((list) => setItems(list))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!isOwner || !serverToken) {
      setOwnerMessages([]);
      return;
    }
    let active = true;
    setLoadingInbox(true);
    void apiGetOwnerMessages(serverToken)
      .then((res) => {
        if (!active) return;
        setOwnerMessages(res.messages);
        if (res.recipientEmail) setOwnerRecipient(res.recipientEmail);
      })
      .catch(() => {
        if (active) setOwnerMessages([]);
      })
      .finally(() => {
        if (active) setLoadingInbox(false);
      });
    return () => {
      active = false;
    };
  }, [isOwner, serverToken]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [items, statusFilter, categoryFilter]);

  const unreadOwnerCount = useMemo(
    () => ownerMessages.filter((m) => m.status === 'unread').length,
    [ownerMessages]
  );

  const handleVote = async (itemId: string) => {
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    try {
      const updated = await apiVoteFeedback(serverToken, itemId);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update vote.');
    }
  };

  const handleSubmitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    if (!title.trim()) {
      setError('Enter a short title for your feedback.');
      return;
    }
    setCreating(true);
    setError(null);
    setSentNotice(null);
    try {
      if (deliveryMode === 'direct') {
        const res = await apiSendDirectFeedbackMessage(serverToken, {
          title: title.trim(),
          category,
          description: description.trim(),
        });
        setSentNotice(
          `Private message delivered to founder inbox (${res.deliveredTo}).`
        );
      } else {
        const created = await apiCreateFeedback(serverToken, {
          title: title.trim(),
          category,
          description: description.trim(),
        });
        setItems((prev) => [created, ...prev]);
        setSentNotice(
          'Posted to the community board and routed to oladoyeheritage445@gmail.com.'
        );
      }
      if (isOwner) {
        const inbox = await apiGetOwnerMessages(serverToken);
        setOwnerMessages(inbox.messages);
      }
      setTitle('');
      setDescription('');
      setShowCreateForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setCreating(false);
    }
  };

  const handleSubmitComment = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    if (!commentText.trim()) return;
    setSubmittingComment(true);
    try {
      const updated = await apiCommentFeedback(serverToken, itemId, commentText.trim());
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleMarkMessageRead = async (msg: OwnerMessage) => {
    if (!serverToken) return;
    setBusyMessageId(msg.id);
    try {
      const updated = await apiUpdateOwnerMessage(serverToken, msg.id, {
        status: msg.status === 'unread' ? 'read' : 'unread',
      });
      setOwnerMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } finally {
      setBusyMessageId(null);
    }
  };

  const handleUpdateLinkedStatus = async (
    msg: OwnerMessage,
    feedbackStatus: FeedbackStatus
  ) => {
    if (!serverToken) return;
    setBusyMessageId(msg.id);
    try {
      const updated = await apiUpdateOwnerMessage(serverToken, msg.id, {
        status: msg.status === 'unread' ? 'read' : msg.status,
        feedbackStatus,
      });
      setOwnerMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      if (msg.feedbackId) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === msg.feedbackId ? { ...it, status: feedbackStatus } : it
          )
        );
      }
    } finally {
      setBusyMessageId(null);
    }
  };

  const handleReplyToInboxMessage = async (e: React.FormEvent, msgId: string) => {
    e.preventDefault();
    if (!serverToken) return;
    const reply = (replyDrafts[msgId] || '').trim();
    if (!reply) return;
    setBusyMessageId(msgId);
    try {
      const res = await apiReplyOwnerMessage(serverToken, msgId, reply);
      setOwnerMessages((prev) =>
        prev.map((m) => (m.id === res.message.id ? res.message : m))
      );
      if (res.feedbackItem) {
        setItems((prev) =>
          prev.map((it) => (it.id === res.feedbackItem!.id ? res.feedbackItem! : it))
        );
      }
      setReplyDrafts((prev) => ({ ...prev, [msgId]: '' }));
    } finally {
      setBusyMessageId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#27272A]">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 mb-1">
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Collective Feedback &amp; Direct Founder Routing</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Feature Requests &amp; Feedback
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Vote on upcoming Studio tools, suggest themes, or send a direct message routed straight to{' '}
            <span className="font-mono text-xs text-zinc-800 dark:text-zinc-200">
              oladoyeheritage445@gmail.com
            </span>
            .
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!isSignedIn) {
              onRequireSignIn();
              return;
            }
            setShowCreateForm((v) => !v);
          }}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Send Feedback
        </button>
      </div>

      {/* Founder Message Inbox — Unlocked strictly for oladoyeheritage445@gmail.com */}
      {isOwner && (
        <div className="mb-8 rounded-2xl border border-zinc-950/20 bg-zinc-50 p-4 sm:p-6 dark:border-white/20 dark:bg-[#121215]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-zinc-950 dark:text-white" />
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                Founder Message Inbox ({ownerRecipient})
              </h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
              {unreadOwnerCount} unread · {ownerMessages.length} total
            </span>
          </div>

          {loadingInbox ? (
            <div className="flex items-center gap-2 py-6 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading founder messages...
            </div>
          ) : ownerMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              No feedback, support, or direct messages received yet for {ownerRecipient}.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {ownerMessages.map((msg) => {
                const linkedItem = msg.feedbackId
                  ? items.find((i) => i.id === msg.feedbackId)
                  : undefined;
                const isBusy = busyMessageId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-4 space-y-2.5 ${
                      msg.status === 'unread'
                        ? 'border-zinc-950 bg-white dark:border-white/50 dark:bg-[#09090B]'
                        : 'border-zinc-200 bg-white/70 dark:border-[#27272A] dark:bg-[#09090B]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-500">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="uppercase font-semibold text-zinc-900 dark:text-zinc-100">
                          {msg.source} · {msg.category}
                        </span>
                        <span>·</span>
                        <span>@{msg.senderUsername}</span>
                        {msg.senderEmail && (
                          <>
                            <span>·</span>
                            <span>{msg.senderEmail}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="uppercase">{msg.status}</span>
                        <span>·</span>
                        <span>{new Date(msg.createdAtMs).toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="text-sm font-semibold text-zinc-950 dark:text-white">
                      {msg.title}
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {msg.body}
                    </p>

                    {msg.ownerReply && (
                      <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200">
                        <span className="font-semibold">Your Reply:</span> {msg.ownerReply}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMarkMessageRead(msg)}
                          className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 cursor-pointer"
                        >
                          {msg.status === 'unread' ? 'Mark Read' : 'Mark Unread'}
                        </button>
                        {linkedItem && (
                          <select
                            aria-label="Roadmap status"
                            disabled={isBusy}
                            value={linkedItem.status}
                            onChange={(e) =>
                              void handleUpdateLinkedStatus(
                                msg,
                                e.target.value as FeedbackStatus
                              )
                            }
                            className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white cursor-pointer"
                          >
                            <option value="open">Status: Open</option>
                            <option value="planned">Status: Planned</option>
                            <option value="shipped">Status: Shipped</option>
                          </select>
                        )}
                      </div>

                      <form
                        onSubmit={(e) => void handleReplyToInboxMessage(e, msg.id)}
                        className="flex flex-1 min-w-[220px] max-w-md items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={replyDrafts[msg.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [msg.id]: e.target.value,
                            }))
                          }
                          placeholder="Reply directly..."
                          className="flex-1 h-8 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="h-8 rounded-md bg-zinc-950 px-2.5 text-[11px] font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
                        >
                          Reply
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={(e) => void handleSubmitNew(e)}
          className="mb-6 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-[#27272A] dark:bg-[#121215]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Send Feedback or Direct Note
            </h2>
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 text-xs dark:border-[#27272A] dark:bg-[#09090B]">
              <button
                type="button"
                onClick={() => setDeliveryMode('public')}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                  deliveryMode === 'public'
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500'
                }`}
              >
                Public Board + Founder Inbox
              </button>
              <button
                type="button"
                onClick={() => setDeliveryMode('direct')}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                  deliveryMode === 'direct'
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500'
                }`}
              >
                Private Direct Message
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Mail className="h-3.5 w-3.5" />
            <span>
              Delivered as a message to founder account oladoyeheritage445@gmail.com
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Concise title (e.g. Markdown bold highlight support)"
              className="sm:col-span-2 min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
              aria-label="Feedback category"
              className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Write your feedback or message..."
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[38px] rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-600 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[38px] rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Sending...' : deliveryMode === 'direct' ? 'Send Direct Message' : 'Post & Deliver'}
            </button>
          </div>
        </form>
      )}

      {sentNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white">
          <Check className="h-4 w-4 shrink-0" />
          <span>{sentNotice}</span>
        </div>
      )}

      {error && (
        <p role="alert" className="mb-4 text-xs font-medium text-zinc-900 dark:text-zinc-200">
          {error}
        </p>
      )}

      {/* Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#121215]">
          {STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as 'all' | FeedbackCategory)
          }
          aria-label="Filter feedback category"
          className="min-h-[36px] rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white cursor-pointer"
        >
          <option value="all">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading feedback board...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 p-12 text-center dark:border-[#27272A] dark:bg-[#121215]/40">
          <p className="text-sm font-medium text-zinc-950 dark:text-white">
            No public feedback posts yet.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Submit a feature idea or direct message—everything is routed straight to oladoyeheritage445@gmail.com.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredItems.map((item) => {
            const voted = Boolean(currentUserId && item.votes.includes(currentUserId));
            const isExpanded = expandedId === item.id;

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#27272A] dark:bg-[#121215]"
              >
                <div className="flex items-start gap-4">
                  <button
                    type="button"
                    onClick={() => void handleVote(item.id)}
                    aria-label={`Upvote "${item.title}"`}
                    className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border py-2 text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                      voted
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                    }`}
                  >
                    <ChevronUp className="h-4 w-4" />
                    <span className="font-bold">{item.votes.length}</span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase text-zinc-500">
                      <span className="text-zinc-800 dark:text-zinc-200 font-semibold">
                        {item.category}
                      </span>
                      <span>·</span>
                      <span>{item.status}</span>
                    </div>

                    <h2 className="mt-1 text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      {item.title}
                    </h2>
                    {item.description && (
                      <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenCreatorProfile(item.authorUsername)}
                          className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                        >
                          <User className="h-3 w-3" />@{item.authorUsername}
                        </button>
                        <span>·</span>
                        <span>{new Date(item.createdAtMs).toLocaleDateString()}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setExpandedId(isExpanded ? null : item.id);
                          setCommentText('');
                        }}
                        className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        {item.comments.length} {item.comments.length === 1 ? 'comment' : 'comments'}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-4 border-t border-zinc-200 pt-4 space-y-3 dark:border-[#27272A]">
                        {item.comments.length > 0 && (
                          <div className="space-y-2">
                            {item.comments.map((c) => (
                              <div
                                key={c.id}
                                className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-[#27272A] dark:bg-[#09090B]"
                              >
                                <div className="flex items-center justify-between gap-2 text-zinc-500">
                                  <span className="font-medium text-zinc-900 dark:text-zinc-200">
                                    @{c.authorUsername}
                                  </span>
                                  <span>{new Date(c.createdAtMs).toLocaleDateString()}</span>
                                </div>
                                <p className="mt-1 text-zinc-700 dark:text-zinc-300">{c.text}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => void handleSubmitComment(e, item.id)}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            maxLength={400}
                            value={commentText}
                            onChange={(e) => setCommentText(e.target.value)}
                            placeholder={
                              isSignedIn
                                ? 'Add a comment...'
                                : 'Sign in to leave a comment...'
                            }
                            className="flex-1 min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                          />
                          <button
                            type="submit"
                            disabled={submittingComment}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Reply
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
