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
import { HotelDashboard } from "./components/hotel/HotelDashboard";
import { AvailabilityCalendar } from "./components/hotel/AvailabilityCalendar";
import { RoomInventory } from "./components/hotel/RoomInventory";
import { Reservations } from "./components/hotel/Reservations";
import { AddOnsPage } from "./components/admin/AddOnsPage";
import { ReviewModerationPage } from "./components/admin/ReviewModerationPage";
import { CustomerNotificationsPage } from "./components/admin/CustomerNotificationsPage";
import { PropertySettings } from "./components/hotel/PropertySettings";
import { Policies } from "./components/hotel/Policies";
import { HotelOperationsLayout } from "./components/hotel/HotelOperationsLayout";
import { useStayHotel } from "./components/hotel/StayHotelContext";
import { FinanceDashboard } from "./components/finance/FinanceDashboard";
import { PaymentsPage } from "./components/finance/PaymentsPage";
import { VendorFinancePanel } from "./components/finance/VendorFinancePanel";
import { PayoutsPage } from "./components/finance/PayoutsPage";
import { TransportDashboard } from "./components/transport/TransportDashboard";
import { TransferRequestsPage } from "./components/transport/TransferRequestsPage";
import { VehicleCategoriesPage } from "./components/transport/VehicleCategoriesPage";
import { AdminDriversPage } from "./components/transport/AdminDriversPage";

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

function HotelFinanceRoute() {
  const { selectedProperty } = useStayHotel();
  return (
    <div className="p-6 max-w-[1600px]">
      <VendorFinancePanel
        focusListingId={selectedProperty?.listingId || selectedProperty?.id}
        focusListingTitle={selectedProperty?.name}
      />
    </div>
  );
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

              // Listing Review & Approval (Admin only)
              { path: "reviews", Component: ListingReviewPage },
              { path: "addons", Component: AddOnsPage },
              { path: "guest-reviews", Component: ReviewModerationPage },
              { path: "customer-notifications", Component: CustomerNotificationsPage },

              // Finance Module (Admin only)
              { path: "finance", Component: FinanceDashboard },
              { path: "payments", Component: PaymentsPage },
              { path: "payouts", Component: PayoutsPage },
              { path: "revenue", Component: FinanceDashboard },

              // Transport Operations (Admin only)
              { path: "transport", Component: TransportDashboard },
              { path: "transport/requests", Component: TransferRequestsPage },
              { path: "transport/drivers", Component: AdminDriversPage },
              { path: "transport/vehicles", Component: VehicleCategoriesPage },
              { path: "transport/pricing", Component: () => <Navigate to="/transport/vehicles" replace /> },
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
              { path: "finance", Component: HotelFinanceRoute },
              { path: "settings", Component: PropertySettings },
              { path: "policies", Component: Policies },
              { path: "listings", Component: ListingsPage },
              { path: "listings/create", Component: () => <Navigate to="/listings?create=new" replace /> },
              { path: "listings/:id/edit", Component: () => <ListingEditor mode="edit" /> },
              { path: "listings/:id/manage", Component: SingleListingManager },
            ],
          },
        ],
      },

      // Catch all - 404
      { path: "*", Component: () => <Navigate to="/dashboard" replace /> },
    ],
  },
]);
