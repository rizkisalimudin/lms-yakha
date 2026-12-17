"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import { getLocalRows, syncPull } from "@/lib/syncStore";
import { authenticateRole, clearActiveSession, getActiveSession } from "@/lib/authSession";

const ROLES = [
  {
    id: "siswa",
    label: "Siswa",
    userLabel: "Username / NIS",
    placeholder: "Contoh: 2026001",
    hint: "Masuk menggunakan NIS dan password akun siswa.",
  },
  {
    id: "guru",
    label: "Guru",
    userLabel: "Username Gmail Guru",
    placeholder: "Contoh: guru.pjok@gmail.com",
    hint: "Gunakan alamat Gmail guru agar notifikasi pengumpulan tugas terhubung.",
  },
  {
    id: "admin",
    label: "Admin",
    userLabel: "Username Admin",
    placeholder: "Contoh: admin",
    hint: "Kelola tema/konsep, visi & quotes, data sekolah, informasi, dan impor siswa massal.",
  },
];

const META_PREFIXES = ["__YAKHA_META_V1__:", "YAKHA_META_V1__:"];
const DEFAULT_CONCEPT_LABEL = "Portal Belajar Digital Terpadu";
const DEFAULT_SCHOOL_NAME = "SMP YAKHA BANYURESMI";

function extractYakhaMeta(rawValue) {
  if (!rawValue || typeof rawValue !== "string") return null;

  const matchedPrefix = META_PREFIXES.find((prefix) => rawValue.startsWith(prefix));
  if (!matchedPrefix) return null;

  try {
    const parsed = JSON.parse(rawValue.slice(matchedPrefix.length));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function stripRawMetaIfAny(rawValue, fallback = "") {
  if (!rawValue || typeof rawValue !== "string") return fallback;
  const matchedPrefix = META_PREFIXES.find((prefix) => rawValue.includes(prefix));
  if (!matchedPrefix) return rawValue.trim() || fallback;
  const idx = rawValue.indexOf(matchedPrefix);
  const before = rawValue.slice(0, idx).trim();
  return before || fallback;
}

function resolveSchoolDisplay(rawSchool) {
  const merged = { ...DEFAULT_SCHOOL_SETTINGS, ...(rawSchool || {}) };

  const metaFromConcept = extractYakhaMeta(merged.concept_label);
  const metaFromVision = extractYakhaMeta(merged.vision);
  const metaFromName = extractYakhaMeta(merged.school_name);
  const meta = metaFromConcept || metaFromVision || metaFromName;

  const cleanConceptLabel = metaFromConcept
    ? metaFromConcept?.identity?.concept_label ||
      DEFAULT_SCHOOL_SETTINGS.concept_label ||
      DEFAULT_CONCEPT_LABEL
    : stripRawMetaIfAny(
        merged.concept_label,
        DEFAULT_SCHOOL_SETTINGS.concept_label || DEFAULT_CONCEPT_LABEL
      );

  const cleanSchoolName = metaFromName
    ? metaFromName?.identity?.school_name ||
      DEFAULT_SCHOOL_SETTINGS.school_name ||
      DEFAULT_SCHOOL_NAME
    : stripRawMetaIfAny(
        merged.school_name,
        DEFAULT_SCHOOL_SETTINGS.school_name || DEFAULT_SCHOOL_NAME
      );

  return {
    ...merged,
    school_name: cleanSchoolName,
    concept_label: cleanConceptLabel,
    meta,
  };
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const timeoutReason = searchParams?.get("reason") === "timeout";

  const [role, setRole] = useState("siswa");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [school, setSchool] = useState(() => resolveSchoolDisplay(DEFAULT_SCHOOL_SETTINGS));
  const [activeUser, setActiveUser] = useState(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveUser(getActiveSession({ touchActivity: false }));
    if (timeoutReason) {
      setStatusMessage(
        "Sesi telah berakhir karena tidak dibuka selama 10 menit. Silakan masukkan username dan password ulang."
      );
    }

    const cached = getLocalRows(TABLES.schoolSettings);
    const found = cached.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cached[0];
    if (found) setSchool(resolveSchoolDisplay(found));

    syncPull(TABLES.schoolSettings, null, false)
      .then((rows) => {
        const s = rows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || rows[0];
        if (s) setSchool(resolveSchoolDisplay(s));
      })
      .catch(() => {});
  }, [timeoutReason]);

  const currentRoleMeta = ROLES.find((r) => r.id === role) || ROLES[0];

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setStatusMessage("");
    try {
      const session = await authenticateRole({ role, username, password });
      setActiveUser(session);
      if (session.role === "admin") {
        router.push("/admin");
      } else if (session.role === "guru") {
        router.push(session.slug ? `/guru/${session.slug}` : "/guru");
      } else {
        router.push(session.nis ? `/siswa/${encodeURIComponent(session.nis)}` : "/siswa");
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    clearActiveSession();
    setActiveUser(null);
    setStatusMessage("Sesi login telah keluar.");
  }

  const primaryColor = school.theme_primary || "#0b2545";
  const accentColor = school.theme_accent || "#16a34a";

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <span
            className="max-w-[75%] truncate rounded-full px-3 py-1 text-xs font-semibold text-white"
            style={{ backgroundColor: accentColor }}
            title={school.concept_label}
          >
            {school.concept_label}
          </span>
          <Link href="/" className="shrink-0 text-xs font-medium text-slate-600 hover:underline">
            Beranda →
          </Link>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          Masuk {school.school_name}
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Jika tidak dibuka selama 10 menit, Anda perlu login ulang demi keamanan akun.
        </p>

        {activeUser && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
            <div>
              Aktif sebagai <strong>{activeUser.displayName}</strong> ({activeUser.role.toUpperCase()})
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md bg-white px-2.5 py-1 font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
            >
              Keluar
            </button>
          </div>
        )}

        <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
          {ROLES.map((item) => {
            const active = role === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRole(item.id);
                  setStatusMessage("");
                }}
                className={`rounded-lg py-2 text-xs font-bold transition sm:text-sm ${
                  active ? "text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
                style={active ? { backgroundColor: primaryColor } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {currentRoleMeta.hint}
        </p>

        <form onSubmit={handleLogin} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {currentRoleMeta.userLabel}
            </label>
            <input
              type={role === "guru" ? "email" : "text"}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={currentRoleMeta.placeholder}
              required
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              required
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900"
            />
          </div>

          {statusMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {statusMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl py-2.5 text-sm font-bold text-white transition hover:opacity-95 disabled:opacity-50"
            style={{ backgroundColor: accentColor }}
          >
            {loading ? "Memverifikasi..." : `Masuk sebagai ${currentRoleMeta.label}`}
          </button>
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Memuat login...</div>}>
      <LoginContent />
    </Suspense>
  );
}