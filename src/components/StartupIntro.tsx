import { useEffect, useRef, useState } from 'react';
import { LogoMark } from './Logo';

type Phase = 'flare' | 'logo' | 'brand' | 'out';

/**
 * Startup animation shown when the launcher opens:
 * a light flare on black, then the FLX mark with its glow, then the brand name.
 */
export function StartupIntro({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>('flare');
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      const timer = window.setTimeout(() => doneRef.current(), 220);
      return () => window.clearTimeout(timer);
    }
    const timers = [
      window.setTimeout(() => setPhase('logo'), 700),
      window.setTimeout(() => setPhase('brand'), 1550),
      window.setTimeout(() => setPhase('out'), 2400),
      window.setTimeout(() => doneRef.current(), 3000),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <div className={`oc-intro phase-${phase}`} aria-hidden="true">
      <span className="oc-intro-flare" />
      <div className="oc-intro-lockup">
        <span className="oc-intro-logo">
          <LogoMark size={76} />
        </span>
        <span className="oc-intro-word">
          FLX <em>Client</em>
        </span>
      </div>
    </div>
  );
}
