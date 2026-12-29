import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Layers,
  Clock,
  CheckCircle,
  DollarSign,
  Edit2,
  Calendar,
  Bed,
  Star,
  RefreshCw,
  ArrowRight,
  Plus,
  MessageSquare,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { VendorFinancePanel } from "../finance/VendorFinancePanel";
import { apiFetch } from "../api/apiClient";
import {
  vendorListBookingInquiries,
  mapInquiryStatusToUI,
  type AdminBookingInquiryItem,
} from "../api/bookingInquiriesApi";
import { getVendorFinanceSummary, type VendorFinanceSummary } from "../api/financeApi";
import { formatMoney, formatTotals, sumByCurrency } from "../../lib/money";

interface VendorGuestReview {
  id: string;
  listing_id: string;
  author: string;
  quote: string;
  title?: string | null;
  rating: number;
  verified?: boolean;
  listing_title?: string | null;
  vendor_reply?: string | null;
  created_at?: string | null;
}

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

function formatTravelDate(item: any): string {
  const raw = item?.travelDateRaw || item?.travel_date_raw;
  const start = item?.travelDate || item?.travel_date;
  const end = item?.travelDateEnd || item?.travel_date_end;
  const effective = raw || (start && end ? `${start} to ${end}` : start);
  if (!effective) return "TBD";
  if (String(effective).includes(" to ")) {
    const [s, e] = String(effective).split(" to ");
    const sd = new Date(s.trim());
    const ed = new Date(e.trim());
    const sTxt = !Number.isNaN(sd.getTime())
      ? sd.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
      : s.trim();
    const eTxt = !Number.isNaN(ed.getTime())
      ? ed.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
      : e.trim();
    return `${sTxt} → ${eTxt}`;
  }
  const d = new Date(effective);
  return !Number.isNaN(d.getTime())
    ? d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : String(effective);
}

function statusPillStyle(status: string) {
  const s = status.toLowerCase();
  if (s === "published" || s === "approved" || s === "confirmed" || s === "completed") {
    return { background: "rgba(34,197,94,0.12)", color: "#4ade80" };
  }
  if (s === "cancelled" || s === "rejected") {
    return { background: "rgba(239,68,68,0.12)", color: "#f87171" };
  }
  if (s === "draft") {
    return { background: "rgba(148,163,184,0.14)", color: "#94a3b8" };
  }
  return { background: "rgba(245,158,11,0.12)", color: "#fbbf24" };
}

export function VendorDashboard() {
  const navigate = useNavigate();
  const { effectiveUser, user } = useAuth();
  const activeUser = effectiveUser || user;
  const approvedCategories = activeUser?.approvedCategories || [];
  const hasStayCategory = approvedCategories.some((c) => String(c).toLowerCase() === "stay");

  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<any[]>([]);
  const [bookings, setBookings] = useState<AdminBookingInquiryItem[]>([]);
  const [finance, setFinance] = useState<VendorFinanceSummary | null>(null);
  const [reviews, setReviews] = useState<VendorGuestReview[]>([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const snapshotTask = apiFetch<any>("/admin/snapshot")
        .then((res) => {
          const flat = res?.listings ? Object.values(res.listings).flat() : [];
          setListings(flat);
        })
        .catch(() => {});

      const bookingsTask = vendorListBookingInquiries({ perPage: 50 })
        .then((res) => {
          const items: AdminBookingInquiryItem[] = Array.isArray((res as any)?.inquiries)
            ? (res as any).inquiries
            : Array.isArray((res as any)?.items)
              ? (res as any).items
              : [];
          setBookings(items);
        })
        .catch(() => {});

      const financeTask = getVendorFinanceSummary()
        .then((res) => setFinance(res))
        .catch(() => {});

      const reviewsTask = apiFetch<VendorGuestReview[]>("/guest-reviews/vendor/my")
        .then((res) => setReviews(Array.isArray(res) ? res : []))
        .catch(() => {});

      await Promise.all([snapshotTask, bookingsTask, financeTask, reviewsTask]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const stats = useMemo(() => {
    const publishedCount = listings.filter((l) => {
      const st = String(l.status || "").toLowerCase();
      return st === "published" || st === "approved" || l.isActive === true;
    }).length;
    const pendingReviewCount = listings.filter((l) => {
      const st = String(l.status || "").toLowerCase();
      return st === "submitted" || st === "pending" || st === "pending_review";
    }).length;

    const cutoff30d = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recent30dBookings = bookings.filter((b) => {
      const raw = b.createdAt || (b as any).created_at;
      const t = raw ? new Date(raw).getTime() : NaN;
      const notCancelled = String(b.status || "").toLowerCase() !== "cancelled";
      return notCancelled && (Number.isNaN(t) || t >= cutoff30d);
    });

    const pendingRequests = bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      return st === "pending_contact" || st === "contacted";
    }).length;

    // Prefer real finance ledger gross bookings; fall back to non-cancelled booking totals
    const financeTotals: Record<string, number> = {};
    if (finance?.balances) {
      for (const [curr, bal] of Object.entries(finance.balances)) {
        const g = Number(bal.total_gross_bookings || 0);
        if (g > 0) financeTotals[curr] = (financeTotals[curr] || 0) + g;
      }
    }
    const grossText =
      Object.keys(financeTotals).length > 0
        ? formatTotals(financeTotals, "LKR 0")
        : formatTotals(
            sumByCurrency(
              bookings
                .filter((b) => String(b.status || "").toLowerCase() !== "cancelled")
                .map((b) => ({
                  amount: Number(b.total ?? b.subtotal ?? 0),
                  currency: b.currency || "LKR",
                })),
            ),
            "LKR 0",
          );

    const avgRating =
      reviews.length > 0
        ? (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
        : null;

    return {
      totalListings: listings.length,
      publishedCount,
      pendingReviewCount,
      bookings30d: recent30dBookings.length,
      totalBookings: bookings.length,
      pendingRequests,
      grossText,
      avgRating,
    };
  }, [listings, bookings, finance, reviews]);

  const sortedListings = useMemo(() => {
    return [...listings]
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime())
      .slice(0, 6);
  }, [listings]);

  const recentBookings = useMemo(() => bookings.slice(0, 6), [bookings]);

  const kpis = [
    {
      label: "Active Listings",
      value: loading && listings.length === 0 ? "…" : String(stats.publishedCount),
      sub:
        stats.pendingReviewCount > 0
          ? `${stats.totalListings} total • ${stats.pendingReviewCount} pending review`
          : `${stats.totalListings} total listing${stats.totalListings === 1 ? "" : "s"}`,
      icon: Layers,
      color: "#3b82f6",
      glow: "rgba(59,130,246,0.16)",
      onClick: () => navigate("/listings"),
    },
    {
      label: "Bookings (30d)",
      value: loading && bookings.length === 0 ? "…" : String(stats.bookings30d),
      sub: `${stats.totalBookings} total on file`,
      icon: CheckCircle,
      color: "#10b981",
      glow: "rgba(16,185,129,0.16)",
      onClick: () => navigate("/bookings"),
    },
    {
      label: "Pending Requests",
      value: loading && bookings.length === 0 ? "…" : String(stats.pendingRequests),
      sub: stats.pendingRequests > 0 ? "Awaiting your response" : "All caught up",
      icon: Clock,
      color: "#f59e0b",
      glow: "rgba(245,158,11,0.16)",
      onClick: () => navigate("/bookings"),
    },
    {
      label: "Gross Revenue",
      value: loading && !finance && bookings.length === 0 ? "…" : stats.grossText,
      sub: "Live confirmed & recorded bookings",
      icon: DollarSign,
      color: "#22c55e",
      glow: "rgba(34,197,94,0.16)",
      onClick: () => navigate("/vendor/finance"),
    },
  ];

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      {/* Page Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[22px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            Vendor Dashboard
          </h1>
          <p className="text-[13px]" style={{ color: "var(--text-tertiary)" }}>
            Welcome back, {activeUser?.name || "Partner"}! Manage your listings, bookings, and payouts in real time.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-[12px] px-3 py-2 rounded-lg transition-all"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              color: "var(--text-secondary)",
              fontWeight: 500,
            }}
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => navigate("/listings?create=new")}
            className="inline-flex items-center gap-1.5 text-[12px] px-3.5 py-2 rounded-lg transition-all"
            style={{
              background: "var(--accent-navy)",
              color: "#ffffff",
              fontWeight: 600,
            }}
          >
            <Plus size={14} />
            New Listing
          </button>
        </div>
      </div>

      {/* Approved Categories Info */}
      {approvedCategories.length > 0 && (
        <div
          className="rounded-xl p-4"
          style={{
            background: "var(--accent-navy-subtle)",
            border: "1px solid var(--border-accent)",
          }}
        >
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-[12px] mb-1.5" style={{ color: "var(--text-secondary)", fontWeight: 600 }}>
                Your Approved Categories
              </p>
              <div className="flex flex-wrap gap-2">
                {approvedCategories.map((cat) => (
                  <span
                    key={cat}
                    className="text-[11px] px-2.5 py-1 rounded-lg"
                    style={{
                      background: "var(--active-overlay)",
                      color: "var(--accent-navy-light)",
                      border: "1px solid var(--border-accent)",
                      fontWeight: 500,
                    }}
                  >
                    {cat}
                  </span>
                ))}
              </div>
            </div>
            <CheckCircle size={20} style={{ color: "var(--success)" }} />
          </div>
        </div>
      )}

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="rounded-xl p-4 text-left transition-all hover:opacity-95"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <div className="flex items-start justify-between mb-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: kpi.glow }}
              >
                <kpi.icon size={18} style={{ color: kpi.color }} />
              </div>
              <ArrowRight size={14} style={{ color: "var(--text-tertiary)" }} />
            </div>
            <p className="text-[22px] mb-1 truncate" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
              {kpi.value}
            </p>
            <p className="text-[12px] mb-0.5" style={{ color: "var(--text-tertiary)" }}>
              {kpi.label}
            </p>
            <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
              {kpi.sub}
            </p>
          </button>
        ))}
      </div>

      {/* Stay Operations Shortcut (only for Stay-approved vendors) */}
      {hasStayCategory && (
        <div
          className="rounded-xl px-5 py-4 flex items-center justify-between gap-4 flex-wrap"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: "rgba(37,99,235,0.14)" }}
            >
              <Bed size={18} style={{ color: "#60a5fa" }} />
            </div>
            <div>
              <h2 className="text-[14px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                Hotel Operations &amp; Room Availability
              </h2>
              <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                Manage room unit inventory, nightly availability calendar, check-ins, and room blocks.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/hotel/availability")}
              className="inline-flex items-center gap-1.5 text-[12px] px-3.5 py-2 rounded-lg"
              style={{
                background: "var(--active-overlay)",
                color: "var(--accent-navy-light)",
                border: "1px solid var(--border-accent)",
                fontWeight: 600,
              }}
            >
              Open Availability Calendar
              <ArrowRight size={13} />
            </button>
            <button
              type="button"
              onClick={() => navigate("/hotel/dashboard")}
              className="inline-flex items-center gap-1.5 text-[12px] px-3.5 py-2 rounded-lg"
              style={{
                background: "var(--input-background)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-light)",
                fontWeight: 500,
              }}
            >
              Hotel Dashboard
            </button>
          </div>
        </div>
      )}

      {/* Live Vendor Finance, Escrow, Payouts & Commission Settlement */}
      <VendorFinancePanel />

      {/* Your Listings & Recent Bookings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Your Listings */}
        <div
          className="rounded-xl overflow-hidden flex flex-col"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border-light)" }}>
            <h2 className="text-[14px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
              Your Listings
            </h2>
            <button
              type="button"
              onClick={() => navigate("/listings?create=new")}
              className="text-[11px] px-3 py-1.5 rounded-lg transition-all"
              style={{
                background: "var(--active-overlay)",
                color: "var(--accent-navy-light)",
                border: "1px solid var(--border-accent)",
                fontWeight: 600,
              }}
            >
              Create New
            </button>
          </div>
          <div className="flex-1">
            {sortedListings.length === 0 ? (
              <div className="p-8 text-center">
                <Layers size={28} className="mx-auto mb-2 opacity-40" style={{ color: "var(--text-tertiary)" }} />
                <p className="text-[13px] font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
                  {loading ? "Loading your listings…" : "No listings yet"}
                </p>
                <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                  Create your first listing to start receiving bookings from travelers.
                </p>
              </div>
            ) : (
              sortedListings.map((listing) => {
                const statusText = String(listing.status || "draft").toLowerCase();
                const catText = String(listing.category || listing.listing_type || "Listing");
                const priceObj = listing.fromPrice || listing.variants?.[0]?.pricing;
                return (
                  <div
                    key={listing.id}
                    onClick={() => navigate(`/listings/${listing.id}/edit`)}
                    className="px-5 py-4 group cursor-pointer transition-all"
                    style={{ borderBottom: "1px solid var(--border-light)" }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.background = "var(--hover-overlay)";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.background = "transparent";
                    }}
                  >
                    <div className="flex items-start justify-between gap-3 mb-1.5">
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] mb-1 truncate" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                          {listing.title || "Untitled Listing"}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded capitalize"
                            style={{
                              background: "var(--active-overlay)",
                              color: "var(--accent-navy-light)",
                            }}
                          >
                            {catText}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] capitalize"
                            style={statusPillStyle(statusText)}
                          >
                            {statusText === "published" || statusText === "approved" ? (
                              <CheckCircle size={9} />
                            ) : (
                              <Clock size={9} />
                            )}
                            {statusText.replace(/_/g, " ")}
                          </span>
                        </div>
                      </div>
                      <Edit2 size={14} className="shrink-0 opacity-60 group-hover:opacity-100" style={{ color: "var(--accent-navy-light)" }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                      <span>
                        {priceObj?.amount
                          ? `From ${formatMoney(Number(priceObj.amount), priceObj.currency || "LKR")}`
                          : "Pricing not set"}
                      </span>
                      <span>Updated {formatDateTime(listing.updatedAt || listing.createdAt)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="px-5 py-3" style={{ background: "var(--input-background)" }}>
            <button
              type="button"
              onClick={() => navigate("/listings")}
              className="text-[12px] w-full py-2 rounded-lg transition-all"
              style={{
                color: "var(--accent-navy-light)",
                border: "1px solid var(--border-light)",
                fontWeight: 500,
              }}
            >
              Manage All Listings
            </button>
          </div>
        </div>

        {/* Recent Bookings */}
        <div
          className="rounded-xl overflow-hidden flex flex-col"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border-light)" }}>
            <h2 className="text-[14px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
              Recent Bookings
            </h2>
            <span className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
              {bookings.length} total
            </span>
          </div>
          <div className="flex-1">
            {recentBookings.length === 0 ? (
              <div className="p-8 text-center">
                <Calendar size={28} className="mx-auto mb-2 opacity-40" style={{ color: "var(--text-tertiary)" }} />
                <p className="text-[13px] font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
                  {loading ? "Loading recent bookings…" : "No bookings yet"}
                </p>
                <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                  Confirmed and incoming customer bookings for your listings will appear here.
                </p>
              </div>
            ) : (
              recentBookings.map((booking) => {
                const firstItem = booking.cartItems?.[0];
                const uiStatus = mapInquiryStatusToUI(booking.status);
                const amount = Number(booking.total ?? booking.subtotal ?? 0);
                const customerName = `${booking.firstName || ""} ${booking.lastName || ""}`.trim() || booking.email || "Guest";
                const bookedAt = booking.createdAt || (booking as any).created_at;
                return (
                  <div
                    key={booking.id}
                    onClick={() => navigate("/bookings")}
                    className="px-5 py-4 group cursor-pointer transition-all"
                    style={{ borderBottom: "1px solid var(--border-light)" }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.background = "var(--hover-overlay)";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.background = "transparent";
                    }}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] mb-0.5 truncate" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                          {firstItem?.title || booking.reference || "Booking"}
                        </p>
                        <p className="text-[11px] truncate" style={{ color: "var(--text-tertiary)" }}>
                          {customerName} • <span className="font-mono">{booking.reference}</span>
                        </p>
                      </div>
                      <span
                        className="text-[13px] shrink-0"
                        style={{ color: "var(--success)", fontWeight: 700 }}
                      >
                        {formatMoney(amount, booking.currency || "LKR")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        <Calendar size={11} style={{ color: "var(--text-tertiary)" }} />
                        <span>{formatTravelDate(firstItem)}</span>
                        {bookedAt && (
                          <span style={{ color: "var(--text-tertiary)" }}>• Booked {formatDateTime(bookedAt)}</span>
                        )}
                      </div>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] capitalize"
                        style={statusPillStyle(uiStatus)}
                      >
                        {uiStatus === "confirmed" || uiStatus === "completed" ? (
                          <CheckCircle size={9} />
                        ) : (
                          <Clock size={9} />
                        )}
                        {uiStatus}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="px-5 py-3" style={{ background: "var(--input-background)" }}>
            <button
              type="button"
              onClick={() => navigate("/bookings")}
              className="text-[12px] w-full py-2 rounded-lg transition-all"
              style={{
                color: "var(--accent-navy-light)",
                border: "1px solid var(--border-light)",
                fontWeight: 500,
              }}
            >
              View All Bookings
            </button>
          </div>
        </div>
      </div>

      {/* Live Recent Guest Reviews */}
      <div
        className="rounded-xl overflow-hidden"
        style={{
          background: "var(--bg-panel)",
          border: "1px solid var(--border-light)",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border-light)" }}>
          <div>
            <h2 className="text-[14px] mb-0.5" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
              Recent Guest Reviews
            </h2>
            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
              {stats.avgRating
                ? `Average rating: ${stats.avgRating} / 5.0 across ${reviews.length} verified review${reviews.length === 1 ? "" : "s"}`
                : "Verified guest reviews across your published listings"}
            </p>
          </div>
          <Star size={18} style={{ color: "#eab308" }} />
        </div>
        {reviews.length === 0 ? (
          <div className="p-8 text-center">
            <MessageSquare size={26} className="mx-auto mb-2 opacity-40" style={{ color: "var(--text-tertiary)" }} />
            <p className="text-[13px] font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
              {loading ? "Loading guest reviews…" : "No guest reviews yet"}
            </p>
            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
              Verified reviews appear here automatically after guests complete their stay, safari, or experience.
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: "var(--border-light)" }}>
            {reviews.slice(0, 5).map((review) => (
              <div key={review.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3 mb-1">
                  <div className="min-w-0">
                    <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {review.author}
                      {review.listing_title && (
                        <span className="font-normal text-[11px] ml-2" style={{ color: "var(--text-tertiary)" }}>
                          • {review.listing_title}
                        </span>
                      )}
                    </p>
                    {review.title && (
                      <p className="text-[12px] mt-0.5" style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                        {review.title}
                      </p>
                    )}
                    <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      {review.quote}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Star size={13} style={{ color: "#eab308", fill: "#eab308" }} />
                    <span className="text-[12px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                      {Number(review.rating || 5).toFixed(1)}
                    </span>
                  </div>
                </div>
                <p className="text-[10px] mt-1.5" style={{ color: "var(--text-tertiary)" }}>
                  {formatDateTime(review.created_at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
