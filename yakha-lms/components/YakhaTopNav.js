"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { DEFAULT_SCHOOL_SETTINGS, TABLES } from "@/lib/lmsSchema";
import { getLocalRows, syncPull } from "@/lib/syncStore";
import { clearActiveSession, getActiveSession } from "@/lib/authSession";

const LOGO_SRC = "/logoyakha.jpg";

function YakhaTopNavContent({ school = DEFAULT_SCHOOL_SETTINGS }) {
  const pathname = usePathname();
  const router = useRouter();
  const navRef = useRef(null);

  const [schoolInfo, setSchoolInfo] = useState({
    ...DEFAULT_SCHOOL_SETTINGS,
    theme_primary: "#0b2545",
    ...school,
  });
  const [session, setSession] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSubmenu, setMobileSubmenu] = useState(null);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setSchoolInfo((prev) => ({
        ...prev,
        ...school,
        theme_primary: school?.theme_primary || prev.theme_primary || "#0b2545",
      }));
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [school]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setSession(getActiveSession({ touchActivity: true }));
      setOpenMenu(null);
      setMobileMenuOpen(false);
      setMobileSubmenu(null);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [pathname]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      const cached = getLocalRows(TABLES.schoolSettings).find(
        (r) => r.id === DEFAULT_SCHOOL_SETTINGS.id
      );
      if (cached) {
        setSchoolInfo((prev) => ({
          ...prev,
          ...cached,
          theme_primary: cached.theme_primary || prev.theme_primary || "#0b2545",
        }));
      }

      syncPull(TABLES.schoolSettings, null, false)
        .then((rows) => {
          if (!active) return;
          const cfg =
            rows.find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) || rows[0];
          if (cfg) {
            setSchoolInfo((prev) => ({
              ...prev,
              ...cfg,
              theme_primary: cfg.theme_primary || prev.theme_primary || "#0b2545",
            }));
          }
        })
        .catch(() => {});
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    }
    function handleEsc(e) {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileMenuOpen(false);
        setMobileSubmenu(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  function handleLogout() {
    clearActiveSession();
    setSession(null);
    setOpenMenu(null);
    setMobileMenuOpen(false);
    setMobileSubmenu(null);
    router.push("/login");
  }

  function isActivePath(href) {
    if (!pathname) return false;
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const navBg = schoolInfo?.theme_primary || "#0b2545";

  return (
    <header
      ref={navRef}
      className="sticky top-0 z-40 w-full border-b border-white/15 text-white shadow-md backdrop-blur-md"
      style={{ backgroundColor: navBg }}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2.5 text-white focus:outline-none"
        >
          {!logoError ? (
            <img
              src={LOGO_SRC}
              alt={schoolInfo?.school_name || "Logo Sekolah"}
              onError={() => setLogoError(true)}
              className="h-9 w-9 shrink-0 rounded-full border border-white/30 bg-white object-contain p-0.5"
            />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/15 text-xs font-black">
              YK
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold tracking-wide uppercase sm:text-sm">
              {schoolInfo?.school_name || "SMP YAKHA BANYURESMI"}
            </p>
            <p className="hidden truncate text-[11px] text-white/75 sm:block">
              Learning Management System
            </p>
          </div>
        </Link>

        {/* Desktop Navbar */}
        <nav className="hidden items-center gap-1.5 md:flex">
          <Link
            href="/"
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              isActivePath("/")
                ? "bg-amber-400 text-slate-950 font-bold"
                : "text-white/90 hover:bg-white/10 hover:text-white"
            }`}
          >
            Beranda
          </Link>

          {/* Dropdown 1: Data Guru, Siswa & Tendik */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === "data" ? null : "data"))
              }
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isActivePath("/guru") ||
                isActivePath("/siswa") ||
                isActivePath("/tendik")
                  ? "bg-amber-400 text-slate-950 font-bold"
                  : "text-white/90 hover:bg-white/10 hover:text-white"
              }`}
            >
              Data GTK ▾
            </button>
            {openMenu === "data" && (
              <div className="absolute left-0 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white py-1.5 text-slate-800 shadow-xl">
                <Link
                  href="/guru/direktori"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Data Guru
                </Link>
                <Link
                  href="/siswa"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Data Siswa
                </Link>
                <Link
                  href="/tendik"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Data Tendik
                </Link>
              </div>
            )}
          </div>

          {/* Dropdown 2: Ruang Pembelajaran & Kumpulan Literasi */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) =>
                  prev === "pembelajaran" ? null : "pembelajaran"
                )
              }
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isActivePath("/ruang-belajar") || isActivePath("/literasi")
                  ? "bg-amber-400 text-slate-950 font-bold"
                  : "text-white/90 hover:bg-white/10 hover:text-white"
              }`}
            >
              Pembelajaran ▾
            </button>
            {openMenu === "pembelajaran" && (
              <div className="absolute left-0 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white py-1.5 text-slate-800 shadow-xl">
                <Link
                  href="/ruang-belajar"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Ruang Pembelajaran
                </Link>
                <Link
                  href="/literasi"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Kumpulan Literasi
                </Link>
              </div>
            )}
          </div>

          {/* Dropdown 3: Program & Info */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === "sekolah" ? null : "sekolah"))
              }
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isActivePath("/program-sekolah") ||
                isActivePath("/ekstrakurikuler") ||
                isActivePath("/profil-sekolah") ||
                isActivePath("/informasi")
                  ? "bg-amber-400 text-slate-950 font-bold"
                  : "text-white/90 hover:bg-white/10 hover:text-white"
              }`}
            >
              Program & Info ▾
            </button>
            {openMenu === "sekolah" && (
              <div className="absolute left-0 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white py-1.5 text-slate-800 shadow-xl">
                <Link
                  href="/program-sekolah"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Program Sekolah
                </Link>
                <Link
                  href="/ekstrakurikuler"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Ekstrakurikuler
                </Link>
                <Link
                  href="/profil-sekolah"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Profil Sekolah
                </Link>
                <Link
                  href="/informasi"
                  className="block px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                >
                  Informasi
                </Link>
              </div>
            )}
          </div>

          <Link
            href="/admin"
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              isActivePath("/admin")
                ? "bg-amber-400 text-slate-950 font-bold"
                : "text-white/90 hover:bg-white/10 hover:text-white"
            }`}
          >
            Admin
          </Link>

          {session ? (
            <button
              type="button"
              onClick={handleLogout}
              className="whitespace-nowrap rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
            >
              Keluar
            </button>
          ) : (
            <Link
              href="/login"
              className="whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Masuk
            </Link>
          )}
        </nav>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Buka Menu Navigasi"
          className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 md:hidden"
        >
          {mobileMenuOpen ? "✕ Tutup" : "☰ Menu"}
        </button>
      </div>

      {/* Mobile Navbar */}
      {mobileMenuOpen && (
        <div className="space-y-1.5 border-t border-white/15 px-4 py-3 text-xs md:hidden">
          <Link
            href="/"
            className="block rounded-lg px-3 py-2 font-semibold hover:bg-white/10"
          >
            Beranda
          </Link>

          <div className="rounded-lg bg-white/5">
            <button
              type="button"
              onClick={() =>
                setMobileSubmenu((prev) => (prev === "data" ? null : "data"))
              }
              className="flex w-full items-center justify-between px-3 py-2 font-bold text-amber-300"
            >
              <span>Data Guru, Siswa & Tendik</span>
              <span>{mobileSubmenu === "data" ? "▴" : "▾"}</span>
            </button>
            {mobileSubmenu === "data" && (
              <div className="space-y-1 pb-2 pl-3 pr-2">
                <Link
                  href="/guru/direktori"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Data Guru
                </Link>
                <Link
                  href="/siswa"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Data Siswa
                </Link>
                <Link
                  href="/tendik"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Data Tendik
                </Link>
              </div>
            )}
          </div>

          <div className="rounded-lg bg-white/5">
            <button
              type="button"
              onClick={() =>
                setMobileSubmenu((prev) =>
                  prev === "pembelajaran" ? null : "pembelajaran"
                )
              }
              className="flex w-full items-center justify-between px-3 py-2 font-bold text-emerald-300"
            >
              <span>Pembelajaran & Literasi</span>
              <span>{mobileSubmenu === "pembelajaran" ? "▴" : "▾"}</span>
            </button>
            {mobileSubmenu === "pembelajaran" && (
              <div className="space-y-1 pb-2 pl-3 pr-2">
                <Link
                  href="/ruang-belajar"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Ruang Pembelajaran
                </Link>
                <Link
                  href="/literasi"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Kumpulan Literasi
                </Link>
              </div>
            )}
          </div>

          <div className="rounded-lg bg-white/5">
            <button
              type="button"
              onClick={() =>
                setMobileSubmenu((prev) =>
                  prev === "sekolah" ? null : "sekolah"
                )
              }
              className="flex w-full items-center justify-between px-3 py-2 font-bold text-white/90"
            >
              <span>Program & Info</span>
              <span>{mobileSubmenu === "sekolah" ? "▴" : "▾"}</span>
            </button>
            {mobileSubmenu === "sekolah" && (
              <div className="space-y-1 pb-2 pl-3 pr-2">
                <Link
                  href="/program-sekolah"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Program Sekolah
                </Link>
                <Link
                  href="/ekstrakurikuler"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Ekstrakurikuler
                </Link>
                <Link
                  href="/profil-sekolah"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Profil Sekolah
                </Link>
                <Link
                  href="/informasi"
                  className="block rounded-lg px-3 py-1.5 font-semibold hover:bg-white/10"
                >
                  Informasi
                </Link>
              </div>
            )}
          </div>

          <Link
            href="/admin"
            className="block rounded-lg px-3 py-2 font-semibold hover:bg-white/10"
          >
            Admin
          </Link>

          <div className="pt-1">
            {session ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-lg bg-rose-600 px-3 py-2 text-center font-bold text-white hover:bg-rose-700"
              >
                Keluar ({session.role || "Akun"})
              </button>
            ) : (
              <Link
                href="/login"
                className="block w-full rounded-lg bg-emerald-600 px-3 py-2 text-center font-bold text-white hover:bg-emerald-700"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export default function YakhaTopNav(props) {
  return (
    <Suspense
      fallback={
        <header className="h-14 w-full border-b border-white/15 bg-[#0b2545]" />
      }
    >
      <YakhaTopNavContent {...props} />
    </Suspense>
  );
}