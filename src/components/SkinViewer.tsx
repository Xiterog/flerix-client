import { useEffect, useRef, useState } from 'react';
import { buildScene } from '../core/skin3d';
import type { CapeScene, SceneFace } from '../core/skin3d';

/**
 * Software-rendered 3D character. The skin texture is drawn face by face with
 * an affine transform per quad, depth sorted back to front.
 */
export function SkinViewer({
  skinUrl,
  model = 'classic',
  interactive = true,
  autoRotate = true,
  idleSwing = true,
  initialYaw = 22,
  initialPitch = 4,
  className = '',
  label,
  cape = null,
}: {
  skinUrl: string | null;
  model?: 'classic' | 'slim';
  interactive?: boolean;
  autoRotate?: boolean;
  idleSwing?: boolean;
  initialYaw?: number;
  initialPitch?: number;
  className?: string;
  label?: string;
  /** Shows a cape on the preview model: a flat tint or a custom cape image. */
  cape?: { color?: string; imageUrl?: string } | null;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState(false);

  const state = useRef({
    yaw: initialYaw,
    pitch: initialPitch,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastInteraction: 0,
    image: null as HTMLImageElement | null,
    loadedUrl: '',
    capeImage: null as HTMLImageElement | null,
    loadedCapeUrl: '',
  });

  useEffect(() => {
    state.current.yaw = initialYaw;
    state.current.pitch = initialPitch;
  }, [initialYaw, initialPitch]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let frame = 0;
    let running = true;
    const started = performance.now();

    const render = (now: number) => {
      if (!running) return;
      const stage = stageRef.current;
      if (!stage) {
        frame = requestAnimationFrame(render);
        return;
      }

      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const cssWidth = stage.clientWidth;
      const cssHeight = stage.clientHeight;

      if (cssWidth === 0 || cssHeight === 0) {
        frame = requestAnimationFrame(render);
        return;
      }

      const pixelWidth = Math.round(cssWidth * dpr);
      const pixelHeight = Math.round(cssHeight * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      const current = state.current;
      const seconds = (now - started) / 1000;

      if (!current.dragging && autoRotate && now - current.lastInteraction > 2200) {
        current.yaw += 0.16;
      }

      const swing = idleSwing ? Math.sin(seconds * 1.5) * 2.6 : 0;
      const bob = idleSwing ? Math.sin(seconds * 1.5) * 0.16 : 0;
      const unit = (Math.min(cssWidth, cssHeight) * 1.65) / 74;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // soft floor glow under the feet
      const feetY = cssHeight / 2 + 16 * unit + bob * unit;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.translate(cssWidth / 2, feetY);
      ctx.scale(1, 0.26);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.min(cssWidth, cssHeight) * 0.34);
      glow.addColorStop(0, 'rgba(242, 230, 201, 0.5)');
      glow.addColorStop(0.5, 'rgba(58, 88, 146, 0.16)');
      glow.addColorStop(1, 'rgba(6, 5, 10, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(cssWidth, cssHeight) * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const image = current.image;
      if (image) {
        const capeScene: CapeScene | null = cape
          ? current.capeImage
            ? {
                mode: 'image',
                width: current.capeImage.naturalWidth || 64,
                height: current.capeImage.naturalHeight || 32,
              }
            : { mode: 'flat', color: cape.color ?? '#8a5cd6' }
          : null;
        const scene = buildScene({
          yaw: current.yaw,
          pitch: current.pitch,
          swing,
          model,
          width: cssWidth,
          height: cssHeight,
          cape: capeScene,
          wave: Math.sin(seconds * 1.6) * 0.6,
        });

        for (const face of scene) {
          const faceImage = face.partId === 'cape' ? current.capeImage : image;
          if (face.uv && !faceImage) continue;
          drawFace(ctx, faceImage, face, dpr, bob * unit);
        }
      }

      frame = requestAnimationFrame(render);
    };

    frame = requestAnimationFrame(render);

    return () => {
      running = false;
      cancelAnimationFrame(frame);
    };
  }, [autoRotate, idleSwing, model, cape?.color, cape?.imageUrl]);

  useEffect(() => {
    if (!skinUrl) {
      state.current.image = null;
      state.current.loadedUrl = '';
      setLoaded(false);
      return;
    }
    if (state.current.loadedUrl === skinUrl) return;

    let cancelled = false;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (cancelled) return;
      state.current.image = image;
      state.current.loadedUrl = skinUrl;
      setLoaded(true);
    };
    image.onerror = () => {
      if (cancelled) return;
      state.current.image = null;
      setLoaded(false);
    };
    image.src = skinUrl;

    return () => {
      cancelled = true;
    };
  }, [skinUrl]);

  useEffect(() => {
    const url = cape?.imageUrl;
    if (!url) {
      state.current.capeImage = null;
      state.current.loadedCapeUrl = '';
      return;
    }
    if (state.current.loadedCapeUrl === url) return;
    let cancelled = false;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (cancelled) return;
      state.current.capeImage = image;
      state.current.loadedCapeUrl = url;
    };
    image.onerror = () => {
      if (cancelled) return;
      state.current.capeImage = null;
      state.current.loadedCapeUrl = '';
    };
    image.src = url;
    return () => {
      cancelled = true;
    };
  }, [cape?.imageUrl]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    state.current.dragging = true;
    state.current.lastX = event.clientX;
    state.current.lastY = event.clientY;
    state.current.lastInteraction = performance.now();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !state.current.dragging) return;
    const dx = event.clientX - state.current.lastX;
    const dy = event.clientY - state.current.lastY;
    state.current.lastX = event.clientX;
    state.current.lastY = event.clientY;
    state.current.yaw += dx * 0.55;
    state.current.pitch = Math.max(-26, Math.min(26, state.current.pitch + dy * 0.32));
    state.current.lastInteraction = performance.now();
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!state.current.dragging) return;
    state.current.dragging = false;
    state.current.lastInteraction = performance.now();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      ref={stageRef}
      className={`skin-stage ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      role="img"
      aria-label={label ?? 'Rotating 3D character preview'}
    >
      <div className="skin-floor" />
      <canvas ref={canvasRef} />
      {!loaded ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            fontFamily: 'var(--font-mono)',
            fontSize: 9,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--faint)',
          }}
        >
          no skin texture
        </div>
      ) : null}
      {label ? <div className="stage-badge">{label}</div> : null}
    </div>
  );
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  face: SceneFace,
  dpr: number,
  offsetY: number,
): void {
  const [tl, tr, br, bl] = face.quad;
  const uv = face.uv;
  if (!uv) {
    // Flat-colour geometry such as the tinted FLX cape.
    ctx.setTransform(dpr, 0, 0, dpr, 0, offsetY * dpr);
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fillStyle = face.color ?? '#8a5cd6';
    ctx.fill();
    if (face.shade > 0.001) {
      ctx.fillStyle = `rgba(4, 3, 8, ${face.shade})`;
      ctx.fill();
    }
    return;
  }
  if (!image) return;
  const { x: sx, y: sy, w: sw, h: sh } = uv;
  if (sw <= 0 || sh <= 0) return;

  const a = (tr.x - tl.x) / sw;
  const b = (tr.y - tl.y) / sw;
  const c = (bl.x - tl.x) / sh;
  const d = (bl.y - tl.y) / sh;
  const e = tl.x - a * sx - c * sy;
  const f = tl.y - b * sx - d * sy;

  // Edge-on quads have no area to fill.
  const area = Math.abs(a * d - b * c) * sw * sh;
  if (area < 0.05) return;

  ctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, (f + offsetY) * dpr);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, sx, sy, sw, sh, sx, sy, sw, sh);

  if (face.shade > 0.001) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, offsetY * dpr);
    ctx.beginPath();
    ctx.moveTo(face.quad[0].x, face.quad[0].y);
    for (let i = 1; i < face.quad.length; i += 1) {
      ctx.lineTo(face.quad[i].x, face.quad[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(4, 3, 8, ${face.shade})`;
    ctx.fill();
  }
}

/** A flat 8x8 head render for account rows. */
export function SkinHead({
  skinUrl,
  size = 30,
  alt = '',
}: {
  skinUrl: string | null;
  size?: number;
  alt?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    if (!skinUrl) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      ctx.drawImage(image, 8, 8, 8, 8, 0, 0, size, size);
      ctx.drawImage(image, 40, 8, 8, 8, 0, 0, size, size);
    };
    image.src = skinUrl;
    return () => {
      cancelled = true;
    };
  }, [skinUrl, size]);

  return <canvas ref={ref} style={{ width: size, height: size }} role="img" aria-label={alt} />;
}
