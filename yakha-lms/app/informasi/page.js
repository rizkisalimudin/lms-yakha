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
  syncUpdate,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";

const INITIAL_FORM = {
  title: "",
  category: "Informasi",
  body: "",
  is_pinned: false,
};

export default function InformasiPage() {
  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);
  const [announcements, setAnnouncements] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);
  const [editingId, setEditingId] = useState(null);
  const [session, setSession] = useState(null);
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Memuat halaman informasi...");
  const [loading, setLoading] = useState(false);

  async function loadInformasi(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, infoRows] = await Promise.all([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.announcements, "created_at", false),
      ]);

      const cfg = cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });

      setAnnouncements(infoRows);
      if (showNotice) {
        setStatusMessage("Halaman informasi tersinkron dengan Supabase & Local Storage.");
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
          setSession(getActiveSession());
          const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
            (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
          );
          if (cachedCfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cachedCfg });
          setAnnouncements(getLocalRows(TABLES.announcements));
          setQueueCount(getQueue().length);
          loadInformasi(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    setLoading(true);

    const payload = {
      title: form.title.trim(),
      category: form.category.trim() || "Informasi",
      body: form.body.trim(),
      is_pinned: Boolean(form.is_pinned),
    };

    try {
      if (editingId) {
        const updated = await syncUpdate(TABLES.announcements, editingId, payload);
        setAnnouncements((prev) => prev.map((item) => (item.id === editingId ? updated : item)));
        setEditingId(null);
        setStatusMessage("Informasi berhasil diperbarui ke Supabase & Local Storage.");
      } else {
        const created = await syncCreate(TABLES.announcements, payload);
        setAnnouncements((prev) => [created, ...prev]);
        setStatusMessage("Informasi baru berhasil diterbitkan ke Supabase & Local Storage.");
      }
      setForm(INITIAL_FORM);
    } catch (err) {
      setStatusMessage(err.message);
      setAnnouncements(getLocalRows(TABLES.announcements));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  function handleEdit(item) {
    setEditingId(item.id);
    setForm({
      title: item.title || "",
      category: item.category || "Informasi",
      body: item.body || "",
      is_pinned: Boolean(item.is_pinned),
    });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function handleCancelEdit() {
    setEditingId(null);
    setForm(INITIAL_FORM);
  }

  async function handleDelete(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.announcements, id);
      setAnnouncements((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) {
        setEditingId(null);
        setForm(INITIAL_FORM);
      }
      setStatusMessage("Informasi dihapus dari Supabase & Local Storage.");
    } catch (err) {
      setStatusMessage(err.message);
      setAnnouncements(getLocalRows(TABLES.announcements));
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
      await loadInformasi(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  const sortedAnnouncements = [...announcements].sort((a, b) => {
    if (Boolean(a.is_pinned) === Boolean(b.is_pinned)) return 0;
    return a.is_pinned ? -1 : 1;
  });

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
            <span>/</span>
            <Link href="/profil-sekolah" className="hover:underline">
              Profil & Program Sekolah
            </Link>
            <span>/</span>
            <Link href="/admin" className="hover:underline">
              Admin
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Informasi Sekolah — {school.school_name}
          </h1>
          {session && (
            <p className="text-xs text-slate-500">
              Masuk sebagai: <strong>{session.displayName}</strong> ({session.role})
            </p>
          )}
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
            onClick={() => loadInformasi(true)}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Sync Ulang
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
        <strong>Status:</strong> {statusMessage}
      </div>

      {/* FORM TAMBAH / EDIT INFORMASI OLEH ADMIN */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            {editingId ? "Edit Informasi / Pengumuman" : "Tambah Informasi Baru (Panel Admin)"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Judul Informasi / Pengumuman"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />

          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="Informasi">Informasi Umum</option>
            <option value="Akademik">Akademik</option>
            <option value="Kesiswaan">Kesiswaan</option>
            <option value="Agenda">Agenda Sekolah</option>
          </select>

          <textarea
            rows={3}
            placeholder="Tulis isi informasi lengkap untuk warga sekolah..."
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-3"
          />

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              checked={form.is_pinned}
              onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>Sematkan di bagian paling atas (Penting)</span>
          </label>

          <div className="flex sm:justify-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
            >
              {editingId ? "Simpan Perubahan" : "+ Publikasikan Informasi"}
            </button>
          </div>
        </form>
      </section>

      {/* DAFTAR INFORMASI TERBIT */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Daftar Informasi ({sortedAnnouncements.length})
        </h2>

        <div className="grid gap-4">
          {sortedAnnouncements.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                    {item.category || "Informasi"}
                  </span>
                  {item.is_pinned && (
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                      Disematkan
                    </span>
                  )}
                  <span className="text-xs text-slate-400">
                    {item.created_at
                      ? new Date(item.created_at).toLocaleString("id-ID")
                      : ""}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => handleEdit(item)}
                    className="text-slate-700 hover:text-emerald-700 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="text-rose-600 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              </div>

              <h3 className="mt-2.5 text-lg font-bold text-slate-900">{item.title}</h3>
              <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {item.body}
              </p>
            </article>
          ))}

          {sortedAnnouncements.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-400">
              Belum ada informasi yang diterbitkan. Gunakan formulir di atas untuk menambahkan.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}