"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import {
  getLocalRows,
  getQueue,
  syncCreate,
  syncDelete,
  syncFlushQueue,
  syncPull,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";

const INITIAL_PROGRAM_FORM = {
  title: "",
  category: "Program Unggulan",
  target_group: "Seluruh Warga Sekolah",
  description: "",
};

export default function ProgramSekolahPage() {
  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [session, setSession] = useState(null);
  const [programs, setPrograms] = useState([]);
  const [form, setForm] = useState(INITIAL_PROGRAM_FORM);
  const [searchQuery, setSearchQuery] = useState("");
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat program sekolah..."
  );
  const [loading, setLoading] = useState(false);

  async function loadPrograms(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, progRows] = await Promise.all([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.schoolPrograms, "created_at", false),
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
      setPrograms(progRows);
      if (showNotice) {
        setStatusMessage(
          "Program sekolah tersinkron dengan Supabase & Local Storage."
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
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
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
          setPrograms(getLocalRows(TABLES.schoolPrograms));
          setQueueCount(getQueue().length);
          loadPrograms(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  async function handleCreateProgram(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.schoolPrograms, {
        title: form.title.trim(),
        category: form.category.trim() || "Program Sekolah",
        target_group: form.target_group.trim() || "Seluruh Siswa",
        description: form.description.trim(),
      });
      setPrograms((prev) => [created, ...prev]);
      setForm(INITIAL_PROGRAM_FORM);
      setStatusMessage(
        `Program "${created.title}" berhasil ditambahkan & disinkronkan.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setPrograms(getLocalRows(TABLES.schoolPrograms));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteProgram(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.schoolPrograms, id);
      setPrograms((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage("Program sekolah dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setPrograms(getLocalRows(TABLES.schoolPrograms));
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
      await loadPrograms(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  const canManage =
    !session || session.role === "admin" || session.role === "guru";
  const q = searchQuery.trim().toLowerCase();
  const filtered = programs.filter((item) => {
    if (!q) return true;
    return [item.title, item.category, item.target_group, item.description]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="text-xs font-semibold text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            Program Sekolah — {school.school_name}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Program unggulan, pembiasaan karakter, dan agenda satuan pendidikan.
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
            onClick={() => loadPrograms(true)}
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
            Tambah Program Sekolah Baru
          </h2>
          <form
            onSubmit={handleCreateProgram}
            className="mt-4 grid gap-3 sm:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Nama Program Sekolah"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Kategori (mis. Program Unggulan, Literasi, Karakter)"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Sasaran (mis. Kelas 7, 8, 9 / Seluruh Siswa)"
              value={form.target_group}
              onChange={(e) =>
                setForm({ ...form, target_group: e.target.value })
              }
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <textarea
              rows={2}
              placeholder="Uraian program, tujuan, atau jadwal pelaksanaan..."
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm sm:col-span-3"
            />
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                + Simpan Program Sekolah
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Program Sekolah ({filtered.length})
          </h2>
          <input
            type="search"
            placeholder="Cari program atau kategori..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:w-72 sm:text-sm"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-blue-50 px-3 py-0.5 text-xs font-bold text-blue-900">
                    {item.category || "Program Sekolah"}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProgram(item.id)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                  {item.title}
                </h3>
                {item.target_group && (
                  <p className="mt-1 text-xs font-semibold text-emerald-700">
                    Sasaran: {item.target_group}
                  </p>
                )}
                {item.description && (
                  <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
                    {item.description}
                  </p>
                )}
              </div>
            </article>
          ))}

          {filtered.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada program sekolah yang ditampilkan.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}