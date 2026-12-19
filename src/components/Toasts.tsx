import { CircleAlert, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useApp } from '../state/app';

const ICONS = {
  info: Info,
  ok: CheckCircle2,
  warn: TriangleAlert,
  bad: CircleAlert,
} as const;

export function Toasts() {
  const { toasts, dismissToast } = useApp();

  if (!toasts.length) return null;

  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.tone];
        return (
          <div key={toast.id} className={`toast ${toast.tone}`}>
            <span className="t-icon">
              <Icon size={13} />
            </span>
            <div className="t-body">
              <strong>{toast.title}</strong>
              {toast.message ? <p>{toast.message}</p> : null}
            </div>
            <button
              type="button"
              className="t-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
