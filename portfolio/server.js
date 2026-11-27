'use strict';
/**
 * Portfolio — serveur Node.js sans dépendance externe.
 * Site public + API + espace d'administration.
 */
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

/* ---------- Configuration ---------- */
(function loadEnv() {
  const p = path.join(__dirname, '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
})();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';
const COOKIE_SECURE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : IS_PROD;
const TRUST_PROXY = process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1';
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
const CONTACT_WEBHOOK_URL = process.env.CONTACT_WEBHOOK_URL || '';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_TTL = 8 * 60 * 60 * 1000;

const CATEGORIES = ['Cybersécurité', 'Réseau', 'Systèmes', 'Cloud', 'Développement', 'Autre'];
const CERT_STATUS = ['Obtenue', 'En cours', 'Prévue'];
const EXP_TYPES = ['Expérience', 'Formation'];

/* ---------- Stockage GitHub (optionnel) ----------
 * Si GITHUB_TOKEN et GITHUB_REPO sont définis, les données (db.json) et les fichiers
 * envoyés (uploads/) sont stockés dans un dépôt GitHub privé. Idéal pour les hébergeurs
 * gratuits dont le disque est effacé à chaque redémarrage (Render, Koyeb…).
 */
const GH = process.env.GITHUB_TOKEN && process.env.GITHUB_REPO ? {
  token: process.env.GITHUB_TOKEN.trim(),
  repo: process.env.GITHUB_REPO.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''),
  branch: process.env.GITHUB_BRANCH || 'main',
  api: (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''),
  dbSha: null,
} : null;

async function gh(method, file, body, accept = 'application/vnd.github+json') {
  const enc = file.split('/').map(encodeURIComponent).join('/');
  const url = `${GH.api}/repos/${GH.repo}/contents/${enc}` + (method === 'GET' ? `?ref=${encodeURIComponent(GH.branch)}` : '');
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${GH.token}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'portfolio-server',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
}
async function ghFail(r) {
  const txt = await r.text().catch(() => '');
  const hint = r.status === 401 ? ' (jeton GitHub invalide ou expiré)' : r.status === 403 || r.status === 404 ? ' (vérifiez GITHUB_REPO et les permissions du jeton)' : '';
  return new Error(`GitHub ${r.status}${hint} : ${txt.slice(0, 200)}`);
}
async function ghRead(file) {
  const r = await gh('GET', file);
  if (r.status === 404) return null;
  if (!r.ok) throw await ghFail(r);
  const j = await r.json();
  if (j.content && j.encoding === 'base64') return { buf: Buffer.from(j.content, 'base64'), sha: j.sha };
  const raw = await gh('GET', file, null, 'application/vnd.github.raw'); // fichiers > 1 Mo
  if (!raw.ok) throw await ghFail(raw);
  return { buf: Buffer.from(await raw.arrayBuffer()), sha: j.sha };
}
async function ghWrite(file, buf, message, sha) {
  const body = { message, content: buf.toString('base64'), branch: GH.branch, ...(sha ? { sha } : {}) };
  let r = await gh('PUT', file, body);
  if (r.status === 409 || r.status === 422) { // empreinte obsolète : on relit puis on réessaie
    const cur = await ghRead(file).catch(() => null);
    r = await gh('PUT', file, { ...body, sha: cur?.sha });
  }
  if (!r.ok) throw await ghFail(r);
  return (await r.json()).content.sha;
}
async function ghDelete(file) {
  const meta = await gh('GET', file);
  if (!meta.ok) return;
  const { sha } = await meta.json();
  await gh('DELETE', file, { message: `Suppression de ${file}`, sha, branch: GH.branch });
}

/* ---------- Base de données (fichier JSON local ou GitHub) ---------- */
const db = { data: null, queue: Promise.resolve() };

async function loadDb() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const seed = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
  if (GH) {
    const f = await ghRead('db.json');
    if (f) {
      db.data = JSON.parse(f.buf.toString('utf8'));
      GH.dbSha = f.sha;
      console.log(`[db] Données chargées depuis GitHub (${GH.repo})`);
    } else {
      db.data = seed();
      GH.dbSha = await ghWrite('db.json', Buffer.from(JSON.stringify(db.data, null, 2)), 'Initialisation du contenu du portfolio');
      console.log(`[db] Dépôt GitHub ${GH.repo} initialisé depuis seed.json`);
    }
  } else {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(seed(), null, 2));
      console.log('[db] Base initialisée depuis seed.json');
    }
    db.data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  }
  for (const k of ['projects', 'skills', 'certifications', 'experience', 'messages']) db.data[k] ||= [];
  db.data.profile ||= {};
  db.data.auth ||= {};
}

async function persist() {
  const content = JSON.stringify(db.data, null, 2);
  if (GH) {
    GH.dbSha = await ghWrite('db.json', Buffer.from(content), `Mise à jour du contenu (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`, GH.dbSha);
  } else {
    const tmp = DB_FILE + '.' + process.pid + '.tmp';
    await fsp.writeFile(tmp, content);
    await fsp.rename(tmp, DB_FILE);
  }
}

/** Enregistre les données (écritures sérialisées). Rejette en cas d'échec. */
function save() {
  const run = db.queue.then(persist);
  db.queue = run.catch((e) => console.error('[db] Erreur de sauvegarde :', e.message));
  return run;
}

/* ---------- Utilitaires ---------- */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const now = () => new Date().toISOString();
const uid = () => crypto.randomBytes(9).toString('base64url');

const S = (v, max = 500) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);
const INT = (v, min, max, def = 0) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
function URLS(v) {
  const s = S(v, 1000);
  if (!s) return '';
  if (/^\/uploads\/[A-Za-z0-9_.-]+$/.test(s)) return s;
  try {
    const u = new URL(s);
    return ['http:', 'https:', 'mailto:'].includes(u.protocol) ? u.href : '';
  } catch { return ''; }
}
const EMAIL = (v) => {
  const s = S(v, 200);
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s) ? s : '';
};
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

function slugify(s) {
  return S(s, 140).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'projet';
}
function uniqueSlug(base, selfId) {
  const root = slugify(base);
  let slug = root, i = 2;
  while (db.data.projects.some((p) => p.slug === slug && p.id !== selfId)) slug = `${root}-${i++}`;
  return slug;
}
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Nettoyage / validation des données ---------- */
function cleanProfile(b = {}) {
  const l = b.links || {};
  return {
    name: S(b.name, 80), title: S(b.title, 120), tagline: S(b.tagline, 300), bio: S(b.bio, 5000),
    location: S(b.location, 100), email: EMAIL(b.email), phone: S(b.phone, 40),
    availability: S(b.availability, 120), yearsExperience: INT(b.yearsExperience, 0, 60),
    avatar: URLS(b.avatar), cv: URLS(b.cv), languages: S(b.languages, 200),
    links: {
      github: URLS(l.github), linkedin: URLS(l.linkedin), twitter: URLS(l.twitter),
      tryhackme: URLS(l.tryhackme), hackthebox: URLS(l.hackthebox), rootme: URLS(l.rootme), website: URLS(l.website),
    },
  };
}
function cleanSkills(list) {
  return arr(list, 12).map((g) => ({
    name: S(g?.name, 80),
    items: arr(g?.items, 40).map((it) => ({ name: S(it?.name, 60), level: INT(it?.level, 0, 100, 70) })).filter((i) => i.name),
  })).filter((g) => g.name);
}
function cleanCerts(list) {
  return arr(list, 60).map((c) => ({
    name: S(c?.name, 120), issuer: S(c?.issuer, 120), date: S(c?.date, 20),
    status: CERT_STATUS.includes(c?.status) ? c.status : 'Obtenue',
    credentialId: S(c?.credentialId, 80), url: URLS(c?.url),
  })).filter((c) => c.name);
}
function cleanExperience(list) {
  return arr(list, 60).map((e) => ({
    role: S(e?.role, 120), org: S(e?.org, 120), location: S(e?.location, 80),
    start: S(e?.start, 20), end: S(e?.end, 20),
    type: EXP_TYPES.includes(e?.type) ? e.type : 'Expérience', description: S(e?.description, 3000),
  })).filter((e) => e.role);
}
function cleanProject(b = {}, existing = {}) {
  const title = S(b.title, 140);
  if (!title) throw new HttpError(400, 'Le titre est obligatoire.');
  const tags = (Array.isArray(b.tags) ? b.tags : S(b.tags, 600).split(','))
    .map((t) => S(t, 40)).filter(Boolean).slice(0, 15);
  return {
    id: existing.id || uid(),
    title,
    slug: uniqueSlug(S(b.slug, 80) || title, existing.id),
    category: CATEGORIES.includes(b.category) ? b.category : 'Autre',
    summary: S(b.summary, 300),
    description: S(b.description, 15000),
    tags,
    image: URLS(b.image),
    repo: URLS(b.repo),
    demo: URLS(b.demo),
    date: /^\d{4}(-\d{2})?$/.test(S(b.date, 7)) ? S(b.date, 7) : '',
    featured: !!b.featured,
    published: b.published !== false,
    createdAt: existing.createdAt || now(),
    updatedAt: now(),
  };
}
const sortProjects = (list) => [...list].sort((a, b) =>
  (b.featured - a.featured) || String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));

/* ---------- Authentification ---------- */
const sessions = new Map(); // token -> { exp, csrf }

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw) {
  if (typeof pw !== 'string' || !pw) return false;
  const stored = db.data.auth.hash;
  if (stored) {
    const [, saltHex, hashHex] = stored.split('$');
    const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
    return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
  }
  const envPw = process.env.ADMIN_PASSWORD;
  if (!envPw) return false;
  const a = crypto.createHash('sha256').update(pw).digest();
  const b = crypto.createHash('sha256').update(envPw).digest();
  return crypto.timingSafeEqual(a, b);
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function getSession(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const s = sessions.get(token);
  if (!s || s.exp < Date.now()) { sessions.delete(token); return null; }
  s.exp = Date.now() + SESSION_TTL; // expiration glissante
  return { token, ...s };
}
function requireAdmin(req) {
  const s = getSession(req);
  if (!s) throw new HttpError(401, 'Authentification requise.');
  if (req.method !== 'GET' && req.headers['x-csrf-token'] !== s.csrf) throw new HttpError(403, 'Jeton CSRF invalide.');
  return s;
}
const cookie = (value, maxAge) =>
  `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${COOKIE_SECURE ? '; Secure' : ''}`;

/* ---------- Limitation de débit ---------- */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const t = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < t) { buckets.set(key, { count: 1, reset: t + windowMs }); return; }
  if (++b.count > max) throw new HttpError(429, 'Trop de tentatives. Réessayez plus tard.');
}
setInterval(() => {
  const t = Date.now();
  for (const [k, b] of buckets) if (b.reset < t) buckets.delete(k);
  for (const [k, s] of sessions) if (s.exp < t) sessions.delete(k);
}, 10 * 60 * 1000).unref();

const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';

/* ---------- HTTP helpers ---------- */
const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob: https:", "connect-src 'self'",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  ...(IS_PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
};

function send(req, res, status, body, headers = {}) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const type = headers['Content-Type'] || '';
  const h = { ...SECURITY_HEADERS, ...headers };
  if (buf.length > 1024 && /text|json|javascript|svg|xml/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    buf = zlib.gzipSync(buf);
    h['Content-Encoding'] = 'gzip';
    h['Vary'] = 'Accept-Encoding';
  }
  h['Content-Length'] = buf.length;
  res.writeHead(status, h);
  res.end(req.method === 'HEAD' ? undefined : buf);
}
const json = (req, res, status, data, headers = {}) =>
  send(req, res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });

function readJson(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    if (!/application\/json/.test(req.headers['content-type'] || '')) return reject(new HttpError(415, 'JSON attendu.'));
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Requête trop volumineuse.')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new HttpError(400, 'JSON invalide.')); }
    });
    req.on('error', reject);
  });
}

/* ---------- Fichiers statiques ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2',
};

async function serveFile(req, res, root, rel, cache) {
  const file = path.resolve(root, '.' + path.posix.normalize('/' + rel));
  if (!file.startsWith(root + path.sep)) throw new HttpError(404, 'Introuvable');
  let stat;
  try { stat = await fsp.stat(file); } catch { throw new HttpError(404, 'Introuvable'); }
  if (!stat.isFile()) throw new HttpError(404, 'Introuvable');
  const etag = `W/"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
  const ext = path.extname(file).toLowerCase();
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ETag: etag };
  if (ext === '.pdf') headers['Content-Disposition'] = 'inline';
  send(req, res, 200, await fsp.readFile(file), headers);
}

let indexTemplate = null;
async function serveIndex(req, res) {
  if (!indexTemplate || !IS_PROD) indexTemplate = await fsp.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const p = db.data.profile;
  const title = [p.name, p.title].filter(Boolean).join(' — ') || 'Portfolio';
  const desc = p.tagline || p.title || 'Portfolio professionnel';
  const base = SITE_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;
  const html = indexTemplate
    .replaceAll('%%TITLE%%', escapeHtml(title))
    .replaceAll('%%DESCRIPTION%%', escapeHtml(desc))
    .replaceAll('%%URL%%', escapeHtml(base))
    .replaceAll('%%IMAGE%%', escapeHtml(p.avatar ? base + p.avatar : ''));
  send(req, res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
}

/* ---------- Uploads ---------- */
const UPLOAD_TYPES = {
  'image/png': { ext: '.png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/jpeg': { ext: '.jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/webp': { ext: '.webp', magic: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'application/pdf': { ext: '.pdf', magic: (b) => b.toString('ascii', 0, 5) === '%PDF-' },
};
async function storeUpload(dataUrl) {
  const m = /^data:([a-z/+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || !UPLOAD_TYPES[m[1]]) throw new HttpError(400, 'Format non accepté (PNG, JPEG, WebP ou PDF).');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) throw new HttpError(413, 'Fichier trop volumineux (6 Mo max).');
  if (!UPLOAD_TYPES[m[1]].magic(buf)) throw new HttpError(400, 'Le contenu du fichier ne correspond pas à son type.');
  const name = crypto.randomBytes(12).toString('hex') + UPLOAD_TYPES[m[1]].ext;
  if (GH) await ghWrite('uploads/' + name, buf, `Ajout du fichier ${name}`);
  await fsp.writeFile(path.join(UPLOAD_DIR, name), buf);
  return '/uploads/' + name;
}
function isUploadUsed(url) {
  const d = db.data;
  return d.profile.avatar === url || d.profile.cv === url || d.projects.some((p) => p.image === url);
}
async function removeUploadIfOrphan(url) {
  if (!url || !url.startsWith('/uploads/') || isUploadUsed(url)) return;
  const name = path.basename(url);
  await fsp.unlink(path.join(UPLOAD_DIR, name)).catch(() => {});
  if (GH) ghDelete('uploads/' + name).catch((e) => console.warn('[github] suppression impossible :', e.message));
}
const UPLOAD_NAME = /^[a-f0-9]{24}\.(png|jpg|webp|pdf)$/;
/** Avec GitHub, récupère un fichier absent du cache local (disque éphémère). */
async function ensureUploadCached(name) {
  if (!GH || !UPLOAD_NAME.test(name)) return;
  const local = path.join(UPLOAD_DIR, name);
  if (fs.existsSync(local)) return;
  const f = await ghRead('uploads/' + name).catch(() => null);
  if (f) await fsp.writeFile(local, f.buf);
}

/* ---------- Données publiques ---------- */
function publicData() {
  const d = db.data;
  return {
    profile: d.profile,
    skills: d.skills,
    certifications: d.certifications,
    experience: d.experience,
    projects: sortProjects(d.projects.filter((p) => p.published)),
    categories: CATEGORIES,
  };
}

/* ---------- Routes ---------- */
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
  routes.push({ method, re, keys, handler });
};

route('GET', '/api/public', (req, res) => json(req, res, 200, publicData(), { 'Cache-Control': 'no-cache' }));

route('POST', '/api/contact', async (req, res) => {
  rateLimit('contact:' + clientIp(req), 5, 60 * 60 * 1000);
  const b = await readJson(req, 50_000);
  if (S(b.website)) return json(req, res, 200, { ok: true }); // pot de miel anti-robots
  const msg = {
    id: uid(), name: S(b.name, 100), email: EMAIL(b.email), subject: S(b.subject, 160),
    message: S(b.message, 5000), createdAt: now(), read: false,
  };
  if (!msg.name || !msg.email) throw new HttpError(400, 'Nom et e-mail valides requis.');
  if (msg.message.length < 10) throw new HttpError(400, 'Le message est trop court.');
  db.data.messages.unshift(msg);
  db.data.messages = db.data.messages.slice(0, 1000);
  await save();
  if (CONTACT_WEBHOOK_URL) {
    const text = `📩 Nouveau message de ${msg.name} <${msg.email}>\n${msg.subject ? 'Objet : ' + msg.subject + '\n' : ''}\n${msg.message}`;
    fetch(CONTACT_WEBHOOK_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: text.slice(0, 1900), text }),
      signal: AbortSignal.timeout(5000),
    }).catch((e) => console.warn('[webhook] échec :', e.message));
  }
  json(req, res, 201, { ok: true });
});

route('POST', '/api/admin/login', async (req, res) => {
  const ip = clientIp(req);
  rateLimit('login:' + ip, 8, 15 * 60 * 1000);
  const b = await readJson(req, 10_000);
  if (!db.data.auth.hash && !process.env.ADMIN_PASSWORD) {
    throw new HttpError(503, "Aucun mot de passe administrateur n'est configuré (variable ADMIN_PASSWORD).");
  }
  if (!verifyPassword(b.password)) {
    await new Promise((r) => setTimeout(r, 600));
    console.warn(`[auth] Échec de connexion depuis ${ip}`);
    throw new HttpError(401, 'Mot de passe incorrect.');
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  sessions.set(token, { exp: Date.now() + SESSION_TTL, csrf });
  json(req, res, 200, { ok: true, csrf }, { 'Set-Cookie': cookie(token, SESSION_TTL / 1000) });
});

route('POST', '/api/admin/logout', (req, res) => {
  const s = getSession(req);
  if (s) sessions.delete(s.token);
  json(req, res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
});

route('GET', '/api/admin/session', (req, res) => {
  const s = getSession(req);
  json(req, res, 200, s ? { authenticated: true, csrf: s.csrf } : { authenticated: false });
});

route('GET', '/api/admin/data', (req, res) => {
  requireAdmin(req);
  const { auth, ...rest } = db.data;
  json(req, res, 200, { ...rest, projects: sortProjects(rest.projects), categories: CATEGORIES, certStatus: CERT_STATUS, expTypes: EXP_TYPES });
});

route('PUT', '/api/admin/profile', async (req, res) => {
  requireAdmin(req);
  const old = db.data.profile;
  db.data.profile = cleanProfile(await readJson(req));
  await save();
  await removeUploadIfOrphan(old.avatar); await removeUploadIfOrphan(old.cv);
  json(req, res, 200, db.data.profile);
});

for (const [key, cleaner] of [['skills', cleanSkills], ['certifications', cleanCerts], ['experience', cleanExperience]]) {
  route('PUT', `/api/admin/${key}`, async (req, res) => {
    requireAdmin(req);
    db.data[key] = cleaner(await readJson(req));
    await save();
    json(req, res, 200, db.data[key]);
  });
}

route('POST', '/api/admin/projects', async (req, res) => {
  requireAdmin(req);
  const p = cleanProject(await readJson(req));
  db.data.projects.push(p);
  await save();
  json(req, res, 201, p);
});

route('PUT', '/api/admin/projects/:id', async (req, res, { id }) => {
  requireAdmin(req);
  const i = db.data.projects.findIndex((p) => p.id === id);
  if (i < 0) throw new HttpError(404, 'Projet introuvable.');
  const old = db.data.projects[i];
  const body = await readJson(req);
  db.data.projects[i] = cleanProject({ ...old, ...body }, old);
  await save();
  if (old.image !== db.data.projects[i].image) await removeUploadIfOrphan(old.image);
  json(req, res, 200, db.data.projects[i]);
});

route('DELETE', '/api/admin/projects/:id', async (req, res, { id }) => {
  requireAdmin(req);
  const p = db.data.projects.find((x) => x.id === id);
  if (!p) throw new HttpError(404, 'Projet introuvable.');
  db.data.projects = db.data.projects.filter((x) => x.id !== id);
  await save();
  await removeUploadIfOrphan(p.image);
  json(req, res, 200, { ok: true });
});

route('POST', '/api/admin/upload', async (req, res) => {
  requireAdmin(req);
  const b = await readJson(req, 9_000_000);
  json(req, res, 201, { url: await storeUpload(b.dataUrl) });
});

route('PATCH', '/api/admin/messages/:id', async (req, res, { id }) => {
  requireAdmin(req);
  const m = db.data.messages.find((x) => x.id === id);
  if (!m) throw new HttpError(404, 'Message introuvable.');
  m.read = !!(await readJson(req)).read;
  await save();
  json(req, res, 200, m);
});

route('DELETE', '/api/admin/messages/:id', async (req, res, { id }) => {
  requireAdmin(req);
  db.data.messages = db.data.messages.filter((x) => x.id !== id);
  await save();
  json(req, res, 200, { ok: true });
});

route('POST', '/api/admin/password', async (req, res) => {
  const s = requireAdmin(req);
  rateLimit('pw:' + clientIp(req), 5, 15 * 60 * 1000);
  const b = await readJson(req, 10_000);
  if (!verifyPassword(b.current)) throw new HttpError(401, 'Mot de passe actuel incorrect.');
  const next = String(b.next || '');
  if (next.length < 12) throw new HttpError(400, 'Le nouveau mot de passe doit contenir au moins 12 caractères.');
  db.data.auth.hash = hashPassword(next);
  await save();
  for (const k of sessions.keys()) if (k !== s.token) sessions.delete(k); // déconnecte les autres sessions
  json(req, res, 200, { ok: true });
});

route('GET', '/api/admin/export', (req, res) => {
  requireAdmin(req);
  const { auth, ...rest } = db.data;
  const date = new Date().toISOString().slice(0, 10);
  send(req, res, 200, JSON.stringify(rest, null, 2), {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Disposition': `attachment; filename="portfolio-sauvegarde-${date}.json"`,
  });
});

route('POST', '/api/admin/import', async (req, res) => {
  requireAdmin(req);
  const b = await readJson(req, 5_000_000);
  if (!b || typeof b !== 'object' || !b.profile) throw new HttpError(400, 'Fichier de sauvegarde invalide.');
  const projects = arr(b.projects, 500).map((p) => {
    const c = cleanProject(p, { id: S(p?.id, 40) || undefined, createdAt: S(p?.createdAt, 40) || undefined });
    return c;
  });
  db.data = {
    ...db.data,
    profile: cleanProfile(b.profile), skills: cleanSkills(b.skills), certifications: cleanCerts(b.certifications),
    experience: cleanExperience(b.experience), projects: [],
    messages: arr(b.messages, 1000).map((m) => ({
      id: S(m?.id, 40) || uid(), name: S(m?.name, 100), email: S(m?.email, 200), subject: S(m?.subject, 160),
      message: S(m?.message, 5000), createdAt: S(m?.createdAt, 40) || now(), read: !!m?.read,
    })),
  };
  for (const p of projects) { p.slug = uniqueSlug(p.slug, p.id); db.data.projects.push(p); }
  await save();
  json(req, res, 200, { ok: true, projects: projects.length });
});

route('GET', '/healthz', (req, res) => json(req, res, 200, { status: 'ok' }));

route('GET', '/robots.txt', (req, res) => {
  const base = SITE_URL || `http://${req.headers.host}`;
  send(req, res, 200, `User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`, { 'Content-Type': 'text/plain; charset=utf-8' });
});

route('GET', '/sitemap.xml', (req, res) => {
  const base = SITE_URL || `http://${req.headers.host}`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${escapeHtml(base)}/</loc><changefreq>weekly</changefreq></url></urlset>`;
  send(req, res, 200, xml, { 'Content-Type': 'application/xml; charset=utf-8' });
});

/* ---------- Serveur ---------- */
async function handle(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { throw new HttpError(400, 'URL invalide.'); }

  for (const r of routes) {
    const m = r.re.exec(pathname);
    if (!m) continue;
    if (r.method !== req.method && !(r.method === 'GET' && req.method === 'HEAD')) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
    return r.handler(req, res, params);
  }
  if (pathname.startsWith('/api/')) throw new HttpError(404, 'Route inconnue.');
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode non autorisée.');

  if (pathname === '/' || pathname === '/index.html') return serveIndex(req, res);
  if (pathname === '/admin' || pathname === '/admin/') {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return serveFile(req, res, PUBLIC_DIR, 'admin/index.html', 'no-cache');
  }
  if (pathname.startsWith('/uploads/')) await ensureUploadCached(pathname.slice(9));
  if (pathname.startsWith('/uploads/')) return serveFile(req, res, UPLOAD_DIR, pathname.slice(9), 'public, max-age=31536000, immutable');
  return serveFile(req, res, PUBLIC_DIR, pathname, IS_PROD ? 'public, max-age=3600' : 'no-cache');
}

async function notFound(req, res) {
  try {
    const html = await fsp.readFile(path.join(PUBLIC_DIR, '404.html'));
    send(req, res, 404, html, { 'Content-Type': 'text/html; charset=utf-8' });
  } catch { send(req, res, 404, 'Introuvable', { 'Content-Type': 'text/plain; charset=utf-8' }); }
}

const server = http.createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(e);
    if (res.headersSent) return res.end();
    const isApi = (req.url || '').startsWith('/api/');
    if (status === 404 && !isApi) return notFound(req, res);
    const msg = status >= 500 ? (/^GitHub/.test(e.message) ? "Échec de l'enregistrement sur GitHub. Réessayez dans un instant." : 'Erreur interne du serveur.') : e.message;
    json(req, res, status, { error: msg });
  }
});
server.headersTimeout = 15_000;
server.requestTimeout = 30_000;
loadDb()
  .then(() => server.listen(PORT, HOST, () => {
    console.log(`✔ Portfolio en ligne sur http://localhost:${PORT}  (admin : /admin)`);
    console.log(`  Stockage : ${GH ? 'GitHub (' + GH.repo + ')' : 'local (' + DATA_DIR + ')'}`);
    if (!db.data.auth.hash && !process.env.ADMIN_PASSWORD) {
      console.warn('⚠ Définissez ADMIN_PASSWORD pour activer l\'espace d\'administration.');
    }
  }))
  .catch((e) => { console.error('✖ Impossible de charger les données :', e.message); process.exit(1); });
const shutdown = () => { server.close(() => db.queue.finally(() => process.exit(0))); setTimeout(() => process.exit(0), 5000).unref(); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
