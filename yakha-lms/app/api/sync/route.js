import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const ALLOWED_TABLES = new Set([
  "school_settings",
  "classes",
  "teachers",
  "students",
  "quotes",
  "tendik",
  "staff",
]);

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

function validateTable(table) {
  const clean = String(table || "").trim();
  if (!ALLOWED_TABLES.has(clean)) {
    throw new Error(`Tabel "${clean}" tidak diizinkan.`);
  }
  return clean;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const table = validateTable(searchParams.get("table"));
    const orderBy = searchParams.get("orderBy") || "";
    const ascending = searchParams.get("ascending") === "true";

    const supabase = getServerSupabase();
    let query = supabase.from(table).select("*");
    if (orderBy) {
      query = query.order(orderBy, { ascending });
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ data: Array.isArray(data) ? data : [] });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Gagal mengambil data." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const table = validateTable(body?.table);
    const payload = body?.payload || {};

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