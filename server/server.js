// server.js (Node 18+)
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'fs/promises';
import crypto from 'crypto';

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cors({ origin: true }));
// Middleware debug untuk log setiap request masuk
app.use((req, res, next) => {
  console.log(`[REQ] ${req.method} ${req.url} from ${req.ip}`);
  next();
});

const PORT = process.env.PORT || 8787;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'dev-token';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
// tepat setelah const OPENAI_API_KEY = ...
console.log("[BOOT] OPENAI_API_KEY present?", !!OPENAI_API_KEY);
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
console.log("[BOOT] OPENAI_MODEL =", OPENAI_MODEL);
const AUTO_FLUSH_THRESHOLD = Number(process.env.AUTO_FLUSH_THRESHOLD) || 50;
console.log("[BOOT] AUTO_FLUSH_THRESHOLD =", AUTO_FLUSH_THRESHOLD);
// --- file data lokal ---
const DIR = './data';
const FILE_REPORTS = `${DIR}/reports.json`;
const FILE_RULES = `${DIR}/rules.json`;

// helper file json
async function ensureFiles() {
  await fs.mkdir(DIR, { recursive: true });
  try { await fs.access(FILE_REPORTS); } catch { await fs.writeFile(FILE_REPORTS, '[]'); }
  try { await fs.access(FILE_RULES); } catch {
    await fs.writeFile(FILE_RULES, JSON.stringify({
      version: 1, updatedAt: Date.now(), hosts: [], keywords: []
    }, null, 2));
  }
}
async function readJSON(p, fallback) {
  try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return fallback; }
}
async function writeJSON(p, obj) {
  await fs.writeFile(p, JSON.stringify(obj, null, 2));
}
function etagFrom(obj) {
  const h = crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex');
  return `"W/${h}"`;
}

// ===== Internal Flush Function (reusable) =====
async function performFlush(batchSize = 50) {
  await ensureFiles();
  const reports = await readJSON(FILE_REPORTS, []);
  const candidates = reports.filter(r => !r.processed).slice(0, batchSize);
  if (candidates.length === 0) return { ok: true, empty: true };

  const items = candidates.map(e => ({
    pageHost: e.pageHost || "", pageUrl: e.pageUrl || "",
    linkHost: e.linkHost || "", linkHref: e.linkHref || "",
    linkText: e.linkText || "", imgAlt: e.imgAlt || "",
    containerClass: e.containerClass || "", containerId: e.containerId || "",
    score: e.score || 0
  }));

  let out = [];

  if (!OPENAI_API_KEY) {
    console.log("[FLUSH] Dev mode: NO OPENAI_API_KEY, using heuristik only.");
    out = items.map(it => ({ judol: (it.score >= 4), confidence: it.score / 6, learn: { host: it.linkHost || null, keyword: null } }));
  } else {
    console.log("[FLUSH] Calling OpenAI model", OPENAI_MODEL, "for", items.length, "items");
    const userContent = `Kembalikan JSON array (panjang ${items.length}). 
Setiap elemen: {"judol": true|false, "confidence": 0..1, "learn": {"host?": string|null, "keyword?": string|null}}
Data:\n${JSON.stringify(items, null, 2)}`;

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        temperature: 0,
        messages: [
          { role: 'system', content: 'Jawab HANYA JSON valid.' },
          { role: 'user', content: userContent }
        ]
      })
    });
    const data = await resp.json();
    try { out = JSON.parse(data?.choices?.[0]?.message?.content || '[]'); } catch { out = []; }
  }

  // gabungkan ke rules
  const rules = await readJSON(FILE_RULES, { version: 1, updatedAt: Date.now(), hosts: [], keywords: [] });
  const hostSet = new Set(rules.hosts);
  const kwSet = new Set(rules.keywords);

  out.forEach((row, i) => {
    const src = candidates[i];
    if (row?.judol) {
      if (row.learn?.host) hostSet.add(String(row.learn.host).toLowerCase());
      if (src?.linkHost) hostSet.add(String(src.linkHost).toLowerCase());
      if (row.learn?.keyword) kwSet.add(String(row.learn.keyword).toLowerCase());
      src.processed = true;
    }
  });

  const nextRules = {
    version: (rules.version || 0) + 1,
    updatedAt: Date.now(),
    hosts: Array.from(hostSet),
    keywords: Array.from(kwSet)
  };
  await writeJSON(FILE_RULES, nextRules);
  await writeJSON(FILE_REPORTS, reports);

  return { ok: true, batch: candidates.length, rulesVersion: nextRules.version, hosts: nextRules.hosts.length, keywords: nextRules.keywords.length };
}

// 1) Kumpulkan kandidat dari ekstensi (batch)
app.post('/collect', async (req, res) => {
  await ensureFiles();
  const payload = req.body?.entries;
  if (!Array.isArray(payload) || payload.length === 0) {
    return res.status(400).json({ ok: false, error: 'entries[] required' });
  }
  const reports = await readJSON(FILE_REPORTS, []);
  const before = reports.length;

  // dedup sederhana: kunci berdasar pageHost+linkHref+containerClass
  const seen = new Set(reports.map(r => `${r.pageHost}|${r.linkHref}|${r.containerClass}`));
  for (const e of payload) {
    const key = `${e.pageHost || ''}|${e.linkHref || ''}|${e.containerClass || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      reports.push({ ...e, ts: e.ts || Date.now(), processed: false });
    }
  }
  await writeJSON(FILE_REPORTS, reports);

  // Auto-flush jika unprocessed >= threshold
  const unprocessed = reports.filter(r => !r.processed).length;
  let autoFlushResult = null;
  if (unprocessed >= AUTO_FLUSH_THRESHOLD && OPENAI_API_KEY) {
    console.log(`[AUTO-FLUSH] Triggered: ${unprocessed} unprocessed entries (threshold: ${AUTO_FLUSH_THRESHOLD})`);
    autoFlushResult = await performFlush(AUTO_FLUSH_THRESHOLD);
  }

  res.json({ ok: true, added: reports.length - before, total: reports.length, autoFlush: autoFlushResult });
});

// 2) Flush ke OpenAI (manual/periodik)
//    PROTECTED: kirim header 'x-admin-token: ...'
app.post('/admin/flush', async (req, res) => {
  if (req.headers['x-admin-token'] !== ADMIN_TOKEN) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  const BATCH = Number(req.body?.batchSize || 50);
  const result = await performFlush(BATCH);
  res.json(result);
});

// 3) Publikasi ruleset: dukung ETag + 304
app.get('/rules/latest', async (req, res) => {
  await ensureFiles();
  const rules = await readJSON(FILE_RULES, { version: 0, updatedAt: 0, hosts: [], keywords: [] });
  const tag = etagFrom(rules);
  res.setHeader('ETag', tag);
  if (req.headers['if-none-match'] === tag) return res.status(304).end();
  res.json(rules);
});

app.listen(PORT, () => console.log(`Server ready on http://localhost:${PORT}`));
