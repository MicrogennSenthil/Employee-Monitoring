import { useEffect, useCallback } from 'react';

/**
 * Lightbox — Full-screen image/screenshot viewer overlay.
 *
 * Props:
 *   src       – image URL (or base64 data URI)
 *   alt       – alt text
 *   onClose   – callback to close
 *   title     – optional top-left caption
 *   subtitle  – optional smaller text under title
 *   onPrev    – optional callback for previous image (shows ‹ button)
 *   onNext    – optional callback for next image (shows › button)
 */
export default function Lightbox({ src, alt, onClose, title, subtitle, onPrev, onNext }) {
  const handleKey = useCallback((e) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowLeft' && onPrev) onPrev();
    if (e.key === 'ArrowRight' && onNext) onNext();
  }, [onClose, onPrev, onNext]);

  useEffect(() => {
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [handleKey]);

  if (!src) return null;

  return (
    <>
      <div className="lb-overlay" onClick={onClose}>
        {/* Top bar */}
        <div className="lb-topbar" onClick={e => e.stopPropagation()}>
          <div className="lb-caption">
            {title && <div className="lb-title">{title}</div>}
            {subtitle && <div className="lb-subtitle">{subtitle}</div>}
          </div>
          <div className="lb-actions">
            <a className="lb-btn" href={src} download target="_blank" rel="noopener noreferrer" title="Download">⬇</a>
            <button className="lb-btn" onClick={onClose} title="Close (Esc)">✕</button>
          </div>
        </div>

        {/* Navigation arrows */}
        {onPrev && (
          <button className="lb-nav lb-nav-prev" onClick={e => { e.stopPropagation(); onPrev(); }} title="Previous (←)">‹</button>
        )}
        {onNext && (
          <button className="lb-nav lb-nav-next" onClick={e => { e.stopPropagation(); onNext(); }} title="Next (→)">›</button>
        )}

        {/* Image */}
        <img
          className="lb-image"
          src={src}
          alt={alt || 'Full screen screenshot'}
          onClick={e => e.stopPropagation()}
        />
      </div>

      <style>{`
        .lb-overlay {
          position: fixed; inset: 0; z-index: 9999;
          background: rgba(0,0,0,0.92);
          display: flex; align-items: center; justify-content: center;
          cursor: zoom-out;
          animation: lb-fade-in 0.2s ease;
        }
        @keyframes lb-fade-in { from { opacity: 0; } to { opacity: 1; } }

        .lb-image {
          max-width: 94vw; max-height: 88vh;
          object-fit: contain; border-radius: 8px;
          cursor: default;
          animation: lb-zoom-in 0.25s cubic-bezier(0.4,0,0.2,1);
          box-shadow: 0 0 80px rgba(0,0,0,0.5);
        }
        @keyframes lb-zoom-in { from { transform: scale(0.92); opacity: 0; } to { transform: scale(1); opacity: 1; } }

        .lb-topbar {
          position: absolute; top: 0; left: 0; right: 0;
          display: flex; justify-content: space-between; align-items: flex-start;
          padding: 16px 20px;
          background: linear-gradient(180deg, rgba(0,0,0,0.7) 0%, transparent 100%);
          pointer-events: auto; z-index: 2;
        }
        .lb-caption { pointer-events: none; }
        .lb-title { font-size: 14px; font-weight: 600; color: #fff; }
        .lb-subtitle { font-size: 11px; color: rgba(255,255,255,0.6); margin-top: 3px; }

        .lb-actions { display: flex; gap: 8px; pointer-events: auto; }
        .lb-btn {
          width: 36px; height: 36px; border-radius: 50%;
          border: 1px solid rgba(255,255,255,0.2);
          background: rgba(255,255,255,0.1);
          color: #fff; font-size: 16px;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: all 0.2s ease;
          text-decoration: none;
          backdrop-filter: blur(8px);
        }
        .lb-btn:hover { background: rgba(255,255,255,0.25); border-color: rgba(255,255,255,0.4); }

        .lb-nav {
          position: absolute; top: 50%; transform: translateY(-50%);
          width: 48px; height: 48px; border-radius: 50%;
          border: 1px solid rgba(255,255,255,0.15);
          background: rgba(0,0,0,0.4);
          color: #fff; font-size: 28px;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: all 0.2s ease;
          z-index: 2;
          backdrop-filter: blur(8px);
        }
        .lb-nav:hover { background: rgba(0,209,255,0.25); border-color: rgba(0,209,255,0.5); }
        .lb-nav-prev { left: 16px; }
        .lb-nav-next { right: 16px; }

        @media (max-width: 768px) {
          .lb-image { max-width: 98vw; max-height: 85vh; border-radius: 4px; }
          .lb-topbar { padding: 12px 14px; }
          .lb-nav { width: 38px; height: 38px; font-size: 22px; }
          .lb-nav-prev { left: 8px; }
          .lb-nav-next { right: 8px; }
          .lb-title { font-size: 12px; }
        }
      `}</style>
    </>
  );
}
