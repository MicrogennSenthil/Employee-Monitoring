import { useState, useEffect } from 'react';

export default function Settings({ apiBase }) {
  const [screenshotInterval, setScreenshotInterval] = useState('2 min');
  const [refreshRate, setRefreshRate] = useState('3s (Standard)');
  const [idleThreshold, setIdleThreshold] = useState('15');
  const [suspiciousAlerts, setSuspiciousAlerts] = useState(true);
  const [dataRetention, setDataRetention] = useState('30');
  const [saveStatus, setSaveStatus] = useState(''); // '', 'saving', 'saved', 'error'

  // API Key Manager state
  const [apiKeys, setApiKeys] = useState([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyProvider, setNewKeyProvider] = useState('gemini');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [keyError, setKeyError] = useState('');
  const [keySuccess, setKeySuccess] = useState('');
  const [addingKey, setAddingKey] = useState(false);

  const intervals = ['1 min', '2 min', '5 min', '10 min'];
  const providers = [
    { value: 'gemini',    label: 'Google Gemini',   color: '#4285F4', icon: '🔵', model: 'gemini-1.5-flash',                          keyUrl: 'https://aistudio.google.com/app/apikey',        placeholder: 'AIzaSy...' },
    { value: 'openai',   label: 'OpenAI',           color: '#10a37f', icon: '🟢', model: 'gpt-4o',                                    keyUrl: 'https://platform.openai.com/api-keys',          placeholder: 'sk-...' },
    { value: 'anthropic',label: 'Anthropic Claude', color: '#cc7b46', icon: '🟠', model: 'claude-3-haiku-20240307',                    keyUrl: 'https://console.anthropic.com/settings/keys',   placeholder: 'sk-ant-...' },
    { value: 'groq',     label: 'Groq',             color: '#f55036', icon: '🔴', model: 'meta-llama/llama-4-scout-17b-16e-instruct', keyUrl: 'https://console.groq.com/keys',                 placeholder: 'gsk_...' },
    { value: 'mistral',  label: 'Mistral AI',       color: '#ff7000', icon: '🟡', model: 'pixtral-12b-2409',                          keyUrl: 'https://console.mistral.ai/api-keys/',          placeholder: 'xxxx...' },
    { value: 'custom',   label: 'Custom / Other',   color: '#8b5cf6', icon: '🟣', model: 'gpt-4o',                                    keyUrl: '',                                              placeholder: 'Paste your API key...' },
  ];

  // Load settings from server on mount
  useEffect(() => {
    fetchKeys();
    fetch(`${apiBase}/api/settings/config`)
      .then(r => r.json())
      .then(cfg => {
        if (cfg.screenshotInterval) setScreenshotInterval(cfg.screenshotInterval);
        if (cfg.refreshRate)        setRefreshRate(cfg.refreshRate);
        if (cfg.idleThreshold)      setIdleThreshold(cfg.idleThreshold);
        if (cfg.suspiciousAlerts !== undefined) setSuspiciousAlerts(cfg.suspiciousAlerts === 'true');
        if (cfg.dataRetention)      setDataRetention(cfg.dataRetention);
      })
      .catch(() => {});
  }, [apiBase]);

  // Save settings to server
  const handleSaveConfig = async () => {
    setSaveStatus('saving');
    try {
      const r = await fetch(`${apiBase}/api/settings/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          screenshotInterval,
          refreshRate,
          idleThreshold: String(idleThreshold),
          suspiciousAlerts: String(suspiciousAlerts),
          dataRetention: String(dataRetention),
        }),
      });
      const d = await r.json();
      if (d.success) {
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus(''), 3000);
      } else {
        setSaveStatus('error');
      }
    } catch {
      setSaveStatus('error');
    }
  };

  const fetchKeys = () => {
    fetch(`${apiBase}/api/settings/keys`)
      .then(r => r.json())
      .then(setApiKeys)
      .catch(() => {});
  };

  const handleAddKey = async () => {
    setKeyError(''); setKeySuccess('');
    if (!newKeyName.trim()) return setKeyError('Please enter a key name.');
    if (!newKeyValue.trim()) return setKeyError('Please paste your API key.');
    setAddingKey(true);
    try {
      const r = await fetch(`${apiBase}/api/settings/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newKeyName.trim(), provider: newKeyProvider, key_value: newKeyValue.trim() }),
      });
      const d = await r.json();
      if (d.error) return setKeyError(d.error);
      setKeySuccess(`✅ "${newKeyName}" saved successfully!`);
      setNewKeyName(''); setNewKeyValue(''); setNewKeyProvider('gemini');
      fetchKeys();
    } catch { setKeyError('Failed to save key.'); }
    finally { setAddingKey(false); }
  };

  const handleDeleteKey = async (id, name) => {
    if (!confirm(`Delete API key "${name}"?`)) return;
    await fetch(`${apiBase}/api/settings/keys/${id}`, { method: 'DELETE' });
    fetchKeys();
  };

  const handleToggleKey = async (id, current) => {
    await fetch(`${apiBase}/api/settings/keys/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !current }),
    });
    fetchKeys();
  };

  const providerInfo = (p) => providers.find(x => x.value === p) || { label: p, color: '#8b5cf6', icon: '🟣', placeholder: 'Paste your API key...', keyUrl: '' };
  const selectedProvider = providerInfo(newKeyProvider);

  return (
    <>
      <div className="topbar">
        <div className="topbar-left">
          <h2>Settings &amp; Customization</h2>
        </div>
        <div className="topbar-right">
          <div className="input-group" style={{ width: 240 }}>
            <span className="input-icon">🔍</span>
            <input placeholder="Search settings..." />
          </div>
          <button className="topbar-btn">🔔</button>
        </div>
      </div>

      <div className="page-content">
        <div className="settings-version">v2.4.0-Stable</div>

        <div className="settings-grid">
          {/* Monitoring Configurations */}
          <div className="settings-card">
            <div className="settings-card-header">
              <span className="settings-card-icon">🖥️</span>
              <h3>Monitoring Configurations</h3>
            </div>
            <div className="settings-field">
              <label>SCREENSHOT INTERVAL</label>
              <div className="pill-group">
                {intervals.map(v => (
                  <button key={v} className={`pill ${screenshotInterval === v ? 'active' : ''}`} onClick={() => setScreenshotInterval(v)}>{v}</button>
                ))}
              </div>
            </div>
            <div className="settings-field">
              <label>LIVE VIEW REFRESH RATE</label>
              <select className="select" value={refreshRate} onChange={e => setRefreshRate(e.target.value)}>
                <option>1s (Fast)</option>
                <option>2s (Balanced)</option>
                <option>3s (Standard)</option>
                <option>5s (Low bandwidth)</option>
              </select>
            </div>
          </div>

          {/* Alert Settings */}
          <div className="settings-card">
            <div className="settings-card-header">
              <span className="settings-card-icon alert-icon">🚨</span>
              <h3>Alert Settings</h3>
            </div>
            <div className="settings-field">
              <label>IDLE NOTIFICATION THRESHOLD</label>
              <div className="input-with-unit">
                <input type="number" value={idleThreshold} onChange={e => setIdleThreshold(e.target.value)} />
                <span>minutes</span>
              </div>
              <p className="field-hint">Notify admin when user activity drops below 2% for this duration.</p>
            </div>
            <div className="settings-field">
              <label>Suspicious Activity Alerts</label>
              <div className="toggle-row">
                <span className="field-desc">Trigger alerts for unusual app switches or prohibited URLs.</span>
                <button className={`toggle ${suspiciousAlerts ? 'on' : ''}`} onClick={() => setSuspiciousAlerts(!suspiciousAlerts)}>
                  <span className="toggle-knob"></span>
                </button>
              </div>
            </div>
          </div>

          {/* AI Analysis Controls */}
          <div className="settings-card">
            <div className="settings-card-header">
              <span className="settings-card-icon ai-icon">✨</span>
              <h3>AI Analysis Controls</h3>
              <span className="badge-active">GLOBAL ENGINE ACTIVE</span>
            </div>
            <div className="settings-field">
              <label>SUPPORTED MODELS</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {providers.filter(p => p.value !== 'custom').map(p => (
                  <div key={p.value} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'var(--bg-elevated)', borderRadius: 8 }}>
                    <span>{p.icon}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-primary)', flex: 1 }}>{p.label}</span>
                    <code style={{ fontSize: 10, color: p.color, background: p.color + '18', padding: '2px 8px', borderRadius: 4 }}>{p.model}</code>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Department & Data */}
          <div className="settings-card">
            <div className="settings-card-header">
              <span className="settings-card-icon">📋</span>
              <h3>Department &amp; Data</h3>
            </div>
            <div className="settings-field">
              <label>DATA RETENTION</label>
              <div className="input-with-unit">
                <input type="number" value={dataRetention} onChange={e => setDataRetention(e.target.value)} />
                <span>days</span>
              </div>
              <p className="field-hint">Auto-delete screenshots and logs older than this setting.</p>
            </div>
            <div className="flex gap-12" style={{ marginTop: 20 }}>
              <button className="btn btn-secondary btn-sm">+ ADD DEPT</button>
              <button className="btn btn-secondary btn-sm">✏ MANAGE</button>
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════ */}
        {/* STAFF AGENT FILE                                  */}
        {/* ══════════════════════════════════════════════════ */}
        <div className="staff-file-card" style={{ marginTop: 24 }}>
          <div className="staff-file-left">
            <div className="staff-file-icon">💻</div>
            <div>
              <div className="staff-file-title">
                Staff Agent Installer
                <span className="os-badge">Windows</span>
              </div>
              <div className="staff-file-desc">
                Download and send this file to your staff PCs. Staff double-click it — setup is fully automatic.
              </div>
              <div className="staff-file-steps">
                <div className="staff-step"><span className="staff-step-num">1</span>Click Download</div>
                <span className="staff-step-arrow">→</span>
                <div className="staff-step"><span className="staff-step-num">2</span>Send to staff PC</div>
                <span className="staff-step-arrow">→</span>
                <div className="staff-step"><span className="staff-step-num">3</span>Staff double-clicks</div>
                <span className="staff-step-arrow">→</span>
                <div className="staff-step"><span className="staff-step-num">4</span>Enter name & dept only</div>
                <span className="staff-step-arrow">→</span>
                <div className="staff-step"><span className="staff-step-num">5</span>Auto-installs & starts</div>
              </div>
              <div className="staff-file-bullets">
                <span>✅ Server URL pre-configured</span>
                <span>✅ Auto-installs Node.js if missing</span>
                <span>✅ Registers device automatically</span>
                <span>✅ Runs hidden in background</span>
                <span>✅ Starts on Windows boot</span>
              </div>
            </div>
          </div>
          <div className="staff-file-right">
            <a
              href={`${apiBase}/api/agent/download/windows`}
              download="EmpMonitor_Staff_Setup.bat"
              className="staff-download-btn"
              id="staff-download-btn"
            >
              <span className="staff-download-icon">⬇</span>
              Download Staff Setup File
              <span className="staff-file-ext">.bat</span>
            </a>
            <div className="staff-file-hint">~5 KB · Windows 10/11</div>
          </div>
        </div>

        {/* Save Settings Button */}
        <div className="settings-save-bar">
          {saveStatus === 'saved' && <span className="save-msg success">✅ Settings saved successfully!</span>}
          {saveStatus === 'error'  && <span className="save-msg error">⚠ Failed to save. Try again.</span>}
          <button
            className="btn-capture"
            onClick={handleSaveConfig}
            disabled={saveStatus === 'saving'}
            style={{ minWidth: 160 }}
          >
            {saveStatus === 'saving' ? '⏳ Saving...' : '💾 Save Settings'}
          </button>
        </div>

        {/* ══════════════════════════════════════════════════ */}
        {/* API KEY MANAGER                                   */}
        {/* ══════════════════════════════════════════════════ */}
        <div className="card" style={{ marginTop: 28 }}>
          <div className="card-header">
            <div className="flex gap-12" style={{ alignItems: 'center' }}>
              <span style={{ fontSize: 20 }}>🔑</span>
              <div>
                <h3 style={{ marginBottom: 2 }}>API Key Manager</h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Add your AI provider keys to enable screenshot analysis &amp; auto-reports</p>
              </div>
            </div>
          </div>

          {/* Add New Key Form */}
          <div className="card-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <div className="add-key-form">
              <div className="add-key-row">
                <div className="add-key-field">
                  <label>KEY NAME</label>
                  <input type="text" placeholder="e.g. Production Gemini Key" value={newKeyName} onChange={e => setNewKeyName(e.target.value)} className="key-input" />
                </div>
                <div className="add-key-field">
                  <label>PROVIDER</label>
                  <select className="select" value={newKeyProvider} onChange={e => setNewKeyProvider(e.target.value)}>
                    {providers.map(p => <option key={p.value} value={p.value}>{p.icon} {p.label}</option>)}
                  </select>
                </div>
              </div>

              {/* Provider info banner */}
              <div className="provider-info-banner" style={{ borderColor: selectedProvider.color + '44', background: selectedProvider.color + '11' }}>
                <span style={{ fontSize: 20 }}>{selectedProvider.icon}</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: selectedProvider.color }}>{selectedProvider.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    Vision model: <code style={{ color: 'var(--text-secondary)' }}>{selectedProvider.model}</code>
                  </div>
                </div>
                {selectedProvider.keyUrl && (
                  <a href={selectedProvider.keyUrl} target="_blank" rel="noreferrer" className="get-key-link" style={{ color: selectedProvider.color, borderColor: selectedProvider.color + '44' }}>
                    🌐 Get API Key
                  </a>
                )}
              </div>

              <div className="add-key-field full">
                <label>API KEY VALUE</label>
                <div className="key-paste-wrap">
                  <input
                    type="password"
                    placeholder={selectedProvider.placeholder || 'Paste your API key here...'}
                    value={newKeyValue}
                    onChange={e => setNewKeyValue(e.target.value)}
                    className="key-input"
                    onKeyDown={e => e.key === 'Enter' && handleAddKey()}
                  />
                  <span className="key-paste-hint">🔒 Stored securely</span>
                </div>
              </div>
              {keyError   && <div className="key-msg error">⚠ {keyError}</div>}
              {keySuccess && <div className="key-msg success">{keySuccess}</div>}
              <div className="flex gap-8" style={{ marginTop: 16 }}>
                <button className="btn-capture" onClick={handleAddKey} disabled={addingKey}>
                  {addingKey ? '⏳ Saving...' : '+ Save API Key'}
                </button>
              </div>
            </div>
          </div>

          {/* Saved Keys Table */}
          <div className="card-body" style={{ padding: 0 }}>
            {apiKeys.length === 0 ? (
              <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: 36, marginBottom: 12 }}>🔑</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>No API keys added yet</div>
                <div style={{ fontSize: 12, marginTop: 6 }}>Add a provider API key above to enable AI-powered screenshot analysis</div>
              </div>
            ) : (
              <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>NAME</th>
                    <th>PROVIDER</th>
                    <th>MODEL</th>
                    <th>KEY</th>
                    <th>STATUS</th>
                    <th>ADDED</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {apiKeys.map(k => (
                    <tr key={k.id}>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{k.name}</td>
                      <td>
                        <span className="provider-badge" style={{ background: `${providerInfo(k.provider).color}22`, color: providerInfo(k.provider).color, border: `1px solid ${providerInfo(k.provider).color}44` }}>
                          {providerInfo(k.provider).icon} {providerInfo(k.provider).label}
                        </span>
                      </td>
                      <td><code style={{ fontSize: 10, color: 'var(--text-muted)' }}>{providerInfo(k.provider).model}</code></td>
                      <td style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-muted)' }}>{k.masked}</td>
                      <td>
                        <button
                          className={`toggle ${k.is_active ? 'on' : ''}`}
                          onClick={() => handleToggleKey(k.id, k.is_active)}
                          style={{ transform: 'scale(0.85)' }}
                        >
                          <span className="toggle-knob"></span>
                        </button>
                      </td>
                      <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{new Date(k.created_at).toLocaleDateString()}</td>
                      <td>
                        <button className="btn btn-secondary btn-sm" style={{ color: 'var(--danger)', borderColor: 'var(--danger-bg)' }}
                          onClick={() => handleDeleteKey(k.id, k.name)}>
                          🗑 Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        </div>

        {/* AI Usage Guide */}
        <div className="ai-guide-card">
          <div className="ai-guide-icon">✨</div>
          <div>
            <div className="ai-guide-title">How AI Report Analysis Works</div>
            <div className="ai-guide-steps">
              <span className="ai-step">1. Add any AI provider key above</span>
              <span className="ai-step-arrow">→</span>
              <span className="ai-step">2. Go to Reports page</span>
              <span className="ai-step-arrow">→</span>
              <span className="ai-step">3. Select person, date &amp; time</span>
              <span className="ai-step-arrow">→</span>
              <span className="ai-step">4. Pick provider &amp; click AI Analyze</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
              Supports: Gemini, OpenAI GPT-4o, Anthropic Claude, Groq (Llama 4 Scout), Mistral and custom APIs.
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .settings-version { font-size:11px; color:var(--text-muted); font-weight:600; margin-bottom:24px; letter-spacing:0.5px; }
        .settings-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:20px; }
        .settings-card { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius); padding:24px; transition:var(--transition); }
        .settings-card:hover { border-color:var(--border-hover); }
        .settings-card-header { display:flex; align-items:center; gap:12px; margin-bottom:24px; }
        .settings-card-header h3 { font-size:15px; font-weight:600; flex:1; }
        .settings-card-icon { font-size:20px; }
        .settings-field { margin-bottom:20px; }
        .settings-field label { display:block; font-size:11px; font-weight:700; color:var(--text-muted); letter-spacing:0.5px; text-transform:uppercase; margin-bottom:10px; }
        .pill-group { display:flex; gap:8px; flex-wrap:wrap; }
        .pill { padding:8px 18px; border-radius:var(--radius-sm); border:1px solid var(--border); background:none; color:var(--text-secondary); font-size:13px; font-weight:500; cursor:pointer; transition:var(--transition); }
        .pill:hover { border-color:var(--accent); color:var(--accent); }
        .pill.active { background:var(--accent); color:#000; border-color:var(--accent); font-weight:700; }
        .input-with-unit { display:flex; align-items:center; gap:10px; }
        .input-with-unit input { width:80px; padding:10px 14px; background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--radius-sm); color:var(--text-primary); font-size:14px; font-weight:600; }
        .input-with-unit input:focus { outline:none; border-color:var(--accent); }
        .input-with-unit span { font-size:13px; color:var(--text-muted); }
        .field-hint { font-size:11px; color:var(--text-muted); margin-top:8px; line-height:1.5; }
        .field-desc { font-size:12px; color:var(--text-muted); flex:1; }
        .toggle-row { display:flex; align-items:center; justify-content:space-between; padding:10px 0; }
        .dept-toggle { border-bottom:1px solid var(--border); padding:14px 0; font-size:14px; color:var(--text-primary); }
        .dept-toggle:last-child { border-bottom:none; }
        .toggle { width:44px; height:24px; border-radius:12px; border:none; padding:2px; background:var(--bg-elevated); cursor:pointer; position:relative; transition:var(--transition); }
        .toggle.on { background:var(--accent); }
        .toggle-knob { display:block; width:20px; height:20px; border-radius:50%; background:#fff; transition:var(--transition); transform:translateX(0); }
        .toggle.on .toggle-knob { transform:translateX(20px); }
        .badge-active { font-size:10px; font-weight:700; padding:4px 10px; border-radius:99px; background:var(--success-bg); color:var(--success); letter-spacing:0.3px; }

        /* Save bar */
        .settings-save-bar { display:flex; align-items:center; justify-content:flex-end; gap:16px; margin-top:20px; padding:16px 20px; background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius); }
        .save-msg { font-size:13px; font-weight:600; }
        .save-msg.success { color:var(--success); }
        .save-msg.error { color:var(--danger); }

        /* API Key Form */
        .add-key-form { display:flex; flex-direction:column; gap:16px; }
        .add-key-row { display:flex; gap:16px; flex-wrap:wrap; }
        .add-key-field { display:flex; flex-direction:column; gap:8px; flex:1; min-width:180px; }
        .add-key-field.full { flex:none; }
        .add-key-field label { font-size:10px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.5px; }
        .key-input { padding:10px 14px; background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--radius-sm); color:var(--text-primary); font-size:13px; transition:var(--transition); width:100%; box-sizing:border-box; }
        .key-input:focus { outline:none; border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-glow); }
        .key-paste-wrap { position:relative; }
        .key-paste-wrap .key-input { padding-right:140px; }
        .key-paste-hint { position:absolute; right:14px; top:50%; transform:translateY(-50%); font-size:11px; color:var(--text-muted); pointer-events:none; }
        .key-msg { padding:10px 14px; border-radius:var(--radius-sm); font-size:13px; font-weight:500; }
        .key-msg.error { background:var(--danger-bg); color:var(--danger); }
        .key-msg.success { background:var(--success-bg); color:var(--success); }
        .provider-badge { font-size:11px; font-weight:700; padding:3px 10px; border-radius:99px; letter-spacing:0.3px; }
        .provider-info-banner { display:flex; align-items:center; gap:16px; padding:14px 16px; border:1px solid; border-radius:var(--radius-sm); margin-top:4px; }
        .get-key-link { margin-left:auto; font-size:11px; font-weight:700; text-decoration:none; padding:5px 12px; border:1px solid; border-radius:6px; white-space:nowrap; }
        .get-key-link:hover { opacity:0.8; }
        .btn-capture { background:var(--accent); color:#000; border:none; padding:10px 24px; border-radius:var(--radius-sm); font-size:13px; font-weight:700; cursor:pointer; transition:var(--transition); }
        .btn-capture:hover:not(:disabled) { background:var(--accent-hover); box-shadow:0 0 20px var(--accent-glow); }
        .btn-capture:disabled { opacity:0.5; cursor:not-allowed; }

        /* AI Guide */
        .ai-guide-card { display:flex; gap:20px; align-items:flex-start; margin-top:20px; padding:20px 24px; background:linear-gradient(135deg,rgba(0,209,255,0.05),rgba(0,209,255,0.02)); border:1px solid rgba(0,209,255,0.2); border-radius:var(--radius); }
        .ai-guide-icon { font-size:28px; flex-shrink:0; }
        .ai-guide-title { font-size:14px; font-weight:700; color:var(--text-primary); margin-bottom:10px; }
        .ai-guide-steps { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
        .ai-step { background:var(--bg-card); border:1px solid var(--border); padding:6px 12px; border-radius:6px; font-size:12px; font-weight:600; color:var(--accent); }
        .ai-step-arrow { color:var(--text-muted); font-size:14px; }

        @media (max-width:768px) {
          .settings-grid { grid-template-columns:1fr; }
          .settings-save-bar { flex-direction:column; align-items:stretch; }
          .settings-save-bar button { width:100%; }
          .staff-file-card { flex-direction:column; gap:20px; }
          .staff-file-right { align-items:stretch; }
          .staff-download-btn { justify-content:center; }
          .staff-file-steps { flex-wrap:wrap; }
        }

        /* Staff Agent File Card */
        .staff-file-card {
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:32px;
          background:linear-gradient(135deg, rgba(0,209,255,0.06) 0%, rgba(0,209,255,0.02) 100%);
          border:1px solid rgba(0,209,255,0.25);
          border-radius:var(--radius);
          padding:28px 28px;
          position:relative;
          overflow:hidden;
        }
        .staff-file-card::before {
          content:'';
          position:absolute;
          top:0; left:0; right:0; height:2px;
          background:linear-gradient(90deg,var(--accent),transparent);
          border-radius:var(--radius) var(--radius) 0 0;
        }
        .staff-file-left {
          display:flex;
          align-items:flex-start;
          gap:20px;
          flex:1;
        }
        .staff-file-icon {
          font-size:36px;
          flex-shrink:0;
          line-height:1;
          margin-top:2px;
        }
        .staff-file-title {
          font-size:17px;
          font-weight:700;
          color:var(--text-primary);
          margin-bottom:8px;
          display:flex;
          align-items:center;
          gap:10px;
        }
        .os-badge {
          font-size:10px;
          font-weight:700;
          padding:3px 9px;
          border-radius:99px;
          background:rgba(0,120,215,0.2);
          color:#60b3ff;
          border:1px solid rgba(0,120,215,0.35);
          letter-spacing:0.4px;
          text-transform:uppercase;
        }
        .staff-file-desc {
          font-size:13px;
          color:var(--text-secondary);
          margin-bottom:16px;
          line-height:1.5;
        }
        .staff-file-steps {
          display:flex;
          align-items:center;
          gap:6px;
          margin-bottom:16px;
          flex-wrap:wrap;
        }
        .staff-step {
          display:flex;
          align-items:center;
          gap:6px;
          font-size:11px;
          font-weight:600;
          color:var(--text-secondary);
          background:var(--bg-card);
          border:1px solid var(--border);
          padding:5px 10px;
          border-radius:6px;
        }
        .staff-step-num {
          display:inline-flex;
          align-items:center;
          justify-content:center;
          width:18px; height:18px;
          border-radius:50%;
          background:var(--accent);
          color:#000;
          font-size:10px;
          font-weight:800;
          flex-shrink:0;
        }
        .staff-step-arrow {
          color:var(--text-muted);
          font-size:13px;
        }
        .staff-file-bullets {
          display:flex;
          flex-wrap:wrap;
          gap:8px;
        }
        .staff-file-bullets span {
          font-size:11px;
          color:var(--text-muted);
          background:var(--bg-elevated);
          padding:4px 10px;
          border-radius:6px;
          border:1px solid var(--border);
        }
        .staff-file-right {
          display:flex;
          flex-direction:column;
          align-items:center;
          gap:10px;
          flex-shrink:0;
        }
        .staff-download-btn {
          display:inline-flex;
          align-items:center;
          gap:10px;
          background:var(--accent);
          color:#000;
          font-size:14px;
          font-weight:700;
          padding:14px 26px;
          border-radius:var(--radius-sm);
          text-decoration:none;
          transition:var(--transition);
          white-space:nowrap;
          box-shadow:0 4px 20px rgba(0,209,255,0.25);
        }
        .staff-download-btn:hover {
          background:var(--accent-hover);
          box-shadow:0 6px 30px rgba(0,209,255,0.45);
          transform:translateY(-1px);
        }
        .staff-download-icon {
          font-size:18px;
        }
        .staff-file-ext {
          font-size:11px;
          font-weight:600;
          background:rgba(0,0,0,0.2);
          padding:2px 7px;
          border-radius:4px;
          letter-spacing:0.3px;
        }
        .staff-file-hint {
          font-size:11px;
          color:var(--text-muted);
          text-align:center;
        }
      `}</style>
    </>
  );
}
