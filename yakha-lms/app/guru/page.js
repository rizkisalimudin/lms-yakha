"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthGate, { clearYakhaSession } from "@/components/AuthGate";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import {
  clearQueue,
  getLocalRows,
  getQueue,
  syncCreate,
  syncFlushQueue,
  syncPull,
  syncUpdate,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";
import { getStudentDisplayName } from "@/lib/studentIdentity";
import SyncStatusBanner from "@/components/SyncStatusBanner";

function isSubmissionGraded(sub) {
  return (
    sub?.score !== null &&
    sub?.score !== undefined &&
    String(sub.score).trim() !== ""
  );
}

export default function GuruWorkspacePage() {
  const router = useRouter();
  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);
  const [session, setSession] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [selectedClassFilter, setSelectedClassFilter] = useState("ALL");
  const [gradeStatusFilter, setGradeStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Form buat tugas baru
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [classId, setClassId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");

  // Draft nilai & feedback per submission.id
  const [gradeDrafts, setGradeDrafts] = useState({});

  const [queueItems, setQueueItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState("Memuat halaman guru...");
  const [loading, setLoading] = useState(false);

  const canManageGuru =
    session?.role === "guru" || session?.role === "admin";

  const loadGuruData = useCallback(async (showNotice = true) => {
    setLoading(true);
    setQueueItems(getQueue());
    const errors = [];

    try {
      const results = await Promise.allSettled([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.teachers, "created_at", false),
        syncPull(TABLES.classes, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
        syncPull(TABLES.assignments, "created_at", false),
        syncPull(TABLES.submissions, "submitted_at", false),
      ]);

      const [cfgRes, tchRes, clsRes, stdRes, asgRes, subRes] = results;

      if (cfgRes.status === "fulfilled") {
        const cfgRows = cfgRes.value || [];
        const cfg =
          cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
        if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });
      } else {
        errors.push(cfgRes.reason?.message || "Gagal memuat pengaturan sekolah");
      }

      const loadedTeachers =
        tchRes.status === "fulfilled" ? tchRes.value || [] : [];
      if (tchRes.status === "fulfilled") {
        setTeachers(loadedTeachers);
      } else {
        errors.push(tchRes.reason?.message || "Gagal memuat data guru");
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

      const loadedSubmissions =
        subRes.status === "fulfilled" ? subRes.value || [] : [];
      if (subRes.status === "fulfilled") {
        setSubmissions(loadedSubmissions);
      } else {
        errors.push(subRes.reason?.message || "Gagal memuat pengumpulan tugas");
      }

      setSelectedTeacherId((prev) => {
        if (prev) return prev;
        const active = getActiveSession();
        if (active?.role === "guru") {
          const matchedByEmail = loadedTeachers.find(
            (t) =>
              String(t.email || "").toLowerCase() ===
              String(active.identifier || active.email || "").toLowerCase()
          );
          if (matchedByEmail?.id) return matchedByEmail.id;
        }
        const preferred = loadedTeachers.find(
          (t) =>
            String(t.email || "").toLowerCase() === "rizkisalimudin@gmail.com"
        );
        return preferred?.id || loadedTeachers[0]?.id || "";
      });

      setGradeDrafts((prev) => {
        const next = { ...prev };
        for (const sub of loadedSubmissions) {
          if (!next[sub.id]) {
            next[sub.id] = {
              score: isSubmissionGraded(sub) ? String(sub.score) : "",
              feedback: sub.feedback || "",
            };
          }
        }
        return next;
      });

      if (showNotice) {
        setStatusMessage(
          errors.length === 0
            ? "Halaman guru tersinkron dengan Supabase & Local Storage."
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
    let activeFlag = true;
    const timer = setTimeout(() => {
      if (!activeFlag) return;
      const active = getActiveSession({ touchActivity: true });
      setSession(active);

      const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cachedCfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cachedCfg });

      const cachedTeachers = getLocalRows(TABLES.teachers);
      const cachedClasses = getLocalRows(TABLES.classes);
      const cachedStudents = getLocalRows(TABLES.students);
      const cachedAssignments = getLocalRows(TABLES.assignments);
      const cachedSubmissions = getLocalRows(TABLES.submissions);

      setTeachers(cachedTeachers);
      setClasses(cachedClasses);
      setStudents(cachedStudents);
      setAssignments(cachedAssignments);
      setSubmissions(cachedSubmissions);
      setQueueItems(getQueue());

      const preferred = cachedTeachers.find(
        (t) =>
          String(t.email || "").toLowerCase() === "rizkisalimudin@gmail.com"
      );
      setSelectedTeacherId(preferred?.id || cachedTeachers[0]?.id || "");
      setClassId(cachedClasses[0]?.id || "");

      const initialDrafts = {};
      for (const sub of cachedSubmissions) {
        initialDrafts[sub.id] = {
          score: isSubmissionGraded(sub) ? String(sub.score) : "",
          feedback: sub.feedback || "",
        };
      }
      setGradeDrafts(initialDrafts);

      void loadGuruData(true);
    }, 0);

    return () => {
      activeFlag = false;
      clearTimeout(timer);
    };
  }, [loadGuruData]);

  const activeTeacher = useMemo(
    () =>
      teachers.find((t) => String(t.id) === String(selectedTeacherId)) || null,
    [teachers, selectedTeacherId]
  );

  const effectiveSubject = subject || activeTeacher?.subject || "";

  const stats = useMemo(() => {
    const totalSubmissions = submissions.length;
    const gradedCount = submissions.filter((s) => isSubmissionGraded(s)).length;
    const ungradedCount = totalSubmissions - gradedCount;
    return {
      totalAssignments: assignments.length,
      totalSubmissions,
      ungradedCount,
      gradedCount,
    };
  }, [assignments, submissions]);

  const filteredAssignments = useMemo(() => {
    return assignments.filter((asg) => {
      if (
        selectedClassFilter !== "ALL" &&
        String(asg.class_id || "") !== String(selectedClassFilter)
      ) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const clsName =
        classes.find((c) => String(c.id) === String(asg.class_id))?.name || "";
      return (
        String(asg.title || "").toLowerCase().includes(q) ||
        String(asg.subject || "").toLowerCase().includes(q) ||
        String(clsName).toLowerCase().includes(q)
      );
    });
  }, [assignments, classes, selectedClassFilter, searchQuery]);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((sub) => {
      const graded = isSubmissionGraded(sub);
      if (gradeStatusFilter === "UNGRADED" && graded) return false;
      if (gradeStatusFilter === "GRADED" && !graded) return false;

      const asg = assignments.find(
        (a) => String(a.id) === String(sub.assignment_id)
      );
      const std = students.find(
        (s) =>
          String(s.id) === String(sub.student_id) ||
          (s.nis && String(s.nis) === String(sub.student_id))
      );
      const effectiveClassId = asg?.class_id || std?.class_id || "";

      if (
        selectedClassFilter !== "ALL" &&
        String(effectiveClassId) !== String(selectedClassFilter)
      ) {
        return false;
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const studentName = getStudentDisplayName(
        std,
        String(sub.student_id || "")
      );
      const studentNis = std?.nis || "";
      const asgTitle = asg?.title || "";

      return (
        String(studentName).toLowerCase().includes(q) ||
        String(studentNis).toLowerCase().includes(q) ||
        String(asgTitle).toLowerCase().includes(q) ||
        String(sub.notes || "").toLowerCase().includes(q)
      );
    });
  }, [
    submissions,
    assignments,
    students,
    selectedClassFilter,
    gradeStatusFilter,
    searchQuery,
  ]);

  async function handleCreateAssignment(e) {
    e.preventDefault();
    if (!canManageGuru) {
      setStatusMessage("Hanya akun Guru atau Admin yang boleh membuat tugas.");
      return;
    }
    if (!title.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.assignments, {
        title: title.trim(),
        description: description.trim(),
        subject: effectiveSubject.trim(),
        class_id: classId || null,
        teacher_id: activeTeacher?.id || null,
        due_date: dueDate || null,
      });
      setAssignments((prev) => [created, ...prev]);
      setTitle("");
      setDescription("");
      setDueDate("");
      setStatusMessage(
        `Tugas "${created.title}" berhasil dibuat & disinkronkan.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setAssignments(getLocalRows(TABLES.assignments));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  function handleDraftChange(subId, field, value) {
    setGradeDrafts((prev) => ({
      ...prev,
      [subId]: {
        score: prev[subId]?.score ?? "",
        feedback: prev[subId]?.feedback ?? "",
        [field]: value,
      },
    }));
  }

  async function handleSaveGrade(subId) {
    if (!canManageGuru) {
      setStatusMessage(
        "Hanya akun Guru atau Admin yang boleh menyimpan nilai."
      );
      return;
    }
    const draft = gradeDrafts[subId] || { score: "", feedback: "" };
    const trimmedScore = String(draft.score ?? "").trim();
    const parsedScore =
      trimmedScore === ""
        ? null
        : Number.isNaN(Number(trimmedScore))
        ? trimmedScore
        : Number(trimmedScore);

    setLoading(true);
    try {
      const updated = await syncUpdate(TABLES.submissions, subId, {
        score: parsedScore,
        feedback: String(draft.feedback || "").trim(),
      });
      setSubmissions((prev) =>
        prev.map((item) => (item.id === subId ? updated : item))
      );
      setStatusMessage("Nilai dan feedback tugas siswa berhasil disimpan.");
    } catch (err) {
      setStatusMessage(err.message);
      setSubmissions(getLocalRows(TABLES.submissions));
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
      await loadGuruData(false);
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
    router.push("/login");
  }

  function getClassName(cId) {
    if (!cId) return "Semua Kelas";
    return classes.find((c) => String(c.id) === String(cId))?.name || "Kelas";
  }

  function getStudentInfo(studentId) {
    const found = students.find(
      (s) =>
        String(s.id) === String(studentId) ||
        (s.nis && String(s.nis) === String(studentId))
    );
    return {
      name: getStudentDisplayName(found, String(studentId || "Siswa")),
      nis: found?.nis || "-",
      className: found?.class_id ? getClassName(found.class_id) : "-",
    };
  }

  function getAssignmentTitle(asgId) {
    return (
      assignments.find((a) => String(a.id) === String(asgId))?.title || "Tugas"
    );
  }

  return (
    <AuthGate requireAuth allowedRoles={["guru", "admin"]}>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
              <Link href="/" className="hover:underline">
                ← Beranda
              </Link>
              <span>/</span>
              <Link href="/siswa" className="hover:underline">
                Portal Siswa
              </Link>
              <span>/</span>
              <Link href="/admin" className="hover:underline">
                Portal Admin
              </Link>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Ruang Kerja Guru — {school.school_name}
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Guru aktif:{" "}
              <strong>
                {activeTeacher
                  ? `${activeTeacher.full_name} (${activeTeacher.subject || "Mapel"})`
                  : session?.displayName || "Belum dipilih"}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">
              Akun Guru:
            </label>
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name} {t.subject ? `— ${t.subject}` : ""}
                </option>
              ))}
              {teachers.length === 0 && (
                <option value="">Belum ada data guru</option>
              )}
            </select>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              Keluar Akun
            </button>
          </div>
        </div>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Total Tugas</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {stats.totalAssignments}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Kiriman Masuk</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {stats.totalSubmissions}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
            <p className="text-xs font-semibold text-amber-800">Belum Dinilai</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">
              {stats.ungradedCount}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <p className="text-xs font-semibold text-emerald-800">Sudah Dinilai</p>
            <p className="mt-1 text-2xl font-bold text-emerald-900">
              {stats.gradedCount}
            </p>
          </div>
        </section>

        <SyncStatusBanner
          statusMessage={statusMessage}
          queueItems={queueItems}
          loading={loading}
          onSyncNow={() => loadGuruData(true)}
          onFlushQueue={handleFlushQueue}
          onClearQueue={handleClearQueue}
        />

        <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700">
              Cari Siswa / NIS / Judul Tugas
            </label>
            <input
              type="text"
              placeholder="Ketik nama siswa, NIS, atau judul tugas..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              Filter Kelas / Rombel
            </label>
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="ALL">Semua Kelas ({classes.length})</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">
              Status Penilaian
            </label>
            <select
              value={gradeStatusFilter}
              onChange={(e) => setGradeStatusFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="ALL">Semua Kiriman</option>
              <option value="UNGRADED">Belum Dinilai</option>
              <option value="GRADED">Sudah Dinilai</option>
            </select>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-1">
            <h2 className="text-lg font-bold text-slate-900">Buat Tugas Baru</h2>
            {canManageGuru && (
              <form onSubmit={handleCreateAssignment} className="mt-4 space-y-3">
                <input
                  type="text"
                  placeholder="Judul Tugas"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
                <input
                  type="text"
                  placeholder="Mata Pelajaran (contoh: PJOK)"
                  value={effectiveSubject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Semua Kelas / Semua Siswa</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Kelas {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
                <textarea
                  rows={3}
                  placeholder="Instruksi atau rincian tugas..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Publikasikan Tugas
                </button>
              </form>
            )}

            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-900">
                Daftar Tugas ({filteredAssignments.length})
              </h3>
              <ul className="mt-2 space-y-2 text-xs">
                {filteredAssignments.map((asg) => (
                  <li
                    key={asg.id}
                    className="rounded-xl border border-slate-200 p-3 text-slate-700"
                  >
                    <p className="font-bold text-slate-900">{asg.title}</p>
                    <p className="mt-0.5 text-slate-500">
                      {asg.subject || "Mapel"} • {getClassName(asg.class_id)}
                    </p>
                  </li>
                ))}
                {filteredAssignments.length === 0 && (
                  <li className="text-slate-500">Belum ada tugas yang cocok.</li>
                )}
              </ul>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="text-lg font-bold text-slate-900">
              Pemeriksaan &amp; Penilaian Kiriman Siswa ({filteredSubmissions.length})
            </h2>

            <div className="mt-4 space-y-4">
              {filteredSubmissions.map((sub) => {
                const stdInfo = getStudentInfo(sub.student_id);
                const draft = gradeDrafts[sub.id] || {
                  score: isSubmissionGraded(sub) ? String(sub.score) : "",
                  feedback: sub.feedback || "",
                };

                return (
                  <article
                    key={sub.id}
                    className="space-y-3 rounded-2xl border border-slate-200 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {stdInfo.name}{" "}
                          <span className="font-normal text-slate-500">
                            (NIS: {stdInfo.nis} • Kelas {stdInfo.className})
                          </span>
                        </p>
                        <p className="text-slate-600">
                          Tugas:{" "}
                          <strong>{getAssignmentTitle(sub.assignment_id)}</strong>
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 font-bold ${
                          isSubmissionGraded(sub)
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        Nilai saat ini:{" "}
                        {isSubmissionGraded(sub) ? sub.score : "Belum dinilai"}
                      </span>
                    </div>

                    {sub.notes && (
                      <p className="rounded-lg bg-slate-50 p-2.5 text-slate-700">
                        <strong>Catatan/Jawaban Siswa:</strong> {sub.notes}
                      </p>
                    )}

                    {sub.file_url && (
                      <p>
                        <strong>Lampiran/Foto:</strong>{" "}
                        <a
                          href={
                            sub.file_url.startsWith("http")
                              ? sub.file_url
                              : `https://${sub.file_url}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="break-all font-semibold text-emerald-700 underline"
                        >
                          {sub.file_url}
                        </a>
                      </p>
                    )}

                    {canManageGuru && (
                      <div className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
                        <input
                          type="text"
                          placeholder="Nilai (0-100)"
                          value={draft.score}
                          onChange={(e) =>
                            handleDraftChange(sub.id, "score", e.target.value)
                          }
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                        />
                        <input
                          type="text"
                          placeholder="Feedback / catatan guru..."
                          value={draft.feedback}
                          onChange={(e) =>
                            handleDraftChange(sub.id, "feedback", e.target.value)
                          }
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 sm:col-span-2"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveGrade(sub.id)}
                          disabled={loading}
                          className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          Simpan Nilai
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}

              {filteredSubmissions.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  Belum ada kiriman tugas siswa yang sesuai filter.
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </AuthGate>
  );
}