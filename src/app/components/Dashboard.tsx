import { useAuth } from "../contexts/AuthContext";
import { AdminDashboard } from "./dashboards/AdminDashboard";
import { VendorDashboard } from "./dashboards/VendorDashboard";

export function Dashboard() {
  const { effectiveUser } = useAuth();
  const isAdmin = effectiveUser?.role === "admin";

  return isAdmin ? <AdminDashboard /> : <VendorDashboard />;
}