"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
import { uploadSubmissionPhoto } from "@/lib/storageUpload";
import {
  findStudentByIdentifier,
  getStudentDisplayName,
  matchesStudentSubmission,
} from "@/lib/studentIdentity";
import SyncStatusBanner from "@/components/SyncStatusBanner";

function formatStudentLabel(rawNis = "") {
  const clean = decodeURIComponent(String(rawNis || "")).trim();
  if (!clean) return "Siswa Baru";
  return clean
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function isSubmissionGraded(sub) {
  return (
    sub?.score !== null &&
    sub?.score !== undefined &&
    String(sub.score).trim() !== ""
  );
}

function SiswaDetailContent() {
  const params = useParams();
  const nisParam = decodeURIComponent(String(params?.nis || "")).trim();

  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  // Draf registrasi cepat jika siswa belum terdaftar di LMS
  const [draftFullName, setDraftFullName] = useState("");
  const [draftNis, setDraftNis] = useState("");
  const [draftClassId, setDraftClassId] = useState("");

  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [queueItems, setQueueItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState("Memuat halaman siswa...");
  const [loading, setLoading] = useState(false);

  async function loadSiswaData(showNotice = true) {
    setLoading(true);
    setQueueItems(getQueue());
    const errors = [];
    try {
      const results = await Promise.allSettled([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.classes, "created_at", false),
        syncPull(TABLES.teachers, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
        syncPull(TABLES.assignments, "created_at", false),
        syncPull(TABLES.submissions, "submitted_at", false),
      ]);

      const [cfgRes, clsRes, tchRes, stdRes, asgRes, subRes] = results;

      if (cfgRes.status === "fulfilled") {
        const cfgRows = cfgRes.value || [];
        const cfg =
          cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
        if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });
      } else {
        errors.push(cfgRes.reason?.message || "Gagal memuat pengaturan sekolah");
      }

      if (clsRes.status === "fulfilled") {
        setClasses(clsRes.value || []);
      } else {
        errors.push(clsRes.reason?.message || "Gagal memuat kelas");
      }

      if (tchRes.status === "fulfilled") {
        setTeachers(tchRes.value || []);
      } else {
        errors.push(tchRes.reason?.message || "Gagal memuat guru");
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

      if (subRes.status === "fulfilled") {
        setSubmissions(subRes.value || []);
      } else {
        errors.push(subRes.reason?.message || "Gagal memuat pengumpulan tugas");
      }

      if (showNotice) {
        setStatusMessage(
          errors.length === 0
            ? "Halaman siswa tersinkron dengan Supabase & Local Storage."
            : `Sebagian data tersinkron. Catatan: ${errors.join(" | ")}`
        );
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueItems(getQueue());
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
      
          const cachedClasses = getLocalRows(TABLES.classes);
          setClasses(cachedClasses);
          setTeachers(getLocalRows(TABLES.teachers));
          setStudents(getLocalRows(TABLES.students));
          setAssignments(getLocalRows(TABLES.assignments));
          setSubmissions(getLocalRows(TABLES.submissions));
          setQueueItems(getQueue());
      
          setDraftFullName(formatStudentLabel(nisParam));
          setDraftNis(nisParam);
          setDraftClassId((prev) => prev || cachedClasses[0]?.id || "");
      
          loadSiswaData(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [nisParam]);

  const registeredStudent = useMemo(
    () => findStudentByIdentifier(students, nisParam),
    [students, nisParam]
  );

  const student =
    registeredStudent ||
    (nisParam
      ? {
          id: `siswa-draft-${nisParam}`,
          nis: nisParam,
          full_name: formatStudentLabel(nisParam),
          class_id: draftClassId || classes[0]?.id || "",
          isUnlistedDraft: true,
        }
      : null);

  const studentClass = classes.find((c) => c.id === student?.class_id) || null;

  const availableAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (!a.class_id) return true;
      if (!student?.class_id) return true;
      return a.class_id === student.class_id;
    });
  }, [assignments, student]);

  const mySubmissions = useMemo(() => {
    if (!student) return [];
    return submissions.filter((sub) => matchesStudentSubmission(sub, student));
  }, [submissions, student]);

  const stats = useMemo(() => {
    const submittedIds = new Set(mySubmissions.map((s) => s.assignment_id));
    const completedCount = availableAssignments.filter((a) =>
      submittedIds.has(a.id)
    ).length;
    const gradedCount = mySubmissions.filter((s) => isSubmissionGraded(s)).length;
    return {
      totalAvailable: availableAssignments.length,
      completedCount,
      gradedCount,
    };
  }, [availableAssignments, mySubmissions]);

  async function handleRegisterStudentProfile(e) {
    e.preventDefault();
    if (!draftFullName.trim()) return;
    const cleanNis = draftNis.trim() || nisParam || `NIS-${Date.now()}`;

    const duplicate = findStudentByIdentifier(students, cleanNis);
    if (duplicate) {
      setStatusMessage(
        `NIS "${cleanNis}" sudah terdaftar atas nama ${getStudentDisplayName(duplicate)}.`
      );
      return;
    }

    setLoading(true);
    try {
      const created = await syncCreate(TABLES.students, {
        nis: cleanNis,
        full_name: draftFullName.trim(),
        class_id: draftClassId || classes[0]?.id || null,
        password: "siswa123",
      });
      setStudents((prev) => [created, ...prev]);
      setStatusMessage(
        `Profil pribadi siswa "${created.full_name}" (NIS: ${created.nis}) berhasil didaftarkan & disinkronkan.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setStudents(getLocalRows(TABLES.students));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const publicUrl = await uploadSubmissionPhoto(
        file,
        `siswa-${student?.nis || "umum"}`
      );
      if (publicUrl) {
        setFileUrl(publicUrl);
        setStatusMessage(
          "Foto tugas dari HP berhasil diunggah ke Supabase Storage."
        );
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmitAssignment(e) {
    e.preventDefault();
    const targetAsg =
      availableAssignments.find((a) => a.id === selectedAssignmentId) ||
      availableAssignments[0] ||
      null;
    const targetAsgId = targetAsg?.id;

    if (!student?.id || !targetAsgId) {
      setStatusMessage("Pilih tugas yang tersedia terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const created = await syncCreate(TABLES.submissions, {
        assignment_id: targetAsgId,
        student_id: student.id,
        file_url: fileUrl.trim(),
        notes: notes.trim(),
        score: null,
        feedback: "",
      });
      setSubmissions((prev) => [created, ...prev]);

      const ownerTeacher = teachers.find((t) => t.id === targetAsg?.teacher_id);
      let notifInfo = "";
      if (ownerTeacher?.email) {
        try {
          const res = await fetch("/api/notify-teacher", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              teacherEmail: ownerTeacher.email,
              teacherName: ownerTeacher.full_name,
              studentName: getStudentDisplayName(student),
              studentNis: student.nis,
              assignmentTitle: targetAsg.title,
              notes: notes.trim(),
              fileUrl: fileUrl.trim(),
            }),
          });
          const data = await res.json();
          notifInfo = data?.sent
            ? ` • Notifikasi Gmail terkirim ke ${ownerTeacher.email}.`
            : ` • Gmail guru: ${ownerTeacher.email}.`;
        } catch {
          notifInfo = ` • Gmail guru: ${ownerTeacher.email}.`;
        }
      }

      setFileUrl("");
      setNotes("");
      setStatusMessage(
        `Tugas berhasil dikirim & tersinkron ke Supabase & Local Storage.${notifInfo}`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setSubmissions(getLocalRows(TABLES.submissions));
    } finally {
      setQueueItems(getQueue());
      setLoading(false);
    }
  }

  async function handleChangeStudentPassword(e) {
    e.preventDefault();
    if (!registeredStudent?.id || !newPassword.trim()) return;
    setLoading(true);
    try {
      const updated = await syncUpdate(TABLES.students, registeredStudent.id, {
        password: newPassword.trim(),
      });
      setStudents((prev) =>
        prev.map((s) => (s.id === registeredStudent.id ? updated : s))
      );
      setNewPassword("");
      setStatusMessage(
        "Password akun siswa berhasil diperbarui & disinkronkan."
      );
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
      await loadSiswaData(false);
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

  function getTeacherName(teacherId) {
    return (
      teachers.find((t) => t.id === teacherId)?.full_name || "Guru Mapel"
    );
  }

  function getTargetLabel(classId) {
    if (!classId) return "Semua Siswa / Semua Kelas";
    const cls = classes.find((c) => c.id === classId);
    return cls ? `Kelas ${cls.name}` : "Kelas Tertentu";
  }

  function getAssignmentTitle(assignmentId) {
    return (
      assignments.find((a) => a.id === assignmentId)?.title || "Tugas"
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
            <Link href="/siswa" className="hover:underline">
              Portal Siswa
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
            {student
              ? `Halaman Siswa — ${getStudentDisplayName(student)}`
              : `Halaman Siswa (${nisParam})`}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {school.school_name} • NIS:{" "}
            <strong>{student?.nis || nisParam || "-"}</strong> • Rombel:{" "}
            <strong>{studentClass?.name || "Tanpa Rombel"}</strong> • URL:{" "}
            <code>/siswa/{nisParam}</code>
          </p>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Tugas Tersedia</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {stats.totalAvailable}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-semibold text-emerald-800">
            Sudah Dikumpulkan
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {stats.completedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Sudah Dinilai</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {stats.gradedCount}
          </p>
        </div>
      </section>

      <SyncStatusBanner
        statusMessage={statusMessage}
        queueItems={queueItems}
        loading={loading}
        onSyncNow={() => loadSiswaData(true)}
        onFlushQueue={handleFlushQueue}
        onClearQueue={handleClearQueue}
      />

      {!registeredStudent && nisParam && (
        <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Siswa Belum Terdaftar di LMS — Daftarkan Profil Pribadi Ini
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Halaman pribadi untuk NIS/ID <strong>{nisParam}</strong> sudah aktif.
            Simpan identitas berikut agar masuk ke daftar siswa & tersinkron ke
            Supabase & Local Storage.
          </p>
          <form
            onSubmit={handleRegisterStudentProfile}
            className="mt-3 grid gap-3 sm:grid-cols-4"
          >
            <input
              type="text"
              placeholder="Nama Lengkap Siswa"
              value={draftFullName}
              onChange={(e) => setDraftFullName(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="NIS Siswa"
              value={draftNis}
              onChange={(e) => setDraftNis(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={draftClassId}
              onChange={(e) => setDraftClassId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Pilih Rombel / Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Simpan Profil Siswa
            </button>
          </form>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Tugas yang Tersedia & Target Penerima ({availableAssignments.length})
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          {availableAssignments.map((asg) => {
            const subForAsg = mySubmissions.find(
              (s) => s.assignment_id === asg.id
            );
            const alreadyDone = Boolean(subForAsg);
            const graded = isSubmissionGraded(subForAsg);
            return (
              <article
                key={asg.id}
                className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                    Tertuju: {getTargetLabel(asg.class_id)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      graded
                        ? "bg-blue-100 text-blue-800"
                        : alreadyDone
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {graded
                      ? `Dinilai: ${subForAsg.score}`
                      : alreadyDone
                      ? "Sudah Dikirim"
                      : "Belum Dikirim"}
                  </span>
                </div>

                <h3 className="text-lg font-bold text-slate-900">{asg.title}</h3>
                <p className="text-xs text-slate-500">
                  Guru: <strong>{getTeacherName(asg.teacher_id)}</strong> •
                  Mapel: {asg.subject || "-"}
                </p>
                {asg.description && (
                  <p className="whitespace-pre-line text-sm text-slate-700">
                    {asg.description}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-900">
            Kirim / Upload Tugas
          </h2>
          <form onSubmit={handleSubmitAssignment} className="mt-4 space-y-3">
            <select
              value={selectedAssignmentId || availableAssignments[0]?.id || ""}
              onChange={(e) => setSelectedAssignmentId(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Pilih Tugas...</option>
              {availableAssignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({getTargetLabel(a.class_id)})
                </option>
              ))}
            </select>

            <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3">
              <label className="block text-xs font-bold text-emerald-900">
                Foto Tugas dari Kamera atau Galeri HP
              </label>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                disabled={uploadingPhoto}
                className="mt-1.5 block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-600 file:px-3 py-1.5 file:text-xs file:font-bold file:text-white"
              />
              {uploadingPhoto && (
                <p className="mt-1 text-xs font-semibold text-emerald-700">
                  Mengunggah foto ke Supabase Storage...
                </p>
              )}
            </div>

            <input
              type="text"
              placeholder="Link file / foto / dokumen tugas (opsional)"
              value={fileUrl}
              onChange={(e) => setFileUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />

            <textarea
              rows={3}
              placeholder="Jawaban atau catatan tugas siswa..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />

            <button
              type="submit"
              disabled={loading || uploadingPhoto || !student}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Kirim Tugas
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-900">
            Tugas yang Sudah Diunggah ({mySubmissions.length})
          </h2>

          <ul className="mt-4 space-y-3">
            {mySubmissions.map((sub) => {
              const asg = assignments.find((a) => a.id === sub.assignment_id);
              return (
                <li
                  key={sub.id}
                  className="rounded-xl border border-slate-200 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                    <span className="text-sm">
                      {getAssignmentTitle(sub.assignment_id)}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5">
                      Nilai: {isSubmissionGraded(sub) ? sub.score : "-"}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-500">
                    Tertuju kepada:{" "}
                    <strong>{getTargetLabel(asg?.class_id)}</strong> - Guru:{" "}
                    {getTeacherName(asg?.teacher_id)}
                  </p>
                  {sub.notes && (
                    <p className="mt-1 text-slate-700">Jawaban: {sub.notes}</p>
                  )}
                  {sub.file_url && (
                    <p className="mt-1">
                      Foto/Link:{" "}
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
                  {sub.feedback && (
                    <p className="mt-1 rounded-md bg-emerald-50 p-2 font-medium text-emerald-800">
                      Feedback Guru: {sub.feedback}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {registeredStudent && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            Pengaturan Password Akun Siswa
          </h2>
          <form
            onSubmit={handleChangeStudentPassword}
            className="mt-3 flex flex-wrap gap-2"
          >
            <input
              type="password"
              placeholder="Password baru akun siswa..."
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

export default function SiswaDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Memuat halaman siswa...
        </div>
      }
    >
      <SiswaDetailContent />
    </Suspense>
  );
}