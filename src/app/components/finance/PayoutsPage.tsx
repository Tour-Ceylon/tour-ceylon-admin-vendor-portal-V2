import { AdminFinanceLivePanel } from "./AdminFinanceLivePanel";

export function PayoutsPage() {
  return (
    <div className="p-6 max-w-[1440px] mx-auto">
      <AdminFinanceLivePanel mode="payouts" />
    </div>
  );
}
