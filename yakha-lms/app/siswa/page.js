"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TABLES } from "@/lib/lmsSchema";
import { getLocalRows, syncPull } from "@/lib/syncStore";

export default function SiswaIndexPage() {
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [statusMessage, setStatusMessage] = useState("Memuat daftar kelas...");
  const [loading, setLoading] = useState(false);

  async function loadSiswaIndex(showNotice = true) {
    setLoading(true);
    try {
      const [clsRows, stdRows, asgRows] = await Promise.all([
        syncPull(TABLES.classes, "created_at", false),
        syncPull(TABLES.students, "created_at", false),
        syncPull(TABLES.assignments, "created_at", false),
      ]);
      setClasses(clsRows);
      setStudents(stdRows);
      setAssignments(asgRows);
      if (showNotice) {
        setStatusMessage("Daftar kelas tersinkron dengan Supabase & Local Storage.");
      }
    } catch (err) {
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setClasses(getLocalRows(TABLES.classes));
    setStudents(getLocalRows(TABLES.students));
    setAssignments(getLocalRows(TABLES.assignments));
    loadSiswaIndex(true);
  }, []);

  function countStudentsInClass(classId) {
    return students.filter((s) => s.class_id === classId).length;
  }

  function countAssignmentsInClass(classId) {
    return assignments.filter((a) => a.class_id === classId).length;
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <Link href="/" className="text-sm font-medium text-emerald-700 hover:underline">
            ← Kembali ke Beranda
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Portal Siswa — SMP YAKHA BANYURESMI
          </h1>
        </div>
        <button
          type="button"
          onClick={() => loadSiswaIndex(true)}
          disabled={loading}
          className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          Sync Ulang
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
        <strong>Status:</strong> {statusMessage}
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((cls) => (
          <Link
            key={cls.id}
            href={`/siswa/kelas/${cls.id}`}
            className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-emerald-500"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Tingkat {cls.grade_level} • {cls.academic_year}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">Kelas {cls.name}</h2>
            <p className="mt-3 text-xs text-slate-600">
              {countStudentsInClass(cls.id)} Siswa • {countAssignmentsInClass(cls.id)} Tugas
            </p>
            <p className="mt-4 text-sm font-medium text-emerald-700">Masuk Kelas →</p>
          </Link>
        ))}

        {classes.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada data kelas. Tambahkan kelas terlebih dahulu di{" "}
            <Link href="/admin" className="font-medium text-emerald-700 hover:underline">
              Portal Admin
            </Link>
            .
          </div>
        )}
      </section>
    </main>
  );
}