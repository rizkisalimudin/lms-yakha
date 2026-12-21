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
  getStudentWorkspaceHref,
} from "@/lib/studentIdentity";
import {
  authenticateRole,
  clearActiveSession,
  getActiveSession,
  getHomeHrefByRole,
  subscribeYakhaSession,
} from "@/lib/authSession";
import SyncStatusBanner from "@/components/SyncStatusBanner";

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

export default function LoginPage() {
  const router = useRouter();

  const [role, setRole] = useState("guru");
  const [activeSession, setActiveSessionState] = useState(null);
  const [school, setSchool] = useState(() =>
    sanitizeSchoolConfig(DEFAULT_SCHOOL_SETTINGS)
  );
  const [students, setStudents] = useState([]);

  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const [teacherIdentifier, setTeacherIdentifier] = useState("");
  const [teacherPassword, setTeacherPassword] = useState("");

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
      const [cfgRes, stdRes] = await Promise.allSettled([
        syncPull(TABLES.schoolSettings, null, false),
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

    const syncSessionState = (saved) => {
      if (!active) return;
      setActiveSessionState(saved);
      if (saved?.role) {
        setRole(saved.role);
        setStatusMessage(
          `Sudah masuk sebagai ${saved.role.toUpperCase()} (${
            saved.displayName || saved.identifier || saved.username || "-"
          }).`
        );
      }
    };

    const timer = setTimeout(() => {
      if (!active) return;
      syncSessionState(getActiveSession({ touchActivity: false }));

      const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cachedCfg) setSchool(sanitizeSchoolConfig(cachedCfg));

      setStudents(getLocalRows(TABLES.students));
      setQueueItems(getQueue());
      void loadAuthSources(false);
    }, 0);

    const unsubscribe = subscribeYakhaSession((updated) => {
      syncSessionState(updated);
    });

    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [loadAuthSources]);

  function handleLogout() {
    clearActiveSession();
    setActiveSessionState(null);
    setAdminUsername("");
    setAdminPassword("");
    setTeacherIdentifier("");
    setTeacherPassword("");
    setStudentIdentifier("");
    setStudentPassword("");
    setStatusMessage("Sudah keluar dari akun. Status saat ini: BELUM MASUK.");
  }

  async function handleAdminLogin(e) {
    e.preventDefault();
    if (isLoggedIn) {
      setStatusMessage(
        "Akun sedang aktif. Klik 'Keluar Akun' terlebih dahulu sebelum masuk ke akun lain."
      );
      return;
    }

    setLoading(true);
    try {
      const session = await authenticateRole({
        role: "admin",
        username: adminUsername,
        password: adminPassword,
      });
      setActiveSessionState(session);
      setAdminUsername("");
      setAdminPassword("");
      setStatusMessage("Login Admin berhasil. Mengalihkan ke Portal Admin...");
      router.replace("/admin");
      router.refresh();
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleTeacherLogin(e) {
    e.preventDefault();
    if (isLoggedIn) {
      setStatusMessage(
        "Akun sedang aktif. Klik 'Keluar Akun' terlebih dahulu sebelum masuk ke akun lain."
      );
      return;
    }

    setLoading(true);
    try {
      const session = await authenticateRole({
        role: "guru",
        username: teacherIdentifier,
        password: teacherPassword,
      });
      setActiveSessionState(session);
      setTeacherIdentifier("");
      setTeacherPassword("");
      setStatusMessage(
        `Login Guru (${session.displayName}) berhasil. Mengalihkan ke Ruang Guru...`
      );
      router.replace("/guru");
      router.refresh();
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleStudentLogin(e) {
    e.preventDefault();
    if (isLoggedIn) {
      setStatusMessage(
        "Akun sedang aktif. Klik 'Keluar Akun' terlebih dahulu sebelum masuk ke akun lain."
      );
      return;
    }

    setLoading(true);
    try {
      const session = await authenticateRole({
        role: "siswa",
        username: studentIdentifier,
        password: studentPassword,
      });
      const matchedStudent = findStudentByIdentifier(students, studentIdentifier);
      const targetHref = matchedStudent
        ? getStudentWorkspaceHref(matchedStudent)
        : getHomeHrefByRole("siswa", session);

      setActiveSessionState(session);
      setStudentIdentifier("");
      setStudentPassword("");
      setStatusMessage(
        `Login Siswa (${session.displayName}) berhasil. Mengalihkan ke halaman siswa...`
      );
      router.replace(targetHref);
      router.refresh();
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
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
              {activeSession.displayName ||
                activeSession.identifier ||
                activeSession.username}
            </p>
            {(activeSession.identifier || activeSession.username) && (
              <p className="text-xs text-slate-600">
                Akun:{" "}
                <strong>
                  {activeSession.identifier || activeSession.username}
                </strong>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={getHomeHrefByRole(activeSession.role, activeSession)}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Lanjut ke Workspace →
            </Link>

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
              {activeSession.displayName ||
                activeSession.identifier ||
                activeSession.username}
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
                  required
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
                  required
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