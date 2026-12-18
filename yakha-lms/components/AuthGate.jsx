"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";

const SESSION_KEY = "yakha_lms_session_v1";

export function getYakhaSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && parsed.role ? parsed : null;
  } catch {
    return null;
  }
}

export function clearYakhaSession() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Abaikan jika gagal menghapus sesi
  }
}

export default function AuthGate({
  children,
  requireAuth = false,
  allowedRoles = null,
  guestOnlyHome = false,
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [checked, setChecked] = useState(false);
  const [session, setSession] = useState(null);

  useEffect(() => {
    const currentSession = getYakhaSession();
    setSession(currentSession);

    if (requireAuth && !currentSession) {
      const target = pathname ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${target}`);
      return;
    }

    if (
      requireAuth &&
      currentSession &&
      Array.isArray(allowedRoles) &&
      allowedRoles.length > 0 &&
      !allowedRoles.includes(currentSession.role)
    ) {
      if (currentSession.role === "guru") router.replace("/guru");
      else if (currentSession.role === "siswa") router.replace("/siswa");
      else if (currentSession.role === "admin") router.replace("/admin");
      else router.replace("/login");
      return;
    }

    setChecked(true);
  }, [pathname, requireAuth, allowedRoles, router]);

  if (!checked) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-600">
        Memeriksa status sesi akun...
      </div>
    );
  }

  // Untuk beranda (guestOnlyHome): saat belum login (tamu), hanya tampilkan beranda saja
  if (guestOnlyHome && !session) {
    return <>{children}</>;
  }

  return <>{children}</>;
}