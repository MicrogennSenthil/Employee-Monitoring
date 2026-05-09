// ============================================================
// EmpMonitor — Production Backend Server
// ============================================================
// Features:
// - SQLite database (no external DB setup needed)
// - File-based screenshot storage (no S3)
// - Device management (add/remove from admin)
// - Password-protected agent shutdown
// - Admin authentication with bcrypt
// - WebSocket for real-time updates
// - Auto-seed demo data on first run
// ============================================================

import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Screenshot storage directory
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'data', 'screenshots');
if (!fs.existsSync(SCREENSHOTS_DIR)) fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
app.use('/screenshots', express.static(SCREENSHOTS_DIR));

// ============================================================
// SQLite DATABASE
// ============================================================
const DB_PATH = path.join(__dirname, '..', 'data', 'empmonitor.db');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    department TEXT,
    role TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    employee_id TEXT,
    hostname TEXT,
    os TEXT,
    ip TEXT,
    status TEXT DEFAULT 'offline',
    last_seen TEXT,
    registered_at TEXT DEFAULT (datetime('now')),
    agent_version TEXT,
    agent_password_hash TEXT,
    is_active INTEGER DEFAULT 1,
    FOREIGN KEY (employee_id) REFERENCES employees(id)
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    employee_id TEXT,
    app_name TEXT,
    window_title TEXT,
    url TEXT,
    category TEXT DEFAULT 'neutral',
    duration INTEGER DEFAULT 0,
    timestamp TEXT NOT NULL,
    end_time TEXT,
    icon TEXT,
    FOREIGN KEY (device_id) REFERENCES devices(id)
  );

  CREATE TABLE IF NOT EXISTS screenshots (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    employee_id TEXT,
    filename TEXT NOT NULL,
    app_name TEXT,
    window_title TEXT,
    timestamp TEXT NOT NULL,
    file_size INTEGER DEFAULT 0,
    FOREIGN KEY (device_id) REFERENCES devices(id)
  );

  CREATE TABLE IF NOT EXISTS daily_reports (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    employee_id TEXT,
    date TEXT NOT NULL,
    total_active_time INTEGER DEFAULT 0,
    productive_time INTEGER DEFAULT 0,
    unproductive_time INTEGER DEFAULT 0,
    idle_time INTEGER DEFAULT 0,
    productivity_score INTEGER DEFAULT 0,
    top_apps TEXT,
    top_urls TEXT,
    login_time TEXT,
    logout_time TEXT,
    FOREIGN KEY (device_id) REFERENCES devices(id)
  );

  CREATE INDEX IF NOT EXISTS idx_activity_device_date ON activity_logs(device_id, timestamp);
  CREATE INDEX IF NOT EXISTS idx_screenshots_device_date ON screenshots(device_id, timestamp);
  CREATE INDEX IF NOT EXISTS idx_reports_device_date ON daily_reports(device_id, date);

  CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'gemini',
    key_value TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

// ============================================================
// SEED DEFAULT DATA (only on first run)
// ============================================================
const adminExists = db.prepare('SELECT COUNT(*) as count FROM admins').get();
if (adminExists.count === 0) {
  const adminId = uuidv4();
  const defaultPassword = process.env.ADMIN_PASSWORD || 'change-me-on-first-login';
  const hashedPassword = bcrypt.hashSync(defaultPassword, 10);
  db.prepare('INSERT INTO admins (id, email, password, name) VALUES (?, ?, ?, ?)').run(adminId, process.env.ADMIN_EMAIL || 'admin@company.com', hashedPassword, 'Admin');

  // Demo employees
  const demoEmployees = [
    { id: 'emp-001', name: 'Rajesh Kumar', email: 'rajesh@company.com', department: 'Engineering', role: 'Developer' },
    { id: 'emp-002', name: 'Priya Sharma', email: 'priya@company.com', department: 'Design', role: 'Designer' },
    { id: 'emp-003', name: 'Amit Patel', email: 'amit@company.com', department: 'Engineering', role: 'Developer' },
  ];

  const insertEmp = db.prepare('INSERT INTO employees (id, name, email, department, role) VALUES (?, ?, ?, ?, ?)');
  demoEmployees.forEach(e => insertEmp.run(e.id, e.name, e.email, e.department, e.role));

  // Demo devices
  const demoDevices = [
    { id: 'SYS-001', employeeId: 'emp-001', hostname: 'DESKTOP-RK01', os: 'Windows 11', ip: '192.168.1.101', status: 'online' },
    { id: 'SYS-002', employeeId: 'emp-002', hostname: 'DESKTOP-PS02', os: 'Windows 11', ip: '192.168.1.102', status: 'idle' },
    { id: 'SYS-003', employeeId: 'emp-003', hostname: 'DESKTOP-AP03', os: 'Windows 10', ip: '192.168.1.103', status: 'offline' },
  ];

  const now = new Date().toISOString();
  const insertDev = db.prepare('INSERT INTO devices (id, employee_id, hostname, os, ip, status, last_seen, agent_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  demoDevices.forEach(d => insertDev.run(d.id, d.employeeId, d.hostname, d.os, d.ip, d.status, now, '2.1.0'));

  // Demo activity logs for today
  const today = new Date().toISOString().split('T')[0];
  const apps = [
    { name: 'Visual Studio Code', cat: 'productive', icon: '💻' },
    { name: 'Google Chrome', cat: 'neutral', icon: '🌐' },
    { name: 'Slack', cat: 'productive', icon: '💬' },
    { name: 'YouTube', cat: 'unproductive', icon: '📺' },
    { name: 'Microsoft Excel', cat: 'productive', icon: '📊' },
    { name: 'Terminal', cat: 'productive', icon: '⬛' },
    { name: 'Idle', cat: 'idle', icon: '💤' },
  ];

  const insertLog = db.prepare('INSERT INTO activity_logs (id, device_id, employee_id, app_name, window_title, category, duration, timestamp, end_time, icon) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');

  demoDevices.forEach(dev => {
    let t = new Date(`${today}T09:30:00`);
    for (let i = 0; i < 15; i++) {
      const a = apps[Math.floor(Math.random() * apps.length)];
      const dur = Math.floor(Math.random() * 1200) + 300;
      const end = new Date(t.getTime() + dur * 1000);
      insertLog.run(uuidv4(), dev.id, dev.employeeId, a.name, `${a.name} - Working`, a.cat, dur, t.toISOString(), end.toISOString(), a.icon);
      t = end;
    }
  });

  // Demo daily reports for past 7 days
  const insertReport = db.prepare('INSERT INTO daily_reports (id, device_id, employee_id, date, total_active_time, productive_time, unproductive_time, idle_time, productivity_score, top_apps, login_time, logout_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (let d = 0; d < 7; d++) {
    const rd = new Date(); rd.setDate(rd.getDate() - d);
    const dateStr = rd.toISOString().split('T')[0];
    demoDevices.forEach(dev => {
      const total = Math.floor(25000 + Math.random() * 7000);
      const prod = Math.floor(total * (0.55 + Math.random() * 0.35));
      const idle = Math.floor(total * (0.05 + Math.random() * 0.1));
      const unprod = total - prod - idle;
      const score = Math.round(prod / total * 100);
      const topApps = JSON.stringify([{ name: 'VS Code', duration: 4000 }, { name: 'Chrome', duration: 3000 }, { name: 'Slack', duration: 1500 }]);
      insertReport.run(uuidv4(), dev.id, dev.employeeId, dateStr, total, prod, unprod, idle, score, topApps, '09:30', `${17 + Math.floor(Math.random() * 2)}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}`);
    });
  }

  console.log('✅ Database initialized with demo data');
}

// ============================================================
// HELPER
// ============================================================
function generateDeviceId() {
  const count = db.prepare('SELECT COUNT(*) as c FROM devices').get().c;
  return `SYS-${String(count + 1).padStart(3, '0')}`;
}

function sanitizeEmployeeName(name) {
  if (!name || typeof name !== 'string') return null;
  // Remove BOM/zero-width characters that can appear from Windows scripts.
  return name.replace(/^[\uFEFF\u200B-\u200D]+/, '').trim();
}

// ============================================================
// AUTH ROUTES
// ============================================================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email);
  if (!admin || !bcrypt.compareSync(password, admin.password)) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  res.json({ token: `jwt-${uuidv4()}`, user: { id: admin.id, name: admin.name, email: admin.email, role: 'admin' } });
});

app.post('/api/auth/change-password', (req, res) => {
  const { email, currentPassword, newPassword } = req.body;
  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email);
  if (!admin || !bcrypt.compareSync(currentPassword, admin.password)) {
    return res.status(401).json({ message: 'Invalid current password' });
  }
  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE admins SET password = ? WHERE id = ?').run(hash, admin.id);
  res.json({ message: 'Password changed successfully' });
});

// ============================================================
// API KEY MANAGEMENT
// ============================================================
app.get('/api/settings/keys', (req, res) => {
  const rows = db.prepare('SELECT id, name, provider, is_active, created_at, key_value FROM api_keys ORDER BY created_at DESC').all();
  const keys = rows.map(k => ({
    id: k.id, name: k.name, provider: k.provider, is_active: k.is_active, created_at: k.created_at,
    masked: k.key_value.slice(0, 6) + '############' + k.key_value.slice(-4),
  }));
  res.json(keys);
});

app.post('/api/settings/keys', (req, res) => {
  const { name, provider, key_value } = req.body;
  if (!name || !key_value) return res.status(400).json({ error: 'name and key_value required' });
  const id = uuidv4();
  db.prepare('INSERT INTO api_keys (id, name, provider, key_value) VALUES (?, ?, ?, ?)').run(id, name, provider || 'gemini', key_value.trim());
  res.json({ id, name, provider: provider || 'gemini', message: 'API key saved' });
});

app.patch('/api/settings/keys/:id', (req, res) => {
  const { is_active } = req.body;
  db.prepare('UPDATE api_keys SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, req.params.id);
  res.json({ message: 'Updated' });
});

app.delete('/api/settings/keys/:id', (req, res) => {
  db.prepare('DELETE FROM api_keys WHERE id = ?').run(req.params.id);
  res.json({ message: 'Deleted' });
});

// ============================================================
// SETTINGS CONFIG API
// ============================================================
const DEFAULT_SETTINGS = {
  screenshotInterval: '2 min',
  refreshRate: '3s (Standard)',
  idleThreshold: '15',
  suspiciousAlerts: 'true',
  dataRetention: '30',
};

app.get('/api/settings/config', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM app_settings').all();
  const config = { ...DEFAULT_SETTINGS };
  rows.forEach(r => { config[r.key] = r.value; });
  res.json(config);
});

app.post('/api/settings/config', (req, res) => {
  const allowed = ['screenshotInterval','refreshRate','idleThreshold','suspiciousAlerts','dataRetention'];
  const upsert = db.prepare(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);
  const save = db.transaction((data) => {
    for (const [k, v] of Object.entries(data)) {
      if (allowed.includes(k)) upsert.run(k, String(v));
    }
  });
  save(req.body);
  res.json({ success: true, saved: Object.keys(req.body).filter(k => allowed.includes(k)) });
});


// ============================================================
// MULTI-PROVIDER AI ENGINE
// ============================================================
const PROVIDER_DEFAULTS = {
  gemini: 'gemini-1.5-flash', openai: 'gpt-4o',
  anthropic: 'claude-3-haiku-20240307', groq: 'meta-llama/llama-4-scout-17b-16e-instruct',
  mistral: 'pixtral-12b-2409', custom: 'gpt-4o',
};

const OAI_ENDPOINTS = {
  openai: 'https://api.openai.com/v1/chat/completions',
  groq:   'https://api.groq.com/openai/v1/chat/completions',
  mistral:'https://api.mistral.ai/v1/chat/completions',
  custom: 'https://api.openai.com/v1/chat/completions',
};

async function callVisionAI(provider, apiKey, model, base64, mimeType, prompt) {
  const m = model || PROVIDER_DEFAULTS[provider] || 'gpt-4o';
  if (provider === 'gemini') {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent?key=' + apiKey;
    const r = await fetch(url, { method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 300 } }) });
    const d = await r.json(); if (d.error) throw new Error(d.error.message);
    return d.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
  if (provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: {'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01'},
      body: JSON.stringify({ model: m, max_tokens: 300, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64 } },
        { type: 'text', text: prompt }
      ]}] }) });
    const d = await r.json(); if (d.error) throw new Error(JSON.stringify(d.error));
    return d.content?.[0]?.text || '';
  }
  const url = OAI_ENDPOINTS[provider] || OAI_ENDPOINTS.openai;
  const r = await fetch(url, { method: 'POST',
    headers: {'Content-Type':'application/json','Authorization':'Bearer '+apiKey},
    body: JSON.stringify({ model: m, messages: [{ role: 'user', content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: 'data:'+mimeType+';base64,'+base64 } }
    ]}], max_tokens: 300 }) });
  const d = await r.json(); if (d.error) throw new Error(d.error.message || JSON.stringify(d.error));
  return d.choices?.[0]?.message?.content || '';
}

async function callTextAI(provider, apiKey, model, prompt) {
  const m = model || PROVIDER_DEFAULTS[provider] || 'gpt-4o';
  if (provider === 'gemini') {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent?key=' + apiKey;
    const r = await fetch(url, { method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 300 } }) });
    const d = await r.json(); return d.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
  if (provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: {'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01'},
      body: JSON.stringify({ model: m, max_tokens: 300, messages: [{ role: 'user', content: prompt }] }) });
    const d = await r.json(); return d.content?.[0]?.text || '';
  }
  const url = OAI_ENDPOINTS[provider] || OAI_ENDPOINTS.openai;
  const r = await fetch(url, { method: 'POST',
    headers: {'Content-Type':'application/json','Authorization':'Bearer '+apiKey},
    body: JSON.stringify({ model: m, messages: [{ role: 'user', content: prompt }], max_tokens: 300 }) });
  const d = await r.json(); return d.choices?.[0]?.message?.content || '';
}

// ============================================================
// AI REPORT ANALYSIS
// ============================================================
app.post('/api/reports/ai-analyze', async (req, res) => {
  const { deviceId, date, timeFrom, timeTo, keyId } = req.body;
  if (!deviceId || !date) return res.status(400).json({ error: 'deviceId and date required' });

  const keyRow = keyId
    ? db.prepare('SELECT * FROM api_keys WHERE id = ?').get(keyId)
    : db.prepare('SELECT * FROM api_keys WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1').get();
  if (!keyRow) return res.status(400).json({ error: 'No active API key found. Add one in Settings > API Key Manager.' });

  const { provider, key_value: apiKey } = keyRow;
  const PROMPT = 'You are an employee activity monitor AI. Analyze this screenshot. Format as JSON: {"activity":"...","application":"...","status":"WORKING|IDLE|SUSPICIOUS","insight":"...","productive":true|false}';

  let allShots = db.prepare('SELECT * FROM screenshots WHERE device_id = ? AND DATE(timestamp) = ? ORDER BY timestamp ASC').all(deviceId, date);
  if (timeFrom && timeTo) {
    allShots = allShots.filter(s => {
      const t = new Date(s.timestamp);
      const tStr = String(t.getHours()).padStart(2,'0') + ':' + String(t.getMinutes()).padStart(2,'0');
      return tStr >= timeFrom && tStr <= timeTo;
    });
  }
  if (allShots.length === 0) return res.json({ analyses: [], aiSummary: 'No screenshots found.', total: 0, provider });

  const toAnalyze = allShots.length > 20
    ? allShots.filter((_, i) => i % Math.ceil(allShots.length / 20) === 0).slice(0, 20)
    : allShots;

  const analyses = [];
  for (const ss of toAnalyze) {
    try {
      const imgPath = path.join(SCREENSHOTS_DIR, ss.filename);
      if (!fs.existsSync(imgPath)) continue;
      const base64 = fs.readFileSync(imgPath).toString('base64');
      const mimeType = ss.filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
      const text = await callVisionAI(provider, apiKey, null, base64, mimeType, PROMPT);
      const jsonMatch = text.match(/{[sS]*}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { activity: text, application: ss.app_name || 'Unknown', status: 'WORKING', insight: text, productive: true };
      analyses.push({ ...ss, ai: parsed });
    } catch (e) { analyses.push({ ...ss, aiError: e.message }); }
  }

  const working = analyses.filter(a => a.ai?.status === 'WORKING').length;
  const idle = analyses.filter(a => a.ai?.status === 'IDLE').length;
  const suspicious = analyses.filter(a => a.ai?.status === 'SUSPICIOUS').length;
  const productivityPct = analyses.length > 0 ? Math.round(working / analyses.length * 100) : 0;
  const appMap = {};
  analyses.forEach(a => { const app = a.ai?.application || a.app_name || 'Unknown'; appMap[app] = (appMap[app] || 0) + 1; });
  const topApps = Object.entries(appMap).sort((a,b) => b[1]-a[1]).slice(0,5).map(([app,count]) => ({ app, count }));

  let aiSummary = '';
  try {
    const sp = 'Employee monitoring summary: analyzed=' + analyses.length + ' working=' + working + ' idle=' + idle + ' suspicious=' + suspicious + ' productivity=' + productivityPct + '% top_apps=' + topApps.map(a=>a.app).join(',') + ' date=' + date + ' time=' + (timeFrom||'00:00') + '-' + (timeTo||'23:59') + '. Write 3-4 sentences professional HR report summary.';
    aiSummary = await callTextAI(provider, apiKey, null, sp);
  } catch(e) { aiSummary = ''; }

  res.json({ total: allShots.length, analyzed: analyses.length, working, idle, suspicious, productivityPct, topApps, aiSummary, analyses, provider, modelUsed: PROVIDER_DEFAULTS[provider] });
});

// ============================================================
// PROJECT REPORT — MULTI-PERSON AI ANALYSIS
// ============================================================
app.post('/api/reports/project-analyze', async (req, res) => {
  const { deviceIds, date, timeFrom, timeTo, keyId } = req.body;
  if (!deviceIds || !Array.isArray(deviceIds) || deviceIds.length === 0 || !date)
    return res.status(400).json({ error: 'deviceIds (array) and date required' });

  const keyRow = keyId
    ? db.prepare('SELECT * FROM api_keys WHERE id = ?').get(keyId)
    : db.prepare('SELECT * FROM api_keys WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1').get();
  if (!keyRow) return res.status(400).json({ error: 'No active API key found. Add one in Settings > API Key Manager.' });

  const { provider, key_value: apiKey } = keyRow;

  const PROJ_PROMPT = 'You are analyzing an employee screenshot for project monitoring. Respond with JSON only: {"activity":"what they are doing in 1 sentence","application":"app or website name","project":"project or task name if identifiable, else Unknown","status":"WORKING|IDLE|SUSPICIOUS","productive":true|false,"insight":"1 brief sentence"}';

  const personResults = [];

  for (const deviceId of deviceIds) {
    const device = db.prepare('SELECT * FROM devices WHERE id = ?').get(deviceId);
    let shots = db.prepare('SELECT * FROM screenshots WHERE device_id = ? AND DATE(timestamp) = ? ORDER BY timestamp ASC').all(deviceId, date);

    if (timeFrom && timeTo) {
      shots = shots.filter(s => {
        const t = new Date(s.timestamp);
        const tStr = String(t.getHours()).padStart(2,'0') + ':' + String(t.getMinutes()).padStart(2,'0');
        return tStr >= timeFrom && tStr <= timeTo;
      });
    }

    // Sample up to 8 screenshots per person
    const toAnalyze = shots.length > 8
      ? shots.filter((_, i) => i % Math.ceil(shots.length / 8) === 0).slice(0, 8)
      : shots;

    const analyses = [];
    for (const ss of toAnalyze) {
      try {
        const imgPath = path.join(SCREENSHOTS_DIR, ss.filename);
        if (!fs.existsSync(imgPath)) continue;
        const base64 = fs.readFileSync(imgPath).toString('base64');
        const mimeType = ss.filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
        const text = await callVisionAI(provider, apiKey, null, base64, mimeType, PROJ_PROMPT);
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { activity: text, application: ss.app_name || 'Unknown', project: 'Unknown', status: 'WORKING', productive: true, insight: text };
        analyses.push({ ...ss, ai: parsed });
      } catch (e) {
        analyses.push({ ...ss, aiError: e.message });
      }
    }

    const working    = analyses.filter(a => a.ai?.status === 'WORKING').length;
    const idle       = analyses.filter(a => a.ai?.status === 'IDLE').length;
    const suspicious = analyses.filter(a => a.ai?.status === 'SUSPICIOUS').length;
    const productivityPct = analyses.length > 0 ? Math.round(working / analyses.length * 100) : 0;

    // Estimate time (each screenshot ≈ 2 min interval)
    const totalMinutes = shots.length * 2;
    const workingMinutes = Math.round(totalMinutes * (working / Math.max(analyses.length, 1)));
    const idleMinutes    = Math.round(totalMinutes * (idle    / Math.max(analyses.length, 1)));

    // Top apps
    const appMap = {};
    analyses.forEach(a => { const app = a.ai?.application || a.app_name || 'Unknown'; appMap[app] = (appMap[app] || 0) + 1; });
    const topApps = Object.entries(appMap).sort((a,b) => b[1]-a[1]).slice(0,4).map(([app,count]) => ({ app, count }));

    // Detected projects
    const projectMap = {};
    analyses.forEach(a => { if (a.ai?.project && a.ai.project !== 'Unknown') projectMap[a.ai.project] = (projectMap[a.ai.project] || 0) + 1; });
    const detectedProjects = Object.keys(projectMap);

    // Key activities
    const keyActivities = [...new Set(analyses.filter(a => a.ai?.activity).map(a => a.ai.activity))].slice(0, 4);

    personResults.push({
      deviceId,
      name: device?.employee_name || device?.hostname || deviceId,
      department: device?.department || 'General',
      totalShots: shots.length,
      analyzed: analyses.length,
      working, idle, suspicious,
      productivityPct,
      workingMinutes,
      idleMinutes,
      topApps,
      detectedProjects,
      keyActivities,
      analyses,   // full list for drill-down
    });
  }

  // Cross-team AI summary
  let teamSummary = '';
  let detectedProjects = [];
  try {
    const allProjects = new Set();
    personResults.forEach(p => p.detectedProjects.forEach(proj => allProjects.add(proj)));
    detectedProjects = [...allProjects];

    const teamData = personResults.map(p =>
      `${p.name} (${p.department}): ${p.working} working / ${p.idle} idle / ${p.suspicious} suspicious screenshots, ${p.productivityPct}% productive. Top apps: ${p.topApps.map(a=>a.app).join(', ')}. Detected projects: ${p.detectedProjects.join(', ') || 'Unknown'}. Key activities: ${p.keyActivities.slice(0,2).join('; ')}`
    ).join('\n');

    const summaryPrompt = `You are an HR analytics AI. Analyze this team's work session on ${date} (${timeFrom||'00:00'} to ${timeTo||'23:59'}):\n\n${teamData}\n\nWrite a comprehensive 4-5 sentence project report covering: (1) what project(s) this team is working on, (2) each person's contribution and productivity, (3) who is leading the work, (4) any concerns or idle time, (5) overall project health score and recommendation. Be specific, professional, and actionable.`;

    teamSummary = await callTextAI(provider, apiKey, null, summaryPrompt);
  } catch(e) { teamSummary = ''; }

  const sorted = [...personResults].sort((a, b) => b.productivityPct - a.productivityPct);

  res.json({
    date, timeFrom, timeTo, provider,
    persons: personResults,
    sortedByProductivity: sorted.map(p => ({ name: p.name, productivityPct: p.productivityPct, workingMinutes: p.workingMinutes })),
    detectedProjects,
    teamSummary,
    totalAnalyzed: personResults.reduce((a, p) => a + p.analyzed, 0),
  });
});


app.get('/api/employees', (req, res) => {
  res.json(db.prepare('SELECT * FROM employees ORDER BY name').all());
});

app.post('/api/employees', (req, res) => {
  const { name, email, department, role } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO employees (id, name, email, department, role) VALUES (?, ?, ?, ?, ?)').run(id, name, email || null, department || null, role || null);
  res.status(201).json({ id, name, email, department, role });
});

app.delete('/api/employees/:id', (req, res) => {
  db.prepare('UPDATE devices SET is_active = 0 WHERE employee_id = ?').run(req.params.id);
  db.prepare('DELETE FROM employees WHERE id = ?').run(req.params.id);
  res.json({ message: 'Employee removed' });
});

// ============================================================
// DEVICE MANAGEMENT
// ============================================================
app.get('/api/devices', (req, res) => {
  const devices = db.prepare(`
    SELECT d.*, e.name as employee_name, e.email as employee_email, e.department
    FROM devices d LEFT JOIN employees e ON d.employee_id = e.id
    WHERE d.is_active = 1 ORDER BY d.registered_at DESC
  `).all();
  res.json(devices);
});

app.get('/api/devices/:id', (req, res) => {
  const device = db.prepare(`
    SELECT d.*, e.name as employee_name, e.email as employee_email, e.department, e.role
    FROM devices d LEFT JOIN employees e ON d.employee_id = e.id WHERE d.id = ?
  `).get(req.params.id);
  if (!device) return res.status(404).json({ message: 'Device not found' });
  res.json(device);
});

// Agent registration (called by agent on first run)
app.post('/api/devices/register', (req, res) => {
  const { hostname, os: osName, employeeId, employeeName, agentVersion, agentPassword } = req.body;
  const cleanEmployeeName = sanitizeEmployeeName(employeeName);

  // Create employee if name provided but no ID
  let empId = employeeId;
  if (!empId && cleanEmployeeName) {
    empId = uuidv4();
    db.prepare('INSERT OR IGNORE INTO employees (id, name) VALUES (?, ?)').run(empId, cleanEmployeeName);
  }

  const id = generateDeviceId();
  const passwordHash = agentPassword ? bcrypt.hashSync(agentPassword, 10) : null;

  db.prepare(`INSERT INTO devices (id, employee_id, hostname, os, ip, status, last_seen, agent_version, agent_password_hash)
    VALUES (?, ?, ?, ?, ?, 'online', ?, ?, ?)`
  ).run(id, empId, hostname, osName, req.ip, new Date().toISOString(), agentVersion || '2.1.0', passwordHash);

  io.emit('device:registered', { deviceId: id, hostname });
  res.status(201).json({ deviceId: id, message: 'Device registered successfully' });
});

// Remove device (admin only)
app.delete('/api/devices/:id', (req, res) => {
  db.prepare('UPDATE devices SET is_active = 0, status = ? WHERE id = ?').run('removed', req.params.id);
  io.emit('device:removed', { deviceId: req.params.id });
  res.json({ message: 'Device removed' });
});

// Agent shutdown verification (requires password)
app.post('/api/devices/:id/verify-shutdown', (req, res) => {
  const { password } = req.body;
  const device = db.prepare('SELECT agent_password_hash FROM devices WHERE id = ?').get(req.params.id);
  if (!device) return res.status(404).json({ message: 'Device not found' });
  if (!device.agent_password_hash) return res.json({ authorized: true });
  const valid = bcrypt.compareSync(password, device.agent_password_hash);
  res.json({ authorized: valid });
});

// Check if device is still allowed
app.get('/api/devices/:id/status', (req, res) => {
  const device = db.prepare('SELECT is_active, status FROM devices WHERE id = ?').get(req.params.id);
  if (!device) return res.json({ active: false, status: 'unknown' });
  res.json({ active: device.is_active === 1, status: device.status });
});

// Heartbeat
app.post('/api/devices/:id/heartbeat', (req, res) => {
  db.prepare('UPDATE devices SET status = ?, last_seen = ?, ip = ? WHERE id = ?').run('online', new Date().toISOString(), req.ip, req.params.id);
  io.emit('device:heartbeat', { deviceId: req.params.id, status: 'online' });
  const device = db.prepare('SELECT is_active FROM devices WHERE id = ?').get(req.params.id);
  res.json({ ok: true, active: device?.is_active === 1 });
});

// ============================================================
// ACTIVITY LOGS
// ============================================================
app.post('/api/activity', (req, res) => {
  const { deviceId, events } = req.body;
  // Look up device's employee_id from DB (handles MAC/unknown devices)
  const deviceRow = db.prepare('SELECT employee_id FROM devices WHERE id = ?').get(deviceId);
  const deviceEmployeeId = deviceRow ? deviceRow.employee_id : null;

  const insert = db.prepare('INSERT INTO activity_logs (id, device_id, employee_id, app_name, window_title, url, category, duration, timestamp, end_time, icon) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const items = events || [req.body];
  try {
    const transaction = db.transaction((logs) => {
      logs.forEach(event => {
        const id = uuidv4();
        const empId = event.employeeId || deviceEmployeeId || null;
        insert.run(id, deviceId || event.deviceId, empId, event.appName, event.windowTitle, event.url || null, event.category || 'neutral', event.duration || 0, event.timestamp || new Date().toISOString(), event.endTime || null, event.icon || '📱');
      });
    });
    transaction(items);
    const lastEvent = items[items.length - 1];
    io.emit('activity:new', { deviceId, count: items.length, latest: { appName: lastEvent.appName, windowTitle: lastEvent.windowTitle, category: lastEvent.category, duration: lastEvent.duration, timestamp: lastEvent.timestamp } });
    res.status(201).json({ saved: items.length });
  } catch (err) {
    console.error('Activity insert error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/activity/:deviceId', (req, res) => {
  const date = req.query.date || new Date().toISOString().split('T')[0];
  const logs = db.prepare(`SELECT * FROM activity_logs WHERE device_id = ? AND date(timestamp) = ? ORDER BY timestamp ASC`).all(req.params.deviceId, date);
  res.json(logs);
});

app.get('/api/activity', (req, res) => {
  const date = req.query.date || new Date().toISOString().split('T')[0];
  const logs = db.prepare(`SELECT * FROM activity_logs WHERE date(timestamp) = ? ORDER BY timestamp ASC`).all(date);
  res.json(logs);
});

// ============================================================
// SCREENSHOTS (stored on filesystem, not S3)
// ============================================================
const ssStorage = multer.diskStorage({
  destination: SCREENSHOTS_DIR,
  filename: (req, file, cb) => cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}.png`)
});
const uploadSS = multer({ storage: ssStorage, limits: { fileSize: 10 * 1024 * 1024 } });

app.post('/api/screenshots', uploadSS.single('screenshot'), (req, res) => {
  const id = uuidv4();
  const fileSize = req.file ? req.file.size : 0;
  db.prepare('INSERT INTO screenshots (id, device_id, employee_id, filename, app_name, window_title, timestamp, file_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, req.body.deviceId, req.body.employeeId || null, req.file?.filename || '', req.body.appName || '', req.body.windowTitle || '', new Date().toISOString(), fileSize);
  io.emit('screenshot:new', { deviceId: req.body.deviceId, id, filename: req.file?.filename, appName: req.body.appName || '', windowTitle: req.body.windowTitle || '', timestamp: new Date().toISOString() });
  res.status(201).json({ id, filename: req.file?.filename });
});

// Get all dates that have screenshots (for date picker auto-select)
app.get('/api/screenshots/dates', (req, res) => {
  const dates = db.prepare(
    `SELECT DISTINCT date(timestamp) as d FROM screenshots ORDER BY d DESC`
  ).all().map(r => r.d);
  res.json(dates);
});

app.get('/api/screenshots/:deviceId', (req, res) => {
  const date = req.query.date || new Date().toISOString().split('T')[0];
  const shots = db.prepare('SELECT * FROM screenshots WHERE device_id = ? AND date(timestamp) = ? ORDER BY timestamp ASC').all(req.params.deviceId, date);
  res.json(shots);
});

// Serve screenshot file by filename
app.get('/api/screenshots/file/:filename', (req, res) => {
  const fp = path.join(SCREENSHOTS_DIR, req.params.filename);
  if (!fs.existsSync(fp)) return res.status(404).send('Not found');
  res.sendFile(fp);
});

// ── Agent JSON screenshot upload (used by Python agent) ──────
app.post('/api/agent/screenshot', (req, res) => {
  try {
    const { deviceId, password, screenshot, appName, windowTitle, timestamp, hostname, os: osName } = req.body;
    if (!deviceId || !screenshot) return res.status(400).json({ error: 'deviceId and screenshot required' });

    // Save base64 screenshot to file
    const filename = `${Date.now()}-${uuidv4().slice(0,8)}.jpg`;
    const filepath = path.join(SCREENSHOTS_DIR, filename);
    const buf = Buffer.from(screenshot, 'base64');
    fs.writeFileSync(filepath, buf);

    // Find/update device
    const device = db.prepare('SELECT id, employee_id FROM devices WHERE id = ?').get(deviceId);
    if (!device) return res.status(404).json({ error: 'Device not registered' });

    // Insert screenshot record
    const id = uuidv4();
    db.prepare('INSERT INTO screenshots (id, device_id, employee_id, filename, app_name, window_title, timestamp, file_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, deviceId, device.employee_id, filename, appName || '', windowTitle || '', timestamp || new Date().toISOString(), buf.length);

    // Update device last_seen & status
    db.prepare('UPDATE devices SET status = ?, last_seen = ? WHERE id = ?')
      .run('online', new Date().toISOString(), deviceId);

    io.emit('screenshot:new', { deviceId, id, filename, appName: appName || '', windowTitle: windowTitle || '', timestamp: timestamp || new Date().toISOString() });
    res.json({ ok: true, id, filename });
  } catch (err) {
    console.error('Agent screenshot error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Serve agent.py for download ───────────────────────────────
app.get('/api/agent/agent.py', (req, res) => {
  const fp = path.resolve(__dirname, 'agent', 'agent.py');
  if (!fs.existsSync(fp)) return res.status(404).send('Agent not found');
  res.setHeader('Content-Disposition', 'attachment; filename="agent.py"');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(fs.readFileSync(fp, 'utf-8'));
});

// ── Serve agent.js for download ───────────────────────────────
app.get('/api/agent/file/agent.js', (req, res) => {
  const fp = path.join(__dirname, '..', 'agent', 'agent.js');
  if (!fs.existsSync(fp)) return res.status(404).send('Agent not found');
  res.setHeader('Content-Disposition', 'attachment; filename="agent.js"');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.send(fs.readFileSync(fp, 'utf-8'));
});

// ── Generate & serve Windows installer .bat ───────────────────
app.get('/api/agent/download/windows', (req, res) => {
  const serverUrl = `${req.protocol}://${req.get('host')}`;

  const bat = `@echo off
setlocal ENABLEDELAYEDEXPANSION
:: ============================================================
::  EmpMonitor — Staff PC One-Click Installer
::  Staff just double-clicks this. No manual config needed.
::  Server URL is pre-configured by admin.
:: ============================================================
set "SERVER_URL=${serverUrl}"

title EmpMonitor Setup
color 0A

:: ─── SELF-ELEVATE TO ADMIN ────────────────────────────────────
net session >nul 2>&1
if %errorLevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

:: ─── SHOW GUI SETUP FORM ──────────────────────────────────────
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing;" ^
  "$form = New-Object System.Windows.Forms.Form;" ^
  "$form.Text = 'EmpMonitor - Employee Setup';" ^
  "$form.Size = New-Object System.Drawing.Size(440,360);" ^
  "$form.StartPosition = 'CenterScreen';" ^
  "$form.FormBorderStyle = 'FixedDialog';" ^
  "$form.MaximizeBox = $false;" ^
  "$form.BackColor = [System.Drawing.Color]::FromArgb(15,23,42);" ^
  "$form.ForeColor = [System.Drawing.Color]::White;" ^
  "$font = New-Object System.Drawing.Font('Segoe UI',10);" ^
  "$fontBig = New-Object System.Drawing.Font('Segoe UI',14,[System.Drawing.FontStyle]::Bold);" ^
  "$lTitle = New-Object System.Windows.Forms.Label;" ^
  "$lTitle.Text = 'EmpMonitor Setup';" ^
  "$lTitle.Font = $fontBig;" ^
  "$lTitle.ForeColor = [System.Drawing.Color]::FromArgb(0,209,255);" ^
  "$lTitle.Location = New-Object System.Drawing.Point(20,16);" ^
  "$lTitle.AutoSize = $true; $form.Controls.Add($lTitle);" ^
  "$lSub = New-Object System.Windows.Forms.Label;" ^
  "$lSub.Text = 'Enter your details to set up workplace monitoring';" ^
  "$lSub.Font = $font;" ^
  "$lSub.ForeColor = [System.Drawing.Color]::FromArgb(100,120,140);" ^
  "$lSub.Location = New-Object System.Drawing.Point(20,46);" ^
  "$lSub.AutoSize = $true; $form.Controls.Add($lSub);" ^
  "$sep = New-Object System.Windows.Forms.Label;" ^
  "$sep.BackColor = [System.Drawing.Color]::FromArgb(30,50,70);" ^
  "$sep.Location = New-Object System.Drawing.Point(0,75); $sep.Size = New-Object System.Drawing.Size(440,1);" ^
  "$form.Controls.Add($sep);" ^
  "$lbl1 = New-Object System.Windows.Forms.Label; $lbl1.Text = 'YOUR FULL NAME *'; $lbl1.Font = $font; $lbl1.ForeColor = [System.Drawing.Color]::FromArgb(160,180,200); $lbl1.Location = New-Object System.Drawing.Point(20,90); $lbl1.AutoSize = $true; $form.Controls.Add($lbl1);" ^
  "$txt1 = New-Object System.Windows.Forms.TextBox; $txt1.Font = $font; $txt1.BackColor = [System.Drawing.Color]::FromArgb(20,35,55); $txt1.ForeColor = [System.Drawing.Color]::White; $txt1.BorderStyle = 'FixedSingle'; $txt1.Location = New-Object System.Drawing.Point(20,112); $txt1.Size = New-Object System.Drawing.Size(390,30); $form.Controls.Add($txt1);" ^
  "$lbl2 = New-Object System.Windows.Forms.Label; $lbl2.Text = 'DEPARTMENT'; $lbl2.Font = $font; $lbl2.ForeColor = [System.Drawing.Color]::FromArgb(160,180,200); $lbl2.Location = New-Object System.Drawing.Point(20,155); $lbl2.AutoSize = $true; $form.Controls.Add($lbl2);" ^
  "$cmb = New-Object System.Windows.Forms.ComboBox; $cmb.Font = $font; $cmb.BackColor = [System.Drawing.Color]::FromArgb(20,35,55); $cmb.ForeColor = [System.Drawing.Color]::White; $cmb.FlatStyle = 'Flat'; $cmb.DropDownStyle = 'DropDownList'; $cmb.Location = New-Object System.Drawing.Point(20,177); $cmb.Size = New-Object System.Drawing.Size(390,30);" ^
  "$cmb.Items.AddRange(@('Engineering','Design','Marketing','Sales','HR','Finance','Operations','Support','Management','Other')); $cmb.SelectedIndex = 0; $form.Controls.Add($cmb);" ^
  "$lbl3 = New-Object System.Windows.Forms.Label; $lbl3.Text = 'COMPUTER NAME (auto-detected)'; $lbl3.Font = $font; $lbl3.ForeColor = [System.Drawing.Color]::FromArgb(160,180,200); $lbl3.Location = New-Object System.Drawing.Point(20,220); $lbl3.AutoSize = $true; $form.Controls.Add($lbl3);" ^
  "$txt3 = New-Object System.Windows.Forms.TextBox; $txt3.Font = $font; $txt3.BackColor = [System.Drawing.Color]::FromArgb(12,20,38); $txt3.ForeColor = [System.Drawing.Color]::FromArgb(80,100,120); $txt3.BorderStyle = 'FixedSingle'; $txt3.Text = $env:COMPUTERNAME; $txt3.ReadOnly = $true; $txt3.Location = New-Object System.Drawing.Point(20,242); $txt3.Size = New-Object System.Drawing.Size(390,30); $form.Controls.Add($txt3);" ^
  "$btn = New-Object System.Windows.Forms.Button;" ^
  "$btn.Text = 'Install and Start Monitoring';" ^
  "$btn.Font = New-Object System.Drawing.Font('Segoe UI',11,[System.Drawing.FontStyle]::Bold);" ^
  "$btn.BackColor = [System.Drawing.Color]::FromArgb(0,180,220);" ^
  "$btn.ForeColor = [System.Drawing.Color]::Black;" ^
  "$btn.FlatStyle = 'Flat'; $btn.Location = New-Object System.Drawing.Point(20,287); $btn.Size = New-Object System.Drawing.Size(390,42);" ^
  "$btn.Add_Click({ if($txt1.Text.Trim() -eq '') { [System.Windows.Forms.MessageBox]::Show('Please enter your name.','Required'); return }; $form.Tag = $txt1.Text.Trim() + '|' + $cmb.SelectedItem + '|' + $txt3.Text; $form.DialogResult = 'OK'; $form.Close() });" ^
  "$form.Controls.Add($btn); $form.AcceptButton = $btn;" ^
  "$result = $form.ShowDialog();" ^
  "if($result -eq 'OK' -and $form.Tag) { $form.Tag | Out-File -FilePath '%TEMP%\empmonitor_input.txt' -Encoding UTF8 } else { 'CANCELLED' | Out-File -FilePath '%TEMP%\empmonitor_input.txt' -Encoding UTF8 }"

:: ─── READ FORM RESULT ─────────────────────────────────────────
set /p FORM_RESULT=<"%TEMP%\empmonitor_input.txt"
del "%TEMP%\empmonitor_input.txt" >nul 2>&1

if "%FORM_RESULT%"=="CANCELLED" (
    echo Setup cancelled.
    exit /b 0
)

:: Parse name|dept|hostname
for /f "tokens=1,2,3 delims=|" %%a in ("%FORM_RESULT%") do (
    set EMPLOYEE_NAME=%%a
    set DEPARTMENT=%%b
    set SYSTEM_NAME=%%c
)

:: ─── CHECK / INSTALL NODE.JS ──────────────────────────────────
node --version >nul 2>&1
if %errorLevel% neq 0 (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://nodejs.org/dist/v20.11.0/node-v20.11.0-x64.msi' -OutFile '%TEMP%\node-setup.msi'"
    msiexec /i "%TEMP%\node-setup.msi" /qn
    set "PATH=%PATH%;C:\Program Files\nodejs"
    timeout /t 5 /nobreak >nul
)
set NODE_EXE=
for /f "delims=" %%N in ('where node 2^>nul') do ( set NODE_EXE=%%N & goto :node_ok )
:node_ok
if "!NODE_EXE!"=="" set NODE_EXE=C:\Program Files\nodejs\node.exe

:: ─── SETUP INSTALL DIRECTORY ──────────────────────────────────
set INSTALL_DIR=%USERPROFILE%\.empmonitor
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

:: ─── DOWNLOAD AGENT FROM SERVER ────────────────────────────────
powershell -NoProfile -Command "Invoke-WebRequest -Uri '${serverUrl}/api/agent/file/agent.js' -OutFile '%INSTALL_DIR%\agent.js'"
if not exist "%INSTALL_DIR%\agent.js" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "[System.Windows.Forms.MessageBox]::Show('Could not download agent from server. Check network connection.','Download Failed','OK','Error')"
    exit /b 1
)

:: ─── DELETE OLD CONFIG (fresh registration) ───────────────────
del "%INSTALL_DIR%\config.json" >nul 2>&1

:: ─── REGISTER DEVICE WITH SERVER ─────────────────────────────
powershell -NoProfile -Command ^
  "$body = @{ hostname='%SYSTEM_NAME%'; os=[System.Environment]::OSVersion.VersionString; employeeName='%EMPLOYEE_NAME%'; department='%DEPARTMENT%'; agentVersion='2.4.0-win' } | ConvertTo-Json;" ^
  "$r = Invoke-RestMethod -Uri '${serverUrl}/api/devices/register' -Method POST -Body $body -ContentType 'application/json';" ^
  "$r.deviceId | Out-File '%TEMP%\empmonitor_devid.txt' -Encoding UTF8"

set /p DEVICE_ID=<"%TEMP%\empmonitor_devid.txt"
del "%TEMP%\empmonitor_devid.txt" >nul 2>&1

:: ─── WRITE CONFIG FILE ────────────────────────────────────────
powershell -NoProfile -Command ^
  "@{ serverUrl='${serverUrl}'; deviceId='!DEVICE_ID!'; employeeName='%EMPLOYEE_NAME%'; department='%DEPARTMENT%'; interval=120 } | ConvertTo-Json | Set-Content -Path '%INSTALL_DIR%\config.json' -Encoding UTF8"

:: ─── CREATE HIDDEN LAUNCHER ───────────────────────────────────
(
echo @echo off
echo cd /d "%INSTALL_DIR%"
echo :loop
echo "!NODE_EXE!" "%INSTALL_DIR%\agent.js" "${serverUrl}" "%EMPLOYEE_NAME%"
echo timeout /t 10 /nobreak ^>nul
echo goto loop
) > "%INSTALL_DIR%\start.bat"

(
echo Set WshShell = CreateObject("WScript.Shell"^)
echo WshShell.Run """%INSTALL_DIR%\start.bat""", 0, False
) > "%INSTALL_DIR%\hidden-start.vbs"

:: ─── AUTOSTART: STARTUP FOLDER + TASK SCHEDULER ──────────────
set STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup
copy /Y "%INSTALL_DIR%\hidden-start.vbs" "%STARTUP_DIR%\EmpMonitor.vbs" >nul 2>&1
schtasks /delete /tn "EmpMonitor" /f >nul 2>&1
schtasks /create /tn "EmpMonitor" /tr "wscript.exe \"%INSTALL_DIR%\hidden-start.vbs\"" /sc onlogon /rl highest /f >nul 2>&1

:: ─── START AGENT NOW ──────────────────────────────────────────
start "" wscript.exe "%INSTALL_DIR%\hidden-start.vbs"
timeout /t 3 /nobreak >nul

:: ─── SUCCESS DIALOG ───────────────────────────────────────────
powershell -NoProfile -Command ^
  "Add-Type -AssemblyName System.Windows.Forms;" ^
  "[System.Windows.Forms.MessageBox]::Show('Setup Complete!' + [char]10 + [char]10 + 'Name: %EMPLOYEE_NAME%' + [char]10 + 'Department: %DEPARTMENT%' + [char]10 + 'Computer: %SYSTEM_NAME%' + [char]10 + [char]10 + 'The monitoring agent is now running in the background.' + [char]10 + 'It will start automatically when Windows boots.', 'EmpMonitor - Setup Complete', 'OK', 'Information')"

exit /b 0
`;

  res.setHeader('Content-Disposition', 'attachment; filename="EmpMonitor_Staff_Setup.bat"');
  res.setHeader('Content-Type', 'application/octet-stream');
  res.send(bat);
});


// ============================================================
// REPORTS
// ============================================================
// ============================================================
// REPORTS
// ============================================================
app.get('/api/reports/daily', (req, res) => {
  const date = req.query.date || new Date().toISOString().split('T')[0];
  const reports = db.prepare(`
    SELECT r.*, e.name as employee_name, e.department
    FROM daily_reports r LEFT JOIN employees e ON r.employee_id = e.id
    WHERE r.date = ? ORDER BY r.productivity_score DESC
  `).all(date);
  res.json(reports.map(r => ({ ...r, top_apps: r.top_apps ? JSON.parse(r.top_apps) : [], topApps: r.top_apps ? JSON.parse(r.top_apps) : [] })));
});

// Weekly summary per device — computed live from screenshots
app.get('/api/reports/weekly-summary', (req, res) => {
  const days = 7;
  const dates = Array.from({ length: days }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - i);
    return d.toISOString().split('T')[0];
  }).reverse();

  const devices = db.prepare(`
    SELECT d.*, e.name as employee_name, e.department
    FROM devices d LEFT JOIN employees e ON d.employee_id = e.id
    WHERE d.is_active = 1
  `).all();

  const classify = (a = '', t = '') => {
    a = a.toLowerCase(); t = t.toLowerCase();
    if (!a || a === 'idle') return 'idle';
    if (['youtube','facebook','instagram','twitter','netflix','tiktok','whatsapp'].some(x => a.includes(x) || t.includes(x))) return 'suspicious';
    return 'working';
  };

  const result = devices.map(dev => {
    const trend = dates.map(date => {
      const shots = db.prepare(`SELECT app_name, window_title FROM screenshots WHERE device_id = ? AND date(timestamp) = ?`).all(dev.id, date);
      const w = shots.filter(s => classify(s.app_name, s.window_title) === 'working').length;
      const id = shots.filter(s => classify(s.app_name, s.window_title) === 'idle').length;
      const su = shots.filter(s => classify(s.app_name, s.window_title) === 'suspicious').length;
      return { date, total: shots.length, working: w, idle: id, suspicious: su };
    });
    const totalShots = trend.reduce((s, d) => s + d.total, 0);
    const totalWorking = trend.reduce((s, d) => s + d.working, 0);
    const totalIdle = trend.reduce((s, d) => s + d.idle, 0);
    const totalSuspicious = trend.reduce((s, d) => s + d.suspicious, 0);
    const productivityPct = totalShots > 0 ? Math.round(totalWorking / totalShots * 100) : 0;
    const appRows = db.prepare(`SELECT app_name, COUNT(*) as cnt FROM screenshots WHERE device_id = ? AND date(timestamp) >= ? GROUP BY app_name ORDER BY cnt DESC LIMIT 5`).all(dev.id, dates[0]);
    const lastActive = db.prepare(`SELECT MAX(date(timestamp)) as d FROM screenshots WHERE device_id = ?`).get(dev.id)?.d || null;
    return {
      deviceId: dev.id, name: dev.employee_name || dev.hostname,
      department: dev.department || 'General', status: dev.status,
      trend, totalShots, totalWorking, totalIdle, totalSuspicious,
      productivityPct, lastActive, weekDates: dates,
      topApps: appRows.map(r => ({ app: r.app_name || 'Unknown', count: r.cnt })),
    };
  });
  res.json(result);
});

app.get('/api/reports/weekly', (req, res) => {
  const reports = db.prepare(`
    SELECT r.*, e.name as employee_name, e.department
    FROM daily_reports r LEFT JOIN employees e ON r.employee_id = e.id
    ORDER BY r.date DESC LIMIT 100
  `).all();
  res.json(reports.map(r => ({ ...r, top_apps: r.top_apps ? JSON.parse(r.top_apps) : [], topApps: r.top_apps ? JSON.parse(r.top_apps) : [] })));
});

// ============================================================
// DASHBOARD STATS
// ============================================================
app.get('/api/dashboard/stats', (req, res) => {
  const devices = db.prepare('SELECT status, COUNT(*) as count FROM devices WHERE is_active = 1 GROUP BY status').all();
  const statusMap = {};
  devices.forEach(d => { statusMap[d.status] = d.count; });
  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);

  const today = new Date().toISOString().split('T')[0];
  const todayReports = db.prepare('SELECT productivity_score FROM daily_reports WHERE date = ?').all(today);
  const avgProd = todayReports.length > 0 ? Math.round(todayReports.reduce((s, r) => s + r.productivity_score, 0) / todayReports.length) : 0;

  const screenshotCount = db.prepare('SELECT COUNT(*) as c FROM screenshots WHERE date(timestamp) = ?').get(today)?.c || 0;
  const employeeCount = db.prepare('SELECT COUNT(*) as c FROM employees').get()?.c || 0;

  res.json({
    totalDevices: total,
    onlineDevices: statusMap.online || 0,
    idleDevices: statusMap.idle || 0,
    offlineDevices: statusMap.offline || 0,
    avgProductivity: avgProd,
    totalScreenshots: screenshotCount,
    totalEmployees: employeeCount,
  });
});

app.get('/api/dashboard/trends', (req, res) => {
  const trends = db.prepare(`
    SELECT date, AVG(productivity_score) as avgProductivity,
    SUM(total_active_time) / 3600.0 as totalActiveHours
    FROM daily_reports GROUP BY date ORDER BY date ASC LIMIT 7
  `).all();
  res.json(trends.map(t => ({
    date: t.date,
    avgProductivity: Math.round(t.avgProductivity || 0),
    totalActiveHours: +(t.totalActiveHours || 0).toFixed(1),
  })));
});

// ============================================================
// WEBSOCKET
// ============================================================
// ============================================================
// LIVE STREAMING
// ============================================================
const liveWatching = new Set();

app.get('/api/live/check/:deviceId', (req, res) => {
  res.json({ live: liveWatching.has(req.params.deviceId) });
});

app.post('/api/live/frame', express.json({ limit: '10mb' }), (req, res) => {
  const { deviceId, frame, appName, windowTitle, isIdle } = req.body;
  if (!deviceId || !frame) return res.status(400).json({ error: 'Missing data' });
  io.emit('live:frame', { deviceId, frame, appName: appName || '', windowTitle: windowTitle || '', isIdle: isIdle || false, timestamp: new Date().toISOString() });
  res.json({ ok: true });
});

// ============================================================
// WEBSOCKET
// ============================================================
io.on('connection', (socket) => {
  socket.on('watch:device', (deviceId) => socket.join(`device:${deviceId}`));
  socket.on('unwatch:device', (deviceId) => socket.leave(`device:${deviceId}`));
  socket.on('agent:screen', (data) => io.to(`device:${data.deviceId}`).emit('live:screen', data));
  socket.on('live:watch', (deviceId) => { liveWatching.add(deviceId); });
  socket.on('live:stop', (deviceId) => { liveWatching.delete(deviceId); });
  socket.on('disconnect', () => { if (io.engine.clientsCount === 0) liveWatching.clear(); });
});

// ============================================================
// SERVE FRONTEND (production) — must be LAST
// ============================================================
const distPath = path.join(__dirname, '..', 'dist');
const indexHtml = path.resolve(__dirname, '..', 'dist', 'index.html');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  // SPA catch-all: serve index.html for every non-API route (Express 5 compatible)
  app.use((req, res, next) => {
    // Only handle navigation requests (not API calls already handled above)
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) return next();
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
    } else {
      next();
    }
  });
}

// ============================================================
// START
// ============================================================
const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚀 EmpMonitor Server running at http://0.0.0.0:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}`);
  console.log(`🔑 Login: ${process.env.ADMIN_EMAIL || 'admin@company.com'} / [see .env file]`);
  console.log(`💾 Database: ${DB_PATH}`);
  console.log(`📸 Screenshots: ${SCREENSHOTS_DIR}\n`);
});
