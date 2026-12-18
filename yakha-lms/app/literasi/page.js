"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthGate, { clearYakhaSession } from "@/components/AuthGate";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import {
  getLocalRows,
  getQueue,
  syncCreate,
  syncDelete,
  syncFlushQueue,
  syncPull,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";

const INITIAL_LITERACY_FORM = {
  title: "",
  author_name: "",
  author_role: "Guru",
  resource_url: "",
  content: "",
  requires_response: false,
  response_prompt: "",
};

function normalizeUrl(rawUrl = "") {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function renderTextWithLinks(text = "") {
  const raw = String(text || "");
  const parts = raw.split(/(https?:\/\/[^\s]+)/gi);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-emerald-700 underline hover:text-emerald-800 break-all"
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function LiterasiPage() {
  const router = useRouter();
  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [session, setSession] = useState(null);
  const [items, setItems] = useState([]);
  const [responses, setResponses] = useState([]);
  const [filterMode, setFilterMode] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [form, setForm] = useState(INITIAL_LITERACY_FORM);
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Memuat kumpulan literasi..."
  );
  const [loading, setLoading] = useState(false);

  async function loadLiteracyData(showNotice = true) {
    setLoading(true);
    setQueueCount(getQueue().length);
    try {
      const [cfgRows, litRows, respRows] = await Promise.all([
        syncPull(TABLES.schoolSettings, null, false),
        syncPull(TABLES.literacyItems, "created_at", false),
        syncPull(TABLES.literacyResponses, "submitted_at", false),
      ]);

      const cfg =
        cfgRows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || cfgRows[0];
      if (cfg) {
        setSchool({
          ...DEFAULT_SCHOOL_SETTINGS,
          theme_primary: "#0b2545",
          ...cfg,
        });
      }

      setItems(litRows);
      setResponses(respRows);

      if (showNotice) {
        setStatusMessage(
          "Kumpulan literasi tersinkron dengan Supabase & Local Storage."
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
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
          const active = getActiveSession({ touchActivity: true });
          setSession(active);
      
          const cachedCfg = getLocalRows(TABLES.schoolSettings).find(
            (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
          );
          if (cachedCfg) {
            setSchool({
              ...DEFAULT_SCHOOL_SETTINGS,
              theme_primary: "#0b2545",
              ...cachedCfg,
            });
          }
      
          setItems(getLocalRows(TABLES.literacyItems));
          setResponses(getLocalRows(TABLES.literacyResponses));
          setQueueCount(getQueue().length);
      
          if (active?.displayName) {
            setForm((prev) => ({
              ...prev,
              author_name: prev.author_name || active.displayName,
              author_role:
                active.role === "admin"
                  ? "Admin"
                  : active.role === "guru"
                  ? "Guru"
                  : prev.author_role,
            }));
          }
      
          loadLiteracyData(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const isAuthenticated = Boolean(session?.role);
  const canManageLiteracy =
    session?.role === "admin" || session?.role === "guru";
  const canSubmitResponse =
    session?.role === "siswa" ||
    session?.role === "admin" ||
    session?.role === "guru";

  async function handleCreateLiteracy(e) {
    e.preventDefault();
    if (!canManageLiteracy) {
      setStatusMessage(
        "Hanya akun Admin atau Guru yang boleh menambah bahan literasi."
      );
      return;
    }
    if (!form.title.trim() || !form.content.trim()) return;
    setLoading(true);
    try {
      const created = await syncCreate(TABLES.literacyItems, {
        title: form.title.trim(),
        author_name:
          form.author_name.trim() || session?.displayName || "Admin / Guru",
        author_role: form.author_role || "Guru",
        resource_url: form.resource_url.trim(),
        content: form.content.trim(),
        requires_response: Boolean(form.requires_response),
        response_prompt: form.requires_response
          ? form.response_prompt.trim() ||
            "Tuliskan ringkasan atau jawaban Anda berdasarkan bacaan literasi ini."
          : "",
      });
      setItems((prev) => [created, ...prev]);
      setForm((prev) => ({
        ...INITIAL_LITERACY_FORM,
        author_name: session?.displayName || prev.author_name,
        author_role: prev.author_role,
      }));
      setStatusMessage(
        `Bahan literasi "${created.title}" berhasil dipublikasikan & disinkronkan.`
      );
    } catch (err) {
      setStatusMessage(err.message);
      setItems(getLocalRows(TABLES.literacyItems));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleDeleteLiteracy(id) {
    if (!canManageLiteracy) {
      setStatusMessage(
        "Hanya akun Admin atau Guru yang boleh menghapus bahan literasi."
      );
      return;
    }
    setLoading(true);
    try {
      await syncDelete(TABLES.literacyItems, id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage("Bahan literasi dihapus.");
    } catch (err) {
      setStatusMessage(err.message);
      setItems(getLocalRows(TABLES.literacyItems));
    } finally {
      setQueueCount(getQueue().length);
      setLoading(false);
    }
  }

  async function handleSubmitAnswer(e, literacyId) {
    e.preventDefault();
    if (!isAuthenticated || !canSubmitResponse) {
      setStatusMessage(
        "Silakan masuk akun terlebih dahulu untuk mengirim jawaban siswa."
      );
      return;
    }

    const draft = answerDrafts[literacyId] || {};
    if (!String(draft.answer_text || "").trim()) return;

    const studentName =
      String(draft.student_name || "").trim() ||
      (session?.role === "siswa" ? session.displayName : "") ||
      session?.displayName ||
      "Siswa";
    const studentNis =
      String(draft.student_nis || "").trim() ||
      (session?.role === "siswa" ? session.nis : "") ||
      "-";

    setLoading(true);
    try {
      const created = await syncCreate(TABLES.literacyResponses, {
        literacy_id: literacyId,
        student_name: studentName,
        student_nis: studentNis,
        class_name: String(draft.class_name || "").trim() || "-",
        answer_text: String(draft.answer_text || "").trim(),
      });
      setResponses((prev) => [created, ...prev]);
      setAnswerDrafts((prev) => ({
        ...prev,
        [literacyId]: { ...draft, answer_text: "" },
      }));
      setStatusMessage(
        "Jawaban literasi siswa berhasil dikirim & disinkronkan ke Supabase & Local Storage."
      );
    } catch (err) {
      setStatusMessage(err.message);
      setResponses(getLocalRows(TABLES.literacyResponses));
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
      await loadLiteracyData(false);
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

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = items.filter((item) => {
    if (filterMode === "with_response" && !item.requires_response) {
      return false;
    }
    if (!normalizedQuery) return true;
    const haystack = [
      item.title,
      item.author_name,
      item.author_role,
      item.content,
      item.response_prompt,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  return (
    <AuthGate requireAuth>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-emerald-700">
              <Link href="/" className="hover:underline">
                ← Beranda
              </Link>
              <span>/</span>
              <Link href="/ruang-belajar" className="hover:underline">
                Ruang Pembelajaran
              </Link>
              <span>/</span>
              <Link href="/admin" className="hover:underline">
                Admin
              </Link>
            </div>

            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              Kumpulan Literasi Interaktif — {school.school_name}
            </h1>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              Bacaan literasi dari Admin / Guru dengan tautan aktif dan kolom jawaban siswa.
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
              onClick={() => loadLiteracyData(true)}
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

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
          <strong>Status:</strong> {statusMessage}
        </div>

        {canManageLiteracy && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                Tambah Bahan Literasi Baru (Admin / Guru)
              </h2>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                {items.length} Literasi Tersedia
              </span>
            </div>

            <form onSubmit={handleCreateLiteracy} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Judul Bacaan Literasi"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm sm:col-span-2"
                />
                <input
                  type="text"
                  placeholder="Nama Penulis / Guru"
                  value={form.author_name}
                  onChange={(e) =>
                    setForm({ ...form, author_name: e.target.value })
                  }
                  className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Tautan / Link Sumber Bacaan Utama (https://..., opsional)"
                  value={form.resource_url}
                  onChange={(e) =>
                    setForm({ ...form, resource_url: e.target.value })
                  }
                  className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm sm:col-span-2"
                />
                <select
                  value={form.author_role}
                  onChange={(e) =>
                    setForm({ ...form, author_role: e.target.value })
                  }
                  className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                >
                  <option value="Guru">Peran: Guru</option>
                  <option value="Admin">Peran: Admin</option>
                  <option value="Perpustakaan">Peran: Literasi Sekolah</option>
                </select>
              </div>

              <textarea
                rows={4}
                placeholder="Isi bacaan literasi (tautan http:// atau https:// di dalam teks otomatis bisa diklik langsung oleh siswa)..."
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />

              <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.requires_response}
                  onChange={(e) =>
                    setForm({ ...form, requires_response: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Aktifkan kolom jawaban siswa untuk literasi ini</span>
              </label>

              {form.requires_response && (
                <input
                  type="text"
                  placeholder="Pertanyaan / perintah refleksi atau jawaban siswa..."
                  value={form.response_prompt}
                  onChange={(e) =>
                    setForm({ ...form, response_prompt: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              )}

              <div>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Publikasikan Literasi
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  filterMode === "all"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Semua Bacaan ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("with_response")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  filterMode === "with_response"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Dengan Kolom Jawaban Siswa (
                {items.filter((i) => i.requires_response).length})
              </button>
            </div>

            <input
              type="search"
              placeholder="Cari judul, penulis, atau isi bacaan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:w-72 sm:text-sm"
            />
          </div>
        </section>

        <section className="space-y-4">
          {filteredItems.map((item) => {
            const itemResponses = responses.filter(
              (r) => r.literacy_id === item.id
            );
            const draft = answerDrafts[item.id] || {};
            const sourceUrl = normalizeUrl(item.resource_url);

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-blue-50 px-3 py-0.5 text-xs font-bold text-blue-900">
                        {item.author_role || "Literasi"}
                      </span>
                      {item.requires_response && (
                        <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-xs font-bold text-emerald-700">
                          Ada Kolom Jawaban ({itemResponses.length})
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Penulis:{" "}
                      <strong>{item.author_name || "Admin / Guru"}</strong>
                    </p>
                  </div>

                  {canManageLiteracy && (
                    <button
                      type="button"
                      onClick={() => handleDeleteLiteracy(item.id)}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {sourceUrl && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2 text-xs">
                    <span className="font-bold text-emerald-900">
                      Tautan Sumber:{" "}
                    </span>
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-700 underline break-all"
                    >
                      {item.resource_url}
                    </a>
                  </div>
                )}

                <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {renderTextWithLinks(item.content)}
                </div>

                {item.requires_response && (
                  <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-900 sm:text-sm">
                      Pertanyaan / Tugas Refleksi Siswa:{" "}
                      <span className="font-normal text-slate-700">
                        {item.response_prompt ||
                          "Tuliskan ringkasan atau jawaban Anda berdasarkan bacaan di atas."}
                      </span>
                    </p>

                    {isAuthenticated && canSubmitResponse ? (
                      <form
                        onSubmit={(e) => handleSubmitAnswer(e, item.id)}
                        className="grid gap-2.5 sm:grid-cols-3"
                      >
                        <input
                          type="text"
                          placeholder="Nama Siswa"
                          value={
                            draft.student_name ??
                            (session?.role === "siswa"
                              ? session.displayName
                              : "")
                          }
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...draft,
                                student_name: e.target.value,
                              },
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="NIS"
                          value={
                            draft.student_nis ??
                            (session?.role === "siswa" ? session.nis : "")
                          }
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...draft,
                                student_nis: e.target.value,
                              },
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Kelas / Rombel (mis. 7A)"
                          value={draft.class_name || ""}
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...draft,
                                class_name: e.target.value,
                              },
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />

                        <textarea
                          rows={3}
                          placeholder="Tulis jawaban atau refleksi siswa di sini..."
                          value={draft.answer_text || ""}
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...draft,
                                answer_text: e.target.value,
                              },
                            }))
                          }
                          required
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-3"
                        />

                        <div className="sm:col-span-3">
                          <button
                            type="submit"
                            disabled={loading}
                            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            Kirim Jawaban Siswa
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        Masuk akun terlebih dahulu untuk mengirim jawaban siswa.
                      </div>
                    )}

                    {itemResponses.length > 0 && (
                      <div className="space-y-2 border-t border-slate-200 pt-3 text-xs">
                        <p className="font-bold text-slate-800">
                          Jawaban Siswa Terkirim ({itemResponses.length}):
                        </p>
                        {itemResponses.map((resp) => (
                          <div
                            key={resp.id}
                            className="rounded-xl border border-slate-200 bg-white p-3"
                          >
                            <p className="font-bold text-slate-900">
                              {resp.student_name}{" "}
                              <span className="font-normal text-slate-500">
                                • NIS: {resp.student_nis || "-"} • Kelas:{" "}
                                {resp.class_name || "-"}
                              </span>
                            </p>
                            <p className="mt-1 whitespace-pre-line text-slate-700">
                              {resp.answer_text}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada bahan literasi yang cocok dengan filter/pencarian.
            </div>
          )}
        </section>
      </main>
    </AuthGate>
  );
}