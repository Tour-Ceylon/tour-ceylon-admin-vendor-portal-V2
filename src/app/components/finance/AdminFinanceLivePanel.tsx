import { useEffect, useState } from "react";
import {
  Wallet,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  RefreshCw,
  Loader2,
  ExternalLink,
  Send,
  FileCheck2,
  Building2,
  Upload,
  FileText,
  X,
  Maximize2,
} from "lucide-react";
import {
  getAdminFinanceOverview,
  listAdminPayouts,
  listAdminSettlements,
  createAdminPayout,
  markAdminPayoutPaid,
  reviewAdminSettlement,
  uploadOutgoingPayoutSlip,
  type AdminFinanceOverview,
  type VendorPayoutItem,
  type VendorSettlementItem,
} from "../api/financeApi";
import { formatMoney } from "../../lib/money";
import { useToast } from "../shared/Toast";
import {
  SlipPreviewModal,
  getSlipPreviewUrl,
  isPdfSlipUrl,
  isSafeSlipUrl,
  type SlipPreviewTarget,
} from "./SlipPreviewModal";

interface AdminFinanceLivePanelProps {
  mode?: "overview" | "payouts";
}

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function AdminFinanceLivePanel({ mode = "overview" }: AdminFinanceLivePanelProps) {
  const toast = useToast();
  const [overview, setOverview] = useState<AdminFinanceOverview | null>(null);
  const [payouts, setPayouts] = useState<VendorPayoutItem[]>([]);
  const [settlements, setSettlements] = useState<VendorSettlementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewSlip, setPreviewSlip] = useState<SlipPreviewTarget | null>(null);

  // Outgoing CEFT payout modal state
  const [payoutModal, setPayoutModal] = useState<{
    existingPayoutId?: string;
    existingReference?: string;
    vendorId: string;
    vendorName: string;
    bankSummary?: string | null;
    currency: string;
    maxAmount: number;
  } | null>(null);
  const [payoutForm, setPayoutForm] = useState({
    amount: "",
    bank_reference: "",
    receipt_url: "",
    receipt_sha256: "",
    slip_filename: "",
    notes: "",
  });
  const [uploadingPayoutSlip, setUploadingPayoutSlip] = useState(false);

  // Incoming bank deposit verification modal state
  const [reviewModal, setReviewModal] = useState<{
    settlement: VendorSettlementItem;
    action: "approve" | "reject";
  } | null>(null);
  const [reviewForm, setReviewForm] = useState({
    verified_amount: "",
    bank_reference: "",
    notes: "",
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, po, st] = await Promise.all([
        getAdminFinanceOverview(),
        listAdminPayouts(),
        listAdminSettlements(),
      ]);
      setOverview(ov);
      setPayouts(po.payouts || []);
      setSettlements(st.settlements || []);
    } catch (err: any) {
      toast.error("Could not load live finance data", err?.message || "Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openPayoutModal = (
    vendorId: string,
    vendorName: string,
    currency: string,
    amount: number,
    bankSummary?: string | null,
    existing?: { id: string; reference: string; notes?: string | null }
  ) => {
    setPayoutModal({
      existingPayoutId: existing?.id,
      existingReference: existing?.reference,
      vendorId,
      vendorName,
      bankSummary,
      currency,
      maxAmount: amount,
    });
    setPayoutForm({
      amount: String(amount),
      bank_reference: "",
      receipt_url: "",
      receipt_sha256: "",
      slip_filename: "",
      notes: existing?.notes || "",
    });
  };

  const handleUploadOutgoingSlip = async (file: File | null) => {
    if (!file || !payoutModal) return;
    setUploadingPayoutSlip(true);
    try {
      const uploaded = await uploadOutgoingPayoutSlip(payoutModal.vendorId, file);
      setPayoutForm((prev) => ({
        ...prev,
        receipt_url: uploaded.receipt_url,
        receipt_sha256: uploaded.receipt_sha256,
        slip_filename: uploaded.filename || file.name,
      }));
      toast.success("Payout Slip Uploaded", "Stored securely in outgoing slips folder.");
    } catch (err: any) {
      toast.error("Upload Failed", err?.message || "Could not upload outgoing payout slip.");
    } finally {
      setUploadingPayoutSlip(false);
    }
  };

  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutModal) return;
    const amt = Number(payoutForm.amount);
    if (!payoutForm.bank_reference.trim() || Number.isNaN(amt) || amt <= 0) {
      toast.error("Missing Fields", "Enter a valid payout amount and CEFT bank reference.");
      return;
    }
    const key = payoutModal.existingPayoutId || `${payoutModal.vendorId}-${payoutModal.currency}`;
    setBusyId(key);
    try {
      let targetPayoutId = payoutModal.existingPayoutId;
      if (!targetPayoutId) {
        const { payout } = await createAdminPayout({
          vendor_id: payoutModal.vendorId,
          currency: payoutModal.currency,
          amount: amt,
          notes: payoutForm.notes || undefined,
        });
        targetPayoutId = payout.id;
      }
      await markAdminPayoutPaid(targetPayoutId, {
        bank_reference: payoutForm.bank_reference.trim(),
        receipt_url: payoutForm.receipt_url || undefined,
        receipt_sha256: payoutForm.receipt_sha256 || undefined,
        notes: payoutForm.notes || undefined,
      });
      toast.success(
        "Payout Recorded",
        `Marked ${formatMoney(amt, payoutModal.currency)} paid to ${payoutModal.vendorName} (Ref: ${payoutForm.bank_reference.trim()}).`
      );
      setPayoutModal(null);
      await loadAll();
    } catch (err: any) {
      toast.error("Payout Failed", err?.message || "Could not record payout.");
    } finally {
      setBusyId(null);
    }
  };

  const openReviewModal = (settlement: VendorSettlementItem, action: "approve" | "reject") => {
    setReviewModal({ settlement, action });
    setReviewForm({
      verified_amount: String(settlement.amount),
      bank_reference: settlement.bank_reference || "",
      notes: "",
    });
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    const { settlement, action } = reviewModal;
    const approve = action === "approve";
    setBusyId(settlement.id);
    try {
      const verifiedNum = approve ? Number(reviewForm.verified_amount) : undefined;
      await reviewAdminSettlement(settlement.id, {
        approve,
        verified_amount: verifiedNum && !Number.isNaN(verifiedNum) ? verifiedNum : undefined,
        bank_reference: approve ? reviewForm.bank_reference.trim() || undefined : undefined,
        notes: reviewForm.notes.trim() || (!approve ? "Receipt could not be verified on bank statement" : undefined),
      });
      toast.success(
        approve ? "Deposit Verified" : "Deposit Rejected",
        approve
          ? `Credited ${formatMoney(verifiedNum || settlement.amount, settlement.currency)} to ${settlement.vendor_name}'s ledger.`
          : `Rejected deposit ${settlement.reference}.`
      );
      setReviewModal(null);
      await loadAll();
    } catch (err: any) {
      toast.error("Review Failed", err?.message || "Could not review settlement.");
    } finally {
      setBusyId(null);
    }
  };

  const currencies = overview ? Object.keys(overview.totals_by_currency) : [];
  const pendingDeposits = settlements.filter((s) => s.status === "submitted");
  const vendorsReadyForPayout = (overview?.vendor_summaries || []).filter(
    (v) => v.available_for_payout > 0
  );

  const cardStyle = {
    background: "var(--bg-panel)",
    border: "1px solid var(--border-light)",
    boxShadow: "var(--shadow-sm)",
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-[22px] font-bold flex items-center gap-2.5"
            style={{ color: "var(--text-primary)" }}
          >
            {mode === "overview" ? (
              <Wallet size={22} className="text-emerald-500" />
            ) : (
              <FileCheck2 size={22} className="text-blue-500" />
            )}
            {mode === "overview" ? "Finance Overview" : "Payouts & Commission Receipts"}
          </h1>
          <p className="text-xs mt-1" style={{ color: "var(--text-tertiary)" }}>
            {mode === "overview"
              ? `Live ledger across all vendors (${overview?.commission_rate_percent ?? 15}% platform commission • 24h post-check-in escrow)`
              : "Verify vendor bank deposit receipts and record CEFT bank payouts"}
          </p>
        </div>
        <button
          onClick={loadAll}
          disabled={loading}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-opacity hover:opacity-85 disabled:opacity-50"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            color: "var(--text-primary)",
          }}
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {loading && !overview ? (
        <div
          className="rounded-2xl p-10 flex items-center justify-center gap-2 text-xs"
          style={{ ...cardStyle, color: "var(--text-tertiary)" }}
        >
          <Loader2 size={16} className="animate-spin" /> Loading live ledger from server...
        </div>
      ) : (
        <>
          {/* Per-Currency Platform Totals (Overview Mode) */}
          {mode === "overview" && (
            <div className="rounded-2xl p-6 space-y-4" style={cardStyle}>
              <h2
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: "var(--text-tertiary)" }}
              >
                Platform Totals by Currency
              </h2>
              {currencies.length === 0 ? (
                <div
                  className="rounded-xl p-6 text-center text-xs border border-dashed"
                  style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                >
                  No live ledger entries yet. Capture an online PayHere booking or mark a Pay-at-Property
                  booking as Paid On Site to see real balances here.
                </div>
              ) : (
                <div className="space-y-3">
                  {currencies.map((cur) => {
                    const t = overview!.totals_by_currency[cur];
                    return (
                      <div key={cur} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        <div
                          className="rounded-xl p-4"
                          style={{ border: "1px solid var(--border-light)", background: "var(--bg-subtle)" }}
                        >
                          <p className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-tertiary)" }}>
                            Gross Volume ({cur})
                          </p>
                          <p className="text-lg font-bold mt-1" style={{ color: "var(--text-primary)" }}>
                            {formatMoney(t.gmv, cur)}
                          </p>
                        </div>
                        <div className="rounded-xl p-4 border border-emerald-500/30 bg-emerald-500/10">
                          <p className="text-[11px] font-semibold uppercase text-emerald-500">
                            Platform Commission
                          </p>
                          <p className="text-lg font-bold mt-1" style={{ color: "var(--text-primary)" }}>
                            {formatMoney(t.platform_commission, cur)}
                          </p>
                        </div>
                        <div className="rounded-xl p-4 border border-amber-500/30 bg-amber-500/10">
                          <p className="text-[11px] font-semibold uppercase text-amber-500 flex items-center gap-1">
                            <Clock size={12} /> Held in Escrow
                          </p>
                          <p className="text-lg font-bold mt-1" style={{ color: "var(--text-primary)" }}>
                            {formatMoney(t.escrow_held, cur)}
                          </p>
                        </div>
                        <div className="rounded-xl p-4 border border-blue-500/30 bg-blue-500/10">
                          <p className="text-[11px] font-semibold uppercase text-blue-500">
                            Payable to Vendors
                          </p>
                          <p className="text-lg font-bold mt-1" style={{ color: "var(--text-primary)" }}>
                            {formatMoney(t.payable_to_vendors, cur)}
                          </p>
                        </div>
                        <div className="rounded-xl p-4 border border-red-500/30 bg-red-500/10">
                          <p className="text-[11px] font-semibold uppercase text-red-500 flex items-center gap-1">
                            <AlertTriangle size={12} /> Owed by Vendors
                          </p>
                          <p className="text-lg font-bold mt-1" style={{ color: "var(--text-primary)" }}>
                            {formatMoney(t.commission_owed_by_vendors, cur)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Pending Bank Deposit Receipts Queue (Shown on Both, Emphasized on Payouts) */}
          {(pendingDeposits.length > 0 || mode === "payouts") && (
            <div className="rounded-2xl p-6 space-y-4" style={cardStyle}>
              <div className="flex items-center justify-between">
                <h2
                  className="text-xs font-bold uppercase tracking-wider flex items-center gap-2"
                  style={{ color: pendingDeposits.length > 0 ? "#f59e0b" : "var(--text-tertiary)" }}
                >
                  <FileCheck2 size={14} />
                  Pending Vendor Bank Deposit Receipts ({pendingDeposits.length})
                </h2>
              </div>

              {pendingDeposits.length === 0 ? (
                <div
                  className="rounded-xl p-5 text-center text-xs border border-dashed"
                  style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                >
                  No pending bank deposit receipts awaiting verification.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pendingDeposits.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 border border-amber-500/30 bg-amber-500/5"
                    >
                      <div className="text-xs space-y-1">
                        <div className="font-bold" style={{ color: "var(--text-primary)" }}>
                          {s.vendor_name} — {formatMoney(s.amount, s.currency)}{" "}
                          <span className="font-mono opacity-70">({s.reference})</span>
                        </div>
                        <div style={{ color: "var(--text-secondary)" }}>
                          Bank Ref: <strong className="font-mono">{s.bank_reference || "N/A"}</strong>
                          {s.transfer_date && <> • Transfer Date: <strong>{s.transfer_date}</strong></>}
                          {s.created_at && <> • Submitted {formatDate(s.created_at)}</>}
                          {isSafeHttpUrl(s.receipt_url) && (
                            <>
                              {" • "}
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewSlip({
                                    url: s.receipt_url!,
                                    title: `Incoming Bank Slip — ${s.reference}`,
                                    subtitle: `${s.vendor_name} • ${formatMoney(s.amount, s.currency)} • Ref: ${s.bank_reference || "N/A"}`,
                                  })
                                }
                                className="text-blue-500 hover:underline inline-flex items-center gap-1 font-semibold"
                              >
                                View Slip <Maximize2 size={11} />
                              </button>
                            </>
                          )}
                        </div>
                        {s.notes && (
                          <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                            Note: {s.notes}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={busyId === s.id}
                          onClick={() => openReviewModal(s, "approve")}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 size={13} /> Verify &amp; Credit
                        </button>
                        <button
                          disabled={busyId === s.id}
                          onClick={() => openReviewModal(s, "reject")}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/15 text-red-500 border border-red-500/30 hover:bg-red-500/25 flex items-center gap-1 disabled:opacity-50"
                        >
                          <XCircle size={13} /> Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Vendor Account Balances Table */}
          <div className="rounded-2xl p-6 space-y-4" style={cardStyle}>
            <h2
              className="text-xs font-bold uppercase tracking-wider flex items-center gap-2"
              style={{ color: "var(--text-tertiary)" }}
            >
              <Building2 size={14} />
              {mode === "overview"
                ? `Vendor Account Balances (${overview?.vendor_summaries.length ?? 0})`
                : `Vendors Ready for CEFT Payout (${vendorsReadyForPayout.length})`}
            </h2>

            {(mode === "overview" ? overview?.vendor_summaries || [] : vendorsReadyForPayout).length === 0 ? (
              <div
                className="rounded-xl p-5 text-center text-xs border border-dashed"
                style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
              >
                {mode === "overview"
                  ? "No vendor ledger activity yet."
                  : "No vendors currently have an available balance ready for payout."}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
                <table className="w-full text-xs">
                  <thead>
                    <tr
                      className="border-b text-left"
                      style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                    >
                      <th className="py-2.5 px-3">Vendor</th>
                      <th className="py-2.5 px-3">Bank Account</th>
                      <th className="py-2.5 px-3 text-right">Escrow</th>
                      <th className="py-2.5 px-3 text-right">Available</th>
                      <th className="py-2.5 px-3 text-right">Owed to Us</th>
                      <th className="py-2.5 px-3 text-right">Paid Out</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(mode === "overview" ? overview?.vendor_summaries || [] : vendorsReadyForPayout).map((v) => {
                      const rowKey = `${v.vendor_id}-${v.currency}`;
                      return (
                        <tr
                          key={rowKey}
                          className="border-b last:border-0"
                          style={{ borderColor: "var(--border-light)" }}
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-bold" style={{ color: "var(--text-primary)" }}>
                              {v.vendor_name}
                            </div>
                            <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                              {v.vendor_email}
                            </div>
                          </td>
                          <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>
                            {v.bank_summary || <span className="text-amber-500">Not added</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium text-amber-500">
                            {formatMoney(v.pending_escrow, v.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-500">
                            {formatMoney(v.available_for_payout, v.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-red-500">
                            {v.commission_owed > 0 ? formatMoney(v.commission_owed, v.currency) : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right" style={{ color: "var(--text-secondary)" }}>
                            {formatMoney(v.total_paid_out, v.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {v.available_for_payout > 0 ? (
                              <button
                                disabled={busyId === rowKey}
                                onClick={() =>
                                  openPayoutModal(
                                    v.vendor_id,
                                    v.vendor_name,
                                    v.currency,
                                    v.available_for_payout,
                                    v.bank_summary
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                {busyId === rowKey ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : (
                                  <Send size={12} />
                                )}
                                Pay Out (CEFT)
                              </button>
                            ) : (
                              <span className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                Settled
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Commission Settlement History (Payouts Mode) */}
          {mode === "payouts" && (
            <div className="rounded-2xl p-6 space-y-4" style={cardStyle}>
              <h2
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: "var(--text-tertiary)" }}
              >
                Vendor Commission Settlements History ({settlements.length})
              </h2>
              {settlements.length === 0 ? (
                <div
                  className="rounded-xl p-5 text-center text-xs border border-dashed"
                  style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                >
                  No vendor commission settlements recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
                  <table className="w-full text-xs">
                    <thead>
                      <tr
                        className="border-b text-left"
                        style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                      >
                        <th className="py-2.5 px-3">Ref</th>
                        <th className="py-2.5 px-3">Vendor</th>
                        <th className="py-2.5 px-3">Method</th>
                        <th className="py-2.5 px-3">Bank Ref / Receipt</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settlements.map((s) => (
                        <tr
                          key={s.id}
                          className="border-b last:border-0"
                          style={{ borderColor: "var(--border-light)" }}
                        >
                          <td className="py-2.5 px-3 font-mono font-semibold" style={{ color: "var(--text-primary)" }}>
                            {s.reference}
                          </td>
                          <td className="py-2.5 px-3" style={{ color: "var(--text-primary)" }}>
                            {s.vendor_name}
                          </td>
                          <td className="py-2.5 px-3 capitalize" style={{ color: "var(--text-secondary)" }}>
                            {s.method.replace("_", " ")}
                          </td>
                          <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>
                            <span className="font-mono">{s.bank_reference || "—"}</span>
                            {isSafeHttpUrl(s.receipt_url) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewSlip({
                                    url: s.receipt_url!,
                                    title: `Incoming Bank Slip — ${s.reference}`,
                                    subtitle: `${s.vendor_name} • ${formatMoney(s.amount, s.currency)} • Ref: ${s.bank_reference || "N/A"}`,
                                  })
                                }
                                className="ml-2 text-blue-500 hover:underline inline-flex items-center gap-0.5 font-semibold"
                              >
                                Slip <Maximize2 size={10} />
                              </button>
                            )}
                          </td>
                          <td className="py-2.5 px-3 capitalize font-semibold">
                            <span
                              className={
                                s.status === "paid" || s.status === "verified"
                                  ? "text-emerald-500"
                                  : s.status === "rejected"
                                  ? "text-red-500"
                                  : "text-amber-500"
                              }
                            >
                              {s.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3" style={{ color: "var(--text-tertiary)" }}>
                            {formatDate(s.paid_at || s.reviewed_at || s.created_at)}
                          </td>
                          <td
                            className="py-2.5 px-3 text-right font-bold"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {formatMoney(s.amount, s.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Recorded CEFT Payout History */}
          <div className="rounded-2xl p-6 space-y-4" style={cardStyle}>
            <h2
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: "var(--text-tertiary)" }}
            >
              Recorded CEFT Payout History ({payouts.length})
            </h2>
            {payouts.length === 0 ? (
              <div
                className="rounded-xl p-5 text-center text-xs border border-dashed"
                style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
              >
                No CEFT payouts have been recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
                <table className="w-full text-xs">
                  <thead>
                    <tr
                      className="border-b text-left"
                      style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                    >
                      <th className="py-2.5 px-3">Ref</th>
                      <th className="py-2.5 px-3">Vendor</th>
                      <th className="py-2.5 px-3">CEFT Ref</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payouts.map((p) => (
                      <tr
                        key={p.id}
                        className="border-b last:border-0"
                        style={{ borderColor: "var(--border-light)" }}
                      >
                        <td className="py-2.5 px-3 font-mono font-semibold" style={{ color: "var(--text-primary)" }}>
                          {p.reference}
                        </td>
                        <td className="py-2.5 px-3" style={{ color: "var(--text-primary)" }}>
                          {p.vendor_name}
                        </td>
                        <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>
                          <span className="font-mono">{p.bank_reference || "—"}</span>
                          {isSafeHttpUrl(p.receipt_url) && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewSlip({
                                  url: p.receipt_url!,
                                  title: `Outgoing Payout Slip — ${p.reference}`,
                                  subtitle: `${p.vendor_name} • ${formatMoney(p.amount, p.currency)} • CEFT Ref: ${p.bank_reference || "N/A"}`,
                                })
                              }
                              className="ml-2 text-blue-500 hover:underline inline-flex items-center gap-0.5 font-semibold"
                            >
                              Slip <Maximize2 size={10} />
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-3 capitalize font-semibold">
                          <span
                            className={
                              p.status === "paid"
                                ? "text-emerald-500"
                                : p.status === "failed"
                                ? "text-red-500"
                                : p.status === "processing"
                                ? "text-blue-500"
                                : "text-amber-500"
                            }
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3" style={{ color: "var(--text-tertiary)" }}>
                          {formatDate(p.paid_at || p.created_at)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold" style={{ color: "var(--text-primary)" }}>
                          {formatMoney(p.amount, p.currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {p.status === "pending" ? (
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() =>
                                openPayoutModal(
                                  p.vendor_id,
                                  p.vendor_name,
                                  p.currency,
                                  p.amount,
                                  p.bank_snapshot
                                    ? `${p.bank_snapshot.bank_name || ""} ••••${String(p.bank_snapshot.account_number || "").slice(-4)}`
                                    : null,
                                  { id: p.id, reference: p.reference, notes: p.notes }
                                )
                              }
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30 hover:bg-amber-500/25 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <CheckCircle2 size={11} /> Mark Paid
                            </button>
                          ) : (
                            <span className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Verify Incoming Bank Deposit Slip Modal */}
      {reviewModal && (() => {
        const s = reviewModal.settlement;
        const approve = reviewModal.action === "approve";
        const previousVerified = settlements
          .filter((item) => item.vendor_id === s.vendor_id && item.id !== s.id && (item.status === "verified" || item.status === "paid"))
          .slice(0, 3);
        const isPdf = isPdfSlipUrl(s.receipt_url);
        const slipImgUrl = getSlipPreviewUrl(s.receipt_url, 1);

        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={handleConfirmReview}
              className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {approve ? "Verify Incoming Bank Slip" : "Reject Bank Deposit Slip"} ({s.reference})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {s.vendor_name} • Submitted {formatMoney(s.amount, s.currency)} • Ref:{" "}
                    <span className="font-mono font-semibold text-slate-800">{s.bank_reference || "N/A"}</span>
                    {s.transfer_date && <> • Date: <strong>{s.transfer_date}</strong></>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X size={16} />
                </button>
              </div>

              {isSafeSlipUrl(s.receipt_url) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="relative group">
                    <img
                      src={slipImgUrl}
                      alt={`Bank slip ${s.reference}`}
                      onClick={() =>
                        setPreviewSlip({
                          url: s.receipt_url!,
                          title: `Incoming Bank Slip — ${s.reference}`,
                          subtitle: `${s.vendor_name} • ${formatMoney(s.amount, s.currency)} • Ref: ${s.bank_reference || "N/A"}`,
                        })
                      }
                      className="w-full max-h-64 object-contain rounded-lg bg-white border border-slate-200 cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSlip({
                          url: s.receipt_url!,
                          title: `Incoming Bank Slip — ${s.reference}`,
                          subtitle: `${s.vendor_name} • ${formatMoney(s.amount, s.currency)} • Ref: ${s.bank_reference || "N/A"}`,
                        })
                      }
                      className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/85 hover:bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 shadow"
                    >
                      <Maximize2 size={11} /> Maximize
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      {isPdf && <FileText size={12} className="text-blue-600" />}
                      {isPdf ? "PDF Slip (Page 1 Preview — click Maximize to zoom or switch pages)" : "Click image to zoom & inspect"}
                    </span>
                    <a
                      href={slipImgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      New Tab <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              )}

              {previousVerified.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-900 space-y-1">
                  <p className="font-bold">Recent verified slips from {s.vendor_name} (check for old/duplicate slips):</p>
                  {previousVerified.map((pv) => (
                    <div key={pv.id} className="flex items-center justify-between font-mono text-[11px]">
                      <span>{pv.reference} • {pv.bank_reference || "PayHere"} ({pv.transfer_date || formatDate(pv.paid_at)})</span>
                      <span className="font-bold">{formatMoney(pv.amount, pv.currency)}</span>
                    </div>
                  ))}
                </div>
              )}

              {approve && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirmed Bank Amount ({s.currency}) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={reviewForm.verified_amount}
                        onChange={(e) => setReviewForm({ ...reviewForm, verified_amount: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Bank Statement Reference *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. CEFT / Statement Ref"
                        value={reviewForm.bank_reference}
                        onChange={(e) => setReviewForm({ ...reviewForm, bank_reference: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 font-mono"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Enter the exact amount &amp; reference from your company bank statement. Duplicate references are automatically blocked to catch reused slips.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {approve ? "Verification Note (optional)" : "Rejection Reason *"}
                </label>
                <textarea
                  rows={2}
                  required={!approve}
                  placeholder={
                    approve
                      ? "e.g. Confirmed credit on Commercial Bank statement"
                      : "e.g. Transfer not found on bank statement / blurry slip"
                  }
                  value={reviewForm.notes}
                  onChange={(e) => setReviewForm({ ...reviewForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === s.id}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-bold disabled:opacity-50 ${
                    approve ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {busyId === s.id ? "Saving..." : approve ? "Approve & Credit Ledger" : "Reject Slip"}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Record Outgoing CEFT Payout Modal */}
      {payoutModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPayout}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Record Outgoing CEFT Payout</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paying <strong>{payoutModal.vendorName}</strong>
                  {payoutModal.bankSummary && <> • {payoutModal.bankSummary}</>}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payout Amount ({payoutModal.currency}) *
              </label>
                <input
                type="number"
                step="0.01"
                max={payoutModal.maxAmount}
                required
                disabled={Boolean(payoutModal.existingPayoutId)}
                value={payoutForm.amount}
                onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 disabled:bg-slate-100"
              />
              <p className="text-[11px] text-slate-500 mt-0.5">
                Max available: {formatMoney(payoutModal.maxAmount, payoutModal.currency)}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CEFT / Bank Transfer Reference *</label>
              <input
                type="text"
                required
                placeholder="e.g. CEFT-OUT-20261214-44102"
                value={payoutForm.bank_reference}
                onChange={(e) => setPayoutForm({ ...payoutForm, bank_reference: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Upload Outgoing Payout Slip (JPG, PNG, WebP, or PDF)
              </label>
              {payoutForm.receipt_url ? (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getSlipPreviewUrl(payoutForm.receipt_url, 1)}
                      alt="Outgoing payout slip preview"
                      onClick={() =>
                        setPreviewSlip({
                          url: payoutForm.receipt_url,
                          title: `Outgoing CEFT Payout Slip — ${payoutModal.vendorName}`,
                          subtitle: payoutForm.slip_filename || "Uploaded slip",
                        })
                      }
                      className="w-11 h-11 rounded-lg object-cover border border-emerald-200 bg-white shrink-0 cursor-zoom-in"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-900 truncate">
                        {payoutForm.slip_filename || "Outgoing payout slip uploaded"}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSlip({
                            url: payoutForm.receipt_url,
                            title: `Outgoing CEFT Payout Slip — ${payoutModal.vendorName}`,
                            subtitle: payoutForm.slip_filename || "Uploaded slip",
                          })
                        }
                        className="text-[11px] text-emerald-700 hover:underline inline-flex items-center gap-1 font-semibold"
                      >
                        Preview &amp; Maximize <Maximize2 size={10} />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPayoutForm((prev) => ({ ...prev, receipt_url: "", receipt_sha256: "", slip_filename: "" }))
                    }
                    className="p-1 text-slate-500 hover:text-red-600"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/70 px-4 py-4 cursor-pointer">
                  {uploadingPayoutSlip ? (
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Loader2 size={14} className="animate-spin" /> Uploading to outgoing slips folder...
                    </span>
                  ) : (
                    <>
                      <Upload size={18} className="text-slate-500" />
                      <span className="text-xs font-semibold text-slate-700">Click to attach CEFT payout slip</span>
                      <span className="text-[11px] text-slate-500">Saved separately under finance-slips/outgoing</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={uploadingPayoutSlip}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      void handleUploadOutgoingSlip(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes (optional)</label>
              <textarea
                rows={2}
                placeholder="e.g. Weekly CEFT payout batch"
                value={payoutForm.notes}
                onChange={(e) => setPayoutForm({ ...payoutForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayoutModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingPayoutSlip || busyId === `${payoutModal.vendorId}-${payoutModal.currency}`}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {busyId === `${payoutModal.vendorId}-${payoutModal.currency}` ? "Recording..." : "Mark Payout Paid"}
              </button>
            </div>
          </form>
        </div>
      )}
      <SlipPreviewModal slip={previewSlip} onClose={() => setPreviewSlip(null)} />
    </div>
  );
}
