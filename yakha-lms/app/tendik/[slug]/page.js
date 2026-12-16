"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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

const TENDIK_STORE_KEY = TABLES.tendik || "tendik";
const TENDIK_TASKS_KEY = TABLES.tendikTasks || `${TENDIK_STORE_KEY}_tasks`;

function makeSlug(text = "") {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function resolveTendikSlug(item) {
  if (!item) return "";
  return (
    item.slug ||
    makeSlug(item.full_name || item.name || item.nip_nuptk || item.id || "")
  );
}

const INITIAL_TASK_FORM = {
  title: "",
  schedule_date: "",
  status: "Proses",
  detail: "",
};

function TendikDetailContent() {
  const params = useParams();
  const rawSlug = decodeURIComponent(String(params?.slug || ""));
  const normalizedSlug = makeSlug(rawSlug) || rawSlug.toLowerCase();

  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [session, setSession] = useState(null);
  const [tendik, setTendik] = useState(null);
  const [allTendik, setAllTendik] = useState([]);
  const [form, setForm] = useState({
    full_name: rawSlug.replace(/-/g, " "),
    position: "Tenaga Administrasi Sekolah",
    nip_nuptk: "",
    phone: "",
    email: "",
    notes: "",
  });
  const [tasks, setTasks] = useState([]);
  const [taskForm, setTaskForm] = useState(INITIAL_TASK_FORM);
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat halaman pribadi tendik..."
  );
  const [loading, setLoading] = useState(false);

  function applyTendikList(rows) {
    setAllTendik(rows);
    const found = rows.find((item) => {
      const itemSlug = resolveTendikSlug(item);
      const idMatch =
        String(item.id || "").toLowerCase() === rawSlug.toLowerCase();
      const nipMatch =
        String(item.nip_nuptk || "").toLowerCase() === rawSlug.toLowerCase();
      return itemSlug === normalizedSlug || idMatch || nipMatch;
    });

    if (found) {
      setTendik(found);
      setForm({
        full_name: found.full_name || "",
        position: found.position || "Tenaga Administrasi Sekolah",
        nip_nuptk: found.nip_nuptk || "",
        phone: found.phone || "",
        email: found.email || "",
        notes: found.notes || "",
      });
    } else {
      setTendik(null);
    }
  }

  function filterTasksBySlug(rows, targetSlug) {
    return (rows || []).filter((t) => (t.tendik_slug || "") === targetSlug);
  }

  async function pullTasksSafe(targetSlug) {
    const localTasks = filterTasksBySlug(
      getLocalRows(TENDIK_TASKS_KEY),
      targetSlug
    );
    if (!TABLES.tendikTasks) return localTasks;
    try {
      const remoteTasks = await syncPull(
        TABLES.tendikTasks,
        "created_at",
        false
      );
      const filteredRemote = filterTasksBySlug(remoteTasks, targetSlug);
      return filteredRemote.length > 0 ? filteredRemote : localTasks;
    } catch {
      return localTasks;
    }
  }

  async function loadPageData(showNotice = true) {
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
      let rows = localRows;
      if (TABLES.tendik) {
        const remoteRows = await syncPull(TABLES.tendik, "created_at", false);
        rows = remoteRows.length > 0 ? remoteRows : localRows;
      }
      applyTendikList(rows);

      const loadedTasks = await pullTasksSafe(normalizedSlug);
      setTasks(loadedTasks);

      if (showNotice) {
        setStatusMessage("Data halaman tendik & tugas staf tersinkron.");
      }
    } catch (err) {
      applyTendikList(getLocalRows(TENDIK_STORE_KEY));
      setTasks(
        filterTasksBySlug(getLocalRows(TENDIK_TASKS_KEY), normalizedSlug)
      );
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
    applyTendikList(getLocalRows(TENDIK_STORE_KEY));
    setTasks(filterTasksBySlug(getLocalRows(TENDIK_TASKS_KEY), normalizedSlug));
    setQueueCount(getQueue().length);
    loadPageData(true);
  }, [rawSlug]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (!form.full_name.trim()) return;
    setLoading(true);

    const activeSlug =
      tendik?.slug || normalizedSlug || makeSlug(form.full_name);
    const payload = {
      full_name: form.full_name.trim(),
      slug: activeSlug,
      position: form.position.trim() || "Tenaga Administrasi Sekolah",
      nip_nuptk: form.nip_nuptk.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      notes: form.notes.trim(),
    };

    try {
      if (tendik?.id) {
        const updated = await syncUpdate(TENDIK_STORE_KEY, tendik.id, payload);
        setTendik(updated);
        setStatusMessage(
          `Profil tendik "${updated.full_name}" berhasil diperbarui.`
        );
      } else {
        const created = await syncCreate(TENDIK_STORE_KEY, payload);
        setTendik(created);
        setStatusMessage(
          `Profil tendik "${created.full_name}" berhasil dibuat & disinkronkan.`
        );
      }
      await loadPageData(false);
    } catch (err) {
      setStatusMessage(err.message);
      applyTendikList(getLocalRows(TENDIK_STORE_KEY));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleAddTask(e) {
    e.preventDefault();
    if (!taskForm.title.trim()) return;
    setLoading(true);
    try {
      const targetSlug = tendik ? resolveTendikSlug(tendik) : normalizedSlug;
      const createdTask = await syncCreate(TENDIK_TASKS_KEY, {
        tendik_slug: targetSlug,
        tendik_name: tendik?.full_name || form.full_name.trim() || targetSlug,
        title: taskForm.title.trim(),
        schedule_date: taskForm.schedule_date.trim(),
        status: taskForm.status,
        detail: taskForm.detail.trim(),
      });
      setTasks((prev) => [createdTask, ...prev]);
      setTaskForm(INITIAL_TASK_FORM);
      setStatusMessage(
        `Catatan tugas/agenda "${createdTask.title}" berhasil disimpan.`
      );
    } catch (err) {
      setTasks(
        filterTasksBySlug(getLocalRows(TENDIK_TASKS_KEY), normalizedSlug)
      );
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleToggleTaskStatus(task) {
    setLoading(true);
    const nextStatus = task.status === "Selesai" ? "Proses" : "Selesai";
    try {
      const updated = await syncUpdate(TENDIK_TASKS_KEY, task.id, {
        status: nextStatus,
      });
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? updated : item))
      );
      setStatusMessage(
        `Status tugas "${task.title}" diubah menjadi ${nextStatus}.`
      );
    } catch (err) {
      setTasks(
        filterTasksBySlug(getLocalRows(TENDIK_TASKS_KEY), normalizedSlug)
      );
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteTask(taskId) {
    setLoading(true);
    try {
      await syncDelete(TENDIK_TASKS_KEY, taskId);
      setTasks((prev) => prev.filter((item) => item.id !== taskId));
      setStatusMessage("Catatan tugas/agenda dihapus.");
    } catch (err) {
      setTasks(
        filterTasksBySlug(getLocalRows(TENDIK_TASKS_KEY), normalizedSlug)
      );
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
      await loadPageData(false);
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

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
            <span>/</span>
            <Link href="/tendik" className="hover:underline">
              Daftar Tendik
            </Link>
            <span>/</span>
            <Link href="/admin" className="hover:underline">
              Panel Admin
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            {tendik ? tendik.full_name : form.full_name || "Halaman Tendik"}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Halaman Pribadi Tenaga Kependidikan / Staf — {school.school_name}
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
          <Link
            href="/admin"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            Buka Admin
          </Link>
          <button
            type="button"
            onClick={() => loadPageData(true)}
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
            {tendik?.position || form.position || "Tenaga Kependidikan"}
          </span>
          <span className="text-xs text-slate-500">
            URL Pribadi:{" "}
            <code>
              /tendik/{tendik ? resolveTendikSlug(tendik) : normalizedSlug}
            </code>
          </span>
        </div>

        <div className="mt-4 grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
          <div>
            <span className="text-xs font-semibold text-slate-500">
              NIP / NUPTK
            </span>
            <p className="font-semibold text-slate-900">
              {tendik?.nip_nuptk || "-"}
            </p>
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">
              No. HP / WhatsApp
            </span>
            <p className="font-semibold text-slate-900">
              {tendik?.phone || "-"}
            </p>
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">Email</span>
            <p className="font-semibold text-slate-900">
              {tendik?.email || "-"}
            </p>
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">
              Peran & Keterangan Tugas
            </span>
            <p className="font-semibold text-slate-900">
              {tendik?.notes || "-"}
            </p>
          </div>
        </div>
      </section>

      {canManage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">
            {tendik
              ? "Perbarui Profil & Tugas Tendik / Staf"
              : "Daftarkan Profil Tendik / Staf di Halaman Ini"}
          </h2>
          <form
            onSubmit={handleSaveProfile}
            className="mt-4 grid gap-3 sm:grid-cols-2"
          >
            <input
              type="text"
              placeholder="Nama Lengkap"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              required
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Jabatan / Tugas (mis. TU, Operator, Admin Sekolah)"
              value={form.position}
              onChange={(e) => setForm({ ...form, position: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="NIP / NUPTK"
              value={form.nip_nuptk}
              onChange={(e) => setForm({ ...form, nip_nuptk: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="No. HP / WhatsApp"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="email"
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Keterangan / Uraian Tugas Admin & Staf"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {tendik ? "Simpan Perubahan" : "Simpan Profil Tendik"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            Catatan Tugas & Agenda Staf / Admin ({tasks.length})
          </h2>
        </div>

        {canManage && (
          <form
            onSubmit={handleAddTask}
            className="mt-4 grid gap-3 sm:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Judul Tugas / Agenda (mis. Rekap Data & Persuratan)"
              value={taskForm.title}
              onChange={(e) =>
                setTaskForm({ ...taskForm, title: e.target.value })
              }
              required
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
            <input
              type="date"
              value={taskForm.schedule_date}
              onChange={(e) =>
                setTaskForm({ ...taskForm, schedule_date: e.target.value })
              }
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
            <select
              value={taskForm.status}
              onChange={(e) =>
                setTaskForm({ ...taskForm, status: e.target.value })
              }
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            >
              <option value="Proses">Proses</option>
              <option value="Menunggu">Menunggu</option>
              <option value="Selesai">Selesai</option>
            </select>
            <textarea
              rows={2}
              placeholder="Detail pekerjaan atau catatan administrasi..."
              value={taskForm.detail}
              onChange={(e) =>
                setTaskForm({ ...taskForm, detail: e.target.value })
              }
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm sm:col-span-3"
            />
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                + Tambah Catatan Tugas
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 space-y-3">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      t.status === "Selesai"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {t.status || "Proses"}
                  </span>
                  {t.schedule_date && (
                    <span className="text-xs text-slate-500">
                      {t.schedule_date}
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                  {t.title}
                </h3>
                {t.detail && (
                  <p className="mt-1 whitespace-pre-line text-xs text-slate-600">
                    {t.detail}
                  </p>
                )}
              </div>

              {canManage && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleTaskStatus(t)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {t.status === "Selesai" ? "Tandai Proses" : "Tandai Selesai"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(t.id)}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              )}
            </div>
          ))}

          {tasks.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
              Belum ada catatan tugas atau agenda untuk tendik ini.
            </p>
          )}
        </div>
      </section>

      {allTendik.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            Halaman Tendik / Staf Lainnya
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {allTendik.map((item) => {
              const slug = resolveTendikSlug(item);
              const active = slug === normalizedSlug;
              return (
                <Link
                  key={item.id}
                  href={`/tendik/${slug}`}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-amber-400 text-slate-950 font-bold"
                      : "bg-slate-100 text-slate-800 hover:bg-slate-200"
                  }`}
                >
                  {item.full_name}
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}

export default function TendikDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl px-4 py-8 text-sm text-slate-600 sm:px-6">
          Memuat halaman pribadi tendik...
        </main>
      }
    >
      <TendikDetailContent />
    </Suspense>
  );
}