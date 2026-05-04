import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function Dashboard({ apiBase }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [devices, setDevices] = useState([]);
  const [trends, setTrends] = useState([]);
  const [activityData, setActivityData] = useState([]);

  useEffect(() => {
    fetch(`${apiBase}/api/dashboard/stats`).then(r => r.json()).then(setStats).catch(() => {});
    fetch(`${apiBase}/api/devices`).then(r => r.json()).then(setDevices).catch(() => {});
    fetch(`${apiBase}/api/dashboard/trends`).then(r => r.json()).then(setTrends).catch(() => {});

    // Generate mock activity velocity data (60 min timeline)
    const vel = [];
    for (let i = 60; i >= 0; i -= 5) {
      vel.push({
        time: i === 0 ? 'Now' : `${i}m ago`,
        active: Math.floor(Math.random() * 400) + 600,
        idle: Math.floor(Math.random() * 150) + 100,
      });
    }
    setActivityData(vel);
  }, [apiBase]);

  const kpis = stats ? [
    { label: 'TOTAL STAFF ONLINE', value: stats.totalDevices, detail: '+2.4%', icon: '👥', color: 'var(--accent)', detailColor: 'var(--success)' },
    { label: 'ACTIVE COUNT', value: stats.onlineDevices, detail: '● LIVE', icon: '⚡', color: 'var(--success)', detailColor: 'var(--success)' },
    { label: 'IDLE COUNT', value: stats.idleDevices, detail: 'Low activity', icon: '💤', color: 'var(--warning)', detailColor: 'var(--warning)' },
    { label: 'OFFLINE COUNT', value: stats.offlineDevices, detail: `-${Math.floor(Math.random()*10+2)}`, icon: '📴', color: 'var(--danger)', detailColor: 'var(--danger)' },
  ] : [];

  const formatTime = (d) => {
    if (!d) return '—';
    const diff = Date.now() - new Date(d).getTime();
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff/60000)}m ${Math.floor((diff%60000)/1000)}s ago`;
    return `${Math.floor(diff/3600000)}h ${Math.floor((diff%3600000)/60000)}m ago`;
  };

  return (
    <>
      {/* Top Bar */}
      <div className="topbar">
        <div className="topbar-left">
          <div>
            <h2>COMMAND CENTER</h2>
          </div>
        </div>
        <div className="topbar-right">
          <div className="input-group" style={{width:280}}>
            <span className="input-icon">🔍</span>
            <input placeholder="Search operational data..." />
          </div>
          <button className="topbar-btn" title="Notifications">🔔</button>
          <button className="topbar-btn" title="History">🕐</button>
          <button className="topbar-btn" title="Refresh" onClick={() => window.location.reload()}>🔄</button>
          <button className="btn-capture" onClick={() => navigate('/screenshots')}>Capture Now</button>
        </div>
      </div>

      <div className="page-content">
        {/* KPI Cards */}
        <div className="stats-grid">
          {kpis.map((k, i) => (
            <div className="stat-card sentinel-kpi" key={i}>
              <div className="kpi-top">
                <span className="kpi-label">{k.label}</span>
                <span className="kpi-icon" style={{color: k.color}}>{k.icon}</span>
              </div>
              <div className="kpi-value" style={{color: k.color}}>{k.value?.toLocaleString()}</div>
              <div className="kpi-detail" style={{color: k.detailColor}}>{k.detail}</div>
              <div className="kpi-bar" style={{background: k.color}}></div>
            </div>
          ))}
        </div>

        {/* Activity Velocity Chart */}
        <div className="card mb-28">
          <div className="card-header">
            <div>
              <h3>Activity Velocity</h3>
              <p style={{fontSize:13,color:'var(--text-muted)',marginTop:2}}>Active vs Idle sessions over the last 60 minutes</p>
            </div>
            <div className="flex gap-16" style={{fontSize:12}}>
              <span className="flex gap-8" style={{alignItems:'center'}}><span style={{width:12,height:3,background:'var(--accent)',borderRadius:2,display:'inline-block'}}></span> Active</span>
              <span className="flex gap-8" style={{alignItems:'center'}}><span style={{width:12,height:3,background:'var(--warning)',borderRadius:2,display:'inline-block',borderStyle:'dashed'}}></span> Idle</span>
            </div>
          </div>
          <div className="card-body">
            <div className="chart-container">
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={activityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="time" stroke="#5A6A7A" fontSize={11} />
                  <YAxis stroke="#5A6A7A" fontSize={11} />
                  <Tooltip
                    contentStyle={{ background:'#1E2A3A', border:'1px solid rgba(0,209,255,0.2)', borderRadius:8, color:'#fff', fontSize:12 }}
                  />
                  <Line type="monotone" dataKey="active" stroke="#00D1FF" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="idle" stroke="#FFA726" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Real-time Staff Status */}
        <div className="card">
          <div className="card-header">
            <h3>Real-time Staff Status</h3>
            <div className="flex gap-8">
              <button className="btn btn-secondary btn-sm">Export CSV</button>
              <button className="btn btn-secondary btn-sm">Filters</button>
            </div>
          </div>
          <div className="card-body" style={{padding:0}}>
            <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>STAFF NAME</th>
                  <th>DEPARTMENT</th>
                  <th>STATUS</th>
                  <th>LAST SEEN</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {devices.map(d => (
                  <tr key={d.id}>
                    <td>
                      <div className="device-cell">
                        <div className="staff-avatar">{(d.employee_name || d.hostname)?.[0] || '?'}</div>
                        <div className="device-info">
                          <span className="name">{d.employee_name || d.hostname}</span>
                          <span className="sub">ID: #{d.id}</span>
                        </div>
                      </div>
                    </td>
                    <td>{d.department || 'General'}</td>
                    <td>
                      <span className={`status-badge ${d.status}`}>
                        {d.status === 'online' ? 'Active' : d.status === 'idle' ? 'Idle' : 'Offline'}
                      </span>
                    </td>
                    <td style={{fontSize:12,color:'var(--text-muted)'}}>{formatTime(d.last_seen)}</td>
                    <td>
                      {d.status === 'online' || d.status === 'idle' ? (
                        <button className="btn-live-action" onClick={() => navigate(`/live/${d.id}`)}>VIEW LIVE</button>
                      ) : (
                        <button className="btn-history-action" onClick={() => navigate(`/screenshots/${d.id}`)}>VIEW HISTORY</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .btn-capture {
          background: var(--accent); color: #000; border: none; padding: 8px 20px;
          border-radius: var(--radius-sm); font-size: 13px; font-weight: 700;
          cursor: pointer; transition: var(--transition); letter-spacing: 0.3px;
        }
        .btn-capture:hover { background: var(--accent-hover); box-shadow: 0 0 20px var(--accent-glow); }

        .sentinel-kpi {
          position: relative; overflow: hidden; padding: 24px;
        }
        .kpi-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
        .kpi-label { font-size: 11px; font-weight: 700; color: var(--text-muted); letter-spacing: 0.5px; text-transform: uppercase; }
        .kpi-icon { font-size: 24px; opacity: 0.7; }
        .kpi-value { font-size: 42px; font-weight: 800; line-height: 1; margin-bottom: 6px; }
        .kpi-detail { font-size: 13px; font-weight: 600; }
        .kpi-bar {
          position: absolute; bottom: 0; left: 0; right: 0; height: 3px; opacity: 0.6;
        }

        .staff-avatar {
          width: 36px; height: 36px; border-radius: 50%; background: var(--bg-elevated);
          display: flex; align-items: center; justify-content: center; font-size: 14px;
          font-weight: 700; color: var(--accent); border: 1px solid var(--border);
        }

        .btn-live-action {
          background: var(--accent); color: #000; border: none; padding: 6px 16px;
          border-radius: var(--radius-sm); font-size: 11px; font-weight: 700;
          cursor: pointer; transition: var(--transition); letter-spacing: 0.5px;
        }
        .btn-live-action:hover { background: var(--accent-hover); }

        .btn-history-action {
          background: none; color: var(--text-muted); border: 1px solid var(--border);
          padding: 6px 16px; border-radius: var(--radius-sm); font-size: 11px;
          font-weight: 600; cursor: pointer; transition: var(--transition); letter-spacing: 0.5px;
        }
        .btn-history-action:hover { border-color: var(--accent); color: var(--accent); }

        @media (max-width: 768px) {
          .kpi-value { font-size: 28px !important; }
          .kpi-icon { font-size: 18px; }
          .sentinel-kpi { padding: 16px !important; }
        }
        @media (max-width: 480px) {
          .kpi-value { font-size: 24px !important; }
        }
      `}</style>
    </>
  );
}
