import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import YakhaBackdrop from "@/components/YakhaBackdrop";
import YakhaTopNav from "@/components/YakhaTopNav";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "LMS SMP YAKHA BANYURESMI",
  description:
    "Learning Management System terintegrasi SMP YAKHA BANYURESMI dengan sinkronisasi Supabase & Local Storage.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body
        className={`${geistSans.variable} ${geistMono.variable} relative min-h-screen antialiased bg-[#0b2545] text-slate-900`}
      >
        <YakhaBackdrop />
        <div className="relative z-10 min-h-screen flex flex-col">
          <YakhaTopNav />
          <div className="flex-1">{children}</div>
        </div>
      </body>
    </html>
  );
}