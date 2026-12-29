import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BedDouble, Copy, Plus, Sparkles, Star, Trash2, Users } from "lucide-react";
import { useListingDraftStore } from "../../stores/listingDraftStore";
import { FieldLabel, FormInput, SectionCard } from "./listingEditorShared";

export interface TourPaxTierDraft {
  id: string;
  minPax: string;
  maxPax: string; // empty string => open-ended (N+ pax)
  pricePerPerson: string; // LKR
  includesSingleRoom: boolean;
  label?: string;
}

export interface TourHotelTierDraft {
  id: "3_star" | "4_star" | "5_star";
  stars: 3 | 4 | 5;
  name: string;
  description: string;
  enabled: boolean;
  singleSupplement: string; // + LKR per Single room
  tripleReduction: string; // - LKR per guest in Triple room
  paxTiers: TourPaxTierDraft[];
}

export interface TourPricingConfigDraft {
  currency: "LKR";
  baseOccupancy: number;
  hasAccommodation: boolean;
  singleSupplement: string; // fallback / mirror of first enabled tier
  tripleReduction: string;
  allowSingle: boolean;
  allowDouble: boolean;
  allowTriple: boolean;
  maxOnlinePax: string; // empty => unlimited
  hotelTiers: TourHotelTierDraft[];
  paxTiers: TourPaxTierDraft[]; // used when hasAccommodation === false
}

export interface NormalizedPaxTier {
  id: string;
  minPax: number;
  maxPax: number | null;
  pricePerPerson: number;
  includesSingleRoom: boolean;
  label: string;
}

export interface NormalizedHotelTier {
  id: string;
  stars: number;
  name: string;
  description: string;
  enabled: boolean;
  singleSupplement: number;
  tripleReduction: number;
  paxTiers: NormalizedPaxTier[];
}

export interface NormalizedTourPricingPayload {
  currency: "LKR";
  baseOccupancy: number;
  hasAccommodation: boolean;
  singleSupplement: number;
  tripleReduction: number;
  allowSingle: boolean;
  allowDouble: boolean;
  allowTriple: boolean;
  maxOnlinePax: number | null;
  hotelTiers: NormalizedHotelTier[];
  paxTiers: NormalizedPaxTier[];
}

const TAX_RATE = 0.12;

const HOTEL_TIER_PRESETS: Array<{ id: "3_star" | "4_star" | "5_star"; stars: 3 | 4 | 5; name: string; description: string }> = [
  {
    id: "3_star",
    stars: 3,
    name: "3★ Standard",
    description: "Verified 3-star hotels & comfortable stays (arranged based on availability)",
  },
  {
    id: "4_star",
    stars: 4,
    name: "4★ Deluxe",
    description: "Handpicked 4-star resorts & boutique hotels (arranged based on availability)",
  },
  {
    id: "5_star",
    stars: 5,
    name: "5★ Luxury",
    description: "Premier 5-star luxury resorts & signature properties (arranged based on availability)",
  },
];

const STANDARD_BRACKETS: Array<{ minPax: string; maxPax: string; includesSingleRoom: boolean }> = [
  { minPax: "1", maxPax: "1", includesSingleRoom: true },
  { minPax: "2", maxPax: "2", includesSingleRoom: false },
  { minPax: "3", maxPax: "3", includesSingleRoom: false },
  { minPax: "4", maxPax: "6", includesSingleRoom: false },
  { minPax: "7", maxPax: "9", includesSingleRoom: false },
  { minPax: "10", maxPax: "14", includesSingleRoom: false },
  { minPax: "15", maxPax: "24", includesSingleRoom: false },
  { minPax: "25", maxPax: "", includesSingleRoom: false },
];

function sanitizeDigits(val: string): string {
  return val.replace(/[^\d]/g, "");
}

function sanitizeDecimal(val: string): string {
  const cleaned = val.replace(/[^\d.]/g, "");
  const parts = cleaned.split(".");
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
}

function toPositiveNum(val: string | number | null | undefined): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function toNonNegNum(val: string | number | null | undefined): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function toPositiveInt(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || String(val).trim() === "") return null;
  const n = Math.floor(Number(val));
  return Number.isFinite(n) && n >= 1 ? n : null;
}

function makeSeedTiers(prefix: string, fallbackPrice?: number | string | null): TourPaxTierDraft[] {
  const seed = toPositiveNum(fallbackPrice);
  if (seed > 0) {
    return [
      { id: `${prefix}-1`, minPax: "1", maxPax: "1", pricePerPerson: String(seed), includesSingleRoom: true },
      { id: `${prefix}-2`, minPax: "2", maxPax: "", pricePerPerson: String(seed), includesSingleRoom: false },
    ];
  }
  return [
    { id: `${prefix}-1`, minPax: "1", maxPax: "1", pricePerPerson: "", includesSingleRoom: true },
    { id: `${prefix}-2`, minPax: "2", maxPax: "2", pricePerPerson: "", includesSingleRoom: false },
    { id: `${prefix}-3`, minPax: "3", maxPax: "4", pricePerPerson: "", includesSingleRoom: false },
  ];
}

function hydratePaxTierList(rawTiers: any[], prefix: string): TourPaxTierDraft[] {
  return rawTiers.map((t: any, idx: number) => {
    const minP = t.minPax ?? t.min_pax ?? "";
    const maxP = t.maxPax ?? t.max_pax;
    const price = t.pricePerPerson ?? t.price_per_person ?? "";
    const incSingle = t.includesSingleRoom ?? t.includes_single_room;
    return {
      id: String(t.id || `${prefix}-${idx + 1}`),
      minPax: minP !== "" && minP !== null && minP !== undefined ? String(minP) : "",
      maxPax: maxP !== null && maxP !== undefined && maxP !== "" ? String(maxP) : "",
      pricePerPerson: price !== "" && price !== null && price !== undefined ? String(price) : "",
      includesSingleRoom:
        typeof incSingle === "boolean" ? incSingle : Number(minP) === 1 && Number(maxP) === 1,
      label: String(t.label ?? ""),
    };
  });
}

export function createDefaultTourPricingConfig(fallbackPrice?: number | string | null): TourPricingConfigDraft {
  const baseTiers = makeSeedTiers("tier", fallbackPrice);
  return {
    currency: "LKR",
    baseOccupancy: 2,
    hasAccommodation: true,
    singleSupplement: "",
    tripleReduction: "",
    allowSingle: true,
    allowDouble: true,
    allowTriple: true,
    maxOnlinePax: "",
    paxTiers: baseTiers,
    hotelTiers: HOTEL_TIER_PRESETS.map((preset) => ({
      ...preset,
      enabled: preset.id === "3_star",
      singleSupplement: "",
      tripleReduction: "",
      paxTiers: makeSeedTiers(preset.id, preset.id === "3_star" ? fallbackPrice : undefined),
    })),
  };
}

export function hydrateTourPricingConfig(raw: any, fallbackPrice?: number | string | null): TourPricingConfigDraft {
  if (!raw || typeof raw !== "object") {
    return createDefaultTourPricingConfig(fallbackPrice);
  }

  const rawHotelTiers: any[] = Array.isArray(raw.hotelTiers)
    ? raw.hotelTiers
    : Array.isArray(raw.hotel_tiers)
      ? raw.hotel_tiers
      : [];

  const rawTopTiers: any[] = Array.isArray(raw.paxTiers)
    ? raw.paxTiers
    : Array.isArray(raw.pax_tiers)
      ? raw.pax_tiers
      : [];

  if (rawHotelTiers.length === 0 && rawTopTiers.length === 0) {
    return createDefaultTourPricingConfig(fallbackPrice);
  }

  const hasAccom = raw.hasAccommodation ?? raw.has_accommodation;
  const topSingle = raw.singleSupplement ?? raw.single_supplement;
  const topTriple = raw.tripleReduction ?? raw.triple_reduction;
  const maxOnline = raw.maxOnlinePax ?? raw.max_online_pax;
  const topTiers = rawTopTiers.length > 0 ? hydratePaxTierList(rawTopTiers, "tier") : makeSeedTiers("tier", fallbackPrice);

  const byId = new Map<string, any>();
  rawHotelTiers.forEach((ht) => {
    if (ht && typeof ht === "object" && ht.id) {
      byId.set(String(ht.id).toLowerCase(), ht);
    }
  });

  const hotelTiers: TourHotelTierDraft[] = HOTEL_TIER_PRESETS.map((preset) => {
    const saved = byId.get(preset.id);
    if (saved) {
      const savedTiers = Array.isArray(saved.paxTiers)
        ? saved.paxTiers
        : Array.isArray(saved.pax_tiers)
          ? saved.pax_tiers
          : [];
      const ss = saved.singleSupplement ?? saved.single_supplement;
      const tr = saved.tripleReduction ?? saved.triple_reduction;
      return {
        ...preset,
        name: String(saved.name || preset.name),
        description: String(saved.description || preset.description),
        enabled: saved.enabled !== false,
        singleSupplement: ss !== null && ss !== undefined && Number(ss) > 0 ? String(ss) : "",
        tripleReduction: tr !== null && tr !== undefined && Number(tr) > 0 ? String(tr) : "",
        paxTiers: savedTiers.length > 0 ? hydratePaxTierList(savedTiers, preset.id) : makeSeedTiers(preset.id),
      };
    }

    // Migrate legacy single-tier pricing_config cleanly into 3★ Standard so no saved prices are lost.
    if (rawHotelTiers.length === 0 && preset.id === "3_star") {
      return {
        ...preset,
        enabled: true,
        singleSupplement: topSingle !== null && topSingle !== undefined && Number(topSingle) > 0 ? String(topSingle) : "",
        tripleReduction: topTriple !== null && topTriple !== undefined && Number(topTriple) > 0 ? String(topTriple) : "",
        paxTiers: topTiers.map((t, i) => ({ ...t, id: `3_star-${i + 1}` })),
      };
    }

    return {
      ...preset,
      enabled: false,
      singleSupplement: "",
      tripleReduction: "",
      paxTiers: makeSeedTiers(preset.id),
    };
  });

  return {
    currency: "LKR",
    baseOccupancy: Number(raw.baseOccupancy ?? raw.base_occupancy ?? 2) || 2,
    hasAccommodation: hasAccom === undefined ? true : Boolean(hasAccom),
    singleSupplement: topSingle !== null && topSingle !== undefined && Number(topSingle) > 0 ? String(topSingle) : "",
    tripleReduction: topTriple !== null && topTriple !== undefined && Number(topTriple) > 0 ? String(topTriple) : "",
    allowSingle: (raw.allowSingle ?? raw.allow_single) === undefined ? true : Boolean(raw.allowSingle ?? raw.allow_single),
    allowDouble: (raw.allowDouble ?? raw.allow_double) === undefined ? true : Boolean(raw.allowDouble ?? raw.allow_double),
    allowTriple: (raw.allowTriple ?? raw.allow_triple) === undefined ? true : Boolean(raw.allowTriple ?? raw.allow_triple),
    maxOnlinePax: maxOnline !== null && maxOnline !== undefined && Number(maxOnline) > 0 ? String(maxOnline) : "",
    hotelTiers,
    paxTiers: topTiers,
  };
}

function serializePaxTierList(tiers: TourPaxTierDraft[], prefix: string): NormalizedPaxTier[] {
  return tiers
    .map((t, idx) => {
      const minPax = toPositiveInt(t.minPax);
      const maxPax = toPositiveInt(t.maxPax);
      const pricePerPerson = toPositiveNum(t.pricePerPerson);
      if (minPax === null || pricePerPerson <= 0) return null;
      return {
        id: t.id || `${prefix}-${idx + 1}`,
        minPax,
        maxPax,
        pricePerPerson: Math.round(pricePerPerson * 100) / 100,
        includesSingleRoom: Boolean(t.includesSingleRoom),
        label: String(t.label ?? "").trim(),
      };
    })
    .filter((t): t is NormalizedPaxTier => t !== null)
    .sort((a, b) => a.minPax - b.minPax || (a.maxPax ?? 1e9) - (b.maxPax ?? 1e9));
}

export function serializeTourPricingConfig(draft?: TourPricingConfigDraft | null): NormalizedTourPricingPayload | undefined {
  if (!draft) return undefined;

  const hasAccom = Boolean(draft.hasAccommodation);
  const hotelTiers: NormalizedHotelTier[] = hasAccom
    ? (draft.hotelTiers || []).map((ht) => ({
        id: ht.id,
        stars: ht.stars,
        name: ht.name,
        description: ht.description,
        enabled: Boolean(ht.enabled),
        singleSupplement: Math.round(toNonNegNum(ht.singleSupplement) * 100) / 100,
        tripleReduction: Math.round(toNonNegNum(ht.tripleReduction) * 100) / 100,
        paxTiers: serializePaxTierList(ht.paxTiers || [], ht.id),
      }))
    : [];

  const primaryEnabledTier = hasAccom
    ? hotelTiers.find((ht) => ht.enabled && ht.paxTiers.length > 0)
    : undefined;

  const paxTiers = hasAccom
    ? primaryEnabledTier?.paxTiers ?? serializePaxTierList(draft.paxTiers || [], "tier")
    : serializePaxTierList(draft.paxTiers || [], "tier");

  if (paxTiers.length === 0) return undefined;

  const primarySingleSupp = hasAccom
    ? primaryEnabledTier?.singleSupplement ?? Math.round(toNonNegNum(draft.singleSupplement) * 100) / 100
    : 0;
  const primaryTripleRed = hasAccom
    ? primaryEnabledTier?.tripleReduction ?? Math.round(toNonNegNum(draft.tripleReduction) * 100) / 100
    : 0;

  return {
    currency: "LKR",
    baseOccupancy: 2,
    hasAccommodation: hasAccom,
    singleSupplement: primarySingleSupp,
    tripleReduction: primaryTripleRed,
    allowSingle: Boolean(draft.allowSingle),
    allowDouble: Boolean(draft.allowDouble),
    allowTriple: Boolean(draft.allowTriple),
    maxOnlinePax: toPositiveInt(draft.maxOnlinePax),
    hotelTiers,
    paxTiers,
  };
}

function validatePaxTierList(tiers: TourPaxTierDraft[], prefix: string): string[] {
  const errors: string[] = [];
  const label = prefix ? `${prefix} · ` : "";
  if (!Array.isArray(tiers) || tiers.length === 0) {
    return [`${label}Add at least one Pax pricing tier in LKR.`];
  }

  const parsed: Array<{ row: number; minPax: number; maxPax: number | null }> = [];
  tiers.forEach((tier, idx) => {
    const row = idx + 1;
    const minP = toPositiveInt(tier.minPax);
    const maxRaw = tier.maxPax.trim();
    const maxP = maxRaw === "" ? null : toPositiveInt(maxRaw);
    const price = toPositiveNum(tier.pricePerPerson);

    if (minP === null) errors.push(`${label}Row ${row}: enter a valid Min Pax (1 or higher).`);
    if (maxRaw !== "" && maxP === null) errors.push(`${label}Row ${row}: Max Pax must be a positive whole number or blank for unlimited.`);
    if (minP !== null && maxP !== null && maxP < minP) errors.push(`${label}Row ${row}: Max Pax (${maxP}) cannot be less than Min Pax (${minP}).`);
    if (price <= 0) errors.push(`${label}Row ${row}: enter a Price per Person (LKR) above 0.`);

    if (minP !== null && (maxP === null || maxP >= minP)) {
      parsed.push({ row, minPax: minP, maxPax: maxP });
    }
  });

  parsed.sort((a, b) => a.minPax - b.minPax || (a.maxPax ?? 1e9) - (b.maxPax ?? 1e9));
  for (let i = 1; i < parsed.length; i++) {
    const prev = parsed[i - 1];
    const curr = parsed[i];
    if (prev.maxPax === null) {
      errors.push(`${label}Open-ended tier (${prev.minPax}+ pax) must be the final row and cannot overlap with ${curr.minPax} pax.`);
    } else if (curr.minPax <= prev.maxPax) {
      errors.push(`${label}Pax tiers overlap: ${prev.minPax}–${prev.maxPax} pax overlaps with ${curr.minPax} pax.`);
    }
  }

  return errors;
}

export function validateTourPricingDraft(draft?: TourPricingConfigDraft | null): string[] {
  if (!draft) return ["Add at least one Pax pricing tier in LKR."];
  const errors: string[] = [];

  if (draft.hasAccommodation) {
    const enabledHotelTiers = (draft.hotelTiers || []).filter((ht) => ht.enabled);
    if (enabledHotelTiers.length === 0) {
      errors.push("Enable at least one Hotel Star Tier (3★, 4★, or 5★).");
    } else {
      enabledHotelTiers.forEach((ht) => {
        errors.push(...validatePaxTierList(ht.paxTiers, ht.name));
      });
    }
    if (!draft.allowSingle && !draft.allowDouble && !draft.allowTriple) {
      errors.push("Enable at least one room type (Single, Double, or Triple) when accommodation is included.");
    }
  } else {
    errors.push(...validatePaxTierList(draft.paxTiers, ""));
  }

  return errors;
}

function previewTierPrice(
  paxTiers: NormalizedPaxTier[],
  hasAccommodation: boolean,
  singleSupplement: number,
  tripleReduction: number,
  pax: number,
  rooms: { single: number; double: number; triple: number },
): { subtotal: number; taxes: number; grandTotal: number } | null {
  if (!paxTiers.length || pax < 1) return null;
  const tier = paxTiers.find((t) => pax >= t.minPax && (t.maxPax === null || pax <= t.maxPax));
  if (!tier) return null;

  const base = tier.pricePerPerson * pax;
  let roomAdj = 0;
  if (hasAccommodation && !(pax === 1 && tier.includesSingleRoom)) {
    roomAdj = rooms.single * singleSupplement - rooms.triple * 3 * tripleReduction;
  }
  const subtotal = Math.max(0, Math.round((base + roomAdj) * 100) / 100);
  const taxes = Math.round(subtotal * TAX_RATE * 100) / 100;
  const grandTotal = Math.round((subtotal + taxes) * 100) / 100;
  return { subtotal, taxes, grandTotal };
}

function formatLkr(amount: number): string {
  return `LKR ${Math.round(amount).toLocaleString("en-US")}`;
}

export function TourPricingSection() {
  const categoryData = useListingDraftStore((s) => s.categoryData);
  const variants = useListingDraftStore((s) => s.variants);
  const setDraft = useListingDraftStore((s) => s.setDraft);

  const config: TourPricingConfigDraft = useMemo(() => {
    const existing = categoryData?.tourPricingConfig;
    if (existing && typeof existing === "object") {
      if (Array.isArray(existing.hotelTiers) && existing.hotelTiers.length > 0) {
        return existing as TourPricingConfigDraft;
      }
      if (Array.isArray(existing.paxTiers)) {
        return hydrateTourPricingConfig(existing, variants?.[0]?.price);
      }
    }
    return createDefaultTourPricingConfig(variants?.[0]?.price);
  }, [categoryData?.tourPricingConfig, variants]);

  const firstEnabledId = useMemo(
    () => config.hotelTiers.find((ht) => ht.enabled)?.id ?? "3_star",
    [config.hotelTiers],
  );
  const [activeStarId, setActiveStarId] = useState<"3_star" | "4_star" | "5_star">(firstEnabledId);
  const lastConfigRef = useRef<any>(null);

  // When a listing finishes loading from the API (new tourPricingConfig reference), jump to its first enabled star tier.
  useEffect(() => {
    const incoming = categoryData?.tourPricingConfig;
    if (incoming && incoming !== lastConfigRef.current) {
      lastConfigRef.current = incoming;
      const isCurrentEnabled = config.hotelTiers.some((ht) => ht.id === activeStarId && ht.enabled);
      if (!isCurrentEnabled) {
        setActiveStarId(firstEnabledId);
      }
    }
  }, [categoryData?.tourPricingConfig, config.hotelTiers, activeStarId, firstEnabledId]);

  const activeHotelTier = useMemo(
    () => config.hotelTiers.find((ht) => ht.id === activeStarId) ?? config.hotelTiers[0],
    [config.hotelTiers, activeStarId],
  );

  const updateConfig = (next: TourPricingConfigDraft) => {
    const latestCat = useListingDraftStore.getState().categoryData ?? {};
    setDraft({ categoryData: { ...latestCat, tourPricingConfig: next } });
  };

  const updateHotelTier = (id: "3_star" | "4_star" | "5_star", patch: Partial<TourHotelTierDraft>) => {
    const nextHotelTiers = config.hotelTiers.map((ht) => (ht.id === id ? { ...ht, ...patch } : ht));
    updateConfig({ ...config, hotelTiers: nextHotelTiers });
  };

  const toggleStarEnabled = (id: "3_star" | "4_star" | "5_star", enabled: boolean) => {
    const enabledList = config.hotelTiers.filter((ht) => ht.enabled);
    if (!enabled && enabledList.length <= 1) return; // keep at least 1 star tier enabled
    updateHotelTier(id, { enabled });
    if (enabled) {
      setActiveStarId(id);
    } else if (activeStarId === id) {
      const nextActive = config.hotelTiers.find((ht) => ht.enabled && ht.id !== id);
      if (nextActive) setActiveStarId(nextActive.id);
    }
  };

  const enableAndCopyFromSource = (targetId: "3_star" | "4_star" | "5_star", copyPrices: boolean) => {
    const source = config.hotelTiers.find((ht) => ht.enabled && ht.id !== targetId);
    if (source) {
      updateHotelTier(targetId, {
        enabled: true,
        singleSupplement: copyPrices ? source.singleSupplement : "",
        tripleReduction: copyPrices ? source.tripleReduction : "",
        paxTiers: source.paxTiers.map((t, idx) => ({
          id: `${targetId}-dup-${idx + 1}`,
          minPax: t.minPax,
          maxPax: t.maxPax,
          pricePerPerson: copyPrices ? t.pricePerPerson : "",
          includesSingleRoom: t.includesSingleRoom,
        })),
      });
    } else {
      updateHotelTier(targetId, { enabled: true });
    }
    setActiveStarId(targetId);
  };

  // Active Pax Tiers list (either for the selected Hotel Star Tier, or top-level when no accommodation)
  const currentPaxTiers = config.hasAccommodation ? activeHotelTier.paxTiers : config.paxTiers;

  const setCurrentPaxTiers = (nextTiers: TourPaxTierDraft[]) => {
    if (config.hasAccommodation) {
      updateHotelTier(activeHotelTier.id, { paxTiers: nextTiers });
    } else {
      updateConfig({ ...config, paxTiers: nextTiers });
    }
  };

  const updatePaxRow = (rowId: string, patch: Partial<TourPaxTierDraft>) => {
    setCurrentPaxTiers(currentPaxTiers.map((t) => (t.id === rowId ? { ...t, ...patch } : t)));
  };

  const addPaxRow = () => {
    const last = currentPaxTiers[currentPaxTiers.length - 1];
    const lastMax = toPositiveInt(last?.maxPax) ?? toPositiveInt(last?.minPax) ?? 0;
    const nextMin = lastMax > 0 ? String(lastMax + 1) : "1";
    setCurrentPaxTiers([
      ...currentPaxTiers,
      {
        id: `tier-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        minPax: nextMin,
        maxPax: "",
        pricePerPerson: "",
        includesSingleRoom: nextMin === "1",
      },
    ]);
  };

  const removePaxRow = (rowId: string) => {
    if (currentPaxTiers.length <= 1) return;
    setCurrentPaxTiers(currentPaxTiers.filter((t) => t.id !== rowId));
  };

  const loadStandardBrackets = () => {
    const existingByMin = new Map(currentPaxTiers.map((t) => [t.minPax.trim(), t.pricePerPerson]));
    const prefix = config.hasAccommodation ? activeHotelTier.id : "std";
    setCurrentPaxTiers(
      STANDARD_BRACKETS.map((b, idx) => ({
        id: `${prefix}-std-${idx + 1}`,
        minPax: b.minPax,
        maxPax: b.maxPax,
        pricePerPerson: existingByMin.get(b.minPax) ?? "",
        includesSingleRoom: b.includesSingleRoom,
      })),
    );
  };

  const copyBracketsFromFirstEnabled = () => {
    const source = config.hotelTiers.find((ht) => ht.enabled && ht.id !== activeHotelTier.id);
    if (!source) return;
    setCurrentPaxTiers(
      source.paxTiers.map((t, idx) => ({
        id: `${activeHotelTier.id}-copy-${idx + 1}`,
        minPax: t.minPax,
        maxPax: t.maxPax,
        pricePerPerson: "",
        includesSingleRoom: t.includesSingleRoom,
      })),
    );
  };

  const errors = useMemo(() => validateTourPricingDraft(config), [config]);

  const activeSerializedTiers = useMemo(
    () => serializePaxTierList(currentPaxTiers, config.hasAccommodation ? activeHotelTier.id : "tier"),
    [currentPaxTiers, config.hasAccommodation, activeHotelTier.id],
  );
  const activeSingleSupp = config.hasAccommodation ? toNonNegNum(activeHotelTier.singleSupplement) : 0;
  const activeTripleRed = config.hasAccommodation ? toNonNegNum(activeHotelTier.tripleReduction) : 0;

  const quickCases = useMemo(() => {
    if (!activeSerializedTiers.length) return [];
    const cases: Array<{ label: string; pax: number; rooms: { single: number; double: number; triple: number } }> =
      config.hasAccommodation
        ? [
            { label: "1 Pax · 1 Single room", pax: 1, rooms: { single: 1, double: 0, triple: 0 } },
            { label: "2 Pax · 1 Double (standard)", pax: 2, rooms: { single: 0, double: 1, triple: 0 } },
            { label: "2 Pax · 2 Single rooms", pax: 2, rooms: { single: 2, double: 0, triple: 0 } },
            { label: "3 Pax · 1 Triple room", pax: 3, rooms: { single: 0, double: 0, triple: 1 } },
            { label: "3 Pax · 1 Double + 1 Single", pax: 3, rooms: { single: 1, double: 1, triple: 0 } },
          ]
        : [
            { label: "1 Traveler", pax: 1, rooms: { single: 0, double: 0, triple: 0 } },
            { label: "2 Travelers", pax: 2, rooms: { single: 0, double: 0, triple: 0 } },
            { label: "4 Travelers", pax: 4, rooms: { single: 0, double: 0, triple: 0 } },
          ];

    return cases
      .map((c) => ({
        ...c,
        res: previewTierPrice(activeSerializedTiers, config.hasAccommodation, activeSingleSupp, activeTripleRed, c.pax, c.rooms),
      }))
      .filter((c) => c.res !== null);
  }, [activeSerializedTiers, config.hasAccommodation, activeSingleSupp, activeTripleRed]);

  const otherEnabledTier = config.hotelTiers.find((ht) => ht.enabled && ht.id !== activeHotelTier.id);

  return (
    <div className="space-y-5">
      {/* ACCOMMODATION & HOTEL STAR TIER SELECTOR */}
      <SectionCard title="Accommodation & Hotel Star Tiers (3★ / 4★ / 5★)">
        <p className="text-[12px] -mt-2 mb-3" style={{ color: "var(--text-tertiary)" }}>
          Offer flexible star-rated hotel tiers on the same tour so you can assign any verified hotel of that star category based on live availability.
        </p>

        <label
          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer mb-4"
          style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
        >
          <div className="flex items-center gap-2.5">
            <BedDouble size={15} style={{ color: "var(--accent-navy-light)" }} />
            <div>
              <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                Tour includes overnight hotel accommodation
              </p>
              <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                Enables 3★ / 4★ / 5★ hotel tiers and Single / Double / Triple room selection (turn off for 1-day tours).
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.hasAccommodation}
            onChange={(e) => updateConfig({ ...config, hasAccommodation: e.target.checked })}
          />
        </label>

        {config.hasAccommodation && (
          <div className="space-y-3">
            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
              1. Toggle <strong>On</strong> the hotel star options you want to include. 2. Click any enabled card below to switch the pricing form to that tier&apos;s separate sheet.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {config.hotelTiers.map((ht) => {
                const isSelected = ht.id === activeHotelTier.id;
                const pricedCount = ht.paxTiers.filter((t) => toPositiveNum(t.pricePerPerson) > 0).length;
                return (
                  <div
                    key={ht.id}
                    onClick={() => setActiveStarId(ht.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setActiveStarId(ht.id);
                    }}
                    className="rounded-xl p-3 cursor-pointer transition-all"
                    style={{
                      background: isSelected
                        ? "rgba(59, 130, 246, 0.16)"
                        : ht.enabled
                          ? "var(--input-background)"
                          : "var(--bg-main)",
                      border: `1.5px solid ${
                        isSelected
                          ? "rgba(59, 130, 246, 0.7)"
                          : ht.enabled
                            ? "rgba(16, 185, 129, 0.35)"
                            : "var(--border-light)"
                      }`,
                      opacity: ht.enabled || isSelected ? 1 : 0.6,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="inline-flex items-center gap-1 text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                        <Star size={13} className="fill-amber-400 text-amber-400" />
                        {ht.name}
                      </span>
                      <label
                        className="inline-flex items-center gap-1 text-[11px] cursor-pointer"
                        style={{ color: ht.enabled ? "#34d399" : "var(--text-tertiary)", fontWeight: 600 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={ht.enabled}
                          onChange={(e) => toggleStarEnabled(ht.id, e.target.checked)}
                        />
                        {ht.enabled ? "Included" : "Off"}
                      </label>
                    </div>
                    <p className="text-[11px] leading-snug" style={{ color: "var(--text-tertiary)" }}>
                      {ht.enabled
                        ? isSelected
                          ? `Editing sheet · ${pricedCount} tier(s) priced`
                          : `Click to edit · ${pricedCount} tier(s) priced`
                        : pricedCount > 0
                          ? `Off · ${pricedCount} saved tier(s) kept`
                          : "Not included — click to enable"}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </SectionCard>

      {/* IF SELECTED STAR TIER IS CURRENTLY OFF: SHOW CLEAR ENABLE / DUPLICATE PROMPT */}
      {config.hasAccommodation && !activeHotelTier.enabled ? (
        <SectionCard title={`${activeHotelTier.name} — Disabled`}>
          <div className="py-3 space-y-3">
            <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
              <strong>{activeHotelTier.name}</strong> is currently turned off for this tour. Enable it to maintain a separate pricing sheet for {activeHotelTier.stars}★ hotels.
            </p>
            <div className="flex flex-wrap gap-2">
              {activeHotelTier.paxTiers.some((t) => toPositiveNum(t.pricePerPerson) > 0) && (
                <button
                  type="button"
                  onClick={() => toggleStarEnabled(activeHotelTier.id, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] transition-all"
                  style={{ background: "var(--accent-navy)", color: "#fff", fontWeight: 600 }}
                >
                  <Star size={13} />
                  Re-enable {activeHotelTier.name} (Keep Saved Sheet)
                </button>
              )}
              {otherEnabledTier && (
                <button
                  type="button"
                  onClick={() => enableAndCopyFromSource(activeHotelTier.id, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] transition-all"
                  style={
                    activeHotelTier.paxTiers.some((t) => toPositiveNum(t.pricePerPerson) > 0)
                      ? {
                          background: "var(--input-background)",
                          border: "1px solid var(--border-light)",
                          color: "var(--text-primary)",
                          fontWeight: 600,
                        }
                      : { background: "var(--accent-navy)", color: "#fff", fontWeight: 600 }
                  }
                >
                  <Copy size={13} />
                  Enable &amp; Duplicate Sheet from {otherEnabledTier.name}
                </button>
              )}
              <button
                type="button"
                onClick={() => enableAndCopyFromSource(activeHotelTier.id, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] transition-all"
                style={{
                  background: "var(--input-background)",
                  border: "1px solid var(--border-light)",
                  color: "var(--text-primary)",
                  fontWeight: 600,
                }}
              >
                <Plus size={13} />
                Enable {activeHotelTier.name} (Blank Sheet)
              </button>
            </div>
          </div>
        </SectionCard>
      ) : (
        <>
          {/* TABLE 1: PAX-TIER SELLING RATES (LKR) */}
          <SectionCard
            title={
              config.hasAccommodation
                ? `Table 1 · ${activeHotelTier.name} — Pax-Tier Prices (LKR)`
                : "Table 1 · Pax-Tier Selling Prices (LKR)"
            }
          >
            <p className="text-[12px] -mt-2 mb-3" style={{ color: "var(--text-tertiary)" }}>
              Enter per-person selling prices in LKR for the full tour. Base rates assume 2 guests sharing 1 Double/Twin room (except solo rows ticked below).
            </p>

        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div
            className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full"
            style={{ background: "rgba(16, 185, 129, 0.12)", color: "#34d399", fontWeight: 600 }}
          >
            <Users size={12} />
            Unlimited brackets · Leave Max Pax blank for N+ groups
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {config.hasAccommodation && otherEnabledTier && (
              <button
                type="button"
                onClick={copyBracketsFromFirstEnabled}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition-all"
                style={{
                  background: "var(--input-background)",
                  border: "1px solid var(--border-light)",
                  color: "var(--text-secondary)",
                  fontWeight: 600,
                }}
              >
                <Copy size={12} />
                Copy brackets from {otherEnabledTier.name}
              </button>
            )}
            <button
              type="button"
              onClick={loadStandardBrackets}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition-all"
              style={{
                background: "var(--input-background)",
                border: "1px solid var(--border-light)",
                color: "var(--text-secondary)",
                fontWeight: 600,
              }}
            >
              <Sparkles size={12} />
              Load Standard Brackets (1–25+)
            </button>
            <button
              type="button"
              onClick={addPaxRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] transition-all"
              style={{ background: "var(--accent-navy)", color: "#fff", fontWeight: 600 }}
            >
              <Plus size={13} />
              Add Pax Tier
            </button>
          </div>
        </div>

        <div
          className="rounded-xl overflow-x-auto"
          style={{ border: "1px solid var(--border-light)", background: "var(--bg-main)" }}
        >
          <table className="w-full text-left border-collapse min-w-[480px]">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border-light)", background: "var(--input-background)" }}>
                <th className="px-3 py-2 text-[11px] uppercase tracking-wider" style={{ color: "var(--text-tertiary)", width: "95px" }}>
                  Min Pax
                </th>
                <th className="px-3 py-2 text-[11px] uppercase tracking-wider" style={{ color: "var(--text-tertiary)", width: "95px" }}>
                  Max Pax
                </th>
                <th className="px-3 py-2 text-[11px] uppercase tracking-wider" style={{ color: "var(--text-tertiary)" }}>
                  Price / Person (LKR)
                </th>
                <th className="px-3 py-2 text-[11px] uppercase tracking-wider" style={{ color: "var(--text-tertiary)", width: "130px" }}>
                  Solo SGL Incl.
                </th>
                <th className="px-2 py-2" style={{ width: "44px" }} />
              </tr>
            </thead>
            <tbody>
              {currentPaxTiers.map((tier) => (
                <tr key={tier.id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                  <td className="px-2 py-2">
                    <FormInput
                      type="text"
                      value={tier.minPax}
                      onChange={(v) => updatePaxRow(tier.id, { minPax: sanitizeDigits(v) })}
                      placeholder="1"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <FormInput
                      type="text"
                      value={tier.maxPax}
                      onChange={(v) => updatePaxRow(tier.id, { maxPax: sanitizeDigits(v) })}
                      placeholder="∞"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <FormInput
                      type="text"
                      value={tier.pricePerPerson}
                      onChange={(v) => updatePaxRow(tier.id, { pricePerPerson: sanitizeDecimal(v) })}
                      placeholder="e.g. 145000"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      <input
                        type="checkbox"
                        checked={tier.includesSingleRoom}
                        onChange={(e) => updatePaxRow(tier.id, { includesSingleRoom: e.target.checked })}
                      />
                      <span>{tier.includesSingleRoom ? "Yes" : "No"}</span>
                    </label>
                  </td>
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      disabled={currentPaxTiers.length <= 1}
                      onClick={() => removePaxRow(tier.id)}
                      aria-label="Remove pax tier"
                      className="p-1.5 rounded-lg disabled:opacity-30 transition-all"
                      style={{ color: "#f87171" }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-[11px] mt-2" style={{ color: "var(--text-tertiary)" }}>
          Tip: Keep <strong>Solo SGL Incl.</strong> ticked on your <code>1–1 Pax</code> row if that price already includes a Single hotel room (prevents double-charging Single Supplement for solo travelers).
        </p>

        {errors.length > 0 && (
          <div
            className="mt-3 rounded-xl px-3.5 py-2.5 space-y-1 text-[12px]"
            style={{ background: "rgba(239, 68, 68, 0.08)", border: "1px solid rgba(239, 68, 68, 0.25)", color: "#f87171" }}
          >
            {errors.map((err, i) => (
              <div key={i} className="flex items-start gap-2">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* TABLE 2: ROOM SHARING ADJUSTMENTS (LKR) */}
      {config.hasAccommodation && (
        <SectionCard title={`Table 2 · ${activeHotelTier.name} — Room Sharing Adjustments (LKR)`}>
          <p className="text-[12px] -mt-2 mb-3" style={{ color: "var(--text-tertiary)" }}>
            Single Supplement and Triple Reduction for <strong>{activeHotelTier.name}</strong> hotels (full tour).
          </p>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel>Single Room Supplement (+ LKR / Single room)</FieldLabel>
                <FormInput
                  type="text"
                  value={activeHotelTier.singleSupplement}
                  onChange={(v) => updateHotelTier(activeHotelTier.id, { singleSupplement: sanitizeDecimal(v) })}
                  placeholder="e.g. 65000"
                />
                <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                  {activeSingleSupp > 0
                    ? `Added per Single room when 2+ guests choose separate rooms (+${formatLkr(activeSingleSupp)}/room).`
                    : "Extra charge per Single room (SGL total minus DBL/2). Leave 0 if none."}
                </p>
              </div>

              <div>
                <FieldLabel>Triple Room Reduction (− LKR / guest in Triple)</FieldLabel>
                <FormInput
                  type="text"
                  value={activeHotelTier.tripleReduction}
                  onChange={(v) => updateHotelTier(activeHotelTier.id, { tripleReduction: sanitizeDecimal(v) })}
                  placeholder="e.g. 18000"
                />
                <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                  {activeTripleRed > 0
                    ? `Deducted per guest sharing a Triple room (−${formatLkr(activeTripleRed * 3)} total per Triple room of 3).`
                    : "Per-person discount when 3 guests share 1 Triple room (DBL/2 minus TPL/3)."}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: "var(--border-light)" }}>
              <div>
                <FieldLabel>Available Room Types (Applies to all star tiers)</FieldLabel>
                <div className="flex flex-wrap gap-2 mt-1">
                  {[
                    { key: "allowSingle" as const, label: "Single (1 guest)" },
                    { key: "allowDouble" as const, label: "Double / Twin (2 guests)" },
                    { key: "allowTriple" as const, label: "Triple (3 guests)" },
                  ].map((opt) => (
                    <label
                      key={opt.key}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] cursor-pointer"
                      style={{
                        background: config[opt.key] ? "rgba(59, 130, 246, 0.14)" : "var(--input-background)",
                        border: `1px solid ${config[opt.key] ? "rgba(59, 130, 246, 0.4)" : "var(--border-light)"}`,
                        color: config[opt.key] ? "var(--text-primary)" : "var(--text-tertiary)",
                        fontWeight: 500,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={config[opt.key]}
                        onChange={(e) => updateConfig({ ...config, [opt.key]: e.target.checked })}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <FieldLabel>Max Online Booking Pax (Optional)</FieldLabel>
                <FormInput
                  type="text"
                  value={config.maxOnlinePax}
                  onChange={(v) => updateConfig({ ...config, maxOnlinePax: sanitizeDigits(v) })}
                  placeholder="Unlimited (or e.g. 24)"
                />
                <p className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                  Groups larger than this automatically see "Get Custom Quote".
                </p>
              </div>
            </div>
          </div>
        </SectionCard>
      )}

          {/* LIVE SANITY-CHECK PREVIEW */}
          {quickCases.length > 0 && (
            <SectionCard
              title={
                config.hasAccommodation
                  ? `Live Price Preview · ${activeHotelTier.name}`
                  : "Live Price Preview (Client Outcome)"
              }
            >
              <p className="text-[12px] -mt-2 mb-3" style={{ color: "var(--text-tertiary)" }}>
                Instant verification of what customers will pay, including 12% Taxes & Platform Fees.
              </p>
              <div className="space-y-2">
                {quickCases.map((c) => (
                  <div
                    key={c.label}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg text-[12px]"
                    style={{ background: "var(--input-background)", border: "1px solid var(--border-light)" }}
                  >
                    <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>{c.label}</span>
                    <div className="flex items-center gap-3 text-right">
                      <span style={{ color: "var(--text-tertiary)" }}>
                        Subtotal: <strong style={{ color: "var(--text-secondary)" }}>{formatLkr(c.res!.subtotal)}</strong>
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-md"
                        style={{ background: "rgba(16, 185, 129, 0.14)", color: "#34d399", fontWeight: 700 }}
                      >
                        Total: {formatLkr(c.res!.grandTotal)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
