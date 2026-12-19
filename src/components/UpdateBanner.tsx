import { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { checkForUpdates, installUpdate, isDesktop, onUpdateStatus, type UpdateStatus } from '../lib/bridge';

export function UpdateBanner() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isDesktop) return;
    const off = onUpdateStatus((next) => {
      setStatus(next);
      if (next.state === 'available' || next.state === 'downloaded' || next.state === 'error') {
        setDismissed(false);
      }
    });
    return off;
  }, []);

  if (!isDesktop || dismissed || !status) return null;

  if (status.state === 'available' || status.state === 'downloading') {
    return (
      <div
        className="update-banner"
        style={{
          position: 'fixed',
          bottom: 18,
          right: 18,
          zIndex: 60,
          padding: '10px 14px',
          borderRadius: 12,
          border: '1px solid var(--line-strong)',
          background: 'var(--panel)',
          boxShadow: 'var(--shadow-2)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 13,
        }}
      >
        <Download size={15} />
        <span>
          {status.state === 'downloading'
            ? `Downloading update${status.percent ? ` · ${status.percent}%` : '…'}`
            : `Update ${status.version ?? ''} available`}
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Dismiss"
          onClick={() => setDismissed(true)}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  if (status.state === 'downloaded') {
    return (
      <div
        className="update-banner"
        style={{
          position: 'fixed',
          bottom: 18,
          right: 18,
          zIndex: 60,
          padding: '10px 14px',
          borderRadius: 12,
          border: '1px solid var(--line-strong)',
          background: 'var(--panel)',
          boxShadow: 'var(--shadow-2)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 13,
        }}
      >
        <RefreshCw size={15} />
        <span>Update {status.version ?? ''} ready.</span>
        <button
          type="button"
          className="btn primary sm"
          onClick={() => void installUpdate()}
        >
          Restart to update
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Dismiss"
          onClick={() => setDismissed(true)}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  if (status.state === 'error') {
    return (
      <div
        className="update-banner"
        style={{
          position: 'fixed',
          bottom: 18,
          right: 18,
          zIndex: 60,
          padding: '10px 14px',
          borderRadius: 12,
          border: '1px solid var(--line-strong)',
          background: 'var(--panel)',
          boxShadow: 'var(--shadow-2)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 13,
        }}
      >
        <span>Update failed: {status.message}</span>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => void checkForUpdates()}
        >
          Retry
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Dismiss"
          onClick={() => setDismissed(true)}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  return null;
}