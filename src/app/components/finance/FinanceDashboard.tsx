import { AdminFinanceLivePanel } from "./AdminFinanceLivePanel";

export function FinanceDashboard() {
  return (
    <div className="p-6 max-w-[1440px] mx-auto">
      <AdminFinanceLivePanel mode="overview" />
    </div>
  );
}
