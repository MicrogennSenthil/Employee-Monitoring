import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import Lightbox from '../components/Lightbox';

export default function LiveView({ apiBase }) {
  const { deviceId } = useParams();
  const navigate = useNavigate();
  const [devices, setDevices] = useState([]);
  const [selected, setSelected] = useState(deviceId || '');
  const [liveFrame, setLiveFrame] = useState(null);
  const [isLive, setIsLive] = useState(false);
  const [staffIdle, setStaffIdle] = useState(false);
  const [currentApp, setCurrentApp] = useState('');
  const [currentWindow, setCurrentWindow] = useState('');
  const [frameCount, setFrameCount] = useState(0);
  const [lastFrameAt, setLastFrameAt] = useState(0);
  const [sessionStart] = useState(new Date());
  const [recentCaptures, setRecentCaptures] = useState([]);
  const [lightboxSrc, setLightboxSrc] = useState(null); // fullscreen image src
  const socketRef = useRef(null);
  const selectedRef = useRef('');
  const prevWatchRef = useRef('');

  useEffect(() => { selectedRef.current = selected; }, [selected]);

  // Socket.io — connect once
  useEffect(() => {
    const socket = io(apiBase, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('live:frame', (data) => {
      if (data.deviceId === selectedRef.current) {
        setLiveFrame(data.frame);
        setIsLive(true);
        setLastFrameAt(Date.now());
        setStaffIdle(data.isIdle || false);
        setCurrentApp(data.appName || '');
        setCurrentWindow(data.windowTitle || '');
        setFrameCount(c => c + 1);
        // Save to recent captures
        setRecentCaptures(prev => {
          const entry = { frame: data.frame, time: new Date(), safe: !data.isIdle };
          return [entry, ...prev].slice(0, 6);
        });
      }
    });

    socket.on('activity:new', (data) => {
      if (data.deviceId === selectedRef.current && data.latest) {
        setCurrentApp(data.latest.appName || '');
        setCurrentWindow(data.latest.windowTitle || '');
      }
    });

    return () => {
      if (prevWatchRef.current) socket.emit('live:stop', prevWatchRef.current);
      socket.disconnect();
    };
  }, [apiBase]);

  // Fetch devices list
  useEffect(() => {
    fetch(`${apiBase}/api/devices`).then(r => r.json()).then(d => {
      setDevices(d);
      setSelected(prev => prev || d[0]?.id || '');
    });
    const i = setInterval(() => {
      fetch(`${apiBase}/api/devices`).then(r => r.json()).then(setDevices).catch(() => {});
    }, 10000);
    return () => clearInterval(i);
  }, [apiBase]);

  // Also preload recent screenshots for this device
  useEffect(() => {
    if (!selected) return;
    const today = new Date().toISOString().split('T')[0];
    fetch(`${apiBase}/api/screenshots/${selected}?date=${today}`)
      .then(r => r.json())
      .then(ss => {
        const mapped = ss.slice(0, 6).map(s => ({
          frame: `${apiBase}/screenshots/${s.filename}`,
          time: new Date(s.timestamp),
          safe: true,
          isUrl: true,
        }));
        setRecentCaptures(mapped);
      }).catch(() => {});
  }, [selected, apiBase]);

  // Watch device via socket
  useEffect(() => {
    if (!selected || !socketRef.current) return;
    if (prevWatchRef.current && prevWatchRef.current !== selected) {
      socketRef.current.emit('live:stop', prevWatchRef.current);
    }
    setLiveFrame(null);
    setIsLive(false);
    setStaffIdle(false);
    setCurrentApp('');
    setCurrentWindow('');
    setFrameCount(0);
    setLastFrameAt(0);
    socketRef.current.emit('live:watch', selected);
    prevWatchRef.current = selected;
  }, [selected]);

  // Stale detection — if no frame for 8s, mark offline
  useEffect(() => {
    const timer = setInterval(() => {
      if (lastFrameAt && Date.now() - lastFrameAt > 8000) {
        setIsLive(false);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lastFrameAt]);

  const device = devices.find(d => d.id === selected) || null;
  const activeStaff = devices.filter(d => d.status === 'online' || d.status === 'idle');

  const sessionDuration = () => {
    const diff = Math.floor((Date.now() - sessionStart.getTime()) / 1000);
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    return `${h > 0 ? h + 'h ' : ''}${m}m ${s}s`;
  };

  const fmtTime = (d) => d instanceof Date ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '';

  return (
    <>
      {/* Top Bar */}
      <div className="topbar">
        <div className="topbar-left">
          <span style={{ color: 'var(--success)', marginRight: 8, fontSize: 10 }}>●</span>
          <h2>
            Live Monitoring{device ? `: ${device.employee_name || device.hostname}` : ''}
          </h2>
          {isLive && (
            <span className="lv-live-badge">
              LIVE — Refreshes every 3 seconds
            </span>
          )}
        </div>
        <div className="topbar-right">
          <button className="topbar-btn" title="Settings">⚙️</button>
          <button className="topbar-btn" title="More">⋮</button>
          <button className="topbar-btn">🔔</button>
          <button className="topbar-btn" onClick={() => window.location.reload()}>🔄</button>
        </div>
      </div>

      {/* 3-panel layout */}
      <div className="lv-layout">
        {/* ── Main Column ── */}
        <div className="lv-main">
          {/* Live Screen */}
          <div className="lv-screen-wrapper">
            {liveFrame ? (
              <>
                <img src={liveFrame} alt="Live" className="lv-screen-img" onClick={() => setLightboxSrc(liveFrame)} style={{ cursor: 'zoom-in' }} />
                <button className="lv-fullscreen-btn" onClick={() => setLightboxSrc(liveFrame)} title="View Fullscreen">⛶</button>
                <div className="lv-screen-overlay-top">
                  <span className="lv-rec-dot"></span>
                  <span>REC</span>
                  {staffIdle && <span className="lv-idle-tag">💤 IDLE</span>}
                </div>
                {staffIdle && (
                  <div className="lv-idle-overlay">
                    <div style={{ fontSize: 48 }}>💤</div>
                    <div style={{ color: 'var(--warning)', fontSize: 18, fontWeight: 700, marginTop: 8 }}>Staff is Idle</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>No keyboard or mouse activity</div>
                  </div>
                )}
              </>
            ) : (
              <div className="lv-connecting">
                <div className="lv-monitor-icon">🖥️</div>
                <div className="lv-connecting-text">
                  {selected
                    ? device?.status === 'online'
                      ? 'Connecting to live stream...'
                      : `${device?.employee_name || selected} is ${device?.status || 'offline'}`
                    : 'Select a staff member to begin'}
                </div>
                <div className="lv-connecting-sub">
                  {device?.status === 'online' ? 'Stream will start within 5 seconds' : 'Device must be online to view live'}
                </div>
              </div>
            )}
          </div>

          {/* Metadata Cards */}
          <div className="lv-meta-grid">
            <div className="lv-meta-card">
              <div className="lv-meta-label">Assigned Member</div>
              <div className="lv-meta-value">{device?.employee_name || device?.hostname || '—'}</div>
              <div className="lv-meta-sub" style={{ color: 'var(--accent)', fontWeight: 500 }}>
                {currentApp && currentApp !== 'Idle' ? currentApp : 'No active app'}
              </div>
            </div>
            <div className="lv-meta-card">
              <div className="lv-meta-label">Department</div>
              <div className="lv-meta-value">{device?.department || 'General'}</div>
              <div className="lv-meta-sub">{device?.os || 'macOS / Windows'}</div>
            </div>
            <div className="lv-meta-card">
              <div className="lv-meta-label">Endpoint IP</div>
              <div className="lv-meta-value" style={{ fontFamily: 'monospace', fontSize: 16 }}>{device?.ip || '—'}</div>
              <div className="lv-meta-sub" style={{ color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 8 }}>●</span> {isLive ? 'Secured Tunnel' : 'Not connected'}
              </div>
            </div>
            <div className="lv-meta-card">
              <div className="lv-meta-label">Session Start</div>
              <div className="lv-meta-value">{fmtTime(sessionStart)}</div>
              <div className="lv-meta-sub">Duration: {sessionDuration()}</div>
            </div>
          </div>
        </div>

        {/* ── Right Sidebar ── */}
        <div className="lv-sidebar">
          {/* Active Staff */}
          <div className="lv-sidebar-section">
            <div className="lv-sidebar-header">
              <span>👥 Active Staff</span>
            </div>
            <div className="lv-staff-list">
              {activeStaff.slice(0, 5).map(d => (
                <button
                  key={d.id}
                  className={`lv-staff-item ${selected === d.id ? 'active' : ''}`}
                  onClick={() => setSelected(d.id)}
                >
                  <div className="lv-staff-avatar">
                    {(d.employee_name || d.hostname)?.[0]?.toUpperCase()}
                  </div>
                  <div className="lv-staff-info">
                    <div className="lv-staff-name">{d.employee_name || d.hostname}</div>
                    <div className="lv-staff-dept">{d.department || 'General'}</div>
                  </div>
                  <span className={`lv-staff-dot ${d.status}`}></span>
                </button>
              ))}
            </div>
            <button className="lv-view-all" onClick={() => navigate('/devices')}>
              View All Staff ({devices.length})
            </button>
          </div>

          {/* Recent Captures */}
          <div className="lv-sidebar-section">
            <div className="lv-sidebar-header">
              <span>📸 Recent Captures</span>
              <span className="lv-auto-badge">AUTO-HISTORY</span>
            </div>
            <div className="lv-captures-list">
              {recentCaptures.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 12, textAlign: 'center', padding: '20px 0' }}>
                  No captures yet
                </div>
              ) : (
                recentCaptures.map((cap, i) => (
                  <div className="lv-capture-item" key={i} onClick={() => cap.frame && setLightboxSrc(cap.frame)} style={{ cursor: cap.frame ? 'pointer' : 'default' }}>
                    {cap.frame ? (
                      <img
                        src={cap.frame}
                        alt="capture"
                        className="lv-capture-thumb"
                        onError={e => { e.target.style.display = 'none'; }}
                      />
                    ) : (
                      <div className="lv-capture-thumb lv-capture-placeholder">🖥️</div>
                    )}
                    <div className="lv-capture-time">{fmtTime(cap.time)}</div>
                    <span className={`lv-capture-badge ${cap.safe ? 'safe' : 'suspicious'}`}>
                      {cap.safe ? 'SAFE' : 'SUSPICIOUS'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxSrc && (
        <Lightbox
          src={lightboxSrc}
          alt="Live View Screenshot"
          title={device?.employee_name || device?.hostname || 'Live View'}
          subtitle={`Live · ${currentApp || 'Screen'} · ${new Date().toLocaleTimeString()}`}
          onClose={() => setLightboxSrc(null)}
        />
      )}

      <style>{`
        /* Layout */
        .lv-layout {
          display: grid;
          grid-template-columns: 1fr 280px;
          gap: 20px;
          padding: 20px 28px;
          height: calc(100vh - 64px);
          overflow: hidden;
        }
        .lv-main { display: flex; flex-direction: column; gap: 16px; overflow: hidden; }
        .lv-sidebar { display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }

        /* Live badge in topbar */
        .lv-live-badge {
          margin-left: 12px; background: rgba(0,209,255,0.15); color: var(--accent);
          border: 1px solid rgba(0,209,255,0.3); border-radius: 99px;
          font-size: 11px; font-weight: 600; padding: 4px 14px; letter-spacing: 0.3px;
        }

        /* Screen */
        .lv-screen-wrapper {
          flex: 1; background: #000; border-radius: var(--radius);
          position: relative; overflow: hidden; min-height: 0;
          display: flex; align-items: center; justify-content: center;
          border: 1px solid var(--border);
        }
        .lv-screen-img { width: 100%; height: 100%; object-fit: contain; display: block; }
        .lv-fullscreen-btn {
          position: absolute; bottom: 12px; right: 12px;
          width: 36px; height: 36px; border-radius: 8px;
          border: 1px solid rgba(255,255,255,0.2);
          background: rgba(0,0,0,0.5); color: #fff; font-size: 18px;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: all 0.2s ease; z-index: 2;
          backdrop-filter: blur(6px);
        }
        .lv-fullscreen-btn:hover { background: rgba(0,209,255,0.4); border-color: var(--accent); }
        .lv-screen-overlay-top {
          position: absolute; top: 12px; left: 12px;
          display: flex; align-items: center; gap: 8px;
          background: rgba(239,83,80,0.9); color: #fff;
          padding: 4px 14px; border-radius: 6px; font-size: 12px; font-weight: 700;
        }
        .lv-rec-dot {
          width: 8px; height: 8px; border-radius: 50%; background: #fff;
          animation: pulse 1s infinite;
        }
        .lv-idle-tag {
          background: var(--warning); color: #000;
          padding: 2px 10px; border-radius: 4px; font-size: 11px;
        }
        .lv-idle-overlay {
          position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%);
          background: rgba(0,0,0,0.75); padding: 24px 48px; border-radius: 16px;
          text-align: center;
        }
        .lv-connecting {
          text-align: center; color: var(--text-muted);
        }
        .lv-monitor-icon { font-size: 64px; margin-bottom: 16px; }
        .lv-connecting-text { font-size: 16px; font-weight: 500; color: var(--text-secondary); }
        .lv-connecting-sub { font-size: 13px; margin-top: 6px; }

        /* Metadata */
        .lv-meta-grid {
          display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px;
          flex-shrink: 0;
        }
        .lv-meta-card {
          background: var(--bg-card); border: 1px solid var(--border);
          border-radius: var(--radius); padding: 16px;
        }
        .lv-meta-label { font-size: 10px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }
        .lv-meta-value { font-size: 18px; font-weight: 700; color: var(--text-primary); }
        .lv-meta-sub { font-size: 11px; color: var(--text-muted); margin-top: 4px; }

        /* Sidebar */
        .lv-sidebar-section {
          background: var(--bg-card); border: 1px solid var(--border);
          border-radius: var(--radius); overflow: hidden;
        }
        .lv-sidebar-header {
          padding: 14px 16px; border-bottom: 1px solid var(--border);
          display: flex; justify-content: space-between; align-items: center;
          font-size: 13px; font-weight: 600; color: var(--text-primary);
        }
        .lv-auto-badge {
          font-size: 9px; font-weight: 700; padding: 2px 8px;
          border-radius: 4px; background: var(--accent-glow); color: var(--accent);
          letter-spacing: 0.5px;
        }
        .lv-staff-list { padding: 8px; display: flex; flex-direction: column; gap: 2px; }
        .lv-staff-item {
          display: flex; align-items: center; gap: 10px; padding: 10px 10px;
          border-radius: var(--radius-sm); border: 1px solid transparent;
          background: none; width: 100%; cursor: pointer; transition: var(--transition);
        }
        .lv-staff-item:hover { background: var(--bg-elevated); }
        .lv-staff-item.active {
          background: var(--accent-glow); border-color: rgba(0,209,255,0.3);
        }
        .lv-staff-avatar {
          width: 36px; height: 36px; border-radius: 50%; background: var(--bg-elevated);
          display: flex; align-items: center; justify-content: center;
          font-size: 14px; font-weight: 700; color: var(--accent); border: 1px solid var(--border);
          flex-shrink: 0;
        }
        .lv-staff-item.active .lv-staff-avatar { border-color: var(--accent); }
        .lv-staff-info { flex: 1; text-align: left; }
        .lv-staff-name { font-size: 13px; font-weight: 600; color: var(--text-primary); }
        .lv-staff-dept { font-size: 11px; color: var(--text-muted); margin-top: 1px; text-transform: uppercase; letter-spacing: 0.3px; }
        .lv-staff-dot {
          width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
        }
        .lv-staff-dot.online { background: var(--success); }
        .lv-staff-dot.idle { background: var(--warning); }
        .lv-staff-dot.offline { background: var(--danger); }
        .lv-view-all {
          width: 100%; padding: 12px; border: none; border-top: 1px solid var(--border);
          background: none; color: var(--text-muted); font-size: 12px; font-weight: 600;
          cursor: pointer; transition: var(--transition);
        }
        .lv-view-all:hover { color: var(--accent); background: var(--accent-glow); }

        /* Recent Captures */
        .lv-captures-list { padding: 8px; display: flex; flex-direction: column; gap: 6px; }
        .lv-capture-item {
          display: flex; align-items: center; gap: 10px; padding: 4px;
          border-radius: var(--radius-sm);
        }
        .lv-capture-thumb {
          width: 64px; height: 40px; object-fit: cover; border-radius: 6px;
          background: var(--bg-elevated); flex-shrink: 0;
        }
        .lv-capture-placeholder {
          display: flex; align-items: center; justify-content: center;
          font-size: 20px;
        }
        .lv-capture-time { font-size: 11px; color: var(--text-muted); flex: 1; }
        .lv-capture-badge {
          font-size: 9px; font-weight: 700; padding: 3px 8px; border-radius: 4px;
          letter-spacing: 0.3px; flex-shrink: 0;
        }
        .lv-capture-badge.safe { background: var(--success-bg); color: var(--success); }
        .lv-capture-badge.suspicious { background: var(--danger-bg); color: var(--danger); }

        /* ── Responsive ── */
        @media (max-width: 1024px) {
          .lv-layout { grid-template-columns: 1fr 240px; padding: 16px 20px; }
          .lv-meta-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 768px) {
          .lv-layout {
            grid-template-columns: 1fr;
            height: auto;
            overflow: visible;
            padding: 12px 16px;
            gap: 16px;
          }
          .lv-main { overflow: visible; }
          .lv-screen-wrapper { min-height: 220px; max-height: 55vw; }
          .lv-meta-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
          .lv-sidebar { overflow-y: visible; }
          .lv-meta-value { font-size: 15px; }
        }
        @media (max-width: 480px) {
          .lv-layout { padding: 10px 12px; gap: 12px; }
          .lv-meta-grid { grid-template-columns: 1fr 1fr; gap: 8px; }
          .lv-meta-card { padding: 12px; }
          .lv-meta-value { font-size: 13px; }
          .lv-screen-wrapper { min-height: 180px; }
        }
      `}</style>
    </>
  );
}
