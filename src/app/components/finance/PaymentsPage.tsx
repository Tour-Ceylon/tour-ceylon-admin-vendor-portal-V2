import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import {
  adminCapturePayment,
  adminRefundPayment,
  adminSyncPayment,
  adminVoidPayment,
  getAdminPaymentDetail,
  getPaymentsSummary,
  listPayments,
  openPaymentTaxReceipt,
  triggerStaleHoldSweep,
  type AdminPayment,
  type AdminPaymentDetail,
  type AdminPaymentSyncResult,
  type PaymentsSummary,
  type PaymentsSummaryBucket,
} from "../api/adminOpsApi";
import { useToast } from "../shared/Toast";
import { formatMoney } from "../../lib/money";

const PAGE_SIZE = 20;

const TABS = [
  { id: "all", label: "All" },
  { id: "succeeded", label: "Paid" },
  { id: "authorized", label: "Authorized" },
  { id: "pending", label: "Pending" },
  { id: "initiated", label: "Started" },
  { id: "partially_refunded", label: "Partially Refunded" },
  { id: "refunded", label: "Refunded" },
  { id: "voided", label: "Voided" },
  { id: "failed", label: "Failed" },
  { id: "cancelled", label: "Cancelled" },
  { id: "chargedback", label: "Charged Back" },
];

const TARGET_FILTERS = [
  { id: "all", label: "All Targets" },
  { id: "booking_inquiry", label: "Booking Requests" },
  { id: "transport_booking", label: "Transfers" },
  { id: "vendor_settlement", label: "Vendor Settlements" },
];

const STATUS_STYLE: Record<string, { bg: string; text: string; label: string }> = {
  succeeded: { bg: "rgba(34,197,94,0.12)", text: "#16a34a", label: "Paid" },
  authorized: { bg: "rgba(14,165,233,0.12)", text: "#0284c7", label: "Authorized Hold" },
  pending: { bg: "rgba(245,158,11,0.12)", text: "#d97706", label: "Pending" },
  initiated: { bg: "rgba(59,130,246,0.12)", text: "#2563eb", label: "Started" },
  refunded: { bg: "rgba(168,85,247,0.12)", text: "#9333ea", label: "Refunded" },
  partially_refunded: { bg: "rgba(168,85,247,0.12)", text: "#a855f7", label: "Partially Refunded" },
  voided: { bg: "rgba(148,163,184,0.18)", text: "#64748b", label: "Voided" },
  failed: { bg: "rgba(239,68,68,0.12)", text: "#dc2626", label: "Failed" },
  cancelled: { bg: "rgba(148,163,184,0.18)", text: "#64748b", label: "Cancelled" },
  chargedback: { bg: "rgba(220,38,38,0.14)", text: "#dc2626", label: "Charged Back" },
};

const TARGET_LABEL: Record<string, string> = {
  booking_inquiry: "Booking Request",
  transport_booking: "Transfer",
  vendor_settlement: "Vendor Settlement",
};

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SummaryCard({
  title,
  buckets,
  loading,
  accent,
  icon,
}: {
  title: string;
  buckets?: PaymentsSummaryBucket[];
  loading: boolean;
  accent: string;
  icon: React.ReactNode;
}) {
  const list = buckets ?? [];
  return (
    <div
      className="rounded-xl p-4"
      style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: accent }}>
          {title}
        </p>
        <span style={{ color: accent }}>{icon}</span>
      </div>
      {loading ? (
        <Loader2 size={16} className="animate-spin mt-2" style={{ color: "var(--text-tertiary)" }} />
      ) : list.length === 0 ? (
        <p className="text-[18px] mt-1.5 font-bold" style={{ color: "var(--text-primary)" }}>
          0
        </p>
      ) : (
        <div className="mt-1.5 space-y-1">
          {list.map((b) => (
            <p
              key={b.currency}
              className="text-[17px] leading-snug font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              {formatMoney(Number(b.total), b.currency)}
              <span
                className="text-[11px] ml-2 font-normal"
                style={{ color: "var(--text-tertiary)" }}
              >
                {b.count} {b.count === 1 ? "tx" : "txs"}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** FEAT-4: Online payments management console (summary, search, holds, refunds, sync, events). */
export function PaymentsPage() {
  const toast = useToast();
  const [status, setStatus] = useState("all");
  const [targetType, setTargetType] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminPayment[] | null>(null);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<PaymentsSummary | null>(null);
  const [sweeping, setSweeping] = useState(false);

  // Payment Detail Drawer state
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [detail, setDetail] = useState<AdminPaymentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [syncBanner, setSyncBanner] = useState<AdminPaymentSyncResult | null>(null);

  // Action forms inside drawer
  const [showRefundForm, setShowRefundForm] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [voidReason, setVoidReason] = useState("");

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadSummary = useCallback(async () => {
    try {
      const res = await getPaymentsSummary();
      setSummary(res);
    } catch (err) {
      toast.error(
        "Could not load totals",
        err instanceof Error ? err.message : "Please try again."
      );
    }
  }, []);

  const load = useCallback(async () => {
    setRows(null);
    try {
      const result = await listPayments(status, page, PAGE_SIZE, {
        targetType,
        search: searchQuery || undefined,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      setRows([]);
      toast.error(
        "Could not load payments",
        err instanceof Error ? err.message : "Please try again."
      );
    }
  }, [status, targetType, searchQuery, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const loadDetail = useCallback(async (paymentId: string) => {
    setDetailLoading(true);
    try {
      const d = await getAdminPaymentDetail(paymentId);
      setDetail(d);
    } catch (err) {
      toast.error(
        "Could not load payment details",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openDrawer = (payment: AdminPayment) => {
    setSelectedPayment(payment);
    setDetail(null);
    setSyncBanner(null);
    setShowRefundForm(false);
    setRefundAmount("");
    setRefundReason("");
    setShowVoidForm(false);
    setVoidReason("");
    void loadDetail(payment.id);
  };

  const closeDrawer = () => {
    setSelectedPayment(null);
    setDetail(null);
    setSyncBanner(null);
  };

  const refreshAllAndDetail = async (paymentId?: string) => {
    await Promise.all([load(), loadSummary()]);
    if (paymentId) {
      await loadDetail(paymentId);
    }
  };

  const handleRunSweeper = async () => {
    setSweeping(true);
    try {
      const res = await triggerStaleHoldSweep();
      const released = res?.released ?? res?.released_count;
      toast.success(
        "Stale Hold Sweeper Completed",
        res?.message ||
          (released !== undefined
            ? `Released ${released} stale card hold(s).`
            : "Checked all active holds.")
      );
      await refreshAllAndDetail(selectedPayment?.id);
    } catch (err) {
      toast.error(
        "Sweeper Failed",
        err instanceof Error ? err.message : "Could not run stale hold sweeper."
      );
    } finally {
      setSweeping(false);
    }
  };

  const activePayment: AdminPayment | null = detail ?? selectedPayment;

  const handleCapture = async () => {
    if (!activePayment) return;
    if (
      !window.confirm(
        `Capture authorized hold of ${formatMoney(Number(activePayment.amount), activePayment.currency)} for ${activePayment.order_id}?`
      )
    ) {
      return;
    }
    setActionBusy("capture");
    try {
      await adminCapturePayment(activePayment.id);
      toast.success("Hold Captured", `Captured payment ${activePayment.order_id}.`);
      await refreshAllAndDetail(activePayment.id);
    } catch (err) {
      toast.error("Capture Failed", err instanceof Error ? err.message : "Could not capture hold.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePayment) return;
    if (!voidReason.trim()) {
      toast.error("Reason Required", "Please provide a reason for voiding this card hold.");
      return;
    }
    setActionBusy("void");
    try {
      await adminVoidPayment(activePayment.id, { reason: voidReason.trim() });
      toast.success("Hold Voided", `Released card hold for ${activePayment.order_id}.`);
      setShowVoidForm(false);
      setVoidReason("");
      await refreshAllAndDetail(activePayment.id);
    } catch (err) {
      toast.error("Void Failed", err instanceof Error ? err.message : "Could not void hold.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePayment) return;
    if (!refundReason.trim()) {
      toast.error("Reason Required", "Please provide a refund reason.");
      return;
    }
    const maxRemaining = Math.max(
      0,
      Number(activePayment.amount) - Number(activePayment.refunded_amount || 0)
    );
    const parsedAmt = refundAmount.trim() === "" ? undefined : Number(refundAmount);
    if (parsedAmt !== undefined && (!Number.isFinite(parsedAmt) || parsedAmt <= 0 || parsedAmt > maxRemaining + 0.005)) {
      toast.error(
        "Invalid Refund Amount",
        `Enter an amount up to ${formatMoney(maxRemaining, activePayment.currency)} or leave blank for a full refund.`
      );
      return;
    }
    setActionBusy("refund");
    try {
      await adminRefundPayment(activePayment.id, {
        amount: parsedAmt,
        reason: refundReason.trim(),
      });
      toast.success(
        "Refund Processed",
        parsedAmt
          ? `Refunded ${formatMoney(parsedAmt, activePayment.currency)} on ${activePayment.order_id}.`
          : `Issued full refund on ${activePayment.order_id}.`
      );
      setShowRefundForm(false);
      setRefundAmount("");
      setRefundReason("");
      await refreshAllAndDetail(activePayment.id);
    } catch (err) {
      toast.error("Refund Failed", err instanceof Error ? err.message : "Could not process refund.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleSync = async () => {
    if (!activePayment) return;
    setActionBusy("sync");
    setSyncBanner(null);
    try {
      const res = await adminSyncPayment(activePayment.id);
      setSyncBanner(res);
      if (res.changed) {
        toast.success("Payment Synced", res.message || `Updated status from PayHere.`);
        await refreshAllAndDetail(activePayment.id);
      } else {
        toast.info("PayHere Sync Checked", res.message || "Payment is already up to date.");
      }
    } catch (err) {
      toast.error("Sync Failed", err instanceof Error ? err.message : "Could not sync with PayHere.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleOpenReceipt = async (paymentId: string) => {
    setActionBusy("receipt");
    try {
      await openPaymentTaxReceipt(paymentId);
    } catch (err) {
      toast.error(
        "Could not open receipt",
        err instanceof Error ? err.message : "Receipt is not available for this payment."
      );
    } finally {
      setActionBusy(null);
    }
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1360px]">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1" style={{ color: "var(--accent-navy-light)" }}>
            <CreditCard size={15} />
            <span className="text-[11px] uppercase tracking-widest font-semibold">Finance</span>
          </div>
          <h1 className="text-[20px] font-bold" style={{ color: "var(--text-primary)" }}>
            Online Payments
          </h1>
          <p className="text-[12px] mt-1" style={{ color: "var(--text-tertiary)" }}>
            Live PayHere transactions, card holds, refunds, chargebacks, and webhook audit logs. Click any row to inspect or act.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={sweeping}
            onClick={handleRunSweeper}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              background: "rgba(14, 165, 233, 0.14)",
              color: "#38bdf8",
              border: "1px solid rgba(14, 165, 233, 0.3)",
            }}
            title="Release expired / stale card authorizations"
          >
            {sweeping ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            Run Sweeper
          </button>
          <button
            type="button"
            onClick={() => {
              void load();
              void loadSummary();
            }}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              color: "var(--text-primary)",
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          title="Net Received"
          buckets={summary?.received}
          loading={summary === null}
          accent="#16a34a"
          icon={<CheckCircle2 size={15} />}
        />
        <SummaryCard
          title="Active Holds"
          buckets={summary?.held}
          loading={summary === null}
          accent="#0284c7"
          icon={<Clock size={15} />}
        />
        <SummaryCard
          title="Refunded"
          buckets={summary?.refunded}
          loading={summary === null}
          accent="#9333ea"
          icon={<RotateCcw size={15} />}
        />
        <SummaryCard
          title="Chargedback"
          buckets={summary?.chargedback}
          loading={summary === null}
          accent="#dc2626"
          icon={<AlertTriangle size={15} />}
        />
      </div>

      {/* Search & Target Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div
          className="flex items-center gap-2 px-3 h-9 rounded-lg flex-1 min-w-[240px] max-w-md"
          style={{
            background: "var(--input-background)",
            border: "1px solid var(--border-light)",
          }}
        >
          <Search size={14} style={{ color: "var(--text-tertiary)" }} />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search order_id, PayHere payment_id, booking ref, email..."
            className="flex-1 bg-transparent outline-none text-[12px]"
            style={{ color: "var(--text-primary)" }}
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              className="opacity-60 hover:opacity-100"
              style={{ color: "var(--text-tertiary)" }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <select
          value={targetType}
          onChange={(e) => {
            setTargetType(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 rounded-lg text-[12px] outline-none"
          style={{
            background: "var(--input-background)",
            border: "1px solid var(--border-light)",
            color: "var(--text-primary)",
          }}
        >
          {TARGET_FILTERS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex gap-2 flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setStatus(t.id);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors"
            style={{
              background: status === t.id ? "var(--accent-navy)" : "var(--bg-panel)",
              color: status === t.id ? "white" : "var(--text-secondary)",
              border: "1px solid var(--border-light)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div
        className="rounded-xl overflow-hidden"
        style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)" }}
      >
        <div className="overflow-x-auto">
          <table className="w-full" style={{ minWidth: 940 }}>
            <thead>
              <tr style={{ background: "var(--input-background)" }}>
                {[
                  "Date",
                  "Booking & Customer",
                  "Order / PayHere ID",
                  "Mode",
                  "Amount",
                  "Status",
                ].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-[11px] uppercase tracking-wider"
                    style={{ color: "var(--text-tertiary)", fontWeight: 600 }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows === null && (
                <tr>
                  <td colSpan={6} className="p-8 text-center">
                    <Loader2 className="animate-spin inline" size={18} />
                  </td>
                </tr>
              )}
              {rows?.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-[13px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    No payments match the current filters.
                  </td>
                </tr>
              )}
              {rows?.map((p) => {
                const style = STATUS_STYLE[p.status] ?? {
                  bg: "var(--input-background)",
                  text: "var(--text-secondary)",
                  label: p.status,
                };
                const refundedNum = Number(p.refunded_amount || 0);
                return (
                  <tr
                    key={p.id}
                    onClick={() => openDrawer(p)}
                    className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                    style={{ borderTop: "1px solid var(--border-light)" }}
                  >
                    <td className="px-4 py-3 text-[12px] whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                      {formatDateTime(p.created_at)}
                    </td>
                    <td className="px-4 py-3 text-[12px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold font-mono" style={{ color: "var(--text-primary)" }}>
                          {p.booking_reference || p.target_id.slice(0, 8)}
                        </span>
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded"
                          style={{
                            background: "var(--input-background)",
                            color: "var(--text-tertiary)",
                            border: "1px solid var(--border-light)",
                          }}
                        >
                          {TARGET_LABEL[p.target_type] ?? p.target_type}
                        </span>
                      </div>
                      {(p.customer_name || p.customer_email) && (
                        <p className="text-[11px] mt-0.5 truncate max-w-[240px]" style={{ color: "var(--text-tertiary)" }}>
                          {p.customer_name ? `${p.customer_name} · ` : ""}
                          {p.customer_email || ""}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] font-mono">
                      <div style={{ color: "var(--text-primary)" }}>{p.order_id}</div>
                      {p.provider_payment_id && (
                        <div className="text-[10px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
                          PayHere: {p.provider_payment_id}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px]">
                      <span
                        className="px-2 py-0.5 rounded uppercase font-semibold text-[10px]"
                        style={{
                          background:
                            p.payment_mode === "authorize"
                              ? "rgba(14,165,233,0.12)"
                              : "var(--input-background)",
                          color:
                            p.payment_mode === "authorize"
                              ? "#38bdf8"
                              : "var(--text-secondary)",
                        }}
                      >
                        {p.payment_mode || p.provider}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[13px] whitespace-nowrap">
                      <div style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                        {formatMoney(Number(p.amount), p.currency)}
                      </div>
                      {refundedNum > 0 && (
                        <div className="text-[10px] font-semibold" style={{ color: "#a855f7" }}>
                          Refunded: {formatMoney(refundedNum, p.currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                        style={{ background: style.bg, color: style.text }}
                      >
                        {style.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div
          className="flex items-center justify-between px-4 py-3 text-[12px]"
          style={{ borderTop: "1px solid var(--border-light)", color: "var(--text-tertiary)" }}
        >
          <span>
            {total} payment{total === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg disabled:opacity-40"
              style={{ border: "1px solid var(--border-light)" }}
            >
              Previous
            </button>
            <span>
              Page {page} of {pages}
            </span>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg disabled:opacity-40"
              style={{ border: "1px solid var(--border-light)" }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Payment Detail Drawer */}
      {activePayment && (
        <>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-40"
            onClick={closeDrawer}
          />
          <div
            className="fixed right-0 top-0 h-full w-full max-w-[600px] z-50 overflow-y-auto flex flex-col"
            style={{
              background: "var(--bg-main)",
              borderLeft: "1px solid var(--border-light)",
              boxShadow: "-6px 0 32px rgba(0,0,0,0.4)",
            }}
          >
            {/* Drawer Header */}
            <div
              className="sticky top-0 z-10 px-5 py-4 flex items-start justify-between gap-3"
              style={{
                background: "var(--bg-panel)",
                borderBottom: "1px solid var(--border-light)",
              }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2
                    className="text-[16px] font-bold font-mono truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {activePayment.order_id}
                  </h2>
                  {(() => {
                    const st = STATUS_STYLE[activePayment.status] ?? {
                      bg: "var(--input-background)",
                      text: "var(--text-secondary)",
                      label: activePayment.status,
                    };
                    return (
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ background: st.bg, color: st.text }}
                      >
                        {st.label}
                      </span>
                    );
                  })()}
                </div>
                <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                  {TARGET_LABEL[activePayment.target_type] ?? activePayment.target_type}
                  {activePayment.booking_reference ? ` · Ref ${activePayment.booking_reference}` : ""}
                  {activePayment.payment_mode ? ` · Mode: ${activePayment.payment_mode}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={actionBusy === "receipt"}
                  onClick={() => void handleOpenReceipt(activePayment.id)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  style={{
                    background: "var(--active-overlay)",
                    color: "var(--accent-navy-light)",
                    border: "1px solid var(--border-accent)",
                  }}
                >
                  {actionBusy === "receipt" ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <ExternalLink size={12} />
                  )}
                  Open Tax Receipt
                </button>
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{
                    background: "var(--input-background)",
                    border: "1px solid var(--border-light)",
                    color: "var(--text-secondary)",
                  }}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {/* Sync Feedback Banner */}
              {syncBanner && (
                <div
                  className="rounded-xl p-3 text-xs border flex items-start justify-between gap-2"
                  style={
                    syncBanner.changed
                      ? {
                          background: "rgba(16,185,129,0.1)",
                          borderColor: "rgba(16,185,129,0.3)",
                          color: "#10b981",
                        }
                      : {
                          background: "rgba(59,130,246,0.1)",
                          borderColor: "rgba(59,130,246,0.3)",
                          color: "#60a5fa",
                        }
                  }
                >
                  <div>
                    <p className="font-semibold">
                      PayHere Sync:{" "}
                      {syncBanner.provider_found
                        ? `Provider status = ${syncBanner.provider_status || "matched"}`
                        : "Not found on provider"}
                    </p>
                    <p className="mt-0.5 opacity-90">{syncBanner.message}</p>
                  </div>
                  <button type="button" onClick={() => setSyncBanner(null)}>
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* Actions Panel */}
              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  background: "var(--bg-panel)",
                  border: "1px solid var(--border-light)",
                }}
              >
                <p
                  className="text-[11px] uppercase tracking-wider font-bold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Live Payment Actions
                </p>

                <div className="flex flex-wrap gap-2">
                  {/* Authorized Hold Actions */}
                  {activePayment.status === "authorized" && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() => void handleCapture()}
                        className="px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {actionBusy === "capture" ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={13} />
                        )}
                        Capture Hold
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() => setShowVoidForm((v) => !v)}
                        className="px-3.5 py-2 rounded-lg text-xs font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30 hover:bg-rose-500/25 inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <XCircle size={13} />
                        Void Hold
                      </button>
                    </>
                  )}

                  {/* Refund Action */}
                  {(activePayment.status === "succeeded" ||
                    activePayment.status === "partially_refunded") && (
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => setShowRefundForm((v) => !v)}
                      className="px-3.5 py-2 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RotateCcw size={13} />
                      {showRefundForm ? "Hide Refund Form" : "Issue Refund"}
                    </button>
                  )}

                  {/* Sync with PayHere (always available) */}
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handleSync()}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    style={
                      ["initiated", "pending", "failed", "cancelled"].includes(activePayment.status)
                        ? {
                            background: "rgba(37, 99, 235, 0.16)",
                            color: "#60a5fa",
                            border: "1px solid rgba(37, 99, 235, 0.35)",
                          }
                        : {
                            background: "var(--input-background)",
                            color: "var(--text-primary)",
                            border: "1px solid var(--border-light)",
                          }
                    }
                  >
                    {actionBusy === "sync" ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RefreshCw size={13} />
                    )}
                    Sync with PayHere
                  </button>
                </div>

                {/* Inline Void Form */}
                {showVoidForm && activePayment.status === "authorized" && (
                  <form
                    onSubmit={handleVoid}
                    className="pt-3 border-t space-y-2.5"
                    style={{ borderColor: "var(--border-light)" }}
                  >
                    <label
                      className="block text-[11px] font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Void / Release Reason *
                    </label>
                    <input
                      type="text"
                      required
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="e.g. Room unavailable / booking declined by host"
                      className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                      style={{
                        background: "var(--input-background)",
                        border: "1px solid var(--border-light)",
                        color: "var(--text-primary)",
                      }}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowVoidForm(false)}
                        className="px-3 py-1.5 rounded-lg text-xs"
                        style={{
                          border: "1px solid var(--border-light)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={actionBusy === "void"}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
                      >
                        {actionBusy === "void" ? "Voiding..." : "Confirm Void Hold"}
                      </button>
                    </div>
                  </form>
                )}

                {/* Inline Refund Form */}
                {showRefundForm &&
                  (activePayment.status === "succeeded" ||
                    activePayment.status === "partially_refunded") && (
                    <form
                      onSubmit={handleRefund}
                      className="pt-3 border-t space-y-2.5"
                      style={{ borderColor: "var(--border-light)" }}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label
                            className="block text-[11px] font-semibold mb-1"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            Partial Amount ({activePayment.currency}, optional)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max={Math.max(
                              0,
                              Number(activePayment.amount) -
                                Number(activePayment.refunded_amount || 0)
                            )}
                            value={refundAmount}
                            onChange={(e) => setRefundAmount(e.target.value)}
                            placeholder={`Leave blank for full (${formatMoney(
                              Math.max(
                                0,
                                Number(activePayment.amount) -
                                  Number(activePayment.refunded_amount || 0)
                              ),
                              activePayment.currency
                            )})`}
                            className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                            style={{
                              background: "var(--input-background)",
                              border: "1px solid var(--border-light)",
                              color: "var(--text-primary)",
                            }}
                          />
                        </div>
                        <div>
                          <label
                            className="block text-[11px] font-semibold mb-1"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            Refund Reason *
                          </label>
                          <input
                            type="text"
                            required
                            value={refundReason}
                            onChange={(e) => setRefundReason(e.target.value)}
                            placeholder="e.g. Guest cancelled within policy"
                            className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                            style={{
                              background: "var(--input-background)",
                              border: "1px solid var(--border-light)",
                              color: "var(--text-primary)",
                            }}
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRefundForm(false)}
                          className="px-3 py-1.5 rounded-lg text-xs"
                          style={{
                            border: "1px solid var(--border-light)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={actionBusy === "refund"}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50"
                        >
                          {actionBusy === "refund" ? "Refunding..." : "Confirm Refund"}
                        </button>
                      </div>
                    </form>
                  )}
              </div>

              {/* Payment Metadata Grid */}
              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  background: "var(--bg-panel)",
                  border: "1px solid var(--border-light)",
                }}
              >
                <p
                  className="text-[11px] uppercase tracking-wider font-bold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Payment Metadata
                </p>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      Amount
                    </p>
                    <p className="text-sm font-bold mt-0.5" style={{ color: "var(--text-primary)" }}>
                      {formatMoney(Number(activePayment.amount), activePayment.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      Refunded Amount
                    </p>
                    <p
                      className="text-sm font-bold mt-0.5"
                      style={{
                        color:
                          Number(activePayment.refunded_amount || 0) > 0
                            ? "#a855f7"
                            : "var(--text-secondary)",
                      }}
                    >
                      {Number(activePayment.refunded_amount || 0) > 0
                        ? formatMoney(Number(activePayment.refunded_amount), activePayment.currency)
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      PayHere Payment ID
                    </p>
                    <p className="font-mono mt-0.5" style={{ color: "var(--text-primary)" }}>
                      {activePayment.provider_payment_id || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      Booking Reference
                    </p>
                    <p className="font-mono font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>
                      {activePayment.booking_reference || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      Customer
                    </p>
                    <p className="mt-0.5" style={{ color: "var(--text-primary)" }}>
                      {activePayment.customer_name || "—"}
                    </p>
                    {activePayment.customer_email && (
                      <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                        {activePayment.customer_email}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      Target ID
                    </p>
                    <p className="font-mono text-[11px] break-all mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      {activePayment.target_id}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                      Created
                    </p>
                    <p className="mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      {formatDateTime(activePayment.created_at)}
                    </p>
                  </div>
                  {activePayment.authorized_at && (
                    <div>
                      <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Authorized At
                      </p>
                      <p className="mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        {formatDateTime(activePayment.authorized_at)}
                      </p>
                    </div>
                  )}
                  {activePayment.hold_expires_at && (
                    <div>
                      <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Hold Expires At
                      </p>
                      <p className="mt-0.5 font-semibold" style={{ color: "#38bdf8" }}>
                        {formatDateTime(activePayment.hold_expires_at)}
                      </p>
                    </div>
                  )}
                  {activePayment.captured_at && (
                    <div>
                      <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Captured At
                      </p>
                      <p className="mt-0.5" style={{ color: "#16a34a" }}>
                        {formatDateTime(activePayment.captured_at)}
                      </p>
                    </div>
                  )}
                  {activePayment.voided_at && (
                    <div>
                      <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Voided At
                      </p>
                      <p className="mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        {formatDateTime(activePayment.voided_at)}
                      </p>
                    </div>
                  )}
                  {activePayment.refunded_at && (
                    <div>
                      <p className="text-[10px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Refunded At
                      </p>
                      <p className="mt-0.5" style={{ color: "#a855f7" }}>
                        {formatDateTime(activePayment.refunded_at)}
                      </p>
                    </div>
                  )}
                </div>

                {activePayment.void_reason && (
                  <div
                    className="rounded-lg p-2.5 text-xs"
                    style={{ background: "var(--input-background)", color: "var(--text-secondary)" }}
                  >
                    <strong style={{ color: "var(--text-primary)" }}>Void Reason:</strong>{" "}
                    {activePayment.void_reason}
                  </div>
                )}
                {activePayment.refund_reason && (
                  <div
                    className="rounded-lg p-2.5 text-xs"
                    style={{
                      background: "rgba(168,85,247,0.08)",
                      border: "1px solid rgba(168,85,247,0.22)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <strong style={{ color: "#a855f7" }}>Refund Reason:</strong>{" "}
                    {activePayment.refund_reason}
                  </div>
                )}
              </div>

              {/* Chronological Events Audit Log */}
              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  background: "var(--bg-panel)",
                  border: "1px solid var(--border-light)",
                }}
              >
                <div className="flex items-center justify-between">
                  <p
                    className="text-[11px] uppercase tracking-wider font-bold"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    Webhook &amp; Action Audit Log ({detail?.events?.length ?? 0})
                  </p>
                  {detailLoading && <Loader2 size={13} className="animate-spin" />}
                </div>

                {detailLoading && !detail ? (
                  <div className="py-6 text-center text-xs" style={{ color: "var(--text-tertiary)" }}>
                    Loading payment event history...
                  </div>
                ) : (detail?.events?.length ?? 0) === 0 ? (
                  <div
                    className="rounded-lg p-4 text-center text-xs border border-dashed"
                    style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
                  >
                    No webhook or gateway events recorded yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {detail!.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg p-3 space-y-2"
                        style={{
                          background: "var(--input-background)",
                          border: "1px solid var(--border-light)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="font-bold uppercase" style={{ color: "var(--text-primary)" }}>
                              {ev.provider}
                            </span>
                            {ev.status_code !== null && ev.status_code !== undefined && (
                              <span
                                className="px-1.5 py-0.5 rounded font-mono text-[10px]"
                                style={{
                                  background: "var(--bg-panel)",
                                  border: "1px solid var(--border-light)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                status_code: {String(ev.status_code)}
                              </span>
                            )}
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                              style={
                                ev.signature_valid
                                  ? { background: "rgba(34,197,94,0.12)", color: "#16a34a" }
                                  : { background: "rgba(239,68,68,0.12)", color: "#dc2626" }
                              }
                            >
                              {ev.signature_valid ? (
                                <ShieldCheck size={11} />
                              ) : (
                                <ShieldAlert size={11} />
                              )}
                              {ev.signature_valid ? "Valid Sig" : "Invalid Sig"}
                            </span>
                          </div>
                          <span style={{ color: "var(--text-tertiary)" }}>
                            {formatDateTime(ev.received_at)}
                          </span>
                        </div>
                        {ev.raw_payload && (
                          <pre
                            className="text-[10px] font-mono p-2.5 rounded-md overflow-x-auto max-h-48 overflow-y-auto"
                            style={{
                              background: "rgba(15, 23, 42, 0.75)",
                              color: "#cbd5e1",
                            }}
                          >
                            {typeof ev.raw_payload === "string"
                              ? ev.raw_payload
                              : JSON.stringify(ev.raw_payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
