import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export function isSafeSlipUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isPdfSlipUrl(url?: string | null): boolean {
  if (!url) return false;
  const clean = url.split("?")[0].toLowerCase();
  return clean.endsWith(".pdf");
}

export function isCloudinaryPdfUrl(url?: string | null): boolean {
  if (!url || !isPdfSlipUrl(url)) return false;
  const trimmed = url.trim();
  return trimmed.includes("res.cloudinary.com/") && trimmed.includes("/image/upload/");
}

/**
 * Converts a Cloudinary PDF URL (`/image/upload/.../*.pdf`) into a high-res rasterized JPG
 * (`/image/upload/pg_{page},f_jpg,q_auto,w_1600/.../*.jpg`) so it previews cleanly in any
 * browser/mobile device even when Cloudinary blocks direct raw `.pdf` delivery (HTTP 401).
 * Standard image URLs (JPG/PNG/WebP) are returned unchanged.
 */
export function getSlipPreviewUrl(url?: string | null, page = 1): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (!isPdfSlipUrl(trimmed)) return trimmed;

  const isCloudinaryImageUpload =
    trimmed.includes("res.cloudinary.com/") && trimmed.includes("/image/upload/");
  if (!isCloudinaryImageUpload) return trimmed;

  const safePage = Math.max(1, Math.floor(page));
  const [base, query] = trimmed.split("?");
  const withTransform = base.replace(
    "/image/upload/",
    `/image/upload/pg_${safePage},f_jpg,q_auto,w_1600/`
  );
  const asJpg = withTransform.replace(/\.pdf$/i, ".jpg");
  return query ? `${asJpg}?${query}` : asJpg;
}

export interface SlipPreviewTarget {
  url: string;
  title?: string;
  subtitle?: string;
}

export function SlipPreviewModal({
  slip,
  onClose,
}: {
  slip: SlipPreviewTarget | null;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [maximized, setMaximized] = useState(false);
  const [page, setPage] = useState(1);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setZoom(1);
    setPage(1);
    setImgError(false);
  }, [slip?.url]);

  useEffect(() => {
    if (!slip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slip, onClose]);

  if (!slip || !isSafeSlipUrl(slip.url)) return null;

  const isPdf = isPdfSlipUrl(slip.url);
  const isCloudinaryPdf =
    isPdf && slip.url.includes("res.cloudinary.com/") && slip.url.includes("/image/upload/");
  const isEmbeddedPdf = isPdf && !isCloudinaryPdf;
  const previewSrc = getSlipPreviewUrl(slip.url, page);
  const newTabHref = isEmbeddedPdf ? slip.url : previewSrc;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-slate-950 border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden transition-all ${
          maximized
            ? "w-[98vw] h-[95vh] rounded-xl"
            : "w-full max-w-4xl h-[84vh] rounded-2xl"
        }`}
      >
        {/* Top Toolbar */}
        <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              {slip.title || "Bank Slip Preview"}
            </h3>
            {slip.subtitle && (
              <p className="text-[11px] text-slate-400 truncate">{slip.subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {isCloudinaryPdf && (
              <div className="inline-flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-lg px-1.5 py-1 text-[11px] text-slate-200 mr-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    setImgError(false);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                  className="p-0.5 rounded hover:bg-slate-700 disabled:opacity-40"
                  title="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="px-1 font-mono">Page {page}</span>
                <button
                  type="button"
                  disabled={imgError}
                  onClick={() => {
                    setImgError(false);
                    setPage((p) => p + 1);
                  }}
                  className="p-0.5 rounded hover:bg-slate-700 disabled:opacity-40"
                  title="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {!isEmbeddedPdf && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700"
                  title="Zoom out"
                >
                  <ZoomOut size={15} />
                </button>
                <span className="text-[11px] font-mono text-slate-300 w-11 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700"
                  title="Zoom in"
                >
                  <ZoomIn size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700"
                  title="Reset zoom"
                >
                  <RotateCcw size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
              title={maximized ? "Restore size" : "Maximize view"}
            >
              {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden sm:inline">{maximized ? "Restore" : "Maximize"}</span>
            </button>
            <a
              href={newTabHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
              title={isEmbeddedPdf ? "Open PDF in new tab" : "Open image in new tab"}
            >
              <ExternalLink size={13} />
              <span className="hidden sm:inline">New Tab</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700 ml-1"
              title="Close (Esc)"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Zoom Canvas / Embedded PDF */}
        <div
          className={`flex-1 bg-slate-950/90 p-4 ${
            isEmbeddedPdf
              ? "overflow-hidden flex flex-col"
              : "overflow-auto flex items-start justify-center"
          }`}
        >
          {isEmbeddedPdf ? (
            <iframe
              src={slip.url}
              title={slip.title || "PDF Slip"}
              className="w-full h-full rounded-lg bg-white border border-slate-800"
            />
          ) : imgError ? (
            <div className="m-auto text-center space-y-2 max-w-sm">
              <p className="text-sm font-semibold text-slate-200">
                {isCloudinaryPdf && page > 1
                  ? `Page ${page} does not exist in this PDF.`
                  : "Could not render slip preview."}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                {isCloudinaryPdf && page > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setImgError(false);
                      setPage(1);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700"
                  >
                    Back to Page 1
                  </button>
                )}
                <a
                  href={newTabHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 inline-flex items-center gap-1"
                >
                  Open in New Tab <ExternalLink size={12} />
                </a>
              </div>
            </div>
          ) : (
            <img
              src={previewSrc}
              alt={slip.title || "Bank slip"}
              onError={() => setImgError(true)}
              style={{
                width: `${Math.round(zoom * 100)}%`,
                maxWidth: zoom <= 1 ? "100%" : "none",
              }}
              className="rounded-lg bg-white shadow-xl border border-slate-800 object-contain transition-[width] duration-150"
            />
          )}
        </div>
      </div>
    </div>
  );
}
