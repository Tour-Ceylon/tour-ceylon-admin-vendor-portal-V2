import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Users,
  Layers,
  Clock,
  CheckCircle,
  DollarSign,
  Eye,
  Calendar,
  Star,
  ThumbsUp,
  ThumbsDown,
  ChevronRight,
  ShoppingBag,
  FileText,
  RefreshCw,
} from "lucide-react";
import { FloatingActionButton } from "../common/QuickActions";
import { apiFetch } from "../api/apiClient";
import {
  adminListBookingInquiries,
  inferBookingType,
  mapInquiryStatusToUI,
  mapPaymentStatusToUI,
  type AdminBookingInquiryItem,
} from "../api/bookingInquiriesApi";
import { getAdminFinanceOverview, type AdminFinanceOverview } from "../api/financeApi";
import { formatMoney, formatTotals, sumByCurrency } from "../../lib/money";
import { normalizeServerRole } from "../../lib/roles";

const TYPE_COLOR: Record<string, string> = {
  Stay: "#60a5fa",
  Safari: "#34d399",
  Tour: "#22d3ee",
  Experience: "#fbbf24",
  Transfer: "#94a3b8",
};

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 14) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function AdminDashboard() {
  const navigate = useNavigate();
  const [selectedPeriod, setSelectedPeriod] = useState<"today" | "week" | "month">("month");
  const [loading, setLoading] = useState(true);
  const [inquiries, setInquiries] = useState<AdminBookingInquiryItem[]>([]);
  const [financeOverview, setFinanceOverview] = useState<AdminFinanceOverview | null>(null);
  const [snapshotListings, setSnapshotListings] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const snapshotTask = apiFetch<any>("/admin/snapshot")
        .then((snapshotRes) => {
          const rawListings = snapshotRes?.listings
            ? Object.values(snapshotRes.listings).flat()
            : [];
          setSnapshotListings(rawListings);
        })
        .catch(() => {});

      const inquiriesTask = adminListBookingInquiries({ perPage: 50 })
        .then((inquiriesRes) => {
          const rawInquiries: AdminBookingInquiryItem[] = Array.isArray((inquiriesRes as any)?.inquiries)
            ? (inquiriesRes as any).inquiries
            : Array.isArray(inquiriesRes?.items)
              ? inquiriesRes!.items
              : Array.isArray(inquiriesRes)
                ? (inquiriesRes as unknown as AdminBookingInquiryItem[])
                : [];
          setInquiries(rawInquiries);
        })
        .catch(() => {});

      const financeTask = getAdminFinanceOverview()
        .then((financeRes) => {
          setFinanceOverview(financeRes);
        })
        .catch(() => {});

      const usersTask = apiFetch<any>("/users/search", {
        method: "POST",
        body: JSON.stringify({ page: 1, per_page: 100 }),
      })
        .then((usersRes) => {
          setUsers(Array.isArray(usersRes?.users) ? usersRes.users : []);
        })
        .catch(() => {});

      await Promise.all([snapshotTask, inquiriesTask, financeTask, usersTask]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const periodCutoffMs = useMemo(() => {
    const now = Date.now();
    if (selectedPeriod === "today") return now - 24 * 60 * 60 * 1000;
    if (selectedPeriod === "week") return now - 7 * 24 * 60 * 60 * 1000;
    return now - 30 * 24 * 60 * 60 * 1000;
  }, [selectedPeriod]);

  const periodInquiries = useMemo(() => {
    return inquiries.filter((inq) => {
      const raw = inq.createdAt || (inq as any).created_at;
      if (!raw) return true;
      const t = new Date(raw).getTime();
      return Number.isNaN(t) ? true : t >= periodCutoffMs;
    });
  }, [inquiries, periodCutoffMs]);

  const activeVendors = useMemo(() => {
    return users.filter((u) => {
      const role = normalizeServerRole(u.role);
      const vs = String(u.vendor_status || u.vendorStatus || "").toLowerCase();
      return role === "VENDOR" && u.is_active !== false && (vs === "approved" || !vs);
    });
  }, [users]);

  const vendorQueue = useMemo(() => {
    return users
      .filter((u) => {
        const role = normalizeServerRole(u.role);
        const vs = String(u.vendor_status || u.vendorStatus || "").toLowerCase();
        return role === "VENDOR" && vs === "pending";
      })
      .slice(0, 5)
      .map((u) => {
        const profile = (u.business_profile || u.businessProfile || {}) as Record<string, any>;
        const cats: string[] = Array.isArray(u.approved_categories || u.approvedCategories)
          ? (u.approved_categories || u.approvedCategories)
          : Array.isArray(profile.requested_categories)
            ? profile.requested_categories
            : [];
        return {
          id: u.id,
          company: u.company_name || u.company || profile.company_name || u.full_name || u.email,
          categories: cats.filter((c) => String(c).toLowerCase() !== "tour"),
          submitted: formatRelativeTime(u.created_at),
          email: u.email,
        };
      });
  }, [users]);

  const listingsQueue = useMemo(() => {
    return snapshotListings
      .filter((l) => {
        const st = String(l.status || "").toLowerCase();
        return st === "submitted" || st === "pending" || st === "pending_review";
      })
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 5)
      .map((l) => {
        const rawCat = String(l.category || "Stay");
        const type = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).toLowerCase();
        const hasDesc = Boolean(l.description);
        const hasPrice = Boolean(l.fromPrice?.amount || l.variants?.[0]?.pricing?.amount);
        const issues: string[] = [];
        if (!hasDesc) issues.push("Missing description");
        if (!hasPrice) issues.push("Missing pricing info");
        return {
          id: l.id,
          title: l.title || "Untitled Listing",
          vendor: l.vendor_id ? `Vendor ${String(l.vendor_id).slice(0, 6)}` : "Platform",
          type,
          qualityScore: hasDesc && hasPrice ? 95 : hasDesc || hasPrice ? 78 : 60,
          issues,
          submitted: formatRelativeTime(l.resubmittedAt || l.resubmitted_at || l.createdAt),
          typeColor: TYPE_COLOR[type] || "#60a5fa",
          thumbnail: l.coverImage?.url || l.cover_image?.url || l.gallery?.[0]?.url || "",
        };
      });
  }, [snapshotListings]);

  const liveBookings = useMemo(() => {
    return inquiries.slice(0, 6).map((inq) => {
      const firstItem = inq.cartItems?.[0];
      const type = inferBookingType(inq.cartItems, inq.reference) || "Stay";
      const uiStatus = mapInquiryStatusToUI(inq.status);
      const payStatus = mapPaymentStatusToUI(inq.paymentStatus ?? inq.payment_status);
      return {
        id: inq.reference || inq.id,
        customer: `${inq.firstName || "Guest"} ${inq.lastName || ""}`.trim(),
        listing: firstItem?.title || "—",
        vendor: inq.vendorName || (firstItem as any)?.vendorName || "—",
        type,
        amount: formatMoney(inq.total || inq.subtotal || 0, inq.currency || "LKR"),
        status: uiStatus,
        paymentStatus: payStatus,
        time: formatRelativeTime(inq.createdAt || (inq as any).created_at),
        typeColor: TYPE_COLOR[type] || "#60a5fa",
      };
    });
  }, [inquiries]);

  const financeTotals = useMemo(() => {
    const byCur = financeOverview?.totals_by_currency || {};
    const currencies = Object.keys(byCur);
    if (currencies.length === 0) {
      return { gmv: "LKR 0", payable: "LKR 0", commission: "LKR 0", payableVendors: 0 };
    }
    const fmt = (key: "gmv" | "payable_to_vendors" | "platform_commission") =>
      currencies.map((cur) => formatMoney(byCur[cur]?.[key] || 0, cur)).join(" · ");
    const payableVendors = (financeOverview?.vendor_summaries || []).filter((v) => v.available_for_payout > 0).length;
    return {
      gmv: fmt("gmv"),
      payable: fmt("payable_to_vendors"),
      commission: fmt("platform_commission"),
      payableVendors,
    };
  }, [financeOverview]);

  const realtimeMetrics = useMemo(() => {
    const activePeriodCount = periodInquiries.filter((inq) => inq.status !== "cancelled").length;
    const periodRevenue = formatTotals(
      sumByCurrency(
        periodInquiries
          .filter((inq) => inq.status !== "cancelled")
          .map((inq) => ({ amount: inq.total || inq.subtotal || 0, currency: inq.currency || "LKR" })),
      ),
    );
    const periodLabel = selectedPeriod === "today" ? "Today" : selectedPeriod === "week" ? "7d" : "30d";
    return [
      {
        label: `Bookings (${periodLabel})`,
        value: String(activePeriodCount),
        change: `${inquiries.length} total loaded`,
        icon: Calendar,
        color: "#22c55e",
        glow: "rgba(34,197,94,0.15)",
      },
      {
        label: `Booking Volume (${periodLabel})`,
        value: periodRevenue,
        change: `Ledger GMV: ${financeTotals.gmv}`,
        icon: DollarSign,
        color: "#10b981",
        glow: "rgba(16,185,129,0.15)",
      },
      {
        label: "Active Vendors",
        value: String(activeVendors.length),
        change: `${vendorQueue.length} pending approval`,
        icon: Users,
        color: "#3b82f6",
        glow: "rgba(59,130,246,0.2)",
      },
      {
        label: "Total Listings",
        value: String(snapshotListings.length),
        change: `${listingsQueue.length} pending review`,
        icon: Layers,
        color: "#60a5fa",
        glow: "rgba(96,165,250,0.15)",
      },
    ];
  }, [periodInquiries, inquiries.length, selectedPeriod, financeTotals.gmv, activeVendors.length, vendorQueue.length, snapshotListings.length, listingsQueue.length]);

  const revenueMetrics = useMemo(() => {
    const nonCancelled = inquiries.filter((i) => i.status !== "cancelled");
    const cancelledCount = inquiries.filter((i) => i.status === "cancelled").length;
    const cancelRate = inquiries.length > 0 ? `${((cancelledCount / inquiries.length) * 100).toFixed(1)}%` : "0.0%";
    const primaryCur = nonCancelled[0]?.currency || "LKR";
    const sameCur = nonCancelled.filter((i) => (i.currency || "LKR") === primaryCur);
    const avgVal = sameCur.length > 0
      ? formatMoney(sameCur.reduce((s, i) => s + (i.total || i.subtotal || 0), 0) / sameCur.length, primaryCur)
      : "—";
    return [
      { label: "Total Ledger GMV", value: financeTotals.gmv, change: "Live", trend: "up" },
      { label: "Platform Commission", value: financeTotals.commission, change: `${financeOverview?.commission_rate_percent ?? 15}%`, trend: "up" },
      { label: "Avg. Booking Value", value: avgVal, change: `${sameCur.length} bookings`, trend: "neutral" },
      { label: "Cancellation Rate", value: cancelRate, change: `${cancelledCount} cancelled`, trend: "neutral" },
      { label: "Vendor Payout Pending", value: financeTotals.payable, change: `${financeTotals.payableVendors} vendor${financeTotals.payableVendors === 1 ? "" : "s"}`, trend: "neutral" },
    ];
  }, [inquiries, financeTotals, financeOverview?.commission_rate_percent]);

  const categoryPerformance = useMemo(() => {
    const cats = ["Stay", "Safari", "Tour", "Experience", "Transfer"];
    return cats.map((name) => {
      const matching = inquiries.filter(
        (inq) => (inferBookingType(inq.cartItems, inq.reference) || "Stay") === name && inq.status !== "cancelled",
      );
      const rev = matching.length > 0
        ? formatTotals(sumByCurrency(matching.map((inq) => ({ amount: inq.total || inq.subtotal || 0, currency: inq.currency || "LKR" }))))
        : "LKR 0";
      return {
        name,
        bookings: matching.length,
        revenue: rev,
        color: TYPE_COLOR[name] || "#60a5fa",
      };
    });
  }, [inquiries]);

  const getQualityScoreColor = (score: number) => {
    if (score >= 90) return { bg: "rgba(34, 197, 94, 0.15)", text: "#4ade80", border: "rgba(34,197,94,0.3)" };
    if (score >= 75) return { bg: "rgba(59, 130, 246, 0.15)", text: "#60a5fa", border: "rgba(59,130,246,0.3)" };
    return { bg: "rgba(245, 158, 11, 0.15)", text: "#fbbf24", border: "rgba(245,158,11,0.3)" };
  };

  return (
    <div className="p-6 space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[20px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            Operations Dashboard
          </h1>
          <p className="text-[13px]" style={{ color: "var(--text-tertiary)" }}>
            Real-time marketplace operations for Travel Ready Tours
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg text-[12px] flex items-center gap-1.5 transition-all"
            style={{
              background: "var(--input-background)",
              color: "var(--text-secondary)",
              border: "1px solid var(--border-light)",
            }}
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          {(["today", "week", "month"] as const).map((period) => (
            <button
              key={period}
              onClick={() => setSelectedPeriod(period)}
              className="px-3 py-1.5 rounded-lg text-[12px] transition-all capitalize"
              style={
                selectedPeriod === period
                  ? {
                      background: "var(--active-overlay)",
                      color: "var(--accent-navy-light)",
                      border: "1px solid var(--border-accent)",
                    }
                  : {
                      background: "var(--input-background)",
                      color: "var(--text-secondary)",
                      border: "1px solid var(--border-light)",
                    }
              }
            >
              {period}
            </button>
          ))}
        </div>
      </div>

      {/* Real-time Metrics */}
      <div className="grid grid-cols-4 gap-4">
        {realtimeMetrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl p-4"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <div className="flex items-start justify-between mb-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: metric.glow }}
              >
                <metric.icon size={18} style={{ color: metric.color }} />
              </div>
            </div>
            <p className="text-[24px] mb-1 truncate" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
              {loading ? "…" : metric.value}
            </p>
            <p className="text-[12px] mb-1" style={{ color: "var(--text-tertiary)" }}>
              {metric.label}
            </p>
            <p className="text-[11px] truncate" style={{ color: "#4ade80" }}>
              {metric.change}
            </p>
          </div>
        ))}
      </div>

      {/* Main Operations Grid */}
      <div className="grid grid-cols-3 gap-5">
        {/* Live Bookings Operations */}
        <div
          className="col-span-2 rounded-xl overflow-hidden"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div
            className="px-5 py-4 flex items-center justify-between"
            style={{ borderBottom: "1px solid var(--border-light)", background: "var(--bg-elevated)" }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-2 h-2 rounded-full animate-pulse"
                style={{ background: "#22c55e", boxShadow: "0 0 8px #22c55e" }}
              />
              <h2 className="text-[14px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                Live Booking Operations
              </h2>
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); navigate("/bookings"); }}
              className="text-[11px] px-3 py-1.5 rounded-lg transition-all"
              style={{
                background: "var(--input-background)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-light)",
              }}
            >
              View All →
            </button>
          </div>
          <div>
            {liveBookings.length === 0 ? (
              <div className="px-5 py-10 text-center text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                {loading ? "Loading live bookings..." : "No booking inquiries found yet."}
              </div>
            ) : (
              liveBookings.map((booking, index) => (
                <div
                  key={booking.id}
                  className="px-5 py-3.5 group cursor-pointer transition-all"
                  onClick={() => navigate("/bookings")}
                  style={{
                    borderBottom: index < liveBookings.length - 1 ? "1px solid var(--border-light)" : "none",
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLElement).style.background = "var(--hover-overlay)";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.background = "transparent";
                  }}
                >
                  <div className="flex items-start gap-3 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                          {booking.id}
                        </span>
                        <span
                          className="text-[10px] px-2 py-0.5 rounded"
                          style={{
                            background: `${booking.typeColor}20`,
                            color: booking.typeColor,
                            border: `1px solid ${booking.typeColor}40`,
                          }}
                        >
                          {booking.type}
                        </span>
                        {booking.status === "confirmed" || booking.status === "completed" ? (
                          <CheckCircle size={12} style={{ color: "#22c55e" }} />
                        ) : (
                          <Clock size={12} style={{ color: "#f59e0b" }} />
                        )}
                      </div>
                      <p className="text-[12px] mb-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
                        {booking.customer} • {booking.listing}
                      </p>
                      <p className="text-[11px] truncate" style={{ color: "var(--text-tertiary)" }}>
                        {booking.vendor}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[15px] mb-1" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                        {booking.amount}
                      </p>
                      <div
                        className="text-[10px] px-2 py-0.5 rounded mb-1 capitalize"
                        style={
                          booking.paymentStatus === "paid"
                            ? { background: "rgba(34, 197, 94, 0.1)", color: "#4ade80" }
                            : { background: "rgba(245, 158, 11, 0.1)", color: "#fbbf24" }
                        }
                      >
                        {booking.paymentStatus.replace("_", " ")}
                      </div>
                      <p className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                        {booking.time}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); navigate("/bookings"); }}
                      className="text-[10px] px-2.5 py-1 rounded transition-all"
                      style={{
                        background: "var(--active-overlay)",
                        color: "var(--accent-navy-light)",
                        border: "1px solid var(--border-accent)",
                      }}
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); navigate("/vendors"); }}
                      className="text-[10px] px-2.5 py-1 rounded transition-all"
                      style={{
                        color: "var(--text-tertiary)",
                        border: "1px solid var(--border-light)",
                      }}
                    >
                      Vendors
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Revenue & Performance */}
        <div className="space-y-5">
          {/* Revenue Metrics */}
          <div
            className="rounded-xl p-4"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <h2 className="text-[13px] mb-4" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
              Revenue Metrics
            </h2>
            <div className="space-y-3">
              {revenueMetrics.map((metric) => (
                <div key={metric.label}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                      {metric.label}
                    </span>
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded"
                      style={
                        metric.trend === "up"
                          ? { background: "rgba(34, 197, 94, 0.1)", color: "#4ade80" }
                          : { background: "var(--input-background)", color: "var(--text-tertiary)" }
                      }
                    >
                      {metric.change}
                    </span>
                  </div>
                  <p className="text-[16px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                    {loading ? "…" : metric.value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Category Performance */}
          <div
            className="rounded-xl p-4"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <h2 className="text-[13px] mb-3" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
              Category Performance
            </h2>
            <div className="space-y-2.5">
              {categoryPerformance.map((cat) => (
                <div key={cat.name}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ background: cat.color }} />
                      <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        {cat.name}
                      </span>
                    </div>
                    <span className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                      {cat.bookings} bookings
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-[14px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {cat.revenue}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Vendor Approval Queue & Listings Review */}
      <div className="grid grid-cols-2 gap-5">
        {/* Vendor Approval Queue */}
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div
            className="px-5 py-4 flex items-center justify-between"
            style={{ borderBottom: "1px solid var(--border-light)", background: "var(--bg-elevated)" }}
          >
            <div>
              <h2 className="text-[14px] mb-0.5" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                Vendor Approval Queue
              </h2>
              <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                Pending applications requiring review
              </p>
            </div>
            <span
              className="text-[11px] px-2 py-1 rounded"
              style={{ background: "rgba(245,158,11,0.1)", color: "#fbbf24", fontWeight: 500 }}
            >
              {vendorQueue.length} pending
            </span>
          </div>
          <div>
            {vendorQueue.length === 0 ? (
              <div className="px-5 py-8 text-center text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                {loading ? "Loading vendor queue..." : "No pending vendor applications."}
              </div>
            ) : (
              vendorQueue.map((vendor, index) => (
                <div
                  key={vendor.id}
                  className="px-5 py-4 transition-all"
                  style={{
                    borderBottom: index < vendorQueue.length - 1 ? "1px solid var(--border-light)" : "none",
                  }}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-[13px] truncate" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                          {vendor.company}
                        </p>
                      </div>
                      <p className="text-[11px] mb-2 truncate" style={{ color: "var(--text-tertiary)" }}>
                        {vendor.email}
                      </p>
                      <div className="flex gap-1 flex-wrap">
                        {(vendor.categories.length > 0 ? vendor.categories : ["Pending Category"]).map((cat) => (
                          <span
                            key={cat}
                            className="text-[10px] px-2 py-0.5 rounded"
                            style={{
                              background: "var(--active-overlay)",
                              color: "var(--accent-navy-light)",
                              border: "1px solid var(--border-accent)",
                            }}
                          >
                            {cat}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className="text-[10px] shrink-0" style={{ color: "var(--text-tertiary)" }}>
                      {vendor.submitted}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); navigate("/vendor-approvals"); }}
                      className="flex-1 text-[11px] px-3 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5"
                      style={{
                        background: "rgba(34, 197, 94, 0.1)",
                        color: "#4ade80",
                        border: "1px solid rgba(34,197,94,0.3)",
                        fontWeight: 500,
                      }}
                    >
                      <ThumbsUp size={12} />
                      Review &amp; Approve
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); navigate("/vendor-approvals"); }}
                      className="flex-1 text-[11px] px-3 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5"
                      style={{
                        background: "rgba(239, 68, 68, 0.1)",
                        color: "#f87171",
                        border: "1px solid rgba(239,68,68,0.3)",
                        fontWeight: 500,
                      }}
                    >
                      <ThumbsDown size={12} />
                      Reject
                    </button>
                    <button
                      type="button"
                      aria-label="Open vendor approvals"
                      onClick={(e) => { e.stopPropagation(); navigate("/vendor-approvals"); }}
                      className="text-[11px] px-3 py-2 rounded-lg transition-all"
                      style={{
                        background: "var(--input-background)",
                        color: "var(--text-secondary)",
                        border: "1px solid var(--border-light)",
                      }}
                    >
                      <Eye size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Listings Review Queue */}
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div
            className="px-5 py-4 flex items-center justify-between"
            style={{ borderBottom: "1px solid var(--border-light)", background: "var(--bg-elevated)" }}
          >
            <div>
              <h2 className="text-[14px] mb-0.5" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                Listings Review Queue
              </h2>
              <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                Content moderation &amp; quality check
              </p>
            </div>
            <span
              className="text-[11px] px-2 py-1 rounded"
              style={{ background: "rgba(59,130,246,0.1)", color: "#60a5fa", fontWeight: 500 }}
            >
              {listingsQueue.length} pending
            </span>
          </div>
          <div>
            {listingsQueue.length === 0 ? (
              <div className="px-5 py-8 text-center text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                {loading ? "Loading review queue..." : "No listings pending review."}
              </div>
            ) : (
              listingsQueue.map((listing, index) => (
                <div
                  key={listing.id}
                  className="px-5 py-4 transition-all"
                  style={{
                    borderBottom: index < listingsQueue.length - 1 ? "1px solid var(--border-light)" : "none",
                  }}
                >
                  <div className="flex items-start gap-3 mb-3">
                    <div
                      className="w-12 h-12 rounded-lg shrink-0 overflow-hidden"
                      style={{
                        background: `linear-gradient(135deg, ${listing.typeColor}40, ${listing.typeColor}20)`,
                        border: `1px solid ${listing.typeColor}30`,
                      }}
                    >
                      {listing.thumbnail && (
                        <img src={listing.thumbnail} alt={listing.title} className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-[13px] truncate" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                          {listing.title}
                        </p>
                        <span
                          className="text-[10px] px-2 py-0.5 rounded shrink-0"
                          style={{
                            background: `${listing.typeColor}20`,
                            color: listing.typeColor,
                            border: `1px solid ${listing.typeColor}40`,
                          }}
                        >
                          {listing.type}
                        </span>
                      </div>
                      <p className="text-[11px] mb-2 truncate" style={{ color: "var(--text-tertiary)" }}>
                        {listing.vendor} • {listing.submitted}
                      </p>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          <Star size={11} style={{ color: "#fbbf24" }} />
                          <span
                            className="text-[11px] px-2 py-0.5 rounded"
                            style={{
                              ...getQualityScoreColor(listing.qualityScore),
                              border: `1px solid ${getQualityScoreColor(listing.qualityScore).border}`,
                              fontWeight: 500,
                            }}
                          >
                            {listing.qualityScore}% quality
                          </span>
                        </div>
                        {listing.issues.length > 0 && (
                          <span
                            className="text-[9px] px-1.5 py-0.5 rounded"
                            style={{ background: "rgba(239,68,68,0.1)", color: "#f87171" }}
                          >
                            {listing.issues.length} issue{listing.issues.length > 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); navigate("/reviews"); }}
                    className="w-full text-[11px] px-3 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5"
                    style={{
                      background: "var(--active-overlay)",
                      color: "var(--accent-navy-light)",
                      border: "1px solid var(--border-accent)",
                      fontWeight: 500,
                    }}
                  >
                    Review Listing
                    <ChevronRight size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Floating Action Button */}
      <FloatingActionButton
        actions={[
          {
            label: "Create Listing",
            icon: ShoppingBag,
            color: "#10b981",
            onClick: () => navigate("/listings/create"),
          },
          {
            label: "Manage Vendors",
            icon: Users,
            color: "#3b82f6",
            onClick: () => navigate("/vendors"),
          },
          {
            label: "View Bookings",
            icon: Calendar,
            color: "#f59e0b",
            onClick: () => navigate("/bookings"),
          },
          {
            label: "Finance Overview",
            icon: FileText,
            color: "#8b5cf6",
            onClick: () => navigate("/finance"),
          },
        ]}
      />
    </div>
  );
}
