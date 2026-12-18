"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { TABLES } from "@/lib/lmsSchema";
import { getLocalRows, syncPull } from "@/lib/syncStore";

function SiswaProfilContent() {
  const params = useParams();
  const studentId = decodeURIComponent(String(params?.studentId || "")).trim();

  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [assignments, setAssignments] = useState([]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
          setStudents(getLocalRows(TABLES.students));
          setClasses(getLocalRows(TABLES.classes));
          setAssignments(getLocalRows(TABLES.assignments));
      
          Promise.allSettled([
            syncPull(TABLES.students, "created_at", false),
            syncPull(TABLES.classes, "created_at", false),
            syncPull(TABLES.assignments, "created_at", false),
          ]).then(([stdRes, clsRes, asgRes]) => {
            if (stdRes.status === "fulfilled") setStudents(stdRes.value || []);
            if (clsRes.status === "fulfilled") setClasses(clsRes.value || []);
            if (asgRes.status === "fulfilled") setAssignments(asgRes.value || []);
          });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const student = students.find(
    (s) =>
      String(s.id || "").toLowerCase() === studentId.toLowerCase() ||
      String(s.nis || "").toLowerCase() === studentId.toLowerCase()
  );
  const studentClass = student
    ? classes.find((c) => String(c.id) === String(student.class_id))
    : null;
  const classAssignments = student
    ? assignments.filter((a) => String(a.class_id) === String(student.class_id))
    : [];

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 pb-4">
        <Link
          href="/siswa"
          className="text-sm font-medium text-emerald-700 hover:underline"
        >
          ← Portal Siswa
        </Link>
        {studentClass && (
          <Link
            href={`/siswa/kelas/${studentClass.id}`}
            className="text-sm font-medium text-slate-600 hover:underline"
          >
            / Kelas {studentClass.name}
          </Link>
        )}
      </div>

      {!student ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Data siswa belum ditemukan atau sedang dimuat.
        </div>
      ) : (
        <section className="mt-6 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Profil Siswa • SMP YAKHA BANYURESMI
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {student.name || student.full_name || "Nama Siswa"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Kelas: <strong>{studentClass ? studentClass.name : "-"}</strong> •
              NIS/ID: <strong>{student.nis || student.id}</strong>
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Daftar Tugas Kelas
            </h2>
            <div className="mt-4 space-y-3">
              {classAssignments.map((asg) => (
                <div
                  key={asg.id}
                  className="rounded-xl border border-slate-200 p-4 text-sm text-slate-700"
                >
                  <p className="font-semibold text-slate-900">
                    {asg.title || "Tugas"}
                  </p>
                  {asg.description && (
                    <p className="mt-1 text-slate-600">{asg.description}</p>
                  )}
                </div>
              ))}
              {classAssignments.length === 0 && (
                <p className="text-sm text-slate-500">
                  Belum ada tugas untuk kelas ini.
                </p>
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

export default function SiswaDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-8 text-sm text-slate-500">
          Memuat profil siswa...
        </div>
      }
    >
      <SiswaProfilContent />
    </Suspense>
  );
}