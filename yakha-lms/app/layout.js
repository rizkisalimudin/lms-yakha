import "./globals.css";
import YakhaBackdrop from "@/components/YakhaBackdrop";
import YakhaTopNav from "@/components/YakhaTopNav";

export const metadata = {
  title: {
    default: "SMP YAKHA",
    template: "%s | SMP YAKHA",
  },
  description:
    "Sistem manajemen pembelajaran, materi, tugas, literasi, dan informasi sekolah.",
  icons: {
    icon: "/logoyakha.jpg",
    shortcut: "/logoyakha.jpg",
    apple: "/logoyakha.jpg",
  },
};

const KONFIG_LATAR_GLOBAL = {
  logoTengahUrl: "/logoyakha.jpg",
  overlayWarna:
    "linear-gradient(135deg, rgba(248, 250, 252, 0.92) 0%, rgba(239, 246, 255, 0.90) 100%)",
};

export default function RootLayout({ children }) {
  const styleLapisanLogo = {
    backgroundImage: `url("${KONFIG_LATAR_GLOBAL.logoTengahUrl}")`,
    backgroundPosition: "center center",
    backgroundRepeat: "no-repeat",
    backgroundSize: "min(420px, 65vw)",
    opacity: 0.14,
  };

  return (
    <html lang="id" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="relative min-h-screen w-full overflow-x-hidden text-slate-900 antialiased"
      >
        <YakhaBackdrop />

        {/* Lapisan Dasar & Overlay Seragam */}
        <div
          aria-hidden="true"
          style={{ background: KONFIG_LATAR_GLOBAL.overlayWarna }}
          className="pointer-events-none fixed inset-0 z-0"
        />

        {/* Logo /logoyakha.jpg Simetris di Tengah */}
        <div
          aria-hidden="true"
          style={styleLapisanLogo}
          className="pointer-events-none fixed inset-0 z-0"
        />

        {/* Navigasi Utama & Konten Halaman */}
        <div className="relative z-10 flex min-h-screen flex-col">
          <YakhaTopNav />
          <main className="flex-1 w-full min-w-0">{children}</main>
        </div>
      </body>
    </html>
  );
}