import React, { useState, useEffect, useCallback, useRef } from "react";
import {
    Check,
    ChevronDown,
    GripVertical,
    Plus,
    Search,
    Trash2,
    Upload,
    Minus,
    Sparkles,
    MapPin,
    RotateCcw,
    Compass,
    Calendar,
    BedDouble,
    Navigation,
    Clock,
    Users,
    X,
} from "lucide-react";
import { useDropzone } from "react-dropzone";
import { RoomPhotosField } from "../hotel/RoomPhotosField";
import { PhoneInput } from "../ui/PhoneInput";
import { useAuth } from "../../contexts/AuthContext";
import { apiFetch } from "../api/apiClient";
import type { Category } from "../../stores/listingDraftStore";
import { useListingDraftStore } from "../../stores/listingDraftStore";
import {
    FieldLabel,
    FormInput,
    FormTextarea,
    SectionCard,
    SelectField,
    CreatableSelect,
    TagInput,
    Toggle,
    ItineraryBuilder,
    DigitalTimePicker,
} from "./listingEditorShared";

// Helper: read a File to a data URL (module scope)
function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

const CURRENCIES = ["LKR"];
const BOOKING_UNITS = ["Per Person", "Per Group", "Per Vehicle", "Per Day"];
export const ROOM_TYPE_OPTIONS = [
    "Deluxe Room",
    "Standard Room",
    "Superior Room",
    "Master Bedroom",
    "Executive Suite",
    "Junior Suite",
    "Family Suite",
    "Presidential Suite",
    "King Room",
    "Queen Room",
    "Twin Room",
    "Single Room",
    "Studio Apartment",
    "Private Villa",
    "Luxury Bungalow",
    "Ocean View Room",
    "Garden View Room",
    "Dormitory / Bunk Room",
    "Living Room",
    "Other Room",
];

export function normalizeStayRoomType(value?: string | null) {
    const normalized = String(value ?? "").trim();
    if (!normalized || normalized === "BedRoom" || normalized === "Bedroom") return "Standard Room";
    return normalized;
}
const DEFAULT_HOUSE_RULES = {
    Smoking: false,
    Children: false,
    "Parties / events": false,
    Pets: false,
};

type DiscountType = "percentage" | "flat";

export interface RoomDiscount {
    id: string;
    label: string;
    type: DiscountType;
    value: string;
}

function parseMoneyValue(value: string): number | null {
    const cleaned = value.trim().replace(/[$,]/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
}

function normalizeRoomDiscounts(discounts: unknown): RoomDiscount[] {
    if (!Array.isArray(discounts)) return [];

    return discounts
        .map((discount, index) => {
            if (typeof discount === "string") {
                const percentMatch = discount.trim().match(/^([0-9]+(?:\.[0-9]+)?)%$/);
                const flatMatch = discount.trim().match(/^[₹$]?\s*([0-9]+(?:\.[0-9]+)?)$/);

                return {
                    id: `legacy_discount_${index}`,
                    label: `Discount ${index + 1}`,
                    type: percentMatch ? "percentage" : "flat",
                    value: percentMatch?.[1] ?? flatMatch?.[1] ?? discount.trim(),
                } satisfies RoomDiscount;
            }

            if (discount && typeof discount === "object") {
                const item = discount as Partial<RoomDiscount>;
                return {
                    id: item.id ?? `discount_${index}`,
                    label: item.label ?? `Discount ${index + 1}`,
                    type: item.type === "percentage" ? "percentage" : "flat",
                    value: item.value ?? "",
                } satisfies RoomDiscount;
            }

            return null;
        })
        .filter((discount): discount is RoomDiscount => discount !== null);
}

function calculateDiscountedPrice(basePrice: string, discounts: RoomDiscount[]) {
    const startingPrice = parseMoneyValue(basePrice);
    if (startingPrice === null) {
        return { basePrice: null, discountTotal: null, finalPrice: null, hasInvalidDiscount: false };
    }

    let currentPrice = startingPrice;
    let totalDiscount = 0;
    let hasInvalidDiscount = false;

    discounts.forEach((discount) => {
        const amount = parseMoneyValue(discount.value);
        if (amount === null || amount <= 0) {
            hasInvalidDiscount = true;
            return;
        }

        if (discount.type === "percentage") {
            if (amount > 100) {
                hasInvalidDiscount = true;
                return;
            }

            const applied = (currentPrice * amount) / 100;
            totalDiscount += applied;
            currentPrice = Math.max(0, currentPrice - applied);
            return;
        }

        if (amount > currentPrice) {
            hasInvalidDiscount = true;
            return;
        }

        totalDiscount += amount;
        currentPrice = Math.max(0, currentPrice - amount);
    });

    return {
        basePrice: startingPrice,
        discountTotal: hasInvalidDiscount ? null : totalDiscount,
        finalPrice: hasInvalidDiscount ? null : currentPrice,
        hasInvalidDiscount,
    };
}

async function filesToDataUrls(files: File[]) {
    return Promise.all(files.map((file) => readFileAsDataUrl(file)));
}

export interface PricingVariant {
    id: string;
    name: string;
    unit: string;
    minCapacity: string;
    maxCapacity: string;
    price: string;
    currency: string;
    priority: number;
    isDefault: boolean;
    availableUnits?: string;
    description?: string;
    durationLabel?: string;
    timeSlots?: string[];
    inclusions?: string[];
    childPrice?: string;
}

export interface RoomType {
    id: string;
    type: string;
    count: string;
    beds: string;
    hasBeds?: boolean;
    cribs: string;
    maxGuests: string;
    size: string;
    smoking: boolean;
    bathroomType: string;
    bathroomItems: string[];
    guestAccess: boolean;
    pricePerNight: string;
    currency: string;
    discounts: RoomDiscount[];
    /** Shown to guests on the room card; kept as stored so saving the form never blanks it. */
    description?: string;
    bedBreakdown?: Record<string, number>;
    /** Room photo URLs (new ones are data URLs until saved); the first is the cover on the room card. */
    gallery?: string[];
    /** Room-level amenities (AC, Hot Water, Balcony, etc.) and view. */
    roomAmenities?: string[];
    roomView?: string;
}

const STAY_MEAL_PLAN_OPTIONS = [
    { id: "room_only", label: "Room Only (RO)" },
    { id: "bed_and_breakfast", label: "Bed & Breakfast (BB)" },
    { id: "half_board", label: "Half Board (HB)" },
    { id: "full_board", label: "Full Board (FB)" },
    { id: "all_inclusive", label: "All-Inclusive (AI)" },
];

const STAY_CANCELLATION_OPTIONS = [
    { id: "flexible_24h", label: "Flexible (24h)", desc: "Free cancellation up to 24 hours before check-in (Recommended)" },
    { id: "moderate_48h", label: "Moderate (48h)", desc: "Free cancellation up to 48 hours before check-in" },
    { id: "standard_7d", label: "Standard (7 Days)", desc: "Free cancellation up to 7 days before check-in" },
    { id: "non_refundable", label: "Non-Refundable", desc: "No refund after booking is confirmed" },
];

const STAY_ROOM_AMENITY_OPTIONS = [
    "Air Conditioning",
    "Hot Water",
    "Private Balcony",
    "Free WiFi",
    "Flat-Screen TV",
    "Mini-Fridge",
    "Tea / Coffee Maker",
    "In-Room Safe",
    "Bathtub",
    "Pool Access",
];

const STAY_ROOM_VIEW_OPTIONS = [
    "None / Standard",
    "Ocean / Sea View",
    "Mountain View",
    "Garden View",
    "Pool View",
    "Lake / River View",
    "City View",
];

/** Compact Hours + Minutes input that reads/writes total minutes (e.g. 4h 30m <-> "270"). */
function DurationHoursMinutesInput({
    minutesValue,
    onChange,
}: {
    minutesValue: string;
    onChange: (totalMinutes: string) => void;
}) {
    const parsed = Number(minutesValue);
    const hasValue = minutesValue !== "" && Number.isFinite(parsed) && parsed >= 0;
    const hours = hasValue ? Math.floor(parsed / 60) : "";
    const mins = hasValue ? Math.round(parsed % 60) : "";

    const emit = (nextHoursRaw: string, nextMinsRaw: string) => {
        if (nextHoursRaw === "" && nextMinsRaw === "") {
            onChange("");
            return;
        }
        const h = Math.max(0, Math.floor(Number(nextHoursRaw) || 0));
        const m = Math.max(0, Math.min(59, Math.floor(Number(nextMinsRaw) || 0)));
        onChange(String(h * 60 + m));
    };

    return (
        <div className="grid grid-cols-2 gap-2">
            <div className="relative">
                <input
                    type="number"
                    min={0}
                    value={hours}
                    onChange={(e) => emit(e.target.value, mins === "" ? "0" : String(mins))}
                    placeholder="0"
                    aria-label="Duration hours"
                    className="w-full px-3 py-2 pr-8 rounded-lg text-[13px] outline-none transition-all"
                    style={{
                        background: "var(--input-background)",
                        border: "1px solid var(--border-light)",
                        color: "var(--text-primary)",
                    }}
                />
                <span
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] pointer-events-none"
                    style={{ color: "var(--text-tertiary)" }}
                >
                    hr
                </span>
            </div>
            <div className="relative">
                <input
                    type="number"
                    min={0}
                    max={59}
                    value={mins}
                    onChange={(e) => emit(hours === "" ? "0" : String(hours), e.target.value)}
                    placeholder="0"
                    aria-label="Duration minutes"
                    className="w-full px-3 py-2 pr-9 rounded-lg text-[13px] outline-none transition-all"
                    style={{
                        background: "var(--input-background)",
                        border: "1px solid var(--border-light)",
                        color: "var(--text-primary)",
                    }}
                />
                <span
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] pointer-events-none"
                    style={{ color: "var(--text-tertiary)" }}
                >
                    min
                </span>
            </div>
        </div>
    );
}

/** Extracts latitude & longitude from a pasted Google Maps link or "lat, lng" string. */
function parseGoogleMapsCoords(raw: string): { lat: string; lng: string } | null {
    let s = raw.trim();
    try {
        s = decodeURIComponent(s);
    } catch {
        // Keep raw string if malformed percent-encoding while typing
    }
    if (!s) return null;
    const patterns = [
        /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
        /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
        /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
        /\/search\/(-?\d+(?:\.\d+)?),\s*\+?(-?\d+(?:\.\d+)?)/i,
        /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/,
    ];
    for (const re of patterns) {
        const m = s.match(re);
        if (m) {
            const la = Number(m[1]);
            const ln = Number(m[2]);
            if (Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180) {
                return { lat: la.toFixed(6), lng: ln.toFixed(6) };
            }
        }
    }
    return null;
}

function isShortGoogleMapsUrl(raw: string): boolean {
    const s = raw.trim().toLowerCase();
    return /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.com|www\.google\.[a-z.]+\/maps|google\.[a-z.]+\/maps)/.test(s);
}

/** Reusable input: paste any Google Maps link (full or maps.app.goo.gl short share link) or lat, lng to auto-fill Latitude & Longitude. */
function GoogleMapsLinkInput({
    lat,
    lng,
    setLat,
    setLng,
}: {
    lat: string;
    lng: string;
    setLat: (value: string) => void;
    setLng: (value: string) => void;
}) {
    const [linkValue, setLinkValue] = useState("");
    const [resolving, setResolving] = useState(false);
    const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);

    const handleChange = async (value: string) => {
        setLinkValue(value);
        const trimmed = value.trim();
        if (!trimmed) {
            setStatusMsg(null);
            return;
        }

        // 1. Instant client-side extraction for full URLs & raw "lat, lng"
        const direct = parseGoogleMapsCoords(trimmed);
        if (direct) {
            setLat(direct.lat);
            setLng(direct.lng);
            setStatusMsg({ type: "ok", text: `Extracted coordinates: ${direct.lat}, ${direct.lng}` });
            return;
        }

        // 2. Server-side resolution for Google Maps Share short links (maps.app.goo.gl / goo.gl/maps)
        if (isShortGoogleMapsUrl(trimmed)) {
            setResolving(true);
            setStatusMsg(null);
            try {
                const res = await apiFetch<{ lat: string; lng: string }>("/listings/resolve-maps-link", {
                    method: "POST",
                    body: JSON.stringify({ url: trimmed }),
                });
                if (res?.lat && res?.lng) {
                    setLat(res.lat);
                    setLng(res.lng);
                    setStatusMsg({ type: "ok", text: `Extracted coordinates: ${res.lat}, ${res.lng}` });
                } else {
                    setStatusMsg({ type: "error", text: "Could not find coordinates in that Google Maps link." });
                }
            } catch (err: any) {
                setStatusMsg({
                    type: "error",
                    text: err?.message || "Could not resolve short link. Try right-clicking on Google Maps → Copy coordinates.",
                });
            } finally {
                setResolving(false);
            }
            return;
        }

        setStatusMsg({
            type: "error",
            text: "Paste a Google Maps Share link (maps.app.goo.gl/...), full Maps URL, or coordinates (e.g. 6.0329, 80.2168).",
        });
    };

    return (
        <div>
            <FieldLabel>Google Maps Link (Auto-fill Coordinates)</FieldLabel>
            <FormInput
                value={linkValue}
                onChange={handleChange}
                placeholder="Paste Google Maps Share link (https://maps.app.goo.gl/...) or full URL"
            />
            {resolving && (
                <p className="text-[11px] mt-1" style={{ color: "var(--accent-navy-light)" }}>
                    Resolving Google Maps link...
                </p>
            )}
            {!resolving && statusMsg?.type === "error" && (
                <p className="text-[11px] mt-1" style={{ color: "#d97706" }}>
                    {statusMsg.text}
                </p>
            )}
            {!resolving && lat && lng && (
                <p className="text-[11px] mt-1 flex items-center gap-2 text-emerald-500">
                    <span>✓ Pinned: {lat}, {lng}</span>
                    <a
                        href={`https://www.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(lng)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                        style={{ color: "var(--accent-navy-light)" }}
                    >
                        Preview on Google Maps ↗
                    </a>
                </p>
            )}
            {!resolving && !statusMsg && (!lat || !lng) && (
                <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                    Open Google Maps → click Share → Copy link (or copy coordinates) and paste here to auto-fill Latitude &amp; Longitude.
                </p>
            )}
        </div>
    );
}

export function BasicInfoTab({
    title,
    setTitle,
    active,
    setActive,
    description,
    setDescription,
}: {
    title: string;
    setTitle: (value: string) => void;
    active: boolean;
    setActive: (value: boolean) => void;
    description: string;
    setDescription: (value: string) => void;
}) {
    return (
        <SectionCard title="Basic Information">
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <FieldLabel required>Title</FieldLabel>
                    <FormInput value={title} onChange={setTitle} placeholder="Listing title" />
                </div>
                <div className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)" }}>
                    <div>
                        <p className="text-[12px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>Active listing</p>
                        <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Set whether the listing is visible to users.</p>
                    </div>
                    <Toggle value={active} onChange={setActive} />
                </div>
                <div className="col-span-2">
                    <FieldLabel>Description</FieldLabel>
                    <FormTextarea value={description} onChange={setDescription} rows={5} placeholder="Write a short description" />
                </div>
            </div>
        </SectionCard>
    );
}

export interface DestinationOption {
    id: string;
    name: string;
    destinationType?: string | null;
    latitude?: number | null;
    longitude?: number | null;
}

const DESTINATION_TYPE_OPTIONS: { value: string; label: string }[] = [
    { value: "city", label: "City / Town" },
    { value: "area", label: "Beach / Area" },
    { value: "attraction", label: "Attraction / Park" },
    { value: "airport", label: "Airport" },
    { value: "district", label: "District" },
    { value: "hotel_zone", label: "Hotel Zone" },
];

function formatDestinationTypeLabel(type?: string | null): string {
    if (!type) return "";
    const lower = type.toLowerCase();
    const match = DESTINATION_TYPE_OPTIONS.find((opt) => opt.value === lower);
    if (match) return match.label;
    return lower.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Where a Safari, Tour or Experience takes place.
 * Searchable combobox over platform destinations; Admins can also create a new destination inline
 * when no matching place exists.
 */
export function LocationSection({
    destinations,
    destinationsLoading,
    destinationId,
    setDestinationId,
    setDestination,
    onDestinationCreated,
    lat,
    setLat,
    lng,
    setLng,
}: {
    destinations: DestinationOption[];
    destinationsLoading: boolean;
    destinationId: string;
    setDestinationId: (id: string) => void;
    setDestination: (name: string) => void;
    onDestinationCreated?: (destination: DestinationOption) => void;
    lat: string;
    setLat: (value: string) => void;
    lng: string;
    setLng: (value: string) => void;
}) {
    const { effectiveUser } = useAuth();
    const isAdmin = effectiveUser?.role === "admin";

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [creating, setCreating] = useState(false);
    const [newName, setNewName] = useState("");
    const [newType, setNewType] = useState("city");
    const [newLat, setNewLat] = useState("");
    const [newLng, setNewLng] = useState("");
    const [savingNew, setSavingNew] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const selected = destinations.find((option) => option.id === destinationId);

    useEffect(() => {
        if (!open) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [open]);

    useEffect(() => {
        if (open) {
            setTimeout(() => searchInputRef.current?.focus(), 0);
        } else {
            setQuery("");
        }
    }, [open]);

    const chooseOption = (option: DestinationOption) => {
        setDestinationId(option.id);
        setDestination(option.name);
        // Start the map position from the destination, but never overwrite coordinates that were already entered.
        if (!lat.trim() && !lng.trim() && option.latitude != null && option.longitude != null) {
            setLat(String(option.latitude));
            setLng(String(option.longitude));
        }
        setOpen(false);
        setCreating(false);
        setCreateError(null);
    };

    const trimmedQuery = query.trim();
    const lowerQuery = trimmedQuery.toLowerCase();
    const filteredDestinations = trimmedQuery
        ? destinations.filter(
              (item) =>
                  item.name.toLowerCase().includes(lowerQuery) ||
                  formatDestinationTypeLabel(item.destinationType).toLowerCase().includes(lowerQuery),
          )
        : destinations;

    const exactMatchExists = trimmedQuery
        ? destinations.some((item) => item.name.trim().toLowerCase() === lowerQuery)
        : false;

    const startCreateInline = (prefill: string) => {
        setNewName(prefill.trim());
        setNewType("city");
        setNewLat(lat.trim());
        setNewLng(lng.trim());
        setCreateError(null);
        setCreating(true);
        setOpen(false);
    };

    const handleCreateDestination = async () => {
        const cleanName = newName.trim();
        if (cleanName.length < 2) {
            setCreateError("Please enter a destination name (at least 2 characters).");
            return;
        }
        const parsedLat = newLat.trim() !== "" ? Number(newLat) : undefined;
        const parsedLng = newLng.trim() !== "" ? Number(newLng) : undefined;
        if ((newLat.trim() !== "" && !Number.isFinite(parsedLat)) || (newLng.trim() !== "" && !Number.isFinite(parsedLng))) {
            setCreateError("Latitude and longitude must be valid numbers.");
            return;
        }
        if (parsedLat !== undefined && (parsedLat < -90 || parsedLat > 90)) {
            setCreateError("Latitude must be between -90 and 90.");
            return;
        }
        if (parsedLng !== undefined && (parsedLng < -180 || parsedLng > 180)) {
            setCreateError("Longitude must be between -180 and 180.");
            return;
        }

        setSavingNew(true);
        setCreateError(null);
        try {
            const created = await apiFetch<any>("/admin/destinations", {
                method: "POST",
                body: JSON.stringify({
                    name: cleanName,
                    destinationType: newType,
                    ...(parsedLat !== undefined ? { latitude: parsedLat } : {}),
                    ...(parsedLng !== undefined ? { longitude: parsedLng } : {}),
                }),
            });
            const option: DestinationOption = {
                id: created.id,
                name: created.name,
                destinationType: created.destinationType ?? created.destination_type ?? newType,
                latitude: created.latitude ?? null,
                longitude: created.longitude ?? null,
            };
            onDestinationCreated?.(option);
            chooseOption(option);
        } catch (err: any) {
            setCreateError(err?.message || "Could not create destination. Please try again.");
        } finally {
            setSavingNew(false);
        }
    };

    return (
        <SectionCard title="Location">
            <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2" ref={containerRef}>
                    <div className="flex items-center justify-between mb-1">
                        <FieldLabel required>Destination</FieldLabel>
                        {isAdmin && !creating && (
                            <button
                                type="button"
                                onClick={() => startCreateInline(trimmedQuery)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium transition-opacity hover:opacity-80"
                                style={{ color: "var(--accent-navy-light)" }}
                            >
                                <Plus size={12} />
                                Add new place
                            </button>
                        )}
                    </div>

                    {destinationsLoading ? (
                        <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>Loading destinations…</p>
                    ) : (
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setOpen((prev) => !prev)}
                                className="w-full px-3 py-2 rounded-lg text-[13px] flex items-center justify-between gap-2 text-left transition-colors"
                                style={{
                                    background: "var(--input-background)",
                                    border: `1px solid ${open ? "var(--accent-navy-light)" : "var(--border-light)"}`,
                                    color: selected ? "var(--text-primary)" : "var(--text-tertiary)",
                                }}
                            >
                                <span className="flex items-center gap-2 truncate">
                                    <MapPin size={14} className="shrink-0 opacity-70" />
                                    <span className="truncate">
                                        {selected ? selected.name : "Search and choose a destination…"}
                                    </span>
                                    {selected?.destinationType && (
                                        <span
                                            className="text-[10px] px-1.5 py-0.5 rounded-md shrink-0"
                                            style={{
                                                background: "var(--active-overlay)",
                                                color: "var(--text-secondary)",
                                            }}
                                        >
                                            {formatDestinationTypeLabel(selected.destinationType)}
                                        </span>
                                    )}
                                </span>
                                <ChevronDown
                                    size={15}
                                    className="shrink-0 transition-transform"
                                    style={{
                                        color: "var(--text-tertiary)",
                                        transform: open ? "rotate(180deg)" : "rotate(0deg)",
                                    }}
                                />
                            </button>

                            {open && (
                                <div
                                    className="absolute left-0 right-0 top-full mt-1.5 rounded-xl z-40 overflow-hidden shadow-2xl"
                                    style={{
                                        background: "var(--bg-panel)",
                                        border: "1px solid var(--border-light)",
                                    }}
                                >
                                    <div className="p-2 border-b" style={{ borderColor: "var(--border-light)" }}>
                                        <div
                                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg"
                                            style={{
                                                background: "var(--input-background)",
                                                border: "1px solid var(--border-light)",
                                            }}
                                        >
                                            <Search size={14} style={{ color: "var(--text-tertiary)" }} className="shrink-0" />
                                            <input
                                                ref={searchInputRef}
                                                type="text"
                                                value={query}
                                                onChange={(e) => setQuery(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Escape") {
                                                        setOpen(false);
                                                    } else if (e.key === "Enter") {
                                                        e.preventDefault();
                                                        if (filteredDestinations.length === 1) {
                                                            chooseOption(filteredDestinations[0]);
                                                        } else if (isAdmin && trimmedQuery.length >= 2 && !exactMatchExists) {
                                                            startCreateInline(trimmedQuery);
                                                        }
                                                    }
                                                }}
                                                placeholder="Type to search Sri Lanka destinations…"
                                                className="w-full bg-transparent text-[12px] outline-none"
                                                style={{ color: "var(--text-primary)" }}
                                            />
                                            {query && (
                                                <button
                                                    type="button"
                                                    onClick={() => setQuery("")}
                                                    className="opacity-70 hover:opacity-100"
                                                    style={{ color: "var(--text-secondary)" }}
                                                >
                                                    <X size={13} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="max-h-60 overflow-y-auto py-1">
                                        {filteredDestinations.length === 0 ? (
                                            <div className="px-3 py-3 text-center">
                                                <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                                                    No destination found matching “{trimmedQuery}”.
                                                </p>
                                            </div>
                                        ) : (
                                            filteredDestinations.map((option) => {
                                                const isSelected = option.id === destinationId;
                                                return (
                                                    <button
                                                        key={option.id}
                                                        type="button"
                                                        onClick={() => chooseOption(option)}
                                                        className="w-full px-3 py-2 text-left text-[12px] flex items-center justify-between gap-2 transition-colors hover:bg-white/5"
                                                        style={{
                                                            background: isSelected ? "var(--active-overlay)" : undefined,
                                                            color: "var(--text-primary)",
                                                        }}
                                                    >
                                                        <span className="flex items-center gap-2 truncate">
                                                            <MapPin size={12} style={{ color: isSelected ? "var(--accent-navy-light)" : "var(--text-tertiary)" }} className="shrink-0" />
                                                            <span className="truncate font-medium">{option.name}</span>
                                                            {option.destinationType && (
                                                                <span
                                                                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                                                                    style={{
                                                                        background: "var(--input-background)",
                                                                        color: "var(--text-tertiary)",
                                                                    }}
                                                                >
                                                                    {formatDestinationTypeLabel(option.destinationType)}
                                                                </span>
                                                            )}
                                                        </span>
                                                        {isSelected && <Check size={13} style={{ color: "var(--accent-navy-light)" }} className="shrink-0" />}
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>

                                    {isAdmin && trimmedQuery.length >= 2 && !exactMatchExists && (
                                        <div className="p-2 border-t" style={{ borderColor: "var(--border-light)" }}>
                                            <button
                                                type="button"
                                                onClick={() => startCreateInline(trimmedQuery)}
                                                className="w-full px-3 py-2 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90"
                                                style={{
                                                    background: "var(--active-overlay)",
                                                    color: "var(--accent-navy-light)",
                                                    border: "1px solid var(--border-accent)",
                                                }}
                                            >
                                                <Plus size={14} />
                                                Add “{trimmedQuery}” as a new destination
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {isAdmin && creating && (
                        <div
                            className="mt-3 p-3.5 rounded-xl space-y-3"
                            style={{
                                background: "var(--input-background)",
                                border: "1px solid var(--border-accent)",
                            }}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[12px] font-semibold flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}>
                                    <Plus size={13} style={{ color: "var(--accent-navy-light)" }} />
                                    Add New Destination
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCreating(false);
                                        setCreateError(null);
                                    }}
                                    className="opacity-70 hover:opacity-100"
                                    style={{ color: "var(--text-tertiary)" }}
                                >
                                    <X size={14} />
                                </button>
                            </div>

                            {createError && (
                                <p className="text-[11px] px-2.5 py-1.5 rounded-lg" style={{ background: "rgba(239,68,68,0.1)", color: "#ef4444" }}>
                                    {createError}
                                </p>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <FieldLabel required>Place Name</FieldLabel>
                                    <FormInput value={newName} onChange={setNewName} placeholder="e.g. Hiriketiya" />
                                </div>
                                <div>
                                    <FieldLabel>Type</FieldLabel>
                                    <select
                                        value={newType}
                                        onChange={(e) => setNewType(e.target.value)}
                                        className="w-full px-3 py-2 rounded-lg text-[13px] outline-none"
                                        style={{
                                            background: "var(--bg-panel)",
                                            border: "1px solid var(--border-light)",
                                            color: "var(--text-primary)",
                                        }}
                                    >
                                        {DESTINATION_TYPE_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <FieldLabel>Latitude (optional)</FieldLabel>
                                    <FormInput value={newLat} onChange={setNewLat} placeholder="e.g. 5.9636" />
                                </div>
                                <div>
                                    <FieldLabel>Longitude (optional)</FieldLabel>
                                    <FormInput value={newLng} onChange={setNewLng} placeholder="e.g. 80.7069" />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCreating(false);
                                        setCreateError(null);
                                    }}
                                    className="px-3 py-1.5 rounded-lg text-[12px]"
                                    style={{ color: "var(--text-secondary)" }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={savingNew}
                                    onClick={handleCreateDestination}
                                    className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium text-white disabled:opacity-50"
                                    style={{
                                        background: "linear-gradient(135deg, var(--accent-navy-dark), var(--accent-navy))",
                                    }}
                                >
                                    {savingNew ? "Saving…" : "Save & Select"}
                                </button>
                            </div>
                        </div>
                    )}

                    <p className="text-[11px] mt-1.5" style={{ color: "var(--text-tertiary)" }}>
                        Guests find this listing under the destination you choose.
                    </p>
                </div>
                <div className="col-span-2">
                    <GoogleMapsLinkInput lat={lat} lng={lng} setLat={setLat} setLng={setLng} />
                </div>
                <div>
                    <FieldLabel>Latitude</FieldLabel>
                    <FormInput value={lat} onChange={setLat} placeholder="e.g. 6.3728" />
                </div>
                <div>
                    <FieldLabel>Longitude</FieldLabel>
                    <FormInput value={lng} onChange={setLng} placeholder="e.g. 81.5156" />
                </div>
                <p className="col-span-2 text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                    Map position is optional, but enter both numbers or leave both empty.
                </p>
            </div>
        </SectionCard>
    );
}

export function DestinationTab({
    destination,
    setDestination,
    lat,
    setLat,
    lng,
    setLng,
}: {
    destination: string;
    setDestination: (value: string) => void;
    lat: string;
    setLat: (value: string) => void;
    lng: string;
    setLng: (value: string) => void;
}) {
    return (
        <SectionCard title="Destination">
            <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                    <FieldLabel required>Destination</FieldLabel>
                    <FormInput value={destination} onChange={setDestination} placeholder="Destination" />
                </div>
                <div className="col-span-2">
                    <GoogleMapsLinkInput lat={lat} lng={lng} setLat={setLat} setLng={setLng} />
                </div>
                <div>
                    <FieldLabel>Latitude</FieldLabel>
                    <FormInput value={lat} onChange={setLat} placeholder="Latitude" />
                </div>
                <div>
                    <FieldLabel>Longitude</FieldLabel>
                    <FormInput value={lng} onChange={setLng} placeholder="Longitude" />
                </div>
            </div>
        </SectionCard>
    );
}

/** `profileMode` hides the name and location inputs, which the Stay drawer edits in its own "Property & contact" section. */
export function MediaTab({ profileMode = false }: { profileMode?: boolean } = {}) {
    const setDraft = useListingDraftStore((s) => s.setDraft);
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const draftPropertyDetails = draftCategoryData.propertyDetails ?? {};
    const [breakfastIncluded, setBreakfastIncluded] = useState(Boolean(draftPropertyDetails.breakfastIncluded ?? false));
    const [mealPlans, setMealPlans] = useState<string[]>(() => {
        if (Array.isArray(draftPropertyDetails.mealPlans) && draftPropertyDetails.mealPlans.length > 0) {
            return draftPropertyDetails.mealPlans;
        }
        return draftPropertyDetails.breakfastIncluded ? ["bed_and_breakfast"] : ["room_only"];
    });
    const [childrenAllowed, setChildrenAllowed] = useState<boolean>(
        draftPropertyDetails.childrenPolicy?.childrenAllowed ?? true
    );
    const [freeChildAge, setFreeChildAge] = useState<string>(
        String(draftPropertyDetails.childrenPolicy?.freeUnderAge ?? "6")
    );
    const [extraBedAvailable, setExtraBedAvailable] = useState<boolean>(
        Boolean(draftPropertyDetails.childrenPolicy?.extraBedAvailable ?? false)
    );
    const [extraBedFee, setExtraBedFee] = useState<string>(
        String(draftPropertyDetails.childrenPolicy?.extraBedFee ?? "")
    );
    const [cribAvailable, setCribAvailable] = useState<boolean>(
        Boolean(draftPropertyDetails.childrenPolicy?.cribAvailable ?? false)
    );
    const [cancellationPolicy, setCancellationPolicy] = useState<string>(
        String(draftPropertyDetails.cancellationPolicy ?? "flexible_24h")
    );
    const [sltdaNumber, setSltdaNumber] = useState<string>(
        String(draftPropertyDetails.sltdaRegistrationNumber ?? "")
    );
    const [propertyLocation, setPropertyLocation] = useState(String(draftPropertyDetails.propertyLocation ?? ""));
    const [propertyName, setPropertyName] = useState(String(draftPropertyDetails.propertyName ?? ""));
    const [parking, setParking] = useState(Boolean(draftPropertyDetails.parking ?? true));
    const [langs, setLangs] = useState<string[]>(() => draftPropertyDetails.languages ?? []);
    const [houseRules, setHouseRules] = useState<Record<string, boolean>>(() => {
        const savedRules = draftPropertyDetails.houseRules ?? {};
        return Object.fromEntries(
            Object.keys(DEFAULT_HOUSE_RULES).map((key) => [key, Boolean(savedRules[key] ?? DEFAULT_HOUSE_RULES[key as keyof typeof DEFAULT_HOUSE_RULES])]),
        );
    });
    const [checkInTime, setCheckInTime] = useState(String(draftPropertyDetails.checkInTime ?? (profileMode ? "14:00" : "")));
    const [checkOutTime, setCheckOutTime] = useState(String(draftPropertyDetails.checkOutTime ?? (profileMode ? "11:00" : "")));

    const [hpProperty, setHpProperty] = useState<boolean>(draftCategoryData.hostProfile?.property ?? false);
    const [hpHost, setHpHost] = useState<boolean>(draftCategoryData.hostProfile?.host ?? false);
    const [hpNeighborhood, setHpNeighborhood] = useState<boolean>(draftCategoryData.hostProfile?.neighborhood ?? false);
    const [hpAbout, setHpAbout] = useState<string>(draftCategoryData.hostProfile?.aboutNeighborhood ?? "");
    const [hpNone, setHpNone] = useState<boolean>(draftCategoryData.hostProfile?.none ?? false);

    const toggleMealPlan = (planId: string) => {
        setMealPlans((prev) => {
            const exists = prev.includes(planId);
            const next = exists ? prev.filter((id) => id !== planId) : [...prev, planId];
            const safeNext = next.length > 0 ? next : ["room_only"];
            setBreakfastIncluded(
                safeNext.some((id) => ["bed_and_breakfast", "half_board", "full_board", "all_inclusive"].includes(id))
            );
            return safeNext;
        });
    };

    useEffect(() => {
        setDraft({
            categoryData: {
                ...(useListingDraftStore.getState().categoryData || {}),
                propertyDetails: {
                    propertyLocation,
                    propertyName,
                    breakfastIncluded,
                    mealPlans,
                    childrenPolicy: {
                        childrenAllowed,
                        freeUnderAge: freeChildAge ? Number(freeChildAge) : null,
                        extraBedAvailable,
                        extraBedFee: extraBedAvailable && extraBedFee ? Number(extraBedFee) : null,
                        cribAvailable,
                    },
                    cancellationPolicy,
                    sltdaRegistrationNumber: sltdaNumber.trim() || null,
                    parking,
                    languages: langs,
                    houseRules,
                    checkInTime,
                    checkOutTime,
                },
                hostProfile: { property: hpProperty, host: hpHost, neighborhood: hpNeighborhood, aboutNeighborhood: hpAbout, none: hpNone },
            },
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        propertyLocation, propertyName, breakfastIncluded, mealPlans,
        childrenAllowed, freeChildAge, extraBedAvailable, extraBedFee, cribAvailable,
        cancellationPolicy, sltdaNumber,
        parking, langs, houseRules, checkInTime, checkOutTime,
        hpProperty, hpHost, hpNeighborhood, hpAbout, hpNone,
    ]);

    return (
        <div>
            <SectionCard title="Property Details">
                <div className="grid grid-cols-2 gap-4 mb-4">
                    {!profileMode && (
                        <div>
                            <FieldLabel required>Where is the property</FieldLabel>
                            <FormInput value={propertyLocation} onChange={setPropertyLocation} placeholder="City, area" />
                        </div>
                    )}
                    <div>
                        <FieldLabel>Breakfast included</FieldLabel>
                        <div className="flex items-center gap-3 h-9">
                            <Toggle
                                value={breakfastIncluded}
                                onChange={(val) => {
                                    setBreakfastIncluded(val);
                                    if (val && !mealPlans.some((p) => p !== "room_only")) {
                                        setMealPlans(["bed_and_breakfast"]);
                                    } else if (!val) {
                                        setMealPlans(["room_only"]);
                                    }
                                }}
                            />
                        </div>
                    </div>
                    {!profileMode && (
                        <div>
                            <FieldLabel required>Property Name</FieldLabel>
                            <FormInput value={propertyName} onChange={setPropertyName} placeholder="Name" />
                        </div>
                    )}
                    <div>
                        <FieldLabel>Parking available</FieldLabel>
                        <div className="flex items-center gap-3 h-9">
                            <Toggle value={parking} onChange={setParking} />
                        </div>
                    </div>
                </div>

                {/* Standard Meal Plans */}
                <div className="mb-4">
                    <FieldLabel>Meal Plans Offered</FieldLabel>
                    <p className="text-[11px] mb-2" style={{ color: "var(--text-tertiary)" }}>
                        Select all meal plans available at your property (Booking.com / Agoda standard).
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {STAY_MEAL_PLAN_OPTIONS.map((plan) => {
                            const active = mealPlans.includes(plan.id);
                            return (
                                <button
                                    key={plan.id}
                                    type="button"
                                    onClick={() => toggleMealPlan(plan.id)}
                                    className="px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all"
                                    style={{
                                        background: active ? "var(--active-overlay)" : "var(--input-background)",
                                        border: active ? "1px solid var(--accent-navy-light)" : "1px solid var(--border-light)",
                                        color: active ? "var(--text-primary)" : "var(--text-secondary)",
                                    }}
                                >
                                    {active ? "✓ " : ""}{plan.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                        <FieldLabel>Languages</FieldLabel>
                        <TagInput tags={langs} onChange={setLangs} placeholder="Add language..." />
                    </div>
                    <div>
                        <FieldLabel>House Rules</FieldLabel>
                        <div className="grid grid-cols-1 gap-2">
                            {Object.keys(houseRules).map((key) => (
                                <label key={key} className="flex items-center gap-2 text-[13px]">
                                    <input
                                        type="checkbox"
                                        checked={houseRules[key]}
                                        onChange={(e) => setHouseRules({ ...houseRules, [key]: e.target.checked })}
                                    />
                                    <span style={{ color: "var(--text-secondary)" }}>{key}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <FieldLabel required>Check-in Time</FieldLabel>
                        <FormInput value={checkInTime} onChange={setCheckInTime} type="time" />
                    </div>
                    <div>
                        <FieldLabel required>Check-out Time</FieldLabel>
                        <FormInput value={checkOutTime} onChange={setCheckOutTime} type="time" />
                    </div>
                </div>
            </SectionCard>

            {/* Children & Extra Bed Policy */}
            <SectionCard title="Children & Extra Bed Policy">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex items-center justify-between rounded-lg px-3.5 py-2.5" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}>
                        <div>
                            <p className="text-[12px] font-semibold" style={{ color: "var(--text-primary)" }}>Children allowed</p>
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Welcome guests traveling with children</p>
                        </div>
                        <Toggle value={childrenAllowed} onChange={setChildrenAllowed} />
                    </div>
                    {childrenAllowed && (
                        <div>
                            <FieldLabel>Children stay free up to age</FieldLabel>
                            <FormInput value={freeChildAge} onChange={setFreeChildAge} type="number" placeholder="e.g. 6" />
                        </div>
                    )}
                    <div className="flex items-center justify-between rounded-lg px-3.5 py-2.5" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}>
                        <div>
                            <p className="text-[12px] font-semibold" style={{ color: "var(--text-primary)" }}>Extra bed available</p>
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Can add an extra rollaway bed on request</p>
                        </div>
                        <Toggle value={extraBedAvailable} onChange={setExtraBedAvailable} />
                    </div>
                    {extraBedAvailable && (
                        <div>
                            <FieldLabel>Extra bed fee per night (optional)</FieldLabel>
                            <FormInput value={extraBedFee} onChange={setExtraBedFee} type="number" placeholder="e.g. 3500" />
                        </div>
                    )}
                    <div className="flex items-center justify-between rounded-lg px-3.5 py-2.5" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}>
                        <div>
                            <p className="text-[12px] font-semibold" style={{ color: "var(--text-primary)" }}>Baby cot / crib available</p>
                            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Provide infant crib on request</p>
                        </div>
                        <Toggle value={cribAvailable} onChange={setCribAvailable} />
                    </div>
                </div>
            </SectionCard>

            {/* Cancellation Policy */}
            <SectionCard title="Cancellation Policy">
                <p className="text-[11px] mb-3" style={{ color: "var(--text-tertiary)" }}>
                    Choose the standard cancellation rule shown to guests at booking and checkout.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {STAY_CANCELLATION_OPTIONS.map((opt) => {
                        const selected = cancellationPolicy === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setCancellationPolicy(opt.id)}
                                className="rounded-xl px-3.5 py-3 text-left transition-all"
                                style={{
                                    background: selected ? "var(--active-overlay)" : "var(--bg-card)",
                                    border: selected ? "1px solid var(--accent-navy-light)" : "1px solid var(--border-light)",
                                }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>{opt.label}</span>
                                    {selected && <span className="text-[11px] font-bold text-emerald-500">Selected</span>}
                                </div>
                                <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>{opt.desc}</p>
                            </button>
                        );
                    })}
                </div>
            </SectionCard>

            {/* SLTDA Verification (Recommended) */}
            <SectionCard title="SLTDA Verification (Recommended)">
                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <FieldLabel>SLTDA Registration Number</FieldLabel>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500">
                            Recommended for Verified Badge
                        </span>
                    </div>
                    <FormInput
                        value={sltdaNumber}
                        onChange={setSltdaNumber}
                        placeholder="e.g. SLTDA/SQA/HTL/01234"
                    />
                    <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                        Enter your Sri Lanka Tourism Development Authority (SLTDA) registration number so our team can verify your property and display the SLTDA Verified badge to travelers.
                    </p>
                </div>
            </SectionCard>

            {/* Rooms section moved to StayDetails to avoid duplicate handlers */}

            <SectionCard title="Host profile">
                <div style={{ color: "var(--text-secondary)" }} className="mb-3">
                    <p className="text-[12px] mb-2">Help your listing stand out by telling potential guests a little more about yourself, your property, and your neighborhood. This info will appear on your property page.</p>
                </div>

                <div className="space-y-3 mb-3">
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={hpProperty} onChange={(e) => setHpProperty(e.target.checked)} />
                        <p className="text-[12px] mb-2">The property</p>
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={hpHost} onChange={(e) => setHpHost(e.target.checked)} />
                        <p className="text-[12px] mb-2">The host</p>
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={hpNeighborhood} onChange={(e) => setHpNeighborhood(e.target.checked)} />
                        <p className="text-[12px] mb-2">The neighborhood</p>
                    </label>
                </div>

                <div className="mb-3">
                    <div className="flex items-center justify-between">
                        <FieldLabel>About the neighborhood</FieldLabel>
                        <div className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>{Math.min(hpAbout.length, 1200)} / 1200</div>
                    </div>
                    <FormTextarea value={hpAbout} onChange={setHpAbout} rows={4} placeholder="Tell guests about the neighborhood" />
                </div>

                <div>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={hpNone} onChange={(e) => setHpNone(e.target.checked)} />
                        <span className="text-[12px] mb-2">None of the above / I'll add these later</span>
                    </label>
                </div>
            </SectionCard>
        </div>
    );
}

export function PricingTab({
    variants,
    setVariants,
}: {
    variants: PricingVariant[];
    setVariants: (v: PricingVariant[]) => void;
}) {
    const addVariant = () => {
        const isFirst = variants.length === 0;
        setVariants([
            ...variants,
            {
                id: `var_${Date.now()}`,
                name: `Option ${variants.length + 1}`,
                unit: "Per Person",
                minCapacity: "1",
                maxCapacity: "6",
                price: "100",
                currency: "LKR",
                priority: variants.length + 1,
                isDefault: isFirst,
            },
        ]);
    };

    const removeVariant = (id: string) => {
        const next = variants.filter((v) => v.id !== id);
        if (next.length > 0 && !next.some((v) => v.isDefault)) {
            next[0] = { ...next[0], isDefault: true };
        }
        setVariants(next);
    };
    const updateVariant = (id: string, updates: Partial<PricingVariant>) =>
        setVariants(variants.map((v) => (v.id === id ? { ...v, ...updates } : v)));

    return (
        <div>
            <div className="flex items-center justify-between mb-4">
                <button
                    onClick={addVariant}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] transition-all"
                    style={{
                        background: "var(--active-overlay)",
                        color: "var(--accent-navy-light)",
                        border: "1px solid var(--border-accent)",
                    }}
                >
                    <Plus size={12} />
                    Add price option
                </button>
            </div>

            <div className="space-y-3">
                {variants.map((variant) => (
                    <div
                        key={variant.id}
                        className="rounded-xl p-4"
                        style={{
                            background: "var(--input-background)",
                            border: "1px solid var(--border-light)",
                        }}
                    >
                        <div className="flex items-center gap-3 mb-4">
                            <GripVertical size={14} style={{ color: "var(--text-tertiary)" }} className="cursor-grab" />
                            <input
                                value={variant.name}
                                onChange={(e) => updateVariant(variant.id, { name: e.target.value })}
                                aria-label="Price option name"
                                placeholder="Name this option, e.g. Standard or Private"
                                className="flex-1 bg-transparent outline-none text-[14px]"
                                style={{ color: "var(--text-primary)", fontWeight: 500 }}
                            />
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() =>
                                        setVariants(
                                            variants.map((v) => ({ ...v, isDefault: v.id === variant.id }))
                                        )
                                    }
                                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] transition-all"
                                    style={
                                        variant.isDefault
                                            ? { background: "var(--active-overlay)", color: "var(--accent-navy-light)", border: "1px solid var(--border-accent)" }
                                            : { color: "var(--text-tertiary)", border: "1px solid var(--border-light)" }
                                    }
                                >
                                    {variant.isDefault ? <Check size={10} /> : null}
                                    {variant.isDefault ? "Default" : "Set Default"}
                                </button>
                                {!variant.isDefault && (
                                    <button
                                        type="button"
                                        aria-label={`Remove ${variant.name || "price option"}`}
                                        onClick={() => removeVariant(variant.id)}
                                        className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
                                        style={{ color: "var(--text-secondary)" }}
                                        onMouseEnter={(e) => {
                                            (e.currentTarget as HTMLElement).style.background = "var(--hover-overlay)";
                                            (e.currentTarget as HTMLElement).style.color = "var(--error)";
                                        }}
                                        onMouseLeave={(e) => {
                                            (e.currentTarget as HTMLElement).style.background = "transparent";
                                            (e.currentTarget as HTMLElement).style.color = "var(--text-secondary)";
                                        }}
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <FieldLabel>Booking Unit</FieldLabel>
                                <SelectField
                                    value={variant.unit}
                                    onChange={(v) => updateVariant(variant.id, { unit: v })}
                                    options={BOOKING_UNITS}
                                />
                            </div>
                            <div>
                                <FieldLabel>Min Capacity</FieldLabel>
                                <FormInput
                                    value={variant.minCapacity}
                                    onChange={(v) => updateVariant(variant.id, { minCapacity: v })}
                                    type="number"
                                    placeholder="1"
                                />
                            </div>
                            <div>
                                <FieldLabel>Max Capacity</FieldLabel>
                                <FormInput
                                    value={variant.maxCapacity}
                                    onChange={(v) => updateVariant(variant.id, { maxCapacity: v })}
                                    type="number"
                                    placeholder="6"
                                />
                            </div>
                            <div>
                                <FieldLabel>Price</FieldLabel>
                                <FormInput
                                    value={variant.price}
                                    onChange={(v) => updateVariant(variant.id, { price: v })}
                                    type="number"
                                    placeholder="0.00"
                                />
                            </div>
                            <div>
                                <FieldLabel>Currency</FieldLabel>
                                <SelectField
                                    value="LKR"
                                    onChange={() => updateVariant(variant.id, { currency: "LKR" })}
                                    options={CURRENCIES}
                                />
                            </div>
                            <div>
                                <FieldLabel>Priority</FieldLabel>
                                <FormInput
                                    value={String(variant.priority)}
                                    onChange={(v) => updateVariant(variant.id, { priority: Number(v) })}
                                    type="number"
                                    placeholder="1"
                                />
                            </div>
                            <div className="col-span-2">
                                <FieldLabel>Daily Available Units / Spots</FieldLabel>
                                <FormInput
                                    value={variant.availableUnits ?? ""}
                                    onChange={(v) => updateVariant(variant.id, { availableUnits: v })}
                                    type="number"
                                    placeholder="e.g. 2 boats / 10 spots"
                                />
                            </div>
                            <div>
                                <FieldLabel>Child / Youth Price (optional)</FieldLabel>
                                <FormInput
                                    value={variant.childPrice ?? ""}
                                    onChange={(v) => updateVariant(variant.id, { childPrice: v })}
                                    type="number"
                                    placeholder="Leave empty if same"
                                />
                            </div>
                            <div className="col-span-3">
                                <FieldLabel>Package Description (optional)</FieldLabel>
                                <FormInput
                                    value={variant.description ?? ""}
                                    onChange={(v) => updateVariant(variant.id, { description: v })}
                                    placeholder="What makes this tier unique? e.g. Shared boat + breakfast, or Tandem jump + GoPro video"
                                />
                            </div>
                            <div className="col-span-3">
                                <FieldLabel>Package Inclusions / Add-ons (optional)</FieldLabel>
                                <TagInput
                                    tags={variant.inclusions ?? []}
                                    onChange={(tags) => updateVariant(variant.id, { inclusions: tags })}
                                    placeholder="e.g. GoPro Video, Breakfast, Safety Gear..."
                                />
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export interface SafariCustomTimeSlot {
  id: string;
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
  category: string;  // Auto-classified: "Early Dawn" | "Morning" | "Midday" | "Afternoon" | "Evening" | "Full Day"
  label: string;     // e.g. "Morning (06:00 AM – 10:00 AM)"
  durationLabel: string; // e.g. "4 Hours" or "30 Mins"
  enabled: boolean;
}

export interface SafariPackageOptionItem {
  id: string;
  slotId?: string;
  name: string;
  type: "private_jeep" | "shared_seat" | "full_day";
  price: number;
  currency: string;
  capacityMax: number;
  /** Number of vehicles/sets available per day for this package (drives calendar availability). */
  availableUnits?: number;
  timeSlot: string;
  startTime?: string;
  endTime?: string;
  durationLabel: string;
  description: string;
  includesParkFees: boolean;
}

function format12HourTime(hhmm: string): string {
  const [hRaw, mRaw] = (hhmm || "06:00").split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm || "";
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`;
}

function classifySafariTimeSlot(startTime: string, endTime: string): {
  category: string;
  durationLabel: string;
  label: string;
} {
  const [sh, sm] = (startTime || "06:00").split(":").map(Number);
  const [eh, em] = (endTime || "10:00").split(":").map(Number);
  const startMins = (Number.isFinite(sh) ? sh : 6) * 60 + (Number.isFinite(sm) ? sm : 0);
  let endMins = (Number.isFinite(eh) ? eh : 10) * 60 + (Number.isFinite(em) ? em : 0);
  if (endMins <= startMins) endMins += 24 * 60;
  const diff = endMins - startMins;

  let category = "Morning";
  if (diff >= 8 * 60) {
    category = "Full Day";
  } else if (startMins < 6 * 60) {
    category = "Early Dawn";
  } else if (startMins < 11 * 60) {
    category = "Morning";
  } else if (startMins < 14 * 60) {
    category = "Midday";
  } else if (startMins < 17 * 60 + 30) {
    category = "Afternoon";
  } else {
    category = "Evening";
  }

  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  const durationParts: string[] = [];
  if (hrs > 0) durationParts.push(`${hrs} ${hrs === 1 ? "Hour" : "Hours"}`);
  if (mins > 0) durationParts.push(`${mins} ${mins === 1 ? "Min" : "Mins"}`);
  const durationShort = durationParts.join(" ") || "30 Mins";
  const rangeStr = `${format12HourTime(startTime)} – ${format12HourTime(endTime)}`;

  return {
    category,
    durationLabel: `${durationShort} (${rangeStr})`,
    label: `${category} (${rangeStr})`,
  };
}

export const ACTIVITY_AGE_OPTIONS = ["All Ages", "3+", "5+", "8+", "12+", "16+", "18+"];

/** Shared clickable tick button used across Safari & Experience forms. */
function ActivityTickButton({
    label,
    checked,
    onToggle,
    className = "",
}: {
    label: string;
    checked: boolean;
    onToggle: () => void;
    className?: string;
}) {
    return (
        <button
            type="button"
            onClick={onToggle}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[12px] font-medium transition-all text-left ${className}`}
            style={{
                background: checked ? "var(--active-overlay)" : "var(--input-background)",
                border: checked ? "1px solid var(--border-accent)" : "1px solid var(--border-light)",
                color: checked ? "var(--text-primary)" : "var(--text-secondary)",
            }}
        >
            <span
                className="w-4 h-4 rounded flex items-center justify-center shrink-0 text-[10px]"
                style={{
                    background: checked ? "var(--accent-navy)" : "transparent",
                    border: checked ? "1px solid var(--accent-navy-light)" : "1px solid var(--border-medium)",
                    color: "white",
                }}
            >
                {checked ? "✓" : ""}
            </span>
            <span>{label}</span>
        </button>
    );
}

/** Shared Start/End Time Slots builder used identically by both Safari and Experience. */
function ActivityTimeSlotsCard({
    title,
    subtitle,
    slots,
    onChange,
    minOne = false,
    defaultStart = "08:00",
    defaultEnd = "11:00",
}: {
    title?: string;
    subtitle: string;
    slots: SafariCustomTimeSlot[];
    onChange: (next: SafariCustomTimeSlot[]) => void;
    minOne?: boolean;
    defaultStart?: string;
    defaultEnd?: string;
}) {
    const [newStart, setNewStart] = useState(defaultStart);
    const [newEnd, setNewEnd] = useState(defaultEnd);
    const preview = classifySafariTimeSlot(newStart, newEnd);

    const handleAdd = () => {
        const meta = classifySafariTimeSlot(newStart, newEnd);
        const slot: SafariCustomTimeSlot = {
            id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            startTime: newStart,
            endTime: newEnd,
            category: meta.category,
            label: meta.label,
            durationLabel: meta.durationLabel,
            enabled: true,
        };
        onChange([...slots, slot]);
    };

    const handleUpdate = (slotId: string, field: "startTime" | "endTime", value: string) => {
        onChange(
            slots.map((s) => {
                if (s.id !== slotId) return s;
                const startTime = field === "startTime" ? value : s.startTime;
                const endTime = field === "endTime" ? value : s.endTime;
                const meta = classifySafariTimeSlot(startTime, endTime);
                return { ...s, startTime, endTime, category: meta.category, label: meta.label, durationLabel: meta.durationLabel };
            })
        );
    };

    const handleToggle = (slotId: string) => {
        onChange(slots.map((s) => (s.id === slotId ? { ...s, enabled: !s.enabled } : s)));
    };

    const handleRemove = (slotId: string) => {
        onChange(slots.filter((s) => s.id !== slotId));
    };

    const inner = (
        <>
            <p className="text-xs text-[var(--text-secondary)] mb-4">{subtitle}</p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end mb-4 p-3 rounded-xl border border-[var(--border-light)] bg-[var(--input-background)]">
                <div>
                    <FieldLabel>Start Time</FieldLabel>
                    <DigitalTimePicker value={newStart} onChange={setNewStart} />
                </div>
                <div>
                    <FieldLabel>End Time</FieldLabel>
                    <DigitalTimePicker value={newEnd} onChange={setNewEnd} />
                </div>
                <div>
                    <FieldLabel>Auto-Assigned Label</FieldLabel>
                    <div
                        className="px-3 py-2 rounded-lg text-[12px] font-medium truncate"
                        style={{
                            background: "var(--bg-panel)",
                            border: "1px solid var(--border-light)",
                            color: "var(--accent-navy-light)",
                        }}
                    >
                        {preview.category} · {preview.durationLabel.split(" (")[0]}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleAdd}
                    className="px-3 py-2 rounded-lg text-xs font-bold bg-[var(--accent-navy)] text-white hover:opacity-90 transition"
                >
                    + Add Time Slot
                </button>
            </div>

            {slots.length > 0 && (
                <div className="space-y-2.5">
                    {slots.map((slot) => (
                        <div
                            key={slot.id}
                            className={`p-3.5 rounded-xl border transition flex items-center justify-between flex-wrap gap-3 ${
                                slot.enabled
                                    ? "border-[var(--accent-navy-light)] bg-[var(--active-overlay)]"
                                    : "border-[var(--border-light)] bg-[var(--input-background)] opacity-60"
                            }`}
                        >
                            <div className="min-w-0">
                                <h4 className="font-bold text-[var(--text-primary)] text-sm">
                                    {slot.category} Session
                                </h4>
                                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                    {slot.durationLabel}
                                </p>
                            </div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <DigitalTimePicker
                                    compact
                                    value={slot.startTime}
                                    onChange={(val) => handleUpdate(slot.id, "startTime", val)}
                                />
                                <span className="text-xs text-[var(--text-tertiary)]">to</span>
                                <DigitalTimePicker
                                    compact
                                    value={slot.endTime}
                                    onChange={(val) => handleUpdate(slot.id, "endTime", val)}
                                />
                                <Toggle value={slot.enabled} onChange={() => handleToggle(slot.id)} />
                                {(!minOne || slots.length > 1) && (
                                    <button
                                        type="button"
                                        onClick={() => handleRemove(slot.id)}
                                        className="text-xs font-semibold text-rose-500 hover:text-rose-400 px-1.5"
                                    >
                                        Remove
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </>
    );

    return title ? <SectionCard title={title}>{inner}</SectionCard> : <div>{inner}</div>;
}

const JEEP_PRESET_NAMES = [
  "Toyota Hilux 4x4 Safari Jeep (6-Seater)",
  "Mahindra Bolero 4x4 Safari Jeep (6-Seater)",
  "Land Rover Defender 4x4 Safari Jeep (6-Seater)",
  "Toyota Land Cruiser 4x4 Safari Jeep (6-Seater)",
  "Luxury Modified Toyota Hilux 4x4 (Up to 6 Guests)",
  "Photography Safari Jeep (Beanbags & Open Roof)",
  "VIP Full Day Expedition Jeep (Toyota Hilux 4x4)",
  "Shared Seat Safari Jeep (Per Person)",
  "Gal Oya Boat Safari",
];

function makeSlot(id: string, startTime: string, endTime: string, enabled = true): SafariCustomTimeSlot {
  const meta = classifySafariTimeSlot(startTime, endTime);
  return { id, startTime, endTime, enabled, ...meta };
}

function SafariPackagesSection() {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const [timeSlots, setTimeSlots] = useState<SafariCustomTimeSlot[]>(() => {
        if (Array.isArray(draftCategoryData.safariTimeSlots) && draftCategoryData.safariTimeSlots.length > 0) {
            return draftCategoryData.safariTimeSlots.map((s: any, idx: number) =>
                makeSlot(s.id || `slot_${idx + 1}`, s.startTime || "06:00", s.endTime || "10:00", s.enabled !== false)
            );
        }
        // Derive slots from existing packages if editing a saved listing
        if (Array.isArray(draftCategoryData.safariPackages) && draftCategoryData.safariPackages.length > 0) {
            const derived: SafariCustomTimeSlot[] = [];
            draftCategoryData.safariPackages.forEach((p: any, idx: number) => {
                const st = p.startTime || (String(p.timeSlot || "").toLowerCase().includes("afternoon") ? "14:30" : "06:00");
                const et = p.endTime || (String(p.timeSlot || "").toLowerCase().includes("full") ? "18:00" : String(p.timeSlot || "").toLowerCase().includes("afternoon") ? "18:30" : "10:00");
                if (!derived.some((d) => d.startTime === st && d.endTime === et)) {
                    derived.push(makeSlot(p.slotId || `slot_${idx + 1}`, st, et, true));
                }
            });
            if (derived.length > 0) return derived;
        }
        return [
            makeSlot("slot_morning", "06:00", "10:00", true),
            makeSlot("slot_afternoon", "14:30", "18:30", true),
        ];
    });

    const [newStartTime, setNewStartTime] = useState("05:30");
    const [newEndTime, setNewEndTime] = useState("09:30");

    const [packages, setPackages] = useState<SafariPackageOptionItem[]>(() => {
        if (Array.isArray(draftCategoryData.safariPackages) && draftCategoryData.safariPackages.length > 0) {
            return draftCategoryData.safariPackages.map((p: any) => {
                const st = p.startTime || (String(p.timeSlot || "").toLowerCase().includes("afternoon") ? "14:30" : "06:00");
                const et = p.endTime || (String(p.timeSlot || "").toLowerCase().includes("full") ? "18:00" : String(p.timeSlot || "").toLowerCase().includes("afternoon") ? "18:30" : "10:00");
                const meta = classifySafariTimeSlot(st, et);
                return {
                    ...p,
                    currency: "LKR",
                    availableUnits: Number(p.availableUnits) > 0 ? Number(p.availableUnits) : 2,
                    startTime: st,
                    endTime: et,
                    timeSlot: p.timeSlot || meta.label,
                    durationLabel: p.durationLabel || meta.durationLabel,
                };
            });
        }
        const mMeta = classifySafariTimeSlot("06:00", "10:00");
        const aMeta = classifySafariTimeSlot("14:30", "18:30");
        return [
            {
                id: "safari_opt_morning_private",
                slotId: "slot_morning",
                name: "Toyota Hilux 4x4 Safari Jeep (6-Seater)",
                type: "private_jeep",
                price: 25000,
                currency: "LKR",
                capacityMax: 6,
                availableUnits: 2,
                timeSlot: mMeta.label,
                startTime: "06:00",
                endTime: "10:00",
                durationLabel: mMeta.durationLabel,
                description: "Best for leopard spotting and bird watching during cool morning hours. Dedicated naturalist guide & open-roof 4WD.",
                includesParkFees: true,
            },
            {
                id: "safari_opt_afternoon_private",
                slotId: "slot_afternoon",
                name: "Mahindra Bolero 4x4 Safari Jeep (6-Seater)",
                type: "private_jeep",
                price: 22000,
                currency: "LKR",
                capacityMax: 6,
                availableUnits: 2,
                timeSlot: aMeta.label,
                startTime: "14:30",
                endTime: "18:30",
                durationLabel: aMeta.durationLabel,
                description: "Golden hour safari. High probability of elephant herds gathering near lakes & waterholes before sunset.",
                includesParkFees: true,
            },
        ];
    });

    useEffect(() => {
        setDraft({
            categoryData: {
                ...(useListingDraftStore.getState().categoryData || {}),
                safariTimeSlots: timeSlots,
                safariPackages: packages,
            },
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [timeSlots, packages]);

    const handleAddCustomSlot = () => {
        if (!newStartTime || !newEndTime) return;
        const slot = makeSlot(`slot_${Date.now()}`, newStartTime, newEndTime, true);
        setTimeSlots((prev) => [...prev, slot]);
    };

    const handleUpdateSlotTime = (slotId: string, field: "startTime" | "endTime", value: string) => {
        setTimeSlots((prev) =>
            prev.map((s) => {
                if (s.id !== slotId) return s;
                const nextStart = field === "startTime" ? value : s.startTime;
                const nextEnd = field === "endTime" ? value : s.endTime;
                return makeSlot(s.id, nextStart, nextEnd, s.enabled);
            })
        );
    };

    const handleToggleSlot = (slotId: string) => {
        setTimeSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, enabled: !s.enabled } : s)));
    };

    const handleRemoveSlot = (slotId: string) => {
        setTimeSlots((prev) => prev.filter((s) => s.id !== slotId));
    };

    const handleAddPackage = () => {
        const newPkg: SafariPackageOptionItem = {
            id: `pkg_${Date.now()}`,
            name: "Toyota Hilux 4x4 Safari Jeep (6-Seater)",
            type: "private_jeep",
            price: 25000,
            currency: "LKR",
            capacityMax: 6,
            availableUnits: 2,
            timeSlot: "",
            durationLabel: "",
            description: "Dedicated naturalist guide, open-roof 4WD jeep, and park entry included.",
            includesParkFees: true,
        };
        setPackages((prev) => [...prev, newPkg]);
    };

    const handleRemovePackage = (id: string) => {
        setPackages((prev) => prev.filter((p) => p.id !== id));
    };

    const handleUpdatePackage = (id: string, field: keyof SafariPackageOptionItem, value: any) => {
        setPackages((prev) =>
            prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
        );
    };

    const activeSlotCount = timeSlots.filter((s) => s.enabled).length;

    return (
        <div className="space-y-6">
            {/* Step 1: Shared Start/End Time Slots */}
            <ActivityTimeSlotsCard
                title="1. Game Drive Time Slots"
                subtitle="Add any custom start & end time (from 30 mins to Full Day). Guests can book any of your packages below in any enabled time slot here."
                slots={timeSlots}
                onChange={setTimeSlots}
                minOne
                defaultStart="06:00"
                defaultEnd="10:00"
            />

            {/* Step 2: Independent Safari Vehicle Packages (bookable in any enabled time slot above) */}
            <SectionCard title="2. Safari Vehicle Packages & Daily Availability">
                <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                    <p className="text-xs text-[var(--text-secondary)]">
                        Define your vehicle packages once (Toyota Hilux, Mahindra Bolero, or custom). Each package is automatically bookable across all {activeSlotCount} active time slot{activeSlotCount === 1 ? "" : "s"} above.
                    </p>
                    <button
                        type="button"
                        onClick={handleAddPackage}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--accent-navy)] text-white hover:opacity-90 transition shrink-0"
                    >
                        + Add Vehicle Package
                    </button>
                </div>

                {packages.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-[var(--border-light)] text-center bg-[var(--bg-panel)] text-xs text-[var(--text-secondary)]">
                        No vehicle packages added yet. Click &ldquo;+ Add Vehicle Package&rdquo; to add one.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {packages.map((pkg, idx) => (
                            <div key={pkg.id} className="p-4 rounded-xl border border-[var(--border-light)] bg-[var(--bg-panel)] space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-black uppercase text-[var(--text-primary)]">
                                        Vehicle Package #{idx + 1}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => handleRemovePackage(pkg.id)}
                                        className="text-xs font-bold text-rose-500 hover:text-rose-400"
                                    >
                                        Remove Vehicle Option
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div className="col-span-2">
                                        <FieldLabel required>Vehicle / Package Name</FieldLabel>
                                        <CreatableSelect
                                            value={pkg.name}
                                            onChange={(val) => handleUpdatePackage(pkg.id, "name", val)}
                                            options={JEEP_PRESET_NAMES}
                                            placeholder="Select Hilux / Bolero or type custom name..."
                                        />
                                    </div>

                                    <div>
                                        <FieldLabel required>Pricing Unit</FieldLabel>
                                        <SelectField
                                            value={pkg.type === "shared_seat" ? "Per Person (Shared)" : "Per Vehicle (Private)"}
                                            onChange={(val) => {
                                                const isShared = val.includes("Per Person");
                                                handleUpdatePackage(pkg.id, "type", isShared ? "shared_seat" : "private_jeep");
                                            }}
                                            options={["Per Vehicle (Private)", "Per Person (Shared)"]}
                                        />
                                    </div>

                                    <div>
                                        <FieldLabel required>Package Price</FieldLabel>
                                        <FormInput
                                            type="number"
                                            value={pkg.price.toString()}
                                            onChange={(val) => handleUpdatePackage(pkg.id, "price", parseFloat(val) || 0)}
                                        />
                                    </div>

                                    <div>
                                        <FieldLabel required>Currency</FieldLabel>
                                        <SelectField
                                            value="LKR"
                                            onChange={() => handleUpdatePackage(pkg.id, "currency", "LKR")}
                                            options={CURRENCIES}
                                        />
                                    </div>

                                    <div>
                                        <FieldLabel required>Available Units / Day</FieldLabel>
                                        <FormInput
                                            type="number"
                                            value={String(pkg.availableUnits ?? 2)}
                                            onChange={(val) => handleUpdatePackage(pkg.id, "availableUnits", Math.max(1, parseInt(val, 10) || 1))}
                                            placeholder="e.g. 2 jeeps"
                                        />
                                    </div>

                                    <div>
                                        <FieldLabel>Max Passengers / Jeep</FieldLabel>
                                        <FormInput
                                            type="number"
                                            value={pkg.capacityMax.toString()}
                                            onChange={(val) => handleUpdatePackage(pkg.id, "capacityMax", parseInt(val, 10) || 6)}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <FieldLabel>Description &amp; Vehicle Features</FieldLabel>
                                    <FormTextarea
                                        value={pkg.description}
                                        onChange={(val) => handleUpdatePackage(pkg.id, "description", val)}
                                        rows={2}
                                    />
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-light)]">
                                    <span className="text-xs font-semibold text-[var(--text-primary)]">Includes National Park Entrance Fees</span>
                                    <Toggle
                                        value={pkg.includesParkFees}
                                        onChange={(v) => handleUpdatePackage(pkg.id, "includesParkFees", v)}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </SectionCard>
        </div>
    );
}

function SafariDetails() {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const normalizeSafariDisplayType = (val?: string) => {
        if (!val) return "Private Safari";
        const v = val.toLowerCase();
        if (v.includes("morning")) return "Morning Safari";
        if (v.includes("evening") || v.includes("afternoon")) return "Evening Safari";
        if (v.includes("full")) return "Full Day Safari";
        if (v.includes("shared")) return "Shared Safari";
        return "Private Safari";
    };

    const [nationalPark, setNationalPark] = useState(draftCategoryData.nationalPark ?? "");
    const [parkGate, setParkGate] = useState(draftCategoryData.parkGate ?? "");
    const [safariType, setSafariType] = useState(() => normalizeSafariDisplayType(draftCategoryData.safariType));
    const [durationMinutes, setDurationMinutes] = useState(draftCategoryData.durationMinutes ?? "");
    const [difficultyLevel, setDifficultyLevel] = useState(draftCategoryData.difficultyLevel || "Moderate");
    const [ageRestriction, setAgeRestriction] = useState(draftCategoryData.ageRestriction ?? "");
    const [minGroupSize, setMinGroupSize] = useState(draftCategoryData.minGroupSize ?? "1");
    const [maxGroupSize, setMaxGroupSize] = useState(draftCategoryData.maxGroupSize || "6");
    const [startTime, setStartTime] = useState(draftCategoryData.startTime || "06:00");
    const [endTime, setEndTime] = useState(draftCategoryData.endTime || "12:00");
    const [bestSeason, setBestSeason] = useState(draftCategoryData.bestSeason ?? "");

    const [guideIncluded, setGuideIncluded] = useState(draftCategoryData.guideIncluded ?? true);
    const [pickupSupported, setPickupSupported] = useState(draftCategoryData.pickupSupported ?? true);
    const [privateAvailable, setPrivateAvailable] = useState(draftCategoryData.privateAvailable ?? true);

    const parkOptions = Array.from(new Set([
        nationalPark,
        "Yala National Park",
        "Wilpattu National Park",
        "Udawalawe National Park",
        "Minneriya National Park",
        "Kaudulla National Park",
        "Wasgamuwa National Park",
        "Lunugamvehera National Park",
        "Kumana National Park",
        "Bundala National Park",
        "Horton Plains National Park",
        "Sinharaja Forest Reserve",
        "Gal Oya National Park",
        "Pigeon Island National Park",
        "Madu River Wetlands",
    ])).filter(Boolean);

    const [wildlife, setWildlife] = useState<string[]>(
        draftCategoryData.wildlifeHighlights ?? []
    );
    const [pickupAreas, setPickupAreas] = useState<string[]>(
        draftCategoryData.pickupAreas ?? []
    );
    const [included, setIncluded] = useState<string[]>(
        draftCategoryData.includedItems ?? []
    );
    const [excluded, setExcluded] = useState<string[]>(
        draftCategoryData.excludedItems ?? []
    );
    const [languages, setLanguages] = useState<string[]>(
        draftCategoryData.languages ?? ["English"]
    );
    const [toBring, setToBring] = useState<string[]>(
        draftCategoryData.whatToBring ?? []
    );

    const [pickupNotes, setPickupNotes] = useState(
        draftCategoryData.pickupNotes ?? ""
    );
    const [accessibilityInfo, setAccessibilityInfo] = useState(
        draftCategoryData.accessibilityInfo ?? ""
    );

    // Sync to global draft store (policies & booking cutoff are managed in PoliciesTab)
    useEffect(() => {
        setDraft({
            categoryData: {
                ...(useListingDraftStore.getState().categoryData || {}),
                nationalPark,
                parkGate,
                safariType,
                durationMinutes,
                difficultyLevel,
                ageRestriction,
                minGroupSize,
                maxGroupSize,
                startTime,
                endTime,
                bestSeason,
                guideIncluded,
                pickupSupported,
                privateAvailable,
                wildlifeHighlights: wildlife,
                pickupAreas,
                includedItems: included,
                excludedItems: excluded,
                languages,
                whatToBring: toBring,
                pickupNotes,
                accessibilityInfo,
            },
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        nationalPark, parkGate, safariType, durationMinutes, difficultyLevel, ageRestriction,
        minGroupSize, maxGroupSize, startTime, endTime, bestSeason,
        guideIncluded, pickupSupported, privateAvailable, wildlife,
        pickupAreas, included, excluded, languages, toBring, pickupNotes,
        accessibilityInfo,
    ]);

    return (
        <div className="space-y-4">
            <SectionCard title="Safari Overview">
                <div className="grid grid-cols-3 gap-4 mb-4">
                    <div>
                        <FieldLabel required>National Park</FieldLabel>
                        <CreatableSelect
                            value={nationalPark}
                            onChange={(val) => setNationalPark(val)}
                            options={parkOptions}
                            placeholder="Select or type a national park"
                        />
                    </div>
                    <div>
                        <FieldLabel>Entrance Gate / Block</FieldLabel>
                        <FormInput value={parkGate} onChange={(val) => setParkGate(val)} placeholder="e.g. Palatupana Gate (Block 1)" />
                    </div>
                    <div>
                        <FieldLabel required>Safari Style</FieldLabel>
                        <SelectField
                            value={safariType}
                            onChange={(val) => setSafariType(val)}
                            options={["Private Safari", "Shared Safari", "Both (Private & Shared)"]}
                        />
                    </div>
                    <div>
                        <FieldLabel>Duration</FieldLabel>
                        <DurationHoursMinutesInput
                            minutesValue={durationMinutes}
                            onChange={(val) => setDurationMinutes(val)}
                        />
                    </div>
                    <div>
                        <FieldLabel>Difficulty Level</FieldLabel>
                        <SelectField value={difficultyLevel} onChange={(val) => setDifficultyLevel(val)} options={["Easy", "Moderate", "Challenging"]} />
                    </div>
                    <div>
                        <FieldLabel>Age Restriction</FieldLabel>
                        <SelectField
                            value={ageRestriction || "All Ages"}
                            onChange={(val) => setAgeRestriction(val)}
                            options={["All Ages", "3+", "5+", "8+", "12+", "16+", "18+"]}
                        />
                    </div>
                    <div>
                        <FieldLabel>Min Group Size</FieldLabel>
                        <FormInput value={minGroupSize} onChange={(val) => setMinGroupSize(val)} type="number" />
                    </div>
                    <div>
                        <FieldLabel>Max Group Size</FieldLabel>
                        <FormInput value={maxGroupSize} onChange={(val) => setMaxGroupSize(val)} type="number" />
                    </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                    {[
                        { label: "Guide Included", value: guideIncluded, setter: setGuideIncluded },
                        { label: "Pickup Supported", value: pickupSupported, setter: setPickupSupported },
                        { label: "Private Available", value: privateAvailable, setter: setPrivateAvailable },
                    ].map(({ label, value, setter }) => (
                        <ActivityTickButton key={label} label={label} checked={value} onToggle={() => setter(!value)} />
                    ))}
                </div>
            </SectionCard>

            <SafariPackagesSection />

            <SectionCard title="Wildlife Highlights">
                <TagInput tags={wildlife} onChange={setWildlife} placeholder="Add wildlife species..." />
            </SectionCard>

            <SectionCard title="What's Included / Excluded">
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <FieldLabel>Included Items</FieldLabel>
                        <TagInput tags={included} onChange={setIncluded} placeholder="Add included item..." />
                    </div>
                    <div>
                        <FieldLabel>Excluded Items</FieldLabel>
                        <TagInput tags={excluded} onChange={setExcluded} placeholder="Add excluded item..." />
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Languages & What to Bring">
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <FieldLabel>Languages</FieldLabel>
                        <TagInput tags={languages} onChange={setLanguages} placeholder="Add language..." />
                    </div>
                    <div>
                        <FieldLabel>What to Bring</FieldLabel>
                        <TagInput tags={toBring} onChange={setToBring} placeholder="Add item..." />
                    </div>
                </div>
            </SectionCard>

            {pickupSupported && (
                <SectionCard title="Pickup & Logistics">
                    <div className="space-y-4">
                        <div>
                            <FieldLabel>Pickup Towns / Supported Areas</FieldLabel>
                            <TagInput tags={pickupAreas} onChange={setPickupAreas} placeholder="e.g. Tissamaharama, Kataragama, Yala Hotels..." />
                        </div>
                        <div>
                            <FieldLabel>Pickup / Meeting Instructions</FieldLabel>
                            <FormTextarea value={pickupNotes} onChange={(val) => setPickupNotes(val)} rows={2} placeholder="Where and when guests are picked up or meet their safari driver..." />
                        </div>
                    </div>
                </SectionCard>
            )}
        </div>
    );
}

function StayDetails() {
    const [amenities, setAmenities] = useState(["Pool", "Spa", "Free WiFi", "Restaurant", "Bar", "Gym", "Parking"]);
    const [languages, setLanguages] = useState(["English", "Sinhala", "Tamil"]);
    const [meals, setMeals] = useState(["Breakfast", "Half Board", "Full Board"]);
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const [rooms, setRooms] = useState<RoomType[]>(() => (draftCategoryData.roomTypes ?? []) as RoomType[]);
    const [paymentPolicy, setPaymentPolicy] = useState<"pay_at_property" | "full_online_payment">(
        draftCategoryData.paymentPolicy ?? "pay_at_property"
    );

    useEffect(() => {
        setDraft({ categoryData: { ...(useListingDraftStore.getState().categoryData || {}), roomTypes: rooms, paymentPolicy } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rooms, paymentPolicy]);

    const addRoom = () => {
        const newRoom: RoomType = {
            id: `room_${Date.now()}`,
            type: "Standard",
            count: "1",
            beds: "1",
            hasBeds: false,
            cribs: "0",
            maxGuests: "2",
            size: "",
            smoking: false,
            bathroomType: "Private",
            bathroomItems: [],
            guestAccess: false,
            pricePerNight: "",
            currency: "LKR",
            discounts: [],
            bedBreakdown: {},
            gallery: [],
        };
        setRooms((r) => [...r, newRoom]);
    };

    const removeRoom = (id: string) => setRooms((r) => r.filter((x) => x.id !== id));

    const updateRoom = (id: string, updates: Partial<RoomType>) =>
        setRooms((r) => r.map((room) => (room.id === id ? { ...room, ...updates } : room)));

    return (
        <div className="space-y-4">
            <SectionCard title="Property Details">
                <div className="grid grid-cols-3 gap-4 mb-4">
                    <div>
                        <FieldLabel required>Property Type</FieldLabel>
                        <SelectField value="Boutique Hotel" onChange={() => { }} options={["Hotel", "Boutique Hotel", "Villa", "Resort", "Guesthouse", "Bungalow", "Eco Lodge", "Apartment"]} />
                    </div>
                    <div>
                        <FieldLabel required>Property Name</FieldLabel>
                        <FormInput value="Heritance Kandalama" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>Short Location</FieldLabel>
                        <FormInput value="Dambulla, Central Province" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>Star Rating</FieldLabel>
                        <SelectField value="5" onChange={() => { }} options={["1", "2", "3", "4", "5"]} />
                    </div>
                    <div>
                        <FieldLabel>Room Count</FieldLabel>
                        <FormInput value="152" onChange={() => { }} type="number" />
                    </div>
                    <div>
                        <FieldLabel>Max Guest Capacity</FieldLabel>
                        <FormInput value="304" onChange={() => { }} type="number" />
                    </div>
                    <div>
                        <FieldLabel>Check-in Time</FieldLabel>
                        <FormInput value="14:00" onChange={() => { }} type="time" />
                    </div>
                    <div>
                        <FieldLabel>Check-out Time</FieldLabel>
                        <FormInput value="11:00" onChange={() => { }} type="time" />
                    </div>
                </div>
                <div className="grid grid-cols-3 gap-6 mb-4">
                    {["Parking Available", "Wi-Fi Available", "Pets Allowed"].map((label) => (
                        <div key={label} className="flex items-center justify-between">
                            <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>{label}</span>
                            <Toggle value={label !== "Pets Allowed"} onChange={() => { }} />
                        </div>
                    ))}
                </div>
            </SectionCard>

            <SectionCard title="Address & Contact">
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <FieldLabel>Address Line 1</FieldLabel>
                        <FormInput value="Heritance Kandalama Road" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>Address Line 2</FieldLabel>
                        <FormInput value="" onChange={() => { }} placeholder="Optional" />
                    </div>
                    <div>
                        <FieldLabel>City</FieldLabel>
                        <FormInput value="Dambulla" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>District</FieldLabel>
                        <FormInput value="Matale" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>Postal Code</FieldLabel>
                        <FormInput value="21100" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>Contact Phone</FieldLabel>
                        <FormInput value="+94 66 555 5000" onChange={() => { }} type="tel" />
                    </div>
                    <div>
                        <FieldLabel>Contact Email</FieldLabel>
                        <FormInput value="reservations@heritance.com" onChange={() => { }} type="email" />
                    </div>
                    <div>
                        <FieldLabel>Website</FieldLabel>
                        <FormInput value="https://www.heritancehotels.com/kandalama" onChange={() => { }} type="url" />
                    </div>
                    <div className="col-span-2">
                        <FieldLabel>Google Map URL</FieldLabel>
                        <FormInput value="https://maps.google.com/?q=7.8731,80.6611" onChange={() => { }} type="url" />
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Amenities, Languages & Meal Plans">
                <div className="space-y-4">
                    <div>
                        <FieldLabel>Amenities</FieldLabel>
                        <TagInput tags={amenities} onChange={setAmenities} placeholder="Add amenity..." />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Languages Spoken</FieldLabel>
                            <TagInput tags={languages} onChange={setLanguages} placeholder="Add language..." />
                        </div>
                        <div>
                            <FieldLabel>Meal Plans</FieldLabel>
                            <TagInput tags={meals} onChange={setMeals} placeholder="Add meal plan..." />
                        </div>
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Policies">
                <div className="space-y-4">
                    <div>
                        <FieldLabel>Child Policy</FieldLabel>
                        <FormTextarea value="Children of all ages are welcome. Children under 6 stay free. Extra beds available for older children." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Smoking Policy</FieldLabel>
                        <FormTextarea value="Non-smoking property. Designated smoking areas available outdoors." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Cancellation Policy</FieldLabel>
                        <FormTextarea value="Free cancellation up to 7 days before check-in. 50% charge for 3-7 days. Full charge within 3 days or no-show." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Extra Bed Policy</FieldLabel>
                        <FormTextarea value="Extra beds available on request at $35 per night. Subject to availability and room capacity." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Check-in Notes</FieldLabel>
                        <FormTextarea value="Early check-in subject to availability. Valid photo ID and credit card required at check-in." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Check-out Notes</FieldLabel>
                        <FormTextarea value="Late check-out available until 15:00 for an additional charge, subject to availability." onChange={() => { }} rows={2} />
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Payment Options">
                <div
                    className="flex items-center justify-between gap-4 rounded-xl px-4 py-3"
                    style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)" }}
                >
                    <div>
                        <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                            Allow Pay at Property
                        </p>
                        <p className="text-[11px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
                            Online card payments are always enabled for all listings. Turn this off if you only want guests to pay online.
                        </p>
                    </div>
                    <Toggle
                        value={paymentPolicy !== "full_online_payment" && (paymentPolicy as string) !== "online_only"}
                        onChange={(allow) => setPaymentPolicy(allow ? "pay_at_property" : "full_online_payment")}
                    />
                </div>
            </SectionCard>
        </div>
    );
}

const CANONICAL_TOUR_CATEGORIES = [
    { id: "honeymoon", label: "Honeymoon & Romantic", icon: "💍", desc: "Secluded boutique stays, candlelight & romance" },
    { id: "wildlife", label: "Wildlife & Safari", icon: "🐘", desc: "Yala leopards, Minneriya elephants & marine life" },
    { id: "family", label: "Family & Leisure", icon: "👨‍👩‍👧‍👦", desc: "Relaxed pace, kid-friendly activities & coastal bliss" },
    { id: "cultural", label: "Cultural & Heritage", icon: "🏛️", desc: "Ancient kingdoms, Sigiriya rock & sacred temples" },
    { id: "wellness", label: "Wellness & Ayurveda", icon: "🌿", desc: "Yoga retreats, authentic Ayurveda & rejuvenation" },
    { id: "adventure", label: "Adventure & Trekking", icon: "🧗", desc: "Knuckles mountains, whitewater rafting & hikes" },
    { id: "beach", label: "Beach & Coastal", icon: "🏖️", desc: "Golden south coast, surfing & tropical relaxation" },
    { id: "hill-country", label: "Hill Country & Scenic", icon: "⛰️", desc: "Ella trains, misty tea valleys & waterfalls" },
];

const POPULAR_TOUR_DESTINATIONS = [
    "Negombo", "Sigiriya", "Dambulla", "Anuradhapura", "Polonnaruwa",
    "Kandy", "Nuwara Eliya", "Ella", "Yala", "Mirissa",
    "Galle Fort", "Bentota", "Tangalle", "Trincomalee", "Knuckles", "Colombo",
];

const COMMON_TOUR_INCLUSIONS = [
    "Private AC Luxury Vehicle",
    "English-speaking Chauffeur Guide",
    "Daily Breakfast",
    "Handpicked Boutique Accommodation",
    "Airport Meet & Greet & Transfers",
    "Sigiriya Lion Rock Entrance",
    "Yala National Park Jeep Safari & Fees",
    "Scenic Ella Train Reserved Tickets",
    "Bottled Mineral Water During Travel",
    "All Government Taxes & Highway Tolls",
    "24/7 Dedicated Ground Support",
];

const COMMON_TOUR_EXCLUSIONS = [
    "International Flights",
    "Sri Lanka Entry Tourist Visa (ETA)",
    "Travel & Medical Insurance",
    "Lunches & Dinners (unless specified)",
    "Tips & Chauffeur Guide Gratuities",
    "Personal Expenses & Souvenirs",
    "Camera & Drone Filming Permits",
    "Early Check-in / Late Check-out Fees",
];

const COMMON_WHAT_TO_BRING = [
    "Comfortable Walking / Hiking Shoes",
    "Sun Protection & Sunglasses",
    "Modest Attire for Temples (covers knees/shoulders)",
    "Lightweight Breathable Cotton Clothing",
    "Warm Light Jacket for Hill Country / Ella",
    "Camera with Extra Memory & Batteries",
    "Insect / Mosquito Repellent",
    "Valid Passport & Visa Documentation",
];

const COMMON_TOUR_HIGHLIGHTS = [
    "Kalpitiya Lagoon & Dolphin Watching",
    "Pidurangala Sunset Vista",
    "Sigiriya Lion Rock Fortress",
    "Knuckles Mountain Cloud Forest Trek",
    "Kandy Sacred Temple of the Tooth",
    "World-famous Scenic Train to Ella",
    "Ella's Quiet Corners & Nine Arch Bridge",
    "Yala National Park Leopard Safari",
    "Tangalle's Secluded Beaches",
    "Galle Fort Dutch Ramparts & Sunset",
];

const COMMON_MEETING_POINTS = [
    "Bandaranaike International Airport (CMB) — Arrival Hall",
    "Colombo City Hotels (Complimentary Pickup)",
    "Negombo Coastal Hotels",
    "Kandy Railway Station",
    "Galle Fort Main Gate",
];

function TourDetails() {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const updateDraft = (key: string, value: any) => {
        setDraft({ categoryData: { ...(useListingDraftStore.getState().categoryData || {}), [key]: value } });
    };

    const highlights = Array.isArray(draftCategoryData.itineraryHighlights) ? draftCategoryData.itineraryHighlights : [];
    const included = Array.isArray(draftCategoryData.includedItems) ? draftCategoryData.includedItems : [];
    const excluded = Array.isArray(draftCategoryData.excludedItems) ? draftCategoryData.excludedItems : [];
    const languages = Array.isArray(draftCategoryData.languages) && draftCategoryData.languages.length > 0 ? draftCategoryData.languages : ["English"];
    const toBring = Array.isArray(draftCategoryData.whatToBring) ? draftCategoryData.whatToBring : [];
    const itineraryList = Array.isArray(draftCategoryData.itinerary) ? draftCategoryData.itinerary : [];

    // Derive route destination stops dynamically from store (reactive to API load)
    const routeStops: string[] = (
        Array.isArray(draftCategoryData.signatureDestinations) && draftCategoryData.signatureDestinations.length > 0
            ? draftCategoryData.signatureDestinations
            : (draftCategoryData.routeSummary || "")
                ? draftCategoryData.routeSummary.split(/\s*[\u2022•\uFFFD\->|]\s*/).map((s: string) => s.trim()).filter(Boolean)
                : []
    );

    const [customStopInput, setCustomStopInput] = useState("");

    const updateRouteStops = (newStops: string[]) => {
        setDraft({
            categoryData: {
                ...draftCategoryData,
                signatureDestinations: newStops,
                routeSummary: newStops.join(" • "),
            },
        });
    };

    const addRouteStop = (stop: string) => {
        const trimmed = stop.trim();
        if (!trimmed) return;
        if (!routeStops.includes(trimmed)) {
            const next = [...routeStops, trimmed];
            updateRouteStops(next);
        }
    };

    const handleAddCustomStop = () => {
        if (!customStopInput.trim()) return;
        addRouteStop(customStopInput.trim());
        setCustomStopInput("");
    };

    const removeRouteStop = (index: number) => {
        const next = routeStops.filter((_, i) => i !== index);
        updateRouteStops(next);
    };

    const generateRouteSummary = () => {
        if (routeStops.length > 0) {
            updateDraft("routeSummary", routeStops.join(" • "));
        }
    };

    const handleItineraryChange = (updatedItinerary: any[]) => {
        const updates: Record<string, any> = { itinerary: updatedItinerary };
        if (
            !draftCategoryData.durationDays ||
            draftCategoryData.durationDays === "1" ||
            Number(draftCategoryData.durationDays) === itineraryList.length
        ) {
            updates.durationDays = String(Math.max(1, updatedItinerary.length));
        }
        setDraft({ categoryData: { ...(useListingDraftStore.getState().categoryData || {}), ...updates } });
    };

    const durationDaysNum = Number(draftCategoryData.durationDays) || Math.max(1, itineraryList.length);
    const durationNightsNum = Math.max(0, durationDaysNum - 1);

    const addQuickItem = (key: string, currentItems: string[], item: string) => {
        if (!currentItems.includes(item)) {
            updateDraft(key, [...currentItems, item]);
        }
    };

    return (
        <div className="space-y-5">
            {/* 1. TOUR OVERVIEW & DURATION (Multi-Day based, NO daily time) */}
            <SectionCard title="Tour Overview & Duration">
                {/* Duration & Nights Banner */}
                <div className="flex items-center justify-between p-3.5 mb-4 rounded-xl border border-[var(--border-light)]" style={{ background: "var(--bg-elevated)" }}>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center font-bold">
                            <Calendar size={18} />
                        </div>
                        <div>
                            <div className="text-[14px] font-bold text-[var(--text-primary)]">
                                {durationDaysNum} Days / {durationNightsNum} Nights Tour Package
                            </div>
                            <div className="text-[12px] text-[var(--text-secondary)]">
                                {itineraryList.length} itinerary {itineraryList.length === 1 ? "day" : "days"} currently planned
                            </div>
                        </div>
                    </div>
                    {itineraryList.length > 0 && Number(draftCategoryData.durationDays) !== itineraryList.length && (
                        <button
                            type="button"
                            onClick={() => updateDraft("durationDays", String(itineraryList.length))}
                            className="flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-all"
                        >
                            <RotateCcw size={12} /> Sync Duration ({itineraryList.length} Days)
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                    <div>
                        <FieldLabel required>Duration Days</FieldLabel>
                        <FormInput
                            value={draftCategoryData.durationDays ?? "1"}
                            onChange={(v) => updateDraft("durationDays", v)}
                            type="number"
                        />
                    </div>
                    <div>
                        <FieldLabel>Difficulty / Travel Style</FieldLabel>
                        <SelectField
                            value={draftCategoryData.difficultyLevel ?? "Couple Friendly"}
                            onChange={(v) => updateDraft("difficultyLevel", v)}
                            options={[
                                "Couple Friendly",
                                "Easy",
                                "Moderate",
                                "Challenging",
                                "Active Adventure",
                                "Relaxed & Leisurely",
                            ]}
                        />
                    </div>
                    <div>
                        <FieldLabel>Minimum Group Size</FieldLabel>
                        <FormInput
                            value={draftCategoryData.minGroupSize ?? "1"}
                            onChange={(v) => updateDraft("minGroupSize", v)}
                            type="number"
                        />
                    </div>
                    <div>
                        <FieldLabel>Maximum Group Size</FieldLabel>
                        <FormInput
                            value={draftCategoryData.maxGroupSize ?? "15"}
                            onChange={(v) => updateDraft("maxGroupSize", v)}
                            type="number"
                        />
                    </div>
                </div>

                {/* Meeting Point with Suggestions */}
                <div className="mb-4">
                    <FieldLabel>Primary Tour Meeting Point / Pickup Hub</FieldLabel>
                    <FormInput
                        value={draftCategoryData.meetingPoint ?? ""}
                        onChange={(v) => updateDraft("meetingPoint", v)}
                        placeholder="e.g. Bandaranaike Int'l Airport (CMB) or Colombo City Hotel"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        <span className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1">
                            <MapPin size={11} className="text-emerald-400" /> Quick select:
                        </span>
                        {COMMON_MEETING_POINTS.map((mp) => (
                            <button
                                key={mp}
                                type="button"
                                onClick={() => updateDraft("meetingPoint", mp)}
                                className="text-[11px] px-2.5 py-0.5 rounded-full border border-[var(--border-light)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-emerald-400/40 transition-all"
                            >
                                {mp}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Logistics Toggles */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-3 border-t border-[var(--border-light)]">
                    {[
                        { label: "Private Tour Available", key: "privateAvailable" },
                        { label: "Hotel / Airport Pickup Included", key: "pickupAvailable" },
                        { label: "Airport / City Drop-off Included", key: "dropoffAvailable" },
                    ].map(({ label, key }) => (
                        <div key={label} className="flex items-center justify-between">
                            <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>{label}</span>
                            <Toggle value={Boolean(draftCategoryData[key])} onChange={(v) => updateDraft(key, v)} />
                        </div>
                    ))}
                </div>
            </SectionCard>

            {/* 2. CANONICAL TOUR CATEGORY SELECTOR */}
            <SectionCard title="Tour Package Category & Theme">
                <p className="text-[12px] text-[var(--text-secondary)] mb-3">
                    Select the primary tour category to place this package in the right client showcase tab:
                </p>

                {/* 8 Canonical Category Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
                    {CANONICAL_TOUR_CATEGORIES.map((cat) => {
                        const isSelected = (draftCategoryData.categoryId || "").toLowerCase() === cat.id.toLowerCase();
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => updateDraft("categoryId", cat.id)}
                                className={`text-left p-3 rounded-xl border transition-all relative overflow-hidden ${
                                    isSelected
                                        ? "border-amber-500 bg-amber-500/10 shadow-sm"
                                        : "border-[var(--border-light)] bg-[var(--bg-elevated)] hover:border-[var(--border-accent)]"
                                }`}
                            >
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-xl">{cat.icon}</span>
                                    {isSelected && (
                                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                                    )}
                                </div>
                                <div className={`text-[12px] font-bold mb-0.5 ${isSelected ? "text-amber-300" : "text-[var(--text-primary)]"}`}>
                                    {cat.label}
                                </div>
                                <div className="text-[10px] text-[var(--text-tertiary)] line-clamp-1">
                                    {cat.desc}
                                </div>
                            </button>
                        );
                    })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <FieldLabel>Custom / Direct Category Slug</FieldLabel>
                        <CreatableSelect
                            value={draftCategoryData.categoryId ?? ""}
                            onChange={(v) => updateDraft("categoryId", v)}
                            options={CANONICAL_TOUR_CATEGORIES.map((c) => c.id)}
                        />
                    </div>
                    <div>
                        <FieldLabel>Additional Cross-Listing Categories</FieldLabel>
                        <TagInput
                            tags={draftCategoryData.additionalCategories || []}
                            onChange={(v) => updateDraft("additionalCategories", v)}
                            placeholder="Add tag (e.g. scenic-train, luxury, photography)..."
                        />
                    </div>
                </div>
            </SectionCard>

            {/* 3. ROUTE & DESTINATION STOPS BUILDER */}
            <SectionCard title="Route & Signature Destinations">
                <p className="text-[12px] text-[var(--text-secondary)] mb-3">
                    Build the sequence of destination stops. You can type any custom stop below or pick popular stops. These stops are automatically used as 1-click overnight suggestions in your day-by-day itinerary:
                </p>

                {/* Add Custom Stop Input */}
                <div className="mb-3">
                    <FieldLabel>Add Any New Destination / Stop</FieldLabel>
                    <div className="flex items-center gap-2">
                        <div className="flex-1">
                            <FormInput
                                value={customStopInput}
                                onChange={setCustomStopInput}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleAddCustomStop();
                                    }
                                }}
                                placeholder="Type custom destination or stop (e.g. Hiriketiya, Wilpattu, Knuckles) and press Enter..."
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleAddCustomStop}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold transition-all shrink-0"
                            style={{
                                background: "var(--accent-navy)",
                                color: "#ffffff",
                            }}
                        >
                            <Plus size={14} /> Add Stop
                        </button>
                    </div>
                </div>

                {/* Popular Destinations Quick Add Chips */}
                <div className="flex items-center gap-1.5 flex-wrap mb-4 p-3 rounded-xl border border-[var(--border-light)]" style={{ background: "var(--bg-elevated)" }}>
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1 mr-1">
                        <MapPin size={12} className="text-emerald-400" /> Quick Add Popular:
                    </span>
                    {POPULAR_TOUR_DESTINATIONS.map((dest) => (
                        <button
                            key={dest}
                            type="button"
                            onClick={() => addRouteStop(dest)}
                            className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-all ${
                                routeStops.includes(dest)
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : "bg-[var(--input-background)] text-[var(--text-secondary)] border-[var(--border-light)] hover:text-[var(--text-primary)] hover:border-emerald-400/40"
                            }`}
                        >
                            + {dest}
                        </button>
                    ))}
                </div>

                {/* Active Destination Sequence View */}
                {routeStops.length > 0 && (
                    <div className="mb-4 p-3.5 rounded-xl border border-[var(--border-accent)] bg-emerald-500/5">
                        <div className="flex items-center justify-between mb-2.5">
                            <span className="text-[12px] font-bold text-emerald-400 flex items-center gap-1.5">
                                <Sparkles size={13} /> Configured Route Sequence ({routeStops.length} Stops):
                            </span>
                            <button
                                type="button"
                                onClick={generateRouteSummary}
                                className="flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 transition-colors"
                            >
                                <Sparkles size={11} /> Format into Route Summary
                            </button>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                            {routeStops.map((stop, i) => (
                                <React.Fragment key={stop + i}>
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[12px] font-semibold bg-[var(--input-background)] border border-[var(--border-light)] text-[var(--text-primary)] shadow-sm">
                                        <span className="text-[11px] text-[var(--text-tertiary)]">{i + 1}.</span>
                                        {stop}
                                        <button
                                            type="button"
                                            onClick={() => removeRouteStop(i)}
                                            className="text-[var(--text-tertiary)] hover:text-red-400 ml-1 text-sm leading-none"
                                            title="Remove stop"
                                        >
                                            ×
                                        </button>
                                    </span>
                                    {i < routeStops.length - 1 && (
                                        <span className="text-[var(--text-tertiary)] font-bold text-[12px]">→</span>
                                    )}
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                )}

                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <FieldLabel required>Route Summary String (Displayed to Travelers)</FieldLabel>
                        <span className="text-[11px] text-[var(--text-tertiary)]">e.g. Negombo • Sigiriya • Kandy • Ella • Yala • Galle Fort</span>
                    </div>
                    <FormInput
                        value={draftCategoryData.routeSummary ?? ""}
                        onChange={(v) => updateDraft("routeSummary", v)}
                        placeholder="Negombo • Sigiriya • Kandy • Ella • Yala • Galle Fort"
                    />
                </div>
            </SectionCard>

            {/* 4. PACKAGE HIGHLIGHTS */}
            <SectionCard title="Package Highlights">
                <div className="space-y-3">
                    <FieldLabel>Key Tour Highlights (Bullet Points)</FieldLabel>
                    <TagInput
                        tags={highlights}
                        onChange={(v) => updateDraft("itineraryHighlights", v)}
                        placeholder="Add highlight (e.g. Pidurangala Sunset, Yala Safari)..."
                    />

                    {/* Quick Highlight Suggestions */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <span className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1">
                            <Sparkles size={11} className="text-amber-400" /> Suggested Highlights:
                        </span>
                        {COMMON_TOUR_HIGHLIGHTS.map((hl) => (
                            <button
                                key={hl}
                                type="button"
                                onClick={() => addQuickItem("itineraryHighlights", highlights, hl)}
                                className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-all ${
                                    highlights.includes(hl)
                                        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                        : "bg-[var(--input-background)] text-[var(--text-secondary)] border-[var(--border-light)] hover:text-[var(--text-primary)] hover:border-amber-400/40"
                                }`}
                            >
                                + {hl}
                            </button>
                        ))}
                    </div>
                </div>
            </SectionCard>

            {/* 5. FULL ITINERARY BUILDER WITH OVERNIGHT STAYS */}
            <SectionCard title="Day-by-Day Itinerary Builder">
                <p className="text-[12px] text-[var(--text-secondary)] mb-4">
                    Configure every single day of the tour with detailed explanations, overnight stays, activities, and meals.
                </p>
                <ItineraryBuilder
                    itinerary={itineraryList}
                    onChange={handleItineraryChange}
                    routeStops={routeStops}
                />
            </SectionCard>

            {/* 6. INCLUSIONS & EXCLUSIONS */}
            <SectionCard title="Package Inclusions & Exclusions">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Inclusions */}
                    <div className="space-y-3">
                        <FieldLabel>What's Included</FieldLabel>
                        <TagInput
                            tags={included}
                            onChange={(v) => updateDraft("includedItems", v)}
                            placeholder="Add included item..."
                        />
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            <span className="text-[11px] text-emerald-400 font-semibold block w-full">Quick Add Inclusions:</span>
                            {COMMON_TOUR_INCLUSIONS.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => addQuickItem("includedItems", included, item)}
                                    className={`text-[11px] px-2 py-0.5 rounded-full border transition-all ${
                                        included.includes(item)
                                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 font-semibold"
                                            : "bg-[var(--input-background)] text-[var(--text-secondary)] border-[var(--border-light)] hover:text-[var(--text-primary)] hover:border-emerald-400/40"
                                    }`}
                                >
                                    + {item}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Exclusions */}
                    <div className="space-y-3">
                        <FieldLabel>What's Excluded</FieldLabel>
                        <TagInput
                            tags={excluded}
                            onChange={(v) => updateDraft("excludedItems", v)}
                            placeholder="Add excluded item..."
                        />
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            <span className="text-[11px] text-red-400 font-semibold block w-full">Quick Add Exclusions:</span>
                            {COMMON_TOUR_EXCLUSIONS.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => addQuickItem("excludedItems", excluded, item)}
                                    className={`text-[11px] px-2 py-0.5 rounded-full border transition-all ${
                                        excluded.includes(item)
                                            ? "bg-red-500/15 text-red-300 border-red-500/30 font-semibold"
                                            : "bg-[var(--input-background)] text-[var(--text-secondary)] border-[var(--border-light)] hover:text-[var(--text-primary)] hover:border-red-400/40"
                                    }`}
                                >
                                    + {item}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </SectionCard>

            {/* 7. LANGUAGES & WHAT TO BRING */}
            <SectionCard title="Languages & Packing Advice">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3">
                        <FieldLabel>Guiding Languages Available</FieldLabel>
                        <TagInput
                            tags={languages}
                            onChange={(v) => updateDraft("languages", v)}
                            placeholder="Add language..."
                        />
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            {["English", "French", "German", "Russian", "Spanish", "Italian", "Sinhala"].map((lang) => (
                                <button
                                    key={lang}
                                    type="button"
                                    onClick={() => addQuickItem("languages", languages, lang)}
                                    className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-all ${
                                        languages.includes(lang)
                                            ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                                            : "bg-[var(--input-background)] text-[var(--text-secondary)] border-[var(--border-light)] hover:text-[var(--text-primary)]"
                                    }`}
                                >
                                    + {lang}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-3">
                        <FieldLabel>What Travelers Should Bring</FieldLabel>
                        <TagInput
                            tags={toBring}
                            onChange={(v) => updateDraft("whatToBring", v)}
                            placeholder="Add item..."
                        />
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            {COMMON_WHAT_TO_BRING.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => addQuickItem("whatToBring", toBring, item)}
                                    className={`text-[11px] px-2 py-0.5 rounded-full border transition-all ${
                                        toBring.includes(item)
                                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                            : "bg-[var(--input-background)] text-[var(--text-secondary)] border-[var(--border-light)] hover:text-[var(--text-primary)]"
                                    }`}
                                >
                                    + {item}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </SectionCard>

            {/* 8. POLICIES & LOGISTICS */}
            <SectionCard title="Policies & Logistics">
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Child & Family Policy</FieldLabel>
                            <FormTextarea
                                value={draftCategoryData.childPolicy ?? ""}
                                onChange={(v) => updateDraft("childPolicy", v)}
                                placeholder="e.g. Children below 5 travel free. Child discount available for ages 5-11..."
                                rows={2}
                            />
                        </div>
                        <div>
                            <FieldLabel>Cancellation Policy</FieldLabel>
                            <FormTextarea
                                value={draftCategoryData.cancellationPolicy ?? ""}
                                onChange={(v) => updateDraft("cancellationPolicy", v)}
                                placeholder="e.g. Free cancellation up to 14 days before arrival. 50% refund within 7-13 days..."
                                rows={2}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Pickup Instructions & Meeting Notes</FieldLabel>
                            <FormTextarea
                                value={draftCategoryData.pickupNotes ?? ""}
                                onChange={(v) => updateDraft("pickupNotes", v)}
                                placeholder="e.g. Your chauffeur guide will hold a sign with your name outside the airport arrival terminal..."
                                rows={2}
                            />
                        </div>
                        <div>
                            <FieldLabel>Drop-off Instructions</FieldLabel>
                            <FormTextarea
                                value={draftCategoryData.dropoffNotes ?? ""}
                                onChange={(v) => updateDraft("dropoffNotes", v)}
                                placeholder="e.g. Complimentary transfer back to Colombo Airport or south coast beach resort..."
                                rows={2}
                            />
                        </div>
                    </div>

                    <div>
                        <FieldLabel>Accessibility & Fitness Information</FieldLabel>
                        <FormTextarea
                            value={draftCategoryData.accessibilityInfo ?? ""}
                            onChange={(v) => updateDraft("accessibilityInfo", v)}
                            placeholder="e.g. Sigiriya Rock Fortress involves climbing 1,200 steps. Moderate fitness recommended..."
                            rows={2}
                        />
                    </div>
                </div>
            </SectionCard>
        </div>
    );
}

const EXPERIENCE_ACTIVITY_TYPES = [
    "Wildlife Safari & Jeep Tour",
    "Whale & Dolphin Watching",
    "Surfing Lesson",
    "Scuba Diving & Snorkeling",
    "Cooking Class",
    "Extreme & Adventure (Bungee / Zipline / Rafting)",
    "Hot Air Balloon",
    "Boat & River Cruise",
    "Tea Estate & Cultural",
    "Wellness & Ayurveda",
    "Tuk-Tuk / Cycling Tour",
    "City Walk",
    "Food Tour",
    "Cultural",
    "Adventure",
    "Wellness",
    "Workshop",
    "Photography",
    "Water Sports",
    "Hiking",
];

const EXPERIENCE_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const EXPERIENCE_NOT_SUITABLE_OPTIONS = [
    "Pregnant travelers",
    "Back or heart conditions",
    "Wheelchair users",
    "Fear of heights",
    "Non-swimmers",
];

function ExperienceDetails() {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const updateDraft = (key: string, value: any) => {
        setDraft({ categoryData: { ...(useListingDraftStore.getState().categoryData || {}), [key]: value } });
    };

    const highlights = draftCategoryData.highlights ?? [];
    const included = draftCategoryData.includedItems ?? [];
    const excluded = draftCategoryData.excludedItems ?? [];
    const languages = draftCategoryData.languages ?? [];
    const toBring = draftCategoryData.whatToBring ?? [];
    const pickupTowns: string[] = Array.isArray(draftCategoryData.pickupTowns) ? draftCategoryData.pickupTowns : [];
    const pickupSupported: boolean = draftCategoryData.pickupSupported ?? true;
    const operatingDays: string[] = Array.isArray(draftCategoryData.operatingDays) && draftCategoryData.operatingDays.length > 0
        ? draftCategoryData.operatingDays
        : EXPERIENCE_DAYS;
    const experienceTimeSlots: SafariCustomTimeSlot[] = Array.isArray(draftCategoryData.experienceTimeSlots)
        ? draftCategoryData.experienceTimeSlots
        : [];
    const safety = draftCategoryData.safetyRequirements ?? {};
    const notSuitableFor: string[] = Array.isArray(safety.notSuitableFor) ? safety.notSuitableFor : [];
    const returnSameAsMeeting: boolean = draftCategoryData.returnSameAsMeeting ?? true;
    const experienceItinerary = Array.isArray(draftCategoryData.itinerary) ? draftCategoryData.itinerary : [];

    const saveExperienceSlots = (next: SafariCustomTimeSlot[]) => {
        const current = useListingDraftStore.getState().categoryData || {};
        setDraft({
            categoryData: {
                ...current,
                experienceTimeSlots: next,
                departureTimes: next.filter((s) => s.enabled !== false).map((s) => s.label),
            },
        });
    };

    const updateSafety = (field: string, value: any) => {
        updateDraft("safetyRequirements", { ...safety, [field]: value });
    };

    const toggleOperatingDay = (day: string) => {
        const next = operatingDays.includes(day)
            ? operatingDays.filter((d) => d !== day)
            : [...operatingDays, day];
        updateDraft("operatingDays", next.length > 0 ? next : [day]);
    };

    const toggleNotSuitable = (item: string) => {
        const next = notSuitableFor.includes(item)
            ? notSuitableFor.filter((x) => x !== item)
            : [...notSuitableFor, item];
        updateSafety("notSuitableFor", next);
    };

    return (
        <div className="space-y-4">
            <SectionCard title="Experience Overview">
                <div className="grid grid-cols-3 gap-4 mb-4">
                    <div>
                        <FieldLabel>Activity Type</FieldLabel>
                        <CreatableSelect
                            value={draftCategoryData.activityType ?? "Whale & Dolphin Watching"}
                            onChange={(v) => updateDraft("activityType", v)}
                            options={EXPERIENCE_ACTIVITY_TYPES}
                            placeholder="Select or type activity type..."
                        />
                    </div>
                    <div>
                        <FieldLabel>Meeting Point</FieldLabel>
                        <FormInput value={draftCategoryData.meetingPoint ?? ""} onChange={(v) => updateDraft("meetingPoint", v)} placeholder="e.g. Mirissa Harbour / Galle Face" />
                    </div>
                    <div>
                        <FieldLabel>Duration</FieldLabel>
                        <DurationHoursMinutesInput
                            minutesValue={String(draftCategoryData.durationMinutes ?? "")}
                            onChange={(v) => updateDraft("durationMinutes", v)}
                        />
                    </div>
                    <div>
                        <FieldLabel>Difficulty Level</FieldLabel>
                        <SelectField value={draftCategoryData.difficultyLevel ?? "Easy"} onChange={(v) => updateDraft("difficultyLevel", v)} options={["Easy", "Moderate", "Challenging"]} />
                    </div>
                    <div>
                        <FieldLabel>Age Restriction</FieldLabel>
                        <SelectField
                            value={draftCategoryData.ageRestriction || "All Ages"}
                            onChange={(v) => updateDraft("ageRestriction", v)}
                            options={["All Ages", "3+", "5+", "8+", "12+", "16+", "18+"]}
                        />
                    </div>
                    <div>
                        <FieldLabel>Minimum Group Size</FieldLabel>
                        <FormInput value={draftCategoryData.minGroupSize ?? "1"} onChange={(v) => updateDraft("minGroupSize", v)} type="number" />
                    </div>
                    <div>
                        <FieldLabel>Maximum Group Size</FieldLabel>
                        <FormInput value={draftCategoryData.maxGroupSize ?? "10"} onChange={(v) => updateDraft("maxGroupSize", v)} type="number" />
                    </div>
                </div>
                <div className="grid grid-cols-2 gap-3 mb-4">
                    {[
                        { label: "Pickup Supported", key: "pickupSupported" },
                        { label: "Private Available", key: "privateAvailable" },
                    ].map(({ label, key }) => {
                        const checked = draftCategoryData[key] ?? true;
                        return (
                            <ActivityTickButton
                                key={label}
                                label={label}
                                checked={checked}
                                onToggle={() => updateDraft(key, !checked)}
                            />
                        );
                    })}
                </div>

                {/* Departure, Return & Pickup (unified — zero duplication) */}
                <div className="space-y-3 pt-3" style={{ borderTop: "1px solid var(--border-light)" }}>
                    {pickupSupported && (
                        <div>
                            <FieldLabel>Pickup Towns / Supported Areas (optional)</FieldLabel>
                            <TagInput
                                tags={pickupTowns}
                                onChange={(v) => updateDraft("pickupTowns", v)}
                                placeholder="e.g. Mirissa, Weligama, Galle Hotels..."
                            />
                        </div>
                    )}
                    <div>
                        <FieldLabel>Meeting &amp; Pickup Instructions (optional)</FieldLabel>
                        <FormInput
                            value={draftCategoryData.pickupNotes || draftCategoryData.meetingInstructions || ""}
                            onChange={(v) => {
                                const current = useListingDraftStore.getState().categoryData || {};
                                setDraft({ categoryData: { ...current, pickupNotes: v, meetingInstructions: v } });
                            }}
                            placeholder="e.g. Guide will wait opposite Mirissa Harbour holding a name board..."
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <ActivityTickButton
                            label="Ends at the same departure / meeting point"
                            checked={returnSameAsMeeting}
                            onToggle={() => updateDraft("returnSameAsMeeting", !returnSameAsMeeting)}
                            className="py-2"
                        />
                    </div>
                    {!returnSameAsMeeting && (
                        <div>
                            <FieldLabel>Return / Drop-off Point</FieldLabel>
                            <FormInput
                                value={draftCategoryData.returnPoint ?? ""}
                                onChange={(v) => updateDraft("returnPoint", v)}
                                placeholder="e.g. Galle Fort Main Gate or Colombo Hotel Drop-off"
                            />
                        </div>
                    )}
                </div>
            </SectionCard>

            <SectionCard title="Schedule & Booking Rules">
                <div className="space-y-4">
                    <div>
                        <FieldLabel>Operating Days</FieldLabel>
                        <div className="flex flex-wrap gap-2">
                            {EXPERIENCE_DAYS.map((day) => {
                                const active = operatingDays.includes(day);
                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => toggleOperatingDay(day)}
                                        className="px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all"
                                        style={{
                                            background: active ? "var(--active-overlay)" : "var(--input-background)",
                                            border: active ? "1px solid var(--accent-navy-light)" : "1px solid var(--border-light)",
                                            color: active ? "var(--text-primary)" : "var(--text-secondary)",
                                        }}
                                    >
                                        {day}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div>
                        <FieldLabel>Available Time Slots</FieldLabel>
                        <ActivityTimeSlotsCard
                            subtitle="Add each start & end time you operate (from 30 mins to Full Day). Guests pick their preferred time slot first, then choose a package in Pricing & Options."
                            slots={experienceTimeSlots}
                            onChange={saveExperienceSlots}
                            defaultStart="08:00"
                            defaultEnd="11:00"
                        />
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Safety, Health & Physical Requirements">
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Min Weight (kg, optional)</FieldLabel>
                            <FormInput
                                value={String(safety.minWeightKg ?? "")}
                                onChange={(v) => updateSafety("minWeightKg", v)}
                                type="number"
                                placeholder="e.g. 40 (for bungee / zipline)"
                            />
                        </div>
                        <div>
                            <FieldLabel>Max Weight (kg, optional)</FieldLabel>
                            <FormInput
                                value={String(safety.maxWeightKg ?? "")}
                                onChange={(v) => updateSafety("maxWeightKg", v)}
                                type="number"
                                placeholder="e.g. 110"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        {[
                            { label: "Swimming Required", key: "swimmingRequired", defaultVal: false },
                            { label: "Safety Gear Included", key: "safetyGearIncluded", defaultVal: true },
                        ].map(({ label, key, defaultVal }) => {
                            const checked = safety[key] ?? defaultVal;
                            return (
                                <ActivityTickButton
                                    key={key}
                                    label={label}
                                    checked={checked}
                                    onToggle={() => updateSafety(key, !checked)}
                                />
                            );
                        })}
                    </div>
                    <div>
                        <FieldLabel>Not Suitable For</FieldLabel>
                        <div className="flex flex-wrap gap-2">
                            {EXPERIENCE_NOT_SUITABLE_OPTIONS.map((item) => {
                                const active = notSuitableFor.includes(item);
                                return (
                                    <button
                                        key={item}
                                        type="button"
                                        onClick={() => toggleNotSuitable(item)}
                                        className="px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all"
                                        style={{
                                            background: active ? "var(--active-overlay)" : "var(--input-background)",
                                            border: active ? "1px solid var(--accent-navy-light)" : "1px solid var(--border-light)",
                                            color: active ? "var(--text-primary)" : "var(--text-secondary)",
                                        }}
                                    >
                                        {active ? "✓ " : ""}{item}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Experience Details">
                <div className="space-y-4">
                    <div>
                        <FieldLabel>Highlights</FieldLabel>
                        <TagInput tags={highlights} onChange={(v) => updateDraft("highlights", v)} placeholder="Add highlight..." />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Included Items</FieldLabel>
                            <TagInput tags={included} onChange={(v) => updateDraft("includedItems", v)} placeholder="Add included..." />
                        </div>
                        <div>
                            <FieldLabel>Excluded Items</FieldLabel>
                            <TagInput tags={excluded} onChange={(v) => updateDraft("excludedItems", v)} placeholder="Add excluded..." />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Languages</FieldLabel>
                            <TagInput tags={languages} onChange={(v) => updateDraft("languages", v)} placeholder="Add language..." />
                        </div>
                        <div>
                            <FieldLabel>What to Bring</FieldLabel>
                            <TagInput tags={toBring} onChange={(v) => updateDraft("whatToBring", v)} placeholder="Add item..." />
                        </div>
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="What to Expect (Optional Step-by-Step Schedule)">
                <div className="space-y-3">
                    {experienceItinerary.length === 0 ? (
                        <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                            Optionally break down the experience into steps (e.g. Check-in, Main Activity, Refreshments).
                        </p>
                    ) : (
                        experienceItinerary.map((step: any, idx: number) => (
                            <div
                                key={step.id || idx}
                                className="rounded-xl p-3 space-y-2.5"
                                style={{
                                    background: "var(--input-background)",
                                    border: "1px solid var(--border-light)",
                                }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-secondary)" }}>
                                        Step {idx + 1}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            updateDraft(
                                                "itinerary",
                                                experienceItinerary.filter((_: any, i: number) => i !== idx)
                                            )
                                        }
                                        className="text-[11px] font-medium"
                                        style={{ color: "var(--error, #ef4444)" }}
                                    >
                                        Remove
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                    <div className="md:col-span-2">
                                        <FieldLabel>Stop / Step Title</FieldLabel>
                                        <FormInput
                                            value={step.title ?? ""}
                                            onChange={(v) =>
                                                updateDraft(
                                                    "itinerary",
                                                    experienceItinerary.map((s: any, i: number) =>
                                                        i === idx ? { ...s, title: v } : s
                                                    )
                                                )
                                            }
                                            placeholder="e.g. Gangaramaya Temple / Safety briefing"
                                        />
                                    </div>
                                    <div>
                                        <FieldLabel>Approx. Duration</FieldLabel>
                                        <FormInput
                                            value={step.time ?? ""}
                                            onChange={(v) =>
                                                updateDraft(
                                                    "itinerary",
                                                    experienceItinerary.map((s: any, i: number) =>
                                                        i === idx ? { ...s, time: v } : s
                                                    )
                                                )
                                            }
                                            placeholder="e.g. 20 mins"
                                        />
                                    </div>
                                    <div>
                                        <FieldLabel>Admission Ticket</FieldLabel>
                                        <SelectField
                                            value={step.admissionTicket ?? "Not Applicable"}
                                            onChange={(v) =>
                                                updateDraft(
                                                    "itinerary",
                                                    experienceItinerary.map((s: any, i: number) =>
                                                        i === idx ? { ...s, admissionTicket: v } : s
                                                    )
                                                )
                                            }
                                            options={["Not Applicable", "Admission Ticket Included", "Admission Ticket Not Included", "Free Entry"]}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <FieldLabel>Short Description (optional)</FieldLabel>
                                    <FormInput
                                        value={step.description ?? ""}
                                        onChange={(v) =>
                                            updateDraft(
                                                "itinerary",
                                                experienceItinerary.map((s: any, i: number) =>
                                                    i === idx ? { ...s, description: v } : s
                                                )
                                            )
                                        }
                                        placeholder="What happens during this part of the experience?"
                                    />
                                </div>
                            </div>
                        ))
                    )}
                    <button
                        type="button"
                        onClick={() =>
                            updateDraft("itinerary", [
                                ...experienceItinerary,
                                { id: `step_${Date.now()}`, time: "", title: "", description: "" },
                            ])
                        }
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] transition-all"
                        style={{
                            background: "var(--active-overlay)",
                            color: "var(--accent-navy-light)",
                            border: "1px solid var(--border-accent)",
                        }}
                    >
                        <Plus size={12} />
                        Add Step
                    </button>
                </div>
            </SectionCard>
        </div>
    );
}

function TransferDetails() {
    const [vehicleTypes, setVehicleTypes] = useState(["Luxury Sedan", "SUV", "Van"]);
    const [included, setIncluded] = useState(["Meet & Greet service", "Flight tracking", "1 hour complimentary wait", "All tolls & parking"]);
    const [excluded, setExcluded] = useState(["Extra waiting charges", "Tips & gratuities"]);

    return (
        <div className="space-y-4">
            <SectionCard title="Transfer Details">
                <div className="grid grid-cols-3 gap-4 mb-4">
                    <div>
                        <FieldLabel>Origin Type</FieldLabel>
                        <SelectField value="Airport" onChange={() => { }} options={["Airport", "Hotel", "Port", "Train Station", "Custom Location"]} />
                    </div>
                    <div>
                        <FieldLabel>Destination Type</FieldLabel>
                        <SelectField value="Hotel" onChange={() => { }} options={["Airport", "Hotel", "Port", "Train Station", "Custom Location"]} />
                    </div>
                    <div>
                        <FieldLabel>Estimated Duration (minutes)</FieldLabel>
                        <FormInput value="45" onChange={() => { }} type="number" />
                    </div>
                    <div>
                        <FieldLabel>Max Passengers</FieldLabel>
                        <FormInput value="4" onChange={() => { }} type="number" />
                    </div>
                    <div>
                        <FieldLabel>Max Luggage</FieldLabel>
                        <FormInput value="4 standard bags" onChange={() => { }} />
                    </div>
                    <div>
                        <FieldLabel>Operating Start Time</FieldLabel>
                        <FormInput value="00:00" onChange={() => { }} type="time" />
                    </div>
                    <div>
                        <FieldLabel>Operating End Time</FieldLabel>
                        <FormInput value="23:59" onChange={() => { }} type="time" />
                    </div>
                </div>
                <div className="grid grid-cols-3 gap-6">
                    {[
                        { label: "Air Conditioned", v: true },
                        { label: "Meet and Greet Included", v: true },
                        { label: "Child Seats Available", v: true },
                    ].map(({ label, v }) => (
                        <div key={label} className="flex items-center justify-between">
                            <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>{label}</span>
                            <Toggle value={v} onChange={() => { }} />
                        </div>
                    ))}
                </div>
            </SectionCard>

            <SectionCard title="Vehicle Types & Services">
                <div className="space-y-4">
                    <div>
                        <FieldLabel>Vehicle Types</FieldLabel>
                        <TagInput tags={vehicleTypes} onChange={setVehicleTypes} placeholder="Add vehicle type..." />
                    </div>
                    <div>
                        <FieldLabel>Vehicle Policy</FieldLabel>
                        <FormTextarea value="All vehicles are less than 3 years old, fully licensed, and maintained to high standards. Professional chauffeurs with extensive airport experience." onChange={() => { }} rows={2} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Included Services</FieldLabel>
                            <TagInput tags={included} onChange={setIncluded} placeholder="Add included..." />
                        </div>
                        <div>
                            <FieldLabel>Excluded Services</FieldLabel>
                            <TagInput tags={excluded} onChange={setExcluded} placeholder="Add excluded..." />
                        </div>
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Instructions & Policies">
                <div className="space-y-4">
                    <div>
                        <FieldLabel>Pickup Instructions</FieldLabel>
                        <FormTextarea value="Driver will meet you at Arrivals Hall with a name sign. Please share your flight details at booking for accurate tracking." onChange={() => { }} rows={3} />
                    </div>
                    <div>
                        <FieldLabel>Drop-off Instructions</FieldLabel>
                        <FormTextarea value="Driver will assist with luggage and drop you at your hotel main entrance or specified terminal for airport transfers." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Route Notes</FieldLabel>
                        <FormTextarea value="Standard route via E01 Expressway (45 mins). Scenic coastal route available on request (1 hour 15 mins, additional charge may apply)." onChange={() => { }} rows={2} />
                    </div>
                    <div>
                        <FieldLabel>Waiting Time Policy</FieldLabel>
                        <FormTextarea value="1 hour complimentary waiting time for international flights, 30 minutes for domestic flights from scheduled landing time. Additional waiting charged at $20/hour." onChange={() => { }} rows={3} />
                    </div>
                    <div>
                        <FieldLabel>Cancellation Policy</FieldLabel>
                        <FormTextarea value="Free cancellation up to 24 hours before pickup. 50% charge for cancellations within 24 hours. No refund for no-shows or cancellations within 2 hours of scheduled pickup." onChange={() => { }} rows={3} />
                    </div>
                </div>
            </SectionCard>
        </div>
    );
}

export function CategoryDetailsTab({ category }: { category: Category }) {
    const componentsByKey: Record<"stay" | "tour" | "safari" | "experience" | "transfer", React.FC> = {
        stay: StayDetails,
        tour: TourDetails,
        safari: SafariDetails,
        experience: ExperienceDetails,
        transfer: TransferDetails,
    };
    const flow = category === "Stay" ? "stay" : category === "Tour" ? "tour" : category === "Safari" ? "safari" : category === "Experience" ? "experience" : "transfer";
    const Component = componentsByKey[flow];
    return <Component />;
}

// The property types the server understands (anything else is stored but shows up as a plain hotel in guest search).
const STAY_PROPERTY_TYPES = [
    "hotel",
    "boutique-hotel",
    "resort",
    "villa",
    "apartment",
    "guesthouse",
    "bed-breakfast",
    "homestay",
    "hostel",
];

const stayTypeLabel = (value: string) => value.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The stay fields the database keeps that the other Stay sections do not edit: type, address, city, district,
 * coordinates, contact details, amenities and the admin note. Values live in the draft store as
 * `categoryData.stayProfile` and `categoryData.amenities`; ListingEditor turns them into the save payload.
 */
export function StayProfileSection({
    lat,
    setLat,
    lng,
    setLng,
}: {
    lat: string;
    setLat: (value: string) => void;
    lng: string;
    setLng: (value: string) => void;
}) {
    const stored = useListingDraftStore((s) => s.categoryData ?? {});
    const initial = (stored.stayProfile ?? {}) as Record<string, string>;
    const subcategory = useListingDraftStore((s) => s.subcategory);

    const [propertyType, setPropertyType] = useState(String(initial.propertyType || subcategory || "hotel"));
    const [address, setAddress] = useState(String(initial.address ?? ""));
    const [city, setCity] = useState(String(initial.city ?? ""));
    const [district, setDistrict] = useState(String(initial.district ?? ""));
    const [phone, setPhone] = useState(String(initial.phone ?? ""));
    const [email, setEmail] = useState(String(initial.email ?? ""));
    const [website, setWebsite] = useState(String(initial.website ?? ""));
    const [applicationNote, setApplicationNote] = useState(String(initial.applicationNote ?? ""));
    const [amenities, setAmenities] = useState<string[]>(() => (Array.isArray(stored.amenities) ? (stored.amenities as string[]) : []));

    useEffect(() => {
        const current = useListingDraftStore.getState();
        current.setDraft({
            categoryData: {
                ...(current.categoryData || {}),
                // titleIsName: in the drawer the listing title is the property name.
                stayProfile: { propertyType, address, city, district, phone, email, website, applicationNote, titleIsName: true },
                amenities,
            },
        });
    }, [propertyType, address, city, district, phone, email, website, applicationNote, amenities]);

    const typeOptions = STAY_PROPERTY_TYPES.includes(propertyType) ? STAY_PROPERTY_TYPES : [propertyType, ...STAY_PROPERTY_TYPES];

    return (
        <div className="space-y-4">
            <SectionCard title="Property type & location">
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <FieldLabel required>Property type</FieldLabel>
                        <SelectField value={stayTypeLabel(propertyType)} onChange={(label) => setPropertyType(typeOptions.find((option) => stayTypeLabel(option) === label) ?? propertyType)} options={typeOptions.map(stayTypeLabel)} />
                    </div>
                    <div>
                        <FieldLabel>City</FieldLabel>
                        <FormInput value={city} onChange={setCity} placeholder="e.g. Galle" />
                    </div>
                    <div className="col-span-2">
                        <FieldLabel>Address</FieldLabel>
                        <FormInput value={address} onChange={setAddress} placeholder="Street address" />
                    </div>
                    <div>
                        <FieldLabel>District</FieldLabel>
                        <FormInput value={district} onChange={setDistrict} placeholder="e.g. Galle District" />
                    </div>
                    <div />
                    <div className="col-span-2">
                        <GoogleMapsLinkInput lat={lat} lng={lng} setLat={setLat} setLng={setLng} />
                    </div>
                    <div>
                        <FieldLabel>Latitude</FieldLabel>
                        <FormInput value={lat} onChange={setLat} placeholder="e.g. 6.0329" />
                    </div>
                    <div>
                        <FieldLabel>Longitude</FieldLabel>
                        <FormInput value={lng} onChange={setLng} placeholder="e.g. 80.2168" />
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Contact details">
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <FieldLabel>Phone</FieldLabel>
                        <PhoneInput value={phone} onChange={setPhone} placeholder="77 123 4567" />
                    </div>
                    <div>
                        <FieldLabel>Email</FieldLabel>
                        <FormInput value={email} onChange={setEmail} type="email" placeholder="reservations@example.com" />
                    </div>
                    <div className="col-span-2">
                        <FieldLabel>Website</FieldLabel>
                        <FormInput value={website} onChange={setWebsite} type="url" placeholder="https://" />
                    </div>
                </div>
            </SectionCard>

            <SectionCard title="Amenities">
                <FieldLabel>Property amenities</FieldLabel>
                <TagInput tags={amenities} onChange={setAmenities} placeholder="Add amenity (e.g. Pool, Free WiFi)..." />
            </SectionCard>

            <SectionCard title="Application note">
                <FieldLabel>Note kept with this property's application</FieldLabel>
                <FormTextarea value={applicationNote} onChange={setApplicationNote} rows={3} placeholder="e.g. why a change was requested or approved" />
            </SectionCard>
        </div>
    );
}

export function RoomsSection() {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const [rooms, setRooms] = useState<RoomType[]>(() =>
        ((draftCategoryData.roomTypes ?? []) as RoomType[]).map((room) => ({
            ...room,
            type: normalizeStayRoomType(room.type),
            smoking: typeof room.smoking === "boolean" ? room.smoking : false,
            guestAccess: typeof room.guestAccess === "boolean" ? room.guestAccess : false,
            hasBeds: typeof room.hasBeds === "boolean" ? room.hasBeds : false,
            discounts: normalizeRoomDiscounts(room.discounts),
        })),
    );

    const [paymentPolicy, setPaymentPolicy] = useState<"pay_at_property" | "full_online_payment">(
        draftCategoryData.paymentPolicy ?? "pay_at_property"
    );

    useEffect(() => {
        setDraft({ categoryData: { ...(useListingDraftStore.getState().categoryData || {}), roomTypes: rooms, paymentPolicy } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rooms, paymentPolicy]);

    const addRoom = () => {
        const usedTypes = new Set(rooms.map((r) => r.type));
        const availableType = ROOM_TYPE_OPTIONS.find((t) => !usedTypes.has(t)) || "Custom Room";

        const newRoom: RoomType = {
            id: `room_${Date.now()}`,
            type: availableType,
            count: "1",
            beds: "0",
            hasBeds: false,
            cribs: "0",
            maxGuests: "",
            size: "",
            smoking: false,
            bathroomType: "",
            bathroomItems: [],
            guestAccess: false,
            pricePerNight: "",
            currency: "LKR",
            discounts: [],
        };
        setRooms((r) => [...r, newRoom]);
    };

    const removeRoom = (id: string) => setRooms((r) => r.filter((x) => x.id !== id));

    const updateRoom = (id: string, updates: Partial<RoomType>) =>
        setRooms((r) => r.map((room) => (room.id === id ? { ...room, ...updates } : room)));

    const addDiscount = (roomId: string) => {
        const currentRoom = rooms.find((room) => room.id === roomId);
        if (!currentRoom) return;

        updateRoom(roomId, {
            discounts: [
                ...currentRoom.discounts,
                {
                    id: `discount_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                    label: "New discount",
                    type: "percentage",
                    value: "10",
                },
            ],
        });
    };

    const updateDiscount = (roomId: string, discountId: string, updates: Partial<RoomDiscount>) => {
        const currentRoom = rooms.find((room) => room.id === roomId);
        if (!currentRoom) return;

        updateRoom(roomId, {
            discounts: currentRoom.discounts.map((discount) => (discount.id === discountId ? { ...discount, ...updates } : discount)),
        });
    };

    const removeDiscount = (roomId: string, discountId: string) => {
        const currentRoom = rooms.find((room) => room.id === roomId);
        if (!currentRoom) return;

        updateRoom(roomId, {
            discounts: currentRoom.discounts.filter((discount) => discount.id !== discountId),
        });
    };

    return (
        <div className="space-y-4">
            <SectionCard title="Rooms">
                <div className="flex items-center justify-between mb-3">
                    <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>Manage room types for this property. Add one entry per room type.</p>
                    <button onClick={addRoom} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-[13px]" style={{ background: "var(--accent-navy)", color: "white", fontWeight: 600, boxShadow: "0 0 12px var(--border-accent)" }}>
                        <Plus size={14} />
                        Add Room
                    </button>
                </div>

                <div className="space-y-3">
                    {rooms.length === 0 ? (
                        <div style={{ color: "var(--text-secondary)" }}>No rooms added yet.</div>
                    ) : (
                        rooms.map((room) => {
                            const hasBedOptions = room.hasBeds ?? (Object.values(room.bedBreakdown ?? {}).some((count) => count > 0) || (room.beds !== "" && room.beds !== "0"));
                            const discountSummary = calculateDiscountedPrice(room.pricePerNight, room.discounts);

                            return (
                                <div key={room.id} className="p-3 rounded-lg" style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)" }}>
                                    <div className="grid grid-cols-2 gap-4 mb-2">
                                        <div>
                                            <FieldLabel required>Room Type / Name</FieldLabel>
                                            <div className="space-y-1.5">
                                                <SelectField
                                                    value={ROOM_TYPE_OPTIONS.includes(room.type) ? room.type : "Custom"}
                                                    onChange={(v) => {
                                                        if (v === "Custom") {
                                                            updateRoom(room.id, { type: "Custom Room" });
                                                        } else {
                                                            updateRoom(room.id, { type: v });
                                                        }
                                                    }}
                                                    options={[...ROOM_TYPE_OPTIONS, "Custom"]}
                                                />
                                                {(!ROOM_TYPE_OPTIONS.includes(room.type) || room.type === "Custom Room") && (
                                                    <FormInput
                                                        value={room.type === "Custom Room" ? "" : room.type}
                                                        onChange={(v) => updateRoom(room.id, { type: v || "Custom Room" })}
                                                        placeholder="Type custom room name (e.g. Royal Water Villa)..."
                                                    />
                                                )}
                                                {rooms.some((r) => r.id !== room.id && r.type.trim().toLowerCase() === room.type.trim().toLowerCase() && room.type.trim().length > 0 && room.type !== "Custom Room" && room.type !== "Custom") && (
                                                    <div className="p-2 rounded-lg text-[11px] font-semibold mt-1.5 flex items-start gap-1.5" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", color: "#ef4444" }}>
                                                        <span className="text-xs shrink-0">⚠️</span>
                                                        <span>
                                                            <strong>Room type already exists!</strong> Please use a unique name or increase the <strong>Count</strong> field instead.
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div>
                                            <FieldLabel required>Count</FieldLabel>
                                            <FormInput value={room.count} onChange={(v) => updateRoom(room.id, { count: v })} type="number" />
                                        </div>
                                        <div className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}>
                                            <div>
                                                <p className="text-[12px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>Beds</p>
                                                <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Enable this if the room has beds to configure.</p>
                                            </div>
                                            <Toggle
                                                value={hasBedOptions}
                                                onChange={(enabled) => updateRoom(room.id, { hasBeds: enabled, beds: enabled ? (room.beds || "1") : "0", bedBreakdown: enabled ? (room.bedBreakdown ?? {}) : {} })}
                                            />
                                        </div>
                                    </div>

                                    {hasBedOptions ? (
                                        <div className="mb-3">
                                            <FieldLabel>Beds</FieldLabel>
                                            <div className="space-y-2">
                                                {[
                                                    { key: "Twin", label: "Twin bed(s)", desc: "35–51 inches wide" },
                                                    { key: "Full", label: "Full bed(s)", desc: "52–59 inches wide" },
                                                    { key: "Queen", label: "Queen bed(s)", desc: "60–70 inches wide" },
                                                    { key: "King", label: "King bed(s)", desc: "71–81 inches wide" },
                                                    { key: "Bunk", label: "Bunk bed", desc: "Varying sizes" },
                                                    { key: "Sofa", label: "Sofa bed", desc: "Varying sizes" },
                                                    { key: "Futon", label: "Futon bed(s)", desc: "Varying sizes" },
                                                ].map(({ key, label, desc }) => {
                                                    const count = room.bedBreakdown?.[key] ?? 0;
                                                    return (
                                                        <div key={key} className="flex items-center justify-between">
                                                            <div>
                                                                <div style={{ fontWeight: 600 }}>{label}</div>
                                                                <div className="text-[12px]" style={{ color: "var(--text-secondary)" }}>{desc}</div>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <button onClick={() => updateRoom(room.id, { bedBreakdown: { ...(room.bedBreakdown || {}), [key]: Math.max(0, count - 1) } })} className="px-2 py-1 rounded-lg" style={{ border: "1px solid var(--border-light)", background: "var(--bg-card)" }}>
                                                                    <Minus size={14} />
                                                                </button>
                                                                <div style={{ minWidth: 28, textAlign: "center" }}>{count}</div>
                                                                <button onClick={() => updateRoom(room.id, { bedBreakdown: { ...(room.bedBreakdown || {}), [key]: count + 1 } })} className="px-2 py-1 rounded-lg" style={{ border: "1px solid var(--border-light)", background: "var(--bg-card)" }}>
                                                                    <Plus size={14} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ) : null}

                                    <div className="mb-3">
                                        <FieldLabel>Room photos</FieldLabel>
                                        <RoomPhotosField
                                            value={room.gallery ?? []}
                                            onChange={(urls) => updateRoom(room.id, { gallery: urls })}
                                        />
                                    </div>

                                    <div className="mb-2">
                                        <FieldLabel>Room description</FieldLabel>
                                        <FormTextarea
                                            value={room.description ?? ""}
                                            onChange={(v) => updateRoom(room.id, { description: v })}
                                            rows={2}
                                            placeholder="What guests should know about this room"
                                        />
                                    </div>
                                    <div className="grid grid-cols-3 gap-4 mb-2">
                                        <div>
                                            <FieldLabel required>Max Guests</FieldLabel>
                                            <FormInput value={room.maxGuests} onChange={(v) => updateRoom(room.id, { maxGuests: v })} type="number" />
                                        </div>
                                        <div>
                                            <FieldLabel>Size (sqm)</FieldLabel>
                                            <FormInput value={room.size} onChange={(v) => updateRoom(room.id, { size: v })} />
                                        </div>
                                        <div>
                                            <FieldLabel>Smoking allowed</FieldLabel>
                                            <Toggle value={room.smoking} onChange={(v) => updateRoom(room.id, { smoking: v })} />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4 mb-2">
                                        <div>
                                            <FieldLabel>Bathroom Type</FieldLabel>
                                            <SelectField value={room.bathroomType} onChange={(v) => updateRoom(room.id, { bathroomType: v })} options={["Private", "Shared", "Ensuite"]} />
                                        </div>
                                        <div>
                                            <FieldLabel>Room View</FieldLabel>
                                            <SelectField
                                                value={room.roomView || "None / Standard"}
                                                onChange={(v) => updateRoom(room.id, { roomView: v })}
                                                options={STAY_ROOM_VIEW_OPTIONS}
                                            />
                                        </div>
                                    </div>
                                    <div className="mb-3">
                                        <FieldLabel>Room Amenities</FieldLabel>
                                        <div className="flex flex-wrap gap-1.5 mt-1">
                                            {STAY_ROOM_AMENITY_OPTIONS.map((amenity) => {
                                                const currentAmenities = room.roomAmenities ?? [];
                                                const active = currentAmenities.includes(amenity);
                                                return (
                                                    <button
                                                        key={amenity}
                                                        type="button"
                                                        onClick={() => {
                                                            const next = active
                                                                ? currentAmenities.filter((a) => a !== amenity)
                                                                : [...currentAmenities, amenity];
                                                            updateRoom(room.id, { roomAmenities: next });
                                                        }}
                                                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all"
                                                        style={{
                                                            background: active ? "var(--active-overlay)" : "var(--bg-card)",
                                                            border: active ? "1px solid var(--accent-navy-light)" : "1px solid var(--border-light)",
                                                            color: active ? "var(--text-primary)" : "var(--text-tertiary)",
                                                        }}
                                                    >
                                                        {active ? "✓ " : "+ "}{amenity}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                    <div className="mb-2">
                                        <FieldLabel>Bathroom Items</FieldLabel>
                                        <TagInput tags={room.bathroomItems} onChange={(tags) => updateRoom(room.id, { bathroomItems: tags })} placeholder="Type and press Enter..." />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-2">
                                        <div>
                                            <FieldLabel>Guest Access</FieldLabel>
                                            <div className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}>
                                                <div>
                                                    <p className="text-[12px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>Guest access</p>
                                                    <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Turn this on if guests can access this room.</p>
                                                </div>
                                                <Toggle value={room.guestAccess} onChange={(v) => updateRoom(room.id, { guestAccess: v })} />
                                            </div>
                                        </div>
                                        <div>
                                            <FieldLabel required>Price per night</FieldLabel>
                                            <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
                                                <input
                                                    value={room.pricePerNight}
                                                    onChange={(e) => updateRoom(room.id, { pricePerNight: e.target.value })}
                                                    type="number"
                                                    min={1}
                                                    step="0.01"
                                                    placeholder="0.00"
                                                    className="w-full px-3 py-2 rounded-lg text-[13px] outline-none transition-all"
                                                    style={{
                                                        background: "var(--input-background)",
                                                        border: "1px solid var(--border-light)",
                                                        color: "var(--text-primary)",
                                                    }}
                                                />
                                                <SelectField value="LKR" onChange={() => updateRoom(room.id, { currency: "LKR" })} options={CURRENCIES} />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 gap-4">
                                        <div className="flex items-center justify-between gap-3">
                                            <FieldLabel>Discounts</FieldLabel>
                                            <button
                                                onClick={() => addDiscount(room.id)}
                                                className="px-3 py-1.5 rounded-lg text-[12px] transition-all"
                                                style={{ background: "var(--active-overlay)", color: "var(--accent-navy-light)", border: "1px solid var(--border-accent)" }}
                                            >
                                                Add Discount
                                            </button>
                                        </div>
                                        <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                            Percentage discounts must be between 0 and 100. Flat discounts cannot exceed the remaining room price.
                                        </p>
                                    </div>
                                    <div className="space-y-2">
                                        {room.discounts.length === 0 ? (
                                            <div className="rounded-lg px-3 py-2 text-[12px]" style={{ background: "var(--bg-card)", border: "1px dashed var(--border-light)", color: "var(--text-tertiary)" }}>
                                                No discounts added yet.
                                            </div>
                                        ) : (
                                            room.discounts.map((discount) => (
                                                <div key={discount.id} className="grid grid-cols-[1.3fr_140px_110px_auto] gap-2 items-end rounded-lg p-2" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}>
                                                    <div>
                                                        <FieldLabel>Discount name</FieldLabel>
                                                        <FormInput
                                                            value={discount.label}
                                                            onChange={(v) => updateDiscount(room.id, discount.id, { label: v })}
                                                            placeholder="e.g. Weekly stay"
                                                        />
                                                    </div>
                                                    <div>
                                                        <FieldLabel>Type</FieldLabel>
                                                        <SelectField
                                                            value={discount.type}
                                                            onChange={(v) => updateDiscount(room.id, discount.id, { type: v as DiscountType })}
                                                            options={["percentage", "flat"]}
                                                        />
                                                    </div>
                                                    <div>
                                                        <FieldLabel>Value</FieldLabel>
                                                        <FormInput
                                                            value={discount.value}
                                                            onChange={(v) => updateDiscount(room.id, discount.id, { value: v })}
                                                            type="number"
                                                            placeholder={discount.type === "percentage" ? "10" : "25"}
                                                        />
                                                    </div>
                                                    <button
                                                        onClick={() => removeDiscount(room.id, discount.id)}
                                                        className="h-9 px-3 rounded-lg text-[12px] transition-all"
                                                        style={{ color: "var(--text-secondary)", border: "1px solid var(--border-light)" }}
                                                    >
                                                        Remove
                                                    </button>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                    <div
                                        className="mt-3 rounded-lg px-3 py-2"
                                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)" }}
                                    >
                                        <div className="flex items-center justify-between gap-3">
                                            <div>
                                                <p className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-tertiary)", fontWeight: 600 }}>
                                                    Discounted price preview
                                                </p>
                                                <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                                                    Base LKR {discountSummary.basePrice !== null ? discountSummary.basePrice.toFixed(2) : "0.00"}
                                                </p>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                                    Estimated final rate
                                                </p>
                                                <p className="text-[16px]" style={{ color: "var(--accent-navy-light)", fontWeight: 700 }}>
                                                    {discountSummary.finalPrice !== null ? `LKR ${discountSummary.finalPrice.toFixed(2)}` : "--"}
                                                </p>
                                            </div>
                                        </div>
                                        {discountSummary.basePrice !== null ? (
                                            <div className="mt-2 flex items-center justify-between text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                                <span>Discount total: {discountSummary.discountTotal !== null ? `LKR ${discountSummary.discountTotal.toFixed(2)}` : "--"}</span>
                                                <span>Before discount: LKR {discountSummary.basePrice.toFixed(2)}</span>
                                            </div>
                                        ) : null}
                                        {discountSummary.hasInvalidDiscount ? (
                                            <p className="mt-1 text-[11px]" style={{ color: "#d97706" }}>
                                                One or more discount values are invalid.
                                            </p>
                                        ) : null}
                                    </div>
                                    <div className="flex justify-end mt-3">
                                        <button onClick={() => removeRoom(room.id)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px]" style={{ background: "var(--bg-card)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}>
                                            <Trash2 size={14} />
                                            Remove
                                        </button>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </SectionCard>

            <SectionCard title="Payment Options">
                <div
                    className="flex items-center justify-between gap-4 rounded-xl px-4 py-3"
                    style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)" }}
                >
                    <div>
                        <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                            Allow Pay at Property
                        </p>
                        <p className="text-[11px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
                            Online card payments are always enabled for all listings. Turn this off if you only want guests to pay online.
                        </p>
                    </div>
                    <Toggle
                        value={paymentPolicy !== "full_online_payment" && (paymentPolicy as string) !== "online_only"}
                        onChange={(allow) => setPaymentPolicy(allow ? "pay_at_property" : "full_online_payment")}
                    />
                </div>
            </SectionCard>
        </div>
    );
}

export function ImagesSection({ title = "Property Images", noun = "property" }: { title?: string; noun?: string } = {}) {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);

    const [cover, setCover] = useState<string>(() => draftCategoryData.images?.cover ?? "");
    const [gallery, setGallery] = useState<string[]>(() => draftCategoryData.images?.gallery ?? []);

    const handleCoverDrop = useCallback(async (acceptedFiles: File[]) => {
        const [file] = acceptedFiles;
        if (!file) return;

        const dataUrl = await readFileAsDataUrl(file);
        setCover(dataUrl);
    }, []);

    const handleGalleryDrop = useCallback(async (acceptedFiles: File[]) => {
        if (!acceptedFiles.length) return;

        const dataUrls = await filesToDataUrls(acceptedFiles);
        setGallery((currentGallery) => [...currentGallery, ...dataUrls]);
    }, []);

    const coverDropzone = useDropzone({
        onDrop: handleCoverDrop,
        accept: { "image/*": [] },
        multiple: false,
        noClick: true,
        noKeyboard: true,
    });

    const galleryDropzone = useDropzone({
        onDrop: handleGalleryDrop,
        accept: { "image/*": [] },
        multiple: true,
        noClick: true,
        noKeyboard: true,
    });

    useEffect(() => {
        setDraft({ categoryData: { ...(useListingDraftStore.getState().categoryData || {}), images: { cover, gallery } } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cover, gallery]);

    return (
        <div className="space-y-4">
            <SectionCard title={title}>
                <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                        <FieldLabel>Cover Image</FieldLabel>
                        <div className="space-y-3">
                            <div
                                {...coverDropzone.getRootProps()}
                                className="rounded-xl p-4 transition-all"
                                style={{
                                    background: coverDropzone.isDragActive ? "var(--active-overlay)" : "var(--bg-card)",
                                    border: `1px dashed ${coverDropzone.isDragActive ? "var(--border-accent)" : "var(--border-light)"}`,
                                }}
                            >
                                <input {...coverDropzone.getInputProps()} />
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "var(--bg-panel)", color: "var(--accent-navy-light)" }}>
                                            <Upload size={16} />
                                        </div>
                                        <div>
                                            <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                                                {coverDropzone.isDragActive ? "Drop cover image here" : "Drag & drop a cover image"}
                                            </p>
                                            <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                                                PNG, JPG, or WEBP. Recommended for the listing hero image.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={coverDropzone.open}
                                        className="px-3 py-2 rounded-lg text-[12px] transition-all"
                                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                                    >
                                        Browse files
                                    </button>
                                </div>
                            </div>
                            {cover ? (
                                <div className="relative inline-block">
                                    <img src={cover} alt="cover" style={{ width: 220, height: 132, objectFit: "cover", borderRadius: 10, border: "1px solid var(--border-light)" }} />
                                    <button type="button" aria-label="Remove cover image" onClick={() => setCover("")} className="absolute top-2 right-2 p-1" style={{ background: "rgba(0,0,0,0.5)", borderRadius: 6 }}>
                                        <Trash2 size={14} color="white" />
                                    </button>
                                </div>
                            ) : null}
                        </div>
                    </div>
                    <div>
                        <FieldLabel>Gallery Images</FieldLabel>
                        <div>
                            <div
                                {...galleryDropzone.getRootProps()}
                                className="rounded-xl p-4 transition-all"
                                style={{
                                    background: galleryDropzone.isDragActive ? "var(--active-overlay)" : "var(--bg-card)",
                                    border: `1px dashed ${galleryDropzone.isDragActive ? "var(--border-accent)" : "var(--border-light)"}`,
                                }}
                            >
                                <input {...galleryDropzone.getInputProps()} />
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "var(--bg-panel)", color: "var(--accent-navy-light)" }}>
                                            <Upload size={16} />
                                        </div>
                                        <div>
                                            <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                                                {galleryDropzone.isDragActive ? "Drop gallery images here" : "Drag & drop gallery images"}
                                            </p>
                                            <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                                                Add several images to show the {noun} from different angles.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={galleryDropzone.open}
                                        className="px-3 py-2 rounded-lg text-[12px] transition-all"
                                        style={{ background: "var(--input-background)", border: "1px solid var(--border-light)", color: "var(--text-secondary)" }}
                                    >
                                        Add photos
                                    </button>
                                </div>
                            </div>
                            <div className="flex gap-2 flex-wrap mt-3">
                                {gallery.map((src, i) => (
                                    <div key={`${src.slice(0, 24)}_${i}`} className="relative" style={{ width: 112, height: 80 }}>
                                        <img src={src} alt={`gallery-${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8, border: "1px solid var(--border-light)" }} />
                                        <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setGallery((g) => g.filter((_, idx) => idx !== i))} className="absolute top-1 right-1 p-1" style={{ background: "rgba(0,0,0,0.5)", borderRadius: 6 }}>
                                            <Trash2 size={12} color="white" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
                <div style={{ color: "var(--text-secondary)" }} className="text-[12px]">Add a high-resolution cover and several gallery images for the {noun} page.</div>
            </SectionCard>
        </div>
    );
}

const POLICY_CANCELLATION_OPTIONS: { id: string; label: string; copy: string }[] = [
    {
        id: "flexible_24h",
        label: "Flexible — Free cancellation up to 24 hours before start",
        copy: "Free cancellation up to 24 hours before departure. No refund within 24 hours.",
    },
    {
        id: "moderate_48h",
        label: "Moderate — Free up to 48 hours (50% refund 24–48h)",
        copy: "Free cancellation up to 48 hours before the activity. 50% refund for cancellations 24–48 hours before. No refund within 24 hours.",
    },
    {
        id: "standard_7d",
        label: "Standard — Free cancellation up to 7 days before start",
        copy: "Free cancellation up to 7 days before start. 50% refund within 3–7 days. No refund within 72 hours.",
    },
    {
        id: "weather_refundable",
        label: "Weather-Protected — Free 24h + full refund/reschedule for bad weather",
        copy: "Free cancellation up to 24 hours before start. Full refund or free reschedule if cancelled due to weather.",
    },
    {
        id: "non_refundable",
        label: "Non-Refundable — No refund after booking",
        copy: "Non-refundable booking. Date changes subject to operator availability.",
    },
];

const POLICY_CUTOFF_OPTIONS: { hours: string; label: string }[] = [
    { hours: "0", label: "No cutoff (book up to start time)" },
    { hours: "2", label: "2 hours before start" },
    { hours: "6", label: "6 hours before start" },
    { hours: "12", label: "12 hours before start" },
    { hours: "24", label: "24 hours before start" },
    { hours: "48", label: "48 hours before start" },
];

const POLICY_WEATHER_OPTIONS: { id: string; label: string }[] = [
    {
        id: "full_refund_or_reschedule",
        label: "Full refund or free reschedule if cancelled due to extreme weather or park closure",
    },
    {
        id: "free_reschedule_only",
        label: "Free reschedule to next available date (no cash refund)",
    },
    {
        id: "rain_or_shine",
        label: "Proceeds rain or shine (no weather refund)",
    },
];

export function PoliciesTab({ category }: { category: Category }) {
    const draftCategoryData = useListingDraftStore((s) => s.categoryData ?? {});
    const setDraft = useListingDraftStore((s) => s.setDraft);
    const isSafariOrExp = category === "Safari" || category === "Tour" || category === "Experience";

    const updatePolicyField = (updates: Record<string, any>) => {
        setDraft({
            categoryData: {
                ...(useListingDraftStore.getState().categoryData || {}),
                ...updates,
            },
        });
    };

    const currentPresetId = String(draftCategoryData.cancellationPreset || "moderate_48h");
    const selectedPreset =
        POLICY_CANCELLATION_OPTIONS.find((opt) => opt.id === currentPresetId) || POLICY_CANCELLATION_OPTIONS[1];

    const currentCutoffHours = String(draftCategoryData.bookingCutoffHours ?? "12");
    const selectedCutoff =
        POLICY_CUTOFF_OPTIONS.find((opt) => opt.hours === currentCutoffHours) || POLICY_CUTOFF_OPTIONS[3];

    const currentWeatherId = String(draftCategoryData.weatherPolicy || "full_refund_or_reschedule");
    const selectedWeather =
        POLICY_WEATHER_OPTIONS.find((opt) => opt.id === currentWeatherId) || POLICY_WEATHER_OPTIONS[0];

    const instantConfirmation = draftCategoryData.instantConfirmation ?? true;

    return (
        <div className="space-y-4">
            <SectionCard title="Cancellation & Booking Cutoff Policy">
                <div className="space-y-4">
                    <div>
                        <FieldLabel required>Cancellation Policy</FieldLabel>
                        <SelectField
                            value={selectedPreset.label}
                            onChange={(label) => {
                                const found = POLICY_CANCELLATION_OPTIONS.find((o) => o.label === label);
                                if (found) {
                                    updatePolicyField({
                                        cancellationPreset: found.id,
                                        cancellationPolicy: found.copy,
                                    });
                                }
                            }}
                            options={POLICY_CANCELLATION_OPTIONS.map((o) => o.label)}
                        />
                        <p className="text-[11px] mt-1.5" style={{ color: "var(--text-tertiary)" }}>
                            Shown to guests: {selectedPreset.copy}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <FieldLabel required>Booking Cutoff Time</FieldLabel>
                            <SelectField
                                value={selectedCutoff.label}
                                onChange={(label) => {
                                    const found = POLICY_CUTOFF_OPTIONS.find((o) => o.label === label);
                                    if (found) {
                                        updatePolicyField({ bookingCutoffHours: found.hours });
                                    }
                                }}
                                options={POLICY_CUTOFF_OPTIONS.map((o) => o.label)}
                            />
                        </div>

                        {isSafariOrExp && (
                            <div>
                                <FieldLabel>Weather / Force Majeure Policy</FieldLabel>
                                <SelectField
                                    value={selectedWeather.label}
                                    onChange={(label) => {
                                        const found = POLICY_WEATHER_OPTIONS.find((o) => o.label === label);
                                        if (found) {
                                            updatePolicyField({ weatherPolicy: found.id });
                                        }
                                    }}
                                    options={POLICY_WEATHER_OPTIONS.map((o) => o.label)}
                                />
                            </div>
                        )}
                    </div>

                    {isSafariOrExp && (
                        <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: "var(--border-light)" }}>
                            <div>
                                <p className="text-[12px] font-medium" style={{ color: "var(--text-primary)" }}>
                                    Instant Confirmation
                                </p>
                                <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                                    Automatically confirm bookings when inventory is available (turn off to approve manually).
                                </p>
                            </div>
                            <Toggle
                                value={Boolean(instantConfirmation)}
                                onChange={(v) => updatePolicyField({ instantConfirmation: v })}
                            />
                        </div>
                    )}
                </div>
            </SectionCard>

            <SectionCard title="Platform Standard Terms">
                <p className="text-[12px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    By booking this listing on Travel Ready Tours, guests agree to comply with all park, safety, and operator rules. Operators may adjust departure times or routes for safety or wildlife protection reasons.
                </p>
            </SectionCard>
        </div>
    );
}
