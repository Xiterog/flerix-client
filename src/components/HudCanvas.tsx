import { useEffect, useRef, useState } from 'react';
import type { HudElementId, HudElementState } from '../core/types';

const SNAP = 2.4;

/** The drag-and-drop HUD stage. Elements are positioned in percent of the frame. */
export function HudCanvas({
  elements,
  selectedId,
  onSelect,
  onChange,
}: {
  elements: HudElementState[];
  selectedId: HudElementId | null;
  onSelect: (id: HudElementId) => void;
  onChange: (id: HudElementId, patch: Partial<HudElementState>) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: HudElementId | null;
    offsetX: number;
    offsetY: number;
    guideX: number | null;
    guideY: number | null;
  }>({ id: null, offsetX: 0, offsetY: 0, guideX: null, guideY: null });
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const [keys, setKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    const pressed = new Set<string>();
    const onDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const code = event.code;
      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft'].includes(
          code,
        )
      ) {
        pressed.add(code);
        setKeys(new Set(pressed));
        if (code === 'Space') event.preventDefault();
      }
    };
    const onUp = (event: KeyboardEvent) => {
      pressed.delete(event.code);
      setKeys(new Set(pressed));
    };
    const onBlur = () => {
      pressed.clear();
      setKeys(new Set());
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const toPercent = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return { x: 50, y: 50 };
    const rect = stage.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 100,
      y: ((clientY - rect.top) / rect.height) * 100,
    };
  };

  const startDrag = (event: React.PointerEvent<HTMLDivElement>, element: HudElementState) => {
    event.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    stage.setPointerCapture(event.pointerId);
    const point = toPercent(event.clientX, event.clientY);
    drag.current = {
      id: element.id,
      offsetX: point.x - element.x,
      offsetY: point.y - element.y,
      guideX: null,
      guideY: null,
    };
    onSelect(element.id);
  };

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state.id) return;
    const point = toPercent(event.clientX, event.clientY);
    let x = clampPercent(point.x - state.offsetX);
    let y = clampPercent(point.y - state.offsetY);

    let guideX: number | null = null;
    let guideY: number | null = null;

    if (Math.abs(x - 50) < SNAP) {
      x = 50;
      guideX = 50;
    }
    if (Math.abs(y - 50) < SNAP) {
      y = 50;
      guideY = 50;
    }
    for (const line of [4, 96]) {
      if (Math.abs(x - line) < SNAP) {
        x = line;
        guideX = line;
      }
      if (Math.abs(y - line) < SNAP) {
        y = line;
        guideY = line;
      }
    }

    setGuides({ x: guideX, y: guideY });
    onChange(state.id, { x: round(x), y: round(y) });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current.id) return;
    drag.current.id = null;
    setGuides({ x: null, y: null });
    const stage = stageRef.current;
    if (stage?.hasPointerCapture(event.pointerId)) {
      stage.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      className="hud-stage"
      ref={stageRef}
      onPointerMove={move}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onSelect(null as unknown as HudElementId);
      }}
      role="application"
      aria-label="HUD layout stage"
    >
      <div className="hud-backdrop" />
      <div className="hud-horizon" />

      {guides.x !== null ? (
        <div className="hud-guide v" style={{ left: `${guides.x}%` }} />
      ) : null}
      {guides.y !== null ? (
        <div className="hud-guide h" style={{ top: `${guides.y}%` }} />
      ) : null}

      {elements
        .filter((element) => element.enabled)
        .map((element) => (
          <div
            key={element.id}
            className={`hud-element${selectedId === element.id ? ' sel' : ''}`}
            style={{
              left: `${element.x}%`,
              top: `${element.y}%`,
              translate: '-50% -50%',
              transform: `scale(${element.scale})`,
            }}
            onPointerDown={(event) => startDrag(event, element)}
          >
            <HudElementPreview element={element} keys={keys} />
            <span className="gr" aria-hidden="true" />
          </div>
        ))}

      <div
        style={{
          position: 'absolute',
          left: 10,
          top: 8,
          fontFamily: 'var(--font-mono)',
          fontSize: 8.5,
          letterSpacing: '0.16em',
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.26)',
          pointerEvents: 'none',
        }}
      >
        Layout preview · 0 game data
      </div>
    </div>
  );
}

function clampPercent(value: number): number {
  return Math.max(2, Math.min(98, value));
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function HudElementPreview({
  element,
  keys,
}: {
  element: HudElementState;
  keys: Set<string>;
}) {
  const color = element.color;
  const style = { color, textShadow: '0 1px 2px rgba(0,0,0,0.85)' };

  switch (element.id) {
    case 'keystrokes':
      return (
        <div style={{ display: 'grid', gap: 3, gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {(
            [
              [null, 'W', null],
              ['A', 'S', 'D'],
            ] as Array<Array<string | null>>
          ).flatMap((row, rowIndex) =>
            row.map((key, index) => {
              if (!key) return <span key={`${rowIndex}-${index}`} />;
              const active = keys.has(`Key${key}`);
              return (
                <span
                  key={`${rowIndex}-${index}`}
                  className="hud-keystroke"
                  style={{
                    background: active ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.42)',
                    color: active ? '#111' : color,
                    border: `1px solid ${active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.16)'}`,
                    minWidth: 18,
                  }}
                >
                  {key}
                </span>
              );
            }),
          )}
          <span
            className="hud-keystroke"
            style={{
              gridColumn: 'span 2',
              background: keys.has('Space') ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.42)',
              color: keys.has('Space') ? '#111' : color,
              border: '1px solid rgba(255,255,255,0.16)',
            }}
          >
            SPACE
          </span>
          <span
            className="hud-keystroke"
            style={{
              background: keys.has('ShiftLeft') ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.42)',
              color: keys.has('ShiftLeft') ? '#111' : color,
              border: '1px solid rgba(255,255,255,0.16)',
            }}
          >
            SHIFT
          </span>
        </div>
      );

    case 'cps':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, ...style }}>
          CPS <span style={{ opacity: 0.65 }}>—</span>
        </div>
      );

    case 'fps':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, ...style }}>
          FPS <span style={{ opacity: 0.65 }}>—</span>
        </div>
      );

    case 'ping':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, ...style }}>
          PING <span style={{ opacity: 0.65 }}>— ms</span>
        </div>
      );

    case 'armor':
      return (
        <div style={{ display: 'flex', gap: 3 }}>
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              style={{
                width: 24,
                padding: 2,
                borderRadius: 3,
                background: 'rgba(0,0,0,0.45)',
                border: '1px solid rgba(255,255,255,0.16)',
              }}
            >
              <div
                style={{
                  height: 14,
                  borderRadius: 2,
                  background: 'rgba(255,255,255,0.08)',
                  marginBottom: 2,
                }}
              />
              <div className="hud-bar">
                <i style={{ background: color }} />
              </div>
            </div>
          ))}
        </div>
      );

    case 'potions':
      return (
        <ul className="hud-list" style={{ ...style }}>
          <li>Speed · —</li>
          <li>Fire res · —</li>
        </ul>
      );

    case 'coords':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, ...style }}>
          X — Y — Z — · overworld
        </div>
      );

    case 'direction':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, ...style }}>
          facing — · axis —
        </div>
      );

    case 'combo':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, ...style }}>
          COMBO <span style={{ opacity: 0.65 }}>0</span>
        </div>
      );

    case 'reach':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, ...style }}>
          REACH <span style={{ opacity: 0.65 }}>—</span>
        </div>
      );

    case 'crosshair':
      return (
        <div style={{ width: 14, height: 14, position: 'relative' }}>
          <span
            style={{
              position: 'absolute',
              left: 6,
              top: 0,
              width: 2,
              height: 14,
              background: color,
              opacity: 0.85,
            }}
          />
          <span
            style={{
              position: 'absolute',
              top: 6,
              left: 0,
              height: 2,
              width: 14,
              background: color,
              opacity: 0.85,
            }}
          />
        </div>
      );

    case 'blockOverlay':
      return (
        <div
          style={{
            width: 30,
            height: 30,
            border: `1px solid ${color}`,
            opacity: 0.75,
            borderRadius: 2,
            transform: 'skewY(-6deg)',
          }}
        />
      );

    case 'sprint':
      return (
        <div
          className="hud-keystroke"
          style={{
            background: 'rgba(0,0,0,0.42)',
            border: '1px solid rgba(255,255,255,0.16)',
            padding: '2px 7px',
            ...style,
          }}
        >
          SPRINTING
        </div>
      );

    case 'sneak':
      return (
        <div
          className="hud-keystroke"
          style={{
            background: 'rgba(0,0,0,0.42)',
            border: '1px solid rgba(255,255,255,0.16)',
            padding: '2px 7px',
            ...style,
          }}
        >
          SNEAKING
        </div>
      );

    case 'perspective':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, ...style }}>
          3RD PERSON
        </div>
      );

    case 'zoom':
      return (
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, ...style }}>
          ZOOM 4.0×
        </div>
      );

    default:
      return null;
  }
}
