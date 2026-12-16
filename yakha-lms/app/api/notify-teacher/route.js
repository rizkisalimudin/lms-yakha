import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

export async function POST(req) {
  try {
    const body = await req.json();
    const {
      teacherEmail,
      teacherName,
      studentName,
      studentNis,
      assignmentTitle,
      notes,
      fileUrl,
    } = body || {};

    if (!teacherEmail) {
      return NextResponse.json({
        sent: false,
        reason: "Guru belum memiliki alamat Gmail terdaftar.",
      });
    }

    const smtpUser = process.env.GMAIL_SMTP_USER || process.env.SMTP_USER;
    const smtpPass = process.env.GMAIL_SMTP_APP_PASSWORD || process.env.SMTP_PASS;

    if (!smtpUser || !smtpPass) {
      return NextResponse.json({
        sent: false,
        reason:
          "Variabel GMAIL_SMTP_USER / GMAIL_SMTP_APP_PASSWORD belum diatur di .env.local.",
      });
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    const subject = `[LMS SMP YAKHA BANYURESMI] Tugas Masuk: ${studentName || "Siswa"} (${assignmentTitle || "Tugas"})`;
    const textLines = [
      `Yth. ${teacherName || "Bapak/Ibu Guru"},`,
      "",
      `Siswa ${studentName || "-"} (NIS: ${studentNis || "-"}) baru saja mengumpulkan tugas "${assignmentTitle || "-"}" di LMS SMP YAKHA BANYURESMI.`,
      notes ? `Catatan/Jawaban: ${notes}` : "",
      fileUrl ? `Tautan/Foto: ${fileUrl}` : "",
      "",
      `Waktu kirim: ${new Date().toLocaleString("id-ID")}`,
    ].filter(Boolean);

    await transporter.sendMail({
      from: `"LMS SMP YAKHA BANYURESMI" <${smtpUser}>`,
      to: teacherEmail,
      subject,
      text: textLines.join("\n"),
    });

    return NextResponse.json({ sent: true, to: teacherEmail });
  } catch (err) {
    return NextResponse.json(
      { sent: false, reason: err?.message || "Gagal mengirim notifikasi Gmail." },
      { status: 500 }
    );
  }
}