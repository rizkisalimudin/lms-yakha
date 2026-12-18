export const TABLES = {
  schoolSettings: "school_settings",
  classes: "classes",
  teachers: "teachers",
  students: "students",
  assignments: "assignments",
  submissions: "submissions",
  staff: "staff",
  tendik: "tendik",
  tendikTasks: "tendik_tasks",
  extracurriculars: "extracurriculars",
  schoolPrograms: "school_programs",
  announcements: "announcements",
  literacyItems: "literacy_items",
  literacyResponses: "literacy_responses",
  quotes: "quotes",
  attendanceLogs: "attendance_logs",
};

export const TABLE_COLUMNS = {
  [TABLES.schoolSettings]: [
    "id",
    "school_name",
    "theme_primary",
    "theme_accent",
    "vision",
    "concept_label",
    "admin_username",
    "admin_password",
    "updated_at",
  ],
  [TABLES.classes]: ["id", "name", "grade_level", "academic_year", "created_at"],
  [TABLES.teachers]: [
    "id",
    "nip",
    "full_name",
    "subject",
    "slug",
    "email",
    "password",
    "created_at",
  ],
  [TABLES.students]: [
    "id",
    "nis",
    "full_name",
    "class_id",
    "password",
    "created_at",
  ],
  [TABLES.assignments]: [
    "id",
    "title",
    "description",
    "subject",
    "class_id",
    "teacher_id",
    "due_date",
    "created_at",
  ],
  [TABLES.submissions]: [
    "id",
    "assignment_id",
    "student_id",
    "file_url",
    "notes",
    "score",
    "feedback",
    "submitted_at",
  ],
  [TABLES.staff]: [
    "id",
    "full_name",
    "role_title",
    "position",
    "nip",
    "nip_nuptk",
    "phone",
    "email",
    "slug",
    "notes",
    "created_at",
    "updated_at",
  ],
  [TABLES.tendik]: [
    "id",
    "full_name",
    "role_title",
    "position",
    "nip",
    "nip_nuptk",
    "phone",
    "email",
    "slug",
    "notes",
    "created_at",
    "updated_at",
  ],
  [TABLES.tendikTasks]: [
    "id",
    "tendik_id",
    "tendik_slug",
    "title",
    "detail",
    "schedule_date",
    "status",
    "created_at",
    "updated_at",
  ],
  [TABLES.extracurriculars]: [
    "id",
    "name",
    "coach_name",
    "schedule",
    "description",
    "created_at",
  ],
  [TABLES.schoolPrograms]: [
    "id",
    "title",
    "category",
    "target_group",
    "description",
    "created_at",
  ],
  [TABLES.announcements]: [
    "id",
    "title",
    "category",
    "body",
    "is_pinned",
    "created_at",
  ],
  [TABLES.literacyItems]: [
    "id",
    "title",
    "author_name",
    "author_role",
    "content",
    "resource_url",
    "requires_response",
    "response_prompt",
    "created_at",
  ],
  [TABLES.literacyResponses]: [
    "id",
    "literacy_id",
    "student_name",
    "student_nis",
    "class_name",
    "answer_text",
    "submitted_at",
  ],
  [TABLES.quotes]: ["id", "quote_text", "author", "created_at"],
  [TABLES.attendanceLogs]: [
    "id",
    "class_id",
    "student_id",
    "teacher_id",
    "attendance_date",
    "status",
    "notes",
    "created_at",
  ],
};

export const DEFAULT_SCHOOL_SETTINGS = {
  id: "smp-yakha-banyuresmi",
  school_name: "SMP YAKHA BANYURESMI",
  theme_primary: "#0b2545",
  theme_accent: "#16a34a",
  vision:
    "Mewujudkan peserta didik SMP YAKHA BANYURESMI yang berakhlak mulia, cerdas, berprestasi, dan adaptif terhadap perkembangan zaman.",
  concept_label: "Portal Belajar Digital Terpadu",
  admin_username: "admin",
  admin_password: "admin123",
};

export const DEFAULT_QUOTES = [
  {
    id: "quote-default-1",
    quote_text:
      "Belajar bukan sekadar menghafal untuk ujian, melainkan menyalakan rasa ingin tahu dan kebiasaan bertumbuh setiap hari.",
    author: "Semangat Belajar Sekolah",
  },
  {
    id: "quote-default-2",
    quote_text:
      "Disiplin kecil yang dilakukan konsisten hari ini akan menjadi prestasi besar di masa depan.",
    author: "Semangat Belajar Sekolah",
  },
  {
    id: "quote-default-3",
    quote_text:
      "Teruslah membaca, bertanya, dan berkarya—karena setiap halaman yang kamu buka memperluas duniamu.",
    author: "Semangat Belajar Sekolah",
  },
  {
    id: "quote-default-4",
    quote_text:
      "Karakter yang kuat dan kemauan untuk terus berlatih adalah kunci utama meraih cita-cita.",
    author: "Semangat Belajar Sekolah",
  },
];

const NULLABLE_IF_EMPTY_KEYS = new Set(["nip", "nip_nuptk", "email", "class_id", "teacher_id"]);

export function slugify(text = "") {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function sanitizePayload(table, rawPayload) {
  const allowed = TABLE_COLUMNS[table] || [];
  const cleaned = {};
  if (!rawPayload || typeof rawPayload !== "object") return cleaned;

  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(rawPayload, key)) {
      let val = rawPayload[key];
      if (typeof val === "string") {
        const trimmed = val.trim();
        if (NULLABLE_IF_EMPTY_KEYS.has(key) && trimmed === "") {
          val = null;
        } else {
          val = trimmed;
        }
      }
      cleaned[key] = val;
    }
  }
  return cleaned;
}

export function getDailyQuote(customQuotes = [], timestampMs = null) {
  const pool =
    Array.isArray(customQuotes) && customQuotes.length > 0
      ? customQuotes
      : DEFAULT_QUOTES;
  const nowMs = typeof timestampMs === "number" ? timestampMs : 0;
  const msPerDay = 24 * 60 * 60 * 1000;
  const dayIndex = Math.floor(nowMs / msPerDay);
  return pool[dayIndex % pool.length];
}