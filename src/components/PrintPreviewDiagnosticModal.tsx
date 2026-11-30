import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Printer,
  Download,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Layers,
  ZoomIn,
  ZoomOut,
  FileCheck2,
  Ruler,
  ScanLine,
} from 'lucide-react';

interface PrintPreviewDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentType: 'visa' | 'ticket';
  targetElementId: 'printable-visa-receipt' | 'printable-letterhead';
  title: string;
  subtitle?: string;
  isGroupMode?: boolean;
  groupModeLabel?: string;
  singleModeLabel?: string;
  onToggleGroupMode?: (isGroup: boolean) => void;
  onPrint: () => void;
  onDownloadPdf?: () => void;
  children: React.ReactNode;
}

interface StructureDiagnostics {
  mounted: boolean;
  widthPx: number;
  heightPx: number;
  scrollWidthPx: number;
  hasHorizontalOverflow: boolean;
  estimatedPages: number;
  pageBreaksPx: number[];
  hasHeader: boolean;
  hasQrCode: boolean;
  hasManifestTable: boolean;
  manifestRowCount: number;
  hasTableHead: boolean;
  hasTableFoot: boolean;
  hasTotalsSummary: boolean;
  hasFooterTerms: boolean;
  avoidBreakCount: number;
  noPrintCount: number;
}

// Approx printable A4 body height per page at 96dpi (297mm - 12mm vertical @page margin ≈ 285mm ≈ 1077px)
const A4_PAGE_HEIGHT_PX = 1070;
const A4_WIDTH_PX = 794; // 210mm at 96dpi

export const PrintPreviewDiagnosticModal: React.FC<PrintPreviewDiagnosticModalProps> = ({
  isOpen,
  onClose,
  documentType,
  targetElementId,
  title,
  subtitle,
  isGroupMode,
  groupModeLabel = 'Group Invoice',
  singleModeLabel = 'Single Copy',
  onToggleGroupMode,
  onPrint,
  onDownloadPdf,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [showGuides, setShowGuides] = useState(true);
  const [hideNoPrint, setHideNoPrint] = useState(true);
  const [zoomPct, setZoomPct] = useState<number>(90);
  const [diagnostics, setDiagnostics] = useState<StructureDiagnostics>({
    mounted: false,
    widthPx: 0,
    heightPx: 0,
    scrollWidthPx: 0,
    hasHorizontalOverflow: false,
    estimatedPages: 1,
    pageBreaksPx: [],
    hasHeader: false,
    hasQrCode: false,
    hasManifestTable: false,
    manifestRowCount: 0,
    hasTableHead: false,
    hasTableFoot: false,
    hasTotalsSummary: false,
    hasFooterTerms: false,
    avoidBreakCount: 0,
    noPrintCount: 0,
  });

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const inspectDom = () => {
      const container = stageRef.current;
      if (!container) return;

      const targetEl =
        (container.querySelector(`#${targetElementId}`) as HTMLElement | null) ||
        (document.getElementById(targetElementId) as HTMLElement | null);

      if (!targetEl) {
        setDiagnostics((prev) => ({ ...prev, mounted: false }));
        return;
      }

      const rect = targetEl.getBoundingClientRect();
      const unscaledWidth = targetEl.clientWidth || Math.round(rect.width);
      const scrollWidth = targetEl.scrollWidth || unscaledWidth;
      const heightPx = targetEl.scrollHeight || Math.round(rect.height);

      const estimatedPages = Math.max(1, Math.ceil(heightPx / A4_PAGE_HEIGHT_PX));
      const pageBreaksPx: number[] = [];
      for (let p = 1; p < estimatedPages; p++) {
        pageBreaksPx.push(p * A4_PAGE_HEIGHT_PX);
      }

      const tableEl = targetEl.querySelector('table');
      const tbodyRows = tableEl ? tableEl.querySelectorAll('tbody tr').length : 0;
      const hasTableHead = Boolean(tableEl?.querySelector('thead'));
      const hasTableFoot = Boolean(tableEl?.querySelector('tfoot'));
      const hasHeader = Boolean(targetEl.querySelector('h1'));
      const hasQrCode = Boolean(targetEl.querySelector('svg'));
      const textContent = (targetEl.textContent || '').toLowerCase();
      const hasTotalsSummary =
        textContent.includes('total selling price') ||
        textContent.includes('total group selling price') ||
        textContent.includes('balance due') ||
        textContent.includes('total amount');
      const hasFooterTerms =
        textContent.includes('verification qr') ||
        textContent.includes('customer signature') ||
        textContent.includes('not eligible for resale') ||
        textContent.includes('contact / whatsapp');

      const avoidBreakCount = targetEl.querySelectorAll('.print-avoid-break').length;
      const noPrintCount = targetEl.querySelectorAll('.no-print').length;

      setDiagnostics({
        mounted: true,
        widthPx: unscaledWidth,
        heightPx,
        scrollWidthPx: scrollWidth,
        hasHorizontalOverflow: scrollWidth > A4_WIDTH_PX + 24,
        estimatedPages,
        pageBreaksPx,
        hasHeader,
        hasQrCode,
        hasManifestTable: Boolean(tableEl),
        manifestRowCount: tbodyRows,
        hasTableHead,
        hasTableFoot,
        hasTotalsSummary,
        hasFooterTerms,
        avoidBreakCount,
        noPrintCount,
      });
    };

    const timer = setTimeout(inspectDom, 80);
    const observer = new MutationObserver(() => inspectDom());
    const resizeObserver = new ResizeObserver(() => inspectDom());

    if (stageRef.current) {
      observer.observe(stageRef.current, { childList: true, subtree: true, characterData: true });
      resizeObserver.observe(stageRef.current);
    }

    return () => {
      clearTimeout(timer);
      observer.disconnect();
      resizeObserver.disconnect();
    };
  }, [isOpen, targetElementId, isGroupMode, hideNoPrint, showGuides]);

  const checklist = useMemo(
    () => [
      {
        label: 'Isolated Print Root Mounted',
        ok: diagnostics.mounted,
        detail: `#${targetElementId}`,
      },
      {
        label: 'Letterhead & Branch Header',
        ok: diagnostics.hasHeader,
        detail: diagnostics.hasHeader ? 'Rendered cleanly' : 'Missing heading',
      },
      {
        label: 'Verification QR & Barcode SVG',
        ok: diagnostics.hasQrCode,
        detail: diagnostics.hasQrCode ? 'SVG present' : 'Not detected',
      },
      {
        label:
          documentType === 'visa'
            ? 'Applicant Manifest Table'
            : 'Passenger / Fare Manifest',
        ok: !isGroupMode || diagnostics.hasManifestTable,
        detail: diagnostics.hasManifestTable
          ? `${diagnostics.manifestRowCount} row${diagnostics.manifestRowCount === 1 ? '' : 's'} · ${
              diagnostics.hasTableHead ? 'Repeating thead' : 'No thead'
            }`
          : isGroupMode
          ? 'Table missing'
          : 'Single-entry layout',
      },
      {
        label: 'Totals & Settlement Summary',
        ok: diagnostics.hasTotalsSummary,
        detail: diagnostics.hasTableFoot
          ? 'tfoot + summary card'
          : diagnostics.hasTotalsSummary
          ? 'Summary block found'
          : 'Hidden (Itinerary only)',
      },
      {
        label: 'Terms & Signature / Brand Footer',
        ok: diagnostics.hasFooterTerms,
        detail: diagnostics.hasFooterTerms ? 'Present' : 'Not detected',
      },
      {
        label: 'A4 Horizontal Width Fit',
        ok: !diagnostics.hasHorizontalOverflow,
        detail: diagnostics.hasHorizontalOverflow
          ? `${diagnostics.scrollWidthPx}px exceeds A4`
          : `${diagnostics.widthPx || A4_WIDTH_PX}px fits A4`,
      },
    ],
    [diagnostics, targetElementId, documentType, isGroupMode]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950 text-slate-100 flex flex-col print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Diagnostic Print-Preview Mode"
    >
      {/* Top Diagnostic Control Bar */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 shrink-0">
            <ScanLine className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-blue-300 uppercase tracking-wider">
                Diagnostic Print-Preview
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-xs font-bold text-white truncate">{title}</span>
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Center/Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {onToggleGroupMode && typeof isGroupMode === 'boolean' && (
            <div className="inline-flex items-center bg-slate-800 border border-slate-700 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onToggleGroupMode(true)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  isGroupMode ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {groupModeLabel}
              </button>
              <button
                type="button"
                onClick={() => onToggleGroupMode(false)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  !isGroupMode ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {singleModeLabel}
              </button>
            </div>
          )}

          {/* Toggle Section & Page Break Guides */}
          <button
            type="button"
            onClick={() => setShowGuides((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              showGuides
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Show dashed structure outlines and estimated A4 page-break lines"
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Structure Guides</span>
          </button>

          {/* Toggle Paper-Only Preview (hides .no-print screen controls) */}
          <button
            type="button"
            onClick={() => setHideNoPrint((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              hideNoPrint
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Hide interactive .no-print controls to match final printed paper"
          >
            {hideNoPrint ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{hideNoPrint ? 'Paper View (.no-print Hidden)' : 'Show Screen Controls'}</span>
          </button>

          {/* Zoom Controls */}
          <div className="inline-flex items-center bg-slate-800 border border-slate-700 rounded-lg text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setZoomPct((z) => Math.max(65, z - 10))}
              className="px-2 py-1.5 text-slate-300 hover:text-white cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-slate-200 tabular-nums">{zoomPct}%</span>
            <button
              type="button"
              onClick={() => setZoomPct((z) => Math.min(115, z + 10))}
              className="px-2 py-1.5 text-slate-300 hover:text-white cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onPrint}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Send to Printer</span>
          </button>

          {onDownloadPdf && (
            <button
              type="button"
              onClick={onDownloadPdf}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer border border-slate-700"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </header>

      {/* Main Split Diagnostic Body */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Structural Diagnostics Inspector */}
        <aside className="w-full lg:w-80 bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-800 p-4 overflow-y-auto shrink-0 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Structure Inspector
              </h2>
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              A4 Portrait · ~{diagnostics.estimatedPages}{' '}
              {diagnostics.estimatedPages === 1 ? 'Page' : 'Pages'}
            </span>
          </div>

          {/* Page Metrics Summary */}
          <div className="grid grid-cols-3 gap-2 text-center bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
            <div>
              <div className="text-[10px] text-slate-400">Est. Pages</div>
              <div className="font-mono text-sm font-bold text-white tabular-nums">
                {diagnostics.estimatedPages}
              </div>
            </div>
            <div className="border-x border-slate-800">
              <div className="text-[10px] text-slate-400">Table Rows</div>
              <div className="font-mono text-sm font-bold text-blue-300 tabular-nums">
                {diagnostics.manifestRowCount}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">.no-print</div>
              <div className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                {diagnostics.noPrintCount}
              </div>
            </div>
          </div>

          {/* Live Structural Checklist */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400">
              Content Verification Checklist
            </div>
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/50">
              {checklist.map((item) => (
                <div key={item.label} className="px-3 py-2 flex items-start gap-2.5">
                  {item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200 leading-tight">
                      {item.label}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Visual Guide Legend */}
          <div className="border border-slate-800 rounded-lg p-3 bg-slate-950/40 space-y-2 text-[11px]">
            <div className="font-semibold text-slate-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-blue-400" />
              <span>Print Stage Isolation &amp; Guides</span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              This sheet is isolated from the main application interface. On print, the app mounts
              this exact node inside <span className="font-mono text-slate-200">#seagull-print-stage</span>{' '}
              with repeating table headers and page-break protection.
            </p>
            {showGuides && (
              <div className="space-y-1 pt-1 border-t border-slate-800 text-[10px]">
                <div className="flex items-center gap-2 text-blue-300">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-blue-500 inline-block" />
                  <span>Blue outline: Manifest Table &amp; repeating &lt;thead&gt;</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-300">
                  <span className="w-3 h-0.5 border-t-2 border-emerald-500 inline-block" />
                  <span>Green outline: Grand Totals &lt;tfoot&gt;</span>
                </div>
                <div className="flex items-center gap-2 text-amber-300">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
                  <span>Amber outline: Protected break-inside blocks ({diagnostics.avoidBreakCount})</span>
                </div>
                <div className="flex items-center gap-2 text-rose-300">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-rose-500 inline-block" />
                  <span>Rose dashed line: Estimated A4 page-break boundary</span>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Center Isolated A4 Sheet Stage */}
        <main className="flex-1 overflow-auto bg-slate-900/95 p-4 sm:p-8 flex justify-center items-start">
          <div
            style={{
              transform: `scale(${zoomPct / 100})`,
              transformOrigin: 'top center',
            }}
            className="transition-transform duration-150"
          >
            <div
              ref={stageRef}
              className={`w-[210mm] max-w-full bg-white text-slate-900 shadow-2xl rounded-sm p-[8mm] relative ${
                hideNoPrint ? 'diagnostic-hide-noprint' : ''
              } ${showGuides ? 'diagnostic-guides-active' : ''}`}
            >
              {/* Estimated A4 Page-Break Guides Overlay */}
              {showGuides &&
                diagnostics.pageBreaksPx.map((topPx, idx) => (
                  <div
                    key={`page-break-${topPx}`}
                    style={{ top: `${topPx}px` }}
                    className="pointer-events-none absolute left-0 right-0 z-20 border-t-2 border-dashed border-rose-500/80 flex justify-end pr-2"
                  >
                    <span className="-mt-2.5 bg-rose-600 text-white text-[9px] font-mono font-bold px-1.5 py-0.5 rounded shadow-xs">
                      Est. Page {idx + 1} End / Page {idx + 2} Start
                    </span>
                  </div>
                ))}

              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
