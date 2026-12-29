import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Puzzle, Trash2 } from "lucide-react";
import { createAddOn, deleteAddOn, listAddOns, updateAddOn, type AddOn } from "../api/adminOpsApi";
import { useToast } from "../shared/Toast";
import { formatMoney } from "../../lib/money";

const panel = { background: "var(--bg-panel)", border: "1px solid var(--border-light)", borderRadius: 12 } as const;
const fieldStyle = {
  background: "var(--input-background)",
  border: "1px solid var(--border-light)",
  color: "var(--text-primary)",
} as const;

/**
 * Optional priced extras (GoPro video, breakfast box, airport pickup...) edited right
 * inside the listing drawer. Guests pick them on the listing page and the server
 * re-prices them from this table at checkout.
 */
export function ListingAddOnsEditor({ listingId }: { listingId?: string | null }) {
  const toast = useToast();
  const [addOns, setAddOns] = useState<AddOn[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", price: "" });

  const load = useCallback(
    async (id: string) => {
      setAddOns(null);
      try {
        setAddOns(await listAddOns(id));
      } catch (err) {
        setAddOns([]);
        toast.error("Could not load add-ons", err instanceof Error ? err.message : "Please try again.");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (listingId) void load(listingId);
    else setAddOns(null);
  }, [listingId, load]);

  if (!listingId) {
    return (
      <div className="p-4 text-[12px]" style={{ ...panel, color: "var(--text-secondary)" }}>
        <p style={{ fontWeight: 600, color: "var(--text-primary)" }}>Optional add-ons</p>
        Save the listing first, then you can add priced extras guests can select when booking.
      </div>
    );
  }

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    const price = Number(form.price);
    if (!form.name.trim() || form.price.trim() === "" || !Number.isFinite(price) || price < 0) {
      toast.error("Check the add-on", "Enter a name and a price of 0 or more.");
      return;
    }
    if (price > 10_000_000) {
      toast.error("Check the price", "That price looks too high. Check for an extra zero.");
      return;
    }
    if ((addOns ?? []).some((existing) => existing.name.trim().toLowerCase() === form.name.trim().toLowerCase())) {
      toast.error("Already added", `"${form.name.trim()}" is already an add-on on this listing.`);
      return;
    }
    setBusy(true);
    try {
      await createAddOn({
        listing_id: listingId as string,
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        price,
        base_currency: "LKR",
      });
      setForm({ name: "", description: "", price: "" });
      toast.success("Add-on added", "Guests can now select it on the listing page.");
      await load(listingId as string);
    } catch (err) {
      toast.error("Could not add the add-on", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(addOn: AddOn) {
    try {
      await updateAddOn(addOn.id, { is_active: !addOn.is_active });
      await load(listingId as string);
    } catch (err) {
      toast.error("Could not update the add-on", err instanceof Error ? err.message : "Please try again.");
    }
  }

  async function handleDelete(addOn: AddOn) {
    if (!window.confirm(`Delete the add-on "${addOn.name}"? Guests will no longer see it.`)) return;
    try {
      await deleteAddOn(addOn.id);
      await load(listingId as string);
    } catch (err) {
      toast.error("Could not delete the add-on", err instanceof Error ? err.message : "Please try again.");
    }
  }

  return (
    <div style={panel} className="p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Puzzle size={16} style={{ color: "var(--text-secondary)" }} />
        <p className="text-[13px]" style={{ fontWeight: 600, color: "var(--text-primary)" }}>
          Optional add-ons
        </p>
      </div>
      <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
        Priced extras guests can add when booking. Prices are in LKR and are added to the booking total.
      </p>

      <div className="divide-y" style={{ borderColor: "var(--border-light)" }}>
        {addOns === null && (
          <div className="p-3 flex justify-center">
            <Loader2 className="animate-spin" size={16} />
          </div>
        )}
        {addOns?.length === 0 && (
          <p className="py-2 text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            No add-ons yet.
          </p>
        )}
        {addOns?.map((addOn) => (
          <div key={addOn.id} className="py-3 flex flex-wrap items-center gap-3 justify-between">
            <div className="min-w-0">
              <p className="text-[13px]" style={{ color: "var(--text-primary)", fontWeight: 600, opacity: addOn.is_active ? 1 : 0.55 }}>
                {addOn.name}{" "}
                <span style={{ fontWeight: 500, color: "var(--text-secondary)" }}>
                  · {formatMoney(addOn.price, addOn.base_currency)}
                </span>
              </p>
              {addOn.description && (
                <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                  {addOn.description}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggle(addOn)}
                className="px-3 py-1.5 rounded-lg text-[12px]"
                style={{ ...fieldStyle, fontWeight: 500 }}
              >
                {addOn.is_active ? "Hide from guests" : "Show to guests"}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(addOn)}
                aria-label={`Delete ${addOn.name}`}
                className="p-2 rounded-lg"
                style={fieldStyle}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_120px_auto] gap-2 items-end">
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Name (e.g. GoPro video)"
          maxLength={150}
          className="h-9 px-3 rounded-lg text-[12px]"
          style={fieldStyle}
        />
        <input
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Short description (optional)"
          maxLength={1000}
          className="h-9 px-3 rounded-lg text-[12px]"
          style={fieldStyle}
        />
        <input
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
          placeholder="Price (LKR)"
          type="number"
          min={0}
          max={10000000}
          step="any"
          inputMode="decimal"
          onKeyDown={(e) => {
            if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
          }}
          className="h-9 px-3 rounded-lg text-[12px]"
          style={fieldStyle}
        />
        <button
          type="submit"
          disabled={busy}
          className="h-9 px-3 rounded-lg text-[12px] inline-flex items-center gap-1.5"
          style={{ background: "var(--accent-primary, #0f766e)", color: "#fff", fontWeight: 600, opacity: busy ? 0.6 : 1 }}
        >
          {busy ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} Add
        </button>
      </form>
    </div>
  );
}
