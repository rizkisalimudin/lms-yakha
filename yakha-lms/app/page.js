"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AuthGate from "@/components/AuthGate";
import {
  DEFAULT_QUOTES,
  DEFAULT_SCHOOL_SETTINGS,
  getDailyQuote,
  TABLES,
} from "@/lib/lmsSchema";
import {
  getLocalRows,
  syncCreate,
  syncPull,
  syncUpdate,
} from "@/lib/syncStore";
import { getActiveSession } from "@/lib/authSession";

const DEFAULT_LOGO_SRC = "/logoyakha.jpg";

const DEFAULT_IDENTITY = {
  school_name: "SMP YAKHA BANYURESMI",
  curriculum_info: "SMP • Terakreditasi • Kurikulum Merdeka",
  foundation_name: "Yayasan KH. Hasan Arief Tubagus Alpani",
  address: "Cimareme, Kecamatan Banyuresmi, Kabupaten Garut, Jawa Barat",
  concept_label: "Portal Belajar Digital Terpadu",
};

const DEFAULT_SOCIAL_LINKS = [
  {
    id: "soc-ig",
    name: "Instagram",
    handle: "@smpyakhabanyuresmi",
    href: "https://instagram.com",
  },
  {
    id: "soc-yt",
    name: "YouTube",
    handle: "SMP YAKHA Official",
    href: "https://youtube.com",
  },
  {
    id: "soc-tt",
    name: "TikTok",
    handle: "@smpyakha.garut",
    href: "https://tiktok.com",
  },
  {
    id: "soc-fb",
    name: "Facebook",
    handle: "SMP YAKHA Banyuresmi",
    href: "https://facebook.com",
  },
];

const META_MARKER = "__YAKHA_META_V1__:";

export function stripYakhaMeta(value) {
  if (typeof value !== "string") return "";
  const idx = value.indexOf(META_MARKER);
  if (idx === -1) return value.trim();
  return value.slice(0, idx).trim();
}

function parseSchoolData(rawSchool = {}) {
  const merged = {
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
    ...rawSchool,
  };

  const rawConcept = String(merged.concept_label || "");
  const cleanRawSchoolName =
    stripYakhaMeta(merged.school_name) || DEFAULT_IDENTITY.school_name;
  const cleanRawVision = stripYakhaMeta(merged.vision);

  const baseIdentity = {
    school_name: cleanRawSchoolName,
    curriculum_info: DEFAULT_IDENTITY.curriculum_info,
    foundation_name: DEFAULT_IDENTITY.foundation_name,
    address: DEFAULT_IDENTITY.address,
    concept_label:
      stripYakhaMeta(rawConcept) || DEFAULT_IDENTITY.concept_label,
  };

  if (rawConcept.startsWith(META_MARKER)) {
    try {
      const parsed = JSON.parse(rawConcept.slice(META_MARKER.length));
      const meta = parsed?.identity || {};
      const identity = {
        school_name:
          stripYakhaMeta(meta.school_name) ||
          cleanRawSchoolName ||
          DEFAULT_IDENTITY.school_name,
        curriculum_info:
          stripYakhaMeta(meta.curriculum_info) ||
          DEFAULT_IDENTITY.curriculum_info,
        foundation_name:
          stripYakhaMeta(meta.foundation_name) ||
          DEFAULT_IDENTITY.foundation_name,
        address: stripYakhaMeta(meta.address) || DEFAULT_IDENTITY.address,
        concept_label:
          stripYakhaMeta(meta.concept_label) || DEFAULT_IDENTITY.concept_label,
      };
      const socials = Array.isArray(parsed?.socials)
        ? parsed.socials.map((soc) => ({
            ...soc,
            name: stripYakhaMeta(soc?.name) || "Media Sosial",
            handle: stripYakhaMeta(soc?.handle) || "",
            href: soc?.href || "https://instagram.com",
          }))
        : DEFAULT_SOCIAL_LINKS;
      const logoSrc =
        typeof parsed?.logo_src === "string" && parsed.logo_src.trim()
          ? parsed.logo_src.trim()
          : DEFAULT_LOGO_SRC;

      return {
        school: {
          ...merged,
          school_name: identity.school_name,
          vision: cleanRawVision,
          concept_label: identity.concept_label,
        },
        identity,
        socials,
        logoSrc,
      };
    } catch {
      // jatuh ke fallback jika format JSON tidak terbaca
    }
  }

  return {
    school: {
      ...merged,
      school_name: cleanRawSchoolName,
      vision: cleanRawVision,
      concept_label: baseIdentity.concept_label,
    },
    identity: baseIdentity,
    socials: DEFAULT_SOCIAL_LINKS,
    logoSrc: DEFAULT_LOGO_SRC,
  };
}

function encodeSchoolMeta(identity, socials, logoSrc = DEFAULT_LOGO_SRC) {
  return (
    META_MARKER +
    JSON.stringify({
      identity: {
        school_name:
          stripYakhaMeta(identity.school_name) || DEFAULT_IDENTITY.school_name,
        curriculum_info:
          stripYakhaMeta(identity.curriculum_info) ||
          DEFAULT_IDENTITY.curriculum_info,
        foundation_name:
          stripYakhaMeta(identity.foundation_name) ||
          DEFAULT_IDENTITY.foundation_name,
        address: stripYakhaMeta(identity.address) || DEFAULT_IDENTITY.address,
        concept_label:
          stripYakhaMeta(identity.concept_label) ||
          DEFAULT_IDENTITY.concept_label,
      },
      socials,
      logo_src: logoSrc || DEFAULT_LOGO_SRC,
    })
  );
}

function normalizeExternalUrl(rawUrl = "") {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "https://instagram.com";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function HomePage() {
  const [school, setSchool] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
  });
  const [identity, setIdentity] = useState(DEFAULT_IDENTITY);
  const [socials, setSocials] = useState(DEFAULT_SOCIAL_LINKS);
  const [logoSrc, setLogoSrc] = useState(DEFAULT_LOGO_SRC);
  const [logoInput, setLogoInput] = useState(DEFAULT_LOGO_SRC);
  const [currentYear, setCurrentYear] = useState(2026);

  const [quotes, setQuotes] = useState([]);
  const [dailyQuote, setDailyQuote] = useState({
    quote_text:
      "Belajar bukan sekadar menghafal untuk ujian, melainkan menyalakan rasa ingin tahu dan kebiasaan bertumbuh setiap hari.",
    author: "Semangat Belajar Sekolah",
  });
  const [session, setSession] = useState(null);
  const [logoBroken, setLogoBroken] = useState(false);

  const [visionInput, setVisionInput] = useState("");
  const [quoteTextInput, setQuoteTextInput] = useState("");
  const [quoteAuthorInput, setQuoteAuthorInput] = useState(
    "Semangat Belajar Sekolah"
  );

  const [identityForm, setIdentityForm] = useState(DEFAULT_IDENTITY);

  const [editingSocialId, setEditingSocialId] = useState(null);
  const [socNameInput, setSocNameInput] = useState("");
  const [socHandleInput, setSocHandleInput] = useState("");
  const [socHrefInput, setSocHrefInput] = useState("");

  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminNotice, setAdminNotice] = useState("");

  const applyParsedSchool = useCallback((rawRow, syncForms = false) => {
    const parsed = parseSchoolData(rawRow);
    setSchool(parsed.school);
    setIdentity(parsed.identity);
    setSocials(parsed.socials);
    setLogoSrc(parsed.logoSrc);
    setLogoBroken(false);
    if (syncForms) {
      setVisionInput(parsed.school.vision || "");
      setIdentityForm(parsed.identity);
      setLogoInput(parsed.logoSrc || DEFAULT_LOGO_SRC);
    } else {
      setVisionInput((prev) => prev || parsed.school.vision || "");
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;

      const nowMs = Date.now();
      setCurrentYear(new Date(nowMs).getFullYear());

      const activeSession = getActiveSession({ touchActivity: true });
      setSession(activeSession);

      const cachedSettings = getLocalRows(TABLES.schoolSettings);
      const foundSetting =
        cachedSettings.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) ||
        cachedSettings[0];
      if (foundSetting) {
        applyParsedSchool(foundSetting, true);
      }

      const cachedQuotes = getLocalRows(TABLES.quotes);
      if (cachedQuotes.length > 0) {
        setQuotes(cachedQuotes);
        setDailyQuote(getDailyQuote(cachedQuotes, nowMs));
      }

      syncPull(TABLES.schoolSettings, null, false)
        .then((rows) => {
          if (!active) return;
          const s =
            rows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || rows[0];
          if (s) applyParsedSchool(s, true);
        })
        .catch(() => {});

      syncPull(TABLES.quotes, "created_at", false)
        .then((qRows) => {
          if (!active) return;
          if (qRows.length > 0) {
            setQuotes(qRows);
            setDailyQuote(getDailyQuote(qRows, Date.now()));
          }
        })
        .catch(() => {});
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [applyParsedSchool]);

  useEffect(() => {
    if (quotes.length === 0) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setDailyQuote(getDailyQuote(quotes, Date.now()));
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [quotes]);

  const isAdmin = session?.role === "admin";
  const heroBg = school.theme_primary || "#0b2545";

  async function persistSchoolState({
    nextVision = school.vision,
    nextIdentity = identity,
    nextSocials = socials,
    nextLogoSrc = logoSrc,
    successMsg = "Perubahan berhasil disimpan & disinkronkan.",
  }) {
    setSavingAdmin(true);
    setAdminNotice("");
    try {
      const targetId = school.id || DEFAULT_SCHOOL_SETTINGS.id;
      const existing = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === targetId
      );
      const cleanIdentity = {
        school_name:
          stripYakhaMeta(nextIdentity.school_name) ||
          DEFAULT_IDENTITY.school_name,
        curriculum_info:
          stripYakhaMeta(nextIdentity.curriculum_info) ||
          DEFAULT_IDENTITY.curriculum_info,
        foundation_name:
          stripYakhaMeta(nextIdentity.foundation_name) ||
          DEFAULT_IDENTITY.foundation_name,
        address:
          stripYakhaMeta(nextIdentity.address) || DEFAULT_IDENTITY.address,
        concept_label:
          stripYakhaMeta(nextIdentity.concept_label) ||
          DEFAULT_IDENTITY.concept_label,
      };
      const cleanLogo = String(nextLogoSrc || "").trim() || DEFAULT_LOGO_SRC;

      const payload = {
        ...school,
        id: targetId,
        school_name: cleanIdentity.school_name,
        vision: stripYakhaMeta(nextVision || ""),
        concept_label: encodeSchoolMeta(cleanIdentity, nextSocials, cleanLogo),
        updated_at: new Date().toISOString(),
      };

      const saved = existing
        ? await syncUpdate(TABLES.schoolSettings, targetId, payload)
        : await syncCreate(TABLES.schoolSettings, payload);

      applyParsedSchool(saved, false);
      setIdentity(cleanIdentity);
      setIdentityForm(cleanIdentity);
      setSocials(nextSocials);
      setLogoSrc(cleanLogo);
      setLogoInput(cleanLogo);
      setAdminNotice(successMsg);
    } catch (err) {
      setAdminNotice(err.message);
    } finally {
      setSavingAdmin(false);
    }
  }

  async function handleSaveVision(e) {
    e.preventDefault();
    if (!visionInput.trim()) return;
    await persistSchoolState({
      nextVision: visionInput.trim(),
      successMsg:
        "Visi sekolah berhasil disimpan & disinkronkan ke Supabase & Local Storage.",
    });
  }

  async function handleSaveIdentity(e) {
    e.preventDefault();
    await persistSchoolState({
      nextIdentity: identityForm,
      nextLogoSrc: logoInput,
      successMsg:
        "Identitas & gambar sekolah berhasil diperbarui & disinkronkan ke Supabase & Local Storage.",
    });
  }

  function handleLogoFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoInput(reader.result);
        setLogoSrc(reader.result);
        setLogoBroken(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAddQuote(e) {
    e.preventDefault();
    if (!quoteTextInput.trim()) return;
    setSavingAdmin(true);
    setAdminNotice("");
    try {
      const created = await syncCreate(TABLES.quotes, {
        quote_text: quoteTextInput.trim(),
        author: quoteAuthorInput.trim() || "Semangat Belajar Sekolah",
      });
      const nextQuotes = [created, ...quotes];
      setQuotes(nextQuotes);
      setDailyQuote(created);
      setQuoteTextInput("");
      setAdminNotice("Quote inspiratif berhasil ditambahkan & disinkronkan.");
    } catch (err) {
      setAdminNotice(err.message);
      setQuotes(getLocalRows(TABLES.quotes));
    } finally {
      setSavingAdmin(false);
    }
  }

  function startEditSocial(item) {
    setEditingSocialId(item.id);
    setSocNameInput(item.name || "");
    setSocHandleInput(item.handle || "");
    setSocHrefInput(item.href || "");
    setAdminNotice("");
  }

  function resetSocialForm() {
    setEditingSocialId(null);
    setSocNameInput("");
    setSocHandleInput("");
    setSocHrefInput("");
  }

  async function handleSaveSocial(e) {
    e.preventDefault();
    const cleanName = socNameInput.trim();
    const cleanHref = normalizeExternalUrl(socHrefInput);
    if (!cleanName || !cleanHref) return;

    const cleanHandle = socHandleInput.trim() || cleanName;
    const nextSocials = editingSocialId
      ? socials.map((item) =>
          item.id === editingSocialId
            ? { ...item, name: cleanName, handle: cleanHandle, href: cleanHref }
            : item
        )
      : [
          ...socials,
          {
            id: `soc-${Date.now()}`,
            name: cleanName,
            handle: cleanHandle,
            href: cleanHref,
          },
        ];

    await persistSchoolState({
      nextSocials,
      successMsg: editingSocialId
        ? `Link media sosial "${cleanName}" diperbarui & disinkronkan.`
        : `Link media sosial "${cleanName}" ditambahkan & disinkronkan.`,
    });
    resetSocialForm();
  }

  async function handleDeleteSocial(id) {
    const target = socials.find((item) => item.id === id);
    const nextSocials = socials.filter((item) => item.id !== id);
    if (editingSocialId === id) {
      resetSocialForm();
    }
    await persistSchoolState({
      nextSocials,
      successMsg: `Link media sosial "${target?.name || "item"}" dihapus & disinkronkan.`,
    });
  }

  return (
    <AuthGate guestOnlyHome>
      <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
        <style jsx global>{`
          [data-nextjs-toast],
          [data-nextjs-dev-overlay],
          nextjs-portal {
            display: none !important;
          }
        `}</style>

        <section
          className="relative overflow-hidden px-4 py-12 text-white sm:px-8 sm:py-16"
          style={{ backgroundColor: heroBg }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            {!logoBroken && logoSrc ? (
              <img
                src={logoSrc}
                alt=""
                onError={() => setLogoBroken(true)}
                className="h-64 w-64 rounded-full object-contain opacity-20 select-none sm:h-80 sm:w-80"
              />
            ) : (
              <div className="flex h-64 w-64 flex-col items-center justify-center rounded-full border-4 border-white/60 text-center opacity-15 sm:h-80 sm:w-80">
                <span className="text-xs font-extrabold tracking-widest uppercase">
                  YAYASAN / LEMBAGA
                </span>
                <span className="mt-1 text-2xl font-black tracking-wide sm:text-3xl">
                  SMP YAKHA
                </span>
                <span className="mt-1 text-[11px] font-semibold tracking-wider uppercase">
                  BANYURESMI • GARUT
                </span>
              </div>
            )}
          </div>

          <div className="relative z-10 mx-auto max-w-6xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold tracking-wide uppercase backdrop-blur-sm">
              <span>✦</span>
              <span>BERANDA & PROGRAM SEKOLAH</span>
            </div>

            <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-5xl">
              {identity.school_name}
            </h1>
            <p className="mt-2 text-sm font-medium text-blue-100 sm:text-base">
              {identity.curriculum_info} • {identity.address}
            </p>
          </div>
        </section>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
          <section className="grid gap-5 md:grid-cols-2">
            <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
                ◎ VISI SEKOLAH
              </p>
              <p className="mt-3 text-lg font-extrabold uppercase tracking-wide text-slate-900 sm:text-xl">
                {school.vision || "BERIMAN SAKTI"}
              </p>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-600">
                ❞ QUOTES INSPIRATIF
              </p>
              <blockquote className="mt-3 text-base font-medium italic leading-relaxed text-slate-800 sm:text-lg">
                “{dailyQuote?.quote_text || DEFAULT_QUOTES[0].quote_text}”
              </blockquote>
              <p className="mt-2 text-xs font-semibold text-slate-500">
                — {dailyQuote?.author || "Semangat Belajar Sekolah"}
              </p>
            </article>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Pengaturan Visi, Quotes, Identitas & Gambar Sekolah (Khusus Admin)
              </h2>
              <span className="text-xs font-medium text-slate-500">
                {isAdmin ? "Mode admin aktif" : "Mode admin"}
              </span>
            </div>

            {adminNotice && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
                {adminNotice}
              </div>
            )}

            {isAdmin ? (
              <div className="mt-4 space-y-6">
                <div className="grid gap-6 lg:grid-cols-2">
                  <form onSubmit={handleSaveVision} className="space-y-3">
                    <label className="block text-xs font-bold text-slate-700">
                      Ubah Visi Sekolah
                    </label>
                    <textarea
                      rows={3}
                      value={visionInput}
                      onChange={(e) => setVisionInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-900"
                    />
                    <button
                      type="submit"
                      disabled={savingAdmin}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Simpan Visi Sekolah
                    </button>
                  </form>

                  <form onSubmit={handleAddQuote} className="space-y-3">
                    <label className="block text-xs font-bold text-slate-700">
                      Tambah Quote Inspiratif Baru
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Tulis quote inspiratif untuk warga sekolah..."
                      value={quoteTextInput}
                      onChange={(e) => setQuoteTextInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-900"
                    />
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder="Penulis / Sumber"
                        value={quoteAuthorInput}
                        onChange={(e) => setQuoteAuthorInput(e.target.value)}
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={savingAdmin}
                        className="rounded-xl bg-blue-950 px-4 py-2 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
                      >
                        Tambah Quote
                      </button>
                    </div>
                  </form>
                </div>

                <div className="border-t border-slate-200 pt-5 space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-950">
                    Ubah Identitas & Gambar / Logo Sekolah (Tampil di Beranda & Footer)
                  </h3>
                  <form
                    onSubmit={handleSaveIdentity}
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nama Sekolah
                      </label>
                      <input
                        type="text"
                        value={identityForm.school_name}
                        onChange={(e) =>
                          setIdentityForm({
                            ...identityForm,
                            school_name: e.target.value,
                          })
                        }
                        required
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Jenjang & Kurikulum
                      </label>
                      <input
                        type="text"
                        value={identityForm.curriculum_info}
                        onChange={(e) =>
                          setIdentityForm({
                            ...identityForm,
                            curriculum_info: e.target.value,
                          })
                        }
                        required
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Naungan / Yayasan
                      </label>
                      <input
                        type="text"
                        value={identityForm.foundation_name}
                        onChange={(e) =>
                          setIdentityForm({
                            ...identityForm,
                            foundation_name: e.target.value,
                          })
                        }
                        required
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Konsep Layanan
                      </label>
                      <input
                        type="text"
                        value={identityForm.concept_label}
                        onChange={(e) =>
                          setIdentityForm({
                            ...identityForm,
                            concept_label: e.target.value,
                          })
                        }
                        required
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Alamat Satuan Pendidikan
                      </label>
                      <input
                        type="text"
                        value={identityForm.address}
                        onChange={(e) =>
                          setIdentityForm({
                            ...identityForm,
                            address: e.target.value,
                          })
                        }
                        required
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Path / URL Gambar Sekolah (mis. /logoyakha.jpg)
                      </label>
                      <input
                        type="text"
                        value={logoInput}
                        onChange={(e) => {
                          setLogoInput(e.target.value);
                          setLogoSrc(e.target.value);
                          setLogoBroken(false);
                        }}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Atau Pilih File Gambar Baru
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoFileChange}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                      <button
                        type="submit"
                        disabled={savingAdmin}
                        className="rounded-xl bg-blue-950 px-4 py-2 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
                      >
                        Simpan Identitas & Gambar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLogoInput(DEFAULT_LOGO_SRC);
                          setLogoSrc(DEFAULT_LOGO_SRC);
                          setLogoBroken(false);
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Reset ke /logoyakha.jpg
                      </button>
                    </div>
                  </form>
                </div>

                <div className="border-t border-slate-200 pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-950">
                      Kelola Link Media Sosial di Footer ({socials.length})
                    </h3>
                    {editingSocialId && (
                      <button
                        type="button"
                        onClick={resetSocialForm}
                        className="text-xs font-semibold text-slate-500 hover:underline"
                      >
                        Batal Edit
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleSaveSocial}
                    className="grid gap-2.5 sm:grid-cols-4"
                  >
                    <input
                      type="text"
                      placeholder="Platform (mis. Instagram)"
                      value={socNameInput}
                      onChange={(e) => setSocNameInput(e.target.value)}
                      required
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Username / Label (mis. @smpyakha)"
                      value={socHandleInput}
                      onChange={(e) => setSocHandleInput(e.target.value)}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                    />
                    <input
                      type="text"
                      placeholder="URL Link (https://...)"
                      value={socHrefInput}
                      onChange={(e) => setSocHrefInput(e.target.value)}
                      required
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={savingAdmin}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {editingSocialId ? "Simpan Perubahan" : "+ Tambah Link"}
                    </button>
                  </form>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {socials.map((soc) => (
                      <div
                        key={soc.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900">
                            {soc.name}{" "}
                            <span className="font-normal text-slate-500">
                              ({soc.handle})
                            </span>
                          </p>
                          <p className="truncate text-blue-900">{soc.href}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditSocial(soc)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-100"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSocial(soc.id)}
                            disabled={savingAdmin}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3">
                <textarea
                  rows={3}
                  readOnly
                  value={school.vision || "BERIMAN SAKTI"}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700 outline-none"
                />
                <p className="mt-2 text-xs text-slate-500">
                  Masuk sebagai <strong>Admin</strong> melalui menu{" "}
                  <strong>Admin</strong> atau <strong>Masuk</strong> untuk
                  mengubah visi, identitas & gambar sekolah, quotes, atau link
                  media sosial.
                </p>
              </div>
            )}
          </section>
        </main>

        <footer
          className="mt-10 border-t border-white/10 text-white"
          style={{ backgroundColor: heroBg }}
        >
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
            <div className="space-y-2.5 md:col-span-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Identitas Sekolah
              </p>
              <h2 className="text-xl font-black tracking-wide">
                {identity.school_name}
              </h2>
              <dl className="grid gap-x-6 gap-y-2 text-xs text-blue-100 sm:grid-cols-2 sm:text-sm">
                <div>
                  <dt className="font-bold text-white">Jenjang & Kurikulum</dt>
                  <dd>{identity.curriculum_info}</dd>
                </div>
                <div>
                  <dt className="font-bold text-white">Naungan / Yayasan</dt>
                  <dd>{identity.foundation_name}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-bold text-white">
                    Alamat Satuan Pendidikan
                  </dt>
                  <dd>{identity.address}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-bold text-white">Konsep Layanan</dt>
                  <dd>{identity.concept_label}</dd>
                </div>
              </dl>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Media Sosial & Tautan Cepat
              </p>
              <ul className="space-y-2 text-xs">
                {socials.map((soc) => (
                  <li key={soc.id}>
                    <a
                      href={normalizeExternalUrl(soc.href)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-xl bg-white/10 px-3.5 py-2 transition hover:bg-white/20"
                    >
                      <span className="font-bold text-white">{soc.name}</span>
                      <span className="text-blue-200">{soc.handle} →</span>
                    </a>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold text-blue-100">
                <Link
                  href="/ruang-belajar"
                  className="hover:text-white hover:underline"
                >
                  Ruang Belajar
                </Link>
                <Link
                  href="/literasi"
                  className="hover:text-white hover:underline"
                >
                  Literasi
                </Link>
                <Link
                  href="/ekstrakurikuler"
                  className="hover:text-white hover:underline"
                >
                  Ekstrakurikuler
                </Link>
                <Link
                  href="/program-sekolah"
                  className="hover:text-white hover:underline"
                >
                  Program Sekolah
                </Link>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-blue-200">
            © {currentYear} {identity.school_name} • {identity.address}
          </div>
        </footer>
      </div>
    </AuthGate>
  );
}