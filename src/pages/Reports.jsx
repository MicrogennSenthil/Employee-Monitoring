import { useState, useEffect, useRef } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts';
import Lightbox from '../components/Lightbox';

const COLORS = {
  working: '#00D1FF',
  idle: '#FFA726',
  suspicious: '#FF5252',
  productive: '#00E676',
};

export default function Reports({ apiBase }) {
  const [devices, setDevices] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [timeFrom, setTimeFrom] = useState('00:00');
  const [timeTo, setTimeTo] = useState('23:59');
  const [screenshots, setScreenshots] = useState([]);
  const [aiResult, setAiResult] = useState(null);
  const [useAI, setUseAI] = useState(false);
  const [apiKeys, setApiKeys] = useState([]);       // all saved keys
  const [selectedKeyId, setSelectedKeyId] = useState(''); // which key to use
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('');
  const [generated, setGenerated] = useState(false);
  const [error, setError] = useState('');
  const reportRef = useRef(null);

  // ── Project Report state ──
  const [reportTab, setReportTab] = useState('individual'); // 'individual' | 'project'
  const [selectedDevices, setSelectedDevices] = useState([]); // multi-select
  const [projDate, setProjDate] = useState(new Date().toISOString().split('T')[0]);
  const [projTimeFrom, setProjTimeFrom] = useState('00:00');
  const [projTimeTo, setProjTimeTo] = useState('23:59');
  const [projResult, setProjResult] = useState(null);
  const [projLoading, setProjLoading] = useState(false);
  const [projError, setProjError] = useState('');
  const [drillDown, setDrillDown] = useState(null); // deviceId being drilled into
  const [lightboxSrc, setLightboxSrc] = useState(null); // fullscreen image
  const projRef = useRef(null);

  const PROVIDER_LABELS = {
    gemini: '🔵 Google Gemini', openai: '🟢 OpenAI',
    anthropic: '🟠 Claude', groq: '🔴 Groq',
    mistral: '🟡 Mistral', custom: '🟣 Custom',
  };

  useEffect(() => {
    fetch(`${apiBase}/api/devices`).then(r => r.json()).then(d => {
      setDevices(d);
      setSelectedDevice(d[0]?.id || '');
    }).catch(() => {});
    fetch(`${apiBase}/api/settings/keys`).then(r => r.json()).then(keys => {
      const active = keys.filter(k => k.is_active);
      setApiKeys(active);
      if (active.length > 0) setSelectedKeyId(active[0].id);
    }).catch(() => {});
  }, [apiBase]);

  const hasApiKey = apiKeys.length > 0;

  const generateReport = async () => {
    if (!selectedDevice) return;
    setLoading(true);
    setGenerated(false);
    setError('');
    setAiResult(null);

    if (useAI && hasApiKey) {
      setLoadingMsg(`🤖 Sending screenshots to AI for analysis...`);
      try {
        const r = await fetch(`${apiBase}/api/reports/ai-analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: selectedDevice, date, timeFrom, timeTo, keyId: selectedKeyId || undefined }),
        });
        const data = await r.json();
        if (data.error) { setError(data.error); setLoading(false); return; }
        setAiResult(data);
        setScreenshots([]);
        setGenerated(true);
      } catch (e) {
        setError('AI analysis failed: ' + e.message);
      }
    } else {
      // ── Local Mode: analyze using app_name heuristics ──
      setLoadingMsg('📊 Analysing screenshots...');
      try {
        const res = await fetch(`${apiBase}/api/screenshots/${selectedDevice}?date=${date}`);
        const ss = await res.json();
        const [fH, fM] = timeFrom.split(':').map(Number);
        const [tH, tM] = timeTo.split(':').map(Number);
        const fromMin = fH * 60 + fM;
        const toMin = tH * 60 + tM;
        const filtered = ss.filter(s => {
          const t = new Date(s.timestamp);
          const mins = t.getHours() * 60 + t.getMinutes();
          return mins >= fromMin && mins <= toMin;
        }).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        setScreenshots(filtered);
        setGenerated(true);
      } catch (e) {
        setScreenshots([]);
        setGenerated(true);
      }
    }

    setLoading(false);
    setTimeout(() => reportRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  // ── Project Report analyze ──
  const analyzeProject = async () => {
    if (selectedDevices.length < 1) return;
    if (!hasApiKey) { setProjError('Add an API key in Settings > API Key Manager first.'); return; }
    setProjLoading(true);
    setProjResult(null);
    setProjError('');
    setDrillDown(null);
    try {
      const r = await fetch(`${apiBase}/api/reports/project-analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceIds: selectedDevices, date: projDate, timeFrom: projTimeFrom, timeTo: projTimeTo, keyId: selectedKeyId || undefined }),
      });
      const data = await r.json();
      if (data.error) { setProjError(data.error); setProjLoading(false); return; }
      setProjResult(data);
      setTimeout(() => projRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (e) { setProjError('Project analysis failed: ' + e.message); }
    setProjLoading(false);
  };

  const toggleDevice = (id) => setSelectedDevices(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const fmtMins = (m) => `${Math.floor(m/60)}h ${m%60}m`;
  const scoreColor = (s) => s >= 70 ? 'var(--success)' : s >= 50 ? 'var(--warning)' : 'var(--danger)';
  const STATUS_ICONS = { WORKING: '🟢', IDLE: '🟡', SUSPICIOUS: '🔴' };
  const STATUS_COLORS = { WORKING: 'var(--success)', IDLE: 'var(--warning)', SUSPICIOUS: 'var(--danger)' };

  const device = devices.find(d => d.id === selectedDevice);

  // ── Analysis helpers ──────────────────────────────────────────
  const classify = (s) => {
    const app = (s.app_name || '').toLowerCase();
    const win = (s.window_title || '').toLowerCase();
    if (app.includes('idle') || app === '') return 'idle';
    if (['youtube','facebook','instagram','twitter','netflix','tiktok','whatsapp'].some(x => app.includes(x) || win.includes(x))) return 'suspicious';
    return 'working';
  };

  const getAiInsight = (s) => {
    const c = classify(s);
    if (c === 'idle') return 'No activity detected — user appears idle';
    if (c === 'suspicious') return `Potentially non-work activity: ${s.app_name || 'Unknown app'}`;
    return `Actively working on ${s.app_name || 'application'}${s.window_title ? ` — ${s.window_title.slice(0, 50)}` : ''}`;
  };

  // Build hourly buckets
  const hourlyData = (() => {
    const buckets = {};
    screenshots.forEach(s => {
      const h = new Date(s.timestamp).getHours();
      const key = `${String(h).padStart(2, '0')}:00`;
      if (!buckets[key]) buckets[key] = { hour: key, working: 0, idle: 0, suspicious: 0 };
      buckets[key][classify(s)]++;
    });
    return Object.values(buckets).sort((a, b) => a.hour.localeCompare(b.hour));
  })();

  // App usage breakdown
  const appUsage = (() => {
    const map = {};
    screenshots.forEach(s => {
      const app = s.app_name || 'Unknown';
      map[app] = (map[app] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name: name.slice(0, 20), count, pct: Math.round(count / screenshots.length * 100) }));
  })();

  // Overall stats
  const working = screenshots.filter(s => classify(s) === 'working').length;
  const idle = screenshots.filter(s => classify(s) === 'idle').length;
  const suspicious = screenshots.filter(s => classify(s) === 'suspicious').length;
  const total = screenshots.length;
  const productivityScore = total > 0 ? Math.round(working / total * 100) : 0;

  const formatDur = (count) => {
    // Each screenshot ≈ 2 min interval
    const mins = count * 2;
    return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  };

  const pieData = [
    { name: 'Working', value: working, color: COLORS.working },
    { name: 'Idle', value: idle, color: COLORS.idle },
    { name: 'Suspicious', value: suspicious, color: COLORS.suspicious },
  ].filter(d => d.value > 0);

  const scoreColorLoc = productivityScore >= 70 ? 'var(--success)' : productivityScore >= 50 ? 'var(--warning)' : 'var(--danger)';

  return (
    <>
      <div className="topbar">
        <div className="topbar-left"><h2>Reports & Analysis</h2></div>
        <div className="topbar-right">
          <button className="topbar-btn" title="Print" onClick={() => window.print()}>🖨️</button>
        </div>
      </div>

      <div className="page-content">

        {/* ── Report Tab Switcher ── */}
        <div className="rpt-tab-bar">
          <button className={`rpt-tab-btn ${reportTab === 'individual' ? 'active' : ''}`} onClick={() => setReportTab('individual')}>
            📄 Individual Report
          </button>
          <button className={`rpt-tab-btn ${reportTab === 'project' ? 'active' : ''}`} onClick={() => setReportTab('project')}>
            📊 Project Report
            <span className="rpt-tab-badge">AI</span>
          </button>
        </div>

        {/* ═══════════════════════════════════════════════════════
            PROJECT REPORT TAB
           ═══════════════════════════════════════════════════════ */}
        {reportTab === 'project' && (
          <div>
            {/* Filter Panel */}
            <div className="rpt-filter-panel">
              <div className="rpt-filter-header">
                <div className="rpt-filter-title">📊 Project Report — Multi-Person AI Analysis</div>
                {!hasApiKey && <a href="/settings" className="rpt-no-key-hint">⚙ Add API key in Settings to enable</a>}
              </div>

              {/* AI Key selector */}
              {hasApiKey && (
                <div className="rpt-ai-mode-banner" style={{ marginBottom: 16 }}>
                  <span>🤖 <strong>AI Vision Mode</strong> — Gemini/GPT will analyze each screenshot</span>
                  <div className="rpt-key-selector">
                    <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>USING:</span>
                    <select className="select" value={selectedKeyId} onChange={e => setSelectedKeyId(e.target.value)} style={{ fontSize: 12, padding: '4px 10px', minWidth: 180 }}>
                      {apiKeys.map(k => <option key={k.id} value={k.id}>{PROVIDER_LABELS[k.provider] || k.provider} — {k.name}</option>)}
                    </select>
                  </div>
                </div>
              )}

              {/* Date + Time */}
              <div className="rpt-filter-row" style={{ marginBottom: 16 }}>
                <div className="rpt-filter-field">
                  <label>DATE</label>
                  <input type="date" className="date-input" value={projDate} onChange={e => setProjDate(e.target.value)} />
                </div>
                <div className="rpt-filter-field">
                  <label>FROM TIME</label>
                  <input type="time" className="date-input" value={projTimeFrom} onChange={e => setProjTimeFrom(e.target.value)} />
                </div>
                <div className="rpt-filter-field">
                  <label>TO TIME</label>
                  <input type="time" className="date-input" value={projTimeTo} onChange={e => setProjTimeTo(e.target.value)} />
                </div>
              </div>

              {/* Team Member Checkboxes */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 10 }}>SELECT TEAM MEMBERS</label>
                <div className="proj-person-grid">
                  {devices.map(d => (
                    <label key={d.id} className={`proj-person-check ${selectedDevices.includes(d.id) ? 'selected' : ''}`}>
                      <input type="checkbox" checked={selectedDevices.includes(d.id)} onChange={() => toggleDevice(d.id)} style={{ display: 'none' }} />
                      <div className="proj-check-avatar">{(d.employee_name || d.hostname || '?')[0].toUpperCase()}</div>
                      <div className="proj-check-info">
                        <div className="proj-check-name">{d.employee_name || d.hostname}</div>
                        <div className="proj-check-dept">{d.department || 'General'}</div>
                      </div>
                      <span className="proj-check-tick">{selectedDevices.includes(d.id) ? '✓' : ''}</span>
                    </label>
                  ))}
                </div>
                {selectedDevices.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--accent)', marginTop: 8 }}>
                    {selectedDevices.length} person{selectedDevices.length > 1 ? 's' : ''} selected
                  </div>
                )}
              </div>

              {projError && <div className="rpt-error-banner">⚠ {projError}</div>}

              <button
                className="rpt-generate-btn ai-mode"
                onClick={analyzeProject}
                disabled={selectedDevices.length === 0 || projLoading || !hasApiKey}
                style={{ minWidth: 200 }}
              >
                {projLoading ? '⏳ Analyzing team...' : `🤖 Analyze Team Project (${selectedDevices.length} selected)`}
              </button>
            </div>

            {/* Loading */}
            {projLoading && (
              <div className="rpt-loading">
                <div className="rpt-loading-spinner"></div>
                <div>🤖 AI is analyzing {selectedDevices.length} team members' screenshots...</div>
                <div style={{ fontSize: 12, marginTop: 8, color: 'var(--text-muted)' }}>This may take 30–90 seconds depending on screenshot count</div>
              </div>
            )}

            {/* ── Project Results ── */}
            {projResult && !projLoading && (
              <div ref={projRef}>

                {/* Detected Projects Banner */}
                {projResult.detectedProjects?.length > 0 && (
                  <div className="proj-detected-banner">
                    <span style={{ fontSize: 14, fontWeight: 700 }}>🔍 AI Detected Projects:</span>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      {projResult.detectedProjects.map((p, i) => (
                        <span key={i} className="proj-tag">{p}</span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Team Productivity Bar Chart */}
                <div className="card mb-20">
                  <div className="card-header">
                    <h3>📊 Team Productivity Comparison</h3>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{projResult.date} · {projResult.timeFrom} – {projResult.timeTo}</span>
                  </div>
                  <div className="card-body">
                    <div className="chart-container" style={{ height: 240 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={projResult.persons.map(p => ({ name: p.name.split(' ')[0], Working: p.working, Idle: p.idle, Suspicious: p.suspicious }))} barCategoryGap="30%">
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                          <XAxis dataKey="name" stroke="#5A6A7A" fontSize={11} />
                          <YAxis stroke="#5A6A7A" fontSize={11} />
                          <Tooltip contentStyle={{ background:'#1E2A3A', border:'1px solid rgba(0,209,255,0.2)', borderRadius:8, color:'#fff', fontSize:12 }} />
                          <Legend />
                          <Bar dataKey="Working" fill="#00D1FF" radius={[4,4,0,0]} />
                          <Bar dataKey="Idle" fill="#FFA726" radius={[4,4,0,0]} />
                          <Bar dataKey="Suspicious" fill="#FF5252" radius={[4,4,0,0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* AI Project Summary */}
                {projResult.teamSummary && (
                  <div className="proj-summary-card">
                    <div className="proj-summary-icon">🤖</div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)', marginBottom: 8 }}>AI Project Summary</div>
                      <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text-secondary)' }}>{projResult.teamSummary}</div>
                    </div>
                  </div>
                )}

                {/* Productivity Ranking */}
                <div className="proj-rank-row">
                  {projResult.sortedByProductivity.map((p, i) => (
                    <div key={i} className="proj-rank-card">
                      <span className="proj-rank-num">#{i+1}</span>
                      <span className="proj-rank-name">{p.name}</span>
                      <span className="proj-rank-pct" style={{ color: scoreColor(p.productivityPct) }}>{p.productivityPct}%</span>
                      <span className="proj-rank-time">{fmtMins(p.workingMinutes)} active</span>
                    </div>
                  ))}
                </div>

                {/* Per-Person Cards with Drill-Down */}
                <div className="proj-persons-grid">
                  {projResult.persons.map((p, idx) => (
                    <div key={p.deviceId}>
                      <div className={`proj-person-card ${drillDown === p.deviceId ? 'expanded' : ''}`}>
                        {/* Person Header */}
                        <div className="proj-card-header">
                          <div className="proj-card-avatar" style={{ background: `hsl(${idx*80},70%,40%)` }}>{p.name[0].toUpperCase()}</div>
                          <div className="proj-card-info">
                            <div className="proj-card-name">{p.name}</div>
                            <div className="proj-card-dept">{p.department} · {p.analyzed} screenshots analyzed</div>
                          </div>
                          <div className="proj-card-score" style={{ borderColor: scoreColor(p.productivityPct), color: scoreColor(p.productivityPct) }}>
                            {p.productivityPct}%
                          </div>
                        </div>

                        {/* Stats Row */}
                        <div className="proj-stats-row">
                          <div className="proj-stat">
                            <div className="proj-stat-val" style={{ color: 'var(--success)' }}>{fmtMins(p.workingMinutes)}</div>
                            <div className="proj-stat-lbl">🟢 Working</div>
                          </div>
                          <div className="proj-stat">
                            <div className="proj-stat-val" style={{ color: 'var(--warning)' }}>{fmtMins(p.idleMinutes)}</div>
                            <div className="proj-stat-lbl">🟡 Idle</div>
                          </div>
                          <div className="proj-stat">
                            <div className="proj-stat-val" style={{ color: 'var(--danger)' }}>{p.suspicious}</div>
                            <div className="proj-stat-lbl">🔴 Suspicious</div>
                          </div>
                          <div className="proj-stat">
                            <div className="proj-stat-val" style={{ color: 'var(--accent)' }}>{p.totalShots}</div>
                            <div className="proj-stat-lbl">📸 Screenshots</div>
                          </div>
                        </div>

                        {/* Productivity bar */}
                        <div className="progress-bar" style={{ marginBottom: 12 }}>
                          <div className="progress-fill green" style={{ width: `${p.productivityPct}%` }} />
                        </div>

                        {/* Top Apps */}
                        {p.topApps.length > 0 && (
                          <div className="proj-apps-row">
                            {p.topApps.map((a, i) => (
                              <span key={i} className="proj-app-tag">{a.app} <small>×{a.count}</small></span>
                            ))}
                          </div>
                        )}

                        {/* Detected projects */}
                        {p.detectedProjects.length > 0 && (
                          <div style={{ marginTop: 8 }}>
                            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Detected Project: </span>
                            {p.detectedProjects.map((proj, i) => <span key={i} className="proj-tag" style={{ fontSize: 11, marginLeft: 6 }}>{proj}</span>)}
                          </div>
                        )}

                        {/* Key Activities */}
                        {p.keyActivities.length > 0 && (
                          <div className="proj-activities">
                            {p.keyActivities.map((act, i) => (
                              <div key={i} className="proj-activity-item">‣ {act}</div>
                            ))}
                          </div>
                        )}

                        {/* Drill-down toggle */}
                        <button
                          className="proj-drilldown-btn"
                          onClick={() => setDrillDown(drillDown === p.deviceId ? null : p.deviceId)}
                        >
                          {drillDown === p.deviceId ? '▲ Collapse Timeline' : '▼ Drill Down — View Screenshot Timeline'}
                        </button>
                      </div>

                      {/* ── Drill Down Timeline ── */}
                      {drillDown === p.deviceId && (
                        <div className="proj-timeline">
                          <div className="proj-tl-header">
                            <span>📸 Screenshot Timeline — {p.name}</span>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.analyses.length} analyzed</span>
                          </div>
                          {p.analyses.map((ss, i) => (
                            <div key={i} className={`proj-tl-item ${ss.ai?.status?.toLowerCase() || 'working'}`}>
                              <div className="proj-tl-time">
                                {new Date(ss.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                              </div>
                              {ss.filename && (
                                <img
                                  className="proj-tl-thumb"
                                  src={`${apiBase}/api/screenshots/file/${ss.filename}`}
                                  alt="screenshot"
                                  onClick={(e) => { e.stopPropagation(); setLightboxSrc(`${apiBase}/api/screenshots/file/${ss.filename}`); }}
                                  style={{ cursor: 'zoom-in' }}
                                  onError={e => { e.target.style.display='none'; }}
                                />
                              )}
                              <div className="proj-tl-content">
                                <div className="proj-tl-status">
                                  <span style={{ color: STATUS_COLORS[ss.ai?.status] || 'var(--success)' }}>
                                    {STATUS_ICONS[ss.ai?.status] || '🟢'} {ss.ai?.status || 'WORKING'}
                                  </span>
                                  {ss.ai?.application && <span className="proj-tl-app">{ss.ai.application}</span>}
                                  {ss.ai?.project && ss.ai.project !== 'Unknown' && <span className="proj-tag" style={{ fontSize: 10 }}>{ss.ai.project}</span>}
                                </div>
                                <div className="proj-tl-activity">{ss.ai?.activity || ss.app_name || '—'}</div>
                                {ss.ai?.insight && <div className="proj-tl-insight">{ss.ai.insight}</div>}
                                {ss.aiError && <div className="proj-tl-insight" style={{ color: 'var(--danger)' }}>Error: {ss.aiError}</div>}
                              </div>
                            </div>
                          ))}
                          {p.analyses.length === 0 && (
                            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No screenshots analyzed for this period.</div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════
            INDIVIDUAL REPORT TAB (existing)
           ═══════════════════════════════════════════════════════ */}
        {reportTab === 'individual' && (
          <div>

        <div className="rpt-filter-panel">
          <div className="rpt-filter-header">
            <div className="rpt-filter-title">📋 Generate Report</div>
            {/* AI Mode Toggle */}
            <div className="rpt-ai-toggle-wrap">
              {!hasApiKey && (
                <a href="/settings" className="rpt-no-key-hint">⚙ Add Gemini API key in Settings to enable AI mode</a>
              )}
              {hasApiKey && (
                <div className="rpt-ai-toggle">
                  <span className={`rpt-ai-label ${!useAI ? 'active-label' : ''}`}>Local Analysis</span>
                  <button className={`toggle ${useAI ? 'on' : ''}`} onClick={() => setUseAI(!useAI)}>
                    <span className="toggle-knob"></span>
                  </button>
                  <span className={`rpt-ai-label ${useAI ? 'active-label' : ''}`}>✨ Gemini AI Analysis</span>
                </div>
              )}
            </div>
          </div>
          {useAI && hasApiKey && (
            <div className="rpt-ai-mode-banner">
              <span>🤖 <strong>AI Mode ON</strong> — Vision AI will analyze each screenshot for real insights</span>
              {/* Provider key selector */}
              <div className="rpt-key-selector">
                <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>USING:</span>
                <select
                  className="select"
                  value={selectedKeyId}
                  onChange={e => setSelectedKeyId(e.target.value)}
                  style={{ fontSize: 12, padding: '4px 10px', minWidth: 180 }}
                >
                  {apiKeys.map(k => (
                    <option key={k.id} value={k.id}>
                      {PROVIDER_LABELS[k.provider] || k.provider} — {k.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <div className="rpt-filter-row">
            <div className="rpt-filter-field">
              <label>STAFF MEMBER</label>
              <select className="select" value={selectedDevice} onChange={e => setSelectedDevice(e.target.value)} style={{ minWidth: 200 }}>
                <option value="">— Select Person —</option>
                {devices.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.employee_name || d.hostname} ({d.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="rpt-filter-field">
              <label>DATE</label>
              <input type="date" className="date-input" value={date} onChange={e => setDate(e.target.value)} />
            </div>
            <div className="rpt-filter-field">
              <label>FROM TIME</label>
              <input type="time" className="date-input" value={timeFrom} onChange={e => setTimeFrom(e.target.value)} />
            </div>
            <div className="rpt-filter-field">
              <label>TO TIME</label>
              <input type="time" className="date-input" value={timeTo} onChange={e => setTimeTo(e.target.value)} />
            </div>
            <button className={`rpt-generate-btn ${useAI && hasApiKey ? 'ai-mode' : ''}`} onClick={generateReport} disabled={!selectedDevice || loading}>
              {loading ? '⏳ Analysing...' : useAI && hasApiKey ? '🤖 AI Analyze' : '✨ Generate Report'}
            </button>
          </div>
        </div>

        {/* ── Error ── */}
        {error && !loading && (
          <div className="rpt-error-banner">⚠ {error}</div>
        )}

        {/* ── Loading ── */}
        {loading && (
          <div className="rpt-loading">
            <div className="rpt-loading-spinner"></div>
            <div>{loadingMsg || 'Analysing screenshots...'}</div>
            {useAI && <div style={{ fontSize: 12, marginTop: 8, color: 'var(--text-muted)' }}>This may take 30–60 seconds for AI analysis</div>}
          </div>
        )}

        {/* ── Report Output ── */}
        {generated && !loading && (
          <div ref={reportRef}>
            {/* Report Header */}
            <div className="rpt-header-card">
              <div className="rpt-header-left">
                <div className="rpt-person-avatar">{(device?.employee_name || device?.hostname || '?')[0].toUpperCase()}</div>
                <div>
                  <div className="rpt-person-name">{device?.employee_name || device?.hostname || selectedDevice}</div>
                  <div className="rpt-person-meta">{device?.department || 'General'} · {date} · {timeFrom} – {timeTo}</div>
                  <div className="rpt-person-id">{selectedDevice} · {device?.os || 'Unknown OS'}</div>
                </div>
              </div>
              <div className="rpt-score-circle" style={{ borderColor: scoreColorLoc }}>
                <div className="rpt-score-val" style={{ color: scoreColorLoc }}>{productivityScore}%</div>
                <div className="rpt-score-label">Productivity</div>
              </div>
            </div>

            {/* KPI Cards */}
            <div className="stats-grid mb-28">
              {[
                { label: 'Total Captures', value: total, icon: '📸', color: 'var(--accent)' },
                { label: 'Active Working', value: formatDur(working), icon: '⚡', color: 'var(--success)', sub: `${working} captures` },
                { label: 'Idle Time', value: formatDur(idle), icon: '💤', color: 'var(--warning)', sub: `${idle} captures` },
                { label: 'Suspicious Activity', value: suspicious, icon: '🚨', color: 'var(--danger)', sub: suspicious > 0 ? 'Needs review' : 'All clear ✓' },
              ].map((k, i) => (
                <div className="stat-card sentinel-kpi" key={i}>
                  <div className="kpi-top">
                    <span className="kpi-label">{k.label}</span>
                    <span className="kpi-icon" style={{ color: k.color }}>{k.icon}</span>
                  </div>
                  <div className="kpi-value" style={{ color: k.color, fontSize: 32 }}>{k.value}</div>
                  {k.sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{k.sub}</div>}
                  <div className="kpi-bar" style={{ background: k.color }}></div>
                </div>
              ))}
            </div>

            {total === 0 ? (
              <div className="empty-state">
                <div className="icon">📭</div>
                <h3>No screenshots found</h3>
                <p>No screenshots captured for this person in the selected time range.</p>
              </div>
            ) : (
              <>
                {/* Charts Row */}
                <div className="grid-2 mb-28">
                  {/* Pie */}
                  <div className="card">
                    <div className="card-header"><h3>Time Distribution</h3></div>
                    <div className="card-body">
                      <ResponsiveContainer width="100%" height={240}>
                        <PieChart>
                          <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={95}
                            dataKey="value" paddingAngle={3}
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            labelLine={false}
                          >
                            {pieData.map((e, i) => <Cell key={i} fill={e.color} />)}
                          </Pie>
                          <Tooltip contentStyle={{ background: '#1E2A3A', border: '1px solid rgba(0,209,255,0.2)', borderRadius: 8, fontSize: 12 }} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Hourly Activity */}
                  <div className="card">
                    <div className="card-header"><h3>Hourly Activity</h3></div>
                    <div className="card-body">
                      <ResponsiveContainer width="100%" height={240}>
                        <BarChart data={hourlyData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                          <XAxis dataKey="hour" stroke="#5A6A7A" fontSize={10} />
                          <YAxis stroke="#5A6A7A" fontSize={10} />
                          <Tooltip contentStyle={{ background: '#1E2A3A', border: '1px solid rgba(0,209,255,0.2)', borderRadius: 8, fontSize: 12 }} />
                          <Bar dataKey="working" fill={COLORS.working} name="Working" stackId="a" radius={[0, 0, 0, 0]} />
                          <Bar dataKey="idle" fill={COLORS.idle} name="Idle" stackId="a" />
                          <Bar dataKey="suspicious" fill={COLORS.suspicious} name="Suspicious" stackId="a" radius={[4, 4, 0, 0]} />
                          <Legend />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* App Usage */}
                <div className="card mb-28">
                  <div className="card-header"><h3>📱 App Usage Breakdown</h3></div>
                  <div className="card-body">
                    <div className="rpt-app-list">
                      {appUsage.map((app, i) => (
                        <div className="rpt-app-row" key={i}>
                          <div className="rpt-app-rank">#{i + 1}</div>
                          <div className="rpt-app-name">{app.name}</div>
                          <div className="rpt-app-bar-wrap">
                            <div className="rpt-app-bar" style={{ width: `${app.pct}%`, background: i === 0 ? 'var(--accent)' : i < 3 ? 'var(--success)' : 'var(--text-muted)' }}></div>
                          </div>
                          <div className="rpt-app-count">{app.count} caps</div>
                          <div className="rpt-app-pct">{app.pct}%</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* AI Summary */}
                <div className="card mb-28">
                  <div className="card-header">
                    <h3>✨ AI Analysis Summary</h3>
                    <span className="badge-active" style={{ fontSize: 10 }}>AUTO-GENERATED</span>
                  </div>
                  <div className="card-body">
                    <div className="rpt-ai-summary">
                      <div className="rpt-ai-row">
                        <span className="rpt-ai-icon">📊</span>
                        <div>
                          <div className="rpt-ai-label">Overall Performance</div>
                          <div className="rpt-ai-text">
                            {productivityScore >= 70
                              ? `${device?.employee_name || selectedDevice} showed strong productivity with ${productivityScore}% active working time. Minimal idle periods detected.`
                              : productivityScore >= 50
                              ? `${device?.employee_name || selectedDevice} had moderate productivity at ${productivityScore}%. Some idle time recorded — consider follow-up.`
                              : `${device?.employee_name || selectedDevice} had low productivity at ${productivityScore}%. Significant idle time or suspicious activity detected. Review recommended.`
                            }
                          </div>
                        </div>
                      </div>
                      <div className="rpt-ai-row">
                        <span className="rpt-ai-icon">⚡</span>
                        <div>
                          <div className="rpt-ai-label">Most Active Period</div>
                          <div className="rpt-ai-text">
                            {hourlyData.length > 0
                              ? `Peak activity at ${hourlyData.sort((a, b) => b.working - a.working)[0]?.hour} with ${hourlyData[0]?.working} productive captures.`
                              : 'No active periods detected in this time range.'}
                          </div>
                        </div>
                      </div>
                      <div className="rpt-ai-row">
                        <span className="rpt-ai-icon">📱</span>
                        <div>
                          <div className="rpt-ai-label">Primary Application</div>
                          <div className="rpt-ai-text">
                            {appUsage[0]
                              ? `Most time spent on "${appUsage[0].name}" (${appUsage[0].pct}% of session). ${appUsage[0].pct > 60 ? 'Highly focused session.' : 'Multiple apps used.'}`
                              : 'No app data available.'}
                          </div>
                        </div>
                      </div>
                      {suspicious > 0 && (
                        <div className="rpt-ai-row alert">
                          <span className="rpt-ai-icon">🚨</span>
                          <div>
                            <div className="rpt-ai-label" style={{ color: 'var(--danger)' }}>Security Alert</div>
                            <div className="rpt-ai-text">{suspicious} screenshot(s) flagged as suspicious activity. Immediate review recommended.</div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Screenshot Timeline */}
                <div className="card">
                  <div className="card-header">
                    <h3>📸 Screenshot Timeline</h3>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{screenshots.length} captures</span>
                  </div>
                  <div className="card-body" style={{ padding: 0 }}>
                    <div className="rpt-timeline">
                      {screenshots.map((ss, i) => {
                        const status = classify(ss);
                        const insight = getAiInsight(ss);
                        return (
                          <div className={`rpt-timeline-item ${status}`} key={i}>
                            <div className="rpt-tl-time">
                              {new Date(ss.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}
                            </div>
                            <div className={`rpt-tl-dot ${status}`}></div>
                            <div className="rpt-tl-content">
                              {ss.filename && (
                                <img
                                  src={`${apiBase}/screenshots/${ss.filename}`}
                                  alt="capture"
                                  className="rpt-tl-thumb"
                                  onError={e => e.target.style.display = 'none'}
                                />
                              )}
                              <div className="rpt-tl-info">
                                <div className="rpt-tl-status">
                                  <span className={`ss-status-badge ${status}`} style={{ fontSize: 9, padding: '2px 8px' }}>
                                    ● {status.toUpperCase()}
                                  </span>
                                  {ss.app_name && <span className="rpt-tl-app">📱 {ss.app_name}</span>}
                                </div>
                                <div className="rpt-tl-insight">✨ {insight}</div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ── AI Result Block (Gemini mode) ── */}
            {aiResult && (
              <div>
                {/* AI KPI Cards */}
                <div className="stats-grid mb-28">
                  {[
                    { label: 'Total Screenshots', value: aiResult.total, icon: '📸', color: 'var(--accent)' },
                    { label: 'AI Analyzed', value: aiResult.analyzed, icon: '🤖', color: 'var(--success)', sub: 'by Gemini Vision' },
                    { label: 'Working Captures', value: aiResult.working, icon: '⚡', color: 'var(--success)' },
                    { label: 'Suspicious Flags', value: aiResult.suspicious, icon: '🚨', color: 'var(--danger)', sub: aiResult.suspicious > 0 ? 'Needs review' : 'All clear ✓' },
                  ].map((k, i) => (
                    <div className="stat-card sentinel-kpi" key={i}>
                      <div className="kpi-top">
                        <span className="kpi-label">{k.label}</span>
                        <span className="kpi-icon" style={{ color: k.color }}>{k.icon}</span>
                      </div>
                      <div className="kpi-value" style={{ color: k.color }}>{k.value}</div>
                      {k.sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{k.sub}</div>}
                      <div className="kpi-bar" style={{ background: k.color }}></div>
                    </div>
                  ))}
                </div>

                {/* AI Written Summary */}
                {aiResult.aiSummary && (
                  <div className="card mb-28">
                    <div className="card-header">
                      <h3>🤖 Gemini AI Report Summary</h3>
                      <span className="badge-gemini">GEMINI VISION</span>
                    </div>
                    <div className="card-body">
                      <div className="rpt-gemini-summary">{aiResult.aiSummary}</div>
                    </div>
                  </div>
                )}

                {/* Top Apps from AI */}
                {aiResult.topApps?.length > 0 && (
                  <div className="card mb-28">
                    <div className="card-header"><h3>📱 App Usage (AI-detected)</h3></div>
                    <div className="card-body">
                      <div className="rpt-app-list">
                        {aiResult.topApps.map((app, i) => (
                          <div className="rpt-app-row" key={i}>
                            <div className="rpt-app-rank">#{i + 1}</div>
                            <div className="rpt-app-name">{app.app}</div>
                            <div className="rpt-app-bar-wrap">
                              <div className="rpt-app-bar" style={{ width: `${Math.round(app.count / aiResult.analyzed * 100)}%`, background: i === 0 ? 'var(--accent)' : 'var(--success)' }}></div>
                            </div>
                            <div className="rpt-app-count">{app.count} caps</div>
                            <div className="rpt-app-pct">{Math.round(app.count / aiResult.analyzed * 100)}%</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Per-Screenshot AI Analysis Timeline */}
                <div className="card">
                  <div className="card-header">
                    <h3>🤖 AI Screenshot Analysis Timeline</h3>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{aiResult.analyses.length} analyzed by Gemini</span>
                  </div>
                  <div className="card-body" style={{ padding: 0 }}>
                    <div className="rpt-timeline">
                      {aiResult.analyses.map((ss, i) => {
                        const status = (ss.ai?.status || 'WORKING').toLowerCase();
                        return (
                          <div className={`rpt-timeline-item ${status}`} key={i}>
                            <div className="rpt-tl-time">
                              {new Date(ss.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}
                            </div>
                            <div className={`rpt-tl-dot ${status}`}></div>
                            <div className="rpt-tl-content">
                              {ss.filename && (
                                <img
                                  src={`${apiBase}/screenshots/${ss.filename}`}
                                  alt="capture"
                                  className="rpt-tl-thumb"
                                  onClick={() => setLightboxSrc(`${apiBase}/screenshots/${ss.filename}`)}
                                  style={{ cursor: 'zoom-in' }}
                                  onError={e => e.target.style.display = 'none'}
                                />
                              )}
                              <div className="rpt-tl-info">
                                <div className="rpt-tl-status">
                                  <span className={`ss-status-badge ${status}`} style={{ fontSize: 9, padding: '2px 8px' }}>
                                    ● {status.toUpperCase()}
                                  </span>
                                  {ss.ai?.application && <span className="rpt-tl-app">📱 {ss.ai.application}</span>}
                                </div>
                                {ss.ai ? (
                                  <>
                                    <div className="rpt-tl-insight">🤖 <strong>Activity:</strong> {ss.ai.activity}</div>
                                    <div className="rpt-tl-insight" style={{ marginTop: 4, color: ss.ai.productive ? 'var(--success)' : 'var(--warning)' }}>
                                      💡 {ss.ai.insight}
                                    </div>
                                  </>
                                ) : ss.aiError ? (
                                  <div className="rpt-tl-insight" style={{ color: 'var(--danger)' }}>⚠ {ss.aiError}</div>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════
            WEEKLY STAFF DRILLDOWN — Always visible at the bottom
           ══════════════════════════════════════════════════════ */}
        <WeeklyDrilldown apiBase={apiBase} />

      </div>

      {/* Fullscreen Lightbox */}
      {lightboxSrc && (
        <Lightbox
          src={lightboxSrc}
          alt="Screenshot"
          title="Screenshot Detail"
          subtitle="Click outside or press Esc to close"
          onClose={() => setLightboxSrc(null)}
        />
      )}

      <style>{`
        /* Filter Panel */
        .rpt-filter-panel { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius); padding:24px; margin-bottom:28px; }
        .rpt-filter-header { display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:12px; }
        .rpt-filter-title { font-size:15px; font-weight:700; color:var(--text-primary); }
        .rpt-ai-toggle-wrap { display:flex; align-items:center; gap:12px; }
        .rpt-ai-toggle { display:flex; align-items:center; gap:10px; }
        .rpt-ai-label { font-size:12px; font-weight:600; color:var(--text-muted); }
        .rpt-ai-label.active-label { color:var(--accent); }
        .rpt-no-key-hint { font-size:11px; color:var(--text-muted); text-decoration:none; background:var(--bg-elevated); padding:6px 12px; border-radius:6px; border:1px solid var(--border); }
        .rpt-no-key-hint:hover { color:var(--accent); border-color:var(--accent); }
        .rpt-ai-mode-banner { background:rgba(0,209,255,0.08); border:1px solid rgba(0,209,255,0.25); border-radius:var(--radius-sm); padding:10px 16px; margin-bottom:16px; font-size:13px; color:var(--accent); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
        .rpt-key-selector { display:flex; align-items:center; gap:8px; }
        .rpt-filter-row { display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap; }
        .rpt-filter-field { display:flex; flex-direction:column; }
        .rpt-filter-field label { display:block; font-size:10px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.5px; margin-bottom:8px; }
        .rpt-generate-btn {
          background:var(--accent); color:#000; border:none; padding:10px 28px;
          border-radius:var(--radius-sm); font-size:13px; font-weight:700; cursor:pointer;
          transition:var(--transition); white-space:nowrap; align-self:flex-end;
        }
        .rpt-generate-btn.ai-mode { background:linear-gradient(135deg,#6C63FF,var(--accent)); }
        .rpt-generate-btn:hover:not(:disabled) { opacity:0.9; box-shadow:0 0 20px var(--accent-glow); }
        .rpt-generate-btn:disabled { opacity:0.5; cursor:not-allowed; }

        /* Error */
        .rpt-error-banner { background:var(--danger-bg); border:1px solid var(--danger); border-radius:var(--radius-sm); padding:12px 16px; margin-bottom:20px; font-size:13px; color:var(--danger); }

        /* Toggle reuse */
        .toggle { width:44px; height:24px; border-radius:12px; border:none; padding:2px; background:var(--bg-elevated); cursor:pointer; position:relative; transition:var(--transition); }
        .toggle.on { background:var(--accent); }
        .toggle-knob { display:block; width:20px; height:20px; border-radius:50%; background:#fff; transition:var(--transition); transform:translateX(0); }
        .toggle.on .toggle-knob { transform:translateX(20px); }

        /* Loading */
        .rpt-loading { text-align:center; padding:60px; color:var(--text-muted); font-size:14px; }
        .rpt-loading-spinner {
          width:40px; height:40px; border:3px solid var(--border); border-top-color:var(--accent);
          border-radius:50%; animation:spin 0.8s linear infinite; margin:0 auto 16px;
        }
        @keyframes spin { to { transform:rotate(360deg); } }

        /* Report Header Card */
        .rpt-header-card {
          background:linear-gradient(135deg,var(--bg-card),var(--bg-elevated));
          border:1px solid rgba(0,209,255,0.2); border-radius:var(--radius);
          padding:28px; margin-bottom:28px; display:flex; justify-content:space-between; align-items:center;
        }
        .rpt-header-left { display:flex; align-items:center; gap:20px; }
        .rpt-person-avatar {
          width:64px; height:64px; border-radius:50%; background:linear-gradient(135deg,var(--accent),#0099cc);
          display:flex; align-items:center; justify-content:center; font-size:26px; font-weight:800; color:#fff;
        }
        .rpt-person-name { font-size:22px; font-weight:800; color:var(--text-primary); }
        .rpt-person-meta { font-size:13px; color:var(--text-secondary); margin-top:4px; }
        .rpt-person-id { font-size:11px; color:var(--text-muted); margin-top:2px; font-family:monospace; }
        .rpt-score-circle {
          width:100px; height:100px; border-radius:50%; border:4px solid;
          display:flex; flex-direction:column; align-items:center; justify-content:center;
        }
        .rpt-score-val { font-size:28px; font-weight:800; line-height:1; }
        .rpt-score-label { font-size:10px; color:var(--text-muted); font-weight:600; text-transform:uppercase; margin-top:2px; }

        /* App Usage */
        .rpt-app-list { display:flex; flex-direction:column; gap:12px; }
        .rpt-app-row { display:flex; align-items:center; gap:12px; }
        .rpt-app-rank { font-size:11px; font-weight:700; color:var(--text-muted); width:24px; flex-shrink:0; }
        .rpt-app-name { font-size:13px; font-weight:600; color:var(--text-primary); width:160px; flex-shrink:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .rpt-app-bar-wrap { flex:1; background:var(--bg-elevated); border-radius:99px; height:8px; overflow:hidden; }
        .rpt-app-bar { height:100%; border-radius:99px; transition:width 0.6s ease; }
        .rpt-app-count { font-size:11px; color:var(--text-muted); width:60px; text-align:right; flex-shrink:0; }
        .rpt-app-pct { font-size:12px; font-weight:700; color:var(--text-secondary); width:36px; text-align:right; flex-shrink:0; }

        /* AI Summary (local mode) */
        .rpt-ai-summary { display:flex; flex-direction:column; gap:16px; }
        .rpt-ai-row { display:flex; gap:16px; padding:16px; background:var(--bg-elevated); border-radius:var(--radius-sm); }
        .rpt-ai-row.alert { background:var(--danger-bg); border:1px solid var(--danger); }
        .rpt-ai-icon { font-size:20px; flex-shrink:0; }
        .rpt-ai-label { font-size:11px; font-weight:700; color:var(--accent); text-transform:uppercase; letter-spacing:0.5px; margin-bottom:6px; }
        .rpt-ai-text { font-size:13px; color:var(--text-secondary); line-height:1.6; }

        /* Gemini AI written summary */
        .rpt-gemini-summary { font-size:14px; color:var(--text-secondary); line-height:1.8; padding:8px; background:rgba(0,209,255,0.04); border-left:3px solid var(--accent); border-radius:0 var(--radius-sm) var(--radius-sm) 0; }
        .badge-gemini { font-size:10px; font-weight:700; padding:4px 10px; border-radius:99px; background:rgba(108,99,255,0.15); color:#6C63FF; letter-spacing:0.3px; border:1px solid rgba(108,99,255,0.3); }

        /* Timeline */
        .rpt-timeline { padding:20px 24px; display:flex; flex-direction:column; }
        .rpt-timeline-item { display:flex; align-items:flex-start; gap:16px; padding:14px 0; border-bottom:1px solid var(--border); }
        .rpt-timeline-item:last-child { border-bottom:none; }
        .rpt-tl-time { font-size:12px; font-weight:700; color:var(--text-muted); width:44px; flex-shrink:0; margin-top:6px; font-family:monospace; }
        .rpt-tl-dot { width:10px; height:10px; border-radius:50%; flex-shrink:0; margin-top:8px; }
        .rpt-tl-dot.working { background:var(--accent); box-shadow:0 0 6px var(--accent); }
        .rpt-tl-dot.idle { background:var(--warning); }
        .rpt-tl-dot.suspicious { background:var(--danger); box-shadow:0 0 6px var(--danger); }
        .rpt-tl-content { display:flex; align-items:flex-start; gap:12px; flex:1; }
        .rpt-tl-thumb { width:96px; height:60px; object-fit:cover; border-radius:6px; border:1px solid var(--border); flex-shrink:0; }
        .rpt-tl-info { flex:1; }
        .rpt-tl-status { display:flex; align-items:center; gap:8px; margin-bottom:6px; }
        .rpt-tl-app { font-size:11px; color:var(--text-muted); }
        .rpt-tl-insight { font-size:12px; color:var(--text-secondary); line-height:1.5; }

        /* KPI */
        .sentinel-kpi { position:relative; overflow:hidden; padding:24px; }
        .kpi-top { display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; }
        .kpi-label { font-size:11px; font-weight:700; color:var(--text-muted); letter-spacing:0.5px; text-transform:uppercase; }
        .kpi-icon { font-size:22px; opacity:0.7; }
        .kpi-value { font-size:32px; font-weight:800; line-height:1; margin-bottom:6px; }
        .kpi-bar { position:absolute; bottom:0; left:0; right:0; height:3px; opacity:0.6; }

        .ss-status-badge.working { background:rgba(0,209,255,0.15); color:var(--accent); }
        .ss-status-badge.idle { background:rgba(255,167,38,0.15); color:var(--warning); }
        .ss-status-badge.suspicious { background:rgba(255,82,82,0.15); color:var(--danger); }
        .badge-active { font-size:10px; font-weight:700; padding:4px 10px; border-radius:99px; background:var(--success-bg); color:var(--success); letter-spacing:0.3px; }

        @media print {
          .topbar, .rpt-filter-panel, .sidebar { display:none; }
          .main-content { margin-left:0; }
          .page-content { padding:0; }
        }

        /* ── Report Tabs ── */
        .rpt-tab-bar { display:flex; gap:4px; margin-bottom:24px; border-bottom:1px solid var(--border); }
        .rpt-tab-btn { padding:12px 20px; border:none; background:none; color:var(--text-muted); font-size:13px; font-weight:600; cursor:pointer; border-bottom:3px solid transparent; transition:var(--transition); display:flex; align-items:center; gap:8px; }
        .rpt-tab-btn:hover { color:var(--text-primary); }
        .rpt-tab-btn.active { color:var(--accent); border-bottom-color:var(--accent); }
        .rpt-tab-badge { font-size:9px; font-weight:800; padding:2px 7px; border-radius:99px; background:linear-gradient(135deg,var(--accent),#a78bfa); color:#000; letter-spacing:0.3px; }

        /* ── Project Report ── */
        .proj-person-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:10px; }
        .proj-person-check { display:flex; align-items:center; gap:10px; padding:10px 14px; background:var(--bg-elevated); border:1.5px solid var(--border); border-radius:var(--radius-sm); cursor:pointer; transition:var(--transition); }
        .proj-person-check:hover { border-color:var(--border-hover); }
        .proj-person-check.selected { border-color:var(--accent); background:var(--accent-glow); }
        .proj-check-avatar { width:34px; height:34px; border-radius:50%; background:linear-gradient(135deg,var(--accent),#a78bfa); display:flex; align-items:center; justify-content:center; font-size:14px; font-weight:700; color:#fff; flex-shrink:0; }
        .proj-check-info { flex:1; }
        .proj-check-name { font-size:13px; font-weight:600; color:var(--text-primary); }
        .proj-check-dept { font-size:10px; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.3px; }
        .proj-check-tick { font-size:16px; color:var(--accent); font-weight:800; width:18px; }

        .proj-detected-banner { background:rgba(167,139,250,0.1); border:1px solid rgba(167,139,250,0.3); border-radius:var(--radius); padding:16px 20px; margin-bottom:20px; }
        .proj-tag { display:inline-flex; align-items:center; background:rgba(0,209,255,0.12); color:var(--accent); border:1px solid rgba(0,209,255,0.25); border-radius:99px; padding:4px 12px; font-size:12px; font-weight:600; }

        .proj-summary-card { display:flex; gap:16px; background:rgba(0,209,255,0.05); border:1px solid rgba(0,209,255,0.2); border-radius:var(--radius); padding:20px 24px; margin-bottom:20px; }
        .proj-summary-icon { font-size:28px; flex-shrink:0; }

        .proj-rank-row { display:flex; gap:12px; margin-bottom:20px; flex-wrap:wrap; }
        .proj-rank-card { display:flex; align-items:center; gap:10px; background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius-sm); padding:12px 16px; flex:1; min-width:180px; }
        .proj-rank-num { font-size:22px; font-weight:800; color:var(--text-muted); }
        .proj-rank-name { font-size:13px; font-weight:600; color:var(--text-primary); flex:1; }
        .proj-rank-pct { font-size:18px; font-weight:800; }
        .proj-rank-time { font-size:11px; color:var(--text-muted); }

        .proj-persons-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(360px,1fr)); gap:20px; margin-top:20px; }
        .proj-person-card { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius); padding:20px; transition:var(--transition); }
        .proj-person-card.expanded { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent); }
        .proj-card-header { display:flex; align-items:center; gap:12px; margin-bottom:16px; }
        .proj-card-avatar { width:44px; height:44px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:18px; font-weight:700; color:#fff; flex-shrink:0; }
        .proj-card-info { flex:1; }
        .proj-card-name { font-size:15px; font-weight:700; color:var(--text-primary); }
        .proj-card-dept { font-size:11px; color:var(--text-muted); margin-top:2px; }
        .proj-card-score { width:52px; height:52px; border-radius:50%; border:3px solid; display:flex; align-items:center; justify-content:center; font-size:13px; font-weight:800; flex-shrink:0; }

        .proj-stats-row { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-bottom:12px; }
        .proj-stat { background:var(--bg-elevated); border-radius:var(--radius-sm); padding:10px 8px; text-align:center; }
        .proj-stat-val { font-size:16px; font-weight:700; }
        .proj-stat-lbl { font-size:10px; color:var(--text-muted); margin-top:2px; }

        .proj-apps-row { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
        .proj-app-tag { font-size:11px; background:var(--bg-elevated); color:var(--text-secondary); border:1px solid var(--border); border-radius:6px; padding:3px 10px; }
        .proj-app-tag small { color:var(--text-muted); }

        .proj-activities { margin-top:10px; display:flex; flex-direction:column; gap:4px; }
        .proj-activity-item { font-size:12px; color:var(--text-secondary); line-height:1.5; }

        .proj-drilldown-btn { width:100%; margin-top:14px; padding:10px; border:1px dashed var(--border); border-radius:var(--radius-sm); background:none; color:var(--text-muted); font-size:12px; font-weight:600; cursor:pointer; transition:var(--transition); }
        .proj-drilldown-btn:hover { border-color:var(--accent); color:var(--accent); background:var(--accent-glow); }

        .proj-timeline { background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--radius); padding:16px 20px; margin-top:8px; display:flex; flex-direction:column; gap:0; }
        .proj-tl-header { display:flex; justify-content:space-between; align-items:center; font-size:13px; font-weight:700; color:var(--text-primary); margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid var(--border); }
        .proj-tl-item { display:flex; align-items:flex-start; gap:12px; padding:12px 0; border-bottom:1px solid var(--border); }
        .proj-tl-item:last-child { border-bottom:none; }
        .proj-tl-item.working { border-left:3px solid var(--success); padding-left:10px; }
        .proj-tl-item.idle { border-left:3px solid var(--warning); padding-left:10px; }
        .proj-tl-item.suspicious { border-left:3px solid var(--danger); padding-left:10px; }
        .proj-tl-time { font-size:11px; font-weight:700; color:var(--text-muted); font-family:monospace; width:46px; flex-shrink:0; margin-top:3px; }
        .proj-tl-thumb { width:80px; height:50px; object-fit:cover; border-radius:6px; border:1px solid var(--border); flex-shrink:0; }
        .proj-tl-content { flex:1; }
        .proj-tl-status { display:flex; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap; }
        .proj-tl-app { font-size:11px; background:var(--bg-card); border:1px solid var(--border); padding:2px 8px; border-radius:4px; color:var(--text-muted); }
        .proj-tl-activity { font-size:13px; color:var(--text-primary); font-weight:500; margin-bottom:3px; }
        .proj-tl-insight { font-size:11px; color:var(--text-muted); line-height:1.5; }

        @media (max-width:768px) {
          .proj-persons-grid { grid-template-columns:1fr; }
          .proj-stats-row { grid-template-columns:repeat(2,1fr); }
          .proj-rank-row { flex-direction:column; }
          .proj-person-grid { grid-template-columns:1fr; }
          .rpt-tab-btn { padding:10px 14px; font-size:12px; }
        }
      `}</style>
    </>
  );
}

// ──────────────────────────────────────────────────────────────
// WEEKLY STAFF DRILLDOWN COMPONENT
// ──────────────────────────────────────────────────────────────
const clsfy = (a='',t='') => { a=a.toLowerCase();t=t.toLowerCase(); if(!a||a==='idle') return 'idle'; if(['youtube','facebook','instagram','twitter','netflix','tiktok','whatsapp'].some(x=>a.includes(x)||t.includes(x))) return 'suspicious'; return 'working'; };
const sc = s => s>=70?'#00E676':s>=50?'#FFA726':'#FF5252';
const fd = d => new Date(d).toLocaleDateString('en-IN',{month:'short',day:'numeric'});

function WeeklyDrilldown({ apiBase }) {
  const today = new Date().toISOString().split('T')[0];
  const weekAgo = new Date(Date.now()-7*86400000).toISOString().split('T')[0];

  const [summary, setSummary] = useState([]);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailDate, setDetailDate] = useState('');
  const [availDates, setAvailDates] = useState([]);
  const [loading, setLoading] = useState(false);

  // Filter bar state
  const [staffSearch, setStaffSearch] = useState('');
  const [fromDate, setFromDate] = useState(weekAgo);
  const [toDate, setToDate] = useState(today);
  const [fromTime, setFromTime] = useState('00:00');
  const [toTime, setToTime] = useState('23:59');

  useEffect(() => {
    fetch(`${apiBase}/api/reports/weekly-summary`).then(r=>r.json()).then(setSummary).catch(()=>{});
  }, [apiBase]);

  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    setLoading(true);
    fetch(`${apiBase}/api/screenshots/dates`).then(r=>r.json()).then(async dates => {
      setAvailDates(dates);
      const date = toDate || dates[0] || today;
      setDetailDate(date);
      await loadDetail(selected, date, fromTime, toTime);
    }).catch(()=>setLoading(false));
  }, [selected]);

  const loadDetail = async (deviceId, date, tFrom, tTo) => {
    setLoading(true);
    try {
      const ss = await fetch(`${apiBase}/api/screenshots/${deviceId}?date=${date}`).then(r=>r.json());
      const [fH,fM] = tFrom.split(':').map(Number);
      const [tH,tM] = tTo.split(':').map(Number);
      const fromMin = fH*60+fM, toMin = tH*60+tM;
      const filtered = ss.filter(s => {
        const t = new Date(s.timestamp); const m = t.getHours()*60+t.getMinutes();
        return m >= fromMin && m <= toMin;
      });
      const working=filtered.filter(s=>clsfy(s.app_name,s.window_title)==='working').length;
      const idle=filtered.filter(s=>clsfy(s.app_name,s.window_title)==='idle').length;
      const suspicious=filtered.filter(s=>clsfy(s.app_name,s.window_title)==='suspicious').length;
      const appMap={};
      filtered.forEach(s=>{const a=s.app_name||'Unknown';appMap[a]=(appMap[a]||0)+1;});
      const topApps=Object.entries(appMap).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name,count])=>({name,count,pct:Math.round(count/Math.max(filtered.length,1)*100)}));
      const hourly={};
      filtered.forEach(s=>{const h=new Date(s.timestamp).getHours();const k=`${String(h).padStart(2,'0')}:00`;if(!hourly[k])hourly[k]={hour:k,working:0,idle:0,suspicious:0};hourly[k][clsfy(s.app_name,s.window_title)]++;});
      setDetail({screenshots:filtered,working,idle,suspicious,total:filtered.length,pct:filtered.length>0?Math.round(working/filtered.length*100):0,topApps,hourly:Object.values(hourly).sort((a,b)=>a.hour.localeCompare(b.hour))});
    } catch(e){setDetail({screenshots:[],working:0,idle:0,suspicious:0,total:0,pct:0,topApps:[],hourly:[]});}
    setLoading(false);
  };

  // Filter summary list by staff name search
  const filtered = summary.filter(p => {
    const nameMatch = p.name.toLowerCase().includes(staffSearch.toLowerCase()) || p.department.toLowerCase().includes(staffSearch.toLowerCase());
    return nameMatch;
  });
  const selP = summary.find(p=>p.deviceId===selected);

  const handleApply = () => {
    if (selected) loadDetail(selected, detailDate||toDate, fromTime, toTime);
  };

  const inputStyle = {background:'var(--bg)',border:'1px solid var(--border)',borderRadius:7,padding:'7px 10px',color:'var(--text-primary)',fontSize:12,width:'100%',boxSizing:'border-box'};
  const labelStyle = {fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.5px',display:'block',marginBottom:4};

  return (
    <div style={{marginTop:32,borderTop:'2px solid var(--border)',paddingTop:24}}>
      {/* Header */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:14}}>
        <div>
          <div style={{fontSize:18,fontWeight:800,color:'var(--text-primary)'}}>👥 Weekly Staff Drilldown</div>
          <div style={{fontSize:13,color:'var(--text-muted)',marginTop:2}}>Filter by date, time & staff name — click any person to drill into their report</div>
        </div>
        {selected && <button onClick={()=>{setSelected(null);setDetail(null);}} style={{padding:'6px 14px',borderRadius:8,border:'1px solid var(--border)',background:'transparent',color:'var(--accent)',fontSize:13,cursor:'pointer'}}>← Back to All Staff</button>}
      </div>

      {/* ── FILTER BAR ── */}
      <div style={{display:'flex',gap:12,alignItems:'flex-end',flexWrap:'wrap',background:'var(--card-bg)',border:'1px solid var(--border)',borderRadius:10,padding:'14px 16px',marginBottom:16}}>
        <div style={{flex:'1 1 140px',minWidth:120}}>
          <label style={labelStyle}>FROM DATE</label>
          <input type="date" style={inputStyle} value={fromDate} onChange={e=>setFromDate(e.target.value)}/>
        </div>
        <div style={{flex:'1 1 140px',minWidth:120}}>
          <label style={labelStyle}>TO DATE</label>
          <input type="date" style={inputStyle} value={toDate} onChange={e=>setToDate(e.target.value)}/>
        </div>
        <div style={{flex:'1 1 110px',minWidth:100}}>
          <label style={labelStyle}>FROM TIME</label>
          <input type="time" style={inputStyle} value={fromTime} onChange={e=>setFromTime(e.target.value)}/>
        </div>
        <div style={{flex:'1 1 110px',minWidth:100}}>
          <label style={labelStyle}>TO TIME</label>
          <input type="time" style={inputStyle} value={toTime} onChange={e=>setToTime(e.target.value)}/>
        </div>
        <div style={{flex:'2 1 180px',minWidth:160}}>
          <label style={labelStyle}>STAFF NAME</label>
          <input type="text" placeholder="Type to filter staff..." style={inputStyle} value={staffSearch} onChange={e=>setStaffSearch(e.target.value)}/>
        </div>
        <div style={{display:'flex',gap:8,flexShrink:0}}>
          <button onClick={handleApply}
            style={{padding:'8px 20px',borderRadius:8,background:'var(--accent)',border:'none',color:'#000',fontWeight:700,fontSize:13,cursor:'pointer',whiteSpace:'nowrap'}}>
            ✦ Apply Filter
          </button>
          <button onClick={()=>{setFromDate(weekAgo);setToDate(today);setFromTime('00:00');setToTime('23:59');setStaffSearch('');}}
            style={{padding:'8px 14px',borderRadius:8,background:'transparent',border:'1px solid var(--border)',color:'var(--text-secondary)',fontSize:13,cursor:'pointer'}}>
            Reset
          </button>
        </div>
      </div>

      <div style={{display:'flex',gap:0,border:'1px solid var(--border)',borderRadius:12,overflow:'hidden',minHeight:500}}>

        {/* LEFT: Staff List */}
        <div style={{width:270,minWidth:250,background:'var(--card-bg)',borderRight:'1px solid var(--border)',overflowY:'auto',maxHeight:620}}>
          <div style={{padding:'10px 12px',position:'sticky',top:0,background:'var(--card-bg)',zIndex:1,borderBottom:'1px solid var(--border)',fontSize:11,color:'var(--text-muted)',fontWeight:700}}>
            {filtered.length} STAFF {staffSearch && `— filtered by "${staffSearch}"`}
          </div>
          {filtered.length===0&&<div style={{padding:24,textAlign:'center',color:'var(--text-muted)',fontSize:13}}>No staff match "{staffSearch}"</div>}
          {filtered.map((p,idx)=>(
            <div key={p.deviceId} onClick={()=>setSelected(p.deviceId===selected?null:p.deviceId)}
              style={{padding:'11px 13px',cursor:'pointer',borderBottom:'1px solid var(--border)',borderLeft:selected===p.deviceId?'3px solid var(--accent)':'3px solid transparent',background:selected===p.deviceId?'rgba(0,209,255,0.08)':'transparent',transition:'all 0.15s'}}>
              <div style={{display:'flex',alignItems:'center',gap:9}}>
                <div style={{width:36,height:36,borderRadius:'50%',background:`hsl(${idx*55},60%,35%)`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:14,fontWeight:700,flexShrink:0,color:'#fff'}}>{p.name[0]?.toUpperCase()}</div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:600,fontSize:13,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.name}</div>
                  <div style={{fontSize:11,color:'var(--text-muted)'}}>{p.department}</div>
                </div>
                <div style={{textAlign:'right',flexShrink:0}}>
                  <div style={{fontSize:14,fontWeight:700,color:sc(p.productivityPct)}}>{p.productivityPct}%</div>
                  <div style={{fontSize:10,color:'var(--text-muted)'}}>{p.totalShots}📸</div>
                </div>
              </div>
              <div style={{display:'flex',gap:2,marginTop:7,height:18,alignItems:'flex-end'}}>
                {p.trend.map((d,i)=>(
                  <div key={i} title={`${fd(d.date)}: ${d.total} shots`} style={{flex:1,display:'flex',flexDirection:'column',gap:1,alignItems:'stretch'}}>
                    <div style={{height:d.total>0?Math.max(3,Math.round(d.working/Math.max(d.total,1)*14)):0,background:'#00D1FF',borderRadius:2}}/>
                    <div style={{height:d.total>0?Math.max(2,Math.round(d.idle/Math.max(d.total,1)*14)):0,background:'#FFA726',borderRadius:2}}/>
                  </div>
                ))}
              </div>
              <div style={{display:'flex',justifyContent:'space-between',marginTop:2}}>
                <span style={{fontSize:9,color:'var(--text-muted)'}}>{fd(p.weekDates?.[0])}</span>
                <span style={{fontSize:9,color:'var(--text-muted)'}}>{fd(p.weekDates?.[6])}</span>
              </div>
              <div style={{marginTop:5,display:'flex',gap:5,alignItems:'center'}}>
                <span style={{width:5,height:5,borderRadius:'50%',background:p.status==='online'?'#00E676':p.status==='idle'?'#FFA726':'#555',display:'inline-block'}}/>
                <span style={{fontSize:10,color:'var(--text-muted)'}}>{p.status}</span>
                {p.lastActive&&<span style={{fontSize:10,color:'var(--text-muted)',marginLeft:'auto'}}>Last: {fd(p.lastActive)}</span>}
              </div>
            </div>
          ))}
        </div>

        {/* RIGHT panel */}
        <div style={{flex:1,overflowY:'auto',maxHeight:620,padding:'20px 22px'}}>

          {/* No selection: team overview */}
          {!selected && (
            <div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:12,marginBottom:22}}>
                {[
                  {label:'Total Staff',val:filtered.length,icon:'👥',color:'var(--accent)'},
                  {label:'Online Now',val:filtered.filter(p=>p.status==='online').length,icon:'🟢',color:'#00E676'},
                  {label:'Avg Productivity',val:`${filtered.length?Math.round(filtered.reduce((s,p)=>s+p.productivityPct,0)/filtered.length):0}%`,icon:'📈',color:'#00D1FF'},
                  {label:'Week Screenshots',val:filtered.reduce((s,p)=>s+p.totalShots,0),icon:'📸',color:'#FFA726'},
                ].map((k,i)=>(
                  <div key={i} style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:10,padding:'12px 14px'}}>
                    <div style={{fontSize:10,color:'var(--text-muted)',fontWeight:700,textTransform:'uppercase'}}>{k.icon} {k.label}</div>
                    <div style={{fontSize:26,fontWeight:800,color:k.color,marginTop:3}}>{k.val}</div>
                  </div>
                ))}
              </div>
              <div style={{fontWeight:700,fontSize:14,marginBottom:12}}>🏆 Productivity Ranking — {fromDate} → {toDate} · {fromTime}–{toTime}</div>
              {[...filtered].sort((a,b)=>b.productivityPct-a.productivityPct).map((p,i)=>(
                <div key={p.deviceId} onClick={()=>setSelected(p.deviceId)} style={{display:'flex',alignItems:'center',gap:12,padding:'10px 14px',borderRadius:8,marginBottom:6,cursor:'pointer',background:'var(--bg)',border:'1px solid var(--border)',transition:'border-color 0.15s'}}
                  onMouseEnter={e=>e.currentTarget.style.borderColor='var(--accent)'}
                  onMouseLeave={e=>e.currentTarget.style.borderColor='var(--border)'}>
                  <div style={{fontSize:16,fontWeight:800,color:'var(--text-muted)',width:22}}>#{i+1}</div>
                  <div style={{width:34,height:34,borderRadius:'50%',background:`hsl(${i*55},60%,35%)`,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,color:'#fff',fontSize:13}}>{p.name[0]?.toUpperCase()}</div>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:600,fontSize:13}}>{p.name}</div>
                    <div style={{fontSize:11,color:'var(--text-muted)'}}>{p.department}</div>
                  </div>
                  <div style={{width:110}}><div style={{height:5,background:'var(--border)',borderRadius:3,overflow:'hidden'}}><div style={{height:'100%',width:`${p.productivityPct}%`,background:sc(p.productivityPct),borderRadius:3}}/></div></div>
                  <div style={{fontWeight:700,fontSize:14,color:sc(p.productivityPct),width:42,textAlign:'right'}}>{p.productivityPct}%</div>
                  <div style={{fontSize:11,color:'var(--text-muted)',width:55,textAlign:'right'}}>{p.totalShots} shots</div>
                  <div style={{fontSize:11,color:'var(--accent)'}}>View →</div>
                </div>
              ))}
            </div>
          )}

          {/* Selected person drilldown */}
          {selected && selP && (
            <div>
              <div style={{display:'flex',alignItems:'center',gap:14,marginBottom:18,padding:'14px 18px',background:'var(--bg)',border:'1px solid var(--border)',borderRadius:10}}>
                <div style={{width:52,height:52,borderRadius:'50%',background:'linear-gradient(135deg,#00D1FF,#0070FF)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:20,fontWeight:800,color:'#fff'}}>{selP.name[0]?.toUpperCase()}</div>
                <div style={{flex:1}}>
                  <div style={{fontSize:18,fontWeight:800}}>{selP.name}</div>
                  <div style={{fontSize:12,color:'var(--text-muted)'}}>{selP.department} · {selP.status} · {fromDate} to {toDate} · {fromTime}–{toTime}</div>
                </div>
                <div style={{textAlign:'center',padding:'10px 18px',border:`2px solid ${sc(selP.productivityPct)}`,borderRadius:10}}>
                  <div style={{fontSize:26,fontWeight:800,color:sc(selP.productivityPct)}}>{selP.productivityPct}%</div>
                  <div style={{fontSize:10,color:'var(--text-muted)',fontWeight:600}}>WEEKLY</div>
                </div>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10,marginBottom:18}}>
                {[{l:'Total',v:selP.totalShots,c:'var(--accent)',i:'📸'},{l:'Working',v:selP.totalWorking,c:'#00E676',i:'⚡'},{l:'Idle',v:selP.totalIdle,c:'#FFA726',i:'💤'},{l:'Suspicious',v:selP.totalSuspicious,c:'#FF5252',i:'🚨'}].map((k,i)=>(
                  <div key={i} style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:8,padding:'10px 12px'}}>
                    <div style={{fontSize:10,color:'var(--text-muted)',fontWeight:700}}>{k.i} {k.l}</div>
                    <div style={{fontSize:22,fontWeight:800,color:k.c,marginTop:2}}>{k.v}</div>
                  </div>
                ))}
              </div>
              <div style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:10,padding:'14px 16px',marginBottom:18}}>
                <div style={{fontWeight:700,fontSize:13,marginBottom:12}}>📅 7-Day Activity Trend</div>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={selP.trend.map(d=>({date:fd(d.date),Working:d.working,Idle:d.idle,Suspicious:d.suspicious}))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)"/>
                    <XAxis dataKey="date" stroke="#5A6A7A" fontSize={10}/>
                    <YAxis stroke="#5A6A7A" fontSize={10}/>
                    <Tooltip contentStyle={{background:'#1E2A3A',border:'1px solid rgba(0,209,255,0.2)',borderRadius:8,fontSize:11}}/>
                    <Legend/>
                    <Bar dataKey="Working" fill="#00D1FF" stackId="a"/>
                    <Bar dataKey="Idle" fill="#FFA726" stackId="a"/>
                    <Bar dataKey="Suspicious" fill="#FF5252" stackId="a" radius={[4,4,0,0]}/>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14,marginBottom:18}}>
                {selP.topApps.length>0&&(
                  <div style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:10,padding:'14px 16px'}}>
                    <div style={{fontWeight:700,fontSize:13,marginBottom:10}}>📱 Top Apps This Week</div>
                    {selP.topApps.map((a,i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}>
                        <div style={{width:18,fontSize:10,color:'var(--text-muted)',textAlign:'right'}}>#{i+1}</div>
                        <div style={{width:100,fontSize:12,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{a.app}</div>
                        <div style={{flex:1,height:6,background:'var(--border)',borderRadius:3,overflow:'hidden'}}><div style={{height:'100%',width:`${Math.round(a.count/Math.max(selP.topApps[0].count,1)*100)}%`,background:i===0?'var(--accent)':i<3?'#00E676':'#5A6A7A',borderRadius:3}}/></div>
                        <div style={{fontSize:11,color:'var(--text-muted)',width:28,textAlign:'right'}}>{a.count}</div>
                      </div>
                    ))}
                  </div>
                )}
                {detail&&detail.total>0&&(
                  <div style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:10,padding:'14px 16px'}}>
                    <div style={{fontWeight:700,fontSize:13,marginBottom:10}}>🗓 Distribution ({detailDate} · {fromTime}–{toTime})</div>
                    <ResponsiveContainer width="100%" height={150}>
                      <PieChart>
                        <Pie data={[{name:'Working',value:detail.working,color:'#00D1FF'},{name:'Idle',value:detail.idle,color:'#FFA726'},{name:'Suspicious',value:detail.suspicious,color:'#FF5252'}].filter(d=>d.value>0)} cx="50%" cy="50%" innerRadius={40} outerRadius={65} dataKey="value" paddingAngle={3}>
                          {[{color:'#00D1FF'},{color:'#FFA726'},{color:'#FF5252'}].map((e,i)=><Cell key={i} fill={e.color}/>)}
                        </Pie>
                        <Tooltip contentStyle={{background:'#1E2A3A',border:'1px solid rgba(0,209,255,0.2)',borderRadius:8,fontSize:11}}/>
                        <Legend/>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
              {/* Screenshot timeline */}
              <div style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:10,overflow:'hidden'}}>
                <div style={{padding:'12px 16px',borderBottom:'1px solid var(--border)',display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                  <div style={{fontWeight:700,fontSize:13}}>📸 Screenshot Timeline</div>
                  <div style={{display:'flex',gap:5,flexWrap:'wrap',flex:1}}>
                    {availDates.slice(0,7).map(d=>(
                      <button key={d} onClick={()=>{setDetailDate(d);loadDetail(selected,d,fromTime,toTime);}}
                        style={{padding:'3px 9px',borderRadius:5,border:'1px solid var(--border)',background:detailDate===d?'var(--accent)':'transparent',color:detailDate===d?'#000':'var(--text-secondary)',fontSize:11,cursor:'pointer',fontWeight:detailDate===d?700:400}}>
                        {fd(d)}
                      </button>
                    ))}
                  </div>
                  {detail&&<span style={{fontSize:11,color:'var(--text-muted)'}}>{detail.total} captures · {detail.pct}% productive</span>}
                </div>
                {loading?(<div style={{padding:32,textAlign:'center',color:'var(--text-muted)'}}>⏳ Loading...</div>)
                :detail?.total===0?(<div style={{padding:32,textAlign:'center',color:'var(--text-muted)'}}>📭 No screenshots for {detailDate} between {fromTime}–{toTime}</div>)
                :(detail?.screenshots.map((ss,i)=>{
                  const st=clsfy(ss.app_name,ss.window_title);
                  const cols={working:'#00D1FF',idle:'#FFA726',suspicious:'#FF5252'};
                  return(
                    <div key={i} style={{display:'flex',gap:10,padding:'8px 16px',borderBottom:'1px solid rgba(255,255,255,0.04)',alignItems:'flex-start'}}>
                      <div style={{fontSize:11,color:'var(--text-muted)',width:45,flexShrink:0,paddingTop:2}}>{new Date(ss.timestamp).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:false})}</div>
                      <div style={{width:6,height:6,borderRadius:'50%',background:cols[st],marginTop:5,flexShrink:0}}/>
                      {ss.filename&&<img src={`${apiBase}/screenshots/${ss.filename}`} alt="shot" style={{width:75,height:46,objectFit:'cover',borderRadius:5,border:'1px solid var(--border)',flexShrink:0,cursor:'zoom-in'}} onError={e=>e.target.style.display='none'} onClick={()=>window.open(`${apiBase}/screenshots/${ss.filename}`,'_blank')}/>}
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{display:'flex',gap:6,alignItems:'center',marginBottom:2}}>
                          <span style={{fontSize:9,fontWeight:700,padding:'2px 6px',borderRadius:3,background:`${cols[st]}22`,color:cols[st],textTransform:'uppercase'}}>{st}</span>
                          {ss.app_name&&<span style={{fontSize:12,color:'var(--text-secondary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{ss.app_name}</span>}
                        </div>
                        {ss.window_title&&<div style={{fontSize:11,color:'var(--text-muted)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{ss.window_title}</div>}
                      </div>
                    </div>
                  );
                }))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

