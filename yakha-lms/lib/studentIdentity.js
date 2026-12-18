export function normalizeIdentifier(value) {
  return decodeURIComponent(String(value ?? "")).trim().toLowerCase();
}

export function findStudentByIdentifier(students = [], identifier) {
  const target = normalizeIdentifier(identifier);
  if (!target || !Array.isArray(students)) return null;

  return (
    students.find((student) => {
      if (!student || typeof student !== "object") return false;
      const nis = normalizeIdentifier(student.nis);
      const id = normalizeIdentifier(student.id);
      const slug = normalizeIdentifier(student.slug);
      return (nis && nis === target) || (id && id === target) || (slug && slug === target);
    }) || null
  );
}

export function getStudentDisplayName(student, fallback = "Siswa") {
  if (!student || typeof student !== "object") return fallback;
  return (
    String(
      student.full_name ||
        student.name ||
        student.nama_lengkap ||
        student.nis ||
        fallback
    ).trim() || fallback
  );
}

export function getStudentWorkspaceHref(student) {
  if (!student || typeof student !== "object") return "/siswa";
  const key = String(student.nis || student.id || "").trim();
  return key ? `/siswa/${encodeURIComponent(key)}` : "/siswa";
}

export function getStudentProfileHref(student) {
  if (!student || typeof student !== "object") return "/siswa";
  const key = String(student.id || student.nis || "").trim();
  return key ? `/siswa/profil/${encodeURIComponent(key)}` : "/siswa";
}

export function matchesStudentSubmission(submission, student) {
  if (!submission || typeof submission !== "object" || !student || typeof student !== "object") {
    return false;
  }

  const subStudentId = normalizeIdentifier(submission.student_id);
  const subStudentNis = normalizeIdentifier(submission.student_nis ?? submission.nis);

  const studentId = normalizeIdentifier(student.id);
  const studentNis = normalizeIdentifier(student.nis);

  if (studentId && subStudentId && studentId === subStudentId) return true;
  if (studentNis && subStudentNis && studentNis === subStudentNis) return true;
  if (studentNis && subStudentId && studentNis === subStudentId) return true;
  if (studentId && subStudentNis && studentId === subStudentNis) return true;

  return false;
}