"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export const SESSION_KEY = "yakha_lms_session_v1";

export function getYakhaSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearYakhaSession() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Abaikan error storage
  }
}

export function getHomeHrefByRole(role) {
  if (role === "admin") return "/admin";
  if (role === "guru") return "/guru";
  if (role === "siswa") return "/siswa";
  return "/login";
}

function AuthGateInner({
  children,
  requireAuth = false,
  allowedRoles = null,
  guestOnlyHome = false,
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [authState, setAuthState] = useState({
    checked: false,
    session: null,
  });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;

      const current = getYakhaSession();

      if (requireAuth && !current) {
        setAuthState({ checked: true, session: null });
        const nextParam = pathname
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
        router.replace(`/login${nextParam}`);
        return;
      }

      if (
        requireAuth &&
        current &&
        Array.isArray(allowedRoles) &&
        allowedRoles.length > 0 &&
        !allowedRoles.includes(current.role)
      ) {
        setAuthState({ checked: true, session: current });
        router.replace(getHomeHrefByRole(current.role));
        return;
      }

      setAuthState({ checked: true, session: current });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [pathname, requireAuth, allowedRoles, router]);

  const { checked, session } = authState;

  if (!checked) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-600">
        Memeriksa sesi akun...
      </div>
    );
  }

  if (guestOnlyHome && !session) {
    return <>{children}</>;
  }

  if (
    requireAuth &&
    (!session ||
      (Array.isArray(allowedRoles) &&
        allowedRoles.length > 0 &&
        !allowedRoles.includes(session.role)))
  ) {
    return (
      <div className="mx-auto max-w-xl space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-950">
        <p className="font-bold">Akses dibatasi.</p>
        <p>Silakan masuk dengan akun yang sesuai untuk membuka halaman ini.</p>
        <Link
          href="/login"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          Ke Halaman Login
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}

export default function AuthGate(props) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-600">
          Memeriksa sesi akun...
        </div>
      }
    >
      <AuthGateInner {...props} />
    </Suspense>
  );
}