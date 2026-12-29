import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useAuth } from "../../contexts/AuthContext";
import { apiFetch } from "../api/apiClient";
import {
    getStayCalendar,
    getStayInventory,
    listStayBookings,
    listStayRoomBlocks,
    createRoomBlock,
    releaseRoomBlock,
    type StayBookingResponse,
    type StayCalendarEntry,
    type StayInventoryResponse,
    type StayRoomBlockResponse,
    type StayRoomUnit,
} from "../api/stayVendorApi";
import {
    getSafariCalendar,
    listSafariBlocks,
    createSafariBlock,
    releaseSafariBlock,
} from "../api/safariVendorApi";
import {
    listListingBlocks,
    createListingBlock,
    releaseListingBlock,
} from "../api/listingBlocksApi";
import { CUSTOMER_SITE_URL, customerListingUrl, customerBrowseUrl } from "../../lib/customerSite";
import { formatMoney } from "../../lib/money";
import {
    ArrowLeft,
    BedDouble,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Clock,
    CheckCircle2,
    XCircle,
    Plus,
    Lock,
    Unlock,
    RefreshCw,
    X,
    Filter,
    MapPin,
    ExternalLink,
    Edit3,
    UserCheck,
    AlertCircle,
    FastForward,
    Car,
    Users,
} from "lucide-react";
import { EmptyState } from "../common/EmptyState";
import { DashboardSkeleton } from "../common/SkeletonLoader";
import { VendorFinancePanel } from "../finance/VendorFinancePanel";

type BookingStatusFilter = "ALL" | "PENDING" | "CONFIRMED" | "REJECTED";

type CellStatus = "available" | "low" | "sold-out" | "blocked";

function formatIsoDate(date: Date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function formatIsoMonth(date: Date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
}

function formatDisplayDate(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function startOfMonth(date: Date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date) {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function getMonthDays(date: Date) {
    const first = startOfMonth(date);
    const last = endOfMonth(date);
    const days: Array<Date | null> = [];
    for (let index = 0; index < first.getDay(); index += 1) {
        days.push(null);
    }
    for (let day = 1; day <= last.getDate(); day += 1) {
        days.push(new Date(date.getFullYear(), date.getMonth(), day));
    }
    return days;
}

function enumerateDates(startDate: string, endDate: string) {
    const dates: string[] = [];
    const current = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T00:00:00`);
    while (current <= end) {
        dates.push(formatIsoDate(current));
        current.setDate(current.getDate() + 1);
    }
    return dates;
}

function exclusiveEndDateToInclusive(endDate: string) {
    const end = new Date(`${endDate}T00:00:00`);
    end.setDate(end.getDate() - 1);
    return formatIsoDate(end);
}

function addDays(value: string, days: number) {
    const date = new Date(`${value}T00:00:00`);
    date.setDate(date.getDate() + days);
    return formatIsoDate(date);
}

function datesOverlap(startA: string, endAExclusive: string, startB: string, endBExclusive: string) {
    return startA < endBExclusive && endAExclusive > startB;
}

function statusFromEntry(entry: StayCalendarEntry): CellStatus {
    if (entry.totalUnits > 0 && entry.blockedUnits >= entry.totalUnits) return "blocked";
    if (entry.availableUnits === 0) return "sold-out";
    if (entry.totalUnits > 0 && entry.availableUnits / entry.totalUnits <= 0.25) return "low";
    return "available";
}

const STATUS_STYLES: Record<CellStatus, { bg: string; border: string; text: string; badge: string }> = {
    available: { bg: "rgba(34,197,94,0.06)", border: "rgba(34,197,94,0.2)", text: "#4ade80", badge: "Available" },
    low: { bg: "rgba(245,158,11,0.08)", border: "rgba(245,158,11,0.25)", text: "#fbbf24", badge: "Low Availability" },
    "sold-out": { bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.3)", text: "#f87171", badge: "Fully Booked" },
    blocked: { bg: "rgba(100,116,139,0.15)", border: "rgba(100,116,139,0.3)", text: "#94a3b8", badge: "Blocked / Blackout" },
};

function SafariListingManager({
    listing,
    listingId,
    isAdmin,
    navigate,
}: {
    listing: any;
    listingId: string | undefined;
    isAdmin: boolean;
    navigate: (path: string) => void;
}) {
    const listingName =
        listing?.name ||
        listing?.title ||
        (listing?.safariDetail?.nationalPark
            ? `${listing.safariDetail.nationalPark} Game Drive`
            : "Yala National Park Safari");
    const nationalPark = listing?.safariDetail?.nationalPark || listing?.destination?.name || listing?.address || "Yala National Park";
    const status = listing?.status || "Active";

    const [monthDate, setMonthDate] = useState(() => new Date());
    const [statusFilter, setStatusFilter] = useState<BookingStatusFilter>("ALL");
    const [selectedSlot, setSelectedSlot] = useState<string>("ALL");
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [showBlockModal, setShowBlockModal] = useState(false);
    const [blockReason, setBlockReason] = useState("");
    const [blockStartDateStr, setBlockStartDateStr] = useState("");
    const [blockEndDateStr, setBlockEndDateStr] = useState("");
    const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>([]);
    
    const [safariBookings, setSafariBookings] = useState<any[]>([]);
    const [safariBlocks, setSafariBlocks] = useState<any[]>([]);
    const [loadingData, setLoadingData] = useState(true);
    const [submittingBlock, setSubmittingBlock] = useState(false);

    useEffect(() => {
        if (!listingId) return;
        let cancelled = false;
        setLoadingData(true);
        const startStr = formatIsoDate(startOfMonth(monthDate));
        const endStr = formatIsoDate(endOfMonth(monthDate));
        
        Promise.all([
            apiFetch(`/bookings/listing/${listingId}`).catch(() => ({ bookings: [] })),
            listSafariBlocks(listingId, startStr, endStr).catch(() => ({ blocks: [] }))
        ]).then(([bookingsRes, blocksRes]) => {
            if (cancelled) return;
            setSafariBookings(Array.isArray(bookingsRes) ? bookingsRes : (bookingsRes.bookings || []));
            setSafariBlocks(blocksRes.blocks || []);
        }).finally(() => {
            if (!cancelled) setLoadingData(false);
        });
        return () => { cancelled = true; };
    }, [listingId, monthDate]);

    const realVariants = listing?.variants || listing?.safariDetail?.variants || [];
    const rawPackages =
        listing?.safariDetail?.extraDetails?.jeepPackages ||
        listing?.safariDetail?.extraDetails?.safariPackages ||
        listing?.safariDetail?.extra_details?.jeepPackages ||
        listing?.safariDetail?.extra_details?.safariPackages ||
        listing?.safariDetail?.jeep_packages ||
        listing?.categoryData?.safariPackages ||
        [];

    const safariPackages = useMemo(() => {
        if (realVariants.length > 0) {
            return realVariants.map((v: any, idx: number) => {
                const matched =
                    rawPackages.find((p: any) => p?.name && String(v.name || "").includes(p.name)) ||
                    rawPackages[idx];
                const units = Number(matched?.availableUnits) > 0 ? Number(matched.availableUnits) : 2;
                const timeSlotLabel =
                    matched?.timeSlot ||
                    (v.booking_unit === "per_person" || v.unit === "Per Person"
                        ? "Shared Seat Game Drive"
                        : "Private 4x4 Jeep Drive");
                return {
                    id: v.id || `var_${idx + 1}`,
                    name: v.name || `Safari Package ${idx + 1}`,
                    slot: timeSlotLabel,
                    availableUnits: units,
                    price:
                        v.pricing?.amount != null
                            ? formatMoney(v.pricing.amount, v.pricing.currency || "LKR")
                            : v.price != null
                            ? formatMoney(v.price, v.currency || "LKR")
                            : "—",
                    capacity: v.capacity_max ? `${v.capacity_max} Passengers` : "6 Passengers",
                    includesParkFees: typeof matched?.includesParkFees === "boolean" ? matched.includesParkFees : true,
                    description:
                        matched?.description ||
                        (v.name?.toLowerCase().includes("morning")
                            ? "Morning game drive for optimum wildlife activity."
                            : v.name?.toLowerCase().includes("afternoon")
                            ? "Afternoon golden hour safari."
                            : "Game drive expedition."),
                };
            });
        }
        if (rawPackages.length > 0) {
            return rawPackages.map((pkg: any, idx: number) => ({
                id: pkg.id || `pkg_${idx + 1}`,
                name: pkg.name || `Safari Package ${idx + 1}`,
                slot: pkg.timeSlot || (pkg.type === "shared_seat" ? "Shared Seat Game Drive" : "Private 4x4 Jeep Drive"),
                availableUnits: Number(pkg.availableUnits) > 0 ? Number(pkg.availableUnits) : 2,
                price: pkg.price != null ? formatMoney(pkg.price, pkg.currency || "LKR") : "—",
                capacity: pkg.capacityMax ? `${pkg.capacityMax} Passengers` : "6 Passengers",
                includesParkFees: typeof pkg.includesParkFees === "boolean" ? pkg.includesParkFees : true,
                description: pkg.description || "Safari game drive package.",
            }));
        }
        return [
            {
                id: "pkg_default_1",
                name: listing?.title || "Standard 4x4 Jeep Safari",
                slot: "Morning (06:00 AM – 10:00 AM)",
                availableUnits: 2,
                price: "—",
                capacity: "6 Passengers",
                includesParkFees: true,
                description: "Safari game drive.",
            },
        ];
    }, [realVariants, rawPackages, listing?.title]);

    const wildlifeHighlights = listing?.safariDetail?.wildlife_highlights || listing?.categoryData?.wildlifeHighlights || listing?.safariDetail?.wildlifeHighlights || [
        "Sri Lankan Leopard",
        "Asian Elephant",
        "Sloth Bear",
        "Mugger Crocodile",
        "Sri Lanka Jungle Fowl",
        "Painted Stork",
    ];



    const counts = useMemo(() => {
        let pending = 0;
        let confirmed = 0;
        let rejected = 0;
        for (const b of safariBookings) {
            if (b.status === "PENDING") pending += 1;
            else if (b.status === "CONFIRMED") confirmed += 1;
            else if (b.status === "REJECTED" || b.status === "CANCELLED") rejected += 1;
        }
        return { pending, confirmed, rejected, total: safariBookings.length };
    }, [safariBookings]);

    const filteredBookings = useMemo(() => {
        return safariBookings.filter((b) => {
            if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
            if (selectedSlot !== "ALL") {
                const bVarId = b.variant_id || b.variantId;
                if (bVarId && bVarId !== selectedSlot) return false;
            }
            if (selectedDate) {
                const bDate = String(b.date || b.travel_date || "");
                if (bDate !== selectedDate && !bDate.startsWith(selectedDate)) return false;
            }
            return true;
        });
    }, [safariBookings, statusFilter, selectedSlot, selectedDate]);

    const handleAddBlackout = async () => {
        if (!blockStartDateStr || !blockEndDateStr || !listingId) return;
        if (blockEndDateStr < blockStartDateStr) {
            window.alert("The end date cannot be before the start date.");
            return;
        }
        setSubmittingBlock(true);
        try {
            await createSafariBlock(listingId, {
                variantIds: selectedVariantIds,
                startDate: blockStartDateStr,
                endDate: blockEndDateStr,
                reason: blockReason || "Vendor Blackout",
                blockType: "vendor_manual"
            });
            setShowBlockModal(false);
            setBlockReason("");
            setBlockStartDateStr("");
            setBlockEndDateStr("");
            setSelectedVariantIds([]);
            
            const startStr = formatIsoDate(startOfMonth(monthDate));
            const endStr = formatIsoDate(endOfMonth(monthDate));
            const blocksRes = await listSafariBlocks(listingId, startStr, endStr).catch(() => ({ blocks: [] }));
            setSafariBlocks(blocksRes.blocks || []);
        } catch (err) {
            console.error(err);
            alert("Failed to create blackout");
        } finally {
            setSubmittingBlock(false);
        }
    };

    const handleRemoveBlackout = async (blockId: string) => {
        if (!listingId) return;
        if (!window.confirm("Are you sure you want to release this blackout?")) return;
        try {
            await releaseSafariBlock(listingId, blockId);
            setSafariBlocks((prev) => prev.filter(b => b.id !== blockId));
        } catch (err) {
            console.error(err);
            alert("Failed to release blackout");
        }
    };

    const monthLabel = monthDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });

    return (
        <div className="p-6 space-y-6">
            {/* Header & Navigation */}
            <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                    <button
                        onClick={() => navigate("/listings")}
                        className="inline-flex items-center gap-1.5 text-[12px] mb-2 hover:underline"
                        style={{ color: "var(--text-secondary)" }}
                    >
                        <ArrowLeft size={14} /> Back to All Listings
                    </button>
                    <div className="flex items-center gap-3">
                        <h1 className="text-[22px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                            {listingName}
                        </h1>
                        <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider"
                            style={{ background: "rgba(5,150,105,0.15)", color: "#34d399", border: "1px solid rgba(5,150,105,0.3)" }}
                        >
                            Safari Listing
                        </span>
                        <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider"
                            style={{ background: "rgba(34,197,94,0.12)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.25)" }}
                        >
                            {status}
                        </span>
                    </div>
                    <p className="text-[12px] flex items-center gap-1.5 mt-1" style={{ color: "var(--text-secondary)" }}>
                        <MapPin size={13} style={{ color: "#34d399" }} /> {nationalPark}, Sri Lanka
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => navigate(`/listings?category=safari&edit=${listingId || "safari-1"}`)}
                        className="px-4 py-2 rounded-lg text-[13px] flex items-center gap-2"
                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                    >
                        <Edit3 size={14} /> Edit Safari
                    </button>
                    <a
                        href={listingId ? customerListingUrl(listingId) : customerBrowseUrl("safari")}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 rounded-lg text-[13px] flex items-center gap-2"
                        style={{ background: "var(--active-overlay)", border: "1px solid var(--border-accent)", color: "var(--accent-navy-light)", fontWeight: 600 }}
                    >
                        <ExternalLink size={14} /> View Client Page
                    </a>
                </div>
            </div>

            {/* Overview Metrics Cards */}
            <div>
                <h2 className="text-[14px] mb-3 font-semibold" style={{ color: "var(--text-primary)" }}>
                    Safari Booking Status & Reservations Overview
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <button
                        onClick={() => setStatusFilter("ALL")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "ALL" ? "var(--active-overlay)" : "var(--bg-panel)",
                            border: statusFilter === "ALL" ? "2px solid var(--accent-navy)" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>Total Reservations</span>
                            <Filter size={16} style={{ color: "var(--accent-navy-light)" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "var(--text-primary)" }}>{counts.total}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>All safari game drive bookings</p>
                    </button>

                    <button
                        onClick={() => setStatusFilter("PENDING")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "PENDING" ? "rgba(245,158,11,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "PENDING" ? "2px solid #f59e0b" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#fbbf24" }}>Pending Requests</span>
                            <Clock size={16} style={{ color: "#f59e0b" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#fbbf24" }}>{counts.pending}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Awaiting guide & jeep confirmation</p>
                    </button>

                    <button
                        onClick={() => setStatusFilter("CONFIRMED")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "CONFIRMED" ? "rgba(34,197,94,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "CONFIRMED" ? "2px solid #22c55e" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#4ade80" }}>Confirmed Drives</span>
                            <CheckCircle2 size={16} style={{ color: "#22c55e" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#4ade80" }}>{counts.confirmed}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Active & ready game drives</p>
                    </button>

                    <button
                        onClick={() => setStatusFilter("REJECTED")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "REJECTED" ? "rgba(239,68,68,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "REJECTED" ? "2px solid #ef4444" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#f87171" }}>Cancelled / Declined</span>
                            <XCircle size={16} style={{ color: "#ef4444" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#f87171" }}>{counts.rejected}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Cancelled safari drives</p>
                    </button>
                </div>
            </div>

            {/* Live Vendor Finance & Per-Listing Earnings Breakdown */}
            <VendorFinancePanel focusListingId={listingId} focusListingTitle={listing?.title} />

            {/* Safari Details & Jeep Packages Overview */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Configured Packages */}
                <div
                    className="lg:col-span-2 rounded-xl p-5"
                    style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
                >
                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-700/30">
                        <div>
                            <h2 className="text-[15px] font-bold flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
                                <Car size={18} className="text-emerald-400" />
                                Configured Safari Jeep Packages
                            </h2>
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Available game drive options shown to client visitors</p>
                        </div>
                        <button
                            onClick={() => navigate(`/listings?category=safari&edit=${listingId || "safari-1"}`)}
                            className="px-3 py-1.5 rounded-lg text-[12px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20"
                        >
                            + Manage Packages
                        </button>
                    </div>

                    <div className="space-y-3">
                        {safariPackages.map((pkg) => (
                            <div
                                key={pkg.id}
                                className="p-4 rounded-xl space-y-2"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                            >
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>{pkg.name}</h3>
                                        {pkg.includesParkFees && (
                                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                                ✓ Includes Park Entrance Fees
                                            </span>
                                        )}
                                    </div>
                                    <span className="text-[16px] font-extrabold text-emerald-400">{pkg.price}</span>
                                </div>
                                <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>{pkg.description}</p>
                                <div className="flex items-center gap-4 text-[11px] flex-wrap" style={{ color: "var(--text-tertiary)" }}>
                                    <span className="flex items-center gap-1"><Users size={13} /> {pkg.capacity}</span>
                                    <span>•</span>
                                    <span className="flex items-center gap-1"><Clock size={13} /> {pkg.slot}</span>
                                    <span>•</span>
                                    <span className="flex items-center gap-1 font-semibold" style={{ color: "#34d399" }}>
                                        {pkg.availableUnits} {pkg.availableUnits === 1 ? "unit" : "units"} / day
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Park & Wildlife Highlights Card */}
                <div
                    className="rounded-xl p-5 space-y-4"
                    style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
                >
                    <div>
                        <h2 className="text-[15px] font-bold mb-1" style={{ color: "var(--text-primary)" }}>Wildlife Species Highlights</h2>
                        <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Key species targeted in {nationalPark}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {wildlifeHighlights.map((animal: string) => (
                            <span
                                key={animal}
                                className="px-3 py-1.5 rounded-lg text-[12px] font-semibold"
                                style={{ background: "rgba(245,158,11,0.12)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.3)" }}
                            >
                                🐾 {animal}
                            </span>
                        ))}
                    </div>
                    <div className="pt-3 border-t border-slate-700/30 space-y-2 text-[12px]" style={{ color: "var(--text-secondary)" }}>
                        <div className="flex justify-between">
                            <span style={{ color: "var(--text-tertiary)" }}>Best Season:</span>
                            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                                {listing?.safariDetail?.bestSeason || listing?.safariDetail?.best_season || "Year-round"}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span style={{ color: "var(--text-tertiary)" }}>Naturalist Guide:</span>
                            {(() => {
                                const guideIncluded = listing?.safariDetail?.guideIncluded ?? listing?.safariDetail?.guide_included;
                                return (
                                    <span className={`font-semibold ${guideIncluded === false ? "text-amber-400" : "text-emerald-400"}`}>
                                        {guideIncluded === false ? "Not Included" : "Included (Certified)"}
                                    </span>
                                );
                            })()}
                        </div>
                        <div className="flex justify-between">
                            <span style={{ color: "var(--text-tertiary)" }}>Vehicle Type:</span>
                            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                                {listing?.safariDetail?.extraDetails?.vehicleType ||
                                    listing?.safariDetail?.extra_details?.vehicleType ||
                                    ((listing?.safariDetail?.privateAvailable ?? listing?.safariDetail?.private_available)
                                        ? "Private / Shared 4x4 Jeep"
                                        : "4x4 Safari Jeep")}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Game Drive Availability & Blackout Calendar */}
            <div
                className="rounded-xl overflow-hidden"
                style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
            >
                <div className="px-5 py-4 flex items-center justify-between flex-wrap gap-3" style={{ borderBottom: "1px solid var(--border-light)" }}>
                    <div className="flex items-center gap-3">
                        <CalendarDays size={18} style={{ color: "#34d399" }} />
                        <div>
                            <h2 className="text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
                                Game Drive Schedule & Blackout Dates
                            </h2>
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                Manage daily jeep slots or stop safari bookings for maintenance / park closure
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                        <select
                            value={selectedSlot}
                            onChange={(e) => setSelectedSlot(e.target.value)}
                            className="px-3 py-1.5 rounded-lg text-[12px]"
                            style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                        >
                            <option value="ALL">All Packages ({safariPackages.reduce((sum, p) => sum + (p.availableUnits || 1), 0)} units/day)</option>
                            {safariPackages.map((pkg) => (
                                <option key={pkg.id} value={pkg.id}>
                                    {pkg.name} · {pkg.slot} ({pkg.availableUnits}/day)
                                </option>
                            ))}
                        </select>
                        <button
                            onClick={() => {
                                if (selectedSlot !== "ALL") {
                                    setSelectedVariantIds([selectedSlot]);
                                }
                                setShowBlockModal(true);
                            }}
                            className="px-3.5 py-1.5 rounded-lg text-[12px] flex items-center gap-1.5 font-semibold"
                            style={{ background: "var(--accent-navy)", color: "white", boxShadow: "0 0 10px var(--border-accent)" }}
                        >
                            <Lock size={13} /> Stop Date / Blackout Slot
                        </button>
                    </div>
                </div>

                <div className="p-5">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>{monthLabel}</h3>
                        <div className="flex gap-1.5">
                            <button
                                onClick={() => setMonthDate((curr) => new Date(curr.getFullYear(), curr.getMonth() - 1, 1))}
                                className="w-8 h-8 rounded-lg flex items-center justify-center"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                            >
                                <ChevronLeft size={15} style={{ color: "var(--text-secondary)" }} />
                            </button>
                            <button
                                onClick={() => setMonthDate(new Date())}
                                className="px-3 py-1 rounded-lg text-[11px] font-semibold"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                            >
                                Today
                            </button>
                            <button
                                onClick={() => setMonthDate((curr) => new Date(curr.getFullYear(), curr.getMonth() + 1, 1))}
                                className="w-8 h-8 rounded-lg flex items-center justify-center"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                            >
                                <ChevronRight size={15} style={{ color: "var(--text-secondary)" }} />
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-semibold" style={{ color: "var(--text-tertiary)" }}>
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                            <div key={d}>{d}</div>
                        ))}
                    </div>

                    <div className="grid grid-cols-7 gap-2">
                        {getMonthDays(monthDate).map((dateVal, idx) => {
                            if (!dateVal) return <div key={`empty-${idx}`} className="aspect-square" />;

                            const iso = formatIsoDate(dateVal);
                            const selectedPkg = selectedSlot === "ALL" ? null : safariPackages.find((p) => p.id === selectedSlot);
                            const totalUnits = selectedPkg
                                ? (selectedPkg.availableUnits || 1)
                                : safariPackages.reduce((sum, p) => sum + (p.availableUnits || 1), 0);

                            const getBlockVariantIds = (b: any): string[] => {
                                if (Array.isArray(b.variant_ids) && b.variant_ids.length > 0) return b.variant_ids;
                                if (Array.isArray(b.variantIds) && b.variantIds.length > 0) return b.variantIds;
                                const singleVariantId = b.variant_id ?? b.variantId;
                                return singleVariantId ? [String(singleVariantId)] : [];
                            };
                            const dayBlocks = safariBlocks.filter((b: any) => {
                                const s = String(b.start_date || b.startDate || "");
                                const e = String(b.end_date || b.endDate || "");
                                return iso >= s && iso <= e;
                            });
                            const activeBlock = selectedPkg
                                ? dayBlocks.find((b: any) => {
                                      const vIds = getBlockVariantIds(b);
                                      return vIds.length === 0 || vIds.includes(selectedPkg.id);
                                  })
                                : dayBlocks.find((b: any) => getBlockVariantIds(b).length === 0) ||
                                  (safariPackages.length > 0 &&
                                  safariPackages.every((p) =>
                                      dayBlocks.some((b: any) => {
                                          const vIds = getBlockVariantIds(b);
                                          return vIds.length === 0 || vIds.includes(p.id);
                                      }),
                                  )
                                      ? dayBlocks[0]
                                      : undefined);
                            const blackoutReason = activeBlock ? (activeBlock.reason || "Blocked") : null;

                            const dayBookings = safariBookings.filter((b: any) => {
                                const bDate = String(b.date || b.travel_date || "");
                                if (!(bDate === iso || bDate.startsWith(iso))) return false;
                                const st = String(b.status || "").toUpperCase();
                                if (st === "CANCELLED" || st === "REJECTED") return false;
                                if (selectedPkg) {
                                    const bVarId = b.variant_id || b.variantId;
                                    if (bVarId) return bVarId === selectedPkg.id;
                                }
                                return true;
                            });
                            const bookedUnits = dayBookings.reduce((sum: number, b: any) => sum + (Number(b.quantity) || 1), 0);
                            const remainingUnits = Math.max(0, totalUnits - bookedUnits);
                            const isSoldOut = !blackoutReason && totalUnits > 0 && remainingUnits === 0;
                            const isLow = !blackoutReason && !isSoldOut && bookedUnits > 0 && remainingUnits <= Math.ceil(totalUnits / 2);
                            const hasBookings = dayBookings.length > 0;
                            const isSelected = selectedDate === iso;
                            const isToday = iso === formatIsoDate(new Date());

                            const statusColor = blackoutReason
                                ? "#94a3b8"
                                : isSoldOut
                                ? "#f87171"
                                : isLow
                                ? "#fbbf24"
                                : hasBookings
                                ? "#38bdf8"
                                : "#4ade80";

                            return (
                                <button
                                    key={iso}
                                    onClick={() => setSelectedDate(curr => curr === iso ? null : iso)}
                                    className="aspect-square rounded-xl p-2 text-left flex flex-col justify-between transition-all relative overflow-hidden"
                                    style={{
                                        background: isSelected
                                            ? "var(--active-overlay)"
                                            : blackoutReason
                                            ? "rgba(100,116,139,0.15)"
                                            : isSoldOut
                                            ? "rgba(239,68,68,0.12)"
                                            : isLow
                                            ? "rgba(245,158,11,0.1)"
                                            : hasBookings
                                            ? "rgba(56,189,248,0.1)"
                                            : "rgba(34,197,94,0.06)",
                                        border: isSelected
                                            ? "2px solid var(--accent-navy)"
                                            : isToday
                                            ? "1px solid var(--accent-navy-light)"
                                            : blackoutReason
                                            ? "1px solid rgba(100,116,139,0.3)"
                                            : isSoldOut
                                            ? "1px solid rgba(239,68,68,0.35)"
                                            : isLow
                                            ? "1px solid rgba(245,158,11,0.35)"
                                            : hasBookings
                                            ? "1px solid rgba(56,189,248,0.35)"
                                            : "1px solid rgba(34,197,94,0.2)",
                                        boxShadow: isToday ? "0 0 0 1px var(--accent-navy-light)" : undefined,
                                    }}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[12px] font-bold" style={{ color: "var(--text-primary)" }}>
                                            {dateVal.getDate()}
                                        </span>
                                        {isToday && (
                                            <span
                                                className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase leading-none"
                                                style={{ background: "var(--accent-navy)", color: "#ffffff" }}
                                            >
                                                Today
                                            </span>
                                        )}
                                        {blackoutReason ? (
                                            <Lock size={10} style={{ color: "#94a3b8" }} />
                                        ) : hasBookings ? (
                                            <span className="w-2 h-2 rounded-full" style={{ background: statusColor }} />
                                        ) : null}
                                    </div>

                                    <div>
                                        <div
                                            className="text-[11px] font-bold"
                                            style={{ color: statusColor }}
                                        >
                                            {blackoutReason
                                                ? "Blocked"
                                                : isSoldOut
                                                ? `0/${totalUnits} Full`
                                                : `${remainingUnits}/${totalUnits} Left`}
                                        </div>
                                        <div
                                            className="text-[9px] truncate opacity-80"
                                            style={{ color: statusColor }}
                                        >
                                            {blackoutReason
                                                ? blackoutReason.slice(0, 12) + "..."
                                                : hasBookings
                                                ? `${bookedUnits} Booked`
                                                : "Open"}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Active Blackouts List */}
                    <div className="mt-4 pt-4 border-t border-slate-700/30">
                        <h4 className="text-[12px] font-bold mb-2" style={{ color: "var(--text-primary)" }}>Active Date & Slot Blackouts</h4>
                        {safariBlocks.length === 0 ? (
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>No manual blackout dates set.</p>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {safariBlocks.map((blk) => {
                                    const blkVariantIds: string[] =
                                        Array.isArray(blk.variant_ids) && blk.variant_ids.length > 0
                                            ? blk.variant_ids
                                            : Array.isArray(blk.variantIds) && blk.variantIds.length > 0
                                            ? blk.variantIds
                                            : (blk.variant_id ?? blk.variantId)
                                            ? [String(blk.variant_id ?? blk.variantId)]
                                            : [];
                                    const variantNames = blkVariantIds
                                        .map((id) => safariPackages.find((p: any) => p.id === id)?.name)
                                        .filter(Boolean);
                                    const variantLabel = variantNames.length > 0 ? `(${variantNames.join(", ")})` : "(All Packages)";
                                    return (
                                    <div
                                        key={blk.id}
                                        className="px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-2"
                                        style={{ background: "rgba(100,116,139,0.15)", border: "1px solid rgba(100,116,139,0.3)", color: "#cbd5e1" }}
                                    >
                                        <span className="font-bold">{blk.start_date}{blk.start_date !== blk.end_date ? ` to ${blk.end_date}` : ''}:</span>
                                        <span>"{blk.reason || "Blocked"}" {variantLabel}</span>
                                        <button
                                            onClick={() => handleRemoveBlackout(blk.id)}
                                            className="text-rose-400 hover:text-rose-300 font-bold ml-1"
                                            title="Unblock date"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                )})}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Safari Reservations List */}
            <div
                className="rounded-xl overflow-hidden"
                style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
            >
                <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border-light)" }}>
                    <div className="flex items-center gap-2.5">
                        <h2 className="text-[15px] font-bold" style={{ color: "var(--text-primary)" }}>
                            Safari Passenger Reservations ({filteredBookings.length})
                        </h2>
                        {selectedDate && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/30 flex items-center gap-1.5">
                                Date: {selectedDate}
                                <button onClick={() => setSelectedDate(null)} className="hover:text-white font-bold" title="Clear date filter">✕</button>
                            </span>
                        )}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                        <thead>
                            <tr style={{ background: "var(--bg-elevated)", borderBottom: "1px solid var(--border-light)", color: "var(--text-tertiary)" }}>
                                <th className="px-4 py-3">Booking Ref</th>
                                <th className="px-4 py-3">Guest Name</th>
                                <th className="px-4 py-3">Jeep Package</th>
                                <th className="px-4 py-3">Slot & Date</th>
                                <th className="px-4 py-3">Passengers</th>
                                <th className="px-4 py-3">Total Rate</th>
                                <th className="px-4 py-3">Payment</th>
                                <th className="px-4 py-3">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredBookings.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-4 py-8 text-center text-[13px]" style={{ color: "var(--text-tertiary)" }}>
                                        No safari reservations found{statusFilter !== "ALL" ? ` for status "${statusFilter}"` : ""}.
                                    </td>
                                </tr>
                            ) : (
                                filteredBookings.map((b) => (
                                <tr key={b.id || b.raw_id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                                    <td className="px-4 py-3 font-bold" style={{ color: "var(--text-primary)" }}>{b.id}</td>
                                    <td className="px-4 py-3">
                                        <div className="font-semibold" style={{ color: "var(--text-primary)" }}>{b.guestName || b.guest_name}</div>
                                        <div className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>{b.email || b.phone}</div>
                                    </td>
                                    <td className="px-4 py-3" style={{ color: "var(--text-secondary)" }}>{b.package || "Safari Game Drive"}</td>
                                    <td className="px-4 py-3">
                                        <div className="font-semibold text-emerald-400">{b.date || b.travel_date}</div>
                                        <div className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>{b.slot || "Morning Drive"}</div>
                                    </td>
                                    <td className="px-4 py-3 font-bold" style={{ color: "var(--text-primary)" }}>{b.passengers || 1} Guests</td>
                                    <td className="px-4 py-3 font-bold text-emerald-400">
                                        {(() => {
                                            const rawAmount = b.total_amount ?? b.totalAmount ?? b.total_price ?? b.totalPrice ?? b.price;
                                            if (rawAmount == null || rawAmount === "") return "—";
                                            const numeric = typeof rawAmount === "number" ? rawAmount : Number(String(rawAmount).replace(/[^0-9.-]/g, ""));
                                            return Number.isFinite(numeric) ? formatMoney(numeric, b.currency || "LKR") : String(rawAmount);
                                        })()}
                                    </td>
                                    <td className="px-4 py-3 text-[11px]" style={{ color: "var(--text-secondary)" }}>{b.paymentMethod || "Online"}</td>
                                    <td className="px-4 py-3">
                                        <span
                                            className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                                            style={
                                                b.status === "CONFIRMED"
                                                    ? { background: "rgba(34,197,94,0.12)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.25)" }
                                                    : b.status === "PENDING"
                                                    ? { background: "rgba(245,158,11,0.12)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.25)" }
                                                    : { background: "rgba(239,68,68,0.12)", color: "#f87171", border: "1px solid rgba(239,68,68,0.25)" }
                                            }
                                        >
                                            {b.status}
                                        </span>
                                    </td>
                                </tr>
                            )))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Blackout Modal */}
            {showBlockModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div
                        className="w-full max-w-md rounded-2xl p-6 space-y-4"
                        style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-[16px] font-bold" style={{ color: "var(--text-primary)" }}>Stop Safari Date / Blackout Slot</h3>
                            <button onClick={() => setShowBlockModal(false)} className="text-slate-400 hover:text-white"><X size={18} /></button>
                        </div>
                        <div className="space-y-3">
                            <div>
                                <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>Packages to Block</label>
                                <div className="max-h-32 overflow-y-auto space-y-1 p-2 rounded-lg" style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}>
                                    <label className="flex items-center gap-2 cursor-pointer text-[13px]">
                                        <input 
                                            type="checkbox" 
                                            checked={selectedVariantIds.length === 0}
                                            onChange={() => setSelectedVariantIds([])}
                                        />
                                        All Packages
                                    </label>
                                    {safariPackages.map((pkg: any) => (
                                        <label key={pkg.id} className="flex items-center gap-2 cursor-pointer text-[13px]">
                                            <input 
                                                type="checkbox" 
                                                checked={selectedVariantIds.includes(pkg.id)}
                                                onChange={(e) => {
                                                    if (e.target.checked) {
                                                        setSelectedVariantIds(prev => [...prev, pkg.id]);
                                                    } else {
                                                        setSelectedVariantIds(prev => prev.filter(id => id !== pkg.id));
                                                    }
                                                }}
                                            />
                                            {pkg.name}
                                        </label>
                                    ))}
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <div className="flex-1">
                                    <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>Start Date</label>
                                    <input
                                        type="date"
                                        value={blockStartDateStr}
                                        min={new Date().toISOString().slice(0, 10)}
                                        onChange={(e) => {
                                            setBlockStartDateStr(e.target.value);
                                            if (blockEndDateStr && e.target.value > blockEndDateStr) setBlockEndDateStr(e.target.value);
                                        }}
                                        className="w-full p-2.5 rounded-lg text-[13px] outline-none"
                                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                                    />
                                </div>
                                <div className="flex-1">
                                    <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>End Date</label>
                                    <input
                                        type="date"
                                        value={blockEndDateStr}
                                        min={blockStartDateStr || new Date().toISOString().slice(0, 10)}
                                        onChange={(e) => setBlockEndDateStr(e.target.value)}
                                        className="w-full p-2.5 rounded-lg text-[13px] outline-none"
                                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>Blackout Reason</label>
                                <input
                                    type="text"
                                    value={blockReason}
                                    onChange={(e) => setBlockReason(e.target.value)}
                                    placeholder="e.g. Park maintenance, heavy rain..."
                                    className="w-full p-2.5 rounded-lg text-[13px] outline-none"
                                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-3 pt-2">
                            <button
                                onClick={() => setShowBlockModal(false)}
                                disabled={submittingBlock}
                                className="px-4 py-2 rounded-lg text-[12px]"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleAddBlackout}
                                disabled={submittingBlock || !blockStartDateStr || !blockEndDateStr}
                                className="px-4 py-2 rounded-lg text-[12px] font-semibold disabled:opacity-50"
                                style={{ background: "var(--accent-navy)", color: "white" }}
                            >
                                {submittingBlock ? "Applying..." : "Apply Blackout"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * TourListingManager — Handles tour, experience, and transfer listings.
 * Uses the generic listing blocks API instead of stay-specific endpoints.
 * Same UI structure as SafariListingManager.
 * ═══════════════════════════════════════════════════════════════════════════ */

function TourListingManager({
    listing,
    listingId,
    isAdmin,
    navigate,
}: {
    listing: any;
    listingId: string | undefined;
    isAdmin: boolean;
    navigate: (path: string) => void;
}) {
    const listingName = listing?.name || listing?.title || "Tour Package";
    const listingLocation = listing?.address || listing?.city || listing?.destination?.name || "Sri Lanka";
    const listingStatus = listing?.status || "Active";
    const listingCategory = listing?.category || listing?.listing_type || listing?.listingType || "tour";
    const isTourCategory = String(listingCategory).toLowerCase() === "tour";

    const [monthDate, setMonthDate] = useState(() => new Date());
    const [statusFilter, setStatusFilter] = useState<BookingStatusFilter>("ALL");
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [showBlockModal, setShowBlockModal] = useState(false);
    const [blockReason, setBlockReason] = useState("");
    const [blockStartDateStr, setBlockStartDateStr] = useState("");
    const [blockEndDateStr, setBlockEndDateStr] = useState("");
    const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>([]);

    const [tourBookings, setTourBookings] = useState<any[]>([]);
    const [tourBlocks, setTourBlocks] = useState<any[]>([]);
    const [loadingData, setLoadingData] = useState(true);
    const [submittingBlock, setSubmittingBlock] = useState(false);

    useEffect(() => {
        if (!listingId) return;
        let cancelled = false;
        setLoadingData(true);
        const startStr = formatIsoDate(startOfMonth(monthDate));
        const endStr = formatIsoDate(endOfMonth(monthDate));

        Promise.all([
            apiFetch(`/bookings/listing/${listingId}`).catch(() => ({ bookings: [] })),
            listListingBlocks(listingId, startStr, endStr).catch(() => ({ blocks: [] })),
        ]).then(([bookingsRes, blocksRes]) => {
            if (cancelled) return;
            setTourBookings(Array.isArray(bookingsRes) ? bookingsRes : (bookingsRes.bookings || []));
            setTourBlocks(blocksRes.blocks || []);
        }).finally(() => {
            if (!cancelled) setLoadingData(false);
        });
        return () => { cancelled = true; };
    }, [listingId, monthDate]);

    const tourVariants = listing?.variants || [];

    const counts = useMemo(() => {
        let pending = 0;
        let confirmed = 0;
        let rejected = 0;
        for (const b of tourBookings) {
            const st = String(b.status || "").toUpperCase();
            if (st === "PENDING" || st === "NEW_REQUEST" || st === "SUBMITTED") pending += 1;
            else if (st === "CONFIRMED" || st === "APPROVED" || st === "COMPLETED") confirmed += 1;
            else if (st === "REJECTED" || st === "CANCELLED") rejected += 1;
        }
        return { pending, confirmed, rejected, total: tourBookings.length };
    }, [tourBookings]);

    const filteredBookings = useMemo(() => {
        return tourBookings.filter((b) => {
            const st = String(b.status || "").toUpperCase();
            if (statusFilter === "PENDING" && !(st === "PENDING" || st === "NEW_REQUEST" || st === "SUBMITTED")) return false;
            if (statusFilter === "CONFIRMED" && !(st === "CONFIRMED" || st === "APPROVED" || st === "COMPLETED")) return false;
            if (statusFilter === "REJECTED" && !(st === "REJECTED" || st === "CANCELLED")) return false;
            if (selectedDate) {
                const bDate = String(b.date || b.travel_date || "");
                if (bDate !== selectedDate && !bDate.startsWith(selectedDate)) return false;
            }
            return true;
        });
    }, [tourBookings, statusFilter, selectedDate]);

    const handleAddBlackout = async () => {
        if (!blockStartDateStr || !blockEndDateStr || !listingId) return;
        if (blockEndDateStr < blockStartDateStr) {
            window.alert("The end date cannot be before the start date.");
            return;
        }
        setSubmittingBlock(true);
        try {
            await createListingBlock(listingId, {
                variantIds: isTourCategory ? [] : selectedVariantIds,
                startDate: blockStartDateStr,
                endDate: blockEndDateStr,
                reason: blockReason || "Vendor Blackout",
                blockType: "vendor_manual",
            });
            setShowBlockModal(false);
            setBlockReason("");
            setBlockStartDateStr("");
            setBlockEndDateStr("");
            setSelectedVariantIds([]);

            const startStr = formatIsoDate(startOfMonth(monthDate));
            const endStr = formatIsoDate(endOfMonth(monthDate));
            const blocksRes = await listListingBlocks(listingId, startStr, endStr).catch(() => ({ blocks: [] }));
            setTourBlocks(blocksRes.blocks || []);
        } catch (err) {
            console.error(err);
            alert("Failed to create blackout");
        } finally {
            setSubmittingBlock(false);
        }
    };

    const handleRemoveBlackout = async (blockId: string) => {
        if (!listingId) return;
        if (!window.confirm("Are you sure you want to release this blackout?")) return;
        try {
            await releaseListingBlock(listingId, blockId);
            setTourBlocks((prev) => prev.filter((b) => b.id !== blockId));
        } catch (err) {
            console.error(err);
            alert("Failed to release blackout");
        }
    };

    const monthLabel = monthDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const categoryLabel = String(listingCategory).charAt(0).toUpperCase() + String(listingCategory).slice(1);

    return (
        <div className="p-6 space-y-6">
            {/* Header & Navigation */}
            <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                    <button
                        onClick={() => navigate("/listings")}
                        className="inline-flex items-center gap-1.5 text-[12px] mb-2 hover:underline"
                        style={{ color: "var(--text-secondary)" }}
                    >
                        <ArrowLeft size={14} /> Back to All Listings
                    </button>
                    <div className="flex items-center gap-3">
                        <h1 className="text-[22px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                            {listingName}
                        </h1>
                        <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider"
                            style={{ background: "rgba(99,102,241,0.15)", color: "#818cf8", border: "1px solid rgba(99,102,241,0.3)" }}
                        >
                            {categoryLabel} Listing
                        </span>
                        <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider"
                            style={{ background: "rgba(34,197,94,0.12)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.25)" }}
                        >
                            {listingStatus}
                        </span>
                    </div>
                    <p className="text-[12px] flex items-center gap-1.5 mt-1" style={{ color: "var(--text-secondary)" }}>
                        <MapPin size={13} style={{ color: "var(--accent-navy-light)" }} /> {listingLocation}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() =>
                            navigate(
                                String(listingCategory).toLowerCase() === "experience" || listing?.activityDetail || listing?.activity_detail
                                    ? `/listings?category=experience&edit=${listingId}`
                                    : `/listings?category=tour&edit=${listingId}`,
                            )
                        }
                        className="px-4 py-2 rounded-lg text-[13px] flex items-center gap-2"
                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                    >
                        <Edit3 size={14} /> Edit Listing
                    </button>
                    <a
                        href={
                            listingId
                                ? isTourCategory
                                    ? `${CUSTOMER_SITE_URL}/packages/${listingId}`
                                    : customerListingUrl(listingId)
                                : customerBrowseUrl(isTourCategory ? "tour" : "experience")
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 rounded-lg text-[13px] flex items-center gap-2"
                        style={{ background: "var(--active-overlay)", border: "1px solid var(--border-accent)", color: "var(--accent-navy-light)", fontWeight: 600 }}
                    >
                        <ExternalLink size={14} /> View Client Page
                    </a>
                </div>
            </div>

            {/* Booking Metrics Cards */}
            <div>
                <h2 className="text-[14px] mb-3 font-semibold" style={{ color: "var(--text-primary)" }}>
                    Booking Status & Reservations Overview
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <button
                        onClick={() => setStatusFilter("ALL")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "ALL" ? "var(--active-overlay)" : "var(--bg-panel)",
                            border: statusFilter === "ALL" ? "2px solid var(--accent-navy)" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>Total Reservations</span>
                            <Filter size={16} style={{ color: "var(--accent-navy-light)" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "var(--text-primary)" }}>{counts.total}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>All bookings for this listing</p>
                    </button>

                    <button
                        onClick={() => setStatusFilter("PENDING")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "PENDING" ? "rgba(245,158,11,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "PENDING" ? "2px solid #f59e0b" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#fbbf24" }}>Pending Requests</span>
                            <Clock size={16} style={{ color: "#f59e0b" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#fbbf24" }}>{counts.pending}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Awaiting confirmation</p>
                    </button>

                    <button
                        onClick={() => setStatusFilter("CONFIRMED")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "CONFIRMED" ? "rgba(34,197,94,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "CONFIRMED" ? "2px solid #22c55e" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#4ade80" }}>Confirmed</span>
                            <CheckCircle2 size={16} style={{ color: "#22c55e" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#4ade80" }}>{counts.confirmed}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Active & confirmed bookings</p>
                    </button>

                    <button
                        onClick={() => setStatusFilter("REJECTED")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "REJECTED" ? "rgba(239,68,68,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "REJECTED" ? "2px solid #ef4444" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#f87171" }}>Cancelled / Declined</span>
                            <XCircle size={16} style={{ color: "#ef4444" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#f87171" }}>{counts.rejected}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Cancelled bookings</p>
                    </button>
                </div>
            </div>

            {/* Live Vendor Finance & Per-Listing Earnings Breakdown */}
            <VendorFinancePanel focusListingId={listingId} focusListingTitle={listing?.title} />

            {/* Availability & Blackout Calendar */}
            <div
                className="rounded-xl overflow-hidden"
                style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
            >
                <div className="px-5 py-4 flex items-center justify-between flex-wrap gap-3" style={{ borderBottom: "1px solid var(--border-light)" }}>
                    <div className="flex items-center gap-3">
                        <CalendarDays size={18} style={{ color: "#818cf8" }} />
                        <div>
                            <h2 className="text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
                                Availability & Blackout Dates
                            </h2>
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                Manage date availability or block dates for this listing
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => setShowBlockModal(true)}
                        className="px-3.5 py-1.5 rounded-lg text-[12px] flex items-center gap-1.5 font-semibold"
                        style={{ background: "var(--accent-navy)", color: "white", boxShadow: "0 0 10px var(--border-accent)" }}
                    >
                        <Lock size={13} /> Block Date Range
                    </button>
                </div>

                <div className="p-5">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>{monthLabel}</h3>
                        <div className="flex gap-1.5">
                            <button
                                onClick={() => setMonthDate((curr) => new Date(curr.getFullYear(), curr.getMonth() - 1, 1))}
                                className="w-8 h-8 rounded-lg flex items-center justify-center"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                            >
                                <ChevronLeft size={15} style={{ color: "var(--text-secondary)" }} />
                            </button>
                            <button
                                onClick={() => setMonthDate(new Date())}
                                className="px-3 py-1 rounded-lg text-[11px] font-semibold"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                            >
                                Today
                            </button>
                            <button
                                onClick={() => setMonthDate((curr) => new Date(curr.getFullYear(), curr.getMonth() + 1, 1))}
                                className="w-8 h-8 rounded-lg flex items-center justify-center"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                            >
                                <ChevronRight size={15} style={{ color: "var(--text-secondary)" }} />
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-semibold" style={{ color: "var(--text-tertiary)" }}>
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                            <div key={d}>{d}</div>
                        ))}
                    </div>

                    <div className="grid grid-cols-7 gap-2">
                        {getMonthDays(monthDate).map((dateVal, idx) => {
                            if (!dateVal) return <div key={`empty-${idx}`} className="aspect-square" />;

                            const iso = formatIsoDate(dateVal);
                            const activeBlock = tourBlocks.find((b: any) => {
                                const s = String(b.start_date || b.startDate || "");
                                const e = String(b.end_date || b.endDate || "");
                                return iso >= s && iso <= e;
                            });
                            const blackoutReason = activeBlock ? (activeBlock.reason || "Blocked") : null;
                            const dayBookings = tourBookings.filter((b: any) => {
                                const bDate = String(b.date || b.travel_date || "");
                                return bDate === iso || bDate.startsWith(iso);
                            });
                            const hasBookings = dayBookings.length > 0;
                            const bookedGuests = dayBookings.reduce((sum: number, b: any) => sum + (Number(b.passengers) || 1), 0);
                            const isSelected = selectedDate === iso;
                            const isToday = iso === formatIsoDate(new Date());

                            return (
                                <button
                                    key={iso}
                                    onClick={() => setSelectedDate(curr => curr === iso ? null : iso)}
                                    className="aspect-square rounded-xl p-2 text-left flex flex-col justify-between transition-all relative overflow-hidden"
                                    style={{
                                        background: isSelected
                                            ? "var(--active-overlay)"
                                            : blackoutReason
                                            ? "rgba(100,116,139,0.15)"
                                            : hasBookings
                                            ? "rgba(56,189,248,0.1)"
                                            : "rgba(34,197,94,0.06)",
                                        border: isSelected
                                            ? "2px solid var(--accent-navy)"
                                            : isToday
                                            ? "1px solid var(--accent-navy-light)"
                                            : blackoutReason
                                            ? "1px solid rgba(100,116,139,0.3)"
                                            : hasBookings
                                            ? "1px solid rgba(56,189,248,0.35)"
                                            : "1px solid rgba(34,197,94,0.2)",
                                        boxShadow: isToday ? "0 0 0 1px var(--accent-navy-light)" : undefined,
                                    }}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[12px] font-bold" style={{ color: "var(--text-primary)" }}>
                                            {dateVal.getDate()}
                                        </span>
                                        {isToday && (
                                            <span
                                                className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase leading-none"
                                                style={{ background: "var(--accent-navy)", color: "#ffffff" }}
                                            >
                                                Today
                                            </span>
                                        )}
                                        {blackoutReason ? (
                                            <Lock size={10} style={{ color: "#94a3b8" }} />
                                        ) : hasBookings ? (
                                            <span className="w-2 h-2 rounded-full bg-sky-400" />
                                        ) : null}
                                    </div>

                                    <div>
                                        <div
                                            className="text-[11px] font-bold"
                                            style={{ color: blackoutReason ? "#94a3b8" : hasBookings ? "#38bdf8" : "#4ade80" }}
                                        >
                                            {blackoutReason ? "Blocked" : hasBookings ? `${dayBookings.length} Booked` : "Available"}
                                        </div>
                                        <div
                                            className="text-[9px] truncate opacity-80"
                                            style={{ color: blackoutReason ? "#94a3b8" : hasBookings ? "#38bdf8" : "#4ade80" }}
                                        >
                                            {blackoutReason
                                                ? blackoutReason.slice(0, 12) + "..."
                                                : hasBookings
                                                ? `${bookedGuests} Guests`
                                                : "Open"}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Active Blackouts List */}
                    <div className="mt-4 pt-4 border-t border-slate-700/30">
                        <h4 className="text-[12px] font-bold mb-2" style={{ color: "var(--text-primary)" }}>Active Date Blackouts</h4>
                        {tourBlocks.length === 0 ? (
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>No blackout dates set.</p>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {tourBlocks.map((blk: any) => {
                                    const variantName = tourVariants.find((v: any) => v.id === blk.variant_id)?.name;
                                    return (
                                        <div
                                            key={blk.id}
                                            className="px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-2"
                                            style={{ background: "rgba(100,116,139,0.15)", border: "1px solid rgba(100,116,139,0.3)", color: "#cbd5e1" }}
                                        >
                                            <span className="font-bold">{blk.start_date}{blk.start_date !== blk.end_date ? ` to ${blk.end_date}` : ''}:</span>
                                            <span>
                                                "{blk.reason || "Blocked"}"{" "}
                                                {variantName
                                                    ? `(${variantName})`
                                                    : isTourCategory
                                                    ? "(Entire Tour)"
                                                    : "(All Variants)"}
                                            </span>
                                            <button
                                                onClick={() => handleRemoveBlackout(blk.id)}
                                                className="text-rose-400 hover:text-rose-300 font-bold ml-1"
                                                title="Unblock date"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Reservations List */}
            <div
                className="rounded-xl overflow-hidden"
                style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
            >
                <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border-light)" }}>
                    <div className="flex items-center gap-2.5">
                        <h2 className="text-[15px] font-bold" style={{ color: "var(--text-primary)" }}>
                            Booking Reservations ({filteredBookings.length})
                        </h2>
                        {selectedDate && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/30 flex items-center gap-1.5">
                                Date: {selectedDate}
                                <button onClick={() => setSelectedDate(null)} className="hover:text-white font-bold" title="Clear date filter">✕</button>
                            </span>
                        )}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                        <thead>
                            <tr style={{ background: "var(--bg-elevated)", borderBottom: "1px solid var(--border-light)", color: "var(--text-tertiary)" }}>
                                <th className="px-4 py-3">Booking ID</th>
                                <th className="px-4 py-3">Guest</th>
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3">Amount</th>
                                <th className="px-4 py-3">Payment</th>
                                <th className="px-4 py-3">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredBookings.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-8 text-center text-[13px]" style={{ color: "var(--text-tertiary)" }}>
                                        No bookings found{statusFilter !== "ALL" ? ` for status "${statusFilter}"` : ""}.
                                    </td>
                                </tr>
                            ) : (
                                filteredBookings.map((b: any) => (
                                    <tr key={b.id || b.booking_id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                                        <td className="px-4 py-3 font-bold" style={{ color: "var(--text-primary)" }}>
                                            {b.booking_id || b.id}
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                                                {b.guest_name || b.guestName || "—"}
                                            </div>
                                            <div className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                                                {b.guest_email || b.guestEmail || ""}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3" style={{ color: "var(--text-secondary)" }}>
                                            {b.check_in_date || b.start_date || b.travel_date || "—"}
                                        </td>
                                        <td className="px-4 py-3 font-bold" style={{ color: "#818cf8" }}>
                                            {b.total_amount != null
                                                ? formatMoney(b.total_amount, b.currency || "LKR")
                                                : b.total_price != null
                                                ? formatMoney(b.total_price, b.currency || "LKR")
                                                : "—"}
                                        </td>
                                        <td className="px-4 py-3 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                                            {b.payment_method || b.paymentMethod || "—"}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                                                style={
                                                    String(b.status || "").toUpperCase() === "CONFIRMED" || String(b.status || "").toUpperCase() === "COMPLETED"
                                                        ? { background: "rgba(34,197,94,0.12)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.25)" }
                                                        : String(b.status || "").toUpperCase() === "PENDING" || String(b.status || "").toUpperCase() === "SUBMITTED"
                                                        ? { background: "rgba(245,158,11,0.12)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.25)" }
                                                        : { background: "rgba(239,68,68,0.12)", color: "#f87171", border: "1px solid rgba(239,68,68,0.25)" }
                                                }
                                            >
                                                {b.status || "UNKNOWN"}
                                            </span>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Blackout Modal */}
            {showBlockModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div
                        className="w-full max-w-md rounded-2xl p-6 space-y-4"
                        style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-[16px] font-bold" style={{ color: "var(--text-primary)" }}>Block Date Range</h3>
                            <button onClick={() => setShowBlockModal(false)} className="text-slate-400 hover:text-white"><X size={18} /></button>
                        </div>
                        <div className="space-y-3">
                            {!isTourCategory && tourVariants.length > 0 && (
                                <div>
                                    <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>Variants to Block</label>
                                    <div className="max-h-32 overflow-y-auto space-y-1 p-2 rounded-lg" style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}>
                                        <label className="flex items-center gap-2 cursor-pointer text-[13px]">
                                            <input
                                                type="checkbox"
                                                checked={selectedVariantIds.length === 0}
                                                onChange={() => setSelectedVariantIds([])}
                                            />
                                            All Variants
                                        </label>
                                        {tourVariants.map((v: any) => (
                                            <label key={v.id} className="flex items-center gap-2 cursor-pointer text-[13px]">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedVariantIds.includes(v.id)}
                                                    onChange={(e) => {
                                                        if (e.target.checked) {
                                                            setSelectedVariantIds((prev) => [...prev, v.id]);
                                                        } else {
                                                            setSelectedVariantIds((prev) => prev.filter((id) => id !== v.id));
                                                        }
                                                    }}
                                                />
                                                {v.name}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="flex gap-3">
                                <div className="flex-1">
                                    <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>Start Date</label>
                                    <input
                                        type="date"
                                        value={blockStartDateStr}
                                        min={new Date().toISOString().slice(0, 10)}
                                        onChange={(e) => {
                                            setBlockStartDateStr(e.target.value);
                                            if (blockEndDateStr && e.target.value > blockEndDateStr) setBlockEndDateStr(e.target.value);
                                        }}
                                        className="w-full p-2.5 rounded-lg text-[13px] outline-none"
                                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                                    />
                                </div>
                                <div className="flex-1">
                                    <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>End Date</label>
                                    <input
                                        type="date"
                                        value={blockEndDateStr}
                                        min={blockStartDateStr || new Date().toISOString().slice(0, 10)}
                                        onChange={(e) => setBlockEndDateStr(e.target.value)}
                                        className="w-full p-2.5 rounded-lg text-[13px] outline-none"
                                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-[12px] font-semibold block mb-1" style={{ color: "var(--text-secondary)" }}>Blackout Reason</label>
                                <input
                                    type="text"
                                    value={blockReason}
                                    onChange={(e) => setBlockReason(e.target.value)}
                                    placeholder="e.g. Holiday closure, fully booked..."
                                    className="w-full p-2.5 rounded-lg text-[13px] outline-none"
                                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-3 pt-2">
                            <button
                                onClick={() => setShowBlockModal(false)}
                                disabled={submittingBlock}
                                className="px-4 py-2 rounded-lg text-[12px]"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleAddBlackout}
                                disabled={submittingBlock || !blockStartDateStr || !blockEndDateStr}
                                className="px-4 py-2 rounded-lg text-[12px] font-semibold disabled:opacity-50"
                                style={{ background: "var(--accent-navy)", color: "white" }}
                            >
                                {submittingBlock ? "Applying..." : "Apply Blackout"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export function SingleListingManager() {
    const navigate = useNavigate();
    const { id: listingId } = useParams();
    const { effectiveUser } = useAuth();
    const isAdmin = effectiveUser?.role === "admin";

    const [listing, setListing] = useState<any>(null);
    const [loadingListing, setLoadingListing] = useState(true);
    const [inventory, setInventory] = useState<StayInventoryResponse | null>(null);
    const [roomTypeId, setRoomTypeId] = useState<string>("");
    const [monthDate, setMonthDate] = useState(() => new Date());
    const [calendarEntries, setCalendarEntries] = useState<StayCalendarEntry[]>([]);
    const [bookings, setBookings] = useState<StayBookingResponse[]>([]);
    const [roomBlocks, setRoomBlocks] = useState<StayRoomBlockResponse[]>([]);
    const [loadingCalendar, setLoadingCalendar] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [showBlockModal, setShowBlockModal] = useState(false);
    const [submittingBlock, setSubmittingBlock] = useState(false);
    const [statusFilter, setStatusFilter] = useState<BookingStatusFilter>("ALL");

    // Fetch listing details
    useEffect(() => {
        if (!listingId) return;
        let cancelled = false;

        async function loadListing() {
            setLoadingListing(true);
            try {
                const data = await apiFetch<any>(`/admin/listings/${listingId}`);
                if (!cancelled) setListing(data);
            } catch (err: any) {
                try {
                    const fallbackData = await apiFetch<any>(`/listings/${listingId}`);
                    if (!cancelled) setListing(fallbackData);
                } catch {
                    try {
                        const stayData = await apiFetch<any>(`/vendor/stays/${listingId}`);
                        if (!cancelled) setListing(stayData);
                    } catch (fallbackErr) {
                        if (!cancelled) console.warn("Listing detail resolution deferred to inventory");
                    }
                }
            } finally {
                if (!cancelled) setLoadingListing(false);
            }
        }

        void loadListing();
        return () => {
            cancelled = true;
        };
    }, [listingId, isAdmin]);

    const isSafariCategory =
        listing?.category?.toLowerCase() === "safari" ||
        listing?.listing_type?.toLowerCase() === "safari" ||
        listing?.listingType?.toLowerCase() === "safari" ||
        Boolean(listing?.safariDetail) ||
        listingId === "safari-1" ||
        listingId === "lst_001";

    const isTourCategory =
        listing?.category?.toLowerCase() === "tour" ||
        listing?.listing_type?.toLowerCase() === "tour" ||
        listing?.listingType?.toLowerCase() === "tour" ||
        Boolean(listing?.tourDetail) ||
        Boolean(listing?.tour_detail);

    const isExperienceCategory =
        listing?.category?.toLowerCase() === "experience" ||
        listing?.listing_type?.toLowerCase() === "experience" ||
        listing?.listingType?.toLowerCase() === "experience" ||
        Boolean(listing?.activityDetail) ||
        Boolean(listing?.activity_detail);

    const isTransferCategory =
        listing?.category?.toLowerCase() === "transfer" ||
        listing?.listing_type?.toLowerCase() === "transfer" ||
        listing?.listingType?.toLowerCase() === "transfer" ||
        Boolean(listing?.transferDetail) ||
        Boolean(listing?.transfer_detail);

    // Fetch inventory & bookings for this property (STAYS ONLY)
    useEffect(() => {
        if (!listingId) return;
        if (loadingListing) return;
        if (listing && (isSafariCategory || isTourCategory || isExperienceCategory || isTransferCategory)) return;
        const rawType = (listing?.category || listing?.listing_type || listing?.listingType || "").toLowerCase();
        if (rawType && rawType !== "hotel" && rawType !== "stay") return;
        let cancelled = false;

        async function loadData() {
            try {
                const prefix = isAdmin ? `/admin/stays` : `/vendor/stays`;
                const [invRes, bookRes, inqRes] = await Promise.all([
                    apiFetch<StayInventoryResponse>(`${prefix}/${listingId}/inventory`).catch(() =>
                        getStayInventory(listingId),
                    ),
                    apiFetch<any>(`${prefix}/${listingId}/bookings`).catch(() => listStayBookings(listingId)),
                    apiFetch<any>(`/bookings/listing/${listingId}`).catch(() => []),
                ]);
                if (cancelled) return;

                setError(null);
                setInventory(invRes);

                const stayBookingsList = Array.isArray(bookRes?.bookings)
                    ? bookRes.bookings
                    : Array.isArray(bookRes)
                    ? bookRes
                    : [];
                const inquiriesList = Array.isArray(inqRes)
                    ? inqRes
                    : Array.isArray(inqRes?.bookings)
                    ? inqRes.bookings
                    : [];

                const combined: any[] = [...stayBookingsList];
                const existingIds = new Set(
                    stayBookingsList.map((b: any) => String(b.id || b.bookingId || b.booking_id || "").toLowerCase()),
                );

                for (const inq of inquiriesList) {
                    const inqId = String(inq.id || inq.booking_id || inq.raw_id || "").toLowerCase();
                    if (!existingIds.has(inqId)) {
                        combined.push({
                            id: inq.id || inq.booking_id || inq.raw_id,
                            bookingId: inq.booking_id || inq.id,
                            propertyId: listingId,
                            guestName: inq.guestName || inq.guest_name || "Guest",
                            guestEmail: inq.email || inq.guestEmail,
                            guestPhone: inq.phone || inq.guestPhone,
                            checkInDate: inq.date || inq.travel_date || "",
                            checkOutDate: inq.checkout_date || inq.date || inq.travel_date || "",
                            status: inq.status || "PENDING",
                            rooms: Array.isArray(inq.rooms) ? inq.rooms : [{ id: inq.id }],
                        });
                        existingIds.add(inqId);
                    }
                }

                setBookings(combined);

                const defaultRoomType = invRes?.roomTypes?.[0]?.id ?? "";
                setRoomTypeId((curr) => curr || defaultRoomType);
            } catch (err: any) {
                if (!cancelled) setError(err?.message || "Failed to load inventory data.");
            }
        }

        void loadData();
        return () => {
            cancelled = true;
        };
    }, [listingId, listing, loadingListing, isAdmin, isSafariCategory, isTourCategory, isExperienceCategory, isTransferCategory]);

    // Fetch room blocks
    useEffect(() => {
        if (!listingId || !roomTypeId) return;
        let cancelled = false;

        async function loadBlocks() {
            try {
                const prefix = isAdmin ? `/admin/stays` : `/vendor/stays`;
                const res = await apiFetch<StayRoomBlockListResponse>(
                    `${prefix}/${listingId}/blocks?roomTypeId=${roomTypeId}`,
                ).catch(() => listStayRoomBlocks(listingId, { roomTypeId }));
                if (cancelled) return;
                setRoomBlocks(res.blocks || []);
            } catch (err: any) {
                if (!cancelled) console.error("Error loading room blocks:", err);
            }
        }

        void loadBlocks();
        return () => {
            cancelled = true;
        };
    }, [listingId, roomTypeId, monthDate, isAdmin]);

    // Fetch calendar
    useEffect(() => {
        if (!listingId || !roomTypeId) {
            setCalendarEntries([]);
            setLoadingCalendar(false);
            return;
        }

        let cancelled = false;
        async function loadCalendar() {
            setLoadingCalendar(true);
            try {
                const startStr = formatIsoDate(startOfMonth(monthDate));
                const endStr = formatIsoDate(endOfMonth(monthDate));
                const prefix = isAdmin ? `/admin/stays` : `/vendor/stays`;
                const res = await apiFetch<StayCalendarResponse>(
                    `${prefix}/${listingId}/calendar?startDate=${startStr}&endDate=${endStr}&roomTypeId=${roomTypeId}`,
                ).catch(() => getStayCalendar(listingId, startStr, endStr, roomTypeId));
                if (cancelled) return;
                setCalendarEntries(res.entries || []);
            } catch (err: any) {
                if (!cancelled) setError(err?.message || "Unable to load calendar entries.");
            } finally {
                if (!cancelled) setLoadingCalendar(false);
            }
        }

        void loadCalendar();
        return () => {
            cancelled = true;
        };
    }, [listingId, roomTypeId, monthDate, isAdmin]);

    const roomType = useMemo(
        () => inventory?.roomTypes.find((r) => r.id === roomTypeId) ?? null,
        [inventory, roomTypeId],
    );

    const roomUnitsForType = useMemo(() => {
        if (!inventory) return [];
        if (!roomTypeId || roomTypeId === "all") return inventory.roomUnits || [];
        const matched = (inventory.roomUnits || []).filter(
            (unit: any) =>
                (unit.roomTypeId || unit.room_type_id) === roomTypeId ||
                roomType?.roomUnits?.some((r: any) => r.id === unit.id),
        );
        return matched.length > 0 ? matched : (roomType?.roomUnits || inventory.roomUnits || []);
    }, [inventory, roomType, roomTypeId]);

    const entryByDate = useMemo(() => {
        const map = new Map<string, StayCalendarEntry>();
        for (const entry of calendarEntries) {
            map.set(entry.date, entry);
        }
        return map;
    }, [calendarEntries]);

    const selectedEntry = selectedDate ? entryByDate.get(selectedDate) ?? null : null;

    // Booking Metric Counts
    const bookingCounts = useMemo(() => {
        let pending = 0;
        let confirmed = 0;
        let rejected = 0;
        for (const b of bookings) {
            const st = String(b.status || "").toUpperCase();
            if (st === "PENDING" || st === "NEW_REQUEST" || st === "SUBMITTED") pending += 1;
            else if (st === "CONFIRMED" || st === "APPROVED" || st === "COMPLETED") confirmed += 1;
            else if (st === "REJECTED" || st === "CANCELLED") rejected += 1;
        }
        return { pending, confirmed, rejected, total: bookings.length };
    }, [bookings]);

    // Filtered Bookings List
    const filteredBookings = useMemo(() => {
        if (statusFilter === "ALL") return bookings;
        return bookings.filter((b) => {
            const st = String(b.status || "").toUpperCase();
            if (statusFilter === "PENDING") return st === "PENDING" || st === "NEW_REQUEST" || st === "SUBMITTED";
            if (statusFilter === "CONFIRMED") return st === "CONFIRMED" || st === "APPROVED" || st === "COMPLETED";
            if (statusFilter === "REJECTED") return st === "REJECTED" || st === "CANCELLED";
            return true;
        });
    }, [bookings, statusFilter]);

    async function handleBlockSubmit(payload: { roomUnitIds?: string[]; roomUnitId?: string; startDate: string; endDate: string; reason: string; blockType: string }) {
        if (!listingId) return;
        setSubmittingBlock(true);
        try {
            const requestedIds = Array.isArray(payload.roomUnitIds) && payload.roomUnitIds.length > 0
                ? payload.roomUnitIds
                : payload.roomUnitId
                    ? [payload.roomUnitId]
                    : [roomUnitsForType[0]?.id || inventory?.roomUnits[0]?.id].filter(Boolean) as string[];

            const inclusiveEnd = payload.endDate < payload.startDate ? payload.startDate : payload.endDate;
            const exclusiveEndDate = addDays(inclusiveEnd, 1);

            const prefix = isAdmin ? `/admin/stays` : `/vendor/stays`;
            await Promise.all(
                requestedIds.map((unitId) => {
                    const cleanPayload: any = {
                        startDate: payload.startDate,
                        endDate: exclusiveEndDate,
                        reason: payload.reason,
                        blockType: payload.blockType,
                    };
                    if (unitId && unitId.length > 20) {
                        cleanPayload.roomUnitId = unitId;
                    }
                    return apiFetch(`${prefix}/${listingId}/blocks`, {
                        method: "POST",
                        body: JSON.stringify(cleanPayload),
                    }).catch(() => createRoomBlock(listingId, cleanPayload));
                }),
            );

            // Reload calendar & blocks
            const startStr = formatIsoDate(startOfMonth(monthDate));
            const endStr = formatIsoDate(endOfMonth(monthDate));
            const [resCal, resBlocks] = await Promise.all([
                getStayCalendar(listingId, startStr, endStr, roomTypeId),
                listStayRoomBlocks(listingId, { roomTypeId }),
            ]);
            setCalendarEntries(resCal.entries || []);
            setRoomBlocks(resBlocks.blocks || []);
            setShowBlockModal(false);
        } catch (err: any) {
            setError(err?.message || "Failed to create date blackout block.");
        } finally {
            setSubmittingBlock(false);
        }
    }

    async function handleReleaseBlock(blockId: string) {
        if (!listingId || !roomTypeId) return;
        try {
            const prefix = isAdmin ? `/admin/stays` : `/vendor/stays`;
            await apiFetch(`${prefix}/${listingId}/blocks/${blockId}`, { method: "DELETE" }).catch(() =>
                releaseRoomBlock(listingId, blockId),
            );
            const startStr = formatIsoDate(startOfMonth(monthDate));
            const endStr = formatIsoDate(endOfMonth(monthDate));
            const [resCal, resBlocks] = await Promise.all([
                getStayCalendar(listingId, startStr, endStr, roomTypeId),
                listStayRoomBlocks(listingId, { roomTypeId }),
            ]);
            setCalendarEntries(resCal.entries || []);
            setRoomBlocks(resBlocks.blocks || []);
        } catch (err: any) {
            setError(err?.message || "Failed to release room block.");
        }
    }

    if (isSafariCategory) {
        return <SafariListingManager listing={listing} listingId={listingId} isAdmin={isAdmin} navigate={navigate} />;
    }

    // Tour / Experience / Transfer listings use the generic listing blocks API,
    // NOT the stay inventory endpoints. Route them to TourListingManager.
    if (isTourCategory || isExperienceCategory || isTransferCategory) {
        return <TourListingManager listing={listing} listingId={listingId} isAdmin={isAdmin} navigate={navigate} />;
    }

    if (loadingListing && !inventory) {
        return (
            <div className="p-6">
                <DashboardSkeleton />
            </div>
        );
    }

    const monthLabel = monthDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const listingName = listing?.name || listing?.title || listing?.hotelDetail?.propertyName || (inventory ? "Stay Accommodation" : "Stay Listing");
    const listingLocation = listing?.address || listing?.city || listing?.destination?.name || "Sri Lanka";

    return (
        <div className="p-6 space-y-6">
            {/* Header & Navigation */}
            <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                    <button
                        onClick={() => navigate("/listings")}
                        className="inline-flex items-center gap-1.5 text-[12px] mb-2 hover:underline"
                        style={{ color: "var(--text-secondary)" }}
                    >
                        <ArrowLeft size={14} /> Back to All Listings
                    </button>
                    <div className="flex items-center gap-3">
                        <h1 className="text-[22px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                            {listingName}
                        </h1>
                        <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider"
                            style={{ background: "rgba(34,197,94,0.12)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.25)" }}
                        >
                            {listing?.status || "Active"}
                        </span>
                    </div>
                    <p className="text-[12px] flex items-center gap-1.5 mt-1" style={{ color: "var(--text-secondary)" }}>
                        <MapPin size={13} style={{ color: "var(--accent-navy-light)" }} /> {listingLocation}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => navigate(isExperienceCategory ? `/listings?category=experience&edit=${listingId}` : isSafariCategory ? `/listings?category=safari&edit=${listingId}` : isTourCategory ? `/listings?category=tour&edit=${listingId}` : `/listings/${listingId}/edit`)}
                        className="px-4 py-2 rounded-lg text-[13px] flex items-center gap-2"
                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                    >
                        <Edit3 size={14} /> Edit Listing
                    </button>
                    <a
                        href={listingId ? customerListingUrl(listingId) : customerBrowseUrl()}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 rounded-lg text-[13px] flex items-center gap-2"
                        style={{ background: "var(--active-overlay)", border: "1px solid var(--border-accent)", color: "var(--accent-navy-light)", fontWeight: 600 }}
                    >
                        <ExternalLink size={14} /> View Client Page
                    </a>
                </div>
            </div>

            {error && !inventory && (
                <div
                    className="rounded-xl px-4 py-3 text-[13px] flex items-center gap-2"
                    style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", color: "#f87171" }}
                >
                    <AlertCircle size={15} /> {error}
                </div>
            )}

            {/* Top Booking Metric Filter Cards */}
            <div>
                <h2 className="text-[14px] mb-3 font-semibold" style={{ color: "var(--text-primary)" }}>
                    Booking Status Filters & Overview
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* All Bookings */}
                    <button
                        onClick={() => setStatusFilter("ALL")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "ALL" ? "var(--active-overlay)" : "var(--bg-panel)",
                            border: statusFilter === "ALL" ? "2px solid var(--accent-navy)" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>Total Bookings</span>
                            <Filter size={16} style={{ color: "var(--accent-navy-light)" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "var(--text-primary)" }}>{bookingCounts.total}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>All reservations for this stay</p>
                    </button>

                    {/* Pending Requests */}
                    <button
                        onClick={() => setStatusFilter("PENDING")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "PENDING" ? "rgba(245,158,11,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "PENDING" ? "2px solid #f59e0b" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#fbbf24" }}>Pending Requests</span>
                            <Clock size={16} style={{ color: "#f59e0b" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#fbbf24" }}>{bookingCounts.pending}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Awaiting approval/payment</p>
                    </button>

                    {/* Confirmed / Approved */}
                    <button
                        onClick={() => setStatusFilter("CONFIRMED")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "CONFIRMED" ? "rgba(34,197,94,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "CONFIRMED" ? "2px solid #22c55e" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#4ade80" }}>Confirmed Bookings</span>
                            <CheckCircle2 size={16} style={{ color: "#22c55e" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#4ade80" }}>{bookingCounts.confirmed}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Approved & active guests</p>
                    </button>

                    {/* Rejected / Cancelled */}
                    <button
                        onClick={() => setStatusFilter("REJECTED")}
                        className="text-left p-4 rounded-xl transition-all"
                        style={{
                            background: statusFilter === "REJECTED" ? "rgba(239,68,68,0.1)" : "var(--bg-panel)",
                            border: statusFilter === "REJECTED" ? "2px solid #ef4444" : "1px solid var(--border-light)",
                            boxShadow: "var(--shadow-sm)",
                        }}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-medium" style={{ color: "#f87171" }}>Rejected / Cancelled</span>
                            <XCircle size={16} style={{ color: "#ef4444" }} />
                        </div>
                        <div className="text-[24px] font-bold" style={{ color: "#f87171" }}>{bookingCounts.rejected}</div>
                        <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>Declined or cancelled</p>
                    </button>
                </div>
            </div>

            {/* Availability Calendar & Blackout Section */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6">
                {/* Calendar Panel */}
                <div
                    className="rounded-xl overflow-hidden"
                    style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
                >
                    <div className="px-5 py-4 flex items-center justify-between flex-wrap gap-3" style={{ borderBottom: "1px solid var(--border-light)" }}>
                        <div className="flex items-center gap-3">
                            <CalendarDays size={18} style={{ color: "var(--accent-navy)" }} />
                            <div>
                                <h2 className="text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
                                    Availability & Nightly Inventory
                                </h2>
                                <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                    {monthLabel} • {roomType?.name || "All Room Types"}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 flex-wrap">
                            <select
                                value={roomTypeId}
                                onChange={(e) => setRoomTypeId(e.target.value)}
                                className="px-3 py-1.5 rounded-lg text-[12px]"
                                style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                            >
                                {(inventory?.roomTypes ?? []).map((rt) => (
                                    <option key={rt.id} value={rt.id}>
                                        {rt.name} ({rt.totalUnits || rt.roomUnits?.length || 0} Units)
                                    </option>
                                ))}
                            </select>
                            <button
                                onClick={() => setShowBlockModal(true)}
                                className="px-3.5 py-1.5 rounded-lg text-[12px] flex items-center gap-1.5 font-semibold"
                                style={{ background: "var(--accent-navy)", color: "white", boxShadow: "0 0 10px var(--border-accent)" }}
                            >
                                <Lock size={13} /> Stop Date / Block Room
                            </button>
                        </div>
                    </div>

                    <div className="p-5">
                        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                                <h3 className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>{monthLabel}</h3>
                                {/* Fast Forward Testing Month/Date Picker */}
                                <div className="flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}>
                                    <FastForward size={12} style={{ color: "var(--accent-navy-light)" }} />
                                    <input
                                        type="month"
                                        value={formatIsoMonth(monthDate)}
                                        onChange={(e) => {
                                            if (e.target.value) {
                                                const [y, m] = e.target.value.split("-").map(Number);
                                                setMonthDate(new Date(y, m - 1, 1));
                                            }
                                        }}
                                        className="bg-transparent text-[11px] outline-none cursor-pointer"
                                        style={{ color: "var(--text-primary)" }}
                                        title="Fast-forward test date"
                                    />
                                </div>
                            </div>
                            <div className="flex gap-1.5">
                                <button
                                    onClick={() => setMonthDate((curr) => new Date(curr.getFullYear(), curr.getMonth() - 1, 1))}
                                    className="w-8 h-8 rounded-lg flex items-center justify-center"
                                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                                >
                                    <ChevronLeft size={15} style={{ color: "var(--text-secondary)" }} />
                                </button>
                                <button
                                    onClick={() => setMonthDate(new Date())}
                                    className="px-3 py-1 rounded-lg text-[11px] font-semibold"
                                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                                >
                                    Today
                                </button>
                                <button
                                    onClick={() => setMonthDate((curr) => new Date(curr.getFullYear(), curr.getMonth() + 1, 1))}
                                    className="w-8 h-8 rounded-lg flex items-center justify-center"
                                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                                >
                                    <ChevronRight size={15} style={{ color: "var(--text-secondary)" }} />
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-semibold" style={{ color: "var(--text-tertiary)" }}>
                            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                                <div key={d}>{d}</div>
                            ))}
                        </div>

                        {loadingCalendar ? (
                            <DashboardSkeleton />
                        ) : (
                            <div className="grid grid-cols-7 gap-2">
                                {getMonthDays(monthDate).map((dateVal, idx) => {
                                    if (!dateVal) return <div key={`empty-${idx}`} className="aspect-square" />;

                                    const iso = formatIsoDate(dateVal);
                                    const entry = entryByDate.get(iso);
                                    const status = entry ? statusFromEntry(entry) : "available";
                                    const style = STATUS_STYLES[status];
                                    const isSelected = selectedDate === iso;
                                    const isToday = iso === formatIsoDate(new Date());

                                    return (
                                        <button
                                            key={iso}
                                            onClick={() => setSelectedDate(iso)}
                                            className="aspect-square rounded-xl p-2 text-left flex flex-col justify-between transition-all relative overflow-hidden"
                                            style={{
                                                background: style.bg,
                                                border: isSelected
                                                    ? "2px solid var(--accent-navy)"
                                                    : isToday
                                                    ? "1px solid var(--accent-navy-light)"
                                                    : `1px solid ${style.border}`,
                                                boxShadow: isSelected
                                                    ? "0 0 0 2px var(--accent-navy-subtle)"
                                                    : isToday
                                                    ? "0 0 0 1px var(--accent-navy-light)"
                                                    : "none",
                                            }}
                                        >
                                            <div className="flex items-center justify-between gap-1">
                                                <span className="text-[12px] font-bold" style={{ color: "var(--text-primary)" }}>
                                                    {dateVal.getDate()}
                                                </span>
                                                <div className="flex items-center gap-1">
                                                    {isToday && (
                                                        <span
                                                            className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase leading-none"
                                                            style={{ background: "var(--accent-navy)", color: "#ffffff" }}
                                                        >
                                                            Today
                                                        </span>
                                                    )}
                                                    {status === "blocked" && <Lock size={10} style={{ color: "#94a3b8" }} />}
                                                    {status === "sold-out" && <XCircle size={10} style={{ color: "#f87171" }} />}
                                                </div>
                                            </div>

                                            <div>
                                                <div className="text-[11px] font-bold" style={{ color: style.text }}>
                                                    {entry ? `${entry.availableUnits}/${entry.totalUnits} Left` : "—"}
                                                </div>
                                                <div className="text-[9px] truncate opacity-80" style={{ color: style.text }}>
                                                    {roomType?.name ? `${roomType.name.slice(0, 10)}...` : style.badge}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* Legend */}
                        <div className="flex items-center gap-4 flex-wrap mt-5 pt-4" style={{ borderTop: "1px solid var(--border-light)" }}>
                            {(Object.entries(STATUS_STYLES) as [CellStatus, typeof STATUS_STYLES.available][]).map(([k, s]) => (
                                <div key={k} className="flex items-center gap-1.5">
                                    <div className="w-3.5 h-3.5 rounded" style={{ background: s.bg, border: `1px solid ${s.border}` }} />
                                    <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>{s.badge}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Day Details Drawer */}
                <div
                    className="rounded-xl overflow-hidden"
                    style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
                >
                    <div className="px-5 py-4" style={{ borderBottom: "1px solid var(--border-light)" }}>
                        <h2 className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                            {selectedDate ? `Day Details: ${formatDisplayDate(selectedDate)}` : "Select a Date"}
                        </h2>
                    </div>

                    <div className="p-5 space-y-4">
                        {selectedDate ? (
                            <>
                                <div className="p-3 rounded-lg" style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}>
                                    <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Selected Room Type</p>
                                    <p className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>{roomType?.name || "All Rooms"}</p>
                                </div>

                                {selectedEntry ? (
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div className="p-2.5 rounded-lg text-center" style={{ background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.2)" }}>
                                            <div className="text-[10px]" style={{ color: "#4ade80" }}>Available</div>
                                            <div className="text-[18px] font-bold" style={{ color: "#4ade80" }}>{selectedEntry.availableUnits}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg text-center" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)" }}>
                                            <div className="text-[10px]" style={{ color: "#f87171" }}>Booked</div>
                                            <div className="text-[18px] font-bold" style={{ color: "#f87171" }}>{selectedEntry.bookedUnits}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg text-center" style={{ background: "rgba(100,116,139,0.1)", border: "1px solid rgba(100,116,139,0.2)" }}>
                                            <div className="text-[10px]" style={{ color: "#94a3b8" }}>Blocked</div>
                                            <div className="text-[18px] font-bold" style={{ color: "#94a3b8" }}>{selectedEntry.blockedUnits}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg text-center" style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}>
                                            <div className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>Total Capacity</div>
                                            <div className="text-[18px] font-bold" style={{ color: "var(--text-primary)" }}>{selectedEntry.totalUnits}</div>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>No entry recorded for this date.</p>
                                )}

                                {/* Room-wise Units Status List for Selected Date */}
                                <div className="space-y-2 pt-1">
                                    <h3 className="text-[12px] font-bold" style={{ color: "var(--text-primary)" }}>Room Units Status ({roomUnitsForType.length})</h3>
                                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                                        {roomUnitsForType.map((unit) => {
                                            const selectedDateExclusive = addDays(selectedDate, 1);
                                            const unitStatus = String(unit.status || "").trim().toLowerCase();
                                            const isBlocked =
                                                unitStatus === "blocked" ||
                                                unitStatus === "maintenance" ||
                                                unitStatus === "inactive" ||
                                                roomBlocks.some(
                                                    (b) =>
                                                        (!b.status || String(b.status).toLowerCase() === "active") &&
                                                        b.roomUnitId === unit.id &&
                                                        b.startDate <= selectedDate &&
                                                        b.endDate > selectedDate,
                                                );
                                            const isBooked = bookings.some((b) => {
                                                const st = String(b.status || "").trim().toLowerCase();
                                                if (st === "cancelled" || st === "rejected") return false;
                                                if (!Array.isArray(b.rooms)) return false;
                                                return b.rooms.some((r: any) => {
                                                    const rUnitId = r.roomUnitId ?? r.room_unit_id;
                                                    if (rUnitId !== unit.id) return false;
                                                    const rIn = r.checkInDate ?? r.check_in_date ?? b.checkInDate ?? b.check_in_date;
                                                    const rOut = r.checkOutDate ?? r.check_out_date ?? b.checkOutDate ?? b.check_out_date;
                                                    if (!rIn || !rOut) return false;
                                                    return datesOverlap(rIn, rOut, selectedDate, selectedDateExclusive);
                                                });
                                            });
                                            return (
                                                <div
                                                    key={unit.id}
                                                    className="flex items-center justify-between p-2 rounded text-[11px]"
                                                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                                                >
                                                    <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                                                        Room #{unit.roomNumber} {unit.roomName ? `(${unit.roomName})` : ""}
                                                    </span>
                                                    {isBlocked ? (
                                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-700 text-slate-300">BLOCKED</span>
                                                    ) : isBooked ? (
                                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/10 text-red-400">BOOKED</span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400">UNBOOKED</span>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Active Blackout Blocks on this date */}
                                <div className="space-y-2 pt-2">
                                    <h3 className="text-[12px] font-bold" style={{ color: "var(--text-primary)" }}>Active Manual Blackouts</h3>
                                    {roomBlocks.filter((b) => (!b.status || String(b.status).toLowerCase() === "active") && b.startDate <= selectedDate && b.endDate > selectedDate).length === 0 ? (
                                        <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>No manual room blocks active on this date.</p>
                                    ) : (
                                        roomBlocks
                                            .filter((b) => (!b.status || String(b.status).toLowerCase() === "active") && b.startDate <= selectedDate && b.endDate > selectedDate)
                                            .map((block) => {
                                                const inclusiveEnd = exclusiveEndDateToInclusive(block.endDate);
                                                return (
                                                <div
                                                    key={block.id}
                                                    className="p-3 rounded-lg space-y-1"
                                                    style={{ background: "rgba(100,116,139,0.1)", border: "1px solid rgba(100,116,139,0.25)" }}
                                                >
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[11px] font-bold" style={{ color: "#94a3b8" }}>
                                                            {block.blockType.toUpperCase()} BLOCK
                                                        </span>
                                                        <button
                                                            onClick={() => handleReleaseBlock(block.id)}
                                                            className="text-[10px] px-2 py-0.5 rounded text-rose-400 border border-rose-500/30 hover:bg-rose-500/10"
                                                        >
                                                            Release
                                                        </button>
                                                    </div>
                                                    <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                                                        {inclusiveEnd <= block.startDate ? block.startDate : `${block.startDate} → ${inclusiveEnd}`}
                                                    </p>
                                                    {block.reason && (
                                                        <p className="text-[11px] italic" style={{ color: "var(--text-tertiary)" }}>
                                                            Note: "{block.reason}"
                                                        </p>
                                                    )}
                                                </div>
                                                );
                                            })
                                    )}
                                </div>

                                <button
                                    onClick={() => setShowBlockModal(true)}
                                    className="w-full py-2.5 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-2"
                                    style={{ background: "var(--active-overlay)", border: "1px solid var(--border-accent)", color: "var(--accent-navy-light)" }}
                                >
                                    <Lock size={13} /> Block Selected Date Range
                                </button>
                            </>
                        ) : (
                            <div className="py-12 text-center text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                                Click any date on the calendar to view detailed availability and active blackout notes.
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Bookings List Table (Filtered by Status) */}
            <div
                className="rounded-xl overflow-hidden"
                style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-md)" }}
            >
                <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border-light)" }}>
                    <div>
                        <h2 className="text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
                            Listing Bookings ({filteredBookings.length})
                        </h2>
                        <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                            Filter status: <span className="font-bold text-[#60a5fa]">{statusFilter}</span>
                        </p>
                    </div>
                </div>

                {filteredBookings.length === 0 ? (
                    <div className="p-8 text-center text-[13px]" style={{ color: "var(--text-tertiary)" }}>
                        No bookings found matching filter <span className="font-bold">{statusFilter}</span>.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b text-[11px] uppercase tracking-wider" style={{ borderColor: "var(--border-light)", color: "var(--text-tertiary)" }}>
                                    <th className="p-3.5 pl-5">Booking Ref</th>
                                    <th className="p-3.5">Guest</th>
                                    <th className="p-3.5">Dates</th>
                                    <th className="p-3.5">Rooms</th>
                                    <th className="p-3.5">Status</th>
                                    <th className="p-3.5 pr-5">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y text-[13px]" style={{ borderColor: "var(--border-light)" }}>
                                {filteredBookings.map((booking) => {
                                    const st = String(booking.status || "").toUpperCase();
                                    const isPending = st === "PENDING" || st === "SUBMITTED" || st === "NEW_REQUEST";
                                    const isConfirmed = st === "CONFIRMED" || st === "APPROVED" || st === "COMPLETED";
                                    const checkIn = booking.checkInDate || booking.check_in_date || booking.travel_date || booking.date || "—";
                                    const checkOut = booking.checkOutDate || booking.check_out_date || checkIn;
                                    const guestName = booking.guestName || booking.guest_name || "Guest";
                                    const guestEmail = booking.guestEmail || booking.guest_email || booking.email || "No email";
                                    const roomCount = Array.isArray(booking.rooms) && booking.rooms.length > 0 ? booking.rooms.length : 1;

                                    return (
                                        <tr key={booking.id} className="hover:bg-white/5 transition-colors">
                                            <td className="p-3.5 pl-5 font-mono text-[12px]" style={{ color: "var(--accent-navy-light)" }}>
                                                {String(booking.id || "").slice(0, 8)}...
                                            </td>
                                            <td className="p-3.5 font-medium" style={{ color: "var(--text-primary)" }}>
                                                {guestName}
                                                <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>{guestEmail}</div>
                                            </td>
                                            <td className="p-3.5" style={{ color: "var(--text-secondary)" }}>
                                                {checkIn} → {checkOut}
                                            </td>
                                            <td className="p-3.5" style={{ color: "var(--text-secondary)" }}>
                                                {roomCount} Room(s)
                                            </td>
                                            <td className="p-3.5">
                                                <span
                                                    className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider"
                                                    style={{
                                                        background: isConfirmed ? "rgba(34,197,94,0.12)" : isPending ? "rgba(245,158,11,0.12)" : "rgba(239,68,68,0.12)",
                                                        color: isConfirmed ? "#4ade80" : isPending ? "#fbbf24" : "#f87171",
                                                        border: `1px solid ${isConfirmed ? "rgba(34,197,94,0.3)" : isPending ? "rgba(245,158,11,0.3)" : "rgba(239,68,68,0.3)"}`,
                                                    }}
                                                >
                                                    {st}
                                                </span>
                                            </td>
                                            <td className="p-3.5 pr-5">
                                                <button
                                                    onClick={() => navigate(`/bookings`)}
                                                    className="text-[11px] text-blue-400 hover:underline flex items-center gap-1"
                                                >
                                                    View Details
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Block Modal */}
            {showBlockModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(15,23,42,0.65)" }}>
                    <div
                        className="w-full max-w-md rounded-2xl p-6"
                        style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-lg)" }}
                    >
                        <div className="flex items-center justify-between mb-5">
                            <div>
                                <h3 className="text-[16px] font-bold" style={{ color: "var(--text-primary)" }}>
                                    Stop Date / Create Room Blackout
                                </h3>
                                <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                                    Prevent client-side bookings for selected date range.
                                </p>
                            </div>
                            <button onClick={() => setShowBlockModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "var(--input-background)" }}>
                                <X size={14} style={{ color: "var(--text-secondary)" }} />
                            </button>
                        </div>

                        <BlockForm
                            roomUnits={roomUnitsForType}
                            initialDate={selectedDate || formatIsoDate(new Date())}
                            submitting={submittingBlock}
                            onSubmit={handleBlockSubmit}
                            onClose={() => setShowBlockModal(false)}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}

function BlockForm({
    roomUnits,
    initialDate,
    submitting,
    onSubmit,
    onClose,
}: {
    roomUnits: StayRoomUnit[];
    initialDate: string;
    submitting: boolean;
    onSubmit: (payload: { roomUnitIds: string[]; startDate: string; endDate: string; reason: string; blockType: string }) => void;
    onClose: () => void;
}) {
    const [roomUnitIds, setRoomUnitIds] = useState<string[]>(roomUnits.length > 0 ? [roomUnits[0].id] : []);
    const [startDate, setStartDate] = useState(initialDate);
    const [endDate, setEndDate] = useState(initialDate);
    const [reason, setReason] = useState("");
    const [blockType, setBlockType] = useState("manual");

    return (
        <div className="space-y-4">
            <div>
                <label className="text-[12px] block mb-1.5 font-medium" style={{ color: "var(--text-secondary)" }}>
                    Room Units
                </label>
                <div className="max-h-40 overflow-y-auto space-y-2 p-3 rounded-lg" style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}>
                    {roomUnits.length === 0 ? (
                        <p className="text-[11px]" style={{ color: "#f87171" }}>No room units available.</p>
                    ) : (
                        roomUnits.map((u) => (
                            <label key={u.id} className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={roomUnitIds.includes(u.id)}
                                    onChange={(e) => {
                                        if (e.target.checked) {
                                            setRoomUnitIds((prev) => [...prev, u.id]);
                                        } else {
                                            setRoomUnitIds((prev) => prev.filter((id) => id !== u.id));
                                        }
                                    }}
                                    className="rounded text-blue-600 shadow-sm focus:border-blue-300 focus:ring focus:ring-blue-200 focus:ring-opacity-50"
                                />
                                <span className="text-[13px]" style={{ color: "var(--text-primary)" }}>
                                    Room #{u.roomNumber} {u.roomName ? `(${u.roomName})` : ""}
                                </span>
                            </label>
                        ))
                    )}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className="text-[12px] block mb-1.5 font-medium" style={{ color: "var(--text-secondary)" }}>
                        Start Date
                    </label>
                    <input
                        type="date"
                        value={startDate}
                        onChange={(e) => {
                            const newStart = e.target.value;
                            setStartDate(newStart);
                            if (endDate < newStart) setEndDate(newStart);
                        }}
                        className="w-full px-3 py-2 rounded-lg text-[13px]"
                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                    />
                </div>
                <div>
                    <label className="text-[12px] block mb-1.5 font-medium" style={{ color: "var(--text-secondary)" }}>
                        End Date
                    </label>
                    <input
                        type="date"
                        value={endDate}
                        min={startDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg text-[13px]"
                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                    />
                </div>
            </div>

            <div>
                <label className="text-[12px] block mb-1.5 font-medium" style={{ color: "var(--text-secondary)" }}>
                    Block Reason / Type
                </label>
                <select
                    value={blockType}
                    onChange={(e) => setBlockType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[13px]"
                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                >
                    <option value="manual">Manual Blackout</option>
                    <option value="maintenance">Maintenance & Repairs</option>
                    <option value="offline_booking">Offline / Direct Booking</option>
                </select>
            </div>

            <div>
                <label className="text-[12px] block mb-1.5 font-medium" style={{ color: "var(--text-secondary)" }}>
                    Reference Note / Internal Note
                </label>
                <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    placeholder="Enter reason for blocking these dates (e.g. Maintenance, Direct Phone Booking)..."
                    className="w-full px-3 py-2 rounded-lg text-[13px] outline-none"
                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
                />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
                <button
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-[13px]"
                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                >
                    Cancel
                </button>
                <button
                    disabled={submitting || !startDate || !endDate || roomUnitIds.length === 0}
                    onClick={() => {
                        const inclusiveEnd = endDate < startDate ? startDate : endDate;
                        onSubmit({ roomUnitIds, startDate, endDate: inclusiveEnd, reason, blockType });
                    }}
                    className="px-4 py-2 rounded-lg text-[13px] font-semibold text-white disabled:opacity-50"
                    style={{ background: "var(--accent-navy)" }}
                >
                    {submitting ? "Saving Blackout..." : "Stop Date & Save Block"}
                </button>
            </div>
        </div>
    );
}
