"use client";

export const SESSION_STORAGE_KEY = "yakha_lms_session_v1";
export const SESSION_KEY = SESSION_STORAGE_KEY;
export const SESSION_EVENT = "yakha-session-change";
export const SESSION_TIMEOUT_MS = 10 * 60 * 1000;

export function normalizeRole(role) {
  const value = String(role || "").trim().toLowerCase();
  if (value === "admin" || value === "administrator") return "admin";
  if (value === "guru" || value === "teacher") return "guru";
  if (value === "siswa" || value === "student") return "siswa";
  return "";
}

export function getHomeHrefByRole(role, session = null) {
  const normalized = normalizeRole(role);
  if (normalized === "admin") return "/admin";
  if (normalized === "guru") return "/guru";
  if (normalized === "siswa") {
    const nis = String(session?.nis || session?.identifier || "").trim();
    return nis ? `/siswa/${encodeURIComponent(nis)}` : "/siswa";
  }
  return "/login";
}

export function isSessionExpired(sessionObj, nowMs = Date.now()) {
  if (!sessionObj || typeof sessionObj !== "object") return true;
  const lastActivity = Number(
    sessionObj.lastActiveAt || Date.parse(sessionObj.loggedInAt || "") || 0
  );
  if (!lastActivity) return true;
  return nowMs - lastActivity >= SESSION_TIMEOUT_MS;
}

function emitSessionEvent(detail) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail }));
  } catch {
    // Abaikan error event
  }
}

function clearLocalSessionOnly() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    emitSessionEvent(null);
  } catch {
    // Abaikan error storage
  }
}

export function clearActiveSession() {
  clearLocalSessionOnly();
  if (typeof window !== "undefined") {
    void fetch("/api/auth/login", {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
    }).catch(() => {});
  }
}

export function setActiveSession(sessionData) {
  if (typeof window === "undefined") return null;
  const role = normalizeRole(sessionData?.role);
  if (!role) return null;

  const nowMs = Date.now();
  const payload = {
    ...sessionData,
    role,
    loggedInAt: sessionData?.loggedInAt || new Date(nowMs).toISOString(),
    lastActiveAt: nowMs,
  };

  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    emitSessionEvent(payload);
  } catch {
    // Abaikan error storage
  }
  return payload;
}

export function getActiveSession({ touchActivity = true } = {}) {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const role = normalizeRole(parsed?.role);
    if (!parsed || typeof parsed !== "object" || !role) return null;

    const nowMs = Date.now();
    if (isSessionExpired(parsed, nowMs)) {
      clearActiveSession();
      return null;
    }

    const normalized = { ...parsed, role };
    if (touchActivity) {
      const updated = { ...normalized, lastActiveAt: nowMs };
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    }
    return normalized;
  } catch {
    return null;
  }
}

export function touchSessionActivity() {
  return getActiveSession({ touchActivity: true });
}

export function subscribeYakhaSession(callback) {
  if (typeof window === "undefined") return () => {};

  const handleCustom = (event) => {
    if (event?.detail === null) {
      callback(null);
      return;
    }
    callback(getActiveSession({ touchActivity: false }));
  };

  const handleStorage = (event) => {
    if (!event.key || event.key === SESSION_STORAGE_KEY) {
      callback(getActiveSession({ touchActivity: false }));
    }
  };

  window.addEventListener(SESSION_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(SESSION_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
  };
}

export function isRoleAllowed(role, allowedRoles) {
  const normalized = normalizeRole(role);
  if (!normalized) return false;
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;
  return allowedRoles.map(normalizeRole).includes(normalized);
}

/**
 * Autentikasi ketat melalui server (/api/auth/login) agar cookie HttpOnly terpasang.
 * Tidak ada auto-create siswa di form login publik.
 */
export async function authenticateRole({ role, username, password }) {
  const normalizedRole = normalizeRole(role);
  const cleanUser = String(username || "").trim();
  const cleanPass = String(password || "").trim();

  if (!normalizedRole) throw new Error("Peran akun tidak valid.");
  if (!cleanUser || !cleanPass) {
    throw new Error("Identitas/username dan password wajib diisi.");
  }

  const res = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: normalizedRole,
      username: cleanUser,
      password: cleanPass,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.session) {
    throw new Error(data?.error || "Login gagal.");
  }

  return setActiveSession(data.session);
}