import { useState, useEffect } from 'react';
import Lightbox from '../components/Lightbox';

export default function Screenshots({ apiBase }) {
  const [devices, setDevices] = useState([]);
  const [allScreenshots, setAllScreenshots] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState('all');
  const [dateRange, setDateRange] = useState(new Date().toISOString().split('T')[0]);
  const [filter, setFilter] = useState('All');
  const [viewMode, setViewMode] = useState('grid');
  const [page, setPage] = useState(1);
  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [availableDates, setAvailableDates] = useState([]);
  const [loading, setLoading] = useState(true);

  const filters = ['All', 'Active', 'Idle', 'Suspicious'];

  // loadAllScreenshots always takes explicit date and devs — no stale state
  const loadAllScreenshots = (devs, date) => {
    if (!devs || !devs.length) return;
    setLoading(true);
    const promises = devs.map(d =>
      fetch(`${apiBase}/api/screenshots/${d.id}?date=${date}`)
        .then(r => r.json())
        .then(ss => ss.map(s => ({
          ...s,
          deviceId: d.id,
          employee_name: d.employee_name || d.hostname,
          department: d.department || 'General',
          deviceStatus: d.status,
        })))
        .catch(() => [])
    );
    Promise.all(promises).then(results => {
      setAllScreenshots(results.flat().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)));
      setLoading(false);
    });
  };

  // On mount: fetch dates → pick latest → fetch devices → load screenshots
  useEffect(() => {
    let chosenDate = new Date().toISOString().split('T')[0];

    fetch(`${apiBase}/api/screenshots/dates`)
      .then(r => r.json())
      .then(dates => {
        if (dates && dates.length > 0) {
          setAvailableDates(dates);
          chosenDate = dates[0]; // most recent date with data
          setDateRange(chosenDate);
        }
      })
      .catch(() => {})
      .finally(() => {
        // After dates are resolved, fetch devices and load screenshots
        fetch(`${apiBase}/api/devices`)
          .then(r => r.json())
          .then(d => {
            setDevices(d);
            loadAllScreenshots(d, chosenDate);
          })
          .catch(() => setLoading(false));
      });
  }, [apiBase]);

  // Re-fetch when user manually changes the date
  useEffect(() => { if (devices.length) loadAllScreenshots(devices, dateRange); }, [dateRange]);


  const getStatus = (ss) => {
    if (ss.app_name?.toLowerCase().includes('idle')) return 'idle';
    if (ss.app_name?.toLowerCase().includes('youtube') || ss.app_name?.toLowerCase().includes('social')) return 'suspicious';
    return 'working';
  };

  const getAiInsight = (ss) => {
    const status = getStatus(ss);
    if (status === 'idle') return { type: 'ai', text: `"No mouse or keyboard activity detected for this session."` };
    if (status === 'suspicious') return { type: 'alert', text: `"Unauthorized social media or entertainment detected."` };
    const insights = [
      `"User is actively working on ${ss.app_name || 'application'}..."`,
      `"Screen shows active ${ss.app_name || 'work'} session..."`,
      `"User is engaged with ${ss.window_title?.slice(0, 30) || 'current task'}..."`,
    ];
    return { type: 'ai', text: insights[Math.abs(Math.floor(new Date(ss.timestamp).getTime() / 10000)) % insights.length] };
  };

  // Apply both deviceId filter AND AI status filter
  const filteredSS = allScreenshots.filter(ss => {
    const deviceMatch = selectedDevice === 'all' || ss.deviceId === selectedDevice;
    const status = getStatus(ss);
    const statusMatch =
      filter === 'All' ? true :
      filter === 'Active' ? status === 'working' :
      filter === 'Idle' ? status === 'idle' :
      filter === 'Suspicious' ? status === 'suspicious' : true;
    return deviceMatch && statusMatch;
  });

  const perPage = 12;
  const totalPages = Math.max(1, Math.ceil(filteredSS.length / perPage));
  const paginated = filteredSS.slice((page - 1) * perPage, page * perPage);

  const handleDeviceChange = (val) => {
    setSelectedDevice(val);
    setPage(1);
  };

  return (
    <>
      <div className="topbar">
        <div className="topbar-left"><h2>Screenshots & Analysis</h2></div>
        <div className="topbar-right">
          <div className="input-group" style={{ width: 220 }}>
            <span className="input-icon">🔍</span>
            <input placeholder="Search logs..." />
          </div>
          <button className="topbar-btn">🔔</button>
        </div>
      </div>

      <div className="page-content">
        {/* Filter Bar */}
        <div className="ss-filter-bar">
          <div className="ss-filter-group">
            <div className="ss-filter-item">
              <label>DATE RANGE</label>
              <input type="date" className="date-input" value={dateRange} onChange={e => { setDateRange(e.target.value); setPage(1); }} />
            </div>
            <div className="ss-filter-item">
              <label>STAFF MEMBER</label>
              <select className="select" value={selectedDevice} onChange={e => handleDeviceChange(e.target.value)}>
                <option value="all">All Personnel</option>
                {devices.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.employee_name || d.hostname}
                  </option>
                ))}
              </select>
            </div>
            <div className="ss-filter-item">
              <label>AI STATUS</label>
              <div className="pill-group">
                {filters.map(f => (
                  <button key={f} className={`pill-sm ${filter === f ? 'active' : ''}`} onClick={() => { setFilter(f); setPage(1); }}>{f}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-8">
            <button className="btn btn-secondary btn-sm">⚙ Advanced Filters</button>
            <button className="btn btn-secondary btn-sm" onClick={() => { setFilter('All'); setSelectedDevice('all'); setPage(1); }}>Reset</button>
          </div>
        </div>

        {/* Screenshot Grid */}
        {loading ? (
          <div className="empty-state">
            <div className="icon" style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>⏳</div>
            <h3>Loading screenshots...</h3>
            <p>Fetching data for {dateRange}</p>
          </div>
        ) : paginated.length === 0 ? (
          <div className="empty-state">
            <div className="icon">📸</div>
            <h3>No screenshots for {dateRange}</h3>
            {availableDates.length > 0 ? (
              <div>
                <p>Screenshots are available on these dates:</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 12 }}>
                  {availableDates.map(d => (
                    <button key={d} className="btn btn-secondary btn-sm" onClick={() => { setDateRange(d); setPage(1); }}
                      style={{ fontWeight: dateRange === d ? 700 : 400 }}>
                      📅 {d}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p>No screenshots yet. Install the agent on a staff PC to start capturing.</p>
            )}
          </div>
        ) : (
          <div className="ss-grid">
            {paginated.map((ss, i) => {
              const status = getStatus(ss);
              const insight = getAiInsight(ss);
              return (
                <div className="ss-card" key={i} onClick={() => setLightboxIdx((page - 1) * perPage + i)} style={{ cursor: 'pointer' }}>
                  <div className="ss-card-image">
                    {ss.filename ? (
                      <img src={`${apiBase}/screenshots/${ss.filename}`} alt="Screenshot" />
                    ) : (
                      <div className="ss-placeholder">🖥️</div>
                    )}
                    <span className={`ss-status-badge ${status}`}>
                      ● {status === 'working' ? 'WORKING' : status === 'idle' ? 'IDLE' : 'SUSPICIOUS'}
                    </span>
                    <button className="ss-menu">⋮</button>
                  </div>
                  <div className="ss-card-meta">
                    <div className="ss-card-name">{ss.employee_name || 'Unknown'}</div>
                    <div className="ss-card-time">🕐 {new Date(ss.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} UTC</div>
                    <div className={`ss-card-insight ${insight.type}`}>
                      <span className="insight-icon">{insight.type === 'alert' ? '🚨' : '✨'}</span>
                      <div>
                        <span className="insight-label">{insight.type === 'alert' ? 'SECURITY ALERT' : 'AI INSIGHTS'}</span>
                        <span className="insight-text">{insight.text}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="ss-footer">
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Showing {filteredSS.length === 0 ? 0 : (page - 1) * perPage + 1}–{Math.min(page * perPage, filteredSS.length)} of {filteredSS.length} screenshots
          </span>
          <div className="flex gap-8" style={{ alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>View:</span>
            <button className={`view-btn ${viewMode === 'grid' ? 'active' : ''}`} onClick={() => setViewMode('grid')}>⊞</button>
            <button className={`view-btn ${viewMode === 'list' ? 'active' : ''}`} onClick={() => setViewMode('list')}>☰</button>
          </div>
          <div className="flex gap-4">
            <button className="page-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button>
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => (
              <button key={i + 1} className={`page-btn ${page === i + 1 ? 'active' : ''}`} onClick={() => setPage(i + 1)}>{i + 1}</button>
            ))}
            {totalPages > 5 && <span style={{ color: 'var(--text-muted)', padding: '0 4px' }}>...</span>}
            {totalPages > 5 && <button className="page-btn" onClick={() => setPage(totalPages)}>{totalPages}</button>}
            <button className="page-btn" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>›</button>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxIdx !== null && filteredSS[lightboxIdx] && (
        <Lightbox
          src={filteredSS[lightboxIdx].filename ? `${apiBase}/screenshots/${filteredSS[lightboxIdx].filename}` : null}
          alt={`Screenshot by ${filteredSS[lightboxIdx].employee_name}`}
          title={filteredSS[lightboxIdx].employee_name || 'Screenshot'}
          subtitle={`${new Date(filteredSS[lightboxIdx].timestamp).toLocaleString()} · ${filteredSS[lightboxIdx].app_name || 'Unknown App'}`}
          onClose={() => setLightboxIdx(null)}
          onPrev={lightboxIdx > 0 ? () => setLightboxIdx(lightboxIdx - 1) : null}
          onNext={lightboxIdx < filteredSS.length - 1 ? () => setLightboxIdx(lightboxIdx + 1) : null}
        />
      )}

      <style>{`
        .ss-filter-bar { display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:24px; padding:20px; background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius); }
        .ss-filter-group { display:flex; gap:24px; flex-wrap:wrap; }
        .ss-filter-item label { display:block; font-size:10px; font-weight:700; color:var(--text-muted); letter-spacing:0.5px; text-transform:uppercase; margin-bottom:8px; }
        .pill-sm { padding:6px 14px; border-radius:var(--radius-sm); border:1px solid var(--border); background:none; color:var(--text-secondary); font-size:12px; font-weight:500; cursor:pointer; transition:var(--transition); }
        .pill-sm:hover { border-color:var(--accent); color:var(--accent); }
        .pill-sm.active { background:var(--accent); color:#000; border-color:var(--accent); font-weight:700; }
        .ss-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:16px; margin-bottom:24px; }
        .ss-card { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius); overflow:hidden; transition:var(--transition); }
        .ss-card:hover { border-color:var(--accent); transform:translateY(-2px); box-shadow:var(--shadow-lg); }
        .ss-card-image { position:relative; aspect-ratio:16/10; background:var(--bg-elevated); overflow:hidden; }
        .ss-card-image img { width:100%; height:100%; object-fit:cover; }
        .ss-placeholder { width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:48px; color:var(--text-muted); }
        .ss-status-badge { position:absolute; bottom:8px; right:8px; font-size:10px; font-weight:700; padding:4px 10px; border-radius:4px; letter-spacing:0.5px; }
        .ss-status-badge.working { background:rgba(0,230,118,0.9); color:#000; }
        .ss-status-badge.idle { background:rgba(255,167,38,0.9); color:#000; }
        .ss-status-badge.suspicious { background:rgba(255,82,82,0.95); color:#fff; }
        .ss-menu { position:absolute; top:8px; right:8px; background:rgba(0,0,0,0.5); border:none; color:#fff; width:28px; height:28px; border-radius:50%; cursor:pointer; font-size:16px; }
        .ss-card-meta { padding:14px 16px; }
        .ss-card-name { font-size:14px; font-weight:600; color:var(--text-primary); }
        .ss-card-time { font-size:11px; color:var(--text-muted); margin-top:4px; }
        .ss-card-insight { display:flex; gap:8px; margin-top:12px; padding-top:12px; border-top:1px solid var(--border); }
        .insight-icon { font-size:14px; flex-shrink:0; margin-top:1px; }
        .insight-label { display:block; font-size:10px; font-weight:700; letter-spacing:0.5px; margin-bottom:2px; }
        .ss-card-insight.ai .insight-label { color:var(--accent); }
        .ss-card-insight.alert .insight-label { color:var(--danger); }
        .insight-text { font-size:11px; color:var(--text-muted); line-height:1.4; }
        .ss-footer { display:flex; justify-content:space-between; align-items:center; padding:16px 0; }
        .view-btn { width:32px; height:32px; border:1px solid var(--border); background:none; color:var(--text-muted); border-radius:var(--radius-sm); cursor:pointer; font-size:14px; }
        .view-btn.active { background:var(--accent-glow); color:var(--accent); border-color:var(--accent); }
        .page-btn { min-width:32px; height:32px; border:1px solid var(--border); background:none; color:var(--text-muted); border-radius:var(--radius-sm); cursor:pointer; font-size:13px; font-weight:600; }
        .page-btn.active { background:var(--accent); color:#000; border-color:var(--accent); }
        .page-btn:disabled { opacity:0.3; cursor:not-allowed; }
        .page-btn:hover:not(:disabled) { border-color:var(--accent); color:var(--accent); }
        .gap-4 { gap:4px; }
      `}</style>
    </>
  );
}
