"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthGate, { clearYakhaSession } from "@/components/AuthGate";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import {
  getLocalRows,
  getQueue,
  syncCreate,
  syncFlushQueue,
  syncPull,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";
import { uploadSubmissionPhoto } from "@/lib/storageUpload";

export default function RuangBelajarPage() {
  const router = useRouter();
  const [school, setSchool] = useState(DEFAULT_SCHOOL_SETTINGS);
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [session, setSession] = useState(null);
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat ruang pembelajaran..."
  );
  const [loading, setLoading] = useState(false);

  const isAuthenticated = Boolean(session?.role);
  const canSubmitTask =
    session?.role === "siswa" ||
    session?.role === "guru" ||
    session?.role === "admin";

  const loadRuangBelajar = useCallback(async (showNotice = true) => {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, clsRows, tchRows, stdRows, asgRows, subRows] =
        await Promise.all([
          syncPull(TABLES.schoolSettings, null, false),
          syncPull(TABLES.classes, "created_at", false),
          syncPull(TABLES.teachers, "created_at", false),
          syncPull(TABLES.students, "created_at", false),
          syncPull(TABLES.assignments, "created_at", false),
          syncPull(TABLES.submissions, "submitted_at", false),
        ]);

      const cfg =
        cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cfg });

      setClasses(clsRows);
      setTeachers(tchRows);
      setStudents(stdRows);
      setAssignments(asgRows);
      setSubmissions(subRows);

      const currentSession = getActiveSession();
      if (currentSession?.role === "siswa" && currentSession.id) {
        setSelectedStudentId(currentSession.id);
        if (currentSession.class_id) {
          setSelectedClassId((prev) => prev || currentSession.class_id);
        }
      }

      if (showNotice) {
        setStatusMessage(
          "Ruang pembelajaran tersinkron dengan Supabase & Local Storage."
        );
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let activeFlag = true;
    const timer = setTimeout(() => {
      if (!activeFlag) return;
      const active = getActiveSession();
      setSession(active);

      const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cachedCfg) setSchool({ ...DEFAULT_SCHOOL_SETTINGS, ...cachedCfg });
      setClasses(getLocalRows(TABLES.classes));
      setTeachers(getLocalRows(TABLES.teachers));
      setStudents(getLocalRows(TABLES.students));
      setAssignments(getLocalRows(TABLES.assignments));
      setSubmissions(getLocalRows(TABLES.submissions));

      if (active?.role === "siswa" && active.id) {
        setSelectedStudentId(active.id);
        if (active.class_id) setSelectedClassId(active.class_id);
      }

      setQueueCount(getQueue().length);
      void loadRuangBelajar(true);
    }, 0);

    return () => {
      activeFlag = false;
      clearTimeout(timer);
    };
  }, [loadRuangBelajar]);

  const visibleAssignments = selectedClassId
    ? assignments.filter(
        (a) => a.class_id === selectedClassId || !a.class_id
      )
    : assignments;

  const activeAssignment =
    visibleAssignments.find((a) => a.id === selectedAssignmentId) ||
    visibleAssignments[0] ||
    null;

  const eligibleStudents = activeAssignment?.class_id
    ? students.filter((s) => s.class_id === activeAssignment.class_id)
    : selectedClassId
    ? students.filter((s) => s.class_id === selectedClassId)
    : students;

  async function handlePhotoUpload(e) {
    if (!isAuthenticated || !canSubmitTask) {
      setStatusMessage(
        "Masuk akun terlebih dahulu sebelum mengunggah foto tugas."
      );
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const publicUrl = await uploadSubmissionPhoto(file, "ruang-belajar");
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

  async function handleSubmitTask(e) {
    e.preventDefault();
    if (!isAuthenticated || !canSubmitTask) {
      setStatusMessage(
        "Silakan masuk akun terlebih dahulu untuk mengirim tugas."
      );
      return;
    }

    const targetAsg =
      activeAssignment ||
      assignments.find((a) => a.id === selectedAssignmentId);
    const targetAsgId = targetAsg?.id;
    const targetStd =
      students.find((s) => s.id === selectedStudentId) ||
      eligibleStudents[0] ||
      null;
    const targetStdId = targetStd?.id;

    if (!targetAsgId || !targetStdId) {
      setStatusMessage("Pilih materi/tugas dan nama siswa terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const created = await syncCreate(TABLES.submissions, {
        assignment_id: targetAsgId,
        student_id: targetStdId,
        file_url: fileUrl.trim(),
        notes: notes.trim(),
        score: null,
        feedback: "",
      });
      setSubmissions((prev) => [created, ...prev]);

      const ownerTeacher = teachers.find(
        (t) => t.id === targetAsg?.teacher_id
      );
      let notifInfo = "";
      if (ownerTeacher?.email) {
        try {
          const res = await fetch("/api/notify-teacher", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              teacherEmail: ownerTeacher.email,
              teacherName: ownerTeacher.full_name,
              studentName: targetStd.full_name,
              studentNis: targetStd.nis,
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
        `Tugas siswa tersinkron ke Supabase & Local Storage.${notifInfo}`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setSubmissions(getLocalRows(TABLES.submissions));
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
      await loadRuangBelajar(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    clearYakhaSession();
    router.push("/login");
  }

  function getTeacherById(id) {
    return teachers.find((t) => t.id === id);
  }

  function getClassName(id) {
    return classes.find((c) => c.id === id)?.name || "Semua Kelas";
  }

  function getStudentById(id) {
    return students.find((s) => s.id === id);
  }

  function getAssignmentById(id) {
    return assignments.find((a) => a.id === id);
  }

  return (
    <AuthGate requireAuth>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
              <Link href="/" className="hover:underline">
                ← Beranda
              </Link>
              <span>/</span>
              <Link href="/literasi" className="hover:underline">
                Kumpulan Literasi
              </Link>
              <span>/</span>
              <Link href="/profil-sekolah" className="hover:underline">
                Data &amp; Program Sekolah
              </Link>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Ruang Pembelajaran — {school.school_name}
            </h1>
            {session && (
              <p className="text-xs text-slate-500">
                Sesi aktif: <strong>{session.displayName}</strong> (
                {session.role})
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
              onClick={() => loadRuangBelajar(true)}
              disabled={loading}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Sync Ulang
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              Keluar Akun
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          <strong>Status:</strong> {statusMessage}
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Filter Kelas / Rombel
              </h2>
              <p className="text-xs text-slate-500">
                Pilih kelas untuk menyaring materi dan pengumpulan tugas siswa.
              </p>
            </div>

            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold sm:w-64"
            >
              <option value="">Semua Kelas / Rombel</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Materi &amp; Tugas Pembelajaran ({visibleAssignments.length})
          </h2>

          <div className="grid gap-4 md:grid-cols-2">
            {visibleAssignments.map((asg) => {
              const teacher = getTeacherById(asg.teacher_id);
              const totalDone = submissions.filter(
                (s) => s.assignment_id === asg.id
              ).length;
              const totalTarget = asg.class_id
                ? students.filter((st) => st.class_id === asg.class_id).length
                : students.length;

              return (
                <article
                  key={asg.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                        {asg.subject || "Mata Pelajaran"} •{" "}
                        {getClassName(asg.class_id)}
                      </span>
                      <span className="text-xs text-slate-500">
                        Terkumpul: <strong>{totalDone}</strong> / {totalTarget}{" "}
                        siswa
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                      {asg.title}
                    </h3>
                    {asg.description && (
                      <p className="mt-1.5 whitespace-pre-line text-sm text-slate-600">
                        {asg.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">
                      Guru:{" "}
                      {teacher ? (
                        <Link
                          href={`/guru/${teacher.slug}`}
                          className="font-bold text-slate-900 hover:underline"
                        >
                          {teacher.full_name}
                        </Link>
                      ) : (
                        "-"
                      )}
                    </span>

                    {teacher?.slug && (
                      <Link
                        href={`/guru/${teacher.slug}/materi/${asg.id}`}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                      >
                        Rekap Sudah &amp; Belum →
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">
            Pengumpulan Tugas Siswa
          </h2>

          {isAuthenticated && canSubmitTask ? (
            <form
              onSubmit={handleSubmitTask}
              className="mt-4 grid gap-3 sm:grid-cols-2"
            >
              <select
                value={activeAssignment?.id || selectedAssignmentId}
                onChange={(e) => setSelectedAssignmentId(e.target.value)}
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Pilih Materi / Tugas...</option>
                {visibleAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({getClassName(a.class_id)})
                  </option>
                ))}
              </select>

              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Pilih Siswa Pengirim...</option>
                {eligibleStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} ({st.nis})
                  </option>
                ))}
              </select>

              <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3 sm:col-span-2">
                <label className="block text-xs font-bold text-emerald-900">
                  Ambil Foto / Pilih Gambar dari Kamera atau Galeri HP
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
                placeholder="Tautan / URL file tugas (otomatis terisi setelah upload foto atau isi link)"
                value={fileUrl}
                onChange={(e) => setFileUrl(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />

              <textarea
                rows={3}
                placeholder="Jawaban teks atau catatan pengumpulan tugas siswa..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={loading || uploadingPhoto}
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Kirim Tugas
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              Silakan masuk akun terlebih dahulu untuk mengirim tugas siswa.
            </div>
          )}

          <div className="mt-6">
            <h3 className="text-sm font-bold text-slate-900">
              Riwayat Pengumpulan &amp; Nilai Terbaru ({submissions.length})
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Siswa</th>
                    <th className="py-2 pr-4">Tugas / Materi</th>
                    <th className="py-2 pr-4">Jawaban / Foto / Link</th>
                    <th className="py-2 pr-4">Nilai</th>
                    <th className="py-2">Feedback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {submissions.slice(0, 25).map((sub) => {
                    const std = getStudentById(sub.student_id);
                    const asg = getAssignmentById(sub.assignment_id);
                    return (
                      <tr key={sub.id}>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">
                          {std ? (
                            <Link
                              href={`/siswa/${std.nis}`}
                              className="hover:underline"
                            >
                              {std.full_name}
                            </Link>
                          ) : (
                            "Siswa"
                          )}
                        </td>
                        <td className="py-2.5 pr-4">{asg?.title || "-"}</td>
                        <td className="py-2.5 pr-4 text-xs">
                          {sub.notes && (
                            <p className="text-slate-700">{sub.notes}</p>
                          )}
                          {sub.file_url && (
                            <a
                              href={
                                sub.file_url.startsWith("http")
                                  ? sub.file_url
                                  : `https://${sub.file_url}`
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="break-all text-emerald-700 underline"
                            >
                              {sub.file_url}
                            </a>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 font-bold">
                          {sub.score !== null && sub.score !== undefined
                            ? sub.score
                            : "-"}
                        </td>
                        <td className="py-2.5 text-xs text-slate-600">
                          {sub.feedback || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </AuthGate>
  );
}