import { isPreviewPath } from "../lib/previewPages";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { apiFetch } from "./api/apiClient";
import { useToast } from "./shared/Toast";
import {
  LayoutDashboard,
  Settings,
  ChevronDown,
  ChevronRight,
  Globe,
  Compass,
  Anchor,
  Layers,
  Plus,
  Users,
  Bell,
  HelpCircle,
  LogOut,
  Building2,
  Image,
  DollarSign,
  UserCircle,
  Shield,
  FolderTree,
  Car,
  CalendarDays,
  BedDouble,
  CalendarCheck,
  TrendingUp,
  FileText,
  Wallet,
  Star,
  UserCheck,
  BarChart2,
  ThumbsUp,
  CalendarRange,
  HeadphonesIcon,
  Target,
  UsersRound,
  ShoppingBag,
  Lock,
  Palette,
  Plug,
  Server,
  Database,
  CheckSquare,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

const DEFAULT_COLLAPSED_GROUPS: Record<string, boolean> = {
  Developer: true,
  "System Settings": true,
  Settings: true,
  Insights: true,
  "Customer Relations": true,
};

// Map sidebar item IDs to routes
const ROUTE_MAP: Record<string, string> = {
  dashboard: "/dashboard",
  bookings: "/bookings",
  support: "/support",
  tickets: "/support/tickets",
  "refund-disputes": "/support/refunds",
  users: "/users",
  customers: "/users/customers",
  "vendors-users": "/users/vendors",
  admins: "/users/admins",
  "vendor-approvals": "/vendor-approvals",
  listings: "/listings",
  "create-listing": "/listings/create",
  "listing-reviews": "/reviews",
  stays: "/hotel/dashboard",
  tours: "/listings",
  safaris: "/listings",
  experiences: "/listings",
  transfers: "/listings",
  vendors: "/vendors",
  categories: "/categories",
  reviews: "/reviews",
  finance: "/finance",
  "vendor-finance": "/vendor/finance",
  "settings-system": "/settings/system",
  "settings-roles": "/settings/roles",
  "settings-marketplace": "/settings/marketplace",
  "settings-categories": "/settings/categories",
  "settings-notifications": "/settings/notifications",
  "settings-security": "/settings/security",
  "settings-branding": "/settings/branding",
  "settings-finance": "/settings/finance",
  "settings-audit": "/audit-logs",
  "settings-integrations": "/settings/integrations",
  payments: "/payments",
  payouts: "/payouts",
  refunds: "/refunds",
  revenue: "/revenue",
  commission: "/commission",
  transport: "/transport",
  "transport-requests": "/transport/requests",
  "transport-drivers": "/transport/drivers",
  "transport-vehicles": "/transport/vehicles",
  "transport-pricing": "/transport/pricing",
  drivers: "/transport/drivers",
  activity: "/activity",
  "audit-logs": "/audit-logs",
  analytics: "/analytics",
  workflows: "/workflows",
  addons: "/addons",
  "guest-reviews": "/guest-reviews",
  "customer-notifications": "/customer-notifications",
  "api-integration": "/api-integration",
  "system-architecture": "/system-architecture",
  "qa-checklist": "/qa-checklist",
  performance: "/performance",
  "revenue-reports": "/revenue-reports",
  media: "/media",
  "media-library": "/media",
  pricing: "/pricing",
  "hotel-dashboard": "/hotel/dashboard",
  "availability-calendar": "/hotel/availability",
  "room-inventory": "/hotel/rooms",
  reservations: "/hotel/reservations",
  "seasonal-pricing": "/hotel/pricing",
  "property-settings": "/hotel/settings",
  policies: "/hotel/policies",
  profile: "/profile",
  notifications: "/notifications",
  help: "/help",
  settings: "/settings",
};

export function Sidebar() {
  const { user, effectiveUser, logout, viewAsVendor, toggleViewAsVendor } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(DEFAULT_COLLAPSED_GROUPS);
  const isAdmin = effectiveUser?.role === "admin";
  const isVendor = effectiveUser?.role === "vendor";
  const approvedCategories = effectiveUser?.approvedCategories || [];
  const isStayVendor = isVendor && approvedCategories.length === 1 && approvedCategories.includes("Stay");
  const toast = useToast();
  const [showExpandModal, setShowExpandModal] = useState(false);
  const [expandSelected, setExpandSelected] = useState<string[]>([]);
  const [expandNote, setExpandNote] = useState("");
  const [expandSubmitting, setExpandSubmitting] = useState(false);

  const ALL_PARTNER_CATEGORIES = ["Stay", "Safari", "Experience", "Transfer"];
  const missingCategories = ALL_PARTNER_CATEGORIES.filter(
    (cat) => !approvedCategories.some((c) => c.toLowerCase() === cat.toLowerCase())
  );

  const handleRequestCategories = async () => {
    if (expandSelected.length === 0) return;
    setExpandSubmitting(true);
    try {
      await apiFetch("/users/me/request-categories", {
        method: "POST",
        body: JSON.stringify({ categories: expandSelected, note: expandNote.trim() || undefined }),
      });
      toast.success(
        "Category Request Sent",
        `Requested ${expandSelected.join(", ")}. Your existing services remain active while an admin reviews.`
      );
      setShowExpandModal(false);
      setExpandSelected([]);
      setExpandNote("");
    } catch (err: any) {
      toast.error("Request Failed", err?.message || "Could not submit category request.");
    } finally {
      setExpandSubmitting(false);
    }
  };

  // Determine active section from current route
  const getActiveSection = () => {
    const path = location.pathname;
    const listingCategory = new URLSearchParams(location.search).get("category");
    if (path.startsWith("/hotel/")) {
      if (path === "/hotel/dashboard") return "hotel-dashboard";
      if (path === "/hotel/availability") return "availability-calendar";
      if (path === "/hotel/rooms") return "room-inventory";
      if (path === "/hotel/reservations") return "reservations";
      if (path === "/hotel/pricing") return "seasonal-pricing";
      if (path === "/hotel/settings") return "property-settings";
      if (path === "/hotel/policies") return "policies";
    }
    if (path.startsWith("/vendor/")) {
      if (path === "/vendor/finance") return "vendor-finance";
    }
    if (path.startsWith("/settings/")) {
      if (path === "/settings/system") return "settings-system";
      if (path === "/settings/roles") return "settings-roles";
      if (path === "/settings/marketplace") return "settings-marketplace";
      if (path === "/settings/categories") return "settings-categories";
      if (path === "/settings/notifications") return "settings-notifications";
      if (path === "/settings/security") return "settings-security";
      if (path === "/settings/branding") return "settings-branding";
      if (path === "/settings/finance") return "settings-finance";
      if (path === "/settings/integrations") return "settings-integrations";
    }
    if (path === "/dashboard") return "dashboard";
    if (path === "/bookings") return "bookings";
    if (path === "/listings/create") return "create-listing";
    if (path === "/listings") {
      if (isAdmin) {
        if (listingCategory === "stay") return "stays";
        if (listingCategory === "tour") return "tours";
        if (listingCategory === "safari") return "safaris";
        if (listingCategory === "experience") return "experiences";
      }
      if (isVendor) {
        if (listingCategory === "stay") return "stays";
        if (listingCategory === "safari") return "safaris";
        if (listingCategory === "experience") return "experiences";
        if (listingCategory === "transfer") return "transfers";
      }
      return "listings";
    }
    if (path.startsWith("/listings/")) return "listings";
    if (path === "/reviews") return "listing-reviews";
    if (path === "/vendors") return "vendors";
    if (path === "/admins") return "admins";
    if (path === "/media") return "media";
    if (path === "/pricing") return "pricing";
    if (path === "/finance") return "finance";
    if (path === "/payments") return "payments";
    if (path === "/payouts") return "payouts";
    if (path === "/refunds") return "refunds";
    if (path === "/revenue") return "revenue";
    if (path === "/commission") return "commission";
    if (path === "/transport" && !path.startsWith("/transport/")) return "transport";
    if (path === "/transport/requests") return "transport-requests";
    if (path === "/transport/drivers") return "transport-drivers";
    if (path === "/transport/vehicles") return "transport-vehicles";
    if (path === "/transport/pricing") return "transport-pricing";
    if (path === "/support" && !path.startsWith("/support/")) return "support";
    if (path === "/support/tickets") return "tickets";
    if (path === "/support/refunds") return "refund-disputes";
    if (path === "/activity") return "activity";
    if (path === "/audit-logs") return "audit-logs";
    if (path === "/analytics") return "analytics";
    if (path === "/addons") return "addons";
    if (path === "/guest-reviews") return "guest-reviews";
    if (path === "/customer-notifications") return "customer-notifications";
    if (path === "/workflows") return "workflows";
    if (path === "/api-integration") return "api-integration";
    if (path === "/system-architecture") return "system-architecture";
    if (path === "/qa-checklist") return "qa-checklist";
    return "dashboard";
  };

  const activeSection = getActiveSection();

  const getRouteForItem = (id: string) => {
    if (isVendor) {
      if (id === "stays") return "/listings?category=stay";
      if (id === "safaris") return "/listings?category=safari";
      if (id === "experiences") return "/listings?category=experience";
      if (id === "transfers") return "/listings?category=transfer";
      return ROUTE_MAP[id] || "/dashboard";
    }
    if (!isAdmin) return ROUTE_MAP[id] || "/dashboard";
    if (id === "stays") return "/listings?category=stay";
    if (id === "tours") return "/listings?category=tour";
    if (id === "safaris") return "/listings?category=safari";
    if (id === "experiences") return "/listings?category=experience";
    return ROUTE_MAP[id] || "/dashboard";
  };

  // Build dynamic navigation based on role
  const buildNav = () => {
    const nav = [];

    // Dashboard + Bookings for all users
    const overviewItems = [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
      { id: "bookings", label: "Bookings", icon: CalendarCheck },
    ];
    
    nav.push({
      group: "Overview",
      items: overviewItems,
    });

    // Listings sections (role-aware)
    const stayItems = [];
    const otherListingsItems = [];

    if (isAdmin) {
      stayItems.push({ id: "stays", label: "Stays", icon: Building2 });
      otherListingsItems.push({ id: "listings", label: "All Listings", icon: Layers });
      otherListingsItems.push({ id: "tours", label: "Tours", icon: Compass });
      otherListingsItems.push({ id: "safaris", label: "Safaris", icon: Globe });
      otherListingsItems.push({ id: "experiences", label: "Experiences", icon: Anchor });
    } else if (isVendor) {
      if (approvedCategories.includes("Stay") || approvedCategories.length === 0) {
        stayItems.push({ id: "stays", label: "Stay Listings", icon: Building2 });
      }

      otherListingsItems.push({ id: "listings", label: "All Listings", icon: Layers });
      if (effectiveUser?.vendorStatus === "approved") {
        otherListingsItems.push({ id: "create-listing", label: "Create Listing", icon: Plus });
      }

      // Vendors only see their approved categories (Tour Packages remain Admin-only)
      if (approvedCategories.includes("Safari")) {
        otherListingsItems.push({ id: "safaris", label: "Safari Listings", icon: Globe });
      }
      if (approvedCategories.includes("Experience")) {
        otherListingsItems.push({ id: "experiences", label: "Experience Listings", icon: Anchor });
      }
      if (approvedCategories.includes("Transfer")) {
        otherListingsItems.push({ id: "transfers", label: "Transfer Listings", icon: Car });
      }
    }

    const pushListingsSections = () => {
      if (stayItems.length > 0) {
        nav.push({
          group: "Stays",
          items: stayItems,
        });
      }

      if (otherListingsItems.length > 0) {
        nav.push({
          group: "Listings",
          items: otherListingsItems,
        });
      }
    };

    if (isAdmin) {
      nav.push({
        group: "Finance",
        items: [
          { id: "finance", label: "Finance Overview", icon: DollarSign },
          { id: "payouts", label: "Payouts & Receipts", icon: Wallet },
        ],
      });

      nav.push({
        group: "Transport",
        items: [
          { id: "transport", label: "Transport Dashboard", icon: LayoutDashboard },
          { id: "transport-requests", label: "Transfer Requests", icon: Car },
          { id: "transport-drivers", label: "Drivers & Earnings", icon: Users },
          { id: "transport-vehicles", label: "Vehicle Categories", icon: Car },
        ],
      });

      pushListingsSections();
      nav.push({
        group: "Management",
        items: [
          { id: "users", label: "All Users", icon: Users },
          { id: "vendor-approvals", label: "Vendor Approvals", icon: UserCheck },
          { id: "listing-reviews", label: "Listing Reviews", icon: Star },
          { id: "addons", label: "Add-ons", icon: Plus },
          { id: "guest-reviews", label: "Guest Reviews", icon: ThumbsUp },
          { id: "customer-notifications", label: "Customer Notifications", icon: Bell },
        ],
      });

      // MOCK-2: developer pages are not shown in production builds
      if (import.meta.env.DEV) {
        nav.push({
          group: "Developer",
          items: [
            { id: "api-integration", label: "API Integration", icon: Server },
            { id: "system-architecture", label: "System Architecture", icon: Database },
            { id: "qa-checklist", label: "Portal QA Checklist", icon: CheckSquare },
          ],
        });
      }

      nav.push({
        group: "System Settings",
        items: [
          { id: "settings-system", label: "Settings Dashboard", icon: Settings },
          { id: "settings-roles", label: "Roles & Permissions", icon: Shield },
          { id: "settings-marketplace", label: "Marketplace", icon: ShoppingBag },
          { id: "settings-categories", label: "Categories", icon: FolderTree },
          { id: "settings-notifications", label: "Notifications", icon: Bell },
          { id: "settings-security", label: "Security", icon: Lock },
          { id: "settings-branding", label: "Branding", icon: Palette },
          { id: "settings-finance", label: "Finance", icon: DollarSign },
          { id: "settings-audit", label: "Audit Logs", icon: FileText },
          { id: "settings-integrations", label: "Integrations", icon: Plug },
        ],
      });
    } else {
      if (isVendor) {
        nav.push({
          group: "Finance",
          items: [
            { id: "vendor-finance", label: "Earnings & Payouts", icon: Wallet },
          ],
        });
      }
      pushListingsSections();
    }


    // Settings (all users)
    const settingsItems = [];

    if (isAdmin) {
      settingsItems.push({ id: "media-library", label: "Media Library", icon: Image });
    }

    if (isVendor) {
      settingsItems.push({ id: "profile", label: "Profile", icon: UserCircle });
    }

    nav.push({
      group: "Settings",
      items: settingsItems,
    });

    return nav;
  };

  const NAV = buildNav();

  const toggle = (group: string) =>
    setCollapsed((p) => ({ ...p, [group]: !p[group] }));

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  // Vendor badge in logo area
  const logoSub = isVendor ? "Vendor Portal" : "Admin";

  return (
    <aside
      className="flex flex-col h-full w-[220px] shrink-0 overflow-y-auto"
      style={{
        background: "var(--bg-sidebar)",
        borderRight: "1px solid var(--border-light)",
      }}
    >
      {/* Vendor Preview Banner */}
      {viewAsVendor && (
        <button
          onClick={() => toggleViewAsVendor()}
          className="flex items-center justify-center gap-1.5 w-full py-1.5 text-[10px] font-semibold tracking-wider uppercase transition-all shrink-0"
          style={{
            background: "linear-gradient(90deg, #7c3aed, #6d28d9)",
            color: "white",
            letterSpacing: "0.08em",
          }}
          title="Click to exit vendor preview"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-white/60 animate-pulse" />
          Vendor Preview — Click to Exit
        </button>
      )}

      {/* Logo */}
      <div
        className="flex items-center gap-2.5 px-5 py-5"
        style={{ borderBottom: "1px solid var(--border-light)" }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{
            background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
            boxShadow: "0 0 12px var(--border-accent)",
          }}
        >
          <Compass size={16} className="text-white" />
        </div>
        <div>
          <p className="text-[13px] tracking-wide" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
            Voyage
          </p>
          <p className="text-[10px] tracking-widest uppercase" style={{ color: "var(--accent-navy)" }}>
            {logoSub}
          </p>
        </div>
      </div>

      {/* Nav groups */}
      <nav className="flex-1 px-3 py-4 space-y-5">
        {NAV.map(({ group, items }) => (
          <div key={group}>
            <button
              onClick={() => toggle(group)}
              className="flex items-center justify-between w-full px-2 mb-1.5 group"
            >
              <span
                className="text-[10px] tracking-widest uppercase"
                style={{ color: "var(--text-tertiary)", fontWeight: 600 }}
              >
                {group}
              </span>
              {collapsed[group] ? (
                <ChevronRight size={11} style={{ color: "var(--text-tertiary)" }} />
              ) : (
                <ChevronDown size={11} style={{ color: "var(--text-tertiary)" }} />
              )}
            </button>

            {!collapsed[group] && (
              <ul className="space-y-0.5">
                {items.map(({ id, label, icon: Icon }) => {
                  const isActive = activeSection === id;
                  const route = getRouteForItem(id);
                  return (
                    <li key={id}>
                      <Link
                        to={route}
                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg transition-all duration-150 text-[13px]"
                        style={
                          isActive
                            ? {
                                background: "var(--active-overlay)",
                                color: "var(--accent-navy-light)",
                                boxShadow: "inset 0 0 0 1px var(--border-accent)",
                              }
                            : { color: "var(--text-secondary)" }
                        }
                        onMouseEnter={(e) => {
                          if (!isActive) {
                            (e.currentTarget as HTMLElement).style.background = "var(--hover-overlay)";
                            (e.currentTarget as HTMLElement).style.color = "var(--text-primary)";
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isActive) {
                            (e.currentTarget as HTMLElement).style.background = "transparent";
                            (e.currentTarget as HTMLElement).style.color = "var(--text-secondary)";
                          }
                        }}
                      >
                        <Icon size={14} />
                        <span style={{ fontWeight: isActive ? 500 : 400 }}>{label}</span>
                        {isPreviewPath(route) && (
                          <span
                            title="Sample data: not connected to live records yet"
                            className="ml-1 px-1.5 py-px rounded text-[9px] uppercase tracking-wider"
                            style={{ background: "rgba(245,158,11,0.15)", color: "#d97706", fontWeight: 700 }}
                          >
                            Preview
                          </span>
                        )}
                        {isActive && (
                          <div
                            className="ml-auto w-1.5 h-1.5 rounded-full"
                            style={{ background: "var(--accent-navy)", boxShadow: "0 0 6px var(--accent-navy)" }}
                          />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </nav>

      {/* Expand Services button for existing vendors */}
      {isVendor && missingCategories.length > 0 && (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => {
              setExpandSelected([]);
              setExpandNote("");
              setShowExpandModal(true);
            }}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium transition-all"
            style={{
              background: "var(--active-overlay)",
              color: "var(--accent-navy-light)",
              border: "1px solid var(--border-accent)",
            }}
          >
            <Plus size={13} />
            Add Service Category
          </button>
        </div>
      )}

      {/* Category Expansion Modal */}
      {showExpandModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setShowExpandModal(false)}
        >
          <div
            className="w-full max-w-md rounded-xl p-5 space-y-4"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-light)",
              boxShadow: "var(--shadow-lg)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Add Another Service Category
              </h3>
              <p className="text-[12px] mt-1" style={{ color: "var(--text-secondary)" }}>
                Already approved for {approvedCategories.join(", ") || "your account"}. Select additional services you offer — your current listings stay live while admin approves.
              </p>
            </div>

            <div className="space-y-2">
              {missingCategories.map((cat) => {
                const checked = expandSelected.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setExpandSelected((prev) =>
                        prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                      )
                    }
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-[13px] transition-all"
                    style={{
                      background: checked ? "var(--active-overlay)" : "var(--input-background)",
                      border: checked ? "1px solid var(--border-accent)" : "1px solid var(--border-light)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <span className="font-medium">{cat}</span>
                    <span className="text-[11px]" style={{ color: checked ? "var(--accent-navy-light)" : "var(--text-tertiary)" }}>
                      {checked ? "Selected" : "Select"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-[11px] mb-1" style={{ color: "var(--text-secondary)" }}>
                Short Note for Admin (optional)
              </label>
              <textarea
                rows={2}
                value={expandNote}
                onChange={(e) => setExpandNote(e.target.value)}
                placeholder="e.g. We also operate 2 Yala 4x4 safari jeeps for our guests..."
                className="w-full px-3 py-2 rounded-lg text-[12px] outline-none resize-none"
                style={{
                  background: "var(--input-background)",
                  border: "1px solid var(--border-light)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowExpandModal(false)}
                className="px-3.5 py-2 rounded-lg text-[12px]"
                style={{ color: "var(--text-secondary)", border: "1px solid var(--border-light)" }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={expandSubmitting || expandSelected.length === 0}
                onClick={handleRequestCategories}
                className="px-4 py-2 rounded-lg text-[12px] font-semibold text-white disabled:opacity-50"
                style={{ background: "var(--accent-navy)" }}
              >
                {expandSubmitting ? "Submitting..." : "Submit Request"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User Info & Footer */}
      <div style={{ borderTop: "1px solid var(--border-light)" }}>
        <div className="px-3 py-3">
          <div className="flex items-center gap-2.5 mb-2">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] shrink-0"
              style={{
                background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
                boxShadow: "0 0 0 2px var(--border-accent)",
                color: "white",
                fontWeight: 600,
              }}
            >
              {user?.name ? user.name.substring(0, 2).toUpperCase() : "U"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[12px] truncate" style={{ color: "var(--text-primary)", fontWeight: 500 }}>
                {user?.name}
              </p>
              <p
                className="text-[10px] truncate capitalize"
                style={{
                  color: viewAsVendor ? "#a78bfa" : "var(--text-tertiary)",
                  fontWeight: viewAsVendor ? 600 : 400,
                }}
              >
                {effectiveUser?.role}{viewAsVendor && " ✦ preview"}
              </p>
            </div>
          </div>
        </div>

        <div className="px-3 pb-4">
          <button
            onClick={handleLogout}
            className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-[13px] transition-all"
            style={{ color: "var(--text-tertiary)" }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.color = "var(--error)";
              (e.currentTarget as HTMLElement).style.background = "rgba(239, 68, 68, 0.06)";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.color = "var(--text-tertiary)";
              (e.currentTarget as HTMLElement).style.background = "transparent";
            }}
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
