import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_SCHOOL_SETTINGS } from "@/lib/lmsSchema";

const SESSION_COOKIE_NAME = "yakha_srv_session";
const SESSION_TTL_MS = 10 * 60 * 1000;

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

function createSignedToken(sessionObj) {
  const payload = { ...sessionObj, exp: Date.now() + SESSION_TTL_MS };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export async function POST(request) {
  try {
    const { role, username, password } = await request.json();
    const cleanRole = String(role || "").trim().toLowerCase();
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "").trim();

    if (!cleanRole || !cleanUser || !cleanPass) {
      return NextResponse.json(
        { error: "Peran, username, dan password wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = getServerSupabase();
    let session = null;

    if (cleanRole === "admin") {
      const { data } = await supabase.from("school_settings").select("*");
      const cfg =
        (data || []).find((r) => r.id === DEFAULT_SCHOOL_SETTINGS.id) ||
        (data || [])[0] ||
        DEFAULT_SCHOOL_SETTINGS;

      const expectedUser = String(
        cfg.admin_username || DEFAULT_SCHOOL_SETTINGS.admin_username
      ).trim();
      const expectedPass = String(
        cfg.admin_password || DEFAULT_SCHOOL_SETTINGS.admin_password
      ).trim();

      if (
        cleanUser.toLowerCase() !== expectedUser.toLowerCase() ||
        cleanPass !== expectedPass
      ) {
        return NextResponse.json(
          { error: "Username atau password Admin tidak sesuai." },
          { status: 401 }
        );
      }

      session = {
        id: cfg.id || DEFAULT_SCHOOL_SETTINGS.id,
        role: "admin",
        username: expectedUser,
        identifier: expectedUser,
        displayName: "Administrator Sekolah",
      };
    } else if (cleanRole === "guru") {
      const { data } = await supabase.from("teachers").select("*");
      const inputLower = cleanUser.toLowerCase();
      const matched = (data || []).find((t) => {
        const email = String(t.email || "").trim().toLowerCase();
        const nip = String(t.nip || "").trim().toLowerCase();
        const nama = String(t.full_name || "").trim().toLowerCase();
        return email === inputLower || (nip && nip === inputLower) || nama === inputLower;
      });

      if (!matched || String(matched.password || "").trim() !== cleanPass) {
        return NextResponse.json(
          { error: "Akun guru atau password tidak sesuai." },
          { status: 401 }
        );
      }

      session = {
        id: matched.id,
        role: "guru",
        email: matched.email || "",
        slug: matched.slug || matched.id,
        subject: matched.subject || "",
        identifier: matched.email || matched.nip || matched.full_name,
        displayName: matched.full_name || "Guru",
      };
    } else if (cleanRole === "siswa") {
      const { data } = await supabase.from("students").select("*");
      const inputLower = cleanUser.toLowerCase();
      const matched = (data || []).find((s) => {
        const nis = String(s.nis || "").trim().toLowerCase();
        const id = String(s.id || "").trim().toLowerCase();
        return nis === inputLower || (id && id === inputLower);
      });

      if (!matched || String(matched.password || "").trim() !== cleanPass) {
        return NextResponse.json(
          { error: "NIS/ID siswa atau password tidak sesuai." },
          { status: 401 }
        );
      }

      session = {
        id: matched.id,
        role: "siswa",
        nis: matched.nis || cleanUser,
        class_id: matched.class_id || "",
        identifier: matched.nis || matched.id,
        displayName: matched.full_name || `Siswa ${cleanUser}`,
      };
    } else {
      return NextResponse.json(
        { error: "Peran akun tidak valid." },
        { status: 400 }
      );
    }

    const token = createSignedToken(session);
    const res = NextResponse.json({ session });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_MS / 1000,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Login gagal." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}