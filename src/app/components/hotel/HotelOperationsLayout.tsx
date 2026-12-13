import { useState, useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
  LayoutDashboard,
  Calendar,
  BedDouble,
  CalendarCheck,
  DollarSign,
  Building,
  ShieldCheck,
  Layers,
  PlusCircle,
  HeadphonesIcon,
  Building2,
  ExternalLink,
  RefreshCw,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Check,
  MapPin,
  Sparkles,
  ArrowLeft,
  ChevronRight,
  User as UserIcon,
  Hotel,
  Compass,
  Wallet,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { StayHotelProvider, useStayHotel } from "./StayHotelContext";
import { customerListingUrl } from "../../lib/customerSite";
import { apiFetch } from "../api/apiClient";

type SwitcherCategory = "Stay" | "Safari" | "Experience";

interface SwitcherListingItem {
  id: string;
  listingId?: string;
  category: SwitcherCategory;
  title: string;
  subtitle: string;
  status: string;
}

const OPERATIONS_NAV = [
  { to: "/hotel/dashboard", icon: LayoutDashboard, label: "Dashboard", hint: "Operational KPIs & arrivals" },
  { to: "/hotel/availability", icon: Calendar, label: "Availability Calendar", hint: "Room calendar & blackout dates" },
  { to: "/hotel/rooms", icon: BedDouble, label: "Room Inventory", hint: "Room types, units & capacity" },
  { to: "/hotel/reservations", icon: CalendarCheck, label: "Reservations", hint: "Guest bookings & rosters" },
  { to: "/hotel/finance", icon: Wallet, label: "Finance & Payouts", hint: "Balances, escrow & per-listing earnings" },
  { to: "/hotel/settings", icon: Building, label: "Property Profile", hint: "Amenities, geo coordinates & contact" },
  { to: "/hotel/policies", icon: ShieldCheck, label: "Policies & Rules", hint: "Check-in windows & cancellation terms" },
];

const LISTINGS_NAV = [
  { to: "/hotel/listings", icon: Layers, label: "All Listings" },
  { to: "/hotel/listings?create=new", icon: PlusCircle, label: "Create Listing" },
];

const MOBILE_BOTTOM_NAV = [
  { to: "/hotel/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/hotel/availability", icon: Calendar, label: "Calendar" },
  { to: "/hotel/rooms", icon: BedDouble, label: "Rooms" },
  { to: "/hotel/reservations", icon: CalendarCheck, label: "Bookings" },
];

function StayVendorLayoutInner() {
  const { properties, selectedProperty, selectedPropertyId, setSelectedPropertyId, refreshProperties, loading } =
    useStayHotel();
  const { user, effectiveUser, logout, viewAsVendor, toggleViewAsVendor } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [propertyDropdownOpen, setPropertyDropdownOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [otherListings, setOtherListings] = useState<SwitcherListingItem[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isAdmin = user?.role === "admin";
  const isSimulatingVendor = isAdmin && viewAsVendor;

  const loadOtherListings = async () => {
    try {
      const [safariRes, expRes] = await Promise.allSettled([
        apiFetch<any[]>("/admin/listings/safari"),
        apiFetch<any[]>("/admin/listings/experience"),
      ]);
      const items: SwitcherListingItem[] = [];
      if (safariRes.status === "fulfilled" && Array.isArray(safariRes.value)) {
        for (const s of safariRes.value) {
          if (!s?.id) continue;
          items.push({
            id: String(s.id),
            listingId: String(s.id),
            category: "Safari",
            title: s.title || "Untitled Safari",
            subtitle: s.safariDetail?.nationalPark || s.safari_detail?.national_park || s.destination?.name || "Safari",
            status: String(s.status || "DRAFT"),
          });
        }
      }
      if (expRes.status === "fulfilled" && Array.isArray(expRes.value)) {
        for (const e of expRes.value) {
          if (!e?.id) continue;
          items.push({
            id: String(e.id),
            listingId: String(e.id),
            category: "Experience",
            title: e.title || "Untitled Experience",
            subtitle: e.activityDetail?.meetingPoint || e.activity_detail?.meeting_point || e.destination?.name || "Experience",
            status: String(e.status || "DRAFT"),
          });
        }
      }
      setOtherListings(items);
    } catch {
      // Best-effort; stay properties still work independently.
    }
  };

  useEffect(() => {
    void loadOtherListings();
  }, [user?.id, viewAsVendor]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setPropertyDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileDrawerOpen(false);
    setPropertyDropdownOpen(false);
  }, [location.pathname, location.search]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshProperties(), loadOtherListings()]);
    } finally {
      setTimeout(() => setRefreshing(false), 600);
    }
  };

  const handleExitToAdmin = () => {
    if (viewAsVendor) {
      toggleViewAsVendor();
    }
    navigate("/dashboard");
  };

  const handleSignOut = () => {
    logout();
    navigate("/login");
  };

  const vendorInitials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "ST";

  const allSwitchableListings: SwitcherListingItem[] = [
    ...properties.map((prop) => ({
      id: prop.id,
      listingId: prop.listingId || prop.id,
      category: "Stay" as const,
      title: prop.name,
      subtitle: [prop.city, prop.district].filter(Boolean).join(", ") || prop.propertyType || "Stay",
      status: String(prop.status || "ACTIVE"),
    })),
    ...otherListings,
  ];

  const routeListingMatch = location.pathname.match(/^\/hotel\/listings\/([^/]+)\/(manage|edit)$/);
  const routeListingId = routeListingMatch?.[1] || null;
  const activeOtherListing = routeListingId
    ? otherListings.find((item) => item.id === routeListingId) || null
    : null;

  const activeSwitcherItem: SwitcherListingItem | null = activeOtherListing
    ? activeOtherListing
    : selectedProperty
      ? {
          id: selectedProperty.id,
          listingId: selectedProperty.listingId || selectedProperty.id,
          category: "Stay",
          title: selectedProperty.name,
          subtitle:
            [selectedProperty.city, selectedProperty.district].filter(Boolean).join(", ") ||
            selectedProperty.propertyType ||
            "Sri Lanka",
          status: String(selectedProperty.status || "Active Property"),
        }
      : otherListings[0] || null;

  const publicListingUrl = activeSwitcherItem?.listingId
    ? customerListingUrl(activeSwitcherItem.listingId)
    : null;

  const categoryBadgeStyle = (cat: SwitcherCategory) => {
    if (cat === "Safari") return { background: "rgba(16, 185, 129, 0.14)", color: "#34d399" };
    if (cat === "Experience") return { background: "rgba(245, 158, 11, 0.14)", color: "#fbbf24" };
    return { background: "rgba(59, 130, 246, 0.14)", color: "#60a5fa" };
  };

  const renderCategoryIcon = (cat: SwitcherCategory, size = 15) => {
    if (cat === "Safari") return <Compass size={size} />;
    if (cat === "Experience") return <Sparkles size={size} />;
    return <Building2 size={size} />;
  };

  const handleSelectSwitcherItem = (item: SwitcherListingItem) => {
    setPropertyDropdownOpen(false);
    if (item.category === "Stay") {
      setSelectedPropertyId(item.id);
      if (location.pathname.startsWith("/hotel/listings")) {
        navigate("/hotel/dashboard");
      }
    } else {
      navigate(`/hotel/listings/${item.id}/manage`);
    }
  };

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{
        background: "var(--bg-main)",
        color: "var(--text-primary)",
      }}
    >
      {/* ── Desktop Navigation Sidebar ── */}
      <aside
        className="hidden lg:flex flex-col w-64 shrink-0 overflow-y-auto border-r transition-all"
        style={{
          background: "var(--bg-sidebar)",
          borderColor: "var(--border-light)",
        }}
      >
        {/* Brand Area */}
        <div
          className="px-5 pt-6 pb-4 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border-light)" }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-md"
              style={{
                background: "linear-gradient(135deg, #1E3A8A, #3B82F6)",
                boxShadow: "0 0 16px rgba(59, 130, 246, 0.35)",
              }}
            >
              <Hotel size={18} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-[15px] leading-tight" style={{ color: "var(--text-primary)" }}>
                  Voyage
                </span>
                <span
                  className="text-[9px] font-bold px-1.5 py-0.5 rounded tracking-wider uppercase"
                  style={{
                    background: "var(--accent-navy-subtle)",
                    color: "var(--accent-navy-light)",
                    border: "1px solid var(--border-accent)",
                  }}
                >
                  STAY
                </span>
              </div>
              <p className="text-[10px] mt-0.5 leading-tight" style={{ color: "var(--text-tertiary)" }}>
                Hospitality & Operations
              </p>
            </div>
          </div>
        </div>

        {/* Selected Property Quick Card */}
        <div className="p-3 mx-3 my-3 rounded-xl border" style={{ background: "var(--bg-panel)", borderColor: "var(--border-light)" }}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 mb-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  {activeSwitcherItem?.status || "Active Listing"}
                </span>
              </div>
              <p className="text-[12px] font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                {activeSwitcherItem?.title || (loading ? "Loading..." : "No Listing Selected")}
              </p>
              <p className="text-[10px] truncate" style={{ color: "var(--text-tertiary)" }}>
                {activeSwitcherItem?.subtitle || "Sri Lanka"}
              </p>
            </div>
            <button
              onClick={() =>
                activeSwitcherItem && activeSwitcherItem.category !== "Stay"
                  ? navigate(`/hotel/listings/${activeSwitcherItem.id}/edit`)
                  : navigate("/hotel/settings")
              }
              title={activeSwitcherItem?.category === "Stay" ? "Edit Property Profile" : "Edit Listing"}
              className="p-1 rounded-lg hover:bg-white/5 transition-colors shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            >
              {renderCategoryIcon(activeSwitcherItem?.category || "Stay", 14)}
            </button>
          </div>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 px-3 space-y-4 overflow-y-auto">
          {/* Operations Links */}
          <div>
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: "var(--text-tertiary)" }}>
              Operations
            </p>
            <div className="space-y-0.5">
              {OPERATIONS_NAV.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
                      isActive
                        ? "bg-blue-600/15 text-blue-400 border border-blue-500/25 font-semibold"
                        : "hover:bg-white/[0.04]"
                    }`
                  }
                  style={({ isActive }) => ({
                    color: isActive ? "var(--accent-navy-light)" : "var(--text-secondary)",
                  })}
                >
                  {({ isActive }) => (
                    <>
                      <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} />
                      <span className="truncate">{label}</span>
                      {isActive && <ChevronRight size={12} className="ml-auto opacity-70" />}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>

          {/* Listings Links */}
          <div>
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: "var(--text-tertiary)" }}>
              Inventory & Listings
            </p>
            <div className="space-y-0.5">
              {LISTINGS_NAV.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
                      isActive
                        ? "bg-blue-600/15 text-blue-400 border border-blue-500/25 font-semibold"
                        : "hover:bg-white/[0.04]"
                    }`
                  }
                  style={({ isActive }) => ({
                    color: isActive ? "var(--accent-navy-light)" : "var(--text-secondary)",
                  })}
                >
                  {({ isActive }) => (
                    <>
                      <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} />
                      <span className="truncate">{label}</span>
                      {isActive && <ChevronRight size={12} className="ml-auto opacity-70" />}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        </div>

        {/* Admin Dev Mode Switcher */}
        {isAdmin && (
          <div className="p-3 mx-3 mb-2 rounded-xl border" style={{ background: "rgba(59, 130, 246, 0.08)", borderColor: "var(--border-accent)" }}>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400 flex items-center gap-1">
                <Sparkles size={11} /> Admin Mode
              </span>
              <button
                onClick={handleExitToAdmin}
                className="text-[10px] text-blue-400 hover:underline flex items-center gap-0.5"
              >
                Exit <ArrowLeft size={10} />
              </button>
            </div>
            <p className="text-[11px] leading-tight" style={{ color: "var(--text-secondary)" }}>
              Viewing hotel operations as Stay Vendor.
            </p>
          </div>
        )}

        {/* User Card & Sign Out */}
        <div className="p-3 border-t mt-auto" style={{ borderColor: "var(--border-light)" }}>
          <div className="flex items-center gap-3 px-2 py-1.5">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[11px] text-white shrink-0"
              style={{ background: "linear-gradient(135deg, #1E3A8A, #3B82F6)" }}
            >
              {vendorInitials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[12px] font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                {user?.name || "Stay Operator"}
              </p>
              <p className="text-[10px] truncate" style={{ color: "var(--text-tertiary)" }}>
                {user?.company || "Hotel Partner"}
              </p>
            </div>
            <button
              onClick={handleSignOut}
              title="Sign Out"
              className="p-1.5 rounded-lg hover:bg-red-500/10 text-slate-400 hover:text-red-400 transition-colors shrink-0"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main Area with Header and Outlet ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Operational Header */}
        <header
          className="sticky top-0 z-30 px-4 lg:px-6 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            background: "var(--bg-panel)",
            borderColor: "var(--border-light)",
          }}
        >
          {/* Left: Mobile Toggle & Global Property Switcher Pill */}
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile menu trigger */}
            <button
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-2 rounded-lg border hover:bg-white/5 transition-colors"
              style={{ borderColor: "var(--border-light)", color: "var(--text-primary)" }}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>

            {/* Global Property Switcher Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setPropertyDropdownOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-left transition-all hover:border-blue-500/40"
                style={{
                  background: "var(--bg-card)",
                  borderColor: propertyDropdownOpen ? "var(--border-accent)" : "var(--border-light)",
                  boxShadow: "var(--shadow-sm)",
                }}
              >
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: "var(--accent-navy-subtle)", color: "var(--accent-navy-light)" }}
                >
                  {renderCategoryIcon(activeSwitcherItem?.category || "Stay", 15)}
                </div>
                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-bold truncate max-w-[140px] sm:max-w-[220px]" style={{ color: "var(--text-primary)" }}>
                      {activeSwitcherItem?.title || (loading ? "Loading..." : "Select Listing")}
                    </span>
                    <span className="hidden sm:inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  </div>
                  <p className="text-[10px] truncate leading-tight" style={{ color: "var(--text-tertiary)" }}>
                    {activeSwitcherItem?.subtitle || "Listing Selector"}
                  </p>
                </div>
                <ChevronDown
                  size={14}
                  className={`transition-transform duration-200 shrink-0 ${propertyDropdownOpen ? "rotate-180" : ""}`}
                  style={{ color: "var(--text-tertiary)" }}
                />
              </button>

              {/* Listing Selector Dropdown Menu (Stays, Safaris & Experiences) */}
              {propertyDropdownOpen && (
                <div
                  className="absolute left-0 mt-2 w-80 rounded-xl border shadow-xl z-50 p-2 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                  style={{
                    background: "var(--bg-panel)",
                    borderColor: "var(--border-light)",
                    boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.4)",
                  }}
                >
                  <div className="px-3 py-2 border-b mb-1" style={{ borderColor: "var(--border-light)" }}>
                    <p className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Switch Listing ({allSwitchableListings.length})
                    </p>
                    <p className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                      Stays, Safaris &amp; Experiences
                    </p>
                  </div>

                  <div className="max-h-72 overflow-y-auto space-y-1">
                    {allSwitchableListings.map((item) => {
                      const isSelected =
                        item.category === "Stay"
                          ? !activeOtherListing && item.id === selectedPropertyId
                          : activeOtherListing?.id === item.id;
                      const statusUpper = item.status.toUpperCase();
                      const showStatusNote = statusUpper !== "APPROVED" && statusUpper !== "PUBLISHED" && statusUpper !== "ACTIVE";
                      return (
                        <button
                          key={`${item.category}-${item.id}`}
                          onClick={() => handleSelectSwitcherItem(item)}
                          className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left text-[12px] transition-all ${
                            isSelected
                              ? "bg-blue-600/15 border border-blue-500/20 text-blue-400 font-semibold"
                              : "hover:bg-white/[0.04]"
                          }`}
                          style={{
                            color: isSelected ? "var(--accent-navy-light)" : "var(--text-primary)",
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
                              style={categoryBadgeStyle(item.category)}
                            >
                              {renderCategoryIcon(item.category, 13)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate font-medium">{item.title}</p>
                                <span
                                  className="text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wide shrink-0"
                                  style={categoryBadgeStyle(item.category)}
                                >
                                  {item.category}
                                </span>
                              </div>
                              <p className="text-[10px] truncate" style={{ color: "var(--text-tertiary)" }}>
                                {item.subtitle}
                                {showStatusNote ? ` · ${item.status}` : ""}
                              </p>
                            </div>
                          </div>
                          {isSelected && <Check size={14} className="text-blue-400 shrink-0" />}
                        </button>
                      );
                    })}

                    {allSwitchableListings.length === 0 && !loading && (
                      <div className="p-3 text-center text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                        No listings found yet.
                      </div>
                    )}
                  </div>

                  <div className="border-t mt-1 pt-1" style={{ borderColor: "var(--border-light)" }}>
                    <button
                      onClick={() => {
                        setPropertyDropdownOpen(false);
                        navigate("/hotel/listings?create=new");
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[11px] font-semibold text-blue-400 hover:bg-blue-500/10 transition-colors"
                    >
                      <PlusCircle size={13} />
                      <span>Create New Listing</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Actions Suite */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Refresh Data */}
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              title="Refresh property data"
              className="p-2 rounded-xl border hover:bg-white/5 transition-all text-slate-400 hover:text-slate-200"
              style={{ borderColor: "var(--border-light)" }}
            >
              <RefreshCw size={15} className={refreshing ? "animate-spin text-blue-400" : ""} />
            </button>

            {/* Marketplace Client Preview Link */}
            {publicListingUrl && (
              <a
                href={publicListingUrl}
                target="_blank"
                rel="noreferrer"
                title="Preview public stay listing in marketplace"
                className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-medium transition-all hover:bg-white/5"
                style={{
                  borderColor: "var(--border-light)",
                  color: "var(--text-secondary)",
                }}
              >
                <span>Guest Preview</span>
                <ExternalLink size={12} />
              </a>
            )}

            {/* Admin return button */}
            {isAdmin && (
              <button
                onClick={handleExitToAdmin}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold transition-all hover:bg-blue-500/15"
                style={{
                  borderColor: "var(--border-accent)",
                  background: "var(--accent-navy-subtle)",
                  color: "var(--accent-navy-light)",
                }}
              >
                <span>Admin Console</span>
              </button>
            )}

            {/* User Avatar pill */}
            <div className="flex items-center gap-2 pl-1">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[11px] text-white shrink-0"
                style={{ background: "linear-gradient(135deg, #1E3A8A, #3B82F6)" }}
              >
                {vendorInitials}
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Page Content Outlet */}
        <main className="flex-1 overflow-y-auto pb-20 lg:pb-0" style={{ background: "var(--bg-main)" }}>
          <Outlet />
        </main>

        {/* ── Mobile Bottom Navigation Bar ── */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 border-t z-40 transition-all"
          style={{
            background: "var(--bg-panel)",
            borderColor: "var(--border-light)",
          }}
        >
          <div className="flex items-center justify-around py-1">
            {MOBILE_BOTTOM_NAV.map(({ to, icon: Icon, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center py-2 px-3 text-[10px] font-medium transition-all ${
                    isActive ? "text-blue-400 font-bold" : "text-slate-400 hover:text-slate-200"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={19} strokeWidth={isActive ? 2.3 : 1.8} />
                    <span className="mt-1">{label}</span>
                    {isActive && (
                      <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-blue-400 rounded-full" />
                    )}
                  </>
                )}
              </NavLink>
            ))}

            {/* More / Menu Button to open Drawer */}
            <button
              onClick={() => setMobileDrawerOpen(true)}
              className="flex flex-col items-center justify-center py-2 px-3 text-[10px] font-medium text-slate-400 hover:text-slate-200"
            >
              <Menu size={19} />
              <span className="mt-1">More</span>
            </button>
          </div>
        </nav>
      </div>

      {/* ── Mobile Slide-out Drawer ── */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileDrawerOpen(false)}
          />

          {/* Drawer content */}
          <div
            className="relative w-4/5 max-w-xs h-full flex flex-col p-4 shadow-2xl z-10 overflow-y-auto"
            style={{
              background: "var(--bg-sidebar)",
              borderColor: "var(--border-light)",
            }}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: "var(--border-light)" }}>
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white"
                  style={{ background: "linear-gradient(135deg, #1E3A8A, #3B82F6)" }}
                >
                  <Hotel size={16} />
                </div>
                <div>
                  <p className="font-bold text-sm leading-tight" style={{ color: "var(--text-primary)" }}>
                    Voyage Stay
                  </p>
                  <p className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                    Partner Portal
                  </p>
                </div>
              </div>
              <button
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1 rounded-lg hover:bg-white/5"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Property Summary */}
            <div className="my-3 p-3 rounded-xl border" style={{ background: "var(--bg-panel)", borderColor: "var(--border-light)" }}>
              <p className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wider mb-0.5">
                {selectedProperty?.status || "Active"}
              </p>
              <p className="text-[12px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
                {selectedProperty?.name || "No Property"}
              </p>
              <p className="text-[10px] truncate" style={{ color: "var(--text-tertiary)" }}>
                {[selectedProperty?.city, selectedProperty?.district].filter(Boolean).join(", ")}
              </p>
            </div>

            {/* Drawer Nav Items */}
            <div className="flex-1 space-y-4 py-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider mb-1 px-2" style={{ color: "var(--text-tertiary)" }}>
                  Operations
                </p>
                <div className="space-y-0.5">
                  {OPERATIONS_NAV.map(({ to, icon: Icon, label }) => (
                    <NavLink
                      key={to}
                      to={to}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
                          isActive
                            ? "bg-blue-600/15 text-blue-400 border border-blue-500/25 font-semibold"
                            : "hover:bg-white/[0.04]"
                        }`
                      }
                      style={({ isActive }) => ({
                        color: isActive ? "var(--accent-navy-light)" : "var(--text-secondary)",
                      })}
                    >
                      <Icon size={16} />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider mb-1 px-2" style={{ color: "var(--text-tertiary)" }}>
                  Listings
                </p>
                <div className="space-y-0.5">
                  {LISTINGS_NAV.map(({ to, icon: Icon, label }) => (
                    <NavLink
                      key={to}
                      to={to}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
                          isActive
                            ? "bg-blue-600/15 text-blue-400 border border-blue-500/25 font-semibold"
                            : "hover:bg-white/[0.04]"
                        }`
                      }
                      style={({ isActive }) => ({
                        color: isActive ? "var(--accent-navy-light)" : "var(--text-secondary)",
                      })}
                    >
                      <Icon size={16} />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>

              {isAdmin && (
                <div className="pt-2">
                  <button
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      navigate("/dashboard");
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-medium text-blue-400 bg-blue-500/10 border border-blue-500/20"
                  >
                    <ArrowLeft size={14} />
                    <span>Back to Admin Console</span>
                  </button>
                </div>
              )}
            </div>

            {/* Drawer Sign Out */}
            <div className="pt-3 border-t mt-auto" style={{ borderColor: "var(--border-light)" }}>
              <button
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-[13px] font-medium text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <LogOut size={16} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function HotelOperationsLayout() {
  return (
    <StayHotelProvider>
      <StayVendorLayoutInner />
    </StayHotelProvider>
  );
}
