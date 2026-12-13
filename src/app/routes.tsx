import { createBrowserRouter, Navigate, Outlet } from "react-router";
import { RootLayout } from "./layouts/RootLayout";
import { ProtectedLayout } from "./layouts/ProtectedLayout";
import { useAuth } from "./contexts/AuthContext";
import { LoginScreen } from "./components/auth/LoginScreen";
import { RegistrationFlow } from "./components/auth/RegistrationFlow";
import { VendorRegistration } from "./components/auth/VendorRegistration";
import { DriverRegistration } from "./components/auth/DriverRegistration";
import { PendingApprovalScreen } from "./components/auth/PendingApprovalScreen";
import { AuthenticateWithRedirectCallback } from "@clerk/clerk-react";
import { Dashboard } from "./components/Dashboard";
import { BookingsPage } from "./components/bookings/BookingsPage";
import { UserManagementPage } from "./components/users/UserManagementPage";
import { ListingsPage } from "./components/ListingsPage";
import { ListingEditor } from "./components/ListingEditor";
import { SingleListingManager } from "./components/listings/SingleListingManager";
import { ListingReviewPage } from "./components/listings/ListingReviewPage";
import { VendorManagement } from "./components/VendorManagement";
import { AdminManagement } from "./components/AdminManagement";
import { MediaLibrary } from "./components/vendor/MediaLibrary";
import { PricingManagement } from "./components/vendor/PricingManagement";
import { HotelDashboard } from "./components/hotel/HotelDashboard";
import { AvailabilityCalendar } from "./components/hotel/AvailabilityCalendar";
import { RoomInventory } from "./components/hotel/RoomInventory";
import { Reservations } from "./components/hotel/Reservations";
import { SeasonalPricing } from "./components/hotel/SeasonalPricing";
import { AddOnsPage } from "./components/admin/AddOnsPage";
import { ReviewModerationPage } from "./components/admin/ReviewModerationPage";
import { CustomerNotificationsPage } from "./components/admin/CustomerNotificationsPage";
import { PropertySettings } from "./components/hotel/PropertySettings";
import { Policies } from "./components/hotel/Policies";
import { HotelOperationsLayout } from "./components/hotel/HotelOperationsLayout";
import { FinanceDashboard } from "./components/finance/FinanceDashboard";
import { VendorFinancePanel } from "./components/finance/VendorFinancePanel";
import { PaymentsPage } from "./components/finance/PaymentsPage";
import { PayoutsPage } from "./components/finance/PayoutsPage";
import { CommissionSettings } from "./components/finance/CommissionSettings";
import { RefundsPage } from "./components/finance/RefundsPage";
import { TransportDashboard } from "./components/transport/TransportDashboard";
import { TransferRequestsPage } from "./components/transport/TransferRequestsPage";
import { VehicleCategoriesPage } from "./components/transport/VehicleCategoriesPage";
import { AdminDriversPage } from "./components/transport/AdminDriversPage";
import { SupportDashboard } from "./components/support/SupportDashboard";
import { TicketsPage } from "./components/support/TicketsPage";
import { RefundDisputePage } from "./components/support/RefundDisputePage";
import { ActivityFeedPage } from "./components/activity/ActivityFeedPage";
import { AuditLogsPage } from "./components/activity/AuditLogsPage";
import { AnalyticsDashboard } from "./components/analytics/AnalyticsDashboard";
import { SystemSettingsDashboard } from "./components/settings/SystemSettingsDashboard";
import { RolesPermissionsPage } from "./components/settings/RolesPermissionsPage";
import { MarketplaceSettingsPage } from "./components/settings/MarketplaceSettingsPage";
import { CategoryManagementPage } from "./components/settings/CategoryManagementPage";
import { NotificationSettingsPage } from "./components/settings/NotificationSettingsPage";
import { SecuritySettingsPage } from "./components/settings/SecuritySettingsPage";
import { BrandingSettingsPage } from "./components/settings/BrandingSettingsPage";
import { FinanceSettingsPage } from "./components/settings/FinanceSettingsPage";
import { IntegrationSettingsPage } from "./components/settings/IntegrationSettingsPage";
import { WorkflowCenter } from "./components/workflows/WorkflowCenter";
import { APIIntegrationCenter } from "./components/api/APIIntegrationCenter";
import { SystemArchitectureCenter } from "./components/architecture/SystemArchitectureCenter";
import { PortalQAChecklist } from "./components/qa/PortalQAChecklist";

// Driver Portal Components
import { DriverLayout } from "./components/driver/DriverLayout";
import { DriverHomeScreen } from "./components/driver/DriverHomeScreen";
import { DriverInboxScreen } from "./components/driver/DriverInboxScreen";
import { DriverTripsScreen } from "./components/driver/DriverTripsScreen";
import { DriverTripDetailScreen } from "./components/driver/DriverTripDetailScreen";
import { DriverHistoryScreen } from "./components/driver/DriverHistoryScreen";
import { DriverEarningsScreen } from "./components/driver/DriverEarningsScreen";
import { DriverProfileScreen } from "./components/driver/DriverProfileScreen";

function RequireAdmin() {
  const { effectiveUser } = useAuth();
  if (effectiveUser?.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    path: "/",
    Component: RootLayout,
    children: [
      // Public routes
      { path: "login", Component: LoginScreen },
      { path: "register", Component: RegistrationFlow },
      { path: "register/vendor", Component: VendorRegistration },
      { path: "register/driver", Component: DriverRegistration },
      { path: "pending", Component: PendingApprovalScreen },
      // SSO callback — Clerk redirects here after Google OAuth
      { path: "sso-callback", Component: AuthenticateWithRedirectCallback },

      // Protected routes
      {
        path: "/",
        Component: ProtectedLayout,
        children: [
          // Dashboard
          { index: true, Component: () => <Navigate to="/dashboard" replace /> },
          { path: "dashboard", Component: Dashboard },

          // Driver Portal
          {
            path: "driver",
            Component: DriverLayout,
            children: [
              { index: true, Component: () => <Navigate to="/driver/home" replace /> },
              { path: "home", Component: DriverHomeScreen },
              { path: "inbox", Component: DriverInboxScreen },
              { path: "trips", Component: DriverTripsScreen },
              { path: "trips/:bookingId", Component: DriverTripDetailScreen },
              { path: "history", Component: DriverHistoryScreen },
              { path: "earnings", Component: DriverEarningsScreen },
              { path: "profile", Component: DriverProfileScreen },
            ],
          },

          // Bookings
          { path: "bookings", Component: BookingsPage },

          // Admin-only routes (enforced on client in addition to server require_role)
          {
            Component: RequireAdmin,
            children: [
              // User Management
              { path: "users", Component: UserManagementPage },
              { path: "users/customers", Component: UserManagementPage },
              { path: "users/vendors", Component: UserManagementPage },
              { path: "users/admins", Component: UserManagementPage },

              // Vendor Approvals & Management (Admin only)
              { path: "vendor-approvals", Component: VendorManagement },
              { path: "vendors", Component: VendorManagement },
              { path: "admins", Component: AdminManagement },

              // Listing Review & Approval (Admin only)
              { path: "reviews", Component: ListingReviewPage },
              { path: "addons", Component: AddOnsPage },
              { path: "guest-reviews", Component: ReviewModerationPage },
              { path: "customer-notifications", Component: CustomerNotificationsPage },

              // Finance Module (Admin only)
              { path: "finance", Component: FinanceDashboard },
              { path: "payments", Component: PaymentsPage },
              { path: "payouts", Component: PayoutsPage },
              { path: "refunds", Component: RefundsPage },
              { path: "revenue", Component: FinanceDashboard },
              { path: "commission", Component: CommissionSettings },

              // Transport Operations (Admin only)
              { path: "transport", Component: TransportDashboard },
              { path: "transport/requests", Component: TransferRequestsPage },
              { path: "transport/drivers", Component: AdminDriversPage },
              { path: "transport/vehicles", Component: VehicleCategoriesPage },
              { path: "transport/pricing", Component: () => <Navigate to="/transport/vehicles" replace /> },

              // Support Module (Admin only)
              { path: "support", Component: SupportDashboard },
              { path: "support/tickets", Component: TicketsPage },
              { path: "support/refunds", Component: RefundDisputePage },

              // Activity & Monitoring (Admin only)
              { path: "activity", Component: ActivityFeedPage },
              { path: "audit-logs", Component: AuditLogsPage },

              // Analytics (Admin only)
              { path: "analytics", Component: AnalyticsDashboard },

              // System Settings (Admin only)
              { path: "settings/system", Component: SystemSettingsDashboard },
              { path: "settings/roles", Component: RolesPermissionsPage },
              { path: "settings/marketplace", Component: MarketplaceSettingsPage },
              { path: "settings/categories", Component: CategoryManagementPage },
              { path: "settings/notifications", Component: NotificationSettingsPage },
              { path: "settings/security", Component: SecuritySettingsPage },
              { path: "settings/branding", Component: BrandingSettingsPage },
              { path: "settings/finance", Component: FinanceSettingsPage },
              { path: "settings/audit", Component: () => <Navigate to="/audit-logs" replace /> },
              { path: "settings/integrations", Component: IntegrationSettingsPage },
            ],
          },

          // Listings (shared — scoped server-side by role)
          { path: "listings", Component: ListingsPage },
          { path: "listings/create", Component: () => <Navigate to="/listings?create=new" replace /> },
          { path: "listings/:id/edit", Component: () => <ListingEditor mode="edit" /> },
          { path: "listings/:id/manage", Component: SingleListingManager },

          // Vendor Business Center
          { path: "vendor/bookings", Component: () => <Navigate to="/bookings" replace /> },
          {
            path: "vendor/finance",
            Component: () => (
              <div className="p-6 max-w-[1440px] mx-auto">
                <VendorFinancePanel />
              </div>
            ),
          },
          { path: "vendor/*", Component: () => <Navigate to="/hotel/dashboard" replace /> },
          { path: "media", Component: MediaLibrary },
          { path: "pricing", Component: PricingManagement },

          // Hotel Operations (Stay vendors)
          {
            path: "hotel",
            Component: HotelOperationsLayout,
            children: [
              { index: true, Component: () => <Navigate to="/hotel/dashboard" replace /> },
              { path: "dashboard", Component: HotelDashboard },
              { path: "availability", Component: AvailabilityCalendar },
              { path: "rooms", Component: RoomInventory },
              { path: "reservations", Component: Reservations },
              // UI-9: seasonal pricing is a static mock (no server model); hidden outside dev builds
              { path: "pricing", Component: import.meta.env.DEV ? SeasonalPricing : () => <Navigate to="/hotel/dashboard" replace /> },
              { path: "settings", Component: PropertySettings },
              { path: "policies", Component: Policies },
              { path: "listings", Component: ListingsPage },
              { path: "listings/create", Component: () => <Navigate to="/hotel/listings?create=stay" replace /> },
              { path: "listings/:id/edit", Component: () => <ListingEditor mode="edit" /> },
              { path: "listings/:id/manage", Component: SingleListingManager },
            ],
          },

          // Developer pages (MOCK-2): only available in dev builds, redirect in production
          ...(
            [
              ["workflows", WorkflowCenter],
              ["api-integration", APIIntegrationCenter],
              ["system-architecture", SystemArchitectureCenter],
              ["qa-checklist", PortalQAChecklist],
            ] as const
          ).map(([path, Page]) => ({
            path,
            Component: import.meta.env.DEV ? Page : () => <Navigate to="/dashboard" replace />,
          })),
        ],
      },

      // Catch all - 404
      { path: "*", Component: () => <Navigate to="/dashboard" replace /> },
    ],
  },
]);
