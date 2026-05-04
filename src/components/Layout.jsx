import { useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';

export default function Layout({ children, user, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Close sidebar on route change (mobile nav)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Prevent body scroll when sidebar open on mobile
  useEffect(() => {
    document.body.style.overflow = sidebarOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [sidebarOpen]);

  const navItems = [
    { path: '/', label: 'Dashboard', icon: '📊' },
    { path: '/live', label: 'Live View', icon: '🖥️', badge: 'LIVE' },
    { path: '/screenshots', label: 'Screenshots', icon: '📸' },
    { path: '/reports', label: 'Reports', icon: '📄' },
    { path: '/departments', label: 'Departments', icon: '🏢' },
    { path: '/settings', label: 'Settings', icon: '⚙️' },
  ];

  const isActive = (itemPath) => {
    if (itemPath === '/') return path === '/';
    return path.startsWith(itemPath);
  };

  return (
    <div className="app-layout">
      {/* ── Mobile overlay ── */}
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      {/* ── Sidebar ── */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <h1>Sentinel Admin</h1>
            <p>Operational Oversight</p>
          </div>
          {/* Close button visible only on mobile */}
          <button className="sidebar-close-btn" onClick={() => setSidebarOpen(false)} aria-label="Close menu">✕</button>
        </div>
        <nav className="sidebar-nav">
          {navItems.map(item => (
            <button
              key={item.path}
              className={`nav-item ${isActive(item.path) ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => {}}>
            <span className="nav-icon">💬</span>
            Support
          </button>
          <button className="nav-item" onClick={onLogout}>
            <span className="nav-icon">🚪</span>
            Sign Out
          </button>
        </div>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-avatar">{user?.name?.[0] || 'A'}</div>
            <div className="sidebar-user-info">
              <p>{user?.name || 'Admin User'}</p>
              <p>{user?.role === 'admin' ? 'System Root' : user?.email || ''}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* ── Main content ── */}
      <main className="main-content">
        {/* Mobile topbar — only visible on mobile */}
        <div className="mobile-topbar">
          <button className="hamburger-btn" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <span /><span /><span />
          </button>
          <span className="mobile-brand">Sentinel Admin</span>
          <div style={{ width: 40 }} />
        </div>

        {children}
      </main>
    </div>
  );
}
