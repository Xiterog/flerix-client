import { SKIN_BOXES, uvRects } from './skins';
import type { SkinFace, UvBox, UvRect } from './skins';

/** Geometry and projection for the software-rendered character preview. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Point2 {
  x: number;
  y: number;
}

export type SkinPartId = 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';

export interface SkinPart {
  id: SkinPartId;
  box: UvBox;
  overlay: UvBox | null;
  min: Vec3;
  size: Vec3;
  pivot: Vec3 | null;
  limb: 'arm' | 'leg' | null;
}

export const FACE_ORDER: SkinFace[] = ['front', 'back', 'right', 'left', 'top', 'bottom'];

/** Model units: 1 = one skin pixel. Feet sit at y = 32, head top at y = 0. */
export function buildRig(model: 'classic' | 'slim'): SkinPart[] {
  const armWidth = model === 'slim' ? 3 : 4;

  return [
    {
      id: 'head',
      box: SKIN_BOXES.head,
      overlay: SKIN_BOXES.headOverlay,
      min: { x: -4, y: 0, z: -4 },
      size: { x: 8, y: 8, z: 8 },
      pivot: null,
      limb: null,
    },
    {
      id: 'body',
      box: SKIN_BOXES.body,
      overlay: SKIN_BOXES.bodyOverlay,
      min: { x: -4, y: 8, z: -2 },
      size: { x: 8, y: 12, z: 4 },
      pivot: null,
      limb: null,
    },
    {
      id: 'rightArm',
      box: SKIN_BOXES.rightArm,
      overlay: SKIN_BOXES.rightArmOverlay,
      min: { x: -4 - armWidth, y: 8, z: -2 },
      size: { x: armWidth, y: 12, z: 4 },
      pivot: { x: -4 - armWidth / 2, y: 8, z: 0 },
      limb: 'arm',
    },
    {
      id: 'leftArm',
      box: SKIN_BOXES.leftArm,
      overlay: SKIN_BOXES.leftArmOverlay,
      min: { x: 4, y: 8, z: -2 },
      size: { x: armWidth, y: 12, z: 4 },
      pivot: { x: 4 + armWidth / 2, y: 8, z: 0 },
      limb: 'arm',
    },
    {
      id: 'rightLeg',
      box: SKIN_BOXES.rightLeg,
      overlay: SKIN_BOXES.rightLegOverlay,
      min: { x: -4, y: 20, z: -2 },
      size: { x: 4, y: 12, z: 4 },
      pivot: { x: -2, y: 20, z: 0 },
      limb: 'leg',
    },
    {
      id: 'leftLeg',
      box: SKIN_BOXES.leftLeg,
      overlay: SKIN_BOXES.leftLegOverlay,
      min: { x: 0, y: 20, z: -2 },
      size: { x: 4, y: 12, z: 4 },
      pivot: { x: 2, y: 20, z: 0 },
      limb: 'leg',
    },
  ];
}

/** Quad corners in reading order: top-left, top-right, bottom-right, bottom-left. */
export function faceVertices(min: Vec3, size: Vec3, face: SkinFace): Vec3[] {
  const { x: x0, y: y0, z: z0 } = min;
  const x1 = x0 + size.x;
  const y1 = y0 + size.y;
  const z1 = z0 + size.z;

  switch (face) {
    case 'front':
      return [
        { x: x0, y: y0, z: z0 },
        { x: x1, y: y0, z: z0 },
        { x: x1, y: y1, z: z0 },
        { x: x0, y: y1, z: z0 },
      ];
    case 'back':
      return [
        { x: x1, y: y0, z: z1 },
        { x: x0, y: y0, z: z1 },
        { x: x0, y: y1, z: z1 },
        { x: x1, y: y1, z: z1 },
      ];
    case 'right':
      return [
        { x: x0, y: y0, z: z1 },
        { x: x0, y: y0, z: z0 },
        { x: x0, y: y1, z: z0 },
        { x: x0, y: y1, z: z1 },
      ];
    case 'left':
      return [
        { x: x1, y: y0, z: z0 },
        { x: x1, y: y0, z: z1 },
        { x: x1, y: y1, z: z1 },
        { x: x1, y: y1, z: z0 },
      ];
    case 'top':
      return [
        { x: x0, y: y0, z: z0 },
        { x: x1, y: y0, z: z0 },
        { x: x1, y: y0, z: z1 },
        { x: x0, y: y0, z: z1 },
      ];
    case 'bottom':
      return [
        { x: x0, y: y1, z: z1 },
        { x: x1, y: y1, z: z1 },
        { x: x1, y: y1, z: z0 },
        { x: x0, y: y1, z: z0 },
      ];
    default: {
      const exhaustive: never = face;
      throw new Error(`Unknown face ${String(exhaustive)}`);
    }
  }
}

/** Units of outward displacement for overlay layers, so they never z-fight. */
const OVERLAY_INFLATE = 0.42;

export function inflate(vertices: Vec3[], center: Vec3, amount: number): Vec3[] {
  return vertices.map((vertex) => {
    const dx = vertex.x - center.x;
    const dy = vertex.y - center.y;
    const dz = vertex.z - center.z;
    const length = Math.hypot(dx, dy, dz) || 1;
    return {
      x: vertex.x + (dx / length) * amount,
      y: vertex.y + (dy / length) * amount,
      z: vertex.z + (dz / length) * amount,
    };
  });
}

export function rotateAboutX(point: Vec3, pivot: Vec3, degrees: number): Vec3 {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const y = point.y - pivot.y;
  const z = point.z - pivot.z;
  return {
    x: point.x,
    y: pivot.y + y * cos - z * sin,
    z: pivot.z + y * sin + z * cos,
  };
}

/** Rotates the whole model around its vertical centre line, then tilts it. */
export function rotateModel(point: Vec3, yawDeg: number, pitchDeg: number, center: Vec3): Vec3 {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const x = point.x - center.x;
  const y = point.y - center.y;
  const z = point.z - center.z;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y1 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;

  return { x: x1, y: y1, z: z2 };
}

export interface Camera {
  focal: number;
  distance: number;
  centerX: number;
  centerY: number;
}

export function projectPoint(point: Vec3, camera: Camera): { x: number; y: number; depth: number } {
  // The camera sits on the negative z side, looking towards +z, so the model's
  // front face (its smallest z) is the closest one.
  const depth = Math.max(1, camera.distance + point.z);
  const factor = camera.focal / depth;
  return {
    x: camera.centerX + point.x * factor,
    y: camera.centerY + point.y * factor,
    depth,
  };
}

const SHADE: Record<SkinFace, number> = {
  front: 0,
  back: 0.26,
  left: 0.13,
  right: 0.2,
  top: 0.03,
  bottom: 0.36,
};

export interface SceneFace {
  partId: SkinPartId | 'cape';
  overlay: boolean;
  face: SkinFace;
  quad: Point2[];
  /** Null for flat-colour geometry such as the tinted FLX cape. */
  uv: UvRect | null;
  color?: string;
  depth: number;
  shade: number;
}

export type CapeScene =
  | { mode: 'flat'; color: string }
  | { mode: 'image'; width: number; height: number };

export interface SceneOptions {
  yaw: number;
  pitch: number;
  swing: number;
  model: 'classic' | 'slim';
  width: number;
  height: number;
  cape?: CapeScene | null;
  wave?: number;
}

/**
 * Builds every face of the character, back to front. The result is pure
 * geometry, which keeps the renderer itself small and testable.
 */
export function buildScene(options: SceneOptions): SceneFace[] {
  const { yaw, pitch, swing, model, width, height, cape, wave = 0 } = options;
  const center: Vec3 = { x: 0, y: 16, z: 0 };

  const focal = Math.min(width, height) * 1.65;
  const camera: Camera = {
    focal,
    distance: 74,
    centerX: width / 2,
    centerY: height / 2 - 0.5,
  };

  const faces: SceneFace[] = [];

  for (const part of buildRig(model)) {
    const boxCenter: Vec3 = {
      x: part.min.x + part.size.x / 2,
      y: part.min.y + part.size.y / 2,
      z: part.min.z + part.size.z / 2,
    };

    const baseUv = uvRects(part.box);
    const overlayUv = part.overlay ? uvRects(part.overlay) : null;

    const limbAngle =
      part.limb === 'arm' ? swing : part.limb === 'leg' ? -swing * 0.45 : 0;
    const pivot = part.pivot;

    const layers: Array<{ overlay: boolean; uv: Record<SkinFace, UvRect> }> = [
      { overlay: false, uv: baseUv },
    ];
    if (overlayUv) layers.push({ overlay: true, uv: overlayUv });

    for (const layer of layers) {
      for (const face of FACE_ORDER) {
        let vertices = faceVertices(part.min, part.size, face);

        if (layer.overlay) {
          vertices = inflate(vertices, boxCenter, OVERLAY_INFLATE);
        }
        if (pivot && limbAngle !== 0) {
          vertices = vertices.map((vertex) => rotateAboutX(vertex, pivot, limbAngle));
        }

        const projected = vertices.map((vertex) => {
          const rotated = rotateModel(vertex, yaw, pitch, center);
          return projectPoint(rotated, camera);
        });

        faces.push({
          partId: part.id,
          overlay: layer.overlay,
          face,
          quad: projected.map((point) => ({ x: point.x, y: point.y })),
          uv: layer.uv[face],
          depth: projected.reduce((total, point) => total + point.depth, 0) / projected.length,
          shade: SHADE[face] + (part.id.endsWith('Arm') ? 0.05 : 0),
        });
      }
    }
  }

  if (cape) {
    // A cape hangs from the shoulders down the back. The lower edge moves with
    // the walk cycle and a slow wave so the preview matches the game's motion.
    const topY = 8.8;
    const bottomY = 24.6;
    const topZ = 2.45;
    const bottomZ = topZ + Math.max(0, wave) * 0.55 + Math.abs(swing) * 0.045;
    const topHalf = 4.2;
    const bottomHalf = 4.6;
    const bottomShift = Math.sin(wave * 2.2) * 0.5;
    const vertices: Vec3[] = [
      { x: -topHalf, y: topY, z: topZ },
      { x: topHalf, y: topY, z: topZ },
      { x: bottomHalf + bottomShift, y: bottomY, z: bottomZ },
      { x: -bottomHalf + bottomShift, y: bottomY, z: bottomZ },
    ];
    const projected = vertices.map((vertex) => {
      const rotated = rotateModel(vertex, yaw, pitch, center);
      return projectPoint(rotated, camera);
    });
    faces.push({
      partId: 'cape',
      overlay: false,
      face: 'back',
      quad: projected.map((point) => ({ x: point.x, y: point.y })),
      uv:
        cape.mode === 'image'
          ? { x: 0, y: 0, w: cape.width, h: cape.height }
          : null,
      color: cape.mode === 'flat' ? cape.color : undefined,
      depth: projected.reduce((total, point) => total + point.depth, 0) / projected.length,
      shade: 0.08,
    });
  }

  // Painter's algorithm: farthest faces first.
  faces.sort((a, b) => b.depth - a.depth);
  return faces;
}

export function quadCentroid(quad: Point2[]): Point2 {
  return {
    x: quad.reduce((total, point) => total + point.x, 0) / quad.length,
    y: quad.reduce((total, point) => total + point.y, 0) / quad.length,
  };
}

export function quadArea(quad: Point2[]): number {
  let area = 0;
  for (let i = 0; i < quad.length; i += 1) {
    const current = quad[i];
    const next = quad[(i + 1) % quad.length];
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}
