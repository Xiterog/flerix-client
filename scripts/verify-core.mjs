/**
 * Verification for the pure host and renderer logic that can run in Node:
 * zip extraction, skin atlas geometry, 3D projection and JVM planning.
 *
 * Run with: node scripts/verify-core.mjs
 */

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const root = process.cwd();
const temp = path.join(root, 'node_modules', '.flerix-check');
fs.mkdirSync(temp, { recursive: true });

/* ------------------------------ build ------------------------------ */

execFileSync(
  path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild'),
  [
    'electron/zip.ts',
    '--bundle',
    '--platform=node',
    '--format=cjs',
    '--outfile=node_modules/.flerix-check/zip.cjs',
  ],
  { stdio: 'inherit' },
);

execFileSync(
  path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild'),
  [
    'src/core/skin3d.ts',
    '--bundle',
    '--platform=node',
    '--format=cjs',
    '--outfile=node_modules/.flerix-check/skin3d.cjs',
  ],
  { stdio: 'inherit' },
);

execFileSync(
  path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild'),
  [
    'src/core/jvm.ts',
    '--bundle',
    '--platform=node',
    '--format=cjs',
    '--outfile=node_modules/.flerix-check/jvm.cjs',
  ],
  { stdio: 'inherit' },
);

const { extractZip } = require(path.join(temp, 'zip.cjs'));
const { buildScene, buildRig, faceVertices, rotateModel } = require(
  path.join(temp, 'skin3d.cjs'),
);
const { buildJvmPlan, normalizeRam } = require(path.join(temp, 'jvm.cjs'));

let failures = 0;
const check = (name, condition, detail = '') => {
  if (condition) {
    console.log(`  ok    ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/* --------------------------- zip extraction ------------------------ */

function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const [name, content] of entries) {
    const nameBuffer = Buffer.from(name, 'utf8');
    const raw = Buffer.from(content);
    const compressed = zlib.deflateRawSync(raw);
    const crc = zlib.crc32 ? zlib.crc32(raw) : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    locals.push(local, nameBuffer, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc >>> 0, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuffer);

    offset += local.length + nameBuffer.length + compressed.length;
  }

  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, centralBuffer, end]);
}

const dllContent = Buffer.from('FLERIX-NATIVE-TEST-'.repeat(40));
const archive = makeZip([
  ['META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\n'],
  ['lwjgl.dll', dllContent],
  ['org/lwjgl/notes.txt', 'ignore me'],
]);

const nativesDir = path.join(temp, 'natives');
fs.rmSync(nativesDir, { recursive: true, force: true });
const written = await extractZip(archive, nativesDir, {
  suffixes: ['.dll'],
  excludePrefixes: ['META-INF'],
});

console.log('\nzip extraction');
check('extracted exactly one dll', written.length === 1, written.map((p) => path.basename(p)).join(', '));
const dllPath = path.join(nativesDir, 'lwjgl.dll');
check('dll bytes match the original', fs.existsSync(dllPath) && Buffer.compare(fs.readFileSync(dllPath), dllContent) === 0);
check('non-dll entries skipped', !fs.existsSync(path.join(nativesDir, 'org')), 'org/ not written');

/* --------------------------- atlas geometry ----------------------- */

console.log('\nskin atlas');
const rig = buildRig('classic');
check('six body parts', rig.length === 6);
const head = rig.find((part) => part.id === 'head');
const headFront = faceVertices(head.min, head.size, 'front');
check(
  'head front quad spans 8x8 pixels',
  headFront[0].x === -4 && headFront[1].x === 4 && headFront[0].y === 0 && headFront[2].y === 8,
  JSON.stringify(headFront[0]),
);
const slim = buildRig('slim').find((part) => part.id === 'rightArm');
check('slim arms are 3 pixels wide', slim.size.x === 3, `${slim.size.x}px`);

/* ----------------------------- projection ------------------------- */

console.log('\n3d projection');
const frame = { yaw: 0, pitch: 0, swing: 0, model: 'classic', width: 800, height: 600 };
const front = buildScene(frame);
check('72 faces drawn with overlays', front.length === 72, `${front.length}`);

const headFaces = front.filter((face) => face.partId === 'head' && !face.overlay);
const headFrontFace = headFaces.find((face) => face.face === 'front');
const headBackFace = headFaces.find((face) => face.face === 'back');
check(
  'front of the head is nearer than the back at yaw 0',
  headFrontFace.depth < headBackFace.depth,
  `${headFrontFace.depth.toFixed(1)} < ${headBackFace.depth.toFixed(1)}`,
);

const topY = Math.min(...front.map((face) => Math.min(...face.quad.map((p) => p.y))));
const bottomY = Math.max(...front.map((face) => Math.max(...face.quad.map((p) => p.y))));
check('model is vertically upright and inside the frame', bottomY - topY > 200 && bottomY <= 600, `${topY.toFixed(1)}..${bottomY.toFixed(1)}`);

const behind = buildScene({ ...frame, yaw: 180 });
const backFaces = behind.filter((face) => face.partId === 'head' && !face.overlay);
const backBehind = backFaces.find((face) => face.face === 'back');
const frontBehind = backFaces.find((face) => face.face === 'front');
check(
  'back of the head is nearer after a half turn',
  backBehind.depth < frontBehind.depth,
  `${backBehind.depth.toFixed(1)} < ${frontBehind.depth.toFixed(1)}`,
);

const sorted = front.every((face, index) => index === 0 || front[index - 1].depth >= face.depth);
check('faces are sorted farthest first', sorted);

const rotated = rotateModel({ x: 0, y: -16, z: 0 }, 0, 20, { x: 0, y: 16, z: 0 });
check('pitch tilts the head away from the camera', rotated.z < -1, `z=${rotated.z.toFixed(2)}`);

const stage = buildScene({ ...frame, width: 480, height: 480 });
const inside = stage.every((face) =>
  face.quad.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
);
check('all projected coordinates are finite', inside);

/* ------------------------------- JVM ------------------------------ */

console.log('\njvm planning');
const aikar = buildJvmPlan({ ramMb: 4096, preset: 'aikar', customFlags: '' });
check('max heap follows the request', aikar.flags.includes('-Xmx4096M'), aikar.flags[1]);
check('initial heap is half of max', aikar.flags.includes('-Xms2048M'), aikar.flags[0]);
check('G1 is selected', aikar.flags.includes('-XX:+UseG1GC'));
check('aikar pause target present', aikar.flags.includes('-XX:MaxGCPauseMillis=200'));

const pvp = buildJvmPlan({ ramMb: 8192, preset: 'pvp', customFlags: '' });
check('pvp preset uses a 30 ms pause target', pvp.flags.includes('-XX:MaxGCPauseMillis=30'));
check('pvp preset uses a larger young generation', pvp.flags.includes('-XX:G1NewSizePercent=40'));

const custom = buildJvmPlan({
  ramMb: 6144,
  preset: 'custom',
  customFlags: '-XX:+UseZGC -XX:+ZGenerational',
});
check('custom flags pass through', custom.flags.includes('-XX:+UseZGC') && custom.flags.includes('-XX:+ZGenerational'));
check('custom preset does not inject G1 flags', !custom.flags.includes('-XX:+UseG1GC'));

check('heap is rounded to 256 MB steps', normalizeRam(3000) === 3072, `${normalizeRam(3000)}`);
check('heap never drops below 512 MB', normalizeRam(128) === 512, `${normalizeRam(128)}`);

console.log(failures === 0 ? '\nAll core checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
