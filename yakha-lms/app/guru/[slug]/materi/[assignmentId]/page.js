"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { TABLES } from "@/lib/lmsSchema";
import {
  getLocalRows,
  getQueue,
  syncFlushQueue,
  syncPull,
  syncUpdate,
} from "@/lib/syncStore";

function MateriRekapContent() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const assignmentId = String(params?.assignmentId || "");

  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  const [gradeDrafts, setGradeDrafts] = useState({});
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Memuat rekap materi...");
  const [loading, setLoading] = useState(false);

  async function loadRekap(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [clsRows, tchRows, stdRows, asgRows, subRows] = await Promise.all([
        syncPull(TABLES.classes, "created_at", false),
        syncPull(TABLES.teachers, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
        syncPull(TABLES.assignments, "created_at", false),
        syncPull(TABLES.submissions, "submitted_at", false),
      ]);

      setClasses(clsRows);
      setTeachers(tchRows);
      setStudents(stdRows);
      setAssignments(asgRows);
      setSubmissions(subRows);

      if (showNotice) {
        setStatusMessage("Rekap Sudah vs Belum Mengerjakan tersinkron dengan Supabase & Local Storage.");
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
          setClasses(getLocalRows(TABLES.classes));
          setTeachers(getLocalRows(TABLES.teachers));
          setStudents(getLocalRows(TABLES.students));
          setAssignments(getLocalRows(TABLES.assignments));
          setSubmissions(getLocalRows(TABLES.submissions));
          setQueueCount(getQueue().length);
          loadRekap(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [assignmentId]);

  const assignment = assignments.find((a) => String(a.id) === assignmentId) || null;
  const teacher =
    teachers.find((t) => String(t.slug || "").toLowerCase() === slug.toLowerCase()) ||
    teachers.find((t) => t.id === assignment?.teacher_id) ||
    null;

  const targetClass = classes.find((c) => c.id === assignment?.class_id) || null;

  const targetStudents = assignment?.class_id
    ? students.filter((s) => s.class_id === assignment.class_id)
    : students;

  const taskSubmissions = submissions.filter(
    (sub) => String(sub.assignment_id) === assignmentId
  );

  const submittedStudentIds = new Set(taskSubmissions.map((sub) => sub.student_id));

  const doneStudents = targetStudents.filter((st) => submittedStudentIds.has(st.id));
  const notDoneStudents = targetStudents.filter((st) => !submittedStudentIds.has(st.id));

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
      setSubmissions((prev) => prev.map((row) => (row.id === sub.id ? updated : row)));
      setStatusMessage("Nilai & feedback berhasil disimpan ke Supabase & Local Storage.");
    } catch (err) {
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
        `Antrean diproses: ${res.flushed} tersinkron ke Supabase, sisa ${res.remaining} antrean.`
      );
      await loadRekap(false);
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-emerald-700">
            <Link href={`/guru/${teacher?.slug || slug}`} className="hover:underline">
              ← Kembali ke Halaman Guru
            </Link>
            <span>/</span>
            <Link href="/ruang-belajar" className="hover:underline">
              Ruang Pembelajaran
            </Link>
          </div>

          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Rekap Materi: {assignment?.title || "Detail Materi / Tugas"}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Guru: <strong>{teacher?.full_name || "-"}</strong> • Kelas Target:{" "}
            <strong>{targetClass?.name || "Semua Kelas"}</strong> • Mapel:{" "}
            <strong>{assignment?.subject || "-"}</strong>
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
            onClick={() => loadRekap(true)}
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

      {assignment?.description && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-xs font-bold uppercase text-slate-500">Instruksi Materi / Tugas</h2>
          <p className="mt-1.5 whitespace-pre-line text-sm text-slate-800">
            {assignment.description}
          </p>
        </section>
      )}

      {/* RINGKASAN ANGKA */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Total Siswa Sasaran</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{targetStudents.length}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-semibold text-emerald-700">Sudah Mengerjakan</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-800">{doneStudents.length}</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
          <p className="text-xs font-semibold text-rose-700">Belum Mengerjakan</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-800">{notDoneStudents.length}</p>
        </div>
      </section>

      {/* DUA KOLOM: SUDAH MENGERJAKAN VS BELUM MENGERJAKAN */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* SUDAH MENGERJAKAN */}
        <div className="rounded-2xl border border-emerald-200 bg-white p-5">
          <h2 className="text-lg font-bold text-emerald-800">
            Sudah Mengerjakan ({taskSubmissions.length} kiriman)
          </h2>

          <div className="mt-4 space-y-3">
            {taskSubmissions.map((sub) => {
              const std = students.find((s) => s.id === sub.student_id);
              const draft = gradeDrafts[sub.id] || {
                score: sub.score ?? "",
                feedback: sub.feedback ?? "",
              };

              return (
                <div
                  key={sub.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {std ? (
                        <Link href={`/siswa/${std.nis}`} className="hover:underline">
                          {std.full_name} ({std.nis})
                        </Link>
                      ) : (
                        "Siswa"
                      )}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                      Nilai: {sub.score !== null && sub.score !== undefined ? sub.score : "-"}
                    </span>
                  </div>

                  {sub.notes && <p className="text-slate-700">Jawaban/Catatan: {sub.notes}</p>}
                  {sub.file_url && (
                    <p>
                      Link:{" "}
                      <a
                        href={
                          sub.file_url.startsWith("http")
                            ? sub.file_url
                            : `https://${sub.file_url}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-emerald-700 underline"
                      >
                        {sub.file_url}
                      </a>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      placeholder="Nilai"
                      value={draft.score}
                      onChange={(e) =>
                        setGradeDrafts((prev) => ({
                          ...prev,
                          [sub.id]: { ...draft, score: e.target.value },
                        }))
                      }
                      className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Feedback..."
                      value={draft.feedback}
                      onChange={(e) =>
                        setGradeDrafts((prev) => ({
                          ...prev,
                          [sub.id]: { ...draft, feedback: e.target.value },
                        }))
                      }
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveGrade(sub)}
                      disabled={loading}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Simpan
                    </button>
                  </div>
                </div>
              );
            })}

            {taskSubmissions.length === 0 && (
              <p className="py-4 text-center text-xs text-slate-400">
                Belum ada siswa yang mengumpulkan materi ini.
              </p>
            )}
          </div>
        </div>

        {/* BELUM MENGERJAKAN */}
        <div className="rounded-2xl border border-rose-200 bg-white p-5">
          <h2 className="text-lg font-bold text-rose-800">
            Belum Mengerjakan ({notDoneStudents.length} siswa)
          </h2>

          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {notDoneStudents.map((st) => (
              <li key={st.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <Link href={`/siswa/${st.nis}`} className="font-bold text-slate-900 hover:underline">
                    {st.full_name}
                  </Link>
                  <span className="ml-2 text-xs text-slate-500">NIS: {st.nis}</span>
                </div>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                  Belum Kirim
                </span>
              </li>
            ))}

            {notDoneStudents.length === 0 && (
              <li className="py-6 text-center text-xs text-emerald-700 font-semibold">
                Semua siswa sasaran sudah mengerjakan materi ini!
              </li>
            )}
          </ul>
        </div>
      </section>
    </main>
  );
}

export default function MateriRekapPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Memuat rekap materi...</div>}>
      <MateriRekapContent />
    </Suspense>
  );
}