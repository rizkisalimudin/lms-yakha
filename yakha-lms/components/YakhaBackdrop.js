"use client";

import { useEffect, useState } from "react";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import { getLocalRows, syncPull } from "@/lib/syncStore";

const LOGO_SRC = "/logoyakha.jpg";

export default function YakhaBackdrop() {
  const [bgColor, setBgColor] = useState("#0b2545");
  const [logoBroken, setLogoBroken] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;

      const cached = getLocalRows(TABLES.schoolSettings);
      const found =
        cached.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cached[0];
      if (found?.theme_primary) {
        setBgColor(found.theme_primary);
      }

      syncPull(TABLES.schoolSettings, null, false)
        .then((rows) => {
          if (!active || !Array.isArray(rows)) return;
          const s =
            rows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || rows[0];
          if (s?.theme_primary) {
            setBgColor(s.theme_primary);
          }
        })
        .catch(() => {});
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ backgroundColor: bgColor }}
    >
      <div
        className="absolute inset-0 opacity-10"
        style={{
          backgroundImage:
            "radial-gradient(circle at 20% 20%, rgba(255,255,255,0.25) 0%, transparent 45%), radial-gradient(circle at 80% 75%, rgba(251,191,36,0.16) 0%, transparent 45%)",
        }}
      />

      <div className="flex h-full w-full items-center justify-center">
        {!logoBroken ? (
          <img
            src={LOGO_SRC}
            alt=""
            onError={() => setLogoBroken(true)}
            className="h-72 w-72 rounded-full object-contain opacity-15 select-none sm:h-96 sm:w-96"
          />
        ) : (
          <div className="flex h-72 w-72 flex-col items-center justify-center rounded-full border-4 border-white/50 text-center text-white opacity-10 select-none sm:h-96 sm:w-96">
            <span className="text-xs font-extrabold tracking-widest uppercase">
              SMP YAKHA
            </span>
            <span className="mt-1 text-2xl font-black tracking-wide sm:text-3xl">
              BANYURESMI
            </span>
          </div>
        )}
      </div>
    </div>
  );
}