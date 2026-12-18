import { useEffect, useState } from "react";
import {
  Wallet,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Building2,
  CreditCard,
  Upload,
  Loader2,
  RefreshCw,
  X,
  Maximize2,
} from "lucide-react";
import {
  getVendorFinanceSummary,
  getPaymentStatus,
  saveVendorBankAccount,
  startPayHereCommissionSettlement,
  submitBankDepositSettlement,
  uploadIncomingCommissionSlip,
  redirectToPayHere,
  type VendorFinanceSummary,
} from "../api/financeApi";
import { formatMoney } from "../../lib/money";
import { useToast } from "../shared/Toast";
import {
  SlipPreviewModal,
  getSlipPreviewUrl,
  type SlipPreviewTarget,
} from "./SlipPreviewModal";

function listingTypeBadgeStyle(type?: string | null) {
  const key = String(type || "").toLowerCase();
  if (key === "safari") return { background: "rgba(16, 185, 129, 0.14)", color: "#34d399" };
  if (key === "experience" || key === "activity") return { background: "rgba(245, 158, 11, 0.14)", color: "#fbbf24" };
  if (key === "stay" || key === "hotel") return { background: "rgba(59, 130, 246, 0.14)", color: "#60a5fa" };
  return { background: "rgba(148, 163, 184, 0.14)", color: "#94a3b8" };
}

export function VendorFinancePanel({
  focusListingId,
  focusListingTitle,
}: {
  focusListingId?: string | null;
  focusListingTitle?: string | null;
} = {}) {
  const toast = useToast();
  const [summary, setSummary] = useState<VendorFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"all" | "current">("all");
  const [payingCurrency, setPayingCurrency] = useState<string | null>(null);
  const [settlementNotice, setSettlementNotice] = useState<{
    tone: "info" | "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [showDepositModal, setShowDepositModal] = useState<string | null>(null);
  const [showBankModal, setShowBankModal] = useState(false);
  const [previewSlip, setPreviewSlip] = useState<SlipPreviewTarget | null>(null);

  // Bank account form
  const [bankForm, setBankForm] = useState({
    bank_name: "",
    branch_name: "",
    account_holder_name: "",
    account_number: "",
    swift_code: "",
  });
  const [savingBank, setSavingBank] = useState(false);

  // Bank deposit receipt form
  const todayIsoDate = new Date().toISOString().slice(0, 10);
  const [depositForm, setDepositForm] = useState({
    amount: "",
    bank_reference: "",
    transfer_date: todayIsoDate,
    receipt_url: "",
    receipt_sha256: "",
    slip_filename: "",
    notes: "",
  });
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [submittingDeposit, setSubmittingDeposit] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await getVendorFinanceSummary(
        focusListingId ? { listingId: focusListingId } : undefined
      );
      setSummary(data);
      if (data.bank_account) {
        setBankForm({
          bank_name: data.bank_account.bank_name || "",
          branch_name: data.bank_account.branch_name || "",
          account_holder_name: data.bank_account.account_holder_name || "",
          account_number: data.bank_account.account_number || "",
          swift_code: data.bank_account.swift_code || "",
        });
      }
    } catch (err: any) {
      toast.error("Could not load finance summary", err?.message || "Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [focusListingId]);

  // Handle return from PayHere vendor commission settlement inside Portal V2
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get("payment_status");
    const urlRef = params.get("settlement_ref");
    if (!paymentStatus && !urlRef) return;

    let saved: { paymentId?: string; reference?: string } | null = null;
    try {
      const raw = sessionStorage.getItem("trt_vendor_settlement_payment");
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    const refLabel = urlRef || saved?.reference || "commission settlement";

    // Clean query params so refresh doesn't re-trigger
    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, "", cleanUrl);

    if (paymentStatus?.startsWith("cancelled")) {
      try {
        sessionStorage.removeItem("trt_vendor_settlement_payment");
      } catch {
        // ignore
      }
      setSettlementNotice({
        tone: "warning",
        text: `PayHere payment for ${refLabel} was cancelled — no charge was made.`,
      });
      return;
    }

    if (paymentStatus?.startsWith("returned")) {
      let cancelled = false;
      setSettlementNotice({
        tone: "info",
        text: `Confirming PayHere commission payment (${refLabel})...`,
      });

      const poll = async () => {
        const paymentId = saved?.paymentId;
        for (let attempt = 0; attempt < 15; attempt += 1) {
          if (cancelled) return;
          try {
            if (paymentId) {
              const st = await getPaymentStatus(paymentId);
              if (st.status === "succeeded") {
                try {
                  sessionStorage.removeItem("trt_vendor_settlement_payment");
                } catch {
                  // ignore
                }
                setSettlementNotice({
                  tone: "success",
                  text: `Commission settlement ${refLabel} confirmed via PayHere! Your balance has been updated.`,
                });
                await load();
                return;
              }
              if (st.status === "failed" || st.status === "cancelled") {
                try {
                  sessionStorage.removeItem("trt_vendor_settlement_payment");
                } catch {
                  // ignore
                }
                setSettlementNotice({
                  tone: "error",
                  text: `PayHere payment for ${refLabel} did not go through. Your card was not charged — please try again.`,
                });
                await load();
                return;
              }
            } else {
              const latest = await getVendorFinanceSummary(
                focusListingId ? { listingId: focusListingId } : undefined
              );
              const matched = latest.settlements?.find((s) => s.reference === refLabel);
              if (matched && (matched.status === "paid" || matched.status === "verified")) {
                setSummary(latest);
                setSettlementNotice({
                  tone: "success",
                  text: `Commission settlement ${refLabel} confirmed via PayHere! Your balance has been updated.`,
                });
                return;
              }
            }
          } catch {
            // keep polling
          }
          await new Promise((r) => setTimeout(r, 2000));
        }
        if (!cancelled) {
          setSettlementNotice({
            tone: "warning",
            text: `Payment for ${refLabel} was submitted to PayHere, but webhook confirmation hasn't arrived yet. Refresh once PayHere confirms.`,
          });
          await load();
        }
      };

      void poll();
      return () => {
        cancelled = true;
      };
    }
  }, []);

  const handlePayHereCommission = async (currency: string, amount: number) => {
    setPayingCurrency(currency);
    try {
      const basePath = `${window.location.origin}${window.location.pathname}`;
      const res = await startPayHereCommissionSettlement(currency, amount, {
        return_url: `${basePath}?payment_status=returned`,
        cancel_url: `${basePath}?payment_status=cancelled`,
      });
      try {
        sessionStorage.setItem(
          "trt_vendor_settlement_payment",
          JSON.stringify({
            paymentId: res.checkout.payment_id,
            reference: res.settlement.reference,
            amount,
            currency,
          })
        );
      } catch {
        // ignore storage quota errors
      }
      redirectToPayHere(res.checkout.url, res.checkout.method, res.checkout.fields);
    } catch (err: any) {
      toast.error("Could not start PayHere payment", err?.message || "Please try again.");
      setPayingCurrency(null);
    }
  };

  const handleUploadDepositSlip = async (file: File | null) => {
    if (!file) return;
    setSlipError(null);
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(file.type)) {
      setSlipError("Please select a JPG, PNG, WebP, or PDF bank slip.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setSlipError("File size must be 10 MB or smaller.");
      return;
    }
    setUploadingSlip(true);
    try {
      const uploaded = await uploadIncomingCommissionSlip(file);
      setDepositForm((prev) => ({
        ...prev,
        receipt_url: uploaded.receipt_url,
        receipt_sha256: uploaded.receipt_sha256,
        slip_filename: uploaded.filename || file.name,
      }));
      toast.success("Bank Slip Uploaded", "Stored securely in incoming slips folder.");
    } catch (err: any) {
      const msg = err?.message || "Could not upload bank slip.";
      setSlipError(msg);
      toast.error("Slip Upload Blocked", msg);
    } finally {
      setUploadingSlip(false);
    }
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showDepositModal) return;
    if (!depositForm.receipt_url) {
      setSlipError("Please upload a clear photo or PDF of your bank deposit slip.");
      return;
    }
    setSubmittingDeposit(true);
    try {
      await submitBankDepositSettlement({
        currency: showDepositModal,
        amount: Number(depositForm.amount),
        bank_reference: depositForm.bank_reference.trim() || undefined,
        transfer_date: depositForm.transfer_date || undefined,
        receipt_url: depositForm.receipt_url || undefined,
        receipt_sha256: depositForm.receipt_sha256 || undefined,
        notes: depositForm.notes || undefined,
      });
      toast.success("Receipt Submitted", "Our finance team will verify your bank deposit against our bank statement and update your balance.");
      setShowDepositModal(null);
      setSlipError(null);
      setDepositForm({
        amount: "",
        bank_reference: "",
        transfer_date: new Date().toISOString().slice(0, 10),
        receipt_url: "",
        receipt_sha256: "",
        slip_filename: "",
        notes: "",
      });
      await load();
    } catch (err: any) {
      toast.error("Submission Failed", err?.message || "Please check the fields and try again.");
    } finally {
      setSubmittingDeposit(false);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      await saveVendorBankAccount(bankForm);
      toast.success("Bank Account Saved", "Travel Ready Tours will use these details for your payouts.");
      setShowBankModal(false);
      await load();
    } catch (err: any) {
      toast.error("Could not save bank account", err?.message || "Please try again.");
    } finally {
      setSavingBank(false);
    }
  };

  const isAdminPreview = Boolean(summary?.viewing_vendor?.is_admin_preview);
  const commissionRate = summary?.commission_rate_percent ?? 15;
  const vendorNetPercent = Math.max(0, Math.round((100 - commissionRate) * 100) / 100);
  const currencies = summary ? Object.keys(summary.balances) : [];
  const allBreakdown = summary?.listing_breakdown ?? [];
  const visibleBreakdown =
    scope === "current" && focusListingId
      ? allBreakdown.filter((item) => item.listing_id === focusListingId)
      : allBreakdown;
  const visibleLedger =
    scope === "current" && focusListingId
      ? (summary?.ledger ?? []).filter((entry) => entry.listing_id === focusListingId)
      : summary?.ledger ?? [];

  return (
    <div
      className="rounded-2xl p-6 space-y-5"
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-light)",
        boxShadow: "var(--shadow-md)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold flex items-center gap-2 flex-wrap" style={{ color: "var(--text-primary)" }}>
            <Wallet size={20} className="text-emerald-500" />
            Live Account Balance &amp; Payouts
            {isAdminPreview && summary?.viewing_vendor && (
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                style={{
                  background: "rgba(99, 102, 241, 0.14)",
                  color: "#818cf8",
                  border: "1px solid rgba(99, 102, 241, 0.28)",
                }}
              >
                Viewing {summary.viewing_vendor.name || summary.viewing_vendor.email} · Read-only
              </span>
            )}
          </h2>
          <p className="text-[12px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
            {isAdminPreview
              ? `Combined across this vendor's Stays, Safaris & Experiences • Unlocks 24h after check-in/start • Platform fee: ${summary?.commission_rate_percent ?? 15}%`
              : `Combined across all your Stays, Safaris & Experiences • Unlocks 24h after check-in/start • Platform fee: ${summary?.commission_rate_percent ?? 15}%`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {focusListingId && (
            <div
              className="inline-flex rounded-lg p-0.5 text-[11px] font-semibold border"
              style={{ background: "var(--input-background)", borderColor: "var(--border-light)" }}
            >
              <button
                type="button"
                onClick={() => setScope("all")}
                className="px-2.5 py-1 rounded-md transition-colors"
                style={
                  scope === "all"
                    ? { background: "var(--active-overlay)", color: "var(--accent-navy-light)" }
                    : { color: "var(--text-secondary)" }
                }
              >
                All Listings
              </button>
              <button
                type="button"
                onClick={() => setScope("current")}
                className="px-2.5 py-1 rounded-md transition-colors max-w-[160px] truncate"
                style={
                  scope === "current"
                    ? { background: "var(--active-overlay)", color: "var(--accent-navy-light)" }
                    : { color: "var(--text-secondary)" }
                }
                title={focusListingTitle || "Current Listing"}
              >
                {focusListingTitle || "This Listing"}
              </button>
            </div>
          )}
          {isAdminPreview ? (
            <span
              className="px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5"
              style={{ borderColor: "var(--border-light)", color: "var(--text-secondary)" }}
            >
              <Building2 size={14} />
              {summary?.bank_account
                ? `${summary.bank_account.bank_name} ••••${summary.bank_account.account_number.slice(-4)}`
                : "No payout bank on file"}
            </span>
          ) : (
            <button
              onClick={() => setShowBankModal(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 hover:bg-slate-100/60 flex items-center gap-1.5"
              style={{ color: "var(--text-primary)" }}
            >
              <Building2 size={14} />
              {summary?.bank_account ? `${summary.bank_account.bank_name} ••••${summary.bank_account.account_number.slice(-4)}` : "Add Payout Bank Account"}
            </button>
          )}
          <button
            onClick={load}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-300 hover:bg-slate-100/60"
            title="Refresh balances"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {settlementNotice && (
        <div
          className="rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 border"
          style={
            settlementNotice.tone === "success"
              ? { background: "rgba(16, 185, 129, 0.1)", borderColor: "rgba(16, 185, 129, 0.3)", color: "#059669" }
              : settlementNotice.tone === "error"
              ? { background: "rgba(239, 68, 68, 0.1)", borderColor: "rgba(239, 68, 68, 0.3)", color: "#dc2626" }
              : settlementNotice.tone === "warning"
              ? { background: "rgba(245, 158, 11, 0.1)", borderColor: "rgba(245, 158, 11, 0.3)", color: "#d97706" }
              : { background: "rgba(59, 130, 246, 0.1)", borderColor: "rgba(59, 130, 246, 0.3)", color: "#2563eb" }
          }
        >
          <span className="flex items-center gap-2">
            {settlementNotice.tone === "info" && <Loader2 size={14} className="animate-spin" />}
            {settlementNotice.tone === "success" && <CheckCircle2 size={14} />}
            {(settlementNotice.tone === "warning" || settlementNotice.tone === "error") && <AlertTriangle size={14} />}
            {settlementNotice.text}
          </span>
          <button
            type="button"
            onClick={() => setSettlementNotice(null)}
            className="text-[11px] font-semibold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && !summary ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading live ledger...
        </div>
      ) : currencies.length === 0 ? (
        <div className="rounded-xl p-5 text-center border border-dashed border-slate-300 text-xs text-slate-500">
          No confirmed online or on-site ledger transactions yet. Once a booking is captured or marked paid on site, your balances will appear here in real time.
        </div>
      ) : (
        <div className="space-y-4">
          {currencies.map((cur) => {
            const b = summary!.balances[cur];
            return (
              <div key={cur} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl p-4 border border-amber-500/20 bg-amber-500/5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-amber-600 uppercase">
                      <span>Pending (Escrow)</span>
                      <Clock size={14} />
                    </div>
                    <p className="text-xl font-bold mt-1.5" style={{ color: "var(--text-primary)" }}>
                      {formatMoney(b.pending_escrow, cur)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Releases 24h after check-in</p>
                  </div>

                  <div className="rounded-xl p-4 border border-emerald-500/25 bg-emerald-500/5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-600 uppercase">
                      <span>Available for Payout</span>
                      <CheckCircle2 size={14} />
                    </div>
                    <p className="text-xl font-bold mt-1.5" style={{ color: "var(--text-primary)" }}>
                      {formatMoney(b.available_for_payout, cur)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Ready for bank transfer</p>
                  </div>

                  <div className={`rounded-xl p-4 border ${b.commission_owed > 0 ? "border-red-500/30 bg-red-500/5" : "border-slate-200 bg-slate-50/50"}`}>
                    <div className={`flex items-center justify-between text-[11px] font-semibold uppercase ${b.commission_owed > 0 ? "text-red-600" : "text-slate-500"}`}>
                      <span>Commission Owed</span>
                      <AlertTriangle size={14} />
                    </div>
                    <p className="text-xl font-bold mt-1.5" style={{ color: "var(--text-primary)" }}>
                      {formatMoney(b.commission_owed, cur)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">From Pay-at-Property bookings</p>
                  </div>

                  <div className="rounded-xl p-4 border border-blue-500/20 bg-blue-500/5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-blue-600 uppercase">
                      <span>Total Paid Out</span>
                      <Wallet size={14} />
                    </div>
                    <p className="text-xl font-bold mt-1.5" style={{ color: "var(--text-primary)" }}>
                      {formatMoney(b.total_paid_out, cur)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Completed CEFT payouts</p>
                  </div>
                </div>

                {b.commission_owed > 0 && (
                  <div className="rounded-xl p-4 border border-red-300/60 bg-red-50/60 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-red-900">
                      <strong>Commission balance due ({formatMoney(b.commission_owed, cur)}):</strong>{" "}
                      {isAdminPreview
                        ? "Read-only admin preview — manage commission settlements and vendor payouts from Admin Finance."
                        : "Settle instantly via PayHere, submit a bank deposit receipt, or let it auto-offset from your next online booking."}
                    </div>
                    {!isAdminPreview && (
                      <div className="flex items-center gap-2">
                        <button
                          disabled={payingCurrency === cur}
                          onClick={() => handlePayHereCommission(cur, b.commission_owed)}
                          className="px-3.5 py-2 rounded-lg text-xs font-bold bg-[#051f36] text-white hover:bg-[#0a2e4c] flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {payingCurrency === cur ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
                          Pay Now via PayHere
                        </button>
                        <button
                          onClick={() => {
                            setShowDepositModal(cur);
                            setSlipError(null);
                            setDepositForm({
                              amount: String(b.commission_owed),
                              bank_reference: "",
                              transfer_date: new Date().toISOString().slice(0, 10),
                              receipt_url: "",
                              receipt_sha256: "",
                              slip_filename: "",
                              notes: "",
                            });
                          }}
                          className="px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
                        >
                          <Upload size={14} />
                          Submit Bank Deposit Receipt
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Per-Listing Earnings Breakdown (Stay / Safari / Experience) */}
      {summary && scope === "current" && focusListingId && visibleLedger.length === 0 && (summary.ledger?.length ?? 0) > 0 && (
        <div
          className="rounded-xl p-4 text-center border border-dashed text-xs"
          style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}
        >
          No settled ledger transactions for <strong>{focusListingTitle || "this listing"}</strong> yet — switch to <strong>All Listings</strong> to see activity across other listings under this account.
        </div>
      )}
      {summary && visibleBreakdown.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2.5" style={{ color: "var(--text-tertiary)" }}>
            Earnings Breakdown by Listing
          </h3>
          <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}>
                  <th className="py-2.5 px-3">Listing &amp; Category</th>
                  <th className="py-2.5 px-3">Bookings</th>
                  <th className="py-2.5 px-3 text-right">Gross</th>
                  <th className="py-2.5 px-3 text-right">Your Net ({vendorNetPercent}%)</th>
                  <th className="py-2.5 px-3 text-right">Escrow / Due</th>
                </tr>
              </thead>
              <tbody>
                {visibleBreakdown.map((item) => (
                  <tr
                    key={`${item.listing_id || item.listing_title}-${item.currency}`}
                    className="border-b last:border-0"
                    style={{ borderColor: "var(--border-light)" }}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                          {item.listing_title}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
                          style={listingTypeBadgeStyle(item.listing_type)}
                        >
                          {item.listing_type}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>
                      <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{item.bookings_count}</span>
                      <span className="ml-1.5 text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                        ({[
                          item.online_bookings > 0 ? `${item.online_bookings} Online` : null,
                          item.onsite_bookings > 0 ? `${item.onsite_bookings} Pay at Property` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Confirmed"})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-medium" style={{ color: "var(--text-secondary)" }}>
                      {formatMoney(item.gross_total, item.currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold" style={{ color: "#16a34a" }}>
                      {item.net_earning > 0 ? `+${formatMoney(item.net_earning, item.currency)}` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[11px]">
                      {item.pending_escrow > 0 && (
                        <span className="font-semibold" style={{ color: "#d97706" }}>
                          Escrow: {formatMoney(item.pending_escrow, item.currency)}
                        </span>
                      )}
                      {item.commission_owed > 0 && (
                        <span className="ml-2 font-semibold" style={{ color: "#dc2626" }}>
                          Fee due: {formatMoney(item.commission_owed, item.currency)}
                        </span>
                      )}
                      {item.pending_escrow <= 0 && item.commission_owed <= 0 && (
                        <span style={{ color: "#059669" }}>
                          Available: {formatMoney(item.available_amount, item.currency)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Ledger Entries */}
      {summary && visibleLedger.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2.5" style={{ color: "var(--text-tertiary)" }}>
            Recent Ledger Activity
          </h3>
          <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}>
                  <th className="py-2.5 px-3">Ref</th>
                  <th className="py-2.5 px-3">Listing &amp; Booking Type</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {visibleLedger.slice(0, 15).map((entry) => (
                  <tr key={entry.id} className="border-b last:border-0" style={{ borderColor: "var(--border-light)" }}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{entry.booking_reference || "—"}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {entry.listing_title && (
                          <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                            {entry.listing_title}
                          </span>
                        )}
                        {entry.listing_type && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase"
                            style={listingTypeBadgeStyle(entry.listing_type)}
                          >
                            {entry.listing_type}
                          </span>
                        )}
                        {entry.payment_type && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium"
                            style={{ background: "var(--input-background)", color: "var(--text-secondary)", border: "1px solid var(--border-light)" }}
                          >
                            {entry.payment_type}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>{entry.description || entry.entry_type}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
                        style={
                          entry.status === "escrow"
                            ? { background: "rgba(245,158,11,0.14)", color: "#d97706" }
                            : { background: "rgba(16,185,129,0.14)", color: "#059669" }
                        }
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td
                      className="py-2.5 px-3 text-right font-bold"
                      style={{ color: entry.amount >= 0 ? "#16a34a" : "#dc2626" }}
                    >
                      {entry.amount >= 0 ? "+" : ""}
                      {formatMoney(entry.amount, entry.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bank Deposit Slips & Outgoing CEFT Payout Slips */}
      {summary && ((summary.settlements?.length ?? 0) > 0 || (summary.payouts?.length ?? 0) > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(summary.settlements?.length ?? 0) > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider mb-2.5" style={{ color: "var(--text-tertiary)" }}>
                Commission Payments &amp; Bank Slips
              </h3>
              <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left" style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}>
                      <th className="py-2 px-3">Ref</th>
                      <th className="py-2 px-3">Bank Ref / Slip</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.settlements.slice(0, 8).map((s) => (
                      <tr key={s.id} className="border-b last:border-0" style={{ borderColor: "var(--border-light)" }}>
                        <td className="py-2 px-3 font-mono font-semibold" style={{ color: "var(--text-primary)" }}>
                          {s.reference}
                        </td>
                        <td className="py-2 px-3" style={{ color: "var(--text-secondary)" }}>
                          <span className="font-mono">{s.bank_reference || s.method}</span>
                          {s.transfer_date && <span className="ml-1.5 text-[10px] opacity-75">({s.transfer_date})</span>}
                          {s.receipt_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewSlip({
                                  url: s.receipt_url!,
                                  title: `Bank Deposit Slip — ${s.reference}`,
                                  subtitle: `${formatMoney(s.amount, s.currency)} • Ref: ${s.bank_reference || "N/A"}${s.transfer_date ? ` • ${s.transfer_date}` : ""}`,
                                })
                              }
                              className="ml-2 text-blue-500 hover:underline inline-flex items-center gap-0.5 font-semibold"
                            >
                              View Slip <Maximize2 size={10} />
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 capitalize font-semibold">
                          <span
                            style={{
                              color:
                                s.status === "paid" || s.status === "verified"
                                  ? "#16a34a"
                                  : s.status === "rejected" || s.status === "failed"
                                  ? "#dc2626"
                                  : "#d97706",
                            }}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-bold" style={{ color: "var(--text-primary)" }}>
                          {formatMoney(s.amount, s.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(summary.payouts?.length ?? 0) > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider mb-2.5" style={{ color: "var(--text-tertiary)" }}>
                CEFT Payouts Received
              </h3>
              <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left" style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}>
                      <th className="py-2 px-3">Ref</th>
                      <th className="py-2 px-3">CEFT Ref / Slip</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.payouts.slice(0, 8).map((p) => (
                      <tr key={p.id} className="border-b last:border-0" style={{ borderColor: "var(--border-light)" }}>
                        <td className="py-2 px-3 font-mono font-semibold" style={{ color: "var(--text-primary)" }}>
                          {p.reference}
                        </td>
                        <td className="py-2 px-3" style={{ color: "var(--text-secondary)" }}>
                          <span className="font-mono">{p.bank_reference || "Pending"}</span>
                          {p.receipt_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewSlip({
                                  url: p.receipt_url!,
                                  title: `CEFT Payout Slip — ${p.reference}`,
                                  subtitle: `${formatMoney(p.amount, p.currency)} • CEFT Ref: ${p.bank_reference || "N/A"}`,
                                })
                              }
                              className="ml-2 text-blue-500 hover:underline inline-flex items-center gap-0.5 font-semibold"
                            >
                              Payout Slip <Maximize2 size={10} />
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 capitalize font-semibold" style={{ color: p.status === "paid" ? "#16a34a" : "#d97706" }}>
                          {p.status}
                        </td>
                        <td className="py-2 px-3 text-right font-bold" style={{ color: "var(--text-primary)" }}>
                          {formatMoney(p.amount, p.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bank Deposit Receipt Modal */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitDeposit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Submit Bank Deposit Receipt ({showDepositModal})</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload your CEFT / bank deposit slip. Finance verifies every slip against our bank statement before crediting your ledger.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDepositModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>

            {summary?.viewing_vendor?.id && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                Include your transfer remark code{" "}
                <strong className="font-mono text-slate-900">
                  TRT-VND-{summary.viewing_vendor.id.slice(0, 8).toUpperCase()}
                </strong>{" "}
                on your bank transfer so our team can match it faster.
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                1. Upload Bank Deposit Slip (JPG, PNG, WebP, or PDF) *
              </label>
              {depositForm.receipt_url ? (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 space-y-2">
                  <div className="relative">
                    <img
                      src={getSlipPreviewUrl(depositForm.receipt_url, 1)}
                      alt="Uploaded bank slip preview"
                      onClick={() =>
                        setPreviewSlip({
                          url: depositForm.receipt_url,
                          title: depositForm.slip_filename || "Uploaded Bank Deposit Slip",
                          subtitle: depositForm.bank_reference ? `Ref: ${depositForm.bank_reference}` : undefined,
                        })
                      }
                      className="w-full max-h-44 object-contain rounded-lg bg-white border border-emerald-200 cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSlip({
                          url: depositForm.receipt_url,
                          title: depositForm.slip_filename || "Uploaded Bank Deposit Slip",
                          subtitle: depositForm.bank_reference ? `Ref: ${depositForm.bank_reference}` : undefined,
                        })
                      }
                      className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-slate-900/85 hover:bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 shadow"
                    >
                      <Maximize2 size={11} /> Maximize
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-900 truncate">
                        {depositForm.slip_filename || "Bank slip uploaded"}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSlip({
                            url: depositForm.receipt_url,
                            title: depositForm.slip_filename || "Uploaded Bank Deposit Slip",
                            subtitle: depositForm.bank_reference ? `Ref: ${depositForm.bank_reference}` : undefined,
                          })
                        }
                        className="text-[11px] text-emerald-700 hover:underline inline-flex items-center gap-1 font-semibold"
                      >
                        Preview &amp; Maximize <Maximize2 size={10} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDepositForm((prev) => ({
                          ...prev,
                          receipt_url: "",
                          receipt_sha256: "",
                          slip_filename: "",
                        }))
                      }
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                      title="Remove slip"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/70 px-4 py-5 cursor-pointer transition-colors">
                  {uploadingSlip ? (
                    <>
                      <Loader2 size={20} className="animate-spin text-slate-600" />
                      <span className="text-xs font-semibold text-slate-700">Uploading &amp; verifying slip...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={20} className="text-slate-500" />
                      <span className="text-xs font-semibold text-slate-700">Click to upload bank slip photo or PDF</span>
                      <span className="text-[11px] text-slate-500">JPG, PNG, WebP, or PDF • Max 10 MB</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={uploadingSlip}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      void handleUploadDepositSlip(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
              {slipError && <p className="text-[11px] text-red-600 mt-1.5 font-medium">{slipError}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">2. Amount ({showDepositModal}) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={depositForm.amount}
                  onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Transfer Date *</label>
                <input
                  type="date"
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  value={depositForm.transfer_date}
                  onChange={(e) => setDepositForm({ ...depositForm, transfer_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bank / Slip Reference <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. CEFT ref or deposit slip number (if shown)"
                value={depositForm.bank_reference}
                onChange={(e) => setDepositForm({ ...depositForm, bank_reference: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notes <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Deposited at Commercial Bank Colombo 03 branch"
                value={depositForm.notes}
                onChange={(e) => setDepositForm({ ...depositForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowDepositModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingDeposit || uploadingSlip || !depositForm.receipt_url}
                className="px-4 py-2 rounded-lg bg-[#051f36] text-white text-xs font-bold disabled:opacity-50"
              >
                {submittingDeposit ? "Submitting..." : "Submit for Verification"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bank Account Modal */}
      {showBankModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveBank} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Payout Bank Account Details</h3>
            <p className="text-xs text-slate-500">Travel Ready Tours sends your weekly/bi-weekly CEFT payouts to this account.</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bank Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Commercial Bank"
                  value={bankForm.bank_name}
                  onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Branch *</label>
                <input
                  type="text"
                  required
                  placeholder="Colombo 03"
                  value={bankForm.branch_name}
                  onChange={(e) => setBankForm({ ...bankForm, branch_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Account Holder Name *</label>
              <input
                type="text"
                required
                value={bankForm.account_holder_name}
                onChange={(e) => setBankForm({ ...bankForm, account_holder_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Number *</label>
                <input
                  type="text"
                  required
                  value={bankForm.account_number}
                  onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">SWIFT (optional)</label>
                <input
                  type="text"
                  value={bankForm.swift_code}
                  onChange={(e) => setBankForm({ ...bankForm, swift_code: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBankModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button type="submit" disabled={savingBank} className="px-4 py-2 rounded-lg bg-[#051f36] text-white text-xs font-bold disabled:opacity-50">
                {savingBank ? "Saving..." : "Save Bank Account"}
              </button>
            </div>
          </form>
        </div>
      )}
      <SlipPreviewModal slip={previewSlip} onClose={() => setPreviewSlip(null)} />
    </div>
  );
}
