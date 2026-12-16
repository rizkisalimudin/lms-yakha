import * as XLSX from "xlsx";

const NIS_HEADERS = [
  "nis",
  "nisn",
  "no induk",
  "no_induk",
  "nomor induk",
  "username",
  "id siswa",
];

const NAME_HEADERS = [
  "nama",
  "nama lengkap",
  "nama siswa",
  "nama peserta didik",
  "peserta didik",
  "full_name",
  "fullname",
];

const CLASS_HEADERS = [
  "rombel",
  "kelas",
  "nama rombel",
  "nama kelas",
  "class",
  "tingkat rombel",
];

const PASSWORD_HEADERS = ["password", "sandi", "kata sandi", "pass"];

function normalizeHeader(h) {
  return String(h || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findColumnIndex(headers, candidates) {
  for (let i = 0; i < headers.length; i += 1) {
    if (candidates.includes(headers[i])) return i;
  }
  for (let i = 0; i < headers.length; i += 1) {
    if (
      candidates.some(
        (c) => headers[i].startsWith(c + " ") || headers[i].endsWith(" " + c)
      )
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Mengurai matriks baris (dari .xlsx/.xls atau .csv/.txt) dan memfilter hanya kolom siswa yang relevan.
 * Kolom lain (nama orang tua, alamat, NIK, no HP, dll.) otomatis diabaikan.
 */
export function parseRowsMatrix(matrix, { classes = [], fallbackClassId = "" }) {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return {
      rows: [],
      ignoredHeaders: [],
      detectedMapping: {},
      totalRawRows: 0,
    };
  }

  let headerRowIdx = 0;
  while (
    headerRowIdx < matrix.length &&
    (!Array.isArray(matrix[headerRowIdx]) ||
      matrix[headerRowIdx].every((cell) => String(cell ?? "").trim() === ""))
  ) {
    headerRowIdx += 1;
  }

  const rawHeaders = (matrix[headerRowIdx] || []).map((c) => String(c ?? "").trim());
  const normHeaders = rawHeaders.map(normalizeHeader);

  const nisIdx = findColumnIndex(normHeaders, NIS_HEADERS);
  const nameIdx = findColumnIndex(normHeaders, NAME_HEADERS);
  const classIdx = findColumnIndex(normHeaders, CLASS_HEADERS);
  const passIdx = findColumnIndex(normHeaders, PASSWORD_HEADERS);

  const usedIndices = new Set(
    [nisIdx, nameIdx, classIdx, passIdx].filter((i) => i >= 0)
  );
  const ignoredHeaders = rawHeaders.filter(
    (_, idx) => !usedIndices.has(idx) && rawHeaders[idx]
  );

  const effectiveNisIdx = nisIdx >= 0 ? nisIdx : 0;
  const effectiveNameIdx = nameIdx >= 0 ? nameIdx : 1;

  const dataRows = matrix.slice(headerRowIdx + 1);
  const filteredStudents = [];

  for (const row of dataRows) {
    if (!Array.isArray(row)) continue;
    const nis = String(row[effectiveNisIdx] ?? "").trim();
    const fullName = String(row[effectiveNameIdx] ?? "").trim();
    if (!nis || !fullName) continue;

    if (
      NIS_HEADERS.includes(normalizeHeader(nis)) &&
      NAME_HEADERS.includes(normalizeHeader(fullName))
    ) {
      continue;
    }

    let resolvedClassId = fallbackClassId || "";
    let rombelLabel = "";

    if (classIdx >= 0) {
      rombelLabel = String(row[classIdx] ?? "").trim();
      if (rombelLabel) {
        const matchedClass = classes.find(
          (c) =>
            String(c.name || "").trim().toLowerCase() === rombelLabel.toLowerCase() ||
            String(c.id || "").trim().toLowerCase() === rombelLabel.toLowerCase()
        );
        if (matchedClass) {
          resolvedClassId = matchedClass.id;
          rombelLabel = matchedClass.name;
        }
      }
    }

    const resolvedLabel =
      rombelLabel ||
      (fallbackClassId
        ? classes.find((c) => c.id === fallbackClassId)?.name || "Tanpa Rombel"
        : "Tanpa Rombel");

    const rawPass = passIdx >= 0 ? String(row[passIdx] ?? "").trim() : "";
    const password = rawPass || "siswa123";

    filteredStudents.push({
      nis,
      full_name: fullName,
      class_id: resolvedClassId || null,
      rombel_label: resolvedLabel,
      password,
    });
  }

  return {
    rows: filteredStudents,
    ignoredHeaders,
    detectedMapping: {
      nisColumn: rawHeaders[effectiveNisIdx] || `Kolom ${effectiveNisIdx + 1}`,
      nameColumn: rawHeaders[effectiveNameIdx] || `Kolom ${effectiveNameIdx + 1}`,
      classColumn:
        classIdx >= 0 ? rawHeaders[classIdx] : "Tidak ada (pakai rombel terpilih)",
      passwordColumn: passIdx >= 0 ? rawHeaders[passIdx] : "Default: siswa123",
    },
    totalRawRows: dataRows.length,
  };
}

/**
 * Membaca file .xlsx, .xls, .csv, atau .txt di sisi browser
 */
export async function parseStudentFile(file, options = {}) {
  const fileName = (file?.name || "").toLowerCase();
  const isSpreadsheet =
    fileName.endsWith(".xlsx") || fileName.endsWith(".xls") || fileName.endsWith(".ods");

  if (isSpreadsheet) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    return parseRowsMatrix(matrix, options);
  }

  const text = await file.text();
  return parseStudentText(text, options);
}

/**
 * Mengurai teks CSV, TSV (tab/spreadsheet copy-paste), atau TXT
 */
export function parseStudentText(text, options = {}) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return parseRowsMatrix([], options);
  }

  const sample = lines[0];
  let delimiter = ",";
  if (sample.includes("\t")) {
    delimiter = "\t";
  } else if (sample.includes(";")) {
    delimiter = ";";
  } else if (!sample.includes(",") && sample.includes("|")) {
    delimiter = "|";
  }

  const matrix = lines.map((line) =>
    line.split(delimiter).map((cell) => cell.replace(/^["']|["']$/g, "").trim())
  );

  return parseRowsMatrix(matrix, options);
}