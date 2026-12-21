import { supabase } from "./supabaseClient";
import { sanitizePayload } from "./lmsSchema";

const QUEUE_KEY = "yakha_lms_queue_v1";

// Pengaman agar request ke Supabase tidak memicu ERR_INSUFFICIENT_RESOURCES
const inflightPulls = new Map();
const lastPullAt = new Map();
const MAX_CONCURRENT_PULLS = 3;
const PULL_COOLDOWN_MS = 3000;
let activePulls = 0;
const pullWaiters = [];

function acquirePullSlot() {
  if (activePulls < MAX_CONCURRENT_PULLS) {
    activePulls += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    pullWaiters.push(() => {
      activePulls += 1;
      resolve();
    });
  });
}

function releasePullSlot() {
  activePulls = Math.max(0, activePulls - 1);
  const next = pullWaiters.shift();
  if (next) next();
}

function dataKey(table) {
  return `yakha_lms_data_${table}_v1`;
}

function createTempId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getLocalRows(table) {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(dataKey(table));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setLocalRows(table, rows) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(dataKey(table), JSON.stringify(rows));
  } catch {
    // Abaikan jika kuota penyimpanan browser penuh
  }
}

export function getQueue() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setQueue(items) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Abaikan jika gagal menulis antrean
  }
}

export function clearQueue() {
  setQueue([]);
}

function enqueueOperation(op, lastError = "") {
  const current = getQueue();
  current.push({
    ...op,
    last_error: lastError || undefined,
    queued_at: new Date().toISOString(),
  });
  setQueue(current);
}

export async function syncPull(
  table,
  orderBy = "created_at",
  ascending = false,
  { force = false } = {}
) {
  const cached = getLocalRows(table);
  if (!supabase) return cached;

  const key = `${table}::${orderBy || ""}::${ascending ? "1" : "0"}`;

  // Jika request yang sama sedang berjalan, tunggu hasilnya saja (tidak tembak ulang)
  if (inflightPulls.has(key)) {
    return inflightPulls.get(key);
  }

  // Jika baru saja sukses ditarik dalam 3 detik terakhir dan tidak dipaksa refresh, pakai cache lokal
  const lastTime = lastPullAt.get(key) || 0;
  if (!force && cached.length > 0 && Date.now() - lastTime < PULL_COOLDOWN_MS) {
    return cached;
  }

  const task = (async () => {
    await acquirePullSlot();
    try {
      let query = supabase.from(table).select("*");
      if (orderBy) {
        query = query.order(orderBy, { ascending });
      }
      const { data, error } = await query;
      if (error) {
        throw new Error(`Gagal menarik data ${table} dari Supabase: ${error.message}`);
      }
      const rows = Array.isArray(data) ? data : [];
      setLocalRows(table, rows);
      lastPullAt.set(key, Date.now());
      return rows;
    } catch (err) {
      if (cached.length > 0) return cached;
      throw err;
    } finally {
      releasePullSlot();
      inflightPulls.delete(key);
    }
  })();

  inflightPulls.set(key, task);
  return task;
}

export async function syncCreate(table, rawPayload) {
  const payload = sanitizePayload(table, rawPayload);
  const nowIso = new Date().toISOString();
  const optimisticRow = {
    id: payload.id || createTempId(),
    created_at: nowIso,
    submitted_at: nowIso,
    updated_at: nowIso,
    ...payload,
  };

  const currentLocal = getLocalRows(table);
  setLocalRows(table, [optimisticRow, ...currentLocal]);

  if (!supabase) {
    enqueueOperation(
      { action: "create", table, payload: optimisticRow },
      "Supabase belum terkonfigurasi"
    );
    throw new Error(
      `Supabase belum terkonfigurasi. Data ${table} disimpan ke Local Storage & antrean.`
    );
  }

  const insertBody = { ...payload };
  if (String(insertBody.id || "").startsWith("tmp-")) {
    delete insertBody.id;
  }

  const { data, error } = await supabase
    .from(table)
    .insert(insertBody)
    .select()
    .single();

  if (error) {
    enqueueOperation(
      { action: "create", table, payload: insertBody },
      error.message
    );
    throw new Error(`Gagal simpan ${table} ke Supabase (${error.message}). Masuk antrean lokal.`);
  }

  const savedRow = data || optimisticRow;
  const updatedLocal = [
    savedRow,
    ...currentLocal.filter((r) => r.id !== optimisticRow.id && r.id !== savedRow.id),
  ];
  setLocalRows(table, updatedLocal);
  lastPullAt.delete(`${table}::created_at::0`);
  return savedRow;
}

export async function syncUpdate(table, id, rawPatch) {
  const patch = sanitizePayload(table, {
    ...rawPatch,
    updated_at: new Date().toISOString(),
  });

  const currentLocal = getLocalRows(table);
  const optimisticList = currentLocal.map((row) =>
    row.id === id ? { ...row, ...patch } : row
  );
  setLocalRows(table, optimisticList);

  const optimisticRow = optimisticList.find((r) => r.id === id) || { id, ...patch };

  if (!supabase) {
    enqueueOperation(
      { action: "update", table, id, payload: patch },
      "Supabase belum terkonfigurasi"
    );
    throw new Error(
      `Supabase belum terkonfigurasi. Perubahan ${table} disimpan ke Local Storage & antrean.`
    );
  }

  const { data, error } = await supabase
    .from(table)
    .update(patch)
    .eq("id", id)
    .select()
    .maybeSingle();

  if (error) {
    enqueueOperation(
      { action: "update", table, id, payload: patch },
      error.message
    );
    throw new Error(`Gagal update ${table} di Supabase (${error.message}). Masuk antrean lokal.`);
  }

  const savedRow = data || optimisticRow;
  const finalList = optimisticList.map((row) => (row.id === id ? savedRow : row));
  setLocalRows(table, finalList);
  lastPullAt.delete(`${table}::created_at::0`);
  return savedRow;
}

export async function syncDelete(table, id) {
  const currentLocal = getLocalRows(table);
  setLocalRows(
    table,
    currentLocal.filter((row) => row.id !== id)
  );

  if (!supabase) {
    enqueueOperation(
      { action: "delete", table, id },
      "Supabase belum terkonfigurasi"
    );
    throw new Error(
      `Supabase belum terkonfigurasi. Hapus ${table} dicatat di Local Storage & antrean.`
    );
  }

  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) {
    enqueueOperation(
      { action: "delete", table, id },
      error.message
    );
    throw new Error(`Gagal hapus ${table} di Supabase (${error.message}). Masuk antrean lokal.`);
  }
  lastPullAt.delete(`${table}::created_at::0`);
}

export async function syncFlushQueue() {
  const queue = getQueue();
  if (!supabase || queue.length === 0) {
    return { flushed: 0, remaining: queue.length };
  }

  let flushed = 0;
  const remaining = [];

  for (const item of queue) {
    try {
      if (item.action === "create") {
        const clean = sanitizePayload(item.table, item.payload || {});
        if (!clean.id || String(clean.id).startsWith("tmp-")) {
          delete clean.id;
        }
        const { error } = await supabase.from(item.table).insert(clean);
        if (error) throw error;
      } else if (item.action === "update" && item.id) {
        const clean = sanitizePayload(item.table, item.payload || {});
        const { error } = await supabase.from(item.table).update(clean).eq("id", item.id);
        if (error) throw error;
      } else if (item.action === "delete" && item.id) {
        const { error } = await supabase.from(item.table).delete().eq("id", item.id);
        if (error) throw error;
      }
      flushed += 1;
    } catch (err) {
      remaining.push({
        ...item,
        last_error: err?.message || item.last_error || "Gagal sinkron",
      });
    }
  }

  setQueue(remaining);
  return { flushed, remaining: remaining.length };
}