"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_SCHOOL_SETTINGS,
  slugify,
  TABLES,
} from "@/lib/lmsSchema";
import {
  getLocalRows,
  getQueue,
  syncCreate,
  syncDelete,
  syncFlushQueue,
  syncPull,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";

const INITIAL_TEACHER_FORM = {
  full_name: "",
  nip: "",
  subject: "",
  email: "",
  password: "",
};

export default function GuruDirectoryPage() {
  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [session, setSession] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [form, setForm] = useState(INITIAL_TEACHER_FORM);
  const [searchQuery, setSearchQuery] = useState("");
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat direktori guru..."
  );
  const [loading, setLoading] = useState(false);

  async function loadGuruDirectory(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, tchRows, asgRows] = await Promise.all([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.teachers, "created_at", false),
        syncPull(TABLES.assignments, "created_at", false),
      ]);

      const cfg =
        cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) {
        setSchool({
          ...DEFAULT_SCHOOL_SETTINGS,
          theme_primary: "#0b2545",
          ...cfg,
        });
      }

      setTeachers(tchRows);
      setAssignments(asgRows);

      if (showNotice) {
        setStatusMessage(
          "Direktori guru tersinkron dengan Supabase & Local Storage."
        );
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  useEffect(() => {
    setSession(getActiveSession({ touchActivity: true }));
    const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
      (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
    );
    if (cachedCfg) {
      setSchool({
        ...DEFAULT_SCHOOL_SETTINGS,
        theme_primary: "#0b2545",
        ...cachedCfg,
      });
    }
    setTeachers(getLocalRows(TABLES.teachers));
    setAssignments(getLocalRows(TABLES.assignments));
    setQueueCount(getQueue().length);
    loadGuruDirectory(true);
  }, []);

  async function handleCreateTeacher(e) {
    e.preventDefault();
    if (!form.full_name.trim()) return;
    setLoading(true);
    try {
      const baseSlug = slugify(form.full_name.trim()) || `guru-${Date.now()}`;
      const created = await syncCreate(TABLES.teachers, {
        full_name: form.full_name.trim(),
        nip: form.nip.trim(),
        subject: form.subject.trim() || "Mata Pelajaran",
        slug: baseSlug,
        email: form.email.trim(),
        password: form.password.trim() || "guru123",
      });
      setTeachers((prev) => [created, ...prev]);
      setForm(INITIAL_TEACHER_FORM);
      setStatusMessage(
        `Akun/profil guru "${created.full_name}" berhasil ditambahkan & disinkronkan.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setTeachers(getLocalRows(TABLES.teachers));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteTeacher(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.teachers, id);
      setTeachers((prev) => prev.filter((t) => t.id !== id));
      setStatusMessage("Data guru dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setTeachers(getLocalRows(TABLES.teachers));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleFlushQueue() {
    setLoading(true);
    try {
      const res = await syncFlushQueue();
      setQueueCount(res.remaining);
      setStatusMessage(
        `Antrean diproses: ${res.flushed} tersinkron ke Supabase, sisa ${res.remaining} antrean.`
      );
      await loadGuruDirectory(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  const canManage = !session || session.role === "admin";
  const q = searchQuery.trim().toLowerCase();
  const filteredTeachers = teachers.filter((t) => {
    if (!q) return true;
    return [t.full_name, t.subject, t.nip, t.email]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
            <span>/</span>
            <Link href="/ruang-belajar" className="hover:underline">
              Ruang Pembelajaran
            </Link>
            <span>/</span>
            <Link href="/literasi" className="hover:underline">
              Kumpulan Literasi
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            Ruang & Direktori Guru — {school.school_name}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Pilih profil guru untuk masuk ke ruang materi, penilaian tugas, rekap nilai, dan absensi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {queueCount > 0 && (
            <button
              type="button"
              onClick={handleFlushQueue}
              disabled={loading}
              className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              Kirim Ulang Antrean ({queueCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => loadGuruDirectory(true)}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Sync Ulang
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
        <strong>Status:</strong> {statusMessage}
      </div>

      {canManage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">
            Tambah Guru / Akun Pengajar Baru
          </h2>
          <form
            onSubmit={handleCreateTeacher}
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <input
              type="text"
              placeholder="Nama Lengkap & Gelar"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              required
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm lg:col-span-2"
            />
            <input
              type="text"
              placeholder="Mata Pelajaran"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="email"
              placeholder="Gmail Guru (notifikasi)"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="password"
              placeholder="Password (default: guru123)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="NIP / NUPTK (opsional)"
              value={form.nip}
              onChange={(e) => setForm({ ...form, nip: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm sm:col-span-2"
            />
            <div className="sm:col-span-2 lg:col-span-3 flex items-center">
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                + Tambah Guru
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Guru Pengajar ({filteredTeachers.length})
          </h2>
          <input
            type="search"
            placeholder="Cari nama guru, mapel, atau Gmail..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:w-72 sm:text-sm"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredTeachers.map((tch) => {
            const teacherSlug = tch.slug || slugify(tch.full_name) || tch.id;
            const totalMateri = assignments.filter(
              (a) => a.teacher_id === tch.id
            ).length;

            return (
              <article
                key={tch.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-full bg-blue-50 px-3 py-0.5 text-xs font-bold text-blue-900">
                      {tch.subject || "Mata Pelajaran"}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTeacher(tch.id)}
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    )}
                  </div>

                  <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                    {tch.full_name}
                  </h3>
                  {tch.nip && (
                    <p className="mt-0.5 text-xs text-slate-500">NIP: {tch.nip}</p>
                  )}
                  {tch.email && (
                    <p className="mt-0.5 text-xs text-slate-600 break-all">
                      Gmail: {tch.email}
                    </p>
                  )}
                  <p className="mt-2 text-xs font-semibold text-emerald-700">
                    Materi / Tugas Diunggah: {totalMateri}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <Link
                    href={`/guru/${encodeURIComponent(teacherSlug)}`}
                    className="inline-block rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Buka Ruang Guru →
                  </Link>
                </div>
              </article>
            );
          })}

          {filteredTeachers.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada data guru yang ditampilkan.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}