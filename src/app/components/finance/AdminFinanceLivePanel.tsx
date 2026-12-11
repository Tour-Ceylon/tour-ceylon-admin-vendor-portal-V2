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
} from "lucide-react";
import {
  getAdminFinanceOverview,
  listAdminPayouts,
  listAdminSettlements,
  createAdminPayout,
  markAdminPayoutPaid,
  reviewAdminSettlement,
  type AdminFinanceOverview,
  type VendorPayoutItem,
  type VendorSettlementItem,
} from "../api/financeApi";
import { formatMoney } from "../../lib/money";
import { useToast } from "../shared/Toast";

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

  const handlePayOutVendor = async (
    vendorId: string,
    vendorName: string,
    currency: string,
    amount: number
  ) => {
    const bankRef = window.prompt(
      `Enter CEFT / Bank Transfer Reference for ${vendorName} (${formatMoney(amount, currency)}):`
    );
    if (!bankRef || !bankRef.trim()) return;

    setBusyId(`${vendorId}-${currency}`);
    try {
      const { payout } = await createAdminPayout({ vendor_id: vendorId, currency, amount });
      await markAdminPayoutPaid(payout.id, { bank_reference: bankRef.trim() });
      toast.success(
        "Payout Recorded",
        `Marked ${formatMoney(amount, currency)} paid to ${vendorName} (Ref: ${bankRef.trim()}).`
      );
      await loadAll();
    } catch (err: any) {
      toast.error("Payout Failed", err?.message || "Could not record payout.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewSettlement = async (settlement: VendorSettlementItem, approve: boolean) => {
    const note = approve
      ? window.prompt(
          `Optional verification note for ${settlement.reference} (${settlement.bank_reference || "Bank Deposit"}):`
        ) || undefined
      : window.prompt(`Reason for rejecting ${settlement.reference}:`) || "Receipt could not be verified";

    setBusyId(settlement.id);
    try {
      await reviewAdminSettlement(settlement.id, { approve, notes: note });
      toast.success(
        approve ? "Deposit Verified" : "Deposit Rejected",
        approve
          ? `Credited ${formatMoney(settlement.amount, settlement.currency)} to ${settlement.vendor_name}'s ledger.`
          : `Rejected deposit ${settlement.reference}.`
      );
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
                          {s.created_at && <> • Submitted {formatDate(s.created_at)}</>}
                          {isSafeHttpUrl(s.receipt_url) && (
                            <>
                              {" • "}
                              <a
                                href={s.receipt_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-500 hover:underline inline-flex items-center gap-1"
                              >
                                View Receipt <ExternalLink size={11} />
                              </a>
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
                          onClick={() => handleReviewSettlement(s, true)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 size={13} /> Approve &amp; Credit
                        </button>
                        <button
                          disabled={busyId === s.id}
                          onClick={() => handleReviewSettlement(s, false)}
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
                                  handlePayOutVendor(
                                    v.vendor_id,
                                    v.vendor_name,
                                    v.currency,
                                    v.available_for_payout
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
                              <a
                                href={s.receipt_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 text-blue-500 hover:underline inline-flex items-center gap-0.5"
                              >
                                Slip <ExternalLink size={10} />
                              </a>
                            )}
                          </td>
                          <td className="py-2.5 px-3 capitalize font-semibold">
                            <span
                              className={
                                s.status === "paid" || s.status === "approved"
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
                        <td className="py-2.5 px-3 font-mono" style={{ color: "var(--text-secondary)" }}>
                          {p.bank_reference || "—"}
                        </td>
                        <td className="py-2.5 px-3 capitalize font-semibold text-emerald-500">
                          {p.status}
                        </td>
                        <td className="py-2.5 px-3" style={{ color: "var(--text-tertiary)" }}>
                          {formatDate(p.paid_at || p.created_at)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold" style={{ color: "var(--text-primary)" }}>
                          {formatMoney(p.amount, p.currency)}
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
    </div>
  );
}
