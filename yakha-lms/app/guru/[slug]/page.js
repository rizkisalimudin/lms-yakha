"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import * as XLSX from "xlsx";
import { DEFAULT_SCHOOL_SETTINGS, slugify, TABLES } from "@/lib/lmsSchema";
import {
  getLocalRows,
  getQueue,
  syncCreate,
  syncDelete,
  syncFlushQueue,
  syncPull,
  syncUpdate,
} from "@/lib/syncStore";

const INITIAL_ASSIGNMENT = {
  title: "",
  subject: "",
  class_id: "",
  due_date: "",
  description: "",
};

const ATTENDANCE_STATUSES = ["Hadir", "Sakit", "Izin", "Alpa"];

function formatSlugName(rawSlug = "") {
  const decoded = decodeURIComponent(String(rawSlug || "")).trim();
  if (!decoded) return "Guru Pengajar";
  return decoded
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function GuruDetailContent() {
  const params = useParams();
  const slug = decodeURIComponent(String(params?.slug || "")).trim();
  const normalizedSlug = slugify(slug);

  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [attendanceLogs, setAttendanceLogs] = useState([]);

  const [assignmentForm, setAssignmentForm] = useState(INITIAL_ASSIGNMENT);
  const [gradeDrafts, setGradeDrafts] = useState({});
  const [newPassword, setNewPassword] = useState("");

  // Form pendaftaran/aktivasi profil jika guru belum terdaftar di LMS
  const [unlistedFullName, setUnlistedFullName] = useState("");
  const [unlistedSubject, setUnlistedSubject] = useState("Mata Pelajaran");
  const [unlistedEmail, setUnlistedEmail] = useState("");
  const [unlistedNip, setUnlistedNip] = useState("");

  const [attendanceClassId, setAttendanceClassId] = useState("");
  const [attendanceDate, setAttendanceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [attendanceDrafts, setAttendanceDrafts] = useState({});
  const [savingAttendance, setSavingAttendance] = useState(false);

  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Memuat halaman guru...");
  const [loading, setLoading] = useState(false);

  const matchedTeacher =
    teachers.find(
      (t) =>
        String(t.slug || "").toLowerCase() === slug.toLowerCase() ||
        slugify(t.slug || "") === normalizedSlug ||
        slugify(t.full_name || "") === normalizedSlug
    ) ||
    teachers.find((t) => String(t.id || "") === slug) ||
    null;

  const teacher =
    matchedTeacher ||
    (slug
      ? {
          id: normalizedSlug || slug,
          slug: normalizedSlug || slug,
          full_name: formatSlugName(slug),
          subject: unlistedSubject || "Mata Pelajaran",
          email: unlistedEmail || "",
          nip: unlistedNip || "",
          isUnlistedDraft: true,
        }
      : null);

  async function loadGuruData(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, tchRows, clsRows, stdRows, asgRows, subRows, attRows] =
        await Promise.all([
          syncPull(TABLES.schoolSettings, null, false),
          syncPull(TABLES.teachers, "created_at", false),
          syncPull(TABLES.classes, "created_at", false),
          syncPull(TABLES.students, "created_at", false),
          syncPull(TABLES.assignments, "created_at", false),
          syncPull(TABLES.submissions, "submitted_at", false),
          syncPull(TABLES.attendanceLogs, "created_at", false),
        ]);

      const cfg =
        cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });

      setTeachers(tchRows);
      setClasses(clsRows);
      setStudents(stdRows);
      setAssignments(asgRows);
      setSubmissions(subRows);
      setAttendanceLogs(attRows);

      const foundTch =
        tchRows.find(
          (t) =>
            String(t.slug || "").toLowerCase() === slug.toLowerCase() ||
            slugify(t.slug || "") === normalizedSlug ||
            slugify(t.full_name || "") === normalizedSlug
        ) || tchRows.find((t) => String(t.id || "") === slug);

      const defaultClsId = clsRows[0]?.id || "";
      setAssignmentForm((prev) => ({
        ...prev,
        subject: prev.subject || foundTch?.subject || "",
        class_id: prev.class_id || defaultClsId,
      }));
      setAttendanceClassId((prev) => prev || defaultClsId);

      if (showNotice) {
        setStatusMessage(
          foundTch
            ? "Halaman guru tersinkron dengan Supabase & Local Storage."
            : `Halaman pribadi guru "${formatSlugName(slug)}" siap dipakai & bisa disimpan ke LMS.`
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
    const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
      (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
    );
    if (cachedCfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cachedCfg });

    const tchCached = getLocalRows(TABLES.teachers);
    const clsCached = getLocalRows(TABLES.classes);
    setTeachers(tchCached);
    setClasses(clsCached);
    setStudents(getLocalRows(TABLES.students));
    setAssignments(getLocalRows(TABLES.assignments));
    setSubmissions(getLocalRows(TABLES.submissions));
    setAttendanceLogs(getLocalRows(TABLES.attendanceLogs));

    const matched =
      tchCached.find(
        (t) =>
          String(t.slug || "").toLowerCase() === slug.toLowerCase() ||
          slugify(t.slug || "") === normalizedSlug ||
          slugify(t.full_name || "") === normalizedSlug
      ) || tchCached.find((t) => String(t.id || "") === slug);

    const defaultClsId = clsCached[0]?.id || "";
    setAssignmentForm((prev) => ({
      ...prev,
      subject: prev.subject || matched?.subject || "",
      class_id: prev.class_id || defaultClsId,
    }));
    setAttendanceClassId((prev) => prev || defaultClsId);
    setUnlistedFullName(matched?.full_name || formatSlugName(slug));
    setUnlistedSubject(matched?.subject || "Mata Pelajaran");
    setUnlistedEmail(matched?.email || "");
    setUnlistedNip(matched?.nip || "");

    setQueueCount(getQueue().length);
    loadGuruData(true);
  }, [slug, normalizedSlug]);

  async function handleRegisterUnlistedTeacher(e) {
    e.preventDefault();
    if (!unlistedFullName.trim()) return;
    setLoading(true);
    try {
      const targetSlug =
        normalizedSlug || slugify(unlistedFullName.trim()) || `guru-${Date.now()}`;
      const created = await syncCreate(TABLES.teachers, {
        full_name: unlistedFullName.trim(),
        subject: unlistedSubject.trim() || "Mata Pelajaran",
        slug: targetSlug,
        email: unlistedEmail.trim(),
        nip: unlistedNip.trim(),
        password: "guru123",
      });
      setTeachers((prev) => [created, ...prev]);
      setAssignmentForm((prev) => ({
        ...prev,
        subject: prev.subject || created.subject || "",
      }));
      setStatusMessage(
        `Profil guru "${created.full_name}" berhasil disimpan & disinkronkan ke LMS.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setTeachers(getLocalRows(TABLES.teachers));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleChangeTeacherPassword(e) {
    e.preventDefault();
    if (!matchedTeacher?.id || !newPassword.trim()) return;
    setLoading(true);
    try {
      const updated = await syncUpdate(TABLES.teachers, matchedTeacher.id, {
        password: newPassword.trim(),
      });
      setTeachers((prev) =>
        prev.map((t) => (t.id === matchedTeacher.id ? updated : t))
      );
      setNewPassword("");
      setStatusMessage(
        "Password akun guru berhasil diperbarui & disinkronkan."
      );
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleCreateAssignment(e) {
    e.preventDefault();
    if (!assignmentForm.title.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.assignments, {
        title: assignmentForm.title.trim(),
        subject:
          assignmentForm.subject.trim() || teacher?.subject || "Umum",
        class_id: assignmentForm.class_id || null,
        teacher_id: matchedTeacher?.id || teacher?.id || null,
        due_date: assignmentForm.due_date || null,
        description: assignmentForm.description.trim(),
      });
      setAssignments((prev) => [created, ...prev]);
      setAssignmentForm((prev) => ({
        ...INITIAL_ASSIGNMENT,
        subject: teacher?.subject || prev.subject,
        class_id: prev.class_id,
      }));
      setStatusMessage(
        `Materi/tugas "${created.title}" berhasil diunggah & tersinkron ke Supabase & Local Storage.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setAssignments(getLocalRows(TABLES.assignments));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteAssignment(id) {
    setLoading(true);
    try {
      await syncDelete(TABLES.assignments, id);
      setAssignments((prev) => prev.filter((a) => a.id !== id));
      setStatusMessage("Materi/tugas dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setAssignments(getLocalRows(TABLES.assignments));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleSaveGrade(sub) {
    const draft = gradeDrafts[sub.id] || {
      score: sub.score ?? "",
      feedback: sub.feedback ?? "",
    };
    const parsedScore = draft.score === "" ? null : Number(draft.score);

    setLoading(true);
    try {
      const updated = await syncUpdate(TABLES.submissions, sub.id, {
        score: parsedScore,
        feedback: String(draft.feedback || "").trim(),
      });
      setSubmissions((prev) =>
        prev.map((row) => (row.id === sub.id ? updated : row))
      );
      setStatusMessage(
        "Nilai & feedback berhasil disimpan ke Supabase & Local Storage."
      );
    } catch (err) {
      setStatusMessage(err.message);
      setSubmissions(getLocalRows(TABLES.submissions));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  const classStudentsForAttendance = attendanceClassId
    ? students.filter((s) => s.class_id === attendanceClassId)
    : students;

  async function handleSaveAttendance(e) {
    e.preventDefault();
    if (classStudentsForAttendance.length === 0) return;
    setSavingAttendance(true);
    let saved = 0;

    for (const std of classStudentsForAttendance) {
      const statusVal = attendanceDrafts[std.id] || "Hadir";
      try {
        const created = await syncCreate(TABLES.attendanceLogs, {
          class_id: std.class_id || attendanceClassId || null,
          student_id: std.id,
          teacher_id: matchedTeacher?.id || teacher?.id || null,
          attendance_date: attendanceDate,
          status: statusVal,
          notes: "",
        });
        setAttendanceLogs((prev) => [created, ...prev]);
        saved += 1;
      } catch {
        setAttendanceLogs(getLocalRows(TABLES.attendanceLogs));
      }
    }

    setSavingAttendance(false);
    setQueueCount(getQueue().length);
    setStatusMessage(
      `Absensi tanggal ${attendanceDate} disimpan (${saved} siswa diproses ke Supabase & Local Storage).`
    );
  }

  function handleExportGradesExcel() {
    const exportRows = submissions.map((sub) => {
      const std = students.find((s) => s.id === sub.student_id);
      const asg = assignments.find((a) => a.id === sub.assignment_id);
      const cls = classes.find(
        (c) => c.id === (asg?.class_id || std?.class_id)
      );
      return {
        NIS: std?.nis || "-",
        Nama_Siswa: std?.full_name || "Siswa",
        Kelas: cls?.name || "-",
        Mapel: asg?.subject || teacher?.subject || "-",
        Tugas_Materi: asg?.title || "-",
        Nilai: sub.score ?? "",
        Feedback: sub.feedback || "",
        Link_atau_Foto: sub.file_url || "",
        Catatan_Siswa: sub.notes || "",
        Waktu_Kirim: sub.submitted_at
          ? new Date(sub.submitted_at).toLocaleString("id-ID")
          : "",
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(
      exportRows.length > 0
        ? exportRows
        : [
            {
              NIS: "-",
              Nama_Siswa: "Belum ada data nilai",
              Kelas: "-",
              Mapel: teacher?.subject || "-",
              Tugas_Materi: "-",
              Nilai: "",
              Feedback: "",
            },
          ]
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap Nilai");
    XLSX.writeFile(
      workbook,
      `rekap-nilai-${teacher?.slug || slug || "guru"}.xlsx`
    );
    setStatusMessage("File Excel (.xlsx) rekap nilai berhasil diunduh.");
  }

  async function handleFlushQueue() {
    setLoading(true);
    try {
      const res = await syncFlushQueue();
      setQueueCount(res.remaining);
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

  const teacherAssignments = matchedTeacher
    ? assignments.filter((a) => a.teacher_id === matchedTeacher.id)
    : teacher?.id
    ? assignments.filter((a) => a.teacher_id === teacher.id)
    : assignments;

  const teacherAssignmentIds = new Set(teacherAssignments.map((a) => a.id));
  const relatedSubmissions = submissions.filter((s) =>
    teacherAssignmentIds.has(s.assignment_id)
  );

  function getClassName(id) {
    return classes.find((c) => c.id === id)?.name || "Semua Kelas";
  }

  function getStudentName(id) {
    const std = students.find((s) => s.id === id);
    return std ? `${std.full_name} (${std.nis})` : "Siswa";
  }

  function getAssignmentTitle(id) {
    return (
      assignments.find((a) => a.id === id)?.title || "Materi / Tugas"
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
            <Link href="/" className="hover:underline">
              ← Beranda
            </Link>
            <span>/</span>
            <Link href="/ruang-belajar" className="hover:underline">
              Ruang Pembelajaran
            </Link>
            <span>/</span>
            <Link href="/literasi" className="hover:underline">
              Literasi
            </Link>
          </div>

          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {teacher
              ? `Ruang Guru — ${teacher.full_name}`
              : `Halaman Guru (${slug})`}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {school.school_name} • Mapel:{" "}
            <strong>{teacher?.subject || "-"}</strong> • Gmail Notifikasi:{" "}
            <strong>{teacher?.email || "Belum diatur"}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportGradesExcel}
            className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            Ekspor Nilai (.xlsx)
          </button>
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
            onClick={() => loadGuruData(true)}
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

      {!matchedTeacher && slug && (
        <section className="rounded-2xl border border-amber-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            Profil Guru Baru / Belum Terdaftar — Simpan ke LMS
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            URL pribadi <strong>/guru/{slug}</strong> sudah aktif. Simpan data
            guru berikut agar resmi masuk ke daftar pengajar & tersinkron ke
            Supabase & Local Storage.
          </p>
          <form
            onSubmit={handleRegisterUnlistedTeacher}
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <input
              type="text"
              placeholder="Nama Lengkap & Gelar"
              value={unlistedFullName}
              onChange={(e) => setUnlistedFullName(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
            />
            <input
              type="text"
              placeholder="Mata Pelajaran"
              value={unlistedSubject}
              onChange={(e) => setUnlistedSubject(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              placeholder="Gmail Guru (opsional)"
              value={unlistedEmail}
              onChange={(e) => setUnlistedEmail(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="NIP / NUPTK (opsional)"
              value={unlistedNip}
              onChange={(e) => setUnlistedNip(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="sm:col-span-2 lg:col-span-5">
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Simpan Profil Guru ke LMS
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Upload Materi / Tugas Baru untuk Kelas & Siswa
        </h2>

        <form
          onSubmit={handleCreateAssignment}
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="text"
            placeholder="Judul Materi / Tugas"
            value={assignmentForm.title}
            onChange={(e) =>
              setAssignmentForm({ ...assignmentForm, title: e.target.value })
            }
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />

          <input
            type="text"
            placeholder="Mata Pelajaran"
            value={assignmentForm.subject}
            onChange={(e) =>
              setAssignmentForm({ ...assignmentForm, subject: e.target.value })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <select
            value={assignmentForm.class_id}
            onChange={(e) =>
              setAssignmentForm({ ...assignmentForm, class_id: e.target.value })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Target: Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Target Kelas: {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={assignmentForm.due_date}
            onChange={(e) =>
              setAssignmentForm({
                ...assignmentForm,
                due_date: e.target.value,
              })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <textarea
            rows={3}
            placeholder="Instruksi materi, soal tugas, atau tautan referensi untuk siswa..."
            value={assignmentForm.description}
            onChange={(e) =>
              setAssignmentForm({
                ...assignmentForm,
                description: e.target.value,
              })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 lg:col-span-3"
          />

          <div className="sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              + Publikasikan Materi / Tugas
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Materi & Tugas yang Diunggah ({teacherAssignments.length})
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          {teacherAssignments.map((asg) => {
            const doneList = submissions.filter(
              (s) => s.assignment_id === asg.id
            );
            const targetStudents = asg.class_id
              ? students.filter((st) => st.class_id === asg.class_id)
              : students;
            const notYetCount = Math.max(
              targetStudents.length - doneList.length,
              0
            );
            const materiUrl = `/guru/${teacher?.slug || slug}/materi/${asg.id}`;

            return (
              <article
                key={asg.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                      Kelas: {getClassName(asg.class_id)} • {asg.subject || "-"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteAssignment(asg.id)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  </div>

                  <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                    {asg.title}
                  </h3>
                  {asg.description && (
                    <p className="mt-1.5 whitespace-pre-line text-sm text-slate-600">
                      {asg.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-3 text-xs">
                    <span className="rounded-md bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
                      Sudah Mengerjakan: {doneList.length}
                    </span>
                    <span className="rounded-md bg-rose-100 px-2.5 py-1 font-bold text-rose-800">
                      Belum Mengerjakan: {notYetCount}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-400">
                    {asg.due_date
                      ? `Tenggat: ${asg.due_date}`
                      : "Tanpa tenggat khusus"}
                  </span>
                  <Link
                    href={materiUrl}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Rekap Sudah vs Belum →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Daftar Pengumpulan & Penilaian Siswa ({relatedSubmissions.length})
        </h2>

        <div className="mt-4 space-y-3">
          {relatedSubmissions.map((sub) => {
            const draft = gradeDrafts[sub.id] || {
              score: sub.score ?? "",
              feedback: sub.feedback ?? "",
            };

            return (
              <div
                key={sub.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1 text-sm">
                  <p className="font-bold text-slate-900">
                    {getStudentName(sub.student_id)}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      — {getAssignmentTitle(sub.assignment_id)}
                    </span>
                  </p>
                  {sub.notes && (
                    <p className="text-xs text-slate-700">
                      Catatan/Jawaban: {sub.notes}
                    </p>
                  )}
                  {sub.file_url && (
                    <p className="text-xs">
                      Foto/Link:{" "}
                      <a
                        href={
                          sub.file_url.startsWith("http")
                            ? sub.file_url
                            : `https://${sub.file_url}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-emerald-700 underline break-all"
                      >
                        {sub.file_url}
                      </a>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="Nilai (0-100)"
                    value={draft.score}
                    onChange={(e) =>
                      setGradeDrafts((prev) => ({
                        ...prev,
                        [sub.id]: { ...draft, score: e.target.value },
                      }))
                    }
                    className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Feedback guru..."
                    value={draft.feedback}
                    onChange={(e) =>
                      setGradeDrafts((prev) => ({
                        ...prev,
                        [sub.id]: { ...draft, feedback: e.target.value },
                      }))
                    }
                    className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveGrade(sub)}
                    disabled={loading}
                    className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Simpan Nilai
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Absensi Siswa per Rombel ({attendanceLogs.length} catatan
              tersimpan)
            </h2>
            <p className="text-xs text-slate-500">
              Catat kehadiran siswa per tanggal dan rombel; tersinkron ke
              Supabase & Local Storage.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={attendanceClassId}
              onChange={(e) => setAttendanceClassId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Siswa</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <form onSubmit={handleSaveAttendance} className="space-y-3">
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {classStudentsForAttendance.map((std) => {
              const currentStatus = attendanceDrafts[std.id] || "Hadir";
              return (
                <div
                  key={std.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-bold text-slate-900">
                      {std.full_name}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      NIS: {std.nis}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ATTENDANCE_STATUSES.map((stLabel) => (
                      <button
                        key={stLabel}
                        type="button"
                        onClick={() =>
                          setAttendanceDrafts((prev) => ({
                            ...prev,
                            [std.id]: stLabel,
                          }))
                        }
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                          currentStatus === stLabel
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {stLabel}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {classStudentsForAttendance.length === 0 && (
              <div className="p-4 text-center text-xs text-slate-400">
                Belum ada siswa pada rombel ini.
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={
              savingAttendance || classStudentsForAttendance.length === 0
            }
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {savingAttendance
              ? "Menyimpan Absensi..."
              : "Simpan Absensi Hari Ini"}
          </button>
        </form>
      </section>

      {matchedTeacher && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            Pengaturan Password Akun Guru
          </h2>
          <form
            onSubmit={handleChangeTeacherPassword}
            className="mt-3 flex flex-wrap gap-2"
          >
            <input
              type="password"
              placeholder="Password baru akun guru..."
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-72"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Perbarui Password
            </button>
          </form>
        </section>
      )}
    </main>
  );
}

export default function GuruDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">Memuat halaman guru...</div>
      }
    >
      <GuruDetailContent />
    </Suspense>
  );
}