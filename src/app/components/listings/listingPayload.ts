import { normalizeStayRoomType, type PricingVariant, type RoomType } from "./listingEditorSections";
import { serializeTourPricingConfig, validateTourPricingDraft } from "./TourPricingSection";

export type ListingFormCategory = "Stay" | "Tour" | "Safari" | "Experience";

/** What the listing form currently holds. */
export interface ListingDraftSnapshot {
  category: ListingFormCategory;
  title: string;
  active: boolean;
  description: string;
  destinationId: string;
  lat: string;
  lng: string;
  variants: PricingVariant[];
  subcategory: string | null;
  categoryData: Record<string, any>;
}

/** One thing that must be fixed before the listing can be saved, and the form section it belongs to. */
export interface ListingIssue {
  section: string;
  message: string;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean) : [];
const num = (value: unknown): number | undefined => {
  if (value === null || value === undefined || String(value).trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};
const whole = (value: unknown): number | undefined => {
  const parsed = num(value);
  return parsed !== undefined ? Math.round(parsed) : undefined;
};
const positive = (value: unknown) => {
  const parsed = num(value);
  return parsed !== undefined && parsed > 0;
};

/** Anything above this per person / night / vehicle is almost certainly an extra zero. */
const MAX_PRICE_LKR = 10_000_000;
/** Sri Lanka with a margin: a pin outside it usually means latitude and longitude were swapped or mistyped. */
const LK_BOUNDS = { latMin: 5, latMax: 10.5, lngMin: 79, lngMax: 82.5 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const digitsOf = (value: string) => value.replace(/\D/g, "");

export function unitToBookingUnit(unit: string) {
  switch (unit) {
    case "Per Group":
      return "per_group";
    case "Per Vehicle":
      return "per_vehicle";
    case "Per Day":
      return "per_day";
    default:
      return "per_person";
  }
}

export function safariTypeToEnum(value?: string): "morning" | "evening" | "full_day" | "private" | "shared" {
  const lower = (value || "").trim().toLowerCase().replace(/[\s-]/g, "_");
  if (lower === "morning" || lower === "evening" || lower === "full_day" || lower === "private" || lower === "shared") return lower;
  if (lower.includes("both")) return "private";
  if (lower.includes("full")) return "full_day";
  if (lower.includes("morning") || lower.includes("early")) return "morning";
  if (lower.includes("afternoon") || lower.includes("evening") || lower.includes("night")) return "evening";
  if (lower.includes("shared") || lower.includes("seat")) return "shared";
  return "private";
}

/** Safari prices live in jeep packages (time slots are selected independently by guests). */
function activePackages(data: Record<string, any>) {
  if (Array.isArray(data.safariPackages) && data.safariPackages.length > 0) return data.safariPackages;
  if (Array.isArray(data.jeepPackages) && data.jeepPackages.length > 0) return data.jeepPackages;
  return Array.isArray(data.safariPackages) ? data.safariPackages : [];
}

// ── validation ────────────────────────────────────────────────────────────────

/**
 * Everything that must be right before saving. A draft only needs a title (and a destination for tours, safaris and
 * experiences); a listing that guests can see needs the full set.
 */
export function validateListing(snapshot: ListingDraftSnapshot, options: { asDraft: boolean }): ListingIssue[] {
  const issues: ListingIssue[] = [];
  const { category, categoryData: data } = snapshot;
  const add = (section: string, message: string) => issues.push({ section, message });
  const summarySection = category === "Stay" ? "summary" : "basic";

  if (!snapshot.title.trim()) add(summarySection, "Give the listing a title.");

  if (category !== "Stay" && !snapshot.destinationId) add("basic", "Choose the destination this listing belongs to.");
  {
    const mapSection = category === "Stay" ? "property" : "basic";
    const hasLat = snapshot.lat.trim() !== "";
    const hasLng = snapshot.lng.trim() !== "";
    if (hasLat !== hasLng) add(mapSection, "Enter both latitude and longitude, or leave both empty.");
    if (hasLat && hasLng) {
      const lat = num(snapshot.lat);
      const lng = num(snapshot.lng);
      if (lat === undefined || lat < -90 || lat > 90) add(mapSection, "Latitude must be a number between -90 and 90.");
      else if (lng === undefined || lng < -180 || lng > 180) add(mapSection, "Longitude must be a number between -180 and 180.");
      else if (lat < LK_BOUNDS.latMin || lat > LK_BOUNDS.latMax || lng < LK_BOUNDS.lngMin || lng > LK_BOUNDS.lngMax) {
        add(mapSection, "These coordinates are outside Sri Lanka. Check that latitude (about 6 to 10) and longitude (about 79 to 82) are not swapped.");
      }
    }
  }

  if (options.asDraft) return issues;

  if (!snapshot.description.trim()) add(summarySection, "Add a short description so guests know what to expect.");
  else if (snapshot.description.trim().length < 30) add(summarySection, "The description is very short. Write at least a sentence or two so guests know what to expect.");

  if (category === "Safari") {
    if (!text(data.nationalPark)) add("details", "Choose the national park.");
    if (!positive(data.durationMinutes)) add("details", "Enter how long the safari lasts.");
    const packages = activePackages(data);
    if (!packages.length) add("details", "Add at least one safari vehicle / package.");
    else if (packages.some((pkg: any) => !positive(pkg.price))) add("details", "Every safari package needs a price above 0.");
    else if (packages.some((pkg: any) => Number(pkg.price) > MAX_PRICE_LKR)) add("details", "A safari package price looks too high. Check for an extra zero.");
    if (packages.some((pkg: any) => pkg.capacityMax !== undefined && pkg.capacityMax !== "" && !positive(pkg.capacityMax))) {
      add("details", "Every safari package needs a passenger limit above 0.");
    }
    {
      const slots = Array.isArray(data.safariTimeSlots) ? data.safariTimeSlots : Array.isArray(data.timeSlots) ? data.timeSlots : null;
      if (slots && slots.length > 0 && !slots.some((slot: any) => slot.enabled !== false)) {
        add("details", "Turn on at least one time slot, or remove them all.");
      }
    }
    const min = num(data.minGroupSize);
    const max = num(data.maxGroupSize);
    if (min !== undefined && max !== undefined && min > max) add("details", "Minimum group size cannot be larger than the maximum.");
  }

  if (category === "Tour") {
    if (!positive(data.durationDays)) add("details", "Enter how many days the tour lasts.");
    if (!text(data.routeSummary)) add("details", "Summarise the route guests will travel.");
    if (!text(data.meetingPoint)) add("details", "Say where guests meet the tour.");
    {
      const itinerary = Array.isArray(data.itinerary) ? data.itinerary : [];
      const days = num(data.durationDays);
      if (itinerary.length > 0 && days !== undefined && Math.round(days) !== itinerary.length) {
        add("details", `The tour lasts ${Math.round(days)} days but the itinerary has ${itinerary.length}. Make them match.`);
      }
      itinerary.forEach((day: any, index: number) => {
        if (!text(day?.title)) add("details", `Give itinerary day ${index + 1} a title.`);
      });
    }
    const min = num(data.minGroupSize);
    const max = num(data.maxGroupSize);
    if (min !== undefined && max !== undefined && min > max) add("details", "Minimum group size cannot be larger than the maximum.");
  }

  if (category === "Experience") {
    if (!text(data.activityType)) add("details", "Choose the type of activity.");
    if (!text(data.meetingPoint)) add("details", "Say where guests meet.");
    if (!positive(data.durationMinutes)) add("details", "Enter how long the experience lasts.");
    const min = num(data.minGroupSize);
    const max = num(data.maxGroupSize);
    if (min !== undefined && max !== undefined && min > max) add("details", "Minimum group size cannot be larger than the maximum.");
  }

  if (category === "Tour") {
    if (data.tourPricingConfig && typeof data.tourPricingConfig === "object") {
      validateTourPricingDraft(data.tourPricingConfig).forEach((msg) => add("pricing", msg));
    } else if (!snapshot.variants.length) {
      add("pricing", "Add at least one Pax pricing tier in LKR.");
    } else {
      if (snapshot.variants.some((variant) => !variant.name.trim())) add("pricing", "Name every price option.");
      if (snapshot.variants.some((variant) => !positive(variant.price))) add("pricing", "Every price option needs a price above 0.");
    }
  }

  if (category === "Experience") {
    if (!snapshot.variants.length) add("pricing", "Add at least one price option.");
    else {
      if (snapshot.variants.some((variant) => !variant.name.trim())) add("pricing", "Name every price option.");
      if (snapshot.variants.some((variant) => !positive(variant.price))) add("pricing", "Every price option needs a price above 0.");
      if (snapshot.variants.some((variant) => Number(variant.price) > MAX_PRICE_LKR)) add("pricing", "A price looks too high. Check for an extra zero.");
      if (snapshot.variants.some((variant) => num(variant.childPrice) !== undefined && (num(variant.childPrice) as number) > Number(variant.price))) {
        add("pricing", "A child price is higher than the adult price. Check the two are not swapped.");
      }
      const names = snapshot.variants.map((variant) => variant.name.trim().toLowerCase());
      if (new Set(names).size !== names.length) add("pricing", "Two price options have the same name. Give each its own name.");
      const min = (variant: PricingVariant) => num(variant.minCapacity);
      const max = (variant: PricingVariant) => num(variant.maxCapacity);
      if (snapshot.variants.some((variant) => min(variant) !== undefined && max(variant) !== undefined && (min(variant) as number) > (max(variant) as number))) {
        add("pricing", "A price option's minimum guests cannot be larger than its maximum.");
      }
    }
  }

  if (category === "Stay") {
    const profile = (data.stayProfile ?? {}) as Record<string, any>;
    const details = (data.propertyDetails ?? {}) as Record<string, any>;
    if (!text(profile.propertyType)) add("property", "Choose the property type.");
    if (!text(profile.city)) add("property", "Enter the city the property is in.");
    if (!text(details.checkInTime) || !text(details.checkOutTime)) add("stay-details", "Set the check-in and check-out times.");
    const email = text(profile.email);
    if (email && !EMAIL_RE.test(email)) add("property", "The property email does not look right. Use a format like name@example.com.");
    const website = text(profile.website);
    if (website && !/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i.test(website)) add("property", "The website must start with http:// or https://.");
    const phone = text(profile.phone);
    if (phone && (digitsOf(phone).length < 7 || digitsOf(phone).length > 15)) add("property", "The property phone number should have 7 to 15 digits.");

    const rooms = (data.roomTypes ?? []) as RoomType[];
    if (!rooms.length) add("rooms", "Add at least one room type.");
    {
      const roomNames = rooms.map((room) => normalizeStayRoomType(room.type).trim().toLowerCase()).filter(Boolean);
      if (new Set(roomNames).size !== roomNames.length) add("rooms", "Two room types have the same name. Give each its own name.");
    }
    rooms.forEach((room, index) => {
      const label = normalizeStayRoomType(room.type) || `Room ${index + 1}`;
      if (!normalizeStayRoomType(room.type).trim()) add("rooms", `Name room ${index + 1}.`);
      if (!positive(room.count)) add("rooms", `${label}: enter how many rooms of this type there are.`);
      if (!positive(room.maxGuests)) add("rooms", `${label}: enter the maximum number of guests.`);
      if (!positive(room.pricePerNight)) add("rooms", `${label}: enter a price per night above 0.`);
      else if (Number(room.pricePerNight) > MAX_PRICE_LKR) add("rooms", `${label}: the price per night looks too high. Check for an extra zero.`);
      if (Number(room.maxGuests) > 20) add("rooms", `${label}: more than 20 guests in one room looks wrong.`);
      let remaining = Number(room.pricePerNight) || 0;
      for (const discount of room.discounts ?? []) {
        const value = Number(discount.value);
        if (!discount.label.trim() || !Number.isFinite(value) || value <= 0) {
          add("rooms", `${label}: every discount needs a name and a value above 0.`);
          break;
        }
        if (discount.type === "percentage") {
          if (value > 100) {
            add("rooms", `${label}: a percentage discount cannot be more than 100.`);
            break;
          }
          remaining -= (remaining * value) / 100;
        } else {
          if (value > remaining) {
            add("rooms", `${label}: discounts add up to more than the room price.`);
            break;
          }
          remaining -= value;
        }
      }
    });
  }

  // Guests see photos, so a listing that is going live needs at least a cover image.
  const images = (data.images ?? {}) as { cover?: string; gallery?: string[] };
  if (!images.cover && !(images.gallery && images.gallery.length)) {
    add(category === "Stay" ? "images" : "media", "Add at least one photo; guests choose listings by their pictures.");
  }

  return issues;
}

// ── payload (Safari, Tour, Experience) ────────────────────────────────────────

function variantsPayload(snapshot: ListingDraftSnapshot) {
  const data = snapshot.categoryData;
  let variants: any[];
  if (snapshot.category === "Safari") {
    variants = activePackages(data).map((pkg: any, index: number) => {
      const name = String(pkg.name || "").trim() || `Safari Package ${index + 1}`;
      return {
        name,
        bookingUnit: pkg.type === "shared_seat" ? "per_person" : "per_vehicle",
        capacityMin: 1,
        capacityMax: whole(pkg.capacityMax ?? pkg.maxPassengers),
        isDefault: index === 0,
        pricing: { amount: Number(pkg.price), currency: "LKR", priority: index },
      };
    });
  } else if (snapshot.category === "Tour") {
    const serializedTour = serializeTourPricingConfig(data.tourPricingConfig);
    if (serializedTour && serializedTour.paxTiers.length > 0) {
      variants = serializedTour.paxTiers.map((tier, index) => {
        const rangeLabel =
          tier.maxPax === null
            ? `${tier.minPax}+ Pax`
            : tier.minPax === tier.maxPax
              ? `${tier.minPax} Pax`
              : `${tier.minPax}–${tier.maxPax} Pax`;
        return {
          name: tier.label ? `${rangeLabel} · ${tier.label}` : rangeLabel,
          bookingUnit: "per_person",
          capacityMin: tier.minPax,
          capacityMax: tier.maxPax ?? undefined,
          isDefault: tier.minPax <= 2 && (tier.maxPax === null || tier.maxPax >= 2),
          pricing: { amount: tier.pricePerPerson, currency: "LKR", priority: index },
        };
      });
    } else {
      variants = snapshot.variants.map((variant, index) => ({
        name: variant.name.trim(),
        bookingUnit: unitToBookingUnit(variant.unit),
        capacityMin: whole(variant.minCapacity),
        capacityMax: whole(variant.maxCapacity),
        isDefault: Boolean(variant.isDefault),
        pricing: {
          amount: Number(variant.price),
          currency: "LKR",
          priority: Number.isFinite(Number(variant.priority)) ? Number(variant.priority) : index,
        },
      }));
    }
  } else {
    variants = snapshot.variants.map((variant, index) => ({
      name: variant.name.trim(),
      bookingUnit: unitToBookingUnit(variant.unit),
      capacityMin: whole(variant.minCapacity),
      capacityMax: whole(variant.maxCapacity),
      isDefault: Boolean(variant.isDefault),
      pricing: {
        amount: Number(variant.price),
        currency: "LKR",
        priority: Number.isFinite(Number(variant.priority)) ? Number(variant.priority) : index,
      },
    }));
  }
  // Deduplicate variant names (case-insensitive) so uq_listing_variants_listing_id_name never throws 500.
  const seenVariantNames = new Set<string>();
  variants = variants.map((variant, index) => {
    const baseName = String(variant.name || "").trim() || `Option ${index + 1}`;
    let uniqueName = baseName;
    let suffix = 2;
    while (seenVariantNames.has(uniqueName.toLowerCase())) {
      uniqueName = `${baseName} (${suffix++})`;
    }
    seenVariantNames.add(uniqueName.toLowerCase());
    return uniqueName === variant.name ? variant : { ...variant, name: uniqueName };
  });
  // The server wants exactly one default option.
  if (variants.length) {
    const first = variants.findIndex((variant) => variant.isDefault);
    variants.forEach((variant, index) => (variant.isDefault = index === (first === -1 ? 0 : first)));
  }
  return variants;
}

function detailPayload(snapshot: ListingDraftSnapshot) {
  const data = snapshot.categoryData;
  const optional = (entries: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(entries)) if (value !== undefined) out[key] = value;
    return out;
  };

  if (snapshot.category === "Safari") {
    const jeepPackages = activePackages(data).map((pkg: any) => ({ ...pkg, currency: "LKR" }));
    const timeSlots = Array.isArray(data.safariTimeSlots)
      ? data.safariTimeSlots
      : Array.isArray(data.timeSlots)
        ? data.timeSlots
        : [];
    const pickupAreas = list(data.pickupAreas).length > 0 ? list(data.pickupAreas) : list(data.pickupTowns);
    const parsedCutoff = num(data.bookingCutoffHours);
    const bookingCutoffHours = parsedCutoff !== undefined ? parsedCutoff : 12;
    const cancellationPreset = text(data.cancellationPreset) || "moderate_48h";
    const inclusions =
      data.safariInclusions && typeof data.safariInclusions === "object"
        ? data.safariInclusions
        : data.inclusions && typeof data.inclusions === "object"
          ? data.inclusions
          : {};
    const rawStyle = text(data.safariStyle || data.safariType);
    const rawStyleLower = rawStyle.toLowerCase();
    const safariStyle = rawStyleLower.includes("both")
      ? "both"
      : rawStyleLower.includes("shared")
        ? "shared"
        : rawStyleLower.includes("private")
          ? "private"
          : rawStyle || "private";
    const safariPaymentPolicy =
      data.paymentPolicy === "full_online_payment" || data.paymentPolicy === "online_only"
        ? "full_online_payment"
        : "pay_at_property";
    return {
      safariDetail: {
        nationalPark: text(data.nationalPark),
        safariType: safariTypeToEnum(data.safariType || data.safariStyle || snapshot.subcategory || undefined),
        durationMinutes: whole(data.durationMinutes),
        guideIncluded: Boolean(data.guideIncluded),
        pickupSupported: Boolean(data.pickupSupported),
        privateAvailable: Boolean(data.privateAvailable),
        includedItems: list(data.includedItems),
        excludedItems: list(data.excludedItems),
        languages: list(data.languages),
        whatToBring: list(data.whatToBring),
        wildlifeHighlights: list(data.wildlifeHighlights),
        pickupNotes: text(data.pickupNotes),
        cancellationPolicy: text(data.cancellationPolicy),
        accessibilityInfo: text(data.accessibilityInfo),
        bestSeason: text(data.bestSeason),
        ageRestriction: text(data.ageRestriction),
        extraDetails: {
          ...(data.extraDetails && typeof data.extraDetails === "object" ? data.extraDetails : {}),
          parkGate: text(data.parkGate),
          safariStyle,
          paymentPolicy: safariPaymentPolicy,
          // Canonical keys
          jeepPackages,
          timeSlots,
          pickupAreas,
          bookingCutoffHours,
          cancellationPreset,
          inclusions,
          // Legacy mirrors for compatibility
          safariPackages: jeepPackages,
          safariTimeSlots: timeSlots,
          pickupTowns: pickupAreas,
          bookingCutoffTime: text(data.bookingCutoffTime) || `${bookingCutoffHours} hours before`,
          weatherPolicy: text(data.weatherPolicy),
          instantConfirmation: typeof data.instantConfirmation === "boolean" ? data.instantConfirmation : true,
        },
        ...optional({
          difficultyLevel: text(data.difficultyLevel) || undefined,
          groupSizeMin: whole(data.minGroupSize),
          groupSizeMax: whole(data.maxGroupSize),
          startTime: text(data.startTime) || undefined,
          endTime: text(data.endTime) || undefined,
        }),
      },
    };
  }

  if (snapshot.category === "Tour") {
    const itinerary = Array.isArray(data.itinerary) ? data.itinerary : [];
    const parsedCutoff = num(data.bookingCutoffHours);
    const bookingCutoffHours = parsedCutoff !== undefined ? parsedCutoff : 12;
    const cancellationPreset = text(data.cancellationPreset) || "moderate_48h";
    const weatherPolicy = text(data.weatherPolicy) || "full_refund_or_reschedule";
    const instantConfirmation = typeof data.instantConfirmation === "boolean" ? data.instantConfirmation : false;
    return {
      tourDetail: {
        durationDays: whole(data.durationDays) ?? (itinerary.length || 1),
        routeSummary: text(data.routeSummary),
        meetingPoint: text(data.meetingPoint),
        itinerary,
        itineraryHighlights: list(data.itineraryHighlights),
        additionalCategories: list(data.additionalCategories),
        includedItems: list(data.includedItems),
        excludedItems: list(data.excludedItems),
        languages: list(data.languages),
        whatToBring: list(data.whatToBring),
        privateAvailable: Boolean(data.privateAvailable),
        pickupAvailable: Boolean(data.pickupAvailable),
        dropoffAvailable: Boolean(data.dropoffAvailable),
        childPolicy: text(data.childPolicy),
        pickupNotes: text(data.pickupNotes),
        dropoffNotes: text(data.dropoffNotes),
        cancellationPolicy: text(data.cancellationPolicy),
        accessibilityInfo: text(data.accessibilityInfo),
        extraDetails: {
          ...(data.extraDetails && typeof data.extraDetails === "object" ? data.extraDetails : {}),
          bookingCutoffHours,
          cancellationPreset,
          weatherPolicy,
          instantConfirmation,
        },
        ...optional({
          pricingConfig: serializeTourPricingConfig(data.tourPricingConfig),
          categoryId: text(data.categoryId) || undefined,
          difficultyLevel: text(data.difficultyLevel) || undefined,
          groupSizeMin: whole(data.minGroupSize),
          groupSizeMax: whole(data.maxGroupSize),
          startTime: text(data.startTime) || undefined,
          endTime: text(data.endTime) || undefined,
        }),
      },
    };
  }

  return {
    activityDetail: {
      activityType: text(data.activityType),
      durationMinutes: whole(data.durationMinutes),
      meetingPoint: text(data.meetingPoint),
      includedItems: list(data.includedItems),
      excludedItems: list(data.excludedItems),
      languages: list(data.languages),
      whatToBring: list(data.whatToBring),
      highlights: list(data.highlights),
      ageRestriction: text(data.ageRestriction),
      pickupNotes: text(data.pickupNotes),
      availabilityNotes: text(data.availabilityNotes),
      cancellationPolicy: text(data.cancellationPolicy),
      accessibilityInfo: text(data.accessibilityInfo),
      extraDetails: {
        ...(data.extraDetails && typeof data.extraDetails === "object" ? data.extraDetails : {}),
        itinerary: Array.isArray(data.itinerary) ? data.itinerary : [],
        operatingDays: Array.isArray(data.operatingDays) ? data.operatingDays : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
        experienceTimeSlots: Array.isArray(data.experienceTimeSlots) ? data.experienceTimeSlots : [],
        meetingInstructions: text(data.meetingInstructions),
        returnSameAsMeeting: typeof data.returnSameAsMeeting === "boolean" ? data.returnSameAsMeeting : true,
        returnPoint: text(data.returnPoint),
        pickupTowns: list(data.pickupTowns),
        departureTimes: Array.isArray(data.experienceTimeSlots) && data.experienceTimeSlots.length > 0
          ? data.experienceTimeSlots.filter((s: any) => s.enabled !== false).map((s: any) => s.label).filter(Boolean)
          : list(data.departureTimes),
        safetyRequirements: data.safetyRequirements && typeof data.safetyRequirements === "object" ? data.safetyRequirements : {},
        bookingCutoffHours: data.bookingCutoffHours !== undefined && data.bookingCutoffHours !== "" ? Number(data.bookingCutoffHours) : 12,
        cancellationPreset: text(data.cancellationPreset) || "moderate_48h",
        weatherPolicy: text(data.weatherPolicy) || "full_refund_or_reschedule",
        instantConfirmation: typeof data.instantConfirmation === "boolean" ? data.instantConfirmation : true,
        paymentPolicy:
          data.paymentPolicy === "full_online_payment" || data.paymentPolicy === "online_only"
            ? "full_online_payment"
            : "pay_at_property",
        packages: snapshot.variants.map((v) => ({
          name: v.name.trim(),
          description: v.description?.trim() || "",
          durationLabel: v.durationLabel?.trim() || "",
          timeSlots: Array.isArray(v.timeSlots) ? v.timeSlots : [],
          childPrice: v.childPrice ? Number(v.childPrice) : null,
          inclusions: Array.isArray(v.inclusions) ? v.inclusions : [],
          availableUnits: v.availableUnits ? Math.max(1, Number(v.availableUnits)) : null,
        })),
      },
      ...optional({
        difficultyLevel: text(data.difficultyLevel) || undefined,
        groupSizeMin: whole(data.minGroupSize),
        groupSizeMax: whole(data.maxGroupSize),
        startTime: text(data.startTime) || undefined,
        endTime: text(data.endTime) || undefined,
        privateAvailable: typeof data.privateAvailable === "boolean" ? data.privateAvailable : undefined,
        pickupSupported: typeof data.pickupSupported === "boolean" ? data.pickupSupported : undefined,
      }),
    },
  };
}

/**
 * The body sent to `/admin/listings/<category>` (create) or `/admin/listings/<category>/<id>` (update).
 * Nothing is invented: what is empty stays empty, and validateListing() has already stopped anything required.
 */
export function buildListingPayload(
  snapshot: ListingDraftSnapshot,
  options: { mode: "create"; status: "draft" | "published" } | { mode: "edit" },
) {
  const lat = num(snapshot.lat);
  const lng = num(snapshot.lng);
  const payload: Record<string, any> = {
    title: snapshot.title.trim(),
    description: snapshot.description.trim(),
    ...(snapshot.destinationId ? { destinationId: snapshot.destinationId } : {}),
    ...(lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : {}),
    ...detailPayload(snapshot),
  };
  const variants = variantsPayload(snapshot);
  if (variants.length) payload.variants = variants;

  if (options.mode === "create") {
    payload.status = options.status;
    payload.isActive = options.status === "published";
  } else {
    payload.isActive = snapshot.active;
  }
  return payload;
}
