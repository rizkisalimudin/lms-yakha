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

const SECTIONS = [
  { id: "guru", label: "Data Guru" },
  { id: "tendik", label: "Data Tendik (Tenaga Kependidikan)" },
  { id: "siswa", label: "Data Siswa" },
  { id: "ekstrakurikuler", label: "Ekstrakurikuler" },
  { id: "program", label: "Program Sekolah" },
];

const INITIAL_STAFF = { full_name: "", role_title: "", nip: "", phone: "" };
const INITIAL_EXTRA = { name: "", coach_name: "", schedule: "", description: "" };
const INITIAL_PROGRAM = {
  title: "",
  category: "Unggulan",
  target_group: "Seluruh Siswa",
  description: "",
};

export default function ProfilSekolahPage() {
  const [activeSection, setActiveSection] = useState("guru");
  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);

  const [teachers, setTeachers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [extras, setExtras] = useState([]);
  const [programs, setPrograms] = useState([]);

  const [selectedClassFilter, setSelectedClassFilter] = useState("");
  const [staffForm, setStaffForm] = useState(INITIAL_STAFF);
  const [extraForm, setExtraForm] = useState(INITIAL_EXTRA);
  const [programForm, setProgramForm] = useState(INITIAL_PROGRAM);

  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Memuat data & program sekolah...");
  const [loading, setLoading] = useState(false);

  async function loadProfilData(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, tchRows, stfRows, stdRows, clsRows, extRows, prgRows] = await Promise.all([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.teachers, "created_at", false),
        syncPull(TABLES.staff, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
        syncPull(TABLES.classes, "created_at", false),
        syncPull(TABLES.extracurriculars, "created_at", false),
        syncPull(TABLES.schoolPrograms, "created_at", false),
      ]);

      const cfg = cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });

      setTeachers(tchRows);
      setStaffList(stfRows);
      setStudents(stdRows);
      setClasses(clsRows);
      setExtras(extRows);
      setPrograms(prgRows);

      if (showNotice) {
        setStatusMessage("Data & program sekolah tersinkron dengan Supabase & Local Storage.");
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
          const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
            (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
          );
          if (cachedCfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cachedCfg });
          setTeachers(getLocalRows(TABLES.teachers));
          setStaffList(getLocalRows(TABLES.staff));
          setStudents(getLocalRows(TABLES.students));
          setClasses(getLocalRows(TABLES.classes));
          setExtras(getLocalRows(TABLES.extracurriculars));
          setPrograms(getLocalRows(TABLES.schoolPrograms));
          setQueueCount(getQueue().length);
          loadProfilData(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  async function handleAddStaff(e) {
    e.preventDefault();
    if (!staffForm.full_name.trim() || !staffForm.role_title.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.staff, {
        full_name: staffForm.full_name.trim(),
        role_title: staffForm.role_title.trim(),
        nip: staffForm.nip.trim(),
        phone: staffForm.phone.trim(),
      });
      setStaffList((prev) => [created, ...prev]);
      setStaffForm(INITIAL_STAFF);
      setStatusMessage(`Data tendik "${created.full_name}" tersimpan.`);
    } catch (err) {
      setStatusMessage(err.message);
      setStaffList(getLocalRows(TABLES.staff));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteStaff(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.staff, id);
      setStaffList((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage("Data tendik dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setStaffList(getLocalRows(TABLES.staff));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleAddExtra(e) {
    e.preventDefault();
    if (!extraForm.name.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.extracurriculars, {
        name: extraForm.name.trim(),
        coach_name: extraForm.coach_name.trim(),
        schedule: extraForm.schedule.trim(),
        description: extraForm.description.trim(),
      });
      setExtras((prev) => [created, ...prev]);
      setExtraForm(INITIAL_EXTRA);
      setStatusMessage(`Ekstrakurikuler "${created.name}" tersimpan.`);
    } catch (err) {
      setStatusMessage(err.message);
      setExtras(getLocalRows(TABLES.extracurriculars));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteExtra(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.extracurriculars, id);
      setExtras((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage("Ekstrakurikuler dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setExtras(getLocalRows(TABLES.extracurriculars));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleAddProgram(e) {
    e.preventDefault();
    if (!programForm.title.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.schoolPrograms, {
        title: programForm.title.trim(),
        category: programForm.category.trim() || "Unggulan",
        target_group: programForm.target_group.trim() || "Seluruh Siswa",
        description: programForm.description.trim(),
      });
      setPrograms((prev) => [created, ...prev]);
      setProgramForm(INITIAL_PROGRAM);
      setStatusMessage(`Program sekolah "${created.title}" tersimpan.`);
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
      await loadProfilData(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  function getClassName(classId) {
    return classes.find((c) => c.id === classId)?.name || "Tanpa Rombel";
  }

  const filteredStudents = selectedClassFilter
    ? selectedClassFilter === "__unassigned__"
      ? students.filter((s) => !s.class_id)
      : students.filter((s) => s.class_id === selectedClassFilter)
    : students;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
            <span>/</span>
            <Link href="/informasi" className="hover:underline">
              Halaman Informasi
            </Link>
            <span>/</span>
            <Link href="/admin" className="hover:underline">
              Admin
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Data & Program Sekolah — {school.school_name}
          </h1>
          <p className="mt-1 text-xs text-slate-600">{school.vision}</p>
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
            onClick={() => loadProfilData(true)}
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

      {/* NAVIGASI DROPDOWN & PILIHAN CEPAT BAGIAN */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <label htmlFor="profil-dropdown" className="block text-xs font-bold uppercase text-emerald-700">
              Navigasi Dropdown Data & Program Sekolah
            </label>
            <p className="text-xs text-slate-500">
              Pilih bagian yang ingin ditampilkan: Guru, Tendik, Siswa, Ekstrakurikuler, atau Program Sekolah.
            </p>
          </div>

          <select
            id="profil-dropdown"
            value={activeSection}
            onChange={(e) => setActiveSection(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-900 sm:w-80"
          >
            {SECTIONS.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {sec.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SECTIONS.map((sec) => {
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 1. DATA GURU */}
      {activeSection === "guru" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              Data Guru ({teachers.length})
            </h2>
            <Link href="/admin" className="text-xs font-semibold text-emerald-700 hover:underline">
              + Kelola / Tambah Guru di Admin →
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Nama Guru</th>
                  <th className="py-2 pr-4">Mata Pelajaran</th>
                  <th className="py-2 pr-4">Gmail / Kontak</th>
                  <th className="py-2">Ruang Guru</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-4 font-bold text-slate-900">{t.full_name}</td>
                    <td className="py-2.5 pr-4">{t.subject || "-"}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">{t.email || t.nip || "-"}</td>
                    <td className="py-2.5">
                      <Link
                        href={`/guru/${t.slug}`}
                        className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Buka Halaman Guru
                      </Link>
                    </td>
                  </tr>
                ))}
                {teachers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-xs text-slate-400">
                      Belum ada data guru terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 2. DATA TENDIK */}
      {activeSection === "tendik" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-bold text-slate-900">
            Data Tenaga Kependidikan / Tendik ({staffList.length})
          </h2>

          <form onSubmit={handleAddStaff} className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              placeholder="Nama Lengkap Tendik"
              value={staffForm.full_name}
              onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Jabatan / Tugas (TU, Pustakawan, dll.)"
              value={staffForm.role_title}
              onChange={(e) => setStaffForm({ ...staffForm, role_title: e.target.value })}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="NIP / No. Induk (opsional)"
              value={staffForm.nip}
              onChange={(e) => setStaffForm({ ...staffForm, nip: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="No. HP / Kontak (opsional)"
              value={staffForm.phone}
              onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:col-span-2 lg:col-span-4"
            >
              + Tambah Data Tendik
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Nama Tendik</th>
                  <th className="py-2 pr-4">Jabatan</th>
                  <th className="py-2 pr-4">NIP / Kontak</th>
                  <th className="py-2">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffList.map((st) => (
                  <tr key={st.id}>
                    <td className="py-2.5 pr-4 font-bold text-slate-900">{st.full_name}</td>
                    <td className="py-2.5 pr-4">{st.role_title}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">
                      {[st.nip, st.phone].filter(Boolean).join(" • ") || "-"}
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteStaff(st.id)}
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
                {staffList.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-xs text-slate-400">
                      Belum ada data tendik tersimpan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3. DATA SISWA */}
      {activeSection === "siswa" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">
              Data Siswa ({filteredStudents.length} tampil dari {students.length} total)
            </h2>

            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Rombel / Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
              <option value="__unassigned__">Tanpa Rombel</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">NIS</th>
                  <th className="py-2 pr-4">Nama Siswa</th>
                  <th className="py-2 pr-4">Rombel</th>
                  <th className="py-2">Halaman Siswa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs">{s.nis}</td>
                    <td className="py-2.5 pr-4 font-bold text-slate-900">{s.full_name}</td>
                    <td className="py-2.5 pr-4">{getClassName(s.class_id)}</td>
                    <td className="py-2.5">
                      <Link
                        href={`/siswa/${s.nis}`}
                        className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Buka Halaman Siswa
                      </Link>
                    </td>
                  </tr>
                ))}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-xs text-slate-400">
                      Belum ada data siswa pada filter ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 4. EKSTRAKURIKULER */}
      {activeSection === "ekstrakurikuler" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-bold text-slate-900">
            Ekstrakurikuler Sekolah ({extras.length})
          </h2>

          <form onSubmit={handleAddExtra} className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Nama Ekstrakurikuler (mis. Futsal, Pramuka, Voli)"
              value={extraForm.name}
              onChange={(e) => setExtraForm({ ...extraForm, name: e.target.value })}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Pembina / Pelatih"
              value={extraForm.coach_name}
              onChange={(e) => setExtraForm({ ...extraForm, coach_name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Jadwal Latihan (mis. Rabu & Jumat, 15.30)"
              value={extraForm.schedule}
              onChange={(e) => setExtraForm({ ...extraForm, schedule: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              placeholder="Deskripsi singkat kegiatan ekstrakurikuler..."
              value={extraForm.description}
              onChange={(e) => setExtraForm({ ...extraForm, description: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-3"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:col-span-3"
            >
              + Tambah Ekstrakurikuler
            </button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2">
            {extras.map((ext) => (
              <div key={ext.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-slate-900">{ext.name}</h3>
                  <button
                    type="button"
                    onClick={() => handleDeleteExtra(ext.id)}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Pembina: {ext.coach_name || "-"} • Jadwal: {ext.schedule || "-"}
                </p>
                {ext.description && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-700">{ext.description}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. PROGRAM SEKOLAH */}
      {activeSection === "program" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-bold text-slate-900">
            Program Sekolah ({programs.length})
          </h2>

          <form onSubmit={handleAddProgram} className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Nama Program Sekolah"
              value={programForm.title}
              onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Kategori (mis. Literasi, Karakter, Akademik)"
              value={programForm.category}
              onChange={(e) => setProgramForm({ ...programForm, category: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Sasaran (mis. Kelas 7, 8, 9)"
              value={programForm.target_group}
              onChange={(e) => setProgramForm({ ...programForm, target_group: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              placeholder="Ringkasan atau tujuan program..."
              value={programForm.description}
              onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-3"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:col-span-3"
            >
              + Tambah Program Sekolah
            </button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2">
            {programs.map((prg) => (
              <div key={prg.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      {prg.category || "Program"}
                    </span>
                    <h3 className="mt-1 font-bold text-slate-900">{prg.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteProgram(prg.id)}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">Sasaran: {prg.target_group || "-"}</p>
                {prg.description && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-700">{prg.description}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}