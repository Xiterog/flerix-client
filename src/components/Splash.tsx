import { useEffect, useState } from 'react';
import { LogoMark } from './Logo';
import { isDesktop } from '../lib/bridge';
import { APP_VERSION } from '../core/version';

const STAGES = [
  { label: 'Client workspace', note: 'Local storage · settings' },
  { label: 'Version index', note: 'Minecraft manifests' },
  { label: 'Performance profiles', note: 'JVM presets · heap sizing' },
  { label: 'HUD layout', note: 'Client overlay · placements' },
  { label: 'Launch ready', note: 'Profile · launch command' },
] as const;

const pad = (value: number) => String(value).padStart(2, '0');

export function Splash({
  stage,
  progress,
  note,
  leaving,
}: {
  stage: number;
  progress: number;
  note?: string;
  leaving: boolean;
}) {
  const current = Math.max(0, Math.min(stage, STAGES.length - 1));
  const pct = Math.round(Math.max(0, Math.min(100, progress)));
  const step = current + 1;
  const total = STAGES.length;
  const entry = STAGES[current];
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => setElapsed((performance.now() - start) / 1000), 100);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className={`boot${leaving ? ' leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-hidden={leaving}
    >
      <div className="boot-frame" aria-hidden="true" />

      <header className="boot-bar">
        <span className="boot-cobrand">
          <LogoMark size={22} className="boot-mark" />
          <em>FLX</em>
        </span>
        <span className="boot-bar-code">CLIENT {APP_VERSION}</span>
        <span className="boot-bar-line" aria-hidden="true" />
        <span className="boot-bar-env">{isDesktop ? 'Windows host · x64' : 'Web build · preview'}</span>
      </header>

      <main className="boot-main">
        <section className="boot-hero">
          <div className="boot-eyebrow">
            <span>Minecraft: Java Edition</span>
            <span className="boot-eyebrow-line" aria-hidden="true" />
            <span>
              Boot {pad(step)} / {pad(total)}
            </span>
          </div>

          <h1 className="boot-word">
            FLX<span className="boot-period">.</span>
          </h1>
          <p className="boot-claim">Play better. Play faster.</p>

          <div className="boot-stage">
            <span className="boot-stage-no">{pad(step)}</span>
            <div className="boot-stage-copy">
              <span className="boot-stage-label">{entry.label}</span>
              <span className="boot-stage-note">{note ?? entry.note}</span>
            </div>
            <span className="boot-stage-pct">
              {pct}
              <small>%</small>
            </span>
          </div>

          <div className="boot-rail">
            <i style={{ width: `${Math.max(4, pct)}%` }} />
          </div>
        </section>

        <aside className="boot-side">
          <div className="boot-side-head">
            <span>Sequence</span>
            <span>
              {pad(step)} / {pad(total)}
            </span>
          </div>

          <ol className="boot-seq">
            {STAGES.map((item, index) => {
              const state = index < current ? 'done' : index === current ? 'active' : 'pending';
              return (
                <li key={item.label} className={state}>
                  <span className="seq-mark" aria-hidden="true" />
                  <span className="seq-label">{item.label}</span>
                  <span className="seq-state">
                    {state === 'done' ? 'OK' : state === 'active' ? 'RUN' : 'IDLE'}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="boot-side-foot">
            <span className="boot-clock">{elapsed.toFixed(1)} s</span>
            <span>Cold start</span>
          </div>
        </aside>
      </main>

      <footer className="boot-foot">
        <span className="boot-foot-item">
          Build <b>{APP_VERSION}</b>
        </span>
        <span className="boot-foot-item">{isDesktop ? 'Windows 10 / 11 · x64' : 'Web preview'}</span>
        <span className="boot-foot-spacer" />
        <span className="boot-foot-item">Not affiliated with Mojang</span>
      </footer>
    </div>
  );
}
