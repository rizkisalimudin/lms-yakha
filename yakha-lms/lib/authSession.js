import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "./lmsSchema";
import { getLocalRows, syncPull } from "./syncStore";

const SESSION_STORAGE_KEY = "yakha_lms_session_v1";
export const SESSION_TIMEOUT_MS = 10 * 60 * 1000; // 10 menit tidak aktif

export function isSessionExpired(sessionObj, nowMs = Date.now()) {
  if (!sessionObj || typeof sessionObj !== "object") return true;
  const lastActivity = Number(
    sessionObj.lastActiveAt || Date.parse(sessionObj.loggedInAt || "") || 0
  );
  if (!lastActivity) return true;
  return nowMs - lastActivity >= SESSION_TIMEOUT_MS;
}

export function getActiveSession({ touchActivity = true } = {}) {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.role) return null;

    const nowMs = Date.now();
    if (isSessionExpired(parsed, nowMs)) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    if (touchActivity) {
      const updated = { ...parsed, lastActiveAt: nowMs };
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function touchSessionActivity() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.role) return null;

    const nowMs = Date.now();
    if (isSessionExpired(parsed, nowMs)) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    const updated = { ...parsed, lastActiveAt: nowMs };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return null;
  }
}

export function setActiveSession(sessionData) {
  if (typeof window === "undefined") return null;
  const nowMs = Date.now();
  const payload = {
    ...sessionData,
    loggedInAt: new Date(nowMs).toISOString(),
    lastActiveAt: nowMs,
  };
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  return payload;
}

export function clearActiveSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
}

export async function authenticateRole({ role, username, password }) {
  const cleanUser = String(username || "").trim();
  const cleanPass = String(password || "");

  if (!cleanUser || !cleanPass) {
    throw new Error("Username dan password wajib diisi.");
  }

  if (role === "admin") {
    let settingsRows = [];
    try {
      settingsRows = await syncPull(TABLES.schoolSettings, null, false);
    } catch {
      settingsRows = getLocalRows(TABLES.schoolSettings);
    }

    const cfg =
      settingsRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) ||
      settingsRows[0] ||
      DEFAULT_SCHOOL_SETTINGS;

    const expectedUser = String(
      cfg.admin_username || DEFAULT_SCHOOL_SETTINGS.admin_username
    ).trim();
    const expectedPass = String(
      cfg.admin_password || DEFAULT_SCHOOL_SETTINGS.admin_password
    );

    if (
      cleanUser.toLowerCase() === expectedUser.toLowerCase() &&
      cleanPass === expectedPass
    ) {
      return setActiveSession({
        id: cfg.id || DEFAULT_SCHOOL_SETTINGS.id,
        role: "admin",
        username: expectedUser,
        displayName: "Administrator",
      });
    }

    throw new Error("Username atau password Admin tidak sesuai.");
  }

  if (role === "guru") {
    let teacherRows = [];
    try {
      teacherRows = await syncPull(TABLES.teachers, "created_at", false);
    } catch {
      teacherRows = getLocalRows(TABLES.teachers);
    }

    const matched = teacherRows.find((t) => {
      const email = String(t.email || "").trim().toLowerCase();
      const nip = String(t.nip || "").trim().toLowerCase();
      const inputLower = cleanUser.toLowerCase();
      const isUserMatch =
        (email && email === inputLower) || (nip && nip === inputLower);
      const savedPass = String(t.password || "guru123");
      return isUserMatch && cleanPass === savedPass;
    });

    if (matched) {
      return setActiveSession({
        id: matched.id,
        role: "guru",
        email: matched.email || "",
        slug: matched.slug || matched.id,
        subject: matched.subject || "",
        displayName: matched.full_name || "Guru",
      });
    }

    throw new Error(
      "Akun Gmail guru atau password tidak ditemukan. Pastikan akun guru sudah didaftarkan di Portal Admin."
    );
  }

  let studentRows = [];
  try {
    studentRows = await syncPull(TABLES.students, "created_at", false);
  } catch {
    studentRows = getLocalRows(TABLES.students);
  }

  const matchedStudent = studentRows.find((s) => {
    const nis = String(s.nis || "").trim().toLowerCase();
    const savedPass = String(s.password || "siswa123");
    return nis === cleanUser.toLowerCase() && cleanPass === savedPass;
  });

  if (matchedStudent) {
    return setActiveSession({
      id: matchedStudent.id,
      role: "siswa",
      nis: matchedStudent.nis,
      class_id: matchedStudent.class_id || "",
      displayName: matchedStudent.full_name || "Siswa",
    });
  }

  throw new Error(
    "NIS atau password siswa tidak sesuai. Pastikan data siswa sudah diimpor atau ditambahkan di Portal Admin."
  );
}