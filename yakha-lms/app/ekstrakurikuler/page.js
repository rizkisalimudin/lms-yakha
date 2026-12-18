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

const INITIAL_EKSKUL_FORM = {
  name: "",
  coach_name: "",
  schedule: "",
  description: "",
};

export default function EkstrakurikulerPage() {
  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [session, setSession] = useState(null);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(INITIAL_EKSKUL_FORM);
  const [searchQuery, setSearchQuery] = useState("");
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat data ekstrakurikuler..."
  );
  const [loading, setLoading] = useState(false);

  async function loadEkskul(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, ekskulRows] = await Promise.all([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.extracurriculars, "created_at", false),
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
      setItems(ekskulRows);
      if (showNotice) {
        setStatusMessage(
          "Data ekstrakurikuler tersinkron dengan Supabase & Local Storage."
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
          setItems(getLocalRows(TABLES.extracurriculars));
          setQueueCount(getQueue().length);
          loadEkskul(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  async function handleCreateEkskul(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.extracurriculars, {
        name: form.name.trim(),
        coach_name: form.coach_name.trim(),
        schedule: form.schedule.trim(),
        description: form.description.trim(),
      });
      setItems((prev) => [created, ...prev]);
      setForm(INITIAL_EKSKUL_FORM);
      setStatusMessage(
        `Ekstrakurikuler "${created.name}" berhasil ditambahkan & disinkronkan.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setItems(getLocalRows(TABLES.extracurriculars));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteEkskul(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.extracurriculars, id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage("Data ekstrakurikuler dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setItems(getLocalRows(TABLES.extracurriculars));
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
      await loadEkskul(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  const canManage = !session || session.role === "admin" || session.role === "guru";
  const q = searchQuery.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (!q) return true;
    return [item.name, item.coach_name, item.schedule, item.description]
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
            <Link href="/program-sekolah" className="hover:underline">
              Program Sekolah
            </Link>
            <span>/</span>
            <Link href="/profil-sekolah" className="hover:underline">
              Profil Sekolah
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            Ekstrakurikuler — {school.school_name}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Kegiatan pengembangan minat, bakat, pembinaan olahraga, dan karakter siswa.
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
            onClick={() => loadEkskul(true)}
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
            Tambah Ekstrakurikuler Baru
          </h2>
          <form
            onSubmit={handleCreateEkskul}
            className="mt-4 grid gap-3 sm:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Nama Ekstrakurikuler (mis. Futsal, Pramuka, Voli)"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Pembina / Pelatih"
              value={form.coach_name}
              onChange={(e) => setForm({ ...form, coach_name: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Jadwal Latihan (mis. Rabu & Sabtu, 15.00 WIB)"
              value={form.schedule}
              onChange={(e) => setForm({ ...form, schedule: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <textarea
              rows={2}
              placeholder="Deskripsi kegiatan, target latihan, atau syarat keikutsertaan..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm sm:col-span-3"
            />
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                + Simpan Ekstrakurikuler
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Ekstrakurikuler ({filtered.length})
          </h2>
          <input
            type="search"
            placeholder="Cari ekstrakurikuler atau pembina..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:w-72 sm:text-sm"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-bold text-slate-900">{item.name}</h3>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDeleteEkskul(item.id)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                {item.coach_name && (
                  <p className="mt-1 text-xs font-semibold text-blue-900">
                    Pembina: {item.coach_name}
                  </p>
                )}
                {item.schedule && (
                  <p className="mt-1 text-xs text-emerald-700 font-medium">
                    Jadwal: {item.schedule}
                  </p>
                )}
                {item.description && (
                  <p className="mt-2.5 whitespace-pre-line text-sm text-slate-600">
                    {item.description}
                  </p>
                )}
              </div>
            </article>
          ))}

          {filtered.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada data ekstrakurikuler yang ditampilkan.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}