import { useState, useEffect, useCallback } from "react";
import {
  Search,
  Filter,
  Download,
  Calendar,
  ChevronDown,
  CheckSquare,
  MoreHorizontal,
  Eye,
  Edit2,
  XCircle,
  Clock,
  CheckCircle,
  AlertTriangle,
  DollarSign,
  User,
  MapPin,
  Car,
  CreditCard,
  TrendingUp,
  RefreshCw,
  FileText,
  Phone,
  Mail,
  Wallet,
  Building2,
  Compass,
  Globe,
  Anchor,
  BarChart3,
} from "lucide-react";
import { BookingDetailDrawer } from "./BookingDetailDrawer";
import { useCommonActions } from "../../hooks/useCommonActions";
import { useToast } from "../shared/Toast";
import { FilterModal, type FilterOption } from "../shared/FilterModal";
import { useAuth } from "../../contexts/AuthContext";
import { formatMoney, formatTotals, sumByCurrency } from "../../lib/money";
import type { BookingRow, BookingStatus, BookingType, PaymentStatus } from "../../types/booking";
import {
  adminListBookingInquiries,
  vendorListBookingInquiries,
  adminUpdateInquiryStatus,
  vendorUpdateInquiryStatus,
  mapPaymentStatusToUI,
  inferBookingType,
  mapInquiryStatusToUI,
  type AdminBookingInquiryItem,
  type AdminBookingInquiryPaginatedResponse,
  type InquiryStatus,
} from "../api/bookingInquiriesApi";


type Booking = BookingRow;

const BOOKING_STATUS_CONFIG: Record<BookingStatus, { bg: string; text: string; dot: string; icon: any }> = {
  pending: { bg: "rgba(245, 158, 11, 0.1)", text: "#fbbf24", dot: "#f59e0b", icon: Clock },
  confirmed: { bg: "rgba(34, 197, 94, 0.1)", text: "#4ade80", dot: "#22c55e", icon: CheckCircle },
  completed: { bg: "rgba(59, 130, 246, 0.1)", text: "#60a5fa", dot: "#3b82f6", icon: CheckSquare },
  cancelled: { bg: "rgba(100, 116, 139, 0.1)", text: "#94a3b8", dot: "#64748b", icon: XCircle },
  rejected: { bg: "rgba(239, 68, 68, 0.1)", text: "#f87171", dot: "#ef4444", icon: XCircle },
  refunded: { bg: "rgba(168, 85, 247, 0.1)", text: "#a78bfa", dot: "#8b5cf6", icon: RefreshCw },
};

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { bg: string; text: string }> = {
  paid: { bg: "rgba(34, 197, 94, 0.1)", text: "#4ade80" },
  authorized: { bg: "rgba(14, 165, 233, 0.12)", text: "#38bdf8" },
  unpaid: { bg: "rgba(239, 68, 68, 0.1)", text: "#f87171" },
  partially_paid: { bg: "rgba(245, 158, 11, 0.1)", text: "#fbbf24" },
  voided: { bg: "rgba(100, 116, 139, 0.12)", text: "#94a3b8" },
  refunded: { bg: "rgba(168, 85, 247, 0.1)", text: "#a78bfa" },
  partially_refunded: { bg: "rgba(168, 85, 247, 0.1)", text: "#c084fc" },
  chargedback: { bg: "rgba(220, 38, 38, 0.14)", text: "#f87171" },
  failed: { bg: "rgba(239, 68, 68, 0.1)", text: "#f87171" },
  pay_later: { bg: "rgba(59, 130, 246, 0.1)", text: "#60a5fa" },
};

const PER_PAGE = 25;

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function resolveCreatedDateBounds(
  dateRange: string,
  extraFilters: Record<string, any>
): { createdFrom?: string; createdTo?: string } {
  const customFrom = typeof extraFilters.dateFrom === "string" && extraFilters.dateFrom.trim()
    ? extraFilters.dateFrom.trim()
    : undefined;
  const customTo = typeof extraFilters.dateTo === "string" && extraFilters.dateTo.trim()
    ? extraFilters.dateTo.trim()
    : undefined;

  if (customFrom || customTo) {
    return { createdFrom: customFrom, createdTo: customTo };
  }

  const today = new Date();
  const todayStr = toLocalIsoDate(today);
  switch (dateRange) {
    case "today":
      return { createdFrom: todayStr, createdTo: todayStr };
    case "last_7d": {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { createdFrom: toLocalIsoDate(start), createdTo: todayStr };
    }
    case "last_30d": {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { createdFrom: toLocalIsoDate(start), createdTo: todayStr };
    }
    case "this_month": {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { createdFrom: toLocalIsoDate(start), createdTo: todayStr };
    }
    default:
      return {};
  }
}

const TYPE_COLORS: Record<BookingType, { bg: string; text: string; border: string; icon: any }> = {
  Stay: { bg: "rgba(37, 99, 235, 0.12)", text: "#60a5fa", border: "rgba(37,99,235,0.25)", icon: Building2 },
  Tour: { bg: "rgba(8, 145, 178, 0.12)", text: "#22d3ee", border: "rgba(8,145,178,0.25)", icon: Compass },
  Safari: { bg: "rgba(5, 150, 105, 0.12)", text: "#34d399", border: "rgba(5,150,105,0.25)", icon: Globe },
  Experience: { bg: "rgba(217, 119, 6, 0.12)", text: "#fbbf24", border: "rgba(217,119,6,0.25)", icon: Anchor },
  Transfer: { bg: "rgba(100, 116, 139, 0.12)", text: "#94a3b8", border: "rgba(100,116,139,0.25)", icon: Car },
};

// Helper: convert an AdminBookingInquiryItem to the local Booking shape
function inquiryToBooking(inq: AdminBookingInquiryItem): Booking {
  const firstItem = inq.cartItems?.[0];
  const formatDisplayDate = (val?: string, endVal?: string, rawVal?: string) => {
    const effective = rawVal || (val && endVal ? `${val} to ${endVal}` : val);
    if (!effective) return "TBD";
    if (effective.includes(" to ")) {
      const [start, end] = effective.split(" to ");
      const s = new Date(start.trim());
      const e = new Date(end.trim());
      const sStr = !isNaN(s.getTime()) ? s.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : start.trim();
      const eStr = !isNaN(e.getTime()) ? e.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : end.trim();
      return `${sStr} - ${eStr}`;
    }
    const d = new Date(effective);
    return !isNaN(d.getTime()) ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : effective;
  };
  const rawDateStr = (firstItem as any)?.travelDateRaw || (firstItem as any)?.travel_date_raw;
  const endDateStr = (firstItem as any)?.travelDateEnd || (firstItem as any)?.travel_date_end;
  const startDateStr = firstItem?.travelDate || (firstItem as any)?.travel_date;
  const travelDate = formatDisplayDate(startDateStr, endDateStr, rawDateStr);

  let checkInStr = "";
  let checkOutStr = "";
  if (rawDateStr && rawDateStr.includes(" to ")) {
    const parts = rawDateStr.split(" to ");
    checkInStr = parts[0]?.trim();
    checkOutStr = parts[1]?.trim();
  } else if (startDateStr && endDateStr) {
    checkInStr = startDateStr;
    checkOutStr = endDateStr;
  }

  return {
    id: inq.reference || inq.id,
    _inquiryId: inq.id,          // raw UUID for API calls
    _inquiryStatus: inq.status,  // raw backend status
    customer: {
      name: `${inq.firstName || 'N/A'} ${inq.lastName || ''}`.trim(),
      email: inq.email || 'N/A',
      phone: inq.phone || 'N/A',
    },
    type: (inferBookingType(inq.cartItems, inq.reference) || "Stay") as BookingType,
    listing: firstItem?.title || "—",
    vendor: inq.vendorName || (firstItem as any)?.vendorName || (firstItem as any)?.vendor_name || "—",
    vendorEmail: inq.vendorEmail || (firstItem as any)?.vendorEmail || (firstItem as any)?.vendor_email,
    vendorRole: inq.vendorRole || (firstItem as any)?.vendorRole || (firstItem as any)?.vendor_role,
    travelDate,
    checkIn: checkInStr,
    checkOut: checkOutStr,
    amount: inq.total || inq.subtotal || 0,
    currency: inq.currency || "LKR",
    bookingStatus: mapInquiryStatusToUI(inq.status),
    paymentStatus: mapPaymentStatusToUI(inq.paymentStatus ?? inq.payment_status) as PaymentStatus,
    rawPaymentStatus: inq.paymentStatus ?? inq.payment_status ?? null,
    // Admin API returns snake_case (created_at); the vendor API returns camelCase
    createdAt: (() => {
      const created = inq.createdAt || (inq as any).created_at;
      const parsed = created ? new Date(created) : null;
      return parsed && !isNaN(parsed.getTime())
        ? parsed.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })
        : "—";
    })(),
    rawCreatedAt: inq.createdAt || (inq as any).created_at,
    rawUpdatedAt: inq.updatedAt || (inq as any).updated_at,
    passengers: inq.numberOfTravelers,
    specialRequests: inq.specialRequests,
    paymentMethod: inq.paymentMethod ?? (inq as any).payment_method ?? null,
    nationality: inq.nationality,
    cartItems: (inq.cartItems || []).map((ci: any) => ({
      listingId: ci.listingId || ci.listing_id,
      title: ci.title || ci.variantName || ci.variant_name || "Item",
      variantId: ci.variantId || ci.variant_id,
      variantName: ci.variantName || ci.variant_name,
      bookingUnit: ci.bookingUnit || ci.booking_unit,
      travelDate: ci.travelDateRaw || ci.travel_date_raw || (ci.travelDate && (ci.travelDateEnd || ci.travel_date_end) ? `${ci.travelDate} to ${ci.travelDateEnd || ci.travel_date_end}` : ci.travelDate),
      travelDateEnd: ci.travelDateEnd || ci.travel_date_end,
      travelDateRaw: ci.travelDateRaw || ci.travel_date_raw,
      travelCount: ci.travelCount || ci.travel_count || 1,
      price: ci.price,
      baseCurrency: ci.baseCurrency || ci.base_currency,
      selectedRooms: ci.selectedRooms || ci.selected_rooms || [],
      dateChange: ci.dateChange || ci.date_change,
    })),
  };
}

export function BookingsPage() {
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [selectedBookings, setSelectedBookings] = useState<Set<string>>(new Set());
  const [dateRange, setDateRange] = useState("all_time");
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [extraFilters, setExtraFilters] = useState<Record<string, any>>({});
  const [page, setPage] = useState(1);

  // Live data state
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [apiMeta, setApiMeta] = useState<Omit<AdminBookingInquiryPaginatedResponse, "items"> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState<string | null>(null); // inquiry ID being updated

  const toast = useToast();
  const { handleExport } = useCommonActions();
  const { effectiveUser, viewAsVendor } = useAuth();
  const isVendorView = effectiveUser?.role === "vendor" || viewAsVendor;

  // Fetch live booking inquiries from backend
  const fetchInquiries = useCallback(async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const statusParam: InquiryStatus | "all" =
        filterStatus === "all" ? "all" :
        filterStatus === "pending"   ? "pending_contact"      :
        filterStatus === "confirmed" ? "quoted"               :
        filterStatus === "completed" ? "converted_to_booking" :
        filterStatus === "cancelled" ? "cancelled"            : "all";

      const fetchFn = isVendorView ? vendorListBookingInquiries : adminListBookingInquiries;
      const { createdFrom, createdTo } = resolveCreatedDateBounds(dateRange, extraFilters);

      const response = await fetchFn({
        status: statusParam === "all" ? undefined : statusParam,
        search: search || undefined,
        page,
        perPage: PER_PAGE,
        createdFrom,
        createdTo,
      });

      // Handle the actual API response format: {"inquiries": [...], "total": ..., "page": ..., "per_page": ...}
      if (response && (response as any).inquiries && Array.isArray((response as any).inquiries)) {
        const raw = response as any;
        const inquiries = raw.inquiries as AdminBookingInquiryItem[];
        const mappedBookings = inquiries.map(inquiryToBooking);
        const backendTotal = typeof raw.total === "number" ? raw.total : inquiries.length;
        const backendPerPage = Number(raw.per_page ?? raw.perPage ?? PER_PAGE) || PER_PAGE;
        const backendPage = Number(raw.page ?? page) || page;
        const backendTotalPages =
          Number(raw.total_pages ?? raw.totalPages) ||
          Math.max(1, Math.ceil(backendTotal / backendPerPage));
        setBookings(mappedBookings);
        setApiMeta({
          total: backendTotal,
          page: backendPage,
          perPage: backendPerPage,
          totalPages: backendTotalPages,
          statusCounts: raw.status_counts ?? raw.statusCounts ?? {},
          metrics: raw.metrics ?? {
            totalValue: inquiries
              .filter((inq: any) => inq.status !== "cancelled")
              .reduce((sum: number, inq: any) => sum + (inq.total || inq.subtotal || 0), 0),
            pendingValue: inquiries
              .filter((inq: any) => inq.status === "pending_contact")
              .reduce((sum: number, inq: any) => sum + (inq.total || inq.subtotal || 0), 0),
            confirmedOrConvertedCount: inquiries.filter(
              (inq: any) => inq.status === "quoted" || inq.status === "converted_to_booking"
            ).length,
            cancelledCount: inquiries.filter((inq: any) => inq.status === "cancelled").length,
          },
        });
      } else if (response && response.items && Array.isArray(response.items)) {
        // Fallback for paginated format
        const raw = response as any;
        const { items, ...meta } = response;
        const backendTotal = typeof meta.total === "number" ? meta.total : items.length;
        const backendPerPage = Number(raw.per_page ?? meta.perPage ?? PER_PAGE) || PER_PAGE;
        const backendTotalPages =
          Number(raw.total_pages ?? meta.totalPages) ||
          Math.max(1, Math.ceil(backendTotal / backendPerPage));
        setBookings(items.map(inquiryToBooking));
        setApiMeta({
          ...meta,
          total: backendTotal,
          page: Number(meta.page ?? page) || page,
          perPage: backendPerPage,
          totalPages: backendTotalPages,
        });
      } else if (Array.isArray(response)) {
        // Direct array response
        setBookings(response.map(inquiryToBooking));
        setApiMeta({
          total: response.length,
          page: 1,
          perPage: PER_PAGE,
          totalPages: 1,
          statusCounts: {},
          metrics: { totalValue: 0, pendingValue: 0, confirmedOrConvertedCount: 0, cancelledCount: 0 },
        });
      } else {
        console.warn("Unexpected API response format:", response);
        setBookings([]);
        setApiMeta(null);
      }
    } catch (err: any) {
      console.error("Failed to load booking inquiries:", err);
      setFetchError(err?.message || "Failed to load bookings");
    } finally {
      setIsLoading(false);
    }
  }, [filterStatus, search, isVendorView, page, dateRange, extraFilters.dateFrom, extraFilters.dateTo]);

  useEffect(() => {
    fetchInquiries();
  }, [fetchInquiries]);

  // Keep the open detail drawer synced whenever the bookings list refreshes
  useEffect(() => {
    setSelectedBooking((prev) => {
      if (!prev) return prev;
      const updated = bookings.find(
        (b) => (prev._inquiryId && b._inquiryId === prev._inquiryId) || b.id === prev.id
      );
      return updated ?? prev;
    });
  }, [bookings]);

  // Status update handler (wired to BookingDetailDrawer callbacks)
  const handleUpdateStatus = async (inquiryId: string, newStatus: InquiryStatus) => {
    setIsUpdating(inquiryId);
    try {
      const updateFn = effectiveUser?.role === "vendor" ? vendorUpdateInquiryStatus : adminUpdateInquiryStatus;
      const updatedInquiry = await updateFn(inquiryId, newStatus);
      // Immediately patch the open drawer & matching table row from the server response,
      // preserving existing fields when the vendor endpoint returns a compact payload.
      const resolvedStatus = (updatedInquiry?.status || newStatus) as InquiryStatus;
      const rawPaymentStatus =
        (updatedInquiry as any)?.paymentStatus ?? (updatedInquiry as any)?.payment_status;
      const applyPatch = (b: Booking): Booking => {
        if (updatedInquiry && Array.isArray((updatedInquiry as any).cartItems)) {
          return inquiryToBooking(updatedInquiry);
        }
        return {
          ...b,
          _inquiryStatus: resolvedStatus,
          bookingStatus: mapInquiryStatusToUI(resolvedStatus),
          paymentStatus: rawPaymentStatus
            ? (mapPaymentStatusToUI(rawPaymentStatus) as PaymentStatus)
            : b.paymentStatus,
        };
      };
      setSelectedBooking((prev) =>
        prev && (prev._inquiryId === inquiryId || prev.id === updatedInquiry?.reference)
          ? applyPatch(prev)
          : prev
      );
      setBookings((prev) =>
        prev.map((b) =>
          b._inquiryId === inquiryId || b.id === updatedInquiry?.reference ? applyPatch(b) : b
        )
      );
      toast.success(
        "Status Updated",
        resolvedStatus === "converted_to_booking"
          ? "Booking confirmed and payment processed."
          : `Inquiry status changed to ${resolvedStatus}`
      );
      // Refresh list counts & tabs in the background without blocking the UI
      fetchInquiries();
    } catch (err: any) {
      console.error("Status update failed:", err);
      toast.error("Status Update Failed", err?.message || "Failed to update inquiry status");
    } finally {
      setIsUpdating(null);
    }
  };

  const statusTabs = [
    {
      id: "all",
      label: "All",
      count:
        apiMeta?.statusCounts && Object.keys(apiMeta.statusCounts).length > 0
          ? Object.values(apiMeta.statusCounts).reduce((a, b) => a + b, 0)
          : apiMeta?.total ?? bookings.length,
    },
    { id: "pending",   label: "Pending",   count: bookings.filter(b => b.bookingStatus === "pending").length },
    { id: "confirmed", label: "Quoted",    count: bookings.filter(b => b.bookingStatus === "confirmed").length },
    { id: "completed", label: "Converted", count: bookings.filter(b => b.bookingStatus === "completed").length },
    { id: "cancelled", label: "Cancelled", count: bookings.filter(b => b.bookingStatus === "cancelled").length },
  ];

  // Revenue metrics derived from live data
  // Never add LKR to USD: totals are kept per currency. Exclude cancelled/rejected bookings from total value.
  const totalRevenue = formatTotals(
    sumByCurrency(
      bookings.filter((b) => b.bookingStatus !== "cancelled" && b.bookingStatus !== "rejected")
    )
  );
  const pendingPayments = formatTotals(
    sumByCurrency(bookings.filter((b) => b.bookingStatus === "pending"))
  );
  const now = new Date();
  const refundedThisMonthBookings = bookings.filter((b) => {
    if (b.paymentStatus !== "refunded" && b.paymentStatus !== "partially_refunded") return false;
    const refDateStr = b.rawUpdatedAt || b.rawCreatedAt;
    if (!refDateStr) return true;
    const parsed = new Date(refDateStr);
    if (Number.isNaN(parsed.getTime())) return true;
    return parsed.getFullYear() === now.getFullYear() && parsed.getMonth() === now.getMonth();
  });
  const refundsThisMonth = formatTotals(sumByCurrency(refundedThisMonthBookings));

  // Category breakdown
  const categoryStats = {
    Stay:       bookings.filter(b => b.type === "Stay").length,
    Tour:       bookings.filter(b => b.type === "Tour").length,
    Safari:     bookings.filter(b => b.type === "Safari").length,
    Experience: bookings.filter(b => b.type === "Experience").length,
    Transfer:   bookings.filter(b => b.type === "Transfer").length,
  };

  // Client-side filter on top of already-server-filtered data
  const filteredBookings = bookings.filter((booking) => {
    const matchSearch = !search ||
      booking.id.toLowerCase().includes(search.toLowerCase()) ||
      booking.customer.name.toLowerCase().includes(search.toLowerCase()) ||
      booking.listing.toLowerCase().includes(search.toLowerCase());
    if (!matchSearch) return false;
    if (extraFilters.type && booking.type !== extraFilters.type) return false;
    if (extraFilters.minAmount && booking.amount < Number(extraFilters.minAmount)) return false;
    if (extraFilters.maxAmount && booking.amount > Number(extraFilters.maxAmount)) return false;
    if (extraFilters.hasRisks && (!booking.riskFlags || booking.riskFlags.length === 0)) return false;
    return true;
  });

  const toggleSelect = (id: string) => {
    setSelectedBookings(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedBookings.size === filteredBookings.length) {
      setSelectedBookings(new Set());
    } else {
      setSelectedBookings(new Set(filteredBookings.map(b => b.id)));
    }
  };

  const handleViewBooking = (booking: Booking) => {
    setSelectedBooking(booking);
    setDrawerOpen(true);
  };

  return (
    <div className="p-6 space-y-5">
      {/* Page Header */}
      <div>
        <h1 className="text-[20px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
          Booking Management
        </h1>
        <p className="text-[13px]" style={{ color: "var(--text-tertiary)" }}>
          Manage and monitor all marketplace bookings
        </p>
      </div>

      {/* Loading / Error / Empty states */}
      {isLoading && (
        <div className="flex items-center justify-center py-12" style={{ color: "var(--text-tertiary)" }}>
          <RefreshCw size={20} className="animate-spin mr-2" />
          <span className="text-[13px]">Loading booking inquiries…</span>
        </div>
      )}

      {!isLoading && fetchError && (
        <div
          className="rounded-xl p-4 flex items-start gap-3"
          style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.3)" }}
        >
          <AlertTriangle size={16} style={{ color: "#f87171" }} className="shrink-0 mt-0.5" />
          <div>
            <p className="text-[13px] mb-1" style={{ color: "#f87171", fontWeight: 600 }}>
              Failed to load bookings
            </p>
            <p className="text-[12px]" style={{ color: "#f87171" }}>{fetchError}</p>
            <button
              onClick={fetchInquiries}
              className="mt-2 text-[11px] underline"
              style={{ color: "#f87171" }}
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Revenue Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div
          className="rounded-xl p-4"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="flex items-start justify-between mb-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(16,185,129,0.15)" }}
            >
              <DollarSign size={18} style={{ color: "#10b981" }} />
            </div>
          </div>
          <p className="text-[24px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            {totalRevenue}
          </p>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Total Bookings Value
          </p>
        </div>

        <div
          className="rounded-xl p-4"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="flex items-start justify-between mb-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(245,158,11,0.15)" }}
            >
              <Clock size={18} style={{ color: "#f59e0b" }} />
            </div>
          </div>
          <p className="text-[24px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            {pendingPayments}
          </p>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Pending Payments
          </p>
        </div>

        <div
          className="rounded-xl p-4"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="flex items-start justify-between mb-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(168,85,247,0.15)" }}
            >
              <RefreshCw size={18} style={{ color: "#8b5cf6" }} />
            </div>
          </div>
          <p className="text-[24px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            {refundsThisMonth}
          </p>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Refunds This Month
          </p>
        </div>

        <div
          className="rounded-xl p-4"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="flex items-start justify-between mb-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(34,197,94,0.15)" }}
            >
              <CheckCircle size={18} style={{ color: "#22c55e" }} />
            </div>
          </div>
          <p className="text-[24px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            {bookings.filter(b => b.bookingStatus === "confirmed" || b.bookingStatus === "pending").length}
          </p>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Active Bookings
          </p>
        </div>
      </div>

      {/* Filters and Actions */}
      <div className="flex items-center gap-3">
        {/* Search */}
        <div
          className="flex items-center gap-2 px-3 h-9 rounded-lg flex-1 max-w-sm"
          style={{
            background: "var(--input-background)",
            border: "1px solid var(--border-light)",
          }}
        >
          <Search size={14} style={{ color: "var(--text-tertiary)" }} />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search bookings, customers, listings..."
            className="flex-1 bg-transparent outline-none text-[12px]"
            style={{ color: "var(--text-secondary)" }}
          />
        </div>

        {/* Date Range */}
        <div className="relative flex items-center">
          <Calendar
            size={13}
            className="absolute left-3 pointer-events-none"
            style={{ color: "var(--text-secondary)" }}
          />
          <select
            aria-label="Date range"
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value);
              setExtraFilters((prev) => ({ ...prev, dateFrom: "", dateTo: "" }));
              setPage(1);
            }}
            className="h-9 pl-8 pr-7 rounded-lg text-[12px] appearance-none outline-none cursor-pointer"
            style={{
              background: "var(--input-background)",
              border: "1px solid var(--border-light)",
              color: "var(--text-secondary)",
            }}
          >
            <option value="all_time">All Time</option>
            <option value="today">Today</option>
            <option value="last_7d">Last 7 Days</option>
            <option value="last_30d">Last 30 Days</option>
            <option value="this_month">This Month</option>
          </select>
          <ChevronDown
            size={12}
            className="absolute right-2.5 pointer-events-none"
            style={{ color: "var(--text-secondary)" }}
          />
        </div>

        {/* Filter */}
        <button
          onClick={() => setFilterModalOpen(true)}
          className="flex items-center gap-2 h-9 px-3 rounded-lg text-[12px] transition-all"
          style={{
            background: "var(--input-background)",
            border: "1px solid var(--border-light)",
            color: "var(--text-secondary)",
          }}
        >
          <Filter size={13} />
          More Filters
        </button>

        <div className="flex-1" />

        {/* Bulk Actions */}
        {selectedBookings.size > 0 && (
          <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
            {selectedBookings.size} selected
          </span>
        )}

        {/* Export */}
        <button
          onClick={() => handleExport("Bookings", filteredBookings, [
            { header: "Booking ID", value: (b) => b.id },
            { header: "Type", value: (b) => b.type },
            { header: "Listing", value: (b) => b.listing },
            { header: "Customer", value: (b) => b.customer.name },
            { header: "Email", value: (b) => b.customer.email },
            { header: "Phone", value: (b) => b.customer.phone },
            { header: "Vendor", value: (b) => b.vendor },
            { header: "Travel Date", value: (b) => b.travelDate },
            { header: "Passengers", value: (b) => b.passengers },
            { header: "Amount", value: (b) => b.amount },
            { header: "Booking Status", value: (b) => b.bookingStatus },
            { header: "Payment Status", value: (b) => b.paymentStatus },
            { header: "Created", value: (b) => b.rawCreatedAt ?? b.createdAt },
          ])}
          className="flex items-center gap-2 h-9 px-3 rounded-lg text-[12px] transition-all"
          style={{
            background: "var(--active-overlay)",
            color: "var(--accent-navy-light)",
            border: "1px solid var(--border-accent)",
          }}
        >
          <Download size={13} />
          Export
        </button>
      </div>

      {/* Status Tabs */}
      <div className="flex items-center gap-2">
        {statusTabs.map((tab) => {
          const isActive = filterStatus === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setFilterStatus(tab.id);
                setPage(1);
              }}
              className="px-3.5 py-2 rounded-lg text-[12px] transition-all"
              style={
                isActive
                  ? {
                      background: "var(--active-overlay)",
                      color: "var(--accent-navy-light)",
                      border: "1px solid var(--border-accent)",
                      boxShadow: "0 0 8px var(--border-accent)",
                    }
                  : {
                      background: "var(--input-background)",
                      color: "var(--text-secondary)",
                      border: "1px solid var(--border-light)",
                    }
              }
            >
              {tab.label}
              <span
                className="ml-2 px-1.5 py-0.5 rounded text-[10px]"
                style={{
                  background: isActive ? "rgba(255,255,255,0.1)" : "var(--bg-elevated)",
                  color: isActive ? "var(--accent-navy-light)" : "var(--text-tertiary)",
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bookings Table */}
      <div
        className="rounded-xl overflow-hidden"
        style={{
          background: "var(--bg-panel)",
          border: "1px solid var(--border-light)",
          boxShadow: "var(--shadow-md)",
        }}
      >
        {/* UI-12: from md up the table scrolls sideways instead of clipping its right-hand columns */}
        <div className="hidden md:block overflow-x-auto">
        <div style={{ minWidth: 1440 }}>
        {/* Table Header */}
        <div
          className="grid items-center px-4 py-3"
          style={{
            gridTemplateColumns: "36px 100px 180px 100px 220px 140px 120px 90px 120px 120px 100px 80px",
            borderBottom: "1px solid var(--border-light)",
            background: "var(--bg-elevated)",
          }}
        >
          <button onClick={toggleSelectAll} className="flex items-center justify-center">
            <div
              className="w-4 h-4 rounded flex items-center justify-center"
              style={{
                border: selectedBookings.size === filteredBookings.length && filteredBookings.length > 0
                  ? "1.5px solid var(--accent-navy)"
                  : "1.5px solid var(--border-medium)",
                background: selectedBookings.size === filteredBookings.length && filteredBookings.length > 0
                  ? "var(--accent-navy)"
                  : "transparent",
              }}
            >
              {selectedBookings.size === filteredBookings.length && filteredBookings.length > 0 && (
                <CheckSquare size={10} className="text-white" />
              )}
            </div>
          </button>
          {["Booking ID", "Customer", "Type", "Listing / Package", "Vendor", "Travel Date", "Amount", "Booking Status", "Payment Status", "Created", "Actions"].map((col) => (
            <div key={col} className="flex items-center gap-1">
              <span className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-tertiary)", fontWeight: 600 }}>
                {col}
              </span>
            </div>
          ))}
        </div>

        {/* Table Rows */}
        <div>
          {filteredBookings.map((booking, i) => {
            const isSelected = selectedBookings.has(booking.id);
            const bookingConfig = BOOKING_STATUS_CONFIG[booking.bookingStatus] ?? BOOKING_STATUS_CONFIG["pending"];
            const paymentConfig = PAYMENT_STATUS_CONFIG[booking.paymentStatus] ?? PAYMENT_STATUS_CONFIG["unpaid"];
            const typeConfig = TYPE_COLORS[booking.type] ?? TYPE_COLORS["Tour"];
            const hasRisk = booking.riskFlags && booking.riskFlags.length > 0;

            return (
              <div
                key={booking.id}
                className="grid items-center px-4 py-3 transition-all group cursor-pointer"
                style={{
                  gridTemplateColumns: "36px 100px 180px 100px 220px 140px 120px 90px 120px 120px 100px 80px",
                  borderBottom: i < filteredBookings.length - 1 ? "1px solid var(--border-light)" : "none",
                  background: isSelected ? "var(--active-overlay)" : "transparent",
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) (e.currentTarget as HTMLElement).style.background = "var(--hover-overlay)";
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) (e.currentTarget as HTMLElement).style.background = "transparent";
                }}
                onClick={() => handleViewBooking(booking)}
              >
                {/* Checkbox */}
                <div className="flex items-center" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => toggleSelect(booking.id)}
                    className="w-4 h-4 rounded flex items-center justify-center"
                    style={{
                      border: isSelected ? "1.5px solid var(--accent-navy)" : "1.5px solid var(--border-medium)",
                      background: isSelected ? "var(--accent-navy)" : "transparent",
                    }}
                  >
                    {isSelected && <CheckSquare size={10} className="text-white" />}
                  </button>
                </div>

                {/* Booking ID */}
                <div className="flex items-center gap-2">
                  <span className="text-[12px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                    {booking.id}
                  </span>
                  {hasRisk && (
                    <AlertTriangle size={12} style={{ color: "#ef4444" }} className="animate-pulse" />
                  )}
                </div>

                {/* Customer */}
                <div className="min-w-0">
                  <p className="text-[12px] truncate" style={{ color: "var(--text-primary)", fontWeight: 500 }}>
                    {booking.customer.name}
                  </p>
                  <p className="text-[10px] truncate" style={{ color: "var(--text-tertiary)" }}>
                    {booking.customer.email}
                  </p>
                </div>

                {/* Type */}
                <div>
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px]"
                    style={{
                      background: typeConfig.bg,
                      color: typeConfig.text,
                      border: `1px solid ${typeConfig.border}`,
                    }}
                  >
                    <typeConfig.icon size={11} />
                    {booking.type}
                  </span>
                </div>

                {/* Listing */}
                <div className="min-w-0">
                  <p className="text-[12px] truncate" style={{ color: "var(--text-secondary)" }}>
                    {booking.listing}
                  </p>
                </div>

                {/* Vendor */}
                <div className="min-w-0">
                  <p className="text-[11px] truncate" style={{ color: "var(--text-tertiary)" }}>
                    {booking.vendor}
                  </p>
                </div>

                {/* Travel Date */}
                <div>
                  <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    {booking.travelDate}
                  </p>
                  {booking.duration && (
                    <p className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                      {booking.duration}
                    </p>
                  )}
                </div>

                {/* Amount */}
                <div>
                  <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                    {formatMoney(booking.amount, booking.currency)}
                  </p>
                </div>

                {/* Booking Status */}
                <div>
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px]"
                    style={{
                      background: bookingConfig.bg,
                      color: bookingConfig.text,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ background: bookingConfig.dot, boxShadow: `0 0 4px ${bookingConfig.dot}` }}
                    />
                    {booking.bookingStatus}
                  </span>
                </div>

                {/* Payment Status */}
                <div>
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded text-[10px]"
                    style={{
                      background: paymentConfig.bg,
                      color: paymentConfig.text,
                    }}
                  >
                    {booking.paymentStatus.replace("_", " ")}
                  </span>
                </div>

                {/* Created */}
                <div>
                  <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                    {booking.createdAt}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => handleViewBooking(booking)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <MoreHorizontal size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        </div>
        </div>

        {/* UI-12: under md each booking is a card, not a 12-column row */}
        <div className="md:hidden divide-y" style={{ borderColor: "var(--border-light)" }}>
          {filteredBookings.map((booking) => {
            const bookingConfig = BOOKING_STATUS_CONFIG[booking.bookingStatus] ?? BOOKING_STATUS_CONFIG["pending"];
            const paymentConfig = PAYMENT_STATUS_CONFIG[booking.paymentStatus] ?? PAYMENT_STATUS_CONFIG["unpaid"];
            return (
              <button
                key={booking.id}
                type="button"
                onClick={() => handleViewBooking(booking)}
                className="w-full text-left p-4 space-y-2"
                style={{ background: "transparent" }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] truncate" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {booking.customer.name}
                    </p>
                    <p className="text-[11px] truncate" style={{ color: "var(--text-tertiary)" }}>
                      {booking.id} · {booking.type}
                    </p>
                  </div>
                  <span
                    className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] capitalize"
                    style={{ background: bookingConfig.bg, color: bookingConfig.text }}
                  >
                    {booking.bookingStatus}
                  </span>
                </div>
                <p className="text-[12px] truncate" style={{ color: "var(--text-secondary)" }}>{booking.listing}</p>
                <div className="flex items-center justify-between gap-3 text-[12px]">
                  <span style={{ color: "var(--text-tertiary)" }}>{booking.travelDate}</span>
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded text-[10px]"
                      style={{ background: paymentConfig.bg, color: paymentConfig.text }}
                    >
                      {booking.paymentStatus.replace("_", " ")}
                    </span>
                    <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {formatMoney(booking.amount, booking.currency)}
                    </span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        {(() => {
          const totalCount = apiMeta?.total ?? bookings.length;
          const totalPages = Math.max(
            1,
            apiMeta?.totalPages ?? Math.ceil(totalCount / (apiMeta?.perPage || PER_PAGE))
          );
          const windowStart = Math.max(1, Math.min(page - 2, totalPages - 4));
          const windowEnd = Math.min(totalPages, windowStart + 4);
          const pageNumbers: number[] = [];
          for (let p = windowStart; p <= windowEnd; p += 1) pageNumbers.push(p);

          return (
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              style={{ borderTop: "1px solid var(--border-light)", background: "var(--bg-elevated)" }}
            >
              <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                Showing <span style={{ color: "var(--text-secondary)" }}>{filteredBookings.length}</span> of{" "}
                <span style={{ color: "var(--text-secondary)" }}>{totalCount}</span> bookings
                <span className="ml-2 opacity-75">
                  (Page {page} of {totalPages})
                </span>
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1 || isLoading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 h-7 rounded-lg text-[12px] transition-all disabled:opacity-40"
                  style={{
                    border: "1px solid var(--border-light)",
                    color: "var(--text-secondary)",
                  }}
                >
                  Prev
                </button>
                {pageNumbers.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={isLoading}
                    onClick={() => setPage(p)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[12px] transition-all"
                    style={
                      p === page
                        ? {
                            background: "var(--active-overlay)",
                            color: "var(--accent-navy-light)",
                            border: "1px solid var(--border-accent)",
                          }
                        : { color: "var(--text-tertiary)" }
                    }
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={page >= totalPages || isLoading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 h-7 rounded-lg text-[12px] transition-all disabled:opacity-40"
                  style={{
                    border: "1px solid var(--border-light)",
                    color: "var(--text-secondary)",
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Booking Detail Drawer */}
      {drawerOpen && selectedBooking && (
        <BookingDetailDrawer
          booking={selectedBooking}
          onClose={() => setDrawerOpen(false)}
          onRefresh={fetchInquiries}
          onStatusUpdate={(newStatus: string) => {
            if (selectedBooking._inquiryId) {
              handleUpdateStatus(selectedBooking._inquiryId, newStatus as InquiryStatus);
            }
          }}
          isUpdating={!!isUpdating && isUpdating === selectedBooking._inquiryId}
        />
      )}

      {/* Filter Modal */}
      <FilterModal
        isOpen={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        onApply={(filters) => {
          setExtraFilters(filters || {});
          setPage(1);
          setFilterModalOpen(false);
        }}
        filters={[
          {
            id: "type",
            label: "Booking Type",
            type: "select",
            options: [
              { value: "Stay", label: "Stay" },
              { value: "Tour", label: "Tour" },
              { value: "Safari", label: "Safari" },
              { value: "Experience", label: "Experience" },
              { value: "Transfer", label: "Transfer" },
            ],
          },
          {
            id: "minAmount",
            label: "Min Amount",
            type: "number",
            placeholder: "Min $",
          },
          {
            id: "maxAmount",
            label: "Max Amount",
            type: "number",
            placeholder: "Max $",
          },
          {
            id: "dateFrom",
            label: "Created From",
            type: "date",
          },
          {
            id: "dateTo",
            label: "Created To",
            type: "date",
          },
          {
            id: "hasRisks",
            label: "Risk Flags Only",
            type: "checkbox",
            placeholder: "Show only bookings with risk flags",
          },
        ]}
      />
    </div>
  );
}