import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const SESSION_COOKIE_NAME = "yakha_srv_session";

const ALLOWED_TABLES = new Set([
  "school_settings",
  "classes",
  "teachers",
  "students",
  "quotes",
  "tendik",
  "staff",
]);

const PUBLIC_READ_TABLES = new Set(["quotes", "school_settings"]);

function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY belum diatur di server.");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSessionSecret() {
  return (
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  );
}

function signPayload(payloadB64) {
  const secret = getSessionSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");
}

function verifySessionCookie(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expected = signPayload(payloadB64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    );
    if (!parsed?.role || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getVerifiedSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value || "";
  return verifySessionCookie(token);
}

function validateTable(table) {
  const clean = String(table || "").trim();
  if (!ALLOWED_TABLES.has(clean)) {
    throw new Error(`Tabel "${clean}" tidak diizinkan.`);
  }
  return clean;
}

function sanitizePublicSettings(rows) {
  return (rows || []).map((r) => {
    const copy = { ...r };
    delete copy.admin_username;
    delete copy.admin_password;
    return copy;
  });
}

function sanitizeSensitiveRows(table, rows, session) {
  if (!Array.isArray(rows)) return [];
  if (session?.role === "admin") return rows;

  return rows.map((r) => {
    const copy = { ...r };
    if (table === "school_settings") {
      delete copy.admin_username;
      delete copy.admin_password;
    }
    if (table === "teachers" || table === "students") {
      delete copy.password;
    }
    return copy;
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const table = validateTable(searchParams.get("table"));
    const orderBy = searchParams.get("orderBy") || "";
    const ascending = searchParams.get("ascending") === "true";

    const session = await getVerifiedSession();
    if (!session && !PUBLIC_READ_TABLES.has(table)) {
      return NextResponse.json(
        { error: "Akses ditolak. Silakan login terlebih dahulu." },
        { status: 401 }
      );
    }

    const supabase = getServerSupabase();
    let query = supabase.from(table).select("*");
    if (orderBy) {
      query = query.order(orderBy, { ascending });
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    let rows = Array.isArray(data) ? data : [];
    if (!session && table === "school_settings") {
      rows = sanitizePublicSettings(rows);
    } else {
      rows = sanitizeSensitiveRows(table, rows, session);
    }

    return NextResponse.json({ data: rows });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Gagal mengambil data." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const session = await getVerifiedSession();
    if (!session || (session.role !== "admin" && session.role !== "guru")) {
      return NextResponse.json(
        { error: "Hanya Admin/Guru yang diizinkan menambah data." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const table = validateTable(body?.table);
    const payload = body?.payload || {};

    if (
      session.role !== "admin" &&
      (table === "school_settings" || table === "students" || table === "teachers")
    ) {
      return NextResponse.json(
        { error: "Hanya Admin yang diizinkan mengubah tabel ini." },
        { status: 403 }
      );
    }

    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from(table)
      .insert(payload)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Gagal menyimpan data." },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "Hanya Admin yang diizinkan memperbarui data." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const table = validateTable(body?.table);
    const id = body?.id;
    const payload = body?.payload || {};

    if (!id) {
      return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });
    }

    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from(table)
      .update(payload)
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Gagal memperbarui data." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "Hanya Admin yang diizinkan menghapus data." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const table = validateTable(body?.table);
    const id = body?.id;

    if (!id) {
      return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });
    }

    const supabase = getServerSupabase();
    const { error } = await supabase.from(table).delete().eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Gagal menghapus data." },
      { status: 500 }
    );
  }
}