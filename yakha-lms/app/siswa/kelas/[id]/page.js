"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { TABLES } from "@/lib/lmsSchema";
import {
  clearQueue,
  getLocalRows,
  getQueue,
  syncCreate,
  syncFlushQueue,
  syncPull,
} from "@/lib/syncStore";
import { uploadSubmissionPhoto } from "@/lib/storageUpload";
import SyncStatusBanner from "@/components/SyncStatusBanner";

const INITIAL_SUBMISSION_FORM = {
  assignment_id: "",
  student_id: "",
  file_url: "",
  notes: "",
};

function SiswaKelasContent() {
  const params = useParams();
  const classId = Array.isArray(params?.id) ? params.id[0] : params?.id;

  const [classItem, setClassItem] = useState(null);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  const [form, setForm] = useState(INITIAL_SUBMISSION_FORM);
  const [queueItems, setQueueItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState("Memuat data kelas...");
  const [loading, setLoading] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const loadKelasData = useCallback(
    async (showNotice = true) => {
      if (!classId) return;
      setLoading(true);
      setQueueItems(getQueue());
      const errors = [];

      try {
        const [clsRes, stdRes, asgRes, subRes] = await Promise.allSettled([
          syncPull(TABLES.classes, "created_at", false),
          syncPull(TABLES.students, "created_at", false),
          syncPull(TABLES.assignments, "created_at", false),
          syncPull(TABLES.submissions, "submitted_at", false),
        ]);

        const clsRows = clsRes.status === "fulfilled" ? clsRes.value || [] : [];
        const stdRows = stdRes.status === "fulfilled" ? stdRes.value || [] : [];
        const asgRows = asgRes.status === "fulfilled" ? asgRes.value || [] : [];
        const subRows = subRes.status === "fulfilled" ? subRes.value || [] : [];

        if (clsRes.status !== "fulfilled") {
          errors.push(clsRes.reason?.message || "Gagal memuat kelas");
        }
        if (stdRes.status !== "fulfilled") {
          errors.push(stdRes.reason?.message || "Gagal memuat siswa");
        }
        if (asgRes.status !== "fulfilled") {
          errors.push(asgRes.reason?.message || "Gagal memuat tugas");
        }
        if (subRes.status !== "fulfilled") {
          errors.push(subRes.reason?.message || "Gagal memuat pengumpulan tugas");
        }

        const matchedClass = clsRows.find((c) => c.id === classId) || null;
        const classStudents = stdRows.filter((s) => s.class_id === classId);
        const classAssignments = asgRows.filter((a) => a.class_id === classId);

        setClassItem(matchedClass);
        setStudents(classStudents);
        setAssignments(classAssignments);
        setSubmissions(subRows);

        setForm((prev) => ({
          ...prev,
          assignment_id: prev.assignment_id || classAssignments[0]?.id || "",
          student_id: prev.student_id || classStudents[0]?.id || "",
        }));

        if (showNotice) {
          if (errors.length > 0) {
            setStatusMessage(
              `Sebagian data tersinkron. Catatan: ${errors.join(" | ")}`
            );
          } else {
            setStatusMessage(
              matchedClass
                ? `Data Kelas ${matchedClass.name} tersinkron dengan Supabase & Local Storage.`
                : `Kelas dengan ID "${classId}" tidak ditemukan.`
            );
          }
        }
      } catch (err) {
        setStatusMessage(err.message);
      } finally {
        setQueueItems(getQueue());
        setLoading(false);
      }
    },
    [classId]
  );

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
          const cachedClasses = getLocalRows(TABLES.classes);
          const cachedStudents = getLocalRows(TABLES.students).filter(
            (s) => s.class_id === classId
          );
          const cachedAssignments = getLocalRows(TABLES.assignments).filter(
            (a) => a.class_id === classId
          );
          setClassItem(cachedClasses.find((c) => c.id === classId) || null);
          setStudents(cachedStudents);
          setAssignments(cachedAssignments);
          setSubmissions(getLocalRows(TABLES.submissions));
          setQueueItems(getQueue());
          loadKelasData(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [classId, loadKelasData]);

  async function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const publicUrl = await uploadSubmissionPhoto(
        file,
        `kelas-${classId || "umum"}`
      );
      if (publicUrl) {
        setForm((prev) => ({ ...prev, file_url: publicUrl }));
        setStatusMessage("Foto tugas berhasil diunggah ke Supabase Storage.");
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmitAssignment(e) {
    e.preventDefault();
    if (!form.assignment_id || !form.student_id) return;
    setLoading(true);

    const payload = {
      assignment_id: form.assignment_id,
      student_id: form.student_id,
      file_url: form.file_url.trim() || null,
      notes: form.notes.trim(),
    };

    try {
      const created = await syncCreate(TABLES.submissions, payload);
      setSubmissions((prev) => [created, ...prev]);
      setForm((prev) => ({
        ...prev,
        file_url: "",
        notes: "",
      }));
      setStatusMessage(
        "Tugas siswa berhasil dikirim ke Supabase & Local Storage."
      );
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
      await loadKelasData(false);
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

  const assignmentIdsInClass = new Set(assignments.map((a) => a.id));
  const classSubmissions = submissions.filter((s) =>
    assignmentIdsInClass.has(s.assignment_id)
  );

  function getStudentName(studentId) {
    return (
      students.find((s) => s.id === studentId)?.full_name || "Siswa"
    );
  }

  function getAssignmentTitle(assignmentId) {
    return (
      assignments.find((a) => a.id === assignmentId)?.title || "Tugas"
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-3 text-sm font-medium text-emerald-700">
            <Link href="/siswa" className="hover:underline">
              ← Daftar Kelas
            </Link>
            <span>/</span>
            <Link href="/" className="hover:underline">
              Beranda
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {classItem ? `Kelas ${classItem.name}` : `Kelas: ${classId || ""}`}
          </h1>
          {classItem && (
            <p className="text-xs text-slate-500">
              Tingkat {classItem.grade_level} • Tahun Ajaran{" "}
              {classItem.academic_year}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4">
        <SyncStatusBanner
          statusMessage={statusMessage}
          queueItems={queueItems}
          loading={loading}
          onSyncNow={() => loadKelasData(true)}
          onFlushQueue={handleFlushQueue}
          onClearQueue={handleClearQueue}
        />
      </div>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Siswa Kelas ({students.length})
          </h2>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {students.map((std) => (
            <Link
              key={std.id}
              href={`/siswa/profil/${std.id}`}
              className="rounded-xl border border-slate-200 p-4 transition hover:border-emerald-500"
            >
              <p className="font-bold text-slate-900">
                {std.full_name || "Nama Siswa"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                NIS: {std.nis || "-"}
              </p>
              <p className="mt-3 text-xs font-semibold text-emerald-700">
                Buka Halaman Siswa →
              </p>
            </Link>
          ))}

          {students.length === 0 && (
            <p className="col-span-full py-4 text-center text-sm text-slate-400">
              Belum ada data siswa terdaftar di kelas ini.
            </p>
          )}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          1. Tugas Aktif di Kelas
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {assignments.map((asg) => (
            <div
              key={asg.id}
              className="rounded-xl border border-slate-200 p-4"
            >
              <p className="text-xs font-semibold uppercase text-emerald-700">
                {asg.subject}
              </p>
              <h3 className="mt-1 font-bold text-slate-900">{asg.title}</h3>
              {asg.description && (
                <p className="mt-1 text-sm text-slate-600">
                  {asg.description}
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Tenggat:{" "}
                {asg.due_date
                  ? new Date(asg.due_date).toLocaleString("id-ID")
                  : "Tidak diatur"}
              </p>
            </div>
          ))}
          {assignments.length === 0 && (
            <p className="col-span-full py-4 text-center text-sm text-slate-400">
              Belum ada tugas untuk kelas ini.
            </p>
          )}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          2. Pengumpulan Tugas Siswa
        </h2>
        <form
          onSubmit={handleSubmitAssignment}
          className="mt-4 grid gap-3 sm:grid-cols-2"
        >
          <select
            value={form.assignment_id}
            onChange={(e) =>
              setForm({ ...form, assignment_id: e.target.value })
            }
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Pilih Tugas</option>
            {assignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.subject})
              </option>
            ))}
          </select>

          <select
            value={form.student_id}
            onChange={(e) => setForm({ ...form, student_id: e.target.value })}
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Pilih Nama Siswa</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.nis})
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
            placeholder="Tautan / URL file tugas (opsional)"
            value={form.file_url}
            onChange={(e) => setForm({ ...form, file_url: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />

          <textarea
            rows={3}
            placeholder="Catatan atau jawaban singkat siswa..."
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={
                loading ||
                uploadingPhoto ||
                assignments.length === 0 ||
                students.length === 0
              }
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Kirim Tugas
            </button>
          </div>
        </form>

        <div className="mt-6 overflow-x-auto">
          <h3 className="text-sm font-bold text-slate-800">
            Riwayat Pengumpulan & Nilai Kelas
          </h3>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-4">Siswa</th>
                <th className="py-2 pr-4">Tugas</th>
                <th className="py-2 pr-4">Catatan / Link</th>
                <th className="py-2 pr-4">Nilai</th>
                <th className="py-2">Feedback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classSubmissions.map((sub) => (
                <tr key={sub.id}>
                  <td className="py-2.5 pr-4 font-medium">
                    {getStudentName(sub.student_id)}
                  </td>
                  <td className="py-2.5 pr-4">
                    {getAssignmentTitle(sub.assignment_id)}
                  </td>
                  <td className="py-2.5 pr-4 text-xs">
                    {sub.notes && <p>{sub.notes}</p>}
                    {sub.file_url && (
                      <a
                        href={sub.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-700 hover:underline"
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
              ))}
              {classSubmissions.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-400">
                    Belum ada pengumpulan tugas di kelas ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export default function SiswaKelasPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-8 text-sm text-slate-600">
          Memuat halaman kelas siswa...
        </main>
      }
    >
      <SiswaKelasContent />
    </Suspense>
  );
}