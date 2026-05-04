import { useState, useEffect } from 'react';

export default function Departments({ apiBase }) {
  const [departments, setDepartments] = useState([]);
  const [devices, setDevices] = useState([]);
  const [newDept, setNewDept] = useState('');

  useEffect(() => {
    fetch(`${apiBase}/api/devices`).then(r => r.json()).then(d => {
      setDevices(d);
      const deptMap = {};
      d.forEach(dev => {
        const dept = dev.department || 'General';
        if (!deptMap[dept]) deptMap[dept] = { name: dept, members: 0, online: 0, idle: 0, offline: 0 };
        deptMap[dept].members++;
        if (dev.status === 'online') deptMap[dept].online++;
        else if (dev.status === 'idle') deptMap[dept].idle++;
        else deptMap[dept].offline++;
      });
      setDepartments(Object.values(deptMap));
    }).catch(() => {});
  }, [apiBase]);

  return (
    <>
      <div className="topbar">
        <div className="topbar-left"><h2>Departments</h2></div>
        <div className="topbar-right">
          <button className="btn-capture" onClick={() => {
            if (newDept.trim()) { setDepartments([...departments, { name: newDept, members: 0, online: 0, idle: 0, offline: 0 }]); setNewDept(''); }
          }}>+ Add Department</button>
        </div>
      </div>
      <div className="page-content">
        <div className="dept-grid">
          {departments.map((dept, i) => (
            <div className="dept-card" key={i}>
              <div className="dept-card-header">
                <span className="dept-icon">🏢</span>
                <h3>{dept.name}</h3>
              </div>
              <div className="dept-stats">
                <div className="dept-stat"><span className="dept-stat-val">{dept.members}</span><span className="dept-stat-label">Members</span></div>
                <div className="dept-stat"><span className="dept-stat-val" style={{color:'var(--success)'}}>{dept.online}</span><span className="dept-stat-label">Active</span></div>
                <div className="dept-stat"><span className="dept-stat-val" style={{color:'var(--warning)'}}>{dept.idle}</span><span className="dept-stat-label">Idle</span></div>
                <div className="dept-stat"><span className="dept-stat-val" style={{color:'var(--danger)'}}>{dept.offline}</span><span className="dept-stat-label">Offline</span></div>
              </div>
              <div className="dept-bar">
                {dept.members > 0 && <>
                  <div style={{width:`${(dept.online/dept.members)*100}%`,background:'var(--success)',height:'100%'}}></div>
                  <div style={{width:`${(dept.idle/dept.members)*100}%`,background:'var(--warning)',height:'100%'}}></div>
                  <div style={{width:`${(dept.offline/dept.members)*100}%`,background:'var(--danger)',height:'100%'}}></div>
                </>}
              </div>
            </div>
          ))}
        </div>
      </div>
      <style>{`
        .dept-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 20px; }
        .dept-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; transition: var(--transition); }
        .dept-card:hover { border-color: var(--border-hover); transform: translateY(-2px); }
        .dept-card-header { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
        .dept-icon { font-size: 24px; }
        .dept-card-header h3 { font-size: 16px; font-weight: 700; }
        .dept-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
        .dept-stat { text-align: center; }
        .dept-stat-val { display: block; font-size: 22px; font-weight: 800; }
        .dept-stat-label { font-size: 10px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600; }
        .dept-bar { display: flex; height: 4px; border-radius: 2px; overflow: hidden; background: var(--bg-elevated); }
        .btn-capture { background: var(--accent); color: #000; border: none; padding: 8px 20px; border-radius: var(--radius-sm); font-size: 13px; font-weight: 700; cursor: pointer; transition: var(--transition); }
        .btn-capture:hover { background: var(--accent-hover); }
      `}</style>
    </>
  );
}
