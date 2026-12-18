"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  getStudentProfileHref,
  getStudentWorkspaceHref,
} from "@/lib/studentIdentity";
import SyncStatusBanner from "@/components/SyncStatusBanner";

export default function SiswaIndexPage() {
  const router = useRouter();

  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [directCode, setDirectCode] = useState("");

  const [queueItems, setQueueItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState("Memuat daftar kelas...");
  const [loading, setLoading] = useState(false);

  const loadSiswaIndex = useCallback(async (showNotice = true) => {
    setLoading(true);
    setQueueItems(getQueue());
    const errors = [];

    try {
      const [cfgRes, clsRes, stdRes, asgRes] = await Promise.allSettled([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.classes, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
        syncPull(TABLES.assignments, "created_at", false),
      ]);

      if (cfgRes.status === "fulfilled") {
        const cfgRows = cfgRes.value || [];
        const cfg =
          cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
        if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });
      } else {
        errors.push(cfgRes.reason?.message || "Gagal memuat pengaturan sekolah");
      }

      if (clsRes.status === "fulfilled") {
        setClasses(clsRes.value || []);
      } else {
        errors.push(clsRes.reason?.message || "Gagal memuat kelas");
      }

      if (stdRes.status === "fulfilled") {
        setStudents(stdRes.value || []);
      } else {
        errors.push(stdRes.reason?.message || "Gagal memuat siswa");
      }

      if (asgRes.status === "fulfilled") {
        setAssignments(asgRes.value || []);
      } else {
        errors.push(asgRes.reason?.message || "Gagal memuat tugas");
      }

      if (showNotice) {
        setStatusMessage(
          errors.length === 0
            ? "Daftar kelas tersinkron dengan Supabase & Local Storage."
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
      const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cachedCfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cachedCfg });

      setClasses(getLocalRows(TABLES.classes));
      setStudents(getLocalRows(TABLES.students));
      setAssignments(getLocalRows(TABLES.assignments));
      setQueueItems(getQueue());
      void loadSiswaIndex(true);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadSiswaIndex]);

  function countStudentsInClass(classId) {
    return students.filter(
      (s) => String(s.class_id || "") === String(classId)
    ).length;
  }

  function countAssignmentsInClass(classId) {
    return assignments.filter(
      (a) => !a.class_id || String(a.class_id) === String(classId)
    ).length;
  }

  const matchedStudents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return [];
    return students
      .filter((s) => {
        const nama = getStudentDisplayName(s, "").toLowerCase();
        const nis = String(s.nis || "").toLowerCase();
        const clsName =
          classes.find((c) => String(c.id) === String(s.class_id))?.name ||
          "";
        return (
          nama.includes(q) ||
          nis.includes(q) ||
          String(clsName).toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [students, classes, searchQuery]);

  function handleDirectOpen(e) {
    e.preventDefault();
    const clean = directCode.trim();
    if (!clean) return;
    const found = findStudentByIdentifier(students, clean);
    if (found) {
      router.push(getStudentWorkspaceHref(found));
      return;
    }
    router.push(`/siswa/${encodeURIComponent(clean)}`);
  }

  async function handleFlushQueue() {
    setLoading(true);
    try {
      const res = await syncFlushQueue();
      setQueueItems(getQueue());
      setStatusMessage(
        `Antrean diproses: ${res.flushed} tersinkron ke Supabase, sisa ${res.remaining} antrean.`
      );
      await loadSiswaIndex(false);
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
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
            <span>/</span>
            <Link href="/login" className="hover:underline">
              Login
            </Link>
            <span>/</span>
            <Link href="/guru" className="hover:underline">
              Ruang Guru
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Portal Siswa — {school.school_name}
          </h1>
        </div>
      </div>

      <SyncStatusBanner
        statusMessage={statusMessage}
        queueItems={queueItems}
        loading={loading}
        onSyncNow={() => loadSiswaIndex(true)}
        onFlushQueue={handleFlushQueue}
        onClearQueue={handleClearQueue}
      />

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-bold text-slate-800">
            Cari Nama Siswa, NIS, atau Kelas
          </label>
          <input
            type="text"
            placeholder="Ketik nama siswa atau NIS..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <form onSubmit={handleDirectOpen} className="flex flex-col justify-end">
          <label className="block text-xs font-bold text-slate-800">
            Buka Langsung Halaman Siswa (NIS / ID)
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              type="text"
              placeholder="Contoh: 2026001 atau ID siswa..."
              value={directCode}
              onChange={(e) => setDirectCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
            <button
              type="submit"
              className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Buka
            </button>
          </div>
        </form>

        {searchQuery.trim() && (
          <div className="border-t border-slate-100 pt-3 sm:col-span-2">
            <p className="text-xs font-semibold text-slate-600">
              Hasil pencarian siswa ({matchedStudents.length}):
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {matchedStudents.map((std) => {
                const clsName =
                  classes.find((c) => String(c.id) === String(std.class_id))
                    ?.name || "-";
                return (
                  <div
                    key={std.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {getStudentDisplayName(std)}
                      </p>
                      <p className="text-slate-500">
                        NIS: {std.nis || "-"} • Kelas {clsName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 font-semibold">
                      <Link
                        href={getStudentProfileHref(std)}
                        className="text-slate-600 hover:underline"
                      >
                        Profil
                      </Link>
                      <Link
                        href={getStudentWorkspaceHref(std)}
                        className="rounded bg-emerald-600 px-2.5 py-1 text-white hover:bg-emerald-700"
                      >
                        Masuk
                      </Link>
                    </div>
                  </div>
                );
              })}
              {matchedStudents.length === 0 && (
                <p className="col-span-full text-xs text-slate-400">
                  Tidak ada siswa yang cocok dengan kata kunci tersebut.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((cls) => (
          <Link
            key={cls.id}
            href={`/siswa/kelas/${cls.id}`}
            className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-emerald-500"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Tingkat {cls.grade_level} • {cls.academic_year}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Kelas {cls.name}
            </h2>
            <p className="mt-3 text-xs text-slate-600">
              {countStudentsInClass(cls.id)} Siswa •{" "}
              {countAssignmentsInClass(cls.id)} Tugas
            </p>
            <p className="mt-4 text-sm font-medium text-emerald-700">
              Masuk Kelas →
            </p>
          </Link>
        ))}

        {classes.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada data kelas. Tambahkan kelas terlebih dahulu di{" "}
            <Link
              href="/admin"
              className="font-medium text-emerald-700 hover:underline"
            >
              Portal Admin
            </Link>
            .
          </div>
        )}
      </section>
    </main>
  );
}