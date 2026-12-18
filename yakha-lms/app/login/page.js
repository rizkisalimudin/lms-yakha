"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import {
  clearQueue,
  getLocalRows,
  getQueue,
  syncFlushQueue,
  syncPull,
} from "@/lib/syncStore";
import {
  findStudentByIdentifier,
  getStudentDisplayName,
  getStudentWorkspaceHref,
} from "@/lib/studentIdentity";
import SyncStatusBanner from "@/components/SyncStatusBanner";

const SESSION_KEY = "yakha_lms_session_v1";
const META_MARKERS = ["__YAKHA_META_V1__:", "YAKHA_META_V1__:"];

function stripYakhaMeta(value, fallback = "") {
  if (typeof value !== "string") return fallback;
  let cleaned = value;
  for (const marker of META_MARKERS) {
    if (cleaned.includes(marker)) {
      cleaned = cleaned.split(marker)[0];
    }
  }
  cleaned = cleaned.trim();
  if (!cleaned || cleaned.startsWith("{") || cleaned.startsWith("[")) {
    return fallback;
  }
  return cleaned;
}

function sanitizeSchoolConfig(rawCfg = {}) {
  const merged = { ...DEFAULT_SCHOOL_SETTINGS, ...rawCfg };
  return {
    ...merged,
    school_name:
      stripYakhaMeta(merged.school_name, DEFAULT_SCHOOL_SETTINGS.school_name) ||
      DEFAULT_SCHOOL_SETTINGS.school_name,
    concept_label:
      stripYakhaMeta(
        merged.concept_label,
        DEFAULT_SCHOOL_SETTINGS.concept_label || "Portal Belajar Digital Terpadu"
      ) || "Portal Belajar Digital Terpadu",
    vision: stripYakhaMeta(merged.vision, DEFAULT_SCHOOL_SETTINGS.vision || ""),
  };
}

function readStoredSession() {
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

export default function LoginPage() {
  const router = useRouter();

  const [role, setRole] = useState("guru");
  const [activeSession, setActiveSession] = useState(null);
  const [school, setSchool] = useState(() =>
    sanitizeSchoolConfig(DEFAULT_SCHOOL_SETTINGS)
  );
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);

  // Field Admin
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  // Field Guru
  const [teacherIdentifier, setTeacherIdentifier] = useState("");
  const [teacherPassword, setTeacherPassword] = useState("");

  // Field Siswa
  const [studentIdentifier, setStudentIdentifier] = useState("");
  const [studentPassword, setStudentPassword] = useState("");

  const [queueItems, setQueueItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState(
    "Belum ada akun yang masuk. Silakan pilih peran dan masuk."
  );
  const [loading, setLoading] = useState(false);

  const isLoggedIn = Boolean(activeSession && activeSession.role);

  const loadAuthSources = useCallback(async (showNotice = false) => {
    setLoading(true);
    setQueueItems(getQueue());
    const errors = [];

    try {
      const [cfgRes, tchRes, stdRes] = await Promise.allSettled([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.teachers, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
      ]);

      if (cfgRes.status === "fulfilled") {
        const cfgRows = cfgRes.value || [];
        const cfg =
          cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
        if (cfg) setSchool(sanitizeSchoolConfig(cfg));
      } else {
        errors.push(cfgRes.reason?.message || "Gagal memuat pengaturan sekolah");
      }

      if (tchRes.status === "fulfilled") {
        setTeachers(tchRes.value || []);
      } else {
        errors.push(tchRes.reason?.message || "Gagal memuat data guru");
      }

      if (stdRes.status === "fulfilled") {
        setStudents(stdRes.value || []);
      } else {
        errors.push(stdRes.reason?.message || "Gagal memuat data siswa");
      }

      if (showNotice) {
        setStatusMessage(
          errors.length === 0
            ? "Data akun tersinkron dengan Supabase & Local Storage."
            : `Sebagian data tersinkron. Catatan: ${errors.join(" | ")}`
        );
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      const savedSession = readStoredSession();
      setActiveSession(savedSession);

      if (savedSession?.role) {
        setRole(savedSession.role);
        setStatusMessage(
          `Sudah masuk sebagai ${savedSession.role.toUpperCase()} (${
            savedSession.displayName || savedSession.identifier || "-"
          }).`
        );
      }

      const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cachedCfg) setSchool(sanitizeSchoolConfig(cachedCfg));

      setTeachers(getLocalRows(TABLES.teachers));
      setStudents(getLocalRows(TABLES.students));
      setQueueItems(getQueue());
      void loadAuthSources(false);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadAuthSources]);

  function saveSession(sessionPayload) {
    const fullSession = {
      ...sessionPayload,
      logged_at: new Date().toISOString(),
    };
    setActiveSession(fullSession);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(fullSession));
    } catch {
      // Abaikan jika gagal menyimpan sesi lokal
    }
  }

  function handleLogout() {
    setActiveSession(null);
    setAdminUsername("");
    setAdminPassword("");
    setTeacherIdentifier("");
    setTeacherPassword("");
    setStudentIdentifier("");
    setStudentPassword("");
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(SESSION_KEY);
      } catch {
        // Abaikan jika gagal menghapus sesi lokal
      }
    }
    setStatusMessage("Sudah keluar dari akun. Status saat ini: BELUM MASUK.");
  }

  function handleAdminLogin(e) {
    e.preventDefault();
    if (isLoggedIn) {
      setStatusMessage(
        "Akun sedang aktif. Klik 'Keluar Akun' terlebih dahulu sebelum masuk ke akun lain."
      );
      return;
    }

    const expectedUser = String(
      school.admin_username || DEFAULT_SCHOOL_SETTINGS.admin_username
    ).trim();
    const expectedPass = String(
      school.admin_password || DEFAULT_SCHOOL_SETTINGS.admin_password
    );

    if (
      adminUsername.trim() === expectedUser &&
      adminPassword === expectedPass
    ) {
      saveSession({
        role: "admin",
        displayName: "Administrator Sekolah",
        identifier: expectedUser,
      });
      setAdminUsername("");
      setAdminPassword("");
      setStatusMessage("Login Admin berhasil. Mengalihkan ke Portal Admin...");
      router.push("/admin");
      return;
    }

    setStatusMessage("Username atau password admin tidak sesuai.");
  }

  function handleTeacherLogin(e) {
    e.preventDefault();
    if (isLoggedIn) {
      setStatusMessage(
        "Akun sedang aktif. Klik 'Keluar Akun' terlebih dahulu sebelum masuk ke akun lain."
      );
      return;
    }

    const rawId = teacherIdentifier.trim().toLowerCase();
    if (!rawId) return;

    const matchedTeacher = teachers.find((t) => {
      const email = String(t.email || "").trim().toLowerCase();
      const nip = String(t.nip || "").trim().toLowerCase();
      const nama = String(t.full_name || "").trim().toLowerCase();
      return email === rawId || (nip && nip === rawId) || nama === rawId;
    });

    if (!matchedTeacher) {
      setStatusMessage(
        `Akun guru "${teacherIdentifier.trim()}" belum terdaftar di tabel guru.`
      );
      return;
    }

    const storedPassword = String(matchedTeacher.password || "").trim();
    if (storedPassword !== "" && teacherPassword !== storedPassword) {
      setStatusMessage("Password akun guru tidak sesuai.");
      return;
    }

    saveSession({
      role: "guru",
      teacherId: matchedTeacher.id,
      displayName: matchedTeacher.full_name,
      identifier:
        matchedTeacher.email || matchedTeacher.nip || matchedTeacher.full_name,
    });
    setTeacherIdentifier("");
    setTeacherPassword("");
    setStatusMessage(
      `Login Guru (${matchedTeacher.full_name}) berhasil. Mengalihkan ke Ruang Guru...`
    );
    router.push("/guru");
  }

  function handleStudentLogin(e) {
    e.preventDefault();
    if (isLoggedIn) {
      setStatusMessage(
        "Akun sedang aktif. Klik 'Keluar Akun' terlebih dahulu sebelum masuk ke akun lain."
      );
      return;
    }

    const rawCode = studentIdentifier.trim();
    if (!rawCode) return;

    const matchedStudent = findStudentByIdentifier(students, rawCode);

    if (!matchedStudent) {
      saveSession({
        role: "siswa",
        displayName: `Siswa (${rawCode})`,
        identifier: rawCode,
        nis: rawCode,
        isDraft: true,
      });
      setStudentIdentifier("");
      setStudentPassword("");
      router.push(`/siswa/${encodeURIComponent(rawCode)}`);
      return;
    }

    const storedPassword = String(matchedStudent.password || "").trim();
    if (storedPassword !== "" && studentPassword !== storedPassword) {
      setStatusMessage("Password akun siswa tidak sesuai.");
      return;
    }

    saveSession({
      role: "siswa",
      studentId: matchedStudent.id,
      nis: matchedStudent.nis || "",
      displayName: getStudentDisplayName(matchedStudent),
      identifier: matchedStudent.nis || matchedStudent.id,
    });
    setStudentIdentifier("");
    setStudentPassword("");
    router.push(getStudentWorkspaceHref(matchedStudent));
  }

  async function handleFlushQueue() {
    setLoading(true);
    try {
      const res = await syncFlushQueue();
      setQueueItems(getQueue());
      setStatusMessage(
        `Antrean diproses: ${res.flushed} tersinkron ke Supabase, sisa ${res.remaining} antrean.`
      );
      await loadAuthSources(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleClearQueue() {
    clearQueue();
    setQueueItems([]);
    setStatusMessage("Antrean lokal berhasil dibersihkan.");
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <Link
            href="/"
            className="text-sm font-medium text-emerald-700 hover:underline"
          >
            ← Kembali ke Beranda
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Masuk — {school.school_name}
          </h1>
          <p className="mt-1 text-xs text-slate-600">{school.concept_label}</p>
        </div>

        <span
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
            isLoggedIn
              ? "bg-emerald-100 text-emerald-800"
              : "bg-slate-200 text-slate-700"
          }`}
        >
          {isLoggedIn ? "STATUS: SUDAH MASUK" : "STATUS: BELUM MASUK"}
        </span>
      </div>

      {isLoggedIn ? (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-5 shadow-sm">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
              Anda Sudah Masuk Akun ({activeSession.role})
            </p>
            <p className="text-lg font-bold text-slate-900">
              {activeSession.displayName || activeSession.identifier}
            </p>
            {activeSession.identifier && (
              <p className="text-xs text-slate-600">
                Akun: <strong>{activeSession.identifier}</strong>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeSession.role === "guru" && (
              <Link
                href="/guru"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Masuk ke Ruang Guru →
              </Link>
            )}
            {activeSession.role === "siswa" && (
              <Link
                href={
                  activeSession.nis
                    ? `/siswa/${encodeURIComponent(activeSession.nis)}`
                    : "/siswa"
                }
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Masuk ke Halaman Siswa →
              </Link>
            )}
            {activeSession.role === "admin" && (
              <Link
                href="/admin"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Masuk ke Portal Admin →
              </Link>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
            >
              Keluar Akun
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-xs text-slate-700">
          <strong>Status Sesi:</strong> Anda <strong>belum masuk</strong> ke akun
          mana pun. Isi form di bawah untuk masuk.
        </section>
      )}

      <SyncStatusBanner
        statusMessage={statusMessage}
        queueItems={queueItems}
        loading={loading}
        onSyncNow={() => loadAuthSources(true)}
        onFlushQueue={handleFlushQueue}
        onClearQueue={handleClearQueue}
      />

      <div
        className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-sm ${
          isLoggedIn ? "opacity-60" : ""
        }`}
      >
        {isLoggedIn && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
            Form login ke akun lain dikunci karena Anda sudah masuk sebagai{" "}
            <strong>
              {activeSession.displayName || activeSession.identifier}
            </strong>
            . Klik <strong>Keluar Akun</strong> di atas untuk berganti akun.
          </p>
        )}

        <fieldset
          disabled={isLoggedIn}
          className="space-y-5 disabled:cursor-not-allowed"
        >
          <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-4">
            <button
              type="button"
              onClick={() => setRole("guru")}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                role === "guru"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Guru
            </button>
            <button
              type="button"
              onClick={() => setRole("siswa")}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                role === "siswa"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Siswa
            </button>
            <button
              type="button"
              onClick={() => setRole("admin")}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                role === "admin"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Admin
            </button>
          </div>

          {role === "guru" && (
            <form
              onSubmit={handleTeacherLogin}
              autoComplete="off"
              className="space-y-4"
            >
              <h2 className="text-lg font-bold text-slate-900">Login Guru</h2>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Email / NIP / Nama Lengkap Guru
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="Contoh: rizkisalimudin@gmail.com"
                  value={teacherIdentifier}
                  onChange={(e) => setTeacherIdentifier(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Password Guru
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Masukkan password guru..."
                  value={teacherPassword}
                  onChange={(e) => setTeacherPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={loading || isLoggedIn}
                className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Masuk ke Ruang Guru
              </button>
            </form>
          )}

          {role === "siswa" && (
            <form
              onSubmit={handleStudentLogin}
              autoComplete="off"
              className="space-y-4"
            >
              <h2 className="text-lg font-bold text-slate-900">Login Siswa</h2>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  NIS atau ID Siswa
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="Masukkan NIS atau ID siswa..."
                  value={studentIdentifier}
                  onChange={(e) => setStudentIdentifier(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Password Siswa
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Masukkan password siswa..."
                  value={studentPassword}
                  onChange={(e) => setStudentPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={loading || isLoggedIn}
                className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Masuk ke Halaman Siswa
              </button>
            </form>
          )}

          {role === "admin" && (
            <form
              onSubmit={handleAdminLogin}
              autoComplete="off"
              className="space-y-4"
            >
              <h2 className="text-lg font-bold text-slate-900">Login Admin</h2>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Username Admin
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="Username admin"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Password Admin
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Password admin"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={loading || isLoggedIn}
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Masuk ke Portal Admin
              </button>
            </form>
          )}
        </fieldset>
      </div>
    </main>
  );
}