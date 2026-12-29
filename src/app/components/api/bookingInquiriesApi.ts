/**
 * Booking Inquiries API service
 * Provides typed wrappers around the admin and vendor booking inquiry endpoints.
 *
 * Admin routes:  GET/PATCH /api/v1/admin/booking-inquiries/...
 * Vendor routes: GET/PATCH /api/v1/vendor/booking-inquiries/...
 */

import { apiFetch } from "./apiClient";
import type { SelectedRoomItem } from "../../types/booking";

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

export type InquiryStatus =
  | "pending_contact"
  | "contacted"
  | "quoted"
  | "converted_to_booking"
  | "cancelled";

export type { SelectedRoomItem };

export interface CartItemSummary {
  listingId: string;
  title: string;
  travelDate?: string;
  travelDateEnd?: string;
  travelDateRaw?: string;
  travel_date?: string;
  travel_date_end?: string;
  travel_date_raw?: string;
  travelCount: number;
  price: number;
  baseCurrency: string;
  selectedRooms?: SelectedRoomItem[];
  selected_rooms?: SelectedRoomItem[];
  vendorId?: string;
  vendorName?: string;
  vendorEmail?: string;
  vendorRole?: string;
}

export interface AdminBookingInquiryItem {
  id: string;
  reference: string;
  status: InquiryStatus;

  // Customer
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  nationality: string;
  emergencyContact?: string;

  // Trip
  numberOfTravelers: number;
  specialRequests?: string;
  /** How the guest intends to pay (FLOW-1). Older inquiries only have this as text in specialRequests. */
  paymentMethod?: "pay_at_property" | "bank_transfer" | "online" | null;
  cartItems: CartItemSummary[];

  // Vendor / Creator
  vendorId?: string;
  vendorName?: string;
  vendorEmail?: string;
  vendorRole?: string;

  // Financials
  subtotal?: number;
  total?: number;
  currency?: string;
  /** Latest online payment: initiated | pending | succeeded | failed | cancelled | chargedback. The admin API sends snake_case. */
  paymentStatus?: string | null;
  payment_status?: string | null;

  // Meta
  createdAt: string;
  updatedAt: string;
}

export interface AdminBookingInquiryMetrics {
  totalValue: number;
  pendingValue: number;
  confirmedOrConvertedCount: number;
  cancelledCount: number;
}

export interface AdminBookingInquiryPaginatedResponse {
  items: AdminBookingInquiryItem[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  statusCounts: Record<string, number>;
  metrics: AdminBookingInquiryMetrics;
}

export interface VendorBookingInquiryPaginatedResponse {
  items: AdminBookingInquiryItem[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  statusCounts: Record<InquiryStatus, number>;
}

// ---------------------------------------------------------------------------
// Admin API
// ---------------------------------------------------------------------------

export interface AdminListParams {
  status?: InquiryStatus | "all";
  search?: string;
  page?: number;
  perPage?: number;
  createdFrom?: string;
  createdTo?: string;
}

/**
 * Fetch paginated booking inquiries for the admin panel.
 */
export async function adminListBookingInquiries(
  params: AdminListParams = {}
): Promise<AdminBookingInquiryPaginatedResponse> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all")
    qs.set("status_filter", params.status);
  if (params.search) qs.set("search", params.search);
  if (params.page) qs.set("page", String(params.page));
  if (params.perPage) qs.set("per_page", String(params.perPage));
  if (params.createdFrom) qs.set("created_from", params.createdFrom);
  if (params.createdTo) qs.set("created_to", params.createdTo);

  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch(`/booking-inquiries/${query}`);
}

/**
 * Update a booking inquiry status as admin.
 * Allowed: contacted | quoted | converted_to_booking | cancelled
 */
export async function adminUpdateInquiryStatus(
  inquiryId: string,
  status: InquiryStatus
): Promise<AdminBookingInquiryItem> {
  return apiFetch(`/booking-inquiries/${inquiryId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

// ---------------------------------------------------------------------------
// Vendor API
// ---------------------------------------------------------------------------

export interface VendorListParams {
  status?: InquiryStatus | "all";
  search?: string;
  page?: number;
  perPage?: number;
  createdFrom?: string;
  createdTo?: string;
}

/**
 * Fetch paginated booking inquiries for the currently logged-in vendor.
 */
export async function vendorListBookingInquiries(
  params: VendorListParams = {}
): Promise<VendorBookingInquiryPaginatedResponse> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all")
    qs.set("status_filter", params.status);
  if (params.search) qs.set("search", params.search);
  if (params.page) qs.set("page", String(params.page));
  if (params.perPage) qs.set("per_page", String(params.perPage));
  if (params.createdFrom) qs.set("created_from", params.createdFrom);
  if (params.createdTo) qs.set("created_to", params.createdTo);

  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch(`/vendor/booking-inquiries/${query}`);
}

/**
 * Update a booking inquiry status as vendor.
 * Only: contacted | quoted
 */
export async function vendorUpdateInquiryStatus(
  inquiryId: string,
  status: InquiryStatus
): Promise<AdminBookingInquiryItem> {
  return apiFetch(`/vendor/booking-inquiries/${inquiryId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export interface SendPaymentLinkResult {
  sent: boolean;
  paymentUrl: string;
  expiresAt: string;
  message: string;
}

/**
 * Email the guest a (new) secure pay link for an approved, unpaid stay.
 * Works for admins and for the vendor that owns the stay.
 */
export async function sendInquiryPaymentLink(inquiryId: string): Promise<SendPaymentLinkResult> {
  return apiFetch(`/vendor/booking-inquiries/${inquiryId}/payment-link`, {
    method: "POST",
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Derive a display-friendly booking type from the first cart item's title.
 * Falls back to "Inquiry" if no title is available.
 */
export function inferBookingType(items?: CartItemSummary[], reference?: string): string {
  const ref = (reference || "").toUpperCase();
  if (ref.startsWith("STY-")) return "Stay";
  if (ref.startsWith("SAF-")) return "Safari";
  if (ref.startsWith("TRN-") || ref.startsWith("TRP-")) return "Transfer";

  if (!items || items.length === 0) return "Inquiry";

  const first = items[0];
  const selectedRooms = first.selectedRooms || (first as any).selected_rooms;
  if (selectedRooms && selectedRooms.length > 0) return "Stay";

  const title = (first.title || "").toLowerCase();
  if (title.includes("transfer") || title.includes("transport")) return "Transfer";
  if (title.includes("safari")) return "Safari";
  if (
    title.includes("stay") ||
    title.includes("hotel") ||
    title.includes("villa") ||
    title.includes("resort") ||
    title.includes("inn") ||
    title.includes("lodge") ||
    title.includes("hills") ||
    title.includes("araliya") ||
    title.includes("bungalow") ||
    title.includes("cabin")
  ) {
    return "Stay";
  }
  if (title.includes("tour") || title.includes("heritage") || title.includes("walk"))
    return "Tour";
  if (
    title.includes("experience") ||
    title.includes("food") ||
    title.includes("cooking")
  ) {
    return "Experience";
  }
  return "Stay";
}

/**
 * Map the backend's online payment status to the portal's payment status.
 * No online payment (or one that has not completed) reads as unpaid.
 */
export function mapPaymentStatusToUI(
  status?: string | null
): "paid" | "authorized" | "voided" | "unpaid" | "refunded" | "partially_refunded" | "chargedback" | "failed" | "pay_later" {
  // Covers the server's Payment statuses (initiated, pending, authorized, succeeded, voided,
  // failed, cancelled, refunded, partially_refunded, chargedback) and PaymentTransactionStatus.
  switch ((status || "").toLowerCase()) {
    case "succeeded":
      return "paid";
    case "authorized":
      return "authorized";
    case "voided":
      return "voided";
    case "partially_refunded":
      return "partially_refunded";
    case "chargedback":
      return "chargedback";
    case "refunded":
      return "refunded";
    case "not_required":
      return "pay_later";
    case "failed":
    case "cancelled":
      return "failed";
    default:
      return "unpaid";
  }
}

/**
 * Map backend InquiryStatus to the admin UI BookingStatus equivalent.
 */
export function mapInquiryStatusToUI(
  status: InquiryStatus | string
): "pending" | "confirmed" | "completed" | "cancelled" | "rejected" | "refunded" {
  switch (status) {
    case "pending_contact":
      return "pending";
    case "contacted":
      return "pending";
    case "quoted":
      return "confirmed";
    case "converted_to_booking":
      return "completed";
    case "cancelled":
      return "cancelled";
    default:
      return "pending";
  }
}
