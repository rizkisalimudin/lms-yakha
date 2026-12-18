"use client";

import { useCallback, useEffect, useState } from "react";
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

const TENDIK_STORE_KEY = TABLES.tendik || "tendik";

const INITIAL_TENDIK_FORM = {
  full_name: "",
  position: "Tenaga Administrasi Sekolah",
  nip_nuptk: "",
  phone: "",
  email: "",
  notes: "",
};

function makeTendikSlug(item) {
  const base =
    item?.slug || item?.full_name || item?.nip_nuptk || item?.id || "";
  return (
    String(base)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-") || "tendik"
  );
}

export default function TendikPage() {
  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [session, setSession] = useState(null);
  const [tendikList, setTendikList] = useState([]);
  const [form, setForm] = useState(INITIAL_TENDIK_FORM);
  const [searchQuery, setSearchQuery] = useState("");
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat data tenaga kependidikan..."
  );
  const [loading, setLoading] = useState(false);

  const loadTendikData = useCallback(async (showNotice = true) => {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const cfgRows = await syncPull(TABLES.schoolSettings, null, false);
      const cfg =
        cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) {
        setSchool({
          ...DEFAULT_SCHOOL_SETTINGS,
          theme_primary: "#0b2545",
          ...cfg,
        });
      }

      const localRows = getLocalRows(TENDIK_STORE_KEY);
      if (TABLES.tendik) {
        const remoteRows = await syncPull(TABLES.tendik, "created_at", false);
        setTendikList(remoteRows.length > 0 ? remoteRows : localRows);
      } else {
        setTendikList(localRows);
      }

      if (showNotice) {
        setStatusMessage(
          "Data tendik & staf tersinkron dengan Local Storage & antrean sinkronisasi."
        );
      }
    } catch (err) {
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }, []);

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
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
      setQueueCount(getQueue().length);
      void loadTendikData(true);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadTendikData]);

  async function handleCreateTendik(e) {
    e.preventDefault();
    if (!form.full_name.trim()) return;
    setLoading(true);
    try {
      const slug = makeTendikSlug({ full_name: form.full_name.trim() });
      const created = await syncCreate(TENDIK_STORE_KEY, {
        full_name: form.full_name.trim(),
        slug,
        position: form.position.trim() || "Tenaga Administrasi Sekolah",
        nip_nuptk: form.nip_nuptk.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        notes: form.notes.trim(),
      });
      setTendikList((prev) => [created, ...prev]);
      setForm(INITIAL_TENDIK_FORM);
      setStatusMessage(
        `Data tendik "${created.full_name}" berhasil disimpan & disinkronkan.`
      );
    } catch (err) {
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteTendik(id) {
    setLoading(true);
    try {
      await syncDelete(TENDIK_STORE_KEY, id);
      setTendikList((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage("Data tendik dihapus.");
    } catch (err) {
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
      setStatusMessage(err.message);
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
        `Antrean diproses: ${res.flushed} tersinkron, sisa ${res.remaining} antrean.`
      );
      await loadTendikData(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  const canManage =
    !session ||
    session.role === "admin" ||
    session.role === "tendik" ||
    session.role === "staff" ||
    session.role === "guru";

  const loggedInSlug =
    session?.slug ||
    (session?.role === "tendik" || session?.role === "staff"
      ? makeTendikSlug({
          full_name: session?.full_name || session?.name || session?.username,
        })
      : "");

  const q = searchQuery.trim().toLowerCase();
  const filtered = tendikList.filter((item) => {
    if (!q) return true;
    return [
      item.full_name,
      item.position,
      item.nip_nuptk,
      item.phone,
      item.email,
      item.notes,
    ]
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
            <Link href="/guru/direktori" className="hover:underline">
              Data Guru
            </Link>
            <span>/</span>
            <Link href="/siswa" className="hover:underline">
              Data Siswa
            </Link>
            <span>/</span>
            <Link href="/admin" className="hover:underline">
              Panel Admin
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            Data Tendik & Staf — {school.school_name}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Tenaga kependidikan dan staf administrasi beserta halaman pribadi
            masing-masing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {loggedInSlug && (
            <Link
              href={`/tendik/${loggedInSlug}`}
              className="rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-950"
            >
              Halaman Pribadi Saya →
            </Link>
          )}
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
            onClick={() => loadTendikData(true)}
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
            Tambah Data Tendik / Staf Baru
          </h2>
          <form
            onSubmit={handleCreateTendik}
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Nama Lengkap Tenaga Kependidikan / Staf"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              required
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Jabatan / Tugas (mis. TU, Operator, Admin Staf)"
              value={form.position}
              onChange={(e) => setForm({ ...form, position: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="NIP / NUPTK (opsional)"
              value={form.nip_nuptk}
              onChange={(e) => setForm({ ...form, nip_nuptk: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="No. HP / WhatsApp (opsional)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="email"
              placeholder="Email (opsional)"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Keterangan / Peran Admin (opsional)"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                + Simpan Data Tendik / Staf
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Tendik & Staf ({filtered.length})
          </h2>
          <input
            type="search"
            placeholder="Cari nama, jabatan, atau NIP/NUPTK..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:w-72 sm:text-sm"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const slug = makeTendikSlug(item);
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-full bg-amber-50 px-3 py-0.5 text-xs font-bold text-amber-900">
                      {item.position || "Tenaga Kependidikan"}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTendik(item.id)}
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    )}
                  </div>

                  <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                    <Link href={`/tendik/${slug}`} className="hover:underline">
                      {item.full_name}
                    </Link>
                  </h3>

                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    {item.nip_nuptk && (
                      <p>
                        NIP / NUPTK: <strong>{item.nip_nuptk}</strong>
                      </p>
                    )}
                    {item.phone && (
                      <p>
                        Kontak: <strong>{item.phone}</strong>
                      </p>
                    )}
                    {item.email && (
                      <p>
                        Email: <strong>{item.email}</strong>
                      </p>
                    )}
                    {item.notes && (
                      <p className="pt-1 text-slate-500">{item.notes}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <Link
                    href={`/tendik/${slug}`}
                    className="inline-flex items-center text-xs font-bold text-blue-900 hover:underline"
                  >
                    Buka Halaman Pribadi →
                  </Link>
                  <span className="text-[11px] text-slate-400">
                    /tendik/{slug}
                  </span>
                </div>
              </article>
            );
          })}

          {filtered.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada data tendik atau staf yang ditampilkan.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}