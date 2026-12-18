"use client";

import { useState } from "react";

export default function SyncStatusBanner({
  statusMessage = "",
  queueItems = [],
  loading = false,
  onSyncNow,
  onFlushQueue,
  onClearQueue,
}) {
  const [showDetails, setShowDetails] = useState(false);
  const count = Array.isArray(queueItems) ? queueItems.length : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p>
            <strong className="text-slate-900">Status:</strong>{" "}
            {statusMessage || "Siap."}
          </p>
          {count > 0 && (
            <p className="text-xs font-medium text-amber-800">
              Ada <strong>{count}</strong> item menunggu sinkronisasi ke
              Supabase.{" "}
              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                className="underline hover:text-amber-950"
              >
                {showDetails ? "Sembunyikan detail" : "Lihat detail antrean"}
              </button>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {count > 0 && typeof onFlushQueue === "function" && (
            <button
              type="button"
              onClick={onFlushQueue}
              disabled={loading}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              Kirim Ulang Antrean ({count})
            </button>
          )}
          {count > 0 && typeof onClearQueue === "function" && (
            <button
              type="button"
              onClick={onClearQueue}
              disabled={loading}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              Bersihkan Antrean
            </button>
          )}
          {typeof onSyncNow === "function" && (
            <button
              type="button"
              onClick={onSyncNow}
              disabled={loading}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? "Menyinkronkan..." : "Sync Ulang"}
            </button>
          )}
        </div>
      </div>

      {count > 0 && showDetails && (
        <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
          {queueItems.map((item, idx) => (
            <li
              key={`${item.table || "tbl"}-${item.id || idx}`}
              className="rounded-lg bg-amber-50/70 px-3 py-2 text-slate-700"
            >
              <span className="font-bold uppercase text-slate-900">
                [{item.action || "sync"}] {item.table || "tabel"}
              </span>
              {item.last_error && (
                <span className="ml-2 text-rose-700">
                  — {item.last_error}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}