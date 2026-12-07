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
} from "lucide-react";
import {
  getVendorFinanceSummary,
  saveVendorBankAccount,
  startPayHereCommissionSettlement,
  submitBankDepositSettlement,
  redirectToPayHere,
  type VendorFinanceSummary,
} from "../api/financeApi";
import { formatMoney } from "../../lib/money";
import { useToast } from "../shared/Toast";

export function VendorFinancePanel() {
  const toast = useToast();
  const [summary, setSummary] = useState<VendorFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [payingCurrency, setPayingCurrency] = useState<string | null>(null);
  const [showDepositModal, setShowDepositModal] = useState<string | null>(null);
  const [showBankModal, setShowBankModal] = useState(false);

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
  const [depositForm, setDepositForm] = useState({
    amount: "",
    bank_reference: "",
    receipt_url: "",
    notes: "",
  });
  const [submittingDeposit, setSubmittingDeposit] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await getVendorFinanceSummary();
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
  }, []);

  const handlePayHereCommission = async (currency: string, amount: number) => {
    setPayingCurrency(currency);
    try {
      const res = await startPayHereCommissionSettlement(currency, amount);
      redirectToPayHere(res.checkout.url, res.checkout.method, res.checkout.fields);
    } catch (err: any) {
      toast.error("Could not start PayHere payment", err?.message || "Please try again.");
      setPayingCurrency(null);
    }
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showDepositModal) return;
    setSubmittingDeposit(true);
    try {
      await submitBankDepositSettlement({
        currency: showDepositModal,
        amount: Number(depositForm.amount),
        bank_reference: depositForm.bank_reference,
        receipt_url: depositForm.receipt_url || undefined,
        notes: depositForm.notes || undefined,
      });
      toast.success("Receipt Submitted", "Our finance team will verify your bank deposit and update your balance.");
      setShowDepositModal(null);
      setDepositForm({ amount: "", bank_reference: "", receipt_url: "", notes: "" });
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

  const currencies = summary ? Object.keys(summary.balances) : [];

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
          <h2 className="text-[18px] font-bold flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
            <Wallet size={20} className="text-emerald-500" />
            Live Account Balance &amp; Payouts
          </h2>
          <p className="text-[12px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
            Online bookings unlock 24h after check-in/start • Platform fee: {summary?.commission_rate_percent ?? 15}%
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowBankModal(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 hover:bg-slate-100/60 flex items-center gap-1.5"
            style={{ color: "var(--text-primary)" }}
          >
            <Building2 size={14} />
            {summary?.bank_account ? `${summary.bank_account.bank_name} ••••${summary.bank_account.account_number.slice(-4)}` : "Add Payout Bank Account"}
          </button>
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
                      <strong>Commission balance due ({formatMoney(b.commission_owed, cur)}):</strong> Settle instantly via PayHere, submit a bank deposit receipt, or let it auto-offset from your next online booking.
                    </div>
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
                          setDepositForm({ amount: String(b.commission_owed), bank_reference: "", receipt_url: "", notes: "" });
                        }}
                        className="px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
                      >
                        <Upload size={14} />
                        Submit Bank Deposit Receipt
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Ledger Entries */}
      {summary && summary.ledger.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2.5" style={{ color: "var(--text-tertiary)" }}>
            Recent Ledger Activity
          </h3>
          <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-light)" }}>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}>
                  <th className="py-2.5 px-3">Ref</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {summary.ledger.slice(0, 10).map((entry) => (
                  <tr key={entry.id} className="border-b last:border-0" style={{ borderColor: "var(--border-light)" }}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{entry.booking_reference || "—"}</td>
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

      {/* Bank Deposit Receipt Modal */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitDeposit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Submit Bank Deposit Receipt ({showDepositModal})</h3>
            <p className="text-xs text-slate-500">
              Transfer your commission to Travel Ready Tours&apos; bank account and enter the transfer reference below. Our finance team will verify and credit your ledger.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount ({showDepositModal})</label>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bank Transfer / Slip Reference *</label>
              <input
                type="text"
                required
                placeholder="e.g. CEFT-20261203-88412"
                value={depositForm.bank_reference}
                onChange={(e) => setDepositForm({ ...depositForm, bank_reference: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Receipt Image / Link (optional)</label>
              <input
                type="url"
                placeholder="https://..."
                value={depositForm.receipt_url}
                onChange={(e) => setDepositForm({ ...depositForm, receipt_url: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes (optional)</label>
              <textarea
                rows={2}
                value={depositForm.notes}
                onChange={(e) => setDepositForm({ ...depositForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowDepositModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button type="submit" disabled={submittingDeposit} className="px-4 py-2 rounded-lg bg-[#051f36] text-white text-xs font-bold disabled:opacity-50">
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
    </div>
  );
}
