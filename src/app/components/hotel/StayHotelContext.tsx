import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Building2, Clock, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router";
import { listStayProperties, type StayPropertySummary } from "../api/stayVendorApi";
import { DashboardSkeleton } from "../common/SkeletonLoader";
import { EmptyState } from "../common/EmptyState";

const STORAGE_KEY = "stay-hotel:selected-property-id";

interface StayHotelContextValue {
  properties: StayPropertySummary[];
  selectedPropertyId: string | null;
  selectedProperty: StayPropertySummary | null;
  loading: boolean;
  error: string | null;
  refreshProperties: () => Promise<void>;
  setSelectedPropertyId: (propertyId: string | null) => void;
}

const StayHotelContext = createContext<StayHotelContextValue | undefined>(undefined);

export function StayHotelProvider({ children }: { children: ReactNode }) {
  const [properties, setProperties] = useState<StayPropertySummary[]>([]);
  const [selectedPropertyId, setSelectedPropertyIdState] = useState<string | null>(() => sessionStorage.getItem(STORAGE_KEY));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const selectProperty = (propertyId: string | null) => {
    setSelectedPropertyIdState(propertyId);
    if (propertyId) {
      sessionStorage.setItem(STORAGE_KEY, propertyId);
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  };

  const refreshProperties = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await listStayProperties();
      const nextProperties = response.properties || [];
      setProperties(nextProperties);

      const savedId = sessionStorage.getItem(STORAGE_KEY);
      const hasSaved = savedId && nextProperties.some((property) => property.id === savedId);
      if (nextProperties.length === 1) {
        selectProperty(nextProperties[0].id);
      } else if (hasSaved) {
        selectProperty(savedId);
      } else {
        selectProperty(null);
      }
    } catch (err: any) {
      setError(err?.message || "Unable to load your stay properties.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshProperties();
  }, []);

  // A property created from the listings drawer announces itself so the portal picks it up without a reload.
  useEffect(() => {
    const onChanged = () => void refreshProperties();
    window.addEventListener("stay-properties-changed", onChanged);
    return () => window.removeEventListener("stay-properties-changed", onChanged);
  }, []);

  const selectedProperty = useMemo(
    () => properties.find((property) => property.id === selectedPropertyId) ?? null,
    [properties, selectedPropertyId],
  );

  const value = useMemo(
    () => ({
      properties,
      selectedPropertyId,
      selectedProperty,
      loading,
      error,
      refreshProperties,
      setSelectedPropertyId: selectProperty,
    }),
    [properties, selectedPropertyId, selectedProperty, loading, error],
  );

  return <StayHotelContext.Provider value={value}>{children}</StayHotelContext.Provider>;
}

export function useStayHotel() {
  const context = useContext(StayHotelContext);
  if (!context) {
    throw new Error("useStayHotel must be used within StayHotelProvider");
  }
  return context;
}

export function StayHotelPropertySwitcher({ className = "" }: { className?: string }) {
  const { properties, selectedPropertyId, setSelectedPropertyId } = useStayHotel();

  if (properties.length <= 1) return null;

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <label className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
        Property
      </label>
      <select
        value={selectedPropertyId ?? ""}
        onChange={(event) => setSelectedPropertyId(event.target.value || null)}
        className="px-3 py-2 rounded-lg text-[12px] outline-none"
        style={{
          background: "var(--bg-panel)",
          border: "1px solid var(--border-light)",
          color: "var(--text-primary)",
        }}
      >
        <option value="">Select a property</option>
        {properties.map((property) => (
          <option key={property.id} value={property.id}>
            {property.name}
          </option>
        ))}
      </select>
    </div>
  );
}

interface StayHotelPropertyGateProps {
  children: ReactNode;
  loadingFallback?: ReactNode;
}

export function StayHotelPropertyGate({ children, loadingFallback }: StayHotelPropertyGateProps) {
  const navigate = useNavigate();
  const { properties, selectedProperty, loading, error, refreshProperties } = useStayHotel();

  if (loading) {
    return <>{loadingFallback ?? <DashboardSkeleton />}</>;
  }

  if (error) {
    return (
      <EmptyState
        icon={RefreshCw}
        title="Could not load stay operations"
        description="We ran into a temporary issue connecting to your stay properties. Please try again in a moment."
        action={{ label: "Retry", onClick: () => void refreshProperties() }}
      />
    );
  }

  if (properties.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="Start Listing Your Stay Property on Travel Ready Tours"
        description="Add your hotel, boutique villa, resort, or guesthouse to unlock room inventory, seasonal pricing, availability calendars, and direct reservations — all from your existing partner account."
        action={{ label: "Create Listing", onClick: () => navigate("/listings/create") }}
        secondaryAction={{ label: "View All Listings", onClick: () => navigate("/listings") }}
      />
    );
  }

  if (!selectedProperty) {
    return (
      <div className="flex items-center justify-center min-h-[420px] p-8">
        <div
          className="w-full max-w-lg rounded-2xl p-6 text-center"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-light)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4"
            style={{
              background: "var(--accent-navy-subtle)",
              border: "1px solid var(--border-accent)",
            }}
          >
            <Building2 size={24} style={{ color: "var(--accent-navy-light)" }} />
          </div>
          <h3 className="text-[16px] mb-2" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
            Select a stay property
          </h3>
          <p className="text-[13px] mb-5" style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
            Choose which hotel property you want to manage. The availability calendar, room inventory, and reservations will update to match it.
          </p>
          <div className="flex items-center justify-center">
            <StayHotelPropertySwitcher />
          </div>
        </div>
      </div>
    );
  }

  const normalizedStatus = String(selectedProperty.status || "").toLowerCase();
  const isPendingProperty = ["submitted", "pending", "draft"].includes(normalizedStatus);
  const isRejectedProperty = normalizedStatus === "rejected";
  const rejectionReason = (selectedProperty.metadata as Record<string, any> | undefined)?.rejectionReason;

  return (
    <>
      {isRejectedProperty && (
        <div
          className="mx-6 mt-5 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
          style={{
            background: "rgba(239, 68, 68, 0.1)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
          }}
        >
          <div className="flex items-start gap-2.5 text-[12px]" style={{ color: "#fca5a5" }}>
            <AlertTriangle size={15} className="shrink-0 mt-0.5" style={{ color: "#f87171" }} />
            <div>
              <strong style={{ color: "#f87171" }}>{selectedProperty.name} was rejected by Admin.</strong>{" "}
              {rejectionReason
                ? <span>Feedback: {String(rejectionReason)}</span>
                : <span>Please review your property details and resubmit for approval.</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/listings?edit=${selectedProperty.listingId || selectedProperty.id}`)}
            className="px-3 py-1.5 rounded-lg text-[12px] font-semibold shrink-0"
            style={{ background: "#ef4444", color: "white" }}
          >
            Fix &amp; Resubmit
          </button>
        </div>
      )}
      {isPendingProperty && (
        <div
          className="mx-6 mt-5 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
          style={{
            background: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
          }}
        >
          <div className="flex items-center gap-2.5 text-[12px]" style={{ color: "#f59e0b" }}>
            <Clock size={15} className="shrink-0" />
            <span>
              <strong>{selectedProperty.name}</strong> is currently{" "}
              {String(selectedProperty.status).toLowerCase() === "draft"
                ? "saved as a draft"
                : "under admin review for approval"}
              . You can finish setting up rooms and rates while our team reviews it.
            </span>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
