import { supabase } from "./supabaseClient";

const BUCKET_NAME = "submission-photos";

export async function uploadSubmissionPhoto(file, folderPrefix = "tugas") {
  if (!file) return "";
  if (!supabase) {
    throw new Error("Supabase belum terkonfigurasi untuk mengunggah foto.");
  }

  const ext = (file.name || "foto.jpg").split(".").pop()?.toLowerCase() || "jpg";
  const safeExt = ext.replace(/[^a-z0-9]/g, "") || "jpg";
  const filePath = `${folderPrefix}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${safeExt}`;

  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || "image/jpeg",
    });

  if (error) {
    throw new Error(`Gagal mengunggah foto ke Supabase Storage (${error.message}).`);
  }

  const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath);
  return data?.publicUrl || "";
}