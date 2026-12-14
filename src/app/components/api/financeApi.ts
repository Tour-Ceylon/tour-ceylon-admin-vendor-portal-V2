import { apiFetch } from "./apiClient";

export interface CurrencyBalance {
  currency: string;
  pending_escrow: number;
  available_for_payout: number;
  commission_owed: number;
  net_balance: number;
  total_paid_out: number;
  total_gross_bookings: number;
  total_commission: number;
  total_settled: number;
}

export interface VendorBankAccount {
  id: string;
  bank_name: string;
  branch_name: string;
  account_holder_name: string;
  account_number: string;
  swift_code?: string | null;
  notes?: string | null;
  updated_at?: string | null;
}

export interface VendorLedgerEntryItem {
  id: string;
  currency: string;
  entry_type: string;
  payment_type?: string | null;
  listing_id?: string | null;
  listing_title?: string | null;
  listing_type?: string | null;
  amount: number;
  gross_amount?: number | null;
  commission_rate?: number | null;
  booking_reference?: string | null;
  status: "escrow" | "available";
  available_at?: string | null;
  description?: string | null;
  created_at?: string | null;
}

export interface VendorListingFinanceBreakdown {
  listing_id?: string | null;
  listing_title: string;
  listing_type: string;
  currency: string;
  bookings_count: number;
  online_bookings: number;
  onsite_bookings: number;
  gross_total: number;
  net_earning: number;
  commission_owed: number;
  pending_escrow: number;
  available_amount: number;
}

export interface VendorPayoutItem {
  id: string;
  reference: string;
  vendor_id: string;
  vendor_name: string;
  vendor_email?: string | null;
  currency: string;
  amount: number;
  status: "pending" | "processing" | "paid" | "failed";
  bank_snapshot?: {
    bank_name?: string;
    branch_name?: string;
    account_holder_name?: string;
    account_number?: string;
    swift_code?: string | null;
  } | null;
  bank_reference?: string | null;
  receipt_url?: string | null;
  receipt_sha256?: string | null;
  notes?: string | null;
  paid_at?: string | null;
  created_at?: string | null;
}

export interface VendorSettlementItem {
  id: string;
  reference: string;
  vendor_id: string;
  vendor_name: string;
  vendor_email?: string | null;
  currency: string;
  amount: number;
  method: "payhere" | "bank_deposit";
  status: "pending" | "submitted" | "verified" | "rejected" | "paid" | "failed" | "cancelled";
  bank_reference?: string | null;
  transfer_date?: string | null;
  receipt_url?: string | null;
  receipt_sha256?: string | null;
  notes?: string | null;
  paid_at?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
}

export interface UploadedFinanceSlipResponse {
  receipt_url: string;
  receipt_sha256: string;
  filename: string;
  folder: string;
  direction: "incoming" | "outgoing";
}

export interface ViewingVendorMeta {
  id: string;
  name: string;
  email?: string | null;
  is_admin_preview: boolean;
}

export interface VendorFinanceSummary {
  commission_rate_percent: number;
  viewing_vendor?: ViewingVendorMeta | null;
  balances: Record<string, CurrencyBalance>;
  bank_account: VendorBankAccount | null;
  listing_breakdown?: VendorListingFinanceBreakdown[];
  ledger: VendorLedgerEntryItem[];
  payouts: VendorPayoutItem[];
  settlements: VendorCommissionSettlementItem[];
}

export type VendorCommissionSettlementItem = VendorSettlementItem;

export interface AdminFinanceOverview {
  totals_by_currency: Record<
    string,
    {
      gmv: number;
      platform_commission: number;
      escrow_held: number;
      payable_to_vendors: number;
      commission_owed_by_vendors: number;
      total_paid_out: number;
    }
  >;
  vendor_summaries: Array<{
    vendor_id: string;
    vendor_name: string;
    vendor_email?: string | null;
    currency: string;
    gross_bookings: number;
    platform_commission: number;
    pending_escrow: number;
    available_for_payout: number;
    commission_owed: number;
    total_paid_out: number;
    has_bank_account: boolean;
    bank_summary?: string | null;
  }>;
  pending_bank_settlements_count: number;
}

// ── Vendor APIs ──────────────────────────────────────────────────────────────

export function getVendorFinanceSummary(params?: {
  vendorId?: string | null;
  listingId?: string | null;
  limit?: number;
}): Promise<VendorFinanceSummary> {
  const qs = new URLSearchParams();
  if (params?.vendorId) qs.set("vendor_id", params.vendorId);
  if (params?.listingId) qs.set("listing_id", params.listingId);
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch(`/finance/vendor/summary${suffix}`);
}

export function saveVendorBankAccount(payload: {
  bank_name: string;
  branch_name: string;
  account_holder_name: string;
  account_number: string;
  swift_code?: string;
  notes?: string;
}): Promise<{ bank_account: VendorBankAccount }> {
  return apiFetch("/finance/vendor/bank-account", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function startPayHereCommissionSettlement(
  currency: string,
  amount?: number,
  urls?: { return_url?: string; cancel_url?: string }
): Promise<{
  settlement: VendorSettlementItem;
  checkout: {
    payment_id: string;
    order_id: string;
    url: string;
    method: string;
    fields: Record<string, string>;
    amount: number;
    currency: string;
  };
}> {
  return apiFetch("/finance/vendor/settle-commission/payhere", {
    method: "POST",
    headers: { "Idempotency-Key": `vset-${currency}-${Date.now()}` },
    body: JSON.stringify({
      currency,
      amount,
      return_url: urls?.return_url,
      cancel_url: urls?.cancel_url,
    }),
  });
}

export function getPaymentStatus(paymentId: string): Promise<{
  payment_id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
}> {
  return apiFetch(`/payments/${paymentId}/status`);
}

export function uploadIncomingCommissionSlip(file: File): Promise<UploadedFinanceSlipResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch("/finance/vendor/settle-commission/upload-slip", {
    method: "POST",
    body: formData,
  });
}

export function submitBankDepositSettlement(payload: {
  currency: string;
  amount: number;
  bank_reference: string;
  transfer_date?: string;
  receipt_url?: string;
  receipt_sha256?: string;
  notes?: string;
}): Promise<{ settlement: VendorSettlementItem }> {
  return apiFetch("/finance/vendor/settle-commission/bank-deposit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function markBookingPaidOnSite(inquiryId: string): Promise<{
  id: string;
  reference: string;
  paymentStatus: string;
  commissionAmount: number;
  currency: string;
}> {
  return apiFetch(`/vendor/booking-inquiries/${inquiryId}/collect-onsite`, {
    method: "POST",
  });
}

export function markBookingNoShow(inquiryId: string): Promise<{
  id: string;
  reference: string;
  status: string;
  message: string;
}> {
  return apiFetch(`/vendor/booking-inquiries/${inquiryId}/no-show`, {
    method: "POST",
  });
}

// ── Admin APIs ───────────────────────────────────────────────────────────────

export function getAdminFinanceOverview(): Promise<AdminFinanceOverview> {
  return apiFetch("/finance/admin/overview");
}

export function listAdminPayouts(statusFilter?: string): Promise<{ payouts: VendorPayoutItem[] }> {
  const qs = statusFilter && statusFilter !== "all" ? `?status_filter=${encodeURIComponent(statusFilter)}` : "";
  return apiFetch(`/finance/admin/payouts${qs}`);
}

export function createAdminPayout(payload: {
  vendor_id: string;
  currency: string;
  amount?: number;
  notes?: string;
}): Promise<{ payout: VendorPayoutItem }> {
  return apiFetch("/finance/admin/payouts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function uploadOutgoingPayoutSlip(
  vendorId: string,
  file: File
): Promise<UploadedFinanceSlipResponse> {
  const formData = new FormData();
  formData.append("vendor_id", vendorId);
  formData.append("file", file);
  return apiFetch("/finance/admin/payouts/upload-slip", {
    method: "POST",
    body: formData,
  });
}

export function markAdminPayoutPaid(
  payoutId: string,
  payload: {
    bank_reference: string;
    receipt_url?: string;
    receipt_sha256?: string;
    notes?: string;
  }
): Promise<{ payout: VendorPayoutItem }> {
  return apiFetch(`/finance/admin/payouts/${payoutId}/mark-paid`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function listAdminSettlements(statusFilter?: string): Promise<{ settlements: VendorSettlementItem[] }> {
  const qs = statusFilter && statusFilter !== "all" ? `?status_filter=${encodeURIComponent(statusFilter)}` : "";
  return apiFetch(`/finance/admin/settlements${qs}`);
}

export function reviewAdminSettlement(
  settlementId: string,
  payload: { approve: boolean; verified_amount?: number; notes?: string }
): Promise<{ settlement: VendorSettlementItem }> {
  return apiFetch(`/finance/admin/settlements/${settlementId}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Submit a signed PayHere POST form directly from the browser. */
export function redirectToPayHere(url: string, method: string, fields: Record<string, string>) {
  const form = document.createElement("form");
  form.method = method || "POST";
  form.action = url;
  Object.entries(fields).forEach(([k, v]) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = k;
    input.value = String(v ?? "");
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();
}
