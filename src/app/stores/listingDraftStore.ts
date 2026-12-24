import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type Category = "Stay" | "Tour" | "Safari" | "Experience" | "Transfer";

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
}

type DraftState = {
  category: Category | null;
  subcategory?: string | null;
  title: string;
  active: boolean;
  description: string;
  destination: string;
  lat: string;
  lng: string;
  variants: PricingVariant[];
  categoryData?: Record<string, any>;
  setDraft: (d: Partial<DraftState>) => void;
  clearDraft: () => void;
};

/**
 * Photos picked in the form are held as base64 "data:" strings. Those are far too big for localStorage (about 5 MB in
 * total), and a few would silently stop the whole draft from saving. They are dropped from the saved copy, wherever they
 * sit (cover, gallery, room photos), and stay in memory for the session; only text and settings are persisted.
 */
function stripEmbeddedFiles(node: any): any {
  if (typeof node === "string") return node.startsWith("data:") || node.length > 200_000 ? "" : node;
  if (Array.isArray(node)) return node.map(stripEmbeddedFiles).filter((item) => item !== "");
  if (node && typeof node === "object") {
    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(node)) out[key] = stripEmbeddedFiles(val);
    return out;
  }
  return node;
}

const customStorage = {
  getItem: (name: string) => {
    try {
      const str = localStorage.getItem(name);
      return str ? JSON.parse(str) : null;
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: any) => {
    try {
      const clone = stripEmbeddedFiles(JSON.parse(JSON.stringify(value)));
      localStorage.setItem(name, JSON.stringify(clone));
    } catch (e) {
      console.warn("localStorage quota exceeded or write failed; draft kept in memory.", e);
    }
  },
  removeItem: (name: string) => {
    try {
      localStorage.removeItem(name);
    } catch {}
  },
};

export const useListingDraftStore = create<DraftState>()(
  persist(
    (set) => ({
      category: null,
      subcategory: null,
      title: "",
      active: true,
      description: "",
      destination: "",
      lat: "",
      lng: "",
      variants: [],
      categoryData: {},
      setDraft: (d: Partial<DraftState>) => set((s) => ({ ...s, ...d })),
      clearDraft: () => {
        try {
          localStorage.removeItem("listing-create-draft");
        } catch {}
        set(() => ({
          category: null,
          subcategory: null,
          title: "",
          active: true,
          description: "",
          destination: "",
          lat: "",
          lng: "",
          variants: [],
          categoryData: {},
        }));
      },
    }),
    {
      name: "listing-create-draft",
      storage: createJSONStorage(() => customStorage),
    },
  ),
);

export default useListingDraftStore;
