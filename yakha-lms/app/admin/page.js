"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthGate, { clearYakhaSession } from "@/components/AuthGate";
import {
  DEFAULT_SCHOOL_SETTINGS,
  slugify,
  TABLES,
} from "@/lib/lmsSchema";
import {
  clearQueue,
  getLocalRows,
  getQueue,
  syncCreate,
  syncDelete,
  syncFlushQueue,
  syncPull,
  syncUpdate,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";
import { parseStudentFile, parseStudentText } from "@/lib/studentImporter";
import SyncStatusBanner from "@/components/SyncStatusBanner";

const TENDIK_STORE_KEY = TABLES.tendik || "staff";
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

function sanitizeSchoolForm(rawCfg = {}) {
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

const INITIAL_CLASS = {
  name: "",
  grade_level: "7",
  academic_year: "2026/2027",
};
const INITIAL_TEACHER = {
  nip: "",
  full_name: "",
  subject: "",
  email: "",
  password: "guru123",
};
const INITIAL_TENDIK = {
  full_name: "",
  position: "Staf / Admin Sekolah",
  nip_nuptk: "",
  phone: "",
  email: "",
  notes: "Merangkap tugas administrasi & pengelolaan data LMS",
};
const INITIAL_STUDENT = {
  nis: "",
  full_name: "",
  class_id: "",
  password: "siswa123",
};
const INITIAL_QUOTE = { quote_text: "", author: "SMP YAKHA BANYURESMI" };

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

function isAdminStaff(item) {
  return /admin|operator|tu|tata usaha/i.test(
    `${item?.position || ""} ${item?.notes || ""}`
  );
}

export default function AdminPage() {
  const router = useRouter();
  const loadingLockRef = useRef(false);
  const didMountRef = useRef(false);

  const [session, setSession] = useState(null);
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const [schoolForm, setSchoolForm] = useState(() =>
    sanitizeSchoolForm(DEFAULT_SCHOOL_SETTINGS)
  );
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [tendikList, setTendikList] = useState([]);
  const [tendikSearch, setTendikSearch] = useState("");
  const [students, setStudents] = useState([]);
  const [quotes, setQuotes] = useState([]);

  const [classForm, setClassForm] = useState(INITIAL_CLASS);
  const [teacherForm, setTeacherForm] = useState(INITIAL_TEACHER);
  const [tendikForm, setTendikForm] = useState(INITIAL_TENDIK);
  const [studentForm, setStudentForm] = useState(INITIAL_STUDENT);
  const [quoteForm, setQuoteForm] = useState(INITIAL_QUOTE);

  // State Impor Massal Siswa (.txt / .csv / .xlsx)
  const [importClassId, setImportClassId] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);

  // State Hapus Siswa per Rombel
  const [deleteRombelTarget, setDeleteRombelTarget] = useState("");
  const [deletingRombel, setDeletingRombel] = useState(false);

  const [queueItems, setQueueItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState("Memuat data admin...");
  const [loading, setLoading] = useState(false);

  const loadAll = useCallback(async (showNotice = true) => {
    if (loadingLockRef.current) return;
    loadingLockRef.current = true;
    setLoading(true);

    const localTendik = getLocalRows(TENDIK_STORE_KEY);
    const errors = [];

    try {
      if (getQueue().length > 0) {
        await syncFlushQueue().catch(() => {});
      }
      setQueueItems(getQueue());

      const pullSafe = async (table, orderBy = "created_at", ascending = false) => {
        try {
          return await syncPull(table, orderBy, ascending);
        } catch (err) {
          errors.push(err?.message || `Gagal memuat ${table}`);
          return getLocalRows(table);
        }
      };

      const [cfgRows, clsRows, tchRows, stdRows, qRows, tdkRows] =
        await Promise.all([
          pullSafe(TABLES.schoolSettings, null, false),
          pullSafe(TABLES.classes, "created_at", false),
          pullSafe(TABLES.teachers, "created_at", false),
          pullSafe(TABLES.students, "created_at", false),
          pullSafe(TABLES.quotes, "created_at", false),
          pullSafe(TENDIK_STORE_KEY, "created_at", false),
        ]);

      const cfg =
        (cfgRows || []).find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) ||
        (cfgRows || [])[0];
      if (cfg) setSchoolForm(sanitizeSchoolForm(cfg));

      const nextClsRows = Array.isArray(clsRows) ? clsRows : [];
      setClasses(nextClsRows);
      setTeachers(Array.isArray(tchRows) ? tchRows : []);
      setStudents(Array.isArray(stdRows) ? stdRows : []);
      setQuotes(Array.isArray(qRows) ? qRows : []);

      const nextTendik =
        Array.isArray(tdkRows) && tdkRows.length > 0 ? tdkRows : localTendik;
      setTendikList(nextTendik);

      const defaultClsId = nextClsRows[0]?.id || "";
      setStudentForm((prev) => ({
        ...prev,
        class_id: prev.class_id || defaultClsId,
      }));
      setImportClassId((prev) => prev || defaultClsId);

      if (showNotice) {
        setStatusMessage(
          errors.length === 0
            ? "Data Admin tersinkron dengan Supabase & Local Storage."
            : `Sebagian data tersinkron. Catatan: ${errors.join(" | ")}`
        );
      }
    } catch (err) {
      setTendikList(localTendik);
      setStatusMessage(err?.message || "Gagal memuat data admin.");
    } finally {
      setQueueItems(getQueue());
      loadingLockRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (didMountRef.current) return;
    didMountRef.current = true;

    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setSession(getActiveSession({ touchActivity: true }));
      setClasses(getLocalRows(TABLES.classes));
      setTeachers(getLocalRows(TABLES.teachers));
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
      setStudents(getLocalRows(TABLES.students));
      setQuotes(getLocalRows(TABLES.quotes));
      const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cachedCfg) setSchoolForm(sanitizeSchoolForm(cachedCfg));
      setQueueItems(getQueue());
      void loadAll(true);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadAll]);

  async function handleSaveSchool(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const existing = getLocalRows(TABLES.schoolSettings).some(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      const cleaned = sanitizeSchoolForm(schoolForm);
      setSchoolForm(cleaned);
      const payload = {
        ...cleaned,
        id: DEFAULT_SCHOOL_SETTINGS.id,
      };
      if (existing) {
        await syncUpdate(
          TABLES.schoolSettings,
          DEFAULT_SCHOOL_SETTINGS.id,
          payload
        );
      } else {
        await syncCreate(TABLES.schoolSettings, payload);
      }
      setStatusMessage(
        "Tema, visi, konsep, dan kredensial admin tersimpan ke Supabase & Local Storage."
      );
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleAddClass(e) {
    e.preventDefault();
    if (!classForm.name.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.classes, {
        name: classForm.name.trim(),
        grade_level: String(classForm.grade_level).trim(),
        academic_year: classForm.academic_year.trim(),
      });
      setClasses((prev) => [created, ...prev]);
      setClassForm(INITIAL_CLASS);
      if (!studentForm.class_id)
        setStudentForm((prev) => ({ ...prev, class_id: created.id }));
      if (!importClassId) setImportClassId(created.id);
      setStatusMessage(`Kelas "${created.name}" tersimpan.`);
    } catch (err) {
      setStatusMessage(err.message);
      setClasses(getLocalRows(TABLES.classes));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleDeleteClass(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.classes, id);
      setClasses((prev) => prev.filter((c) => c.id !== id));
      if (studentForm.class_id === id)
        setStudentForm((prev) => ({ ...prev, class_id: "" }));
      if (importClassId === id) setImportClassId("");
      if (deleteRombelTarget === id) setDeleteRombelTarget("");
      setStatusMessage("Kelas dihapus dari Supabase & Local Storage.");
    } catch (err) {
      setStatusMessage(err.message);
      setClasses(getLocalRows(TABLES.classes));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleAddTeacher(e) {
    e.preventDefault();
    if (!teacherForm.full_name.trim() || !teacherForm.subject.trim()) return;
    setLoading(true);
    const baseSlug = slugify(teacherForm.full_name) || `guru-${Date.now()}`;
    try {
      const created = await syncCreate(TABLES.teachers, {
        nip: teacherForm.nip.trim(),
        full_name: teacherForm.full_name.trim(),
        subject: teacherForm.subject.trim(),
        slug: baseSlug,
        email: teacherForm.email.trim().toLowerCase(),
        password: teacherForm.password.trim() || "guru123",
      });
      setTeachers((prev) => [created, ...prev]);
      setTeacherForm(INITIAL_TEACHER);
      setStatusMessage(`Akun & profil guru "${created.full_name}" tersimpan.`);
    } catch (err) {
      setStatusMessage(err.message);
      setTeachers(getLocalRows(TABLES.teachers));
    } finally {
      setQueueItems(getQueue());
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
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleAddTendik(e) {
    e.preventDefault();
    if (!tendikForm.full_name.trim()) return;
    setLoading(true);
    const baseSlug =
      slugify(tendikForm.full_name) ||
      makeTendikSlug({ full_name: tendikForm.full_name.trim() });
    try {
      const created = await syncCreate(TENDIK_STORE_KEY, {
        full_name: tendikForm.full_name.trim(),
        slug: baseSlug,
        position: tendikForm.position.trim() || "Staf / Admin Sekolah",
        nip_nuptk: tendikForm.nip_nuptk.trim(),
        phone: tendikForm.phone.trim(),
        email: tendikForm.email.trim().toLowerCase(),
        notes: tendikForm.notes.trim(),
      });
      setTendikList((prev) => [created, ...prev]);
      setTendikForm(INITIAL_TENDIK);
      setStatusMessage(
        `Tendik/staf "${created.full_name}" tersimpan dengan halaman pribadi /tendik/${baseSlug}.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleDeleteTendik(id) {
    setLoading(true);
    try {
      await syncDelete(TENDIK_STORE_KEY, id);
      setTendikList((prev) => prev.filter((t) => t.id !== id));
      setStatusMessage("Data tendik/staf dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setTendikList(getLocalRows(TENDIK_STORE_KEY));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleAddStudent(e) {
    e.preventDefault();
    const cleanNis = studentForm.nis.trim();
    if (!cleanNis || !studentForm.full_name.trim()) return;

    const alreadyExists = students.some(
      (s) =>
        String(s.nis || "").trim().toLowerCase() === cleanNis.toLowerCase()
    );
    if (alreadyExists) {
      setStatusMessage(
        `Siswa dengan NIS "${cleanNis}" sudah terdaftar (dilewati agar tidak duplikat).`
      );
      return;
    }

    setLoading(true);
    try {
      const created = await syncCreate(TABLES.students, {
        nis: cleanNis,
        full_name: studentForm.full_name.trim(),
        class_id: studentForm.class_id || null,
        password: studentForm.password.trim() || "siswa123",
      });
      setStudents((prev) => [created, ...prev]);
      setStudentForm((prev) => ({
        ...INITIAL_STUDENT,
        class_id: prev.class_id,
      }));
      setStatusMessage(`Siswa "${created.full_name}" tersimpan.`);
    } catch (err) {
      setStatusMessage(err.message);
      setStudents(getLocalRows(TABLES.students));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleDeleteStudent(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.students, id);
      setStudents((prev) => prev.filter((s) => s.id !== id));
      setStatusMessage("Data siswa dihapus dari Supabase & Local Storage.");
    } catch (err) {
      setStatusMessage(err.message);
      setStudents(getLocalRows(TABLES.students));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleDeleteStudentsByRombel() {
    if (!deleteRombelTarget) return;

    const targets =
      deleteRombelTarget === "__unassigned__"
        ? students.filter((s) => !s.class_id)
        : students.filter((s) => s.class_id === deleteRombelTarget);

    if (targets.length === 0) {
      setStatusMessage("Tidak ada siswa pada rombel terpilih untuk dihapus.");
      return;
    }

    const label =
      deleteRombelTarget === "__unassigned__"
        ? "Tanpa Rombel"
        : `Kelas ${getClassName(deleteRombelTarget)}`;

    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Hapus ${targets.length} siswa pada ${label} dari Supabase & Local Storage?`
      )
    ) {
      return;
    }

    setDeletingRombel(true);
    let deletedCount = 0;
    let queuedCount = 0;
    const deletedIds = new Set();

    for (const std of targets) {
      try {
        await syncDelete(TABLES.students, std.id);
        deletedCount += 1;
        deletedIds.add(std.id);
      } catch {
        queuedCount += 1;
        deletedIds.add(std.id);
      }
    }

    if (deletedIds.size > 0) {
      setStudents((prev) => prev.filter((s) => !deletedIds.has(s.id)));
    }
    setQueueItems(getQueue());
    setDeletingRombel(false);
    setStatusMessage(
      `Hapus rombel ${label} selesai: ${deletedCount} siswa dihapus${
        queuedCount > 0
          ? `, ${queuedCount} masuk antrean sinkronisasi`
          : " dari Supabase & Local Storage"
      }.`
    );
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const parsed = await parseStudentFile(file, {
        classes,
        fallbackClassId: importClassId,
      });
      setImportResult({ ...parsed, sourceName: file.name });
      setStatusMessage(
        `File "${file.name}" difilter: ${parsed.rows.length} siswa siap diimpor (${parsed.ignoredHeaders.length} kolom ekstra diabaikan).`
      );
    } catch (err) {
      setStatusMessage(`Gagal membaca file: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  function handlePreviewText() {
    const parsed = parseStudentText(pasteText, {
      classes,
      fallbackClassId: importClassId,
    });
    setImportResult({ ...parsed, sourceName: "Teks / Spreadsheet Tempelan" });
    setStatusMessage(
      `Pratinjau siap: ${parsed.rows.length} siswa lolos filter (${parsed.ignoredHeaders.length} kolom ekstra diabaikan).`
    );
  }

  async function handleCommitImport() {
    if (
      !importResult ||
      !Array.isArray(importResult.rows) ||
      importResult.rows.length === 0
    ) {
      return;
    }
    setImporting(true);
    const existingNisSet = new Set(
      students
        .map((s) => String(s.nis || "").trim().toLowerCase())
        .filter(Boolean)
    );
    let successCount = 0;
    let skippedCount = 0;
    let failCount = 0;
    const createdRows = [];

    for (const item of importResult.rows) {
      const cleanNis = String(item.nis || "").trim();
      const nisKey = cleanNis.toLowerCase();
      if (nisKey && existingNisSet.has(nisKey)) {
        skippedCount += 1;
        continue;
      }
      const targetClassId = item.class_id || importClassId || null;
      try {
        const created = await syncCreate(TABLES.students, {
          nis: cleanNis,
          full_name: item.full_name,
          class_id: targetClassId,
          password: item.password || "siswa123",
        });
        createdRows.push(created);
        if (nisKey) existingNisSet.add(nisKey);
        successCount += 1;
      } catch {
        failCount += 1;
      }
    }

    if (createdRows.length > 0) {
      setStudents((prev) => [...createdRows, ...prev]);
    }
    setImporting(false);
    setQueueItems(getQueue());
    setImportResult(null);
    setPasteText("");
    setStatusMessage(
      `Impor selesai: ${successCount} siswa ditambahkan${
        skippedCount > 0 ? `, ${skippedCount} dilewati (NIS sudah ada)` : ""
      }${
        failCount > 0
          ? `, ${failCount} masuk antrean sinkronisasi`
          : " ke Supabase & Local Storage"
      }.`
    );
  }

  async function handleAddQuote(e) {
    e.preventDefault();
    if (!quoteForm.quote_text.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.quotes, {
        quote_text: quoteForm.quote_text.trim(),
        author: quoteForm.author.trim() || "SMP YAKHA BANYURESMI",
      });
      setQuotes((prev) => [created, ...prev]);
      setQuoteForm(INITIAL_QUOTE);
      setStatusMessage("Quote baru ditambahkan ke bank quotes 24 jam.");
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleDeleteQuote(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.quotes, id);
      setQuotes((prev) => prev.filter((q) => q.id !== id));
      setStatusMessage("Quote dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueItems(getQueue());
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
      await loadAll(false);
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

  function handleLogout() {
    clearYakhaSession();
    router.replace("/login");
    router.refresh();
  }

  function getClassName(classId) {
    return classes.find((c) => c.id === classId)?.name || "Tanpa Rombel";
  }

  const canManageAdmin = session?.role === "admin";

  const tq = tendikSearch.trim().toLowerCase();
  const filteredTendik = tendikList.filter((item) => {
    if (!tq) return true;
    return [
      item.full_name,
      item.position,
      item.nip_nuptk,
      item.email,
      item.notes,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(tq);
  });

  return (
    <AuthGate requireAuth allowedRoles={["admin"]}>
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <Link
              href="/"
              className="text-sm font-medium text-emerald-700 hover:underline"
            >
              ← Kembali ke Beranda
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Portal Admin — SMP YAKHA BANYURESMI
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/guru"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Ruang Guru
            </Link>
            <Link
              href="/siswa"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Portal Siswa
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              Keluar Akun
            </button>
          </div>
        </div>

        <SyncStatusBanner
          statusMessage={statusMessage}
          queueItems={queueItems}
          loading={loading}
          onSyncNow={() => loadAll(true)}
          onFlushQueue={handleFlushQueue}
          onClearQueue={handleClearQueue}
        />

        {session?.role && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-800">
              Peran aktif: {session.role}
            </span>
            {!canManageAdmin && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-900">
                Mode lihat saja (bukan sesi admin)
              </span>
            )}
          </div>
        )}

        {/* 1. PENGATURAN TEMA, KONSEP, VISI & AKUN ADMIN */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">
            1. Pengaturan Tema, Konsep, Visi &amp; Akun Admin
          </h2>
          <form
            onSubmit={handleSaveSchool}
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <input
              type="text"
              placeholder="Nama Sekolah"
              value={schoolForm.school_name}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, school_name: e.target.value })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Label Konsep Portal"
              value={schoolForm.concept_label}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, concept_label: e.target.value })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />

            <label className="flex items-center justify-between rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700">
              <span>Warna Primer</span>
              <input
                type="color"
                value={schoolForm.theme_primary}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, theme_primary: e.target.value })
                }
                className="h-7 w-12 cursor-pointer border-0 bg-transparent"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700">
              <span>Warna Aksen</span>
              <input
                type="color"
                value={schoolForm.theme_accent}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, theme_accent: e.target.value })
                }
                className="h-7 w-12 cursor-pointer border-0 bg-transparent"
              />
            </label>

            <input
              type="text"
              placeholder="Username Admin"
              value={schoolForm.admin_username}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, admin_username: e.target.value })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5">
              <input
                type={showAdminPassword ? "text" : "password"}
                placeholder="Password Admin"
                value={schoolForm.admin_password}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, admin_password: e.target.value })
                }
                className="w-full bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setShowAdminPassword((v) => !v)}
                className="shrink-0 rounded px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
              >
                {showAdminPassword ? "Sembunyi" : "Lihat"}
              </button>
            </div>

            <textarea
              rows={2}
              placeholder="Visi Sekolah..."
              value={schoolForm.vision}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, vision: e.target.value })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 lg:col-span-4"
            />

            {canManageAdmin && (
              <div className="sm:col-span-2 lg:col-span-4">
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Simpan Pengaturan Portal
                </button>
              </div>
            )}
          </form>
        </section>

        {/* 2. IMPOR SISWA MASSAL / PER ROMBEL (.TXT / .CSV / .XLSX) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">
            2. Impor Siswa Massal / Per Rombel (.txt, .csv, .xlsx)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Sistem otomatis memfilter kolom NIS/NISN, Nama Lengkap, dan
            Rombel/Kelas—kolom ekstra dari operator/kurikulum (nama orang tua,
            alamat, NIK, dll.) otomatis diabaikan.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Rombel Default (jika file tidak mencantumkan kolom rombel)
              </label>
              <select
                value={importClassId}
                onChange={(e) => setImportClassId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Tanpa Rombel Default</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Tingkat {c.grade_level})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Pilih File (.xlsx, .xls, .csv, .txt)
              </label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.txt,.tsv"
                onChange={handleFileSelect}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Atau Tempel Data dari Excel/Spreadsheet/TXT di Sini
            </label>
            <textarea
              rows={3}
              placeholder={
                "Contoh:\nNIS, Nama Lengkap, Rombel, Nama Ayah, Alamat\n2026001, Ahmad Fauzi, 7A, H. Mahmud, Banyuresmi"
              }
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={handlePreviewText}
              className="mt-2 rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Filter &amp; Pratinjau Teks
            </button>
          </div>

          {importResult && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-700">
                  <strong>Sumber:</strong> {importResult.sourceName} •{" "}
                  <strong>Lolos Filter:</strong> {importResult.rows.length} siswa
                  {importResult.ignoredHeaders.length > 0 && (
                    <span>
                      {" "}
                      • <strong>Diabaikan:</strong>{" "}
                      {importResult.ignoredHeaders.join(", ")}
                    </span>
                  )}
                </div>
                {canManageAdmin && (
                  <button
                    type="button"
                    onClick={handleCommitImport}
                    disabled={importing || importResult.rows.length === 0}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {importing
                      ? "Menyinkronkan..."
                      : `Simpan ${importResult.rows.length} Siswa ke Database`}
                  </button>
                )}
              </div>

              <div className="mt-3 max-h-52 overflow-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">NIS</th>
                      <th className="px-3 py-2">Nama Lengkap</th>
                      <th className="px-3 py-2">Rombel Terpetakan</th>
                      <th className="px-3 py-2">Password Awal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importResult.rows.slice(0, 20).map((r, i) => (
                      <tr key={`${r.nis}-${i}`}>
                        <td className="px-3 py-1.5 font-mono">{r.nis}</td>
                        <td className="px-3 py-1.5 font-medium">
                          {r.full_name}
                        </td>
                        <td className="px-3 py-1.5">{r.rombel_label}</td>
                        <td className="px-3 py-1.5">{r.password}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* 3. DATA KELAS & GURU (GMAIL) */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              3. Rombel / Kelas
            </h2>
            {canManageAdmin && (
              <form
                onSubmit={handleAddClass}
                className="mt-3 grid gap-2 sm:grid-cols-3"
              >
                <input
                  type="text"
                  placeholder="Nama Kelas (7A)"
                  value={classForm.name}
                  onChange={(e) =>
                    setClassForm({ ...classForm, name: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Tingkat (7/8/9)"
                  value={classForm.grade_level}
                  onChange={(e) =>
                    setClassForm({ ...classForm, grade_level: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="TA (2026/2027)"
                  value={classForm.academic_year}
                  onChange={(e) =>
                    setClassForm({ ...classForm, academic_year: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:col-span-3"
                >
                  + Tambah Kelas
                </button>
              </form>
            )}
            <ul className="mt-4 divide-y divide-slate-100 text-sm">
              {classes.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between py-2"
                >
                  <span>
                    <strong>{c.name}</strong> (Tingkat {c.grade_level} •{" "}
                    {c.academic_year})
                  </span>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteClass(c.id)}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              4. Akun &amp; Profil Guru (Username Gmail)
            </h2>
            {canManageAdmin && (
              <form
                onSubmit={handleAddTeacher}
                className="mt-3 grid gap-2 sm:grid-cols-2"
              >
                <input
                  type="text"
                  placeholder="Nama Lengkap Guru"
                  value={teacherForm.full_name}
                  onChange={(e) =>
                    setTeacherForm({ ...teacherForm, full_name: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Mata Pelajaran"
                  value={teacherForm.subject}
                  onChange={(e) =>
                    setTeacherForm({ ...teacherForm, subject: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="Username Gmail (nama@gmail.com)"
                  value={teacherForm.email}
                  onChange={(e) =>
                    setTeacherForm({ ...teacherForm, email: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  placeholder="Password Guru (default: guru123)"
                  value={teacherForm.password}
                  onChange={(e) =>
                    setTeacherForm({ ...teacherForm, password: e.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="NIP / NUPTK (opsional)"
                  value={teacherForm.nip}
                  onChange={(e) =>
                    setTeacherForm({ ...teacherForm, nip: e.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:col-span-2"
                >
                  + Tambah Guru
                </button>
              </form>
            )}
            <ul className="mt-4 divide-y divide-slate-100 text-sm">
              {teachers.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div>
                    <Link
                      href={`/guru/${t.slug}`}
                      className="font-bold text-slate-900 hover:underline"
                    >
                      {t.full_name}
                    </Link>{" "}
                    <span className="text-xs text-slate-500">
                      ({t.subject} • {t.email || "tanpa email"})
                    </span>
                  </div>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTeacher(t.id)}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 5. SISWA SATUAN, HAPUS PER ROMBEL / PER SISWA, & BANK QUOTES 24 JAM */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              5. Siswa Satuan &amp; Daftar Siswa
            </h2>

            {canManageAdmin && (
              <form
                onSubmit={handleAddStudent}
                className="mt-3 grid gap-2 sm:grid-cols-2"
              >
                <input
                  type="text"
                  placeholder="NIS / Username Siswa"
                  value={studentForm.nis}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, nis: e.target.value })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Nama Lengkap Siswa"
                  value={studentForm.full_name}
                  onChange={(e) =>
                    setStudentForm({
                      ...studentForm,
                      full_name: e.target.value,
                    })
                  }
                  required
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={studentForm.class_id}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, class_id: e.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Tanpa Rombel</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="password"
                  placeholder="Password (default: siswa123)"
                  value={studentForm.password}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, password: e.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:col-span-2"
                >
                  + Tambah Siswa
                </button>
              </form>
            )}

            {canManageAdmin && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-rose-100 bg-rose-50/50 p-3">
                <select
                  value={deleteRombelTarget}
                  onChange={(e) => setDeleteRombelTarget(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">
                    Pilih Rombel untuk Hapus Massal Siswa...
                  </option>
                  {classes.map((c) => {
                    const count = students.filter(
                      (s) => s.class_id === c.id
                    ).length;
                    return (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name} ({count} siswa)
                      </option>
                    );
                  })}
                  <option value="__unassigned__">
                    Tanpa Rombel ({students.filter((s) => !s.class_id).length}{" "}
                    siswa)
                  </option>
                </select>

                <button
                  type="button"
                  onClick={handleDeleteStudentsByRombel}
                  disabled={!deleteRombelTarget || deletingRombel || loading}
                  className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {deletingRombel ? "Menghapus..." : "Hapus Siswa Rombel"}
                </button>
              </div>
            )}

            <ul className="mt-4 max-h-60 divide-y divide-slate-100 overflow-y-auto text-sm">
              {students.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div>
                    <Link
                      href={`/siswa/${s.nis}`}
                      className="font-bold text-slate-900 hover:underline"
                    >
                      {s.full_name}
                    </Link>{" "}
                    <span className="text-xs text-slate-500">
                      ({s.nis} • {getClassName(s.class_id)})
                    </span>
                  </div>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteStudent(s.id)}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </li>
              ))}
              {students.length === 0 && (
                <li className="py-4 text-center text-xs text-slate-400">
                  Belum ada data siswa terdaftar.
                </li>
              )}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              6. Bank Quotes Otomatis 24 Jam
            </h2>
            {canManageAdmin && (
              <form onSubmit={handleAddQuote} className="mt-3 space-y-2">
                <textarea
                  rows={2}
                  placeholder="Tulis quote inspiratif baru..."
                  value={quoteForm.quote_text}
                  onChange={(e) =>
                    setQuoteForm({ ...quoteForm, quote_text: e.target.value })
                  }
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Penulis / Sumber"
                    value={quoteForm.author}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, author: e.target.value })
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    + Simpan Quote
                  </button>
                </div>
              </form>
            )}

            <ul className="mt-4 max-h-60 divide-y divide-slate-100 overflow-y-auto text-sm">
              {quotes.map((q) => (
                <li
                  key={q.id}
                  className="flex items-start justify-between gap-2 py-2"
                >
                  <div>
                    <p className="text-slate-800">“{q.quote_text}”</p>
                    <p className="text-xs text-slate-500">— {q.author}</p>
                  </div>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteQuote(q.id)}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 7. TENDIK / STAF PENGELOLA & HALAMAN PRIBADI (/tendik/[slug]) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">
              7. Tendik / Staf Pengelola &amp; Halaman Pribadi (
              {filteredTendik.length}/{tendikList.length})
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="search"
                placeholder="Cari tendik / staf..."
                value={tendikSearch}
                onChange={(e) => setTendikSearch(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:w-56"
              />
              <Link
                href="/tendik"
                className="text-xs font-bold text-blue-900 hover:underline"
              >
                Buka Direktori Tendik →
              </Link>
            </div>
          </div>

          {canManageAdmin && (
            <form
              onSubmit={handleAddTendik}
              className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
            >
              <input
                type="text"
                placeholder="Nama Lengkap Tendik / Staf"
                value={tendikForm.full_name}
                onChange={(e) =>
                  setTendikForm({ ...tendikForm, full_name: e.target.value })
                }
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Jabatan / Tugas (mis. Staf TU / Admin)"
                value={tendikForm.position}
                onChange={(e) =>
                  setTendikForm({ ...tendikForm, position: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="NIP / NUPTK (opsional)"
                value={tendikForm.nip_nuptk}
                onChange={(e) =>
                  setTendikForm({ ...tendikForm, nip_nuptk: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="No. HP / WhatsApp (opsional)"
                value={tendikForm.phone}
                onChange={(e) =>
                  setTendikForm({ ...tendikForm, phone: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                placeholder="Email (opsional)"
                value={tendikForm.email}
                onChange={(e) =>
                  setTendikForm({ ...tendikForm, email: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Catatan Tugas / Peran Admin"
                value={tendikForm.notes}
                onChange={(e) =>
                  setTendikForm({ ...tendikForm, notes: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 sm:col-span-2 lg:col-span-3"
              >
                + Tambah Tendik / Staf &amp; Buat Halaman Pribadi
              </button>
            </form>
          )}

          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {filteredTendik.map((item) => {
              const slug = makeTendikSlug(item);
              const merangkapAdmin = isAdminStaff(item);
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div>
                    <Link
                      href={`/tendik/${slug}`}
                      className="font-bold text-slate-900 hover:underline"
                    >
                      {item.full_name}
                    </Link>
                    {merangkapAdmin && (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                        Staf / Admin
                      </span>
                    )}{" "}
                    <span className="text-xs text-slate-500">
                      ({item.position || "Tenaga Kependidikan"} • /tendik/{slug})
                    </span>
                  </div>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTendik(item.id)}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </li>
              );
            })}
            {filteredTendik.length === 0 && (
              <li className="py-4 text-center text-xs text-slate-400">
                Belum ada data tendik atau staf pengelola yang cocok.
              </li>
            )}
          </ul>
        </section>
      </main>
    </AuthGate>
  );
}