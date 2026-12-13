import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

export interface CountryDialOption {
    code: string;
    name: string;
    dialCode: string;
    flag: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
    { code: "LK", name: "Sri Lanka", dialCode: "+94", flag: "🇱🇰" },
    { code: "GB", name: "United Kingdom", dialCode: "+44", flag: "🇬🇧" },
    { code: "IN", name: "India", dialCode: "+91", flag: "🇮🇳" },
    { code: "US", name: "United States", dialCode: "+1", flag: "🇺🇸" },
    { code: "DE", name: "Germany", dialCode: "+49", flag: "🇩🇪" },
    { code: "FR", name: "France", dialCode: "+33", flag: "🇫🇷" },
    { code: "AU", name: "Australia", dialCode: "+61", flag: "🇦🇺" },
    { code: "RU", name: "Russia", dialCode: "+7", flag: "🇷🇺" },
    { code: "CN", name: "China", dialCode: "+86", flag: "🇨🇳" },
    { code: "NL", name: "Netherlands", dialCode: "+31", flag: "🇳🇱" },
    { code: "CH", name: "Switzerland", dialCode: "+41", flag: "🇨🇭" },
    { code: "IT", name: "Italy", dialCode: "+39", flag: "🇮🇹" },
    { code: "ES", name: "Spain", dialCode: "+34", flag: "🇪🇸" },
    { code: "CA", name: "Canada", dialCode: "+1", flag: "🇨🇦" },
    { code: "SG", name: "Singapore", dialCode: "+65", flag: "🇸🇬" },
    { code: "AE", name: "United Arab Emirates", dialCode: "+971", flag: "🇦🇪" },
    { code: "JP", name: "Japan", dialCode: "+81", flag: "🇯🇵" },
    { code: "KR", name: "South Korea", dialCode: "+82", flag: "🇰🇷" },
    { code: "MY", name: "Malaysia", dialCode: "+60", flag: "🇲🇾" },
    { code: "MV", name: "Maldives", dialCode: "+960", flag: "🇲🇻" },
    { code: "AF", name: "Afghanistan", dialCode: "+93", flag: "🇦🇫" },
    { code: "AL", name: "Albania", dialCode: "+355", flag: "🇦🇱" },
    { code: "DZ", name: "Algeria", dialCode: "+213", flag: "🇩🇿" },
    { code: "AR", name: "Argentina", dialCode: "+54", flag: "🇦🇷" },
    { code: "AM", name: "Armenia", dialCode: "+374", flag: "🇦🇲" },
    { code: "AT", name: "Austria", dialCode: "+43", flag: "🇦🇹" },
    { code: "AZ", name: "Azerbaijan", dialCode: "+994", flag: "🇦🇿" },
    { code: "BH", name: "Bahrain", dialCode: "+973", flag: "🇧🇭" },
    { code: "BD", name: "Bangladesh", dialCode: "+880", flag: "🇧🇩" },
    { code: "BY", name: "Belarus", dialCode: "+375", flag: "🇧🇾" },
    { code: "BE", name: "Belgium", dialCode: "+32", flag: "🇧🇪" },
    { code: "BT", name: "Bhutan", dialCode: "+975", flag: "🇧🇹" },
    { code: "BR", name: "Brazil", dialCode: "+55", flag: "🇧🇷" },
    { code: "BN", name: "Brunei", dialCode: "+673", flag: "🇧🇳" },
    { code: "BG", name: "Bulgaria", dialCode: "+359", flag: "🇧🇬" },
    { code: "KH", name: "Cambodia", dialCode: "+855", flag: "🇰🇭" },
    { code: "CL", name: "Chile", dialCode: "+56", flag: "🇨🇱" },
    { code: "CO", name: "Colombia", dialCode: "+57", flag: "🇨🇴" },
    { code: "HR", name: "Croatia", dialCode: "+385", flag: "🇭🇷" },
    { code: "CY", name: "Cyprus", dialCode: "+357", flag: "🇨🇾" },
    { code: "CZ", name: "Czech Republic", dialCode: "+420", flag: "🇨🇿" },
    { code: "DK", name: "Denmark", dialCode: "+45", flag: "🇩🇰" },
    { code: "EG", name: "Egypt", dialCode: "+20", flag: "🇪🇬" },
    { code: "EE", name: "Estonia", dialCode: "+372", flag: "🇪🇪" },
    { code: "FI", name: "Finland", dialCode: "+358", flag: "🇫🇮" },
    { code: "GE", name: "Georgia", dialCode: "+995", flag: "🇬🇪" },
    { code: "GR", name: "Greece", dialCode: "+30", flag: "🇬🇷" },
    { code: "HK", name: "Hong Kong", dialCode: "+852", flag: "🇭🇰" },
    { code: "HU", name: "Hungary", dialCode: "+36", flag: "🇭🇺" },
    { code: "IS", name: "Iceland", dialCode: "+354", flag: "🇮🇸" },
    { code: "ID", name: "Indonesia", dialCode: "+62", flag: "🇮🇩" },
    { code: "IE", name: "Ireland", dialCode: "+353", flag: "🇮🇪" },
    { code: "IL", name: "Israel", dialCode: "+972", flag: "🇮🇱" },
    { code: "JO", name: "Jordan", dialCode: "+962", flag: "🇯🇴" },
    { code: "KZ", name: "Kazakhstan", dialCode: "+7", flag: "🇰🇿" },
    { code: "KE", name: "Kenya", dialCode: "+254", flag: "🇰🇪" },
    { code: "KW", name: "Kuwait", dialCode: "+965", flag: "🇰🇼" },
    { code: "LA", name: "Laos", dialCode: "+856", flag: "🇱🇦" },
    { code: "LV", name: "Latvia", dialCode: "+371", flag: "🇱🇻" },
    { code: "LB", name: "Lebanon", dialCode: "+961", flag: "🇱🇧" },
    { code: "LT", name: "Lithuania", dialCode: "+370", flag: "🇱🇹" },
    { code: "LU", name: "Luxembourg", dialCode: "+352", flag: "🇱🇺" },
    { code: "MT", name: "Malta", dialCode: "+356", flag: "🇲🇹" },
    { code: "MU", name: "Mauritius", dialCode: "+230", flag: "🇲🇺" },
    { code: "MX", name: "Mexico", dialCode: "+52", flag: "🇲🇽" },
    { code: "MA", name: "Morocco", dialCode: "+212", flag: "🇲🇦" },
    { code: "MM", name: "Myanmar", dialCode: "+95", flag: "🇲🇲" },
    { code: "NP", name: "Nepal", dialCode: "+977", flag: "🇳🇵" },
    { code: "NZ", name: "New Zealand", dialCode: "+64", flag: "🇳🇿" },
    { code: "NG", name: "Nigeria", dialCode: "+234", flag: "🇳🇬" },
    { code: "NO", name: "Norway", dialCode: "+47", flag: "🇳🇴" },
    { code: "OM", name: "Oman", dialCode: "+968", flag: "🇴🇲" },
    { code: "PK", name: "Pakistan", dialCode: "+92", flag: "🇵🇰" },
    { code: "PH", name: "Philippines", dialCode: "+63", flag: "🇵🇭" },
    { code: "PL", name: "Poland", dialCode: "+48", flag: "🇵🇱" },
    { code: "PT", name: "Portugal", dialCode: "+351", flag: "🇵🇹" },
    { code: "QA", name: "Qatar", dialCode: "+974", flag: "🇶🇦" },
    { code: "RO", name: "Romania", dialCode: "+40", flag: "🇷🇴" },
    { code: "SA", name: "Saudi Arabia", dialCode: "+966", flag: "🇸🇦" },
    { code: "RS", name: "Serbia", dialCode: "+381", flag: "🇷🇸" },
    { code: "SC", name: "Seychelles", dialCode: "+248", flag: "🇸🇨" },
    { code: "SK", name: "Slovakia", dialCode: "+421", flag: "🇸🇰" },
    { code: "SI", name: "Slovenia", dialCode: "+386", flag: "🇸🇮" },
    { code: "ZA", name: "South Africa", dialCode: "+27", flag: "🇿🇦" },
    { code: "SE", name: "Sweden", dialCode: "+46", flag: "🇸🇪" },
    { code: "TW", name: "Taiwan", dialCode: "+886", flag: "🇹🇼" },
    { code: "TZ", name: "Tanzania", dialCode: "+255", flag: "🇹🇿" },
    { code: "TH", name: "Thailand", dialCode: "+66", flag: "🇹🇭" },
    { code: "TR", name: "Turkey", dialCode: "+90", flag: "🇹🇷" },
    { code: "UA", name: "Ukraine", dialCode: "+380", flag: "🇺🇦" },
    { code: "VN", name: "Vietnam", dialCode: "+84", flag: "🇻🇳" },
];

const DIAL_CODES_BY_LENGTH = [...COUNTRY_DIAL_OPTIONS].sort(
    (a, b) => b.dialCode.length - a.dialCode.length
);

export function detectCountryFromPhone(raw: string): {
    country: CountryDialOption | null;
    localNumber: string;
} {
    const trimmed = (raw || "").trim();
    if (!trimmed) return { country: null, localNumber: "" };
    const normalized = trimmed.startsWith("00") ? `+${trimmed.slice(2)}` : trimmed;
    if (normalized.startsWith("+")) {
        for (const option of DIAL_CODES_BY_LENGTH) {
            if (normalized.startsWith(option.dialCode)) {
                const rest = normalized.slice(option.dialCode.length).replace(/^\s+/, "");
                return { country: option, localNumber: rest };
            }
        }
    }
    return { country: null, localNumber: trimmed };
}

interface PhoneInputProps {
    value: string;
    onChange: (fullPhone: string) => void;
    onCountryDetected?: (country: CountryDialOption) => void;
    defaultCountryCode?: string;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
    maxLength?: number;
    className?: string;
    /** Optional dark-glass auth screen variant */
    variant?: "portal" | "auth";
}

function CountryFlag({ code, name }: { code: string; name: string }) {
    const iso = code.toLowerCase();
    return (
        <img
            src={`https://flagcdn.com/w40/${iso}.png`}
            srcSet={`https://flagcdn.com/w80/${iso}.png 2x`}
            alt={name}
            width={20}
            height={14}
            loading="lazy"
            className="w-5 h-[14px] object-cover rounded-[2px] shrink-0"
            style={{ border: "1px solid rgba(0,0,0,0.12)" }}
        />
    );
}

export function PhoneInput({
    value,
    onChange,
    onCountryDetected,
    defaultCountryCode = "LK",
    placeholder = "77 123 4567",
    disabled,
    required,
    maxLength,
    className = "",
    variant = "portal",
}: PhoneInputProps) {
    const defaultCountry = useMemo(
        () => COUNTRY_DIAL_OPTIONS.find((c) => c.code === defaultCountryCode) || COUNTRY_DIAL_OPTIONS[0],
        [defaultCountryCode]
    );

    const parsed = useMemo(() => detectCountryFromPhone(value), [value]);
    const [selectedCountry, setSelectedCountry] = useState<CountryDialOption>(
        parsed.country || defaultCountry
    );
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const containerRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (parsed.country && parsed.country.dialCode !== selectedCountry.dialCode) {
            setSelectedCountry(parsed.country);
        }
    }, [parsed.country, selectedCountry.dialCode]);

    useEffect(() => {
        if (!open) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open]);

    useEffect(() => {
        if (open) {
            setTimeout(() => searchInputRef.current?.focus(), 0);
        } else {
            setSearch("");
        }
    }, [open]);

    const filteredCountries = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return COUNTRY_DIAL_OPTIONS;
        return COUNTRY_DIAL_OPTIONS.filter(
            (c) =>
                c.name.toLowerCase().includes(q) ||
                c.dialCode.includes(q) ||
                c.dialCode.replace("+", "").includes(q) ||
                c.code.toLowerCase().includes(q)
        );
    }, [search]);

    const localValue = parsed.country
        ? parsed.localNumber
        : value.startsWith(selectedCountry.dialCode)
            ? value.slice(selectedCountry.dialCode.length).trimStart()
            : value;

    const handleSelectCountry = (country: CountryDialOption) => {
        setSelectedCountry(country);
        setOpen(false);
        const cleanedLocal = localValue.trim();
        onChange(cleanedLocal ? `${country.dialCode} ${cleanedLocal}` : "");
        onCountryDetected?.(country);
    };

    const handleLocalChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const rawInput = e.target.value;
        if (rawInput.trim().startsWith("+") || rawInput.trim().startsWith("00")) {
            const detected = detectCountryFromPhone(rawInput);
            if (detected.country) {
                setSelectedCountry(detected.country);
                onChange(
                    detected.localNumber
                        ? `${detected.country.dialCode} ${detected.localNumber}`
                        : detected.country.dialCode
                );
                onCountryDetected?.(detected.country);
                return;
            }
        }

        const stripped = rawInput.replace(/[^\d\s\-()]/g, "");
        if (!stripped.trim()) {
            onChange("");
            return;
        }
        onChange(`${selectedCountry.dialCode} ${stripped.trimStart()}`);
    };

    const isAuth = variant === "auth";

    return (
        <div ref={containerRef} className={`relative flex items-stretch ${className}`}>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen((prev) => !prev)}
                aria-label={`Select country code (${selectedCountry.name} ${selectedCountry.dialCode})`}
                aria-expanded={open}
                className={
                    isAuth
                        ? "flex items-center gap-1.5 px-3 py-2.5 shrink-0 rounded-l-xl text-[13px] font-medium transition-colors outline-none disabled:opacity-50"
                        : "flex items-center gap-1.5 px-2.5 py-2 shrink-0 rounded-l-lg text-[13px] font-medium transition-colors outline-none disabled:opacity-50"
                }
                style={
                    isAuth
                        ? {
                            background: "rgba(255,255,255,0.06)",
                            border: "1px solid rgba(255,255,255,0.12)",
                            borderRight: "none",
                            color: "#e2e8f0",
                        }
                        : {
                            background: "var(--bg-panel)",
                            border: "1px solid var(--border-light)",
                            borderRight: "none",
                            color: "var(--text-primary)",
                        }
                }
            >
                <CountryFlag code={selectedCountry.code} name={selectedCountry.name} />
                <span>{selectedCountry.dialCode}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </button>

            <input
                type="tel"
                disabled={disabled}
                required={required}
                maxLength={maxLength}
                value={localValue}
                onChange={handleLocalChange}
                placeholder={placeholder}
                className={
                    isAuth
                        ? "flex-1 min-w-0 px-3.5 py-2.5 rounded-r-xl text-[13px] outline-none transition-all placeholder:text-slate-500"
                        : "flex-1 min-w-0 px-3 py-2 rounded-r-lg text-[13px] outline-none transition-all"
                }
                style={
                    isAuth
                        ? {
                            background: "rgba(255,255,255,0.04)",
                            border: "1px solid rgba(255,255,255,0.12)",
                            color: "#f8fafc",
                        }
                        : {
                            background: "var(--input-background)",
                            border: "1px solid var(--border-light)",
                            color: "var(--text-primary)",
                        }
                }
            />

            {open && (
                <div
                    className="absolute left-0 top-full mt-1.5 z-[80] w-72 max-w-[90vw] rounded-xl shadow-2xl overflow-hidden"
                    style={{
                        background: isAuth ? "#0f172a" : "var(--bg-panel)",
                        border: isAuth ? "1px solid rgba(255,255,255,0.14)" : "1px solid var(--border-light)",
                    }}
                    role="listbox"
                >
                    <div
                        className="p-2 flex items-center gap-2"
                        style={{
                            borderBottom: isAuth ? "1px solid rgba(255,255,255,0.1)" : "1px solid var(--border-light)",
                        }}
                    >
                        <Search className="w-3.5 h-3.5 opacity-50 shrink-0" style={{ color: isAuth ? "#cbd5e1" : "var(--text-secondary)" }} />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search country or code..."
                            className="w-full bg-transparent text-[12px] outline-none"
                            style={{ color: isAuth ? "#f8fafc" : "var(--text-primary)" }}
                        />
                    </div>
                    <div className="max-h-56 overflow-y-auto py-1">
                        {filteredCountries.length === 0 ? (
                            <div className="px-3 py-3 text-center text-[12px] opacity-60" style={{ color: isAuth ? "#cbd5e1" : "var(--text-secondary)" }}>
                                No matching countries
                            </div>
                        ) : (
                            filteredCountries.map((country) => {
                                const isSelected = country.code === selectedCountry.code;
                                return (
                                    <button
                                        key={country.code}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => handleSelectCountry(country)}
                                        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-[12px] transition-colors hover:opacity-90"
                                        style={{
                                            background: isSelected
                                                ? isAuth
                                                    ? "rgba(59,130,246,0.22)"
                                                    : "var(--active-overlay)"
                                                : "transparent",
                                            color: isAuth ? "#e2e8f0" : "var(--text-primary)",
                                        }}
                                    >
                                        <span className="flex items-center gap-2 min-w-0">
                                            <CountryFlag code={country.code} name={country.name} />
                                            <span className="truncate">{country.name}</span>
                                        </span>
                                        <span className="text-[11px] opacity-60 shrink-0">{country.dialCode}</span>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
