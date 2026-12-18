"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getActiveSession } from "@/lib/authSession";

export default function AuthGuard({ allowedRoles = [], children }) {
  const [authState, setAuthState] = useState({
    checked: false,
    session: null,
  });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setAuthState({
        checked: true,
        session: getActiveSession({ touchActivity: true }),
      });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const { checked, session } = authState;

  if (!checked || !Array.isArray(allowedRoles) || allowedRoles.length === 0) {
    return children;
  }

  if (!session) {
    return (
      <div className="mx-auto my-10 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <h2 className="text-lg font-bold text-slate-900">
          Sesi Berakhir / Memerlukan Login
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Jika tidak dibuka selama 10 menit, sesi otomatis berakhir. Silakan
          masukkan username dan password ulang.
        </p>
        <Link
          href="/login?reason=timeout"
          className="mt-4 inline-block rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
        >
          Login Ulang →
        </Link>
      </div>
    );
  }

  if (!allowedRoles.includes(session.role)) {
    return (
      <div className="mx-auto my-10 max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
        <h2 className="text-lg font-bold text-rose-900">Peran Tidak Sesuai</h2>
        <p className="mt-1 text-xs text-rose-700">
          Anda masuk sebagai <strong>{session.role}</strong>. Halaman ini
          khusus untuk <strong>{allowedRoles.join(" / ")}</strong>.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Link
            href="/"
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
          >
            Beranda
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800"
          >
            Ganti Akun
          </Link>
        </div>
      </div>
    );
  }

  return children;
}