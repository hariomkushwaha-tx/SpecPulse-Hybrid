import { useEffect, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";
import { triggerLocalModelDownload } from "../config/firebase.ts";
import type { EnvironmentCapabilities } from "../types/hybrid.ts";

interface DiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
  capabilities: EnvironmentCapabilities | null;
  onRefresh: () => Promise<void>;
}

export function DiagnosticsModal({
  open,
  onClose,
  capabilities,
  onRefresh,
}: DiagnosticsModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleDownloadModel = async () => {
    setDownloading(true);
    setDownloadError(null);
    setDownloadPercent(0);
    try {
      await triggerLocalModelDownload((pct) => setDownloadPercent(pct));
      await onRefresh();
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Failed to initialize on-device model.",
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="diagnostics-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              id="diagnostics-modal-title"
              className="text-sm font-semibold text-slate-900"
            >
              Hybrid Runtime Diagnostics &amp; Routing Policy
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live browser, Firebase AI Logic, and cloud fallback readiness
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagnostics"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Live Runtime Checks */}
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  On-Device Model (Chrome Built-in AI · Gemini Nano)
                </p>
                <p className="text-xs text-slate-600">
                  {capabilities?.localReason ?? "Probing browser capabilities..."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-medium text-slate-800 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 whitespace-nowrap">
                  {capabilities?.localAvailability ?? "probing"}
                </span>
                {capabilities?.localAvailability === "downloadable" && (
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownloadModel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {downloading ? `Downloading ${downloadPercent}%` : "Download Nano"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {downloadError && (
              <div className="px-3.5 py-2.5 bg-red-50 text-xs text-red-800">
                {downloadError}
              </div>
            )}

            <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  Firebase AI Logic SDK (firebase/ai)
                </p>
                <p className="text-xs text-slate-600">
                  {capabilities?.firebaseConfigured
                    ? `Connected to project ${capabilities.firebaseProjectId} (${capabilities.firebaseCloudModel})`
                    : "VITE_FIREBASE_* env vars unset — using browser Prompt API + /api/infer fallback"}
                </p>
              </div>
              <span className="text-xs font-mono font-medium text-slate-800 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 whitespace-nowrap">
                {capabilities?.firebaseConfigured ? "Configured" : "Fallback Mode"}
              </span>
            </div>

            <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  Server Cloud Fallback (/api/infer) &amp; Network
                </p>
                <p className="text-xs text-slate-600">
                  {capabilities?.serverCloudReady
                    ? `Server endpoint ready with ${capabilities.serverCloudModel}`
                    : "Server Gemini API key not detected"}
                </p>
              </div>
              <span className="text-xs font-mono font-medium text-slate-800 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 whitespace-nowrap">
                {capabilities?.isOnline ? "Online" : "Offline"}
              </span>
            </div>
          </div>

          {/* Routing Policy Matrix */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Firebase InferenceMode Policy Matrix
            </h3>
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium">Mode</th>
                    <th className="py-2 px-3 font-medium">Quick Polish</th>
                    <th className="py-2 px-3 font-medium">Deep Critique</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-700">
                  <tr>
                    <td className="py-2 px-3 font-sans font-medium text-slate-900">
                      Auto Hybrid
                    </td>
                    <td className="py-2 px-3">PREFER_ON_DEVICE</td>
                    <td className="py-2 px-3">ONLY_IN_CLOUD</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-medium text-slate-900">
                      Local Preferred
                    </td>
                    <td className="py-2 px-3">PREFER_ON_DEVICE</td>
                    <td className="py-2 px-3">PREFER_ON_DEVICE</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-medium text-slate-900">
                      Cloud Preferred
                    </td>
                    <td className="py-2 px-3">ONLY_IN_CLOUD</td>
                    <td className="py-2 px-3">ONLY_IN_CLOUD</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Re-probe Environment</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 min-h-[34px] rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
