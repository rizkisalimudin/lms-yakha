import { sanitizePayload } from "./lmsSchema";

const QUEUE_KEY = "yakha_lms_queue_v1";

const inflightPulls = new Map();
const lastPullAt = new Map();
const MAX_CONCURRENT_PULLS = 3;
const PULL_COOLDOWN_MS = 2500;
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

function invalidateTableCooldown(table) {
  for (const key of Array.from(lastPullAt.keys())) {
    if (key.startsWith(`${table}::`)) {
      lastPullAt.delete(key);
    }
  }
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
    // Abaikan jika kuota penuh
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
    // Abaikan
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

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return json;
}

export async function syncPull(
  table,
  orderBy = "created_at",
  ascending = false,
  options = {}
) {
  const force = Boolean(options?.force);
  const cached = getLocalRows(table);
  const key = `${table}::${orderBy || ""}::${ascending ? "1" : "0"}`;

  if (inflightPulls.has(key)) {
    return inflightPulls.get(key);
  }

  const lastTime = lastPullAt.get(key) || 0;
  if (!force && cached.length > 0 && Date.now() - lastTime < PULL_COOLDOWN_MS) {
    return cached;
  }

  const task = (async () => {
    await acquirePullSlot();
    try {
      const qs = new URLSearchParams({ table });
      if (orderBy) qs.set("orderBy", orderBy);
      if (ascending) qs.set("ascending", "true");

      const json = await apiRequest(`/api/sync?${qs.toString()}`);
      const rows = Array.isArray(json?.data) ? json.data : [];
      setLocalRows(table, rows);
      lastPullAt.set(key, Date.now());
      return rows;
    } catch (err) {
      if (cached.length > 0) return cached;
      throw new Error(`Gagal menarik data ${table}: ${err?.message || "Error"}`);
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
  invalidateTableCooldown(table);

  const insertBody = { ...payload };
  if (String(insertBody.id || "").startsWith("tmp-")) {
    delete insertBody.id;
  }

  try {
    const json = await apiRequest("/api/sync", {
      method: "POST",
      body: JSON.stringify({ table, payload: insertBody }),
    });
    const savedRow = json?.data || optimisticRow;
    const updatedLocal = [
      savedRow,
      ...currentLocal.filter((r) => r.id !== optimisticRow.id && r.id !== savedRow.id),
    ];
    setLocalRows(table, updatedLocal);
    return savedRow;
  } catch (err) {
    enqueueOperation({ action: "create", table, payload: insertBody }, err?.message);
    throw new Error(`Gagal simpan ${table} (${err?.message}). Masuk antrean lokal.`);
  }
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
  invalidateTableCooldown(table);

  const optimisticRow = optimisticList.find((r) => r.id === id) || { id, ...patch };

  try {
    const json = await apiRequest("/api/sync", {
      method: "PATCH",
      body: JSON.stringify({ table, id, payload: patch }),
    });
    const savedRow = json?.data || optimisticRow;
    const finalList = optimisticList.map((row) => (row.id === id ? savedRow : row));
    setLocalRows(table, finalList);
    return savedRow;
  } catch (err) {
    enqueueOperation({ action: "update", table, id, payload: patch }, err?.message);
    throw new Error(`Gagal update ${table} (${err?.message}). Masuk antrean lokal.`);
  }
}

export async function syncDelete(table, id) {
  const currentLocal = getLocalRows(table);
  setLocalRows(
    table,
    currentLocal.filter((row) => row.id !== id)
  );
  invalidateTableCooldown(table);

  try {
    await apiRequest("/api/sync", {
      method: "DELETE",
      body: JSON.stringify({ table, id }),
    });
  } catch (err) {
    enqueueOperation({ action: "delete", table, id }, err?.message);
    throw new Error(`Gagal hapus ${table} (${err?.message}). Masuk antrean lokal.`);
  }
}

export async function syncFlushQueue() {
  const queue = getQueue();
  if (queue.length === 0) {
    return { flushed: 0, remaining: 0 };
  }

  let flushed = 0;
  const remaining = [];

  for (const item of queue) {
    try {
      if (item.action === "create") {
        const clean = sanitizePayload(item.table, item.payload || {});
        if (!clean.id || String(clean.id).startsWith("tmp-")) delete clean.id;
        await apiRequest("/api/sync", {
          method: "POST",
          body: JSON.stringify({ table: item.table, payload: clean }),
        });
      } else if (item.action === "update" && item.id) {
        const clean = sanitizePayload(item.table, item.payload || {});
        await apiRequest("/api/sync", {
          method: "PATCH",
          body: JSON.stringify({ table: item.table, id: item.id, payload: clean }),
        });
      } else if (item.action === "delete" && item.id) {
        await apiRequest("/api/sync", {
          method: "DELETE",
          body: JSON.stringify({ table: item.table, id: item.id }),
        });
      }
      invalidateTableCooldown(item.table);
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