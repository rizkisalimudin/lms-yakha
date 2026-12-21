"use client";

import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "./lmsSchema";
import { getLocalRows, syncCreate, syncPull } from "./syncStore";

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

export function clearActiveSession() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    emitSessionEvent(null);
  } catch {
    // Abaikan error storage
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
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      emitSessionEvent(null);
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

async function pullFreshOrLocal(table, orderBy = "created_at", ascending = false) {
  try {
    const rows = await syncPull(table, orderBy, ascending, { force: true });
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch {
    // Fallback ke cache lokal
  }
  return getLocalRows(table);
}

/**
 * Autentikasi terpadu Admin / Guru / Siswa.
 * - Admin: cocokkan ke school_settings (fallback DEFAULT_SCHOOL_SETTINGS).
 * - Guru: cocokkan ke teachers (email / nip / full_name). Jika belum ada & password "guru123" diberikan, bisa auto-sync ke DB opsional (dimatikan default agar tidak sembarang).
 * - Siswa: cocokkan ke students (nis / id). Jika belum ada dan pakai password default "siswa123", otomatis buatkan record siswa baru & sync ke Supabase.
 */
export async function authenticateRole({
  role,
  username,
  password,
  allowAutoCreateStudent = true,
}) {
  const normalizedRole = normalizeRole(role);
  const cleanUser = String(username || "").trim();
  const cleanPass = String(password || "").trim();

  if (!normalizedRole) throw new Error("Peran akun tidak valid.");
  if (!cleanUser) throw new Error("Username / identitas wajib diisi.");

  if (normalizedRole === "admin") {
    if (!cleanPass) throw new Error("Password Admin wajib diisi.");

    const settingsRows = await pullFreshOrLocal(TABLES.schoolSettings, null, false);
    const cfg =
      settingsRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) ||
      settingsRows[0] ||
      DEFAULT_SCHOOL_SETTINGS;

    const expectedUser = String(
      cfg.admin_username || DEFAULT_SCHOOL_SETTINGS.admin_username
    ).trim();
    const expectedPass = String(
      cfg.admin_password || DEFAULT_SCHOOL_SETTINGS.admin_password
    ).trim();

    if (
      cleanUser.toLowerCase() === expectedUser.toLowerCase() &&
      cleanPass === expectedPass
    ) {
      return setActiveSession({
        id: cfg.id || DEFAULT_SCHOOL_SETTINGS.id,
        role: "admin",
        username: expectedUser,
        identifier: expectedUser,
        displayName: "Administrator Sekolah",
      });
    }
    throw new Error("Username atau password Admin tidak sesuai.");
  }

  if (normalizedRole === "guru") {
    const teacherRows = await pullFreshOrLocal(TABLES.teachers, "created_at", false);
    const inputLower = cleanUser.toLowerCase();

    const matched = teacherRows.find((t) => {
      const email = String(t.email || "").trim().toLowerCase();
      const nip = String(t.nip || "").trim().toLowerCase();
      const nama = String(t.full_name || "").trim().toLowerCase();
      return email === inputLower || (nip && nip === inputLower) || nama === inputLower;
    });

    if (!matched) {
      throw new Error(
        `Akun guru "${cleanUser}" belum terdaftar di database. Daftarkan dulu di Portal Admin.`
      );
    }

    const savedPass = String(matched.password || "guru123").trim();
    if (cleanPass !== savedPass) {
      throw new Error("Password akun guru tidak sesuai.");
    }

    return setActiveSession({
      id: matched.id,
      role: "guru",
      email: matched.email || "",
      slug: matched.slug || matched.id,
      subject: matched.subject || "",
      identifier: matched.email || matched.nip || matched.full_name,
      displayName: matched.full_name || "Guru",
    });
  }

  const studentRows = await pullFreshOrLocal(TABLES.students, "created_at", false);
  const inputLower = cleanUser.toLowerCase();

  let matchedStudent = studentRows.find((s) => {
    const nis = String(s.nis || "").trim().toLowerCase();
    const id = String(s.id || "").trim().toLowerCase();
    return nis === inputLower || (id && id === inputLower);
  });

  if (!matchedStudent && allowAutoCreateStudent && cleanPass === "siswa123") {
    try {
      matchedStudent = await syncCreate(TABLES.students, {
        nis: cleanUser,
        full_name: `Siswa ${cleanUser}`,
        password: "siswa123",
        class_id: "",
      });
    } catch {
      matchedStudent = {
        id: `draft-${cleanUser}`,
        nis: cleanUser,
        full_name: `Siswa ${cleanUser}`,
        class_id: "",
      };
    }
  }

  if (!matchedStudent) {
    throw new Error(
      `NIS/ID siswa "${cleanUser}" belum terdaftar. Gunakan password default siswa123 untuk auto-daftar atau tambahkan di Portal Admin.`
    );
  }

  const savedPass = String(matchedStudent.password || "siswa123").trim();
  if (cleanPass !== savedPass) {
    throw new Error("Password akun siswa tidak sesuai.");
  }

  return setActiveSession({
    id: matchedStudent.id,
    role: "siswa",
    nis: matchedStudent.nis || cleanUser,
    class_id: matchedStudent.class_id || "",
    identifier: matchedStudent.nis || matchedStudent.id,
    displayName: matchedStudent.full_name || `Siswa ${cleanUser}`,
  });
}