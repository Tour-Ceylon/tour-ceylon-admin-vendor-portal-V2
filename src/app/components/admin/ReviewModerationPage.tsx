import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageSquareQuote, Reply, Star } from "lucide-react";
import {
  listReviews,
  replyToReview,
  setReviewStatus,
  type ModeratedReview,
  type ReviewStatus,
} from "../api/adminOpsApi";
import { useToast } from "../shared/Toast";

const TABS: Array<{ id: ReviewStatus | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "published", label: "Published" },
  { id: "pending", label: "Pending" },
  { id: "hidden", label: "Hidden" },
];

/** Guest-review moderation & partner response console. */
export function ReviewModerationPage() {
  const toast = useToast();
  const [tab, setTab] = useState<ReviewStatus | "all">("all");
  const [reviews, setReviews] = useState<ModeratedReview[] | null>(null);
  const [total, setTotal] = useState(0);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replySaving, setReplySaving] = useState(false);

  const load = useCallback(async () => {
    setReviews(null);
    try {
      const result = await listReviews(tab);
      setReviews(result.items);
      setTotal(result.total);
    } catch (err) {
      setReviews([]);
      toast.error("Could not load reviews", err instanceof Error ? err.message : "Please try again.");
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  async function change(review: ModeratedReview, status: ReviewStatus) {
    try {
      await setReviewStatus(review.id, status);
      toast.success(
        status === "published"
          ? "Review published"
          : status === "hidden"
            ? "Review hidden"
            : "Review set to pending",
      );
      await load();
    } catch (err) {
      toast.error("Could not update the review", err instanceof Error ? err.message : "Please try again.");
    }
  }

  async function submitReply(review: ModeratedReview) {
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) return;
    setReplySaving(true);
    try {
      await replyToReview(review.id, trimmed);
      toast.success("Partner response saved");
      setReplyingId(null);
      setReplyDraft("");
      await load();
    } catch (err) {
      toast.error("Could not save response", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setReplySaving(false);
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[960px]">
      <div>
        <div className="flex items-center gap-2 mb-1" style={{ color: "var(--accent-navy-light)" }}>
          <MessageSquareQuote size={15} />
          <span className="text-[11px] uppercase tracking-widest font-semibold">Moderation</span>
        </div>
        <h1 className="text-[20px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
          Verified Guest Reviews
        </h1>
        <p className="text-[12px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
          Verified guest reviews auto-publish on listing pages. Hide spam or post an official partner reply below.
        </p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="px-3 py-1.5 rounded-lg text-[12px]"
            style={{
              background: tab === t.id ? "var(--accent-navy)" : "var(--bg-panel)",
              color: tab === t.id ? "white" : "var(--text-secondary)",
              border: "1px solid var(--border-light)",
              fontWeight: tab === t.id ? 600 : 400,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", borderRadius: 12 }}>
        {reviews === null && (
          <div className="p-6 flex justify-center">
            <Loader2 className="animate-spin" size={18} />
          </div>
        )}
        {reviews?.length === 0 && (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--text-tertiary)" }}>
            <p>No reviews in this view yet.</p>
            <p className="mt-1 text-[12px]">
              Verified reviews submitted by guests from their bookings or listing pages will appear here automatically.
            </p>
          </div>
        )}
        {reviews?.map((review) => {
          const isEditingReply = replyingId === review.id;
          return (
            <div
              key={review.id}
              className="p-4 space-y-3"
              style={{ borderBottom: "1px solid var(--border-light)" }}
            >
              <div className="flex flex-wrap gap-3 justify-between items-start">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[12px] font-semibold" style={{ color: "var(--text-primary)" }}>
                      <Star size={13} fill="#f59e0b" color="#f59e0b" /> {review.rating}/5
                    </span>
                    <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {review.title || "(no headline)"}
                    </p>
                    {review.is_verified_booking !== false && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500">
                        <CheckCircle2 size={10} /> Verified
                      </span>
                    )}
                  </div>
                  <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                    {review.listing_title ?? "Unknown listing"} · {review.reviewer_name || review.user_email || "Verified guest"}
                    {review.booking_reference ? ` · Ref ${review.booking_reference}` : ""}
                  </p>
                  {review.comment && (
                    <p className="text-[13px] pt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      &ldquo;{review.comment}&rdquo;
                    </p>
                  )}
                </div>
                <div className="flex gap-2 items-center shrink-0">
                  <span
                    className="text-[11px] capitalize px-2 py-0.5 rounded"
                    style={{ background: "var(--input-background)", color: "var(--text-secondary)" }}
                  >
                    {review.status}
                  </span>
                  <button
                    onClick={() => {
                      setReplyingId(isEditingReply ? null : review.id);
                      setReplyDraft(review.vendor_reply || "");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px]"
                    style={{ border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                  >
                    <Reply size={12} /> {review.vendor_reply ? "Edit reply" : "Reply"}
                  </button>
                  {review.status !== "published" && (
                    <button
                      onClick={() => change(review, "published")}
                      className="px-3 py-1.5 rounded-lg text-[12px] bg-emerald-600 text-white"
                    >
                      Publish
                    </button>
                  )}
                  {review.status !== "hidden" && (
                    <button
                      onClick={() => change(review, "hidden")}
                      className="px-3 py-1.5 rounded-lg text-[12px]"
                      style={{ border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                    >
                      Hide
                    </button>
                  )}
                </div>
              </div>

              {review.vendor_reply && !isEditingReply && (
                <div
                  className="rounded-lg p-3 text-[12px]"
                  style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                >
                  <p className="text-[10px] uppercase tracking-wider font-semibold mb-1" style={{ color: "var(--accent-navy-light)" }}>
                    Partner Response
                  </p>
                  <p style={{ color: "var(--text-secondary)" }}>{review.vendor_reply}</p>
                </div>
              )}

              {isEditingReply && (
                <div className="space-y-2 pt-1">
                  <textarea
                    rows={3}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Write an official public reply shown beneath this review..."
                    className="w-full rounded-lg p-2.5 text-[12px] outline-none"
                    style={{
                      background: "var(--input-background)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-light)",
                    }}
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => {
                        setReplyingId(null);
                        setReplyDraft("");
                      }}
                      className="px-3 py-1.5 rounded-lg text-[12px]"
                      style={{ border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                    >
                      Cancel
                    </button>
                    <button
                      disabled={replySaving || replyDraft.trim().length < 2}
                      onClick={() => submitReply(review)}
                      className="px-3 py-1.5 rounded-lg text-[12px] text-white disabled:opacity-50"
                      style={{ background: "var(--accent-navy)" }}
                    >
                      {replySaving ? "Saving..." : "Save Reply"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {total > 0 && (
        <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
          Showing {reviews?.length ?? 0} of {total} review{total === 1 ? "" : "s"}.
        </p>
      )}
    </div>
  );
}
