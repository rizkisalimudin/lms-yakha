"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  clearActiveSession,
  getActiveSession,
  getHomeHrefByRole,
  isRoleAllowed,
  SESSION_STORAGE_KEY,
  subscribeYakhaSession,
  touchSessionActivity,
} from "@/lib/authSession";

export const SESSION_KEY = SESSION_STORAGE_KEY;
export const clearYakhaSession = clearActiveSession;
export const getYakhaSession = () => getActiveSession({ touchActivity: false });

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

  const normalizedAllowedRoles = useMemo(
    () => (Array.isArray(allowedRoles) ? allowedRoles : null),
    [allowedRoles]
  );

  useEffect(() => {
    let active = true;

    const evaluateSession = (nextSession) => {
      if (!active) return;

      const current =
        nextSession !== undefined
          ? nextSession
          : getActiveSession({ touchActivity: requireAuth });

      setAuthState({ checked: true, session: current });

      if (guestOnlyHome && current) {
        return;
      }

      if (!requireAuth) {
        return;
      }

      if (!current) {
        const nextParam = pathname
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
        router.replace(`/login${nextParam}`);
        return;
      }

      if (!isRoleAllowed(current.role, normalizedAllowedRoles)) {
        router.replace(getHomeHrefByRole(current.role, current));
      }
    };

    const timer = setTimeout(() => {
      evaluateSession(getActiveSession({ touchActivity: requireAuth }));
    }, 0);

    const unsubscribe = subscribeYakhaSession((updated) => {
      evaluateSession(updated);
    });

    const handleActivity = () => {
      if (!active || !requireAuth) return;
      const touched = touchSessionActivity();
      if (!touched) {
        evaluateSession(null);
      }
    };

    window.addEventListener("pointerdown", handleActivity, { passive: true });
    window.addEventListener("keydown", handleActivity, { passive: true });

    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("pointerdown", handleActivity);
      window.removeEventListener("keydown", handleActivity);
    };
  }, [pathname, requireAuth, normalizedAllowedRoles, guestOnlyHome, router]);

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
    (!session || !isRoleAllowed(session.role, normalizedAllowedRoles))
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