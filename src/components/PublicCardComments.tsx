import React, { useEffect, useState } from 'react';
import { Loader2, MessageCircle, Send } from 'lucide-react';
import {
  apiCreatePublicCardComment,
  apiGetPublicCardComments,
  PublicCardComment,
} from '../services/cardRepository';

interface PublicCardCommentsProps {
  cardId: string;
  serverToken?: string | null;
  onRequireSignIn: () => void;
}

export const PublicCardComments: React.FC<PublicCardCommentsProps> = ({
  cardId,
  serverToken,
  onRequireSignIn,
}) => {
  const [comments, setComments] = useState<PublicCardComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadComments = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setComments(await apiGetPublicCardComments(cardId));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Comments could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setComments([]);
    setLoading(true);
    setLoadError(null);
    void apiGetPublicCardComments(cardId)
      .then((result) => {
        if (active) setComments(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Comments could not be loaded.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cardId]);

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!serverToken) {
      onRequireSignIn();
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const comment = await apiCreatePublicCardComment(serverToken, cardId, text);
      setComments((existing) => [...existing, comment].slice(-100));
      setText('');
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Your comment could not be posted.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="public-card-comments-heading"
      className="mt-6 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#27272A] dark:bg-[#121215]"
    >
      <h2
        id="public-card-comments-heading"
        className="flex items-center gap-2 text-base font-semibold text-zinc-950 dark:text-white"
      >
        <MessageCircle className="size-4" />
        Comments
      </h2>

      <form onSubmit={(event) => void submitComment(event)} className="mt-4">
        <label htmlFor="public-card-comment" className="sr-only">
          Write a comment
        </label>
        <textarea
          id="public-card-comment"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={280}
          rows={3}
          placeholder="Share a thoughtful response…"
          className="w-full resize-y rounded-xl border border-zinc-200 bg-transparent px-3 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-zinc-500 dark:border-[#333338] dark:text-zinc-100"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-zinc-500">{text.length}/280</span>
          {serverToken ? (
            <button
              type="submit"
              disabled={!text.trim() || submitting}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950"
            >
              {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              {submitting ? 'Posting…' : 'Post comment'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="inline-flex min-h-9 items-center rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950"
            >
              Sign in to comment
            </button>
          )}
        </div>
        {submitError && (
          <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
            {submitError}
          </p>
        )}
      </form>

      <div className="mt-5 border-t border-zinc-100 pt-4 dark:border-[#27272A]">
        {loading ? (
          <p className="flex items-center gap-2 py-2 text-sm text-zinc-500" role="status">
            <Loader2 className="size-4 animate-spin" />
            Loading comments…
          </p>
        ) : loadError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <p role="alert">{loadError}</p>
            <button type="button" onClick={() => void loadComments()} className="font-medium underline">
              Try again
            </button>
          </div>
        ) : comments.length === 0 ? (
          <p className="py-2 text-sm text-zinc-500">No comments yet. Start the conversation.</p>
        ) : (
          <ul className="space-y-4">
            {comments.map((comment) => (
              <li key={comment.id} className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    @{comment.authorUsername}
                  </span>
                  <time
                    dateTime={new Date(comment.createdAtMs).toISOString()}
                    className="text-xs text-zinc-500"
                  >
                    {new Date(comment.createdAtMs).toLocaleDateString()}
                  </time>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {comment.text}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
