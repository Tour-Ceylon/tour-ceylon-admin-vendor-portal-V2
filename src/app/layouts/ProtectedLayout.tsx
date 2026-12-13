import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { Sidebar } from "../components/Sidebar";
import { Header } from "../components/Header";
import { Compass, AlertTriangle, ShieldAlert, LogOut, Lock } from "lucide-react";

export function ProtectedLayout() {
  const { isAuthenticated, user, effectiveUser, loading, error, logout } = useAuth();
  const location = useLocation();

  // 1. Loading State Screen
  if (loading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-4"
        style={{ background: "var(--bg-main)", color: "var(--text-primary)" }}
      >
        <div
          className="w-16 h-16 rounded-xl flex items-center justify-center animate-spin"
          style={{
            background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
            boxShadow: "0 0 24px var(--border-accent)",
          }}
        >
          <Compass size={32} className="text-white" />
        </div>
        <p className="text-[13px] animate-pulse" style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
          Synchronizing secure credentials...
        </p>
      </div>
    );
  }

  // 2. Error Screen (Unauthorized / Sync Failures)
  if (error) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ background: "var(--bg-main)" }}
      >
        <div
          className="w-full max-w-md rounded-xl p-6 text-center"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="text-red-500" size={24} />
          </div>
          <h2 className="text-[18px] mb-2" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            Access Denied
          </h2>
          <p className="text-[13px] mb-6" style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
            {error}
          </p>
          <button
            onClick={logout}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-[13px] transition-all"
            style={{
              background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
              color: "white",
              border: "1px solid var(--border-accent)",
              fontWeight: 500,
            }}
          >
            <LogOut size={14} />
            <span>Sign Out & Switch Account</span>
          </button>
        </div>
      </div>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  // 3. Block customer/tourist accounts from the management portal
  if (effectiveUser?.role === "customer" || user?.role === "customer") {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ background: "var(--bg-main)" }}
      >
        <div
          className="w-full max-w-md rounded-xl p-6 text-center"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="text-red-500" size={24} />
          </div>
          <h2 className="text-[18px] mb-2" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            Access Denied
          </h2>
          <p className="text-[13px] mb-6" style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
            Customer accounts are not authorized to access the management portal. If you are a vendor or driver partner, please apply below or sign in with your partner account.
          </p>
          <div className="flex flex-col gap-3">
            <a
              href="/register"
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-[13px] font-medium text-white"
              style={{
                background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
                border: "1px solid var(--border-accent)",
              }}
            >
              Partner Registration
            </a>
            <button
              onClick={logout}
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-[13px] transition-all text-gray-300 hover:text-white"
            >
              <LogOut size={14} />
              <span>Sign Out & Switch Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3a. Block deactivated accounts (any role)
  if (user.isActive === false) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ background: "var(--bg-main)" }}
      >
        <div
          className="w-full max-w-md rounded-xl p-6 text-center"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div className="w-12 h-12 rounded-full bg-amber-500/10 flex items-center justify-center mx-auto mb-4">
            <Lock className="text-amber-500" size={24} />
          </div>
          <h2 className="text-[18px] mb-2" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            Account Deactivated
          </h2>
          <p className="text-[13px] mb-6" style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
            Your account has been deactivated by an administrator. Please contact the Voyage operations desk to restore access.
          </p>
          <button
            onClick={logout}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-[13px] transition-all"
            style={{
              background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
              color: "white",
              border: "1px solid var(--border-accent)",
              fontWeight: 500,
            }}
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  // 3b. Pending Vendor & Driver Routing
  if (
    (effectiveUser?.role === "vendor" || effectiveUser?.role === "driver") &&
    effectiveUser?.vendorStatus === "pending"
  ) {
    return <Navigate to="/pending" replace />;
  }

  // 4. Block Rejected / Suspended Vendors & Drivers
  if (
    (effectiveUser?.role === "vendor" || effectiveUser?.role === "driver") &&
    (effectiveUser?.vendorStatus === "rejected" || effectiveUser?.vendorStatus === "suspended")
  ) {
    const isSuspended = effectiveUser?.vendorStatus === "suspended";
    const roleLabel = effectiveUser?.role === "driver" ? "driver" : "vendor";
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ background: "var(--bg-main)" }}
      >
        <div
          className="w-full max-w-md rounded-xl p-6 text-center"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div className="w-12 h-12 rounded-full bg-amber-500/10 flex items-center justify-center mx-auto mb-4">
            {isSuspended ? (
              <Lock className="text-amber-500" size={24} />
            ) : (
              <AlertTriangle className="text-amber-500" size={24} />
            )}
          </div>
          <h2 className="text-[18px] mb-2" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
            {isSuspended ? "Account Suspended" : "Application Rejected"}
          </h2>
          <p className="text-[13px] mb-6" style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
            {isSuspended
              ? `Your ${roleLabel} portal access has been temporarily suspended. Please contact the Voyage operations desk for clarification.`
              : `Your ${roleLabel} application has been reviewed and rejected by the administration team.`}
          </p>
          <button
            onClick={logout}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-[13px] transition-all"
            style={{
              background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
              color: "white",
              border: "1px solid var(--border-accent)",
              fontWeight: 500,
            }}
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  // 5. Driver Experience Handling
  // Approved drivers operate in their dedicated mobile-first DriverLayout experience
  if (effectiveUser?.role === "driver") {
    if (!location.pathname.startsWith("/driver")) {
      return <Navigate to="/driver/home" replace />;
    }
    return <Outlet />;
  }

  // Non-drivers cannot access /driver routes
  if (location.pathname.startsWith("/driver") && effectiveUser?.role !== "driver") {
    return <Navigate to="/dashboard" replace />;
  }

  // 6. Vendor Experience Handling
  // Vendors are Stay vendors only and work in their own portal under /hotel. Tours, safaris and
  // experiences are created and managed by admins alone, so a vendor never sees those pages.
  if (effectiveUser?.role === "vendor") {
    const path = location.pathname;
    if (path.startsWith("/hotel")) {
      return <Outlet />;
    }
    if (path === "/listings") {
      return <Navigate to={`/hotel/listings${location.search || ""}`} replace />;
    }
    if (path === "/listings/create") {
      return <Navigate to="/hotel/listings?create=new" replace />;
    }
    const listingPage = path.match(/^\/listings\/([^/]+)\/(manage|edit)$/);
    if (listingPage) {
      return <Navigate to={`/hotel/listings/${listingPage[1]}/${listingPage[2]}`} replace />;
    }
    return <Navigate to="/hotel/dashboard" replace />;
  }

  // The hotel portal is also open to admins (the "View as Vendor" preview and the Admin Console link)
  if (location.pathname.startsWith("/hotel")) {
    return <Outlet />;
  }

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ background: "var(--bg-main)", color: "var(--text-primary)" }}
    >
      {/* Sidebar - Hidden on mobile, visible on large screens */}
      <div className="hidden lg:block">
        <Sidebar />
      </div>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <Header />

        <main className="flex-1 overflow-auto" style={{ background: "var(--bg-main)" }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
