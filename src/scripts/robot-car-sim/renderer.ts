import {
  CAR_LENGTH,
  CAR_WIDTH,
  type CarTelemetry,
  type SimulationSnapshot,
  TRACK_ARC_RADIUS,
  TRACK_HALF_LANE,
  TRACK_STRAIGHT_LEN,
} from "./physics";

export interface ThemePalette {
  readonly bg: string;
  readonly grid: string;
  readonly trackFloor: string;
  readonly wallTop: string;
  readonly wallSide: string;
  readonly wallStroke: string;
  readonly centerline: string;
  readonly finishLine: string;
  readonly closedTop: string;
  readonly closedSide: string;
  readonly closedFront: string;
  readonly closedTrail: string;
  readonly openTop: string;
  readonly openSide: string;
  readonly openStroke: string;
  readonly openTrail: string;
  readonly wheelFill: string;
  readonly wheelStroke: string;
  readonly shadow: string;
  readonly crash: string;
  readonly inkPrimary: string;
  readonly inkSecondary: string;
}

const PALETTE_KEYS = [
  "bg",
  "grid",
  "trackFloor",
  "wallTop",
  "wallSide",
  "wallStroke",
  "centerline",
  "finishLine",
  "closedTop",
  "closedSide",
  "closedFront",
  "closedTrail",
  "openTop",
  "openSide",
  "openStroke",
  "openTrail",
  "wheelFill",
  "wheelStroke",
  "shadow",
  "crash",
  "inkPrimary",
  "inkSecondary",
] as const;

export function readThemePalette(container: HTMLElement): ThemePalette {
  const result: Record<string, string> = {};
  for (const key of PALETTE_KEYS) {
    const probe = container.querySelector<HTMLElement>(`[data-theme-token="${key}"]`);
    result[key] = probe ? getComputedStyle(probe).color : "currentColor";
  }
  return result as unknown as ThemePalette;
}

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
  readonly zc: number;
  readonly visible: boolean;
}

interface RenderPoly {
  readonly points: readonly ProjectedPoint[];
  readonly depth: number;
  readonly fill: string;
  readonly stroke: string | null;
  readonly lineWidth: number;
  readonly dashed?: boolean;
  readonly alpha: number;
}

interface Camera {
  readonly pos: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
  readonly focal: number;
  readonly cx: number;
  readonly cy: number;
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function createPerspectiveCamera(width: number, height: number): Camera {
  const target: Vec3 = { x: 3.15, y: -0.05, z: -0.05 };
  const distance = 7.3;
  const elevation = (35 * Math.PI) / 180;
  const azimuth = (-60 * Math.PI) / 180;
  const fovY = (40 * Math.PI) / 180;

  const cosEl = Math.cos(elevation);
  const pos: Vec3 = {
    x: target.x + distance * cosEl * Math.cos(azimuth),
    y: target.y + distance * cosEl * Math.sin(azimuth),
    z: target.z + distance * Math.sin(elevation),
  };

  const forward = normalize({
    x: target.x - pos.x,
    y: target.y - pos.y,
    z: target.z - pos.z,
  });
  const worldUp: Vec3 = { x: 0, y: 0, z: 1 };
  const right = normalize(cross(forward, worldUp));
  const up = cross(right, forward);

  // Use exact 40 deg vertical FOV on wide viewports; guard horizontal span on narrow viewports
  // so START, FINISH, and the full hairpin remain inside the frame with margin.
  const focalByHeight = height / 2 / Math.tan(fovY / 2);
  const focalByWidth = width / 2 / 0.62;
  const focal = Math.min(focalByHeight, focalByWidth);

  return {
    pos,
    right,
    up,
    forward,
    focal,
    cx: width / 2,
    cy: height / 2,
  };
}

function project3D(cam: Camera, p: Vec3): ProjectedPoint {
  const vx = p.x - cam.pos.x;
  const vy = p.y - cam.pos.y;
  const vz = p.z - cam.pos.z;
  const xc = vx * cam.right.x + vy * cam.right.y + vz * cam.right.z;
  const yc = vx * cam.up.x + vy * cam.up.y + vz * cam.up.z;
  const zc = vx * cam.forward.x + vy * cam.forward.y + vz * cam.forward.z;
  if (zc <= 0.15) {
    return { x: cam.cx, y: cam.cy, zc, visible: false };
  }
  return {
    x: cam.cx + (xc / zc) * cam.focal,
    y: cam.cy - (yc / zc) * cam.focal,
    zc,
    visible: true,
  };
}

function pushBoxFaces(
  polys: RenderPoly[],
  cam: Camera,
  cornersWorld: readonly [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3],
  colors: {
    readonly top: string;
    readonly side: string;
    readonly front: string;
    readonly stroke: string | null;
  },
  alpha: number,
  lineWidth: number,
  dashed = false,
): void {
  // Corner indices:
  // Bottom (z0): 0=(-,-), 1=(+,-), 2=(+,+), 3=(-,+)
  // Top    (z1): 4=(-,-), 5=(+,-), 6=(+,+), 7=(-,+)
  const faces: readonly {
    readonly idx: readonly [number, number, number, number];
    readonly fill: string;
    readonly isTop?: boolean;
  }[] = [
    { idx: [4, 5, 6, 7], fill: colors.top, isTop: true }, // +z top
    { idx: [1, 2, 6, 5], fill: colors.front }, // +x front
    { idx: [3, 0, 4, 7], fill: colors.side }, // -x rear
    { idx: [0, 1, 5, 4], fill: colors.side }, // -y right
    { idx: [2, 3, 7, 6], fill: colors.side }, // +y left
  ];

  for (const face of faces) {
    const p0 = cornersWorld[face.idx[0]];
    const p1 = cornersWorld[face.idx[1]];
    const p2 = cornersWorld[face.idx[2]];
    const p3 = cornersWorld[face.idx[3]];
    if (!p0 || !p1 || !p2 || !p3) continue;

    // Outward normal via (p1 - p0) x (p2 - p0)
    const e1: Vec3 = { x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z };
    const e2: Vec3 = { x: p2.x - p0.x, y: p2.y - p0.y, z: p2.z - p0.z };
    const normal = cross(e1, e2);
    const center: Vec3 = {
      x: (p0.x + p1.x + p2.x + p3.x) / 4,
      y: (p0.y + p1.y + p2.y + p3.y) / 4,
      z: (p0.z + p1.z + p2.z + p3.z) / 4,
    };
    const toCam: Vec3 = {
      x: cam.pos.x - center.x,
      y: cam.pos.y - center.y,
      z: cam.pos.z - center.z,
    };

    if (!face.isTop && dot(normal, toCam) <= 0) {
      continue;
    }

    const q0 = project3D(cam, p0);
    const q1 = project3D(cam, p1);
    const q2 = project3D(cam, p2);
    const q3 = project3D(cam, p3);
    if (!q0.visible || !q1.visible || !q2.visible || !q3.visible) continue;

    polys.push({
      points: [q0, q1, q2, q3],
      depth: (q0.zc + q1.zc + q2.zc + q3.zc) / 4,
      fill: face.fill,
      stroke: colors.stroke,
      lineWidth,
      dashed,
      alpha,
    });
  }
}

function makeOrientedBoxCorners(
  cx: number,
  cy: number,
  zMin: number,
  zMax: number,
  yaw: number,
  halfLen: number,
  halfWid: number,
): [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const pt = (lx: number, ly: number, z: number): Vec3 => ({
    x: cx + lx * c - ly * s,
    y: cy + lx * s + ly * c,
    z,
  });
  return [
    pt(-halfLen, -halfWid, zMin),
    pt(halfLen, -halfWid, zMin),
    pt(halfLen, halfWid, zMin),
    pt(-halfLen, halfWid, zMin),
    pt(-halfLen, -halfWid, zMax),
    pt(halfLen, -halfWid, zMax),
    pt(halfLen, halfWid, zMax),
    pt(-halfLen, halfWid, zMax),
  ];
}

function pushWallPrism(
  polys: RenderPoly[],
  cam: Camera,
  aIn: { x: number; y: number },
  bIn: { x: number; y: number },
  aOut: { x: number; y: number },
  bOut: { x: number; y: number },
  height: number,
  palette: ThemePalette,
): void {
  // Ensure bottom quad is CCW in XY so outward normals point cleanly away from box interior
  const area2 = (bIn.x - aIn.x) * (bOut.y - aIn.y) - (bIn.y - aIn.y) * (bOut.x - aIn.x);
  const corners: [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3] =
    area2 >= 0
      ? [
          { x: aIn.x, y: aIn.y, z: 0 },
          { x: bIn.x, y: bIn.y, z: 0 },
          { x: bOut.x, y: bOut.y, z: 0 },
          { x: aOut.x, y: aOut.y, z: 0 },
          { x: aIn.x, y: aIn.y, z: height },
          { x: bIn.x, y: bIn.y, z: height },
          { x: bOut.x, y: bOut.y, z: height },
          { x: aOut.x, y: aOut.y, z: height },
        ]
      : [
          { x: aIn.x, y: aIn.y, z: 0 },
          { x: aOut.x, y: aOut.y, z: 0 },
          { x: bOut.x, y: bOut.y, z: 0 },
          { x: bIn.x, y: bIn.y, z: 0 },
          { x: aIn.x, y: aIn.y, z: height },
          { x: aOut.x, y: aOut.y, z: height },
          { x: bOut.x, y: bOut.y, z: height },
          { x: bIn.x, y: bIn.y, z: height },
        ];

  pushBoxFaces(
    polys,
    cam,
    corners,
    {
      top: palette.wallTop,
      side: palette.wallSide,
      front: palette.wallSide,
      stroke: palette.wallStroke,
    },
    1,
    0.85,
  );
}

function buildWallPolys(polys: RenderPoly[], cam: Camera, palette: ThemePalette): void {
  const wallH = 0.05;
  const wallT = 0.045;
  const straightSegs = 12;
  const arcSegs = 18;
  const rOuter = TRACK_ARC_RADIUS + TRACK_HALF_LANE; // 1.5
  const rInner = TRACK_ARC_RADIUS - TRACK_HALF_LANE; // 0.5

  // Outer lower straight (y = -1.5 to -1.5 - wallT)
  for (let i = 0; i < straightSegs; i += 1) {
    const x0 = (i / straightSegs) * TRACK_STRAIGHT_LEN;
    const x1 = ((i + 1) / straightSegs) * TRACK_STRAIGHT_LEN;
    pushWallPrism(
      polys,
      cam,
      { x: x0, y: -rOuter },
      { x: x1, y: -rOuter },
      { x: x0, y: -rOuter - wallT },
      { x: x1, y: -rOuter - wallT },
      wallH,
      palette,
    );
    // Outer upper straight (y = +1.5 to +1.5 + wallT)
    pushWallPrism(
      polys,
      cam,
      { x: x0, y: rOuter },
      { x: x1, y: rOuter },
      { x: x0, y: rOuter + wallT },
      { x: x1, y: rOuter + wallT },
      wallH,
      palette,
    );
    // Inner lower wall (y = -0.5 to -0.5 + wallT)
    pushWallPrism(
      polys,
      cam,
      { x: x0, y: -rInner },
      { x: x1, y: -rInner },
      { x: x0, y: -rInner + wallT },
      { x: x1, y: -rInner + wallT },
      wallH,
      palette,
    );
    // Inner upper wall (y = +0.5 to +0.5 - wallT)
    pushWallPrism(
      polys,
      cam,
      { x: x0, y: rInner },
      { x: x1, y: rInner },
      { x: x0, y: rInner - wallT },
      { x: x1, y: rInner - wallT },
      wallH,
      palette,
    );
  }

  // Hairpin outer and inner semicircle walls
  for (let i = 0; i < arcSegs; i += 1) {
    const a0 = -Math.PI / 2 + (i / arcSegs) * Math.PI;
    const a1 = -Math.PI / 2 + ((i + 1) / arcSegs) * Math.PI;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    pushWallPrism(
      polys,
      cam,
      { x: TRACK_STRAIGHT_LEN + rOuter * c0, y: rOuter * s0 },
      { x: TRACK_STRAIGHT_LEN + rOuter * c1, y: rOuter * s1 },
      { x: TRACK_STRAIGHT_LEN + (rOuter + wallT) * c0, y: (rOuter + wallT) * s0 },
      { x: TRACK_STRAIGHT_LEN + (rOuter + wallT) * c1, y: (rOuter + wallT) * s1 },
      wallH,
      palette,
    );

    pushWallPrism(
      polys,
      cam,
      { x: TRACK_STRAIGHT_LEN + rInner * c0, y: rInner * s0 },
      { x: TRACK_STRAIGHT_LEN + rInner * c1, y: rInner * s1 },
      { x: TRACK_STRAIGHT_LEN + (rInner - wallT) * c0, y: (rInner - wallT) * s0 },
      { x: TRACK_STRAIGHT_LEN + (rInner - wallT) * c1, y: (rInner - wallT) * s1 },
      wallH,
      palette,
    );
  }
}

function buildCarPolys(
  polys: RenderPoly[],
  cam: Camera,
  car: CarTelemetry,
  ghost: boolean,
  palette: ThemePalette,
): void {
  const cosP = Math.cos(car.psi);
  const sinP = Math.sin(car.psi);
  const toWorldXY = (lx: number, ly: number): { x: number; y: number } => ({
    x: car.x + lx * cosP - ly * sinP,
    y: car.y + lx * sinP + ly * cosP,
  });

  const alpha = ghost ? 0.44 : 1;
  const bodyColors = ghost
    ? {
        top: palette.openTop,
        side: palette.openSide,
        front: palette.openTop,
        stroke: palette.openStroke,
      }
    : {
        top: palette.closedTop,
        side: palette.closedSide,
        front: palette.closedFront,
        stroke: palette.wallStroke,
      };

  // Lower chassis body (0.35 m x 0.185 m, wheels protrude to 0.25 m total width)
  const chassisCorners = makeOrientedBoxCorners(
    car.x,
    car.y,
    0.024,
    0.085,
    car.psi,
    CAR_LENGTH / 2,
    CAR_WIDTH * 0.37,
  );
  pushBoxFaces(polys, cam, chassisCorners, bodyColors, alpha, ghost ? 1.15 : 1.0, ghost);

  // Upper deck / electronics bay (gives clear forward orientation)
  const deckOffset = toWorldXY(-0.025, 0);
  const deckCorners = makeOrientedBoxCorners(
    deckOffset.x,
    deckOffset.y,
    0.085,
    0.125,
    car.psi,
    0.095,
    0.068,
  );
  pushBoxFaces(polys, cam, deckCorners, bodyColors, alpha, ghost ? 1.0 : 0.9, ghost);

  // 4 Wheels (65 mm diameter x 32 mm wide; front wheels steered by car.delta)
  const wheelDefs = [
    { lx: -0.12, ly: -0.109, steer: 0 },
    { lx: -0.12, ly: 0.109, steer: 0 },
    { lx: 0.12, ly: -0.109, steer: car.delta },
    { lx: 0.12, ly: 0.109, steer: car.delta },
  ] as const;

  const wheelColors = {
    top: palette.wheelFill,
    side: palette.wheelFill,
    front: palette.wheelFill,
    stroke: ghost ? palette.openStroke : palette.wheelStroke,
  };

  for (const w of wheelDefs) {
    const pos = toWorldXY(w.lx, w.ly);
    const wCorners = makeOrientedBoxCorners(
      pos.x,
      pos.y,
      0.002,
      0.067,
      car.psi + w.steer,
      0.0325,
      0.016,
    );
    pushBoxFaces(polys, cam, wCorners, wheelColors, ghost ? 0.42 : 0.96, 0.85, false);
  }
}

function drawProjectedShadow(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  car: CarTelemetry,
  ghost: boolean,
  palette: ThemePalette,
): void {
  const segs = 16;
  const rx = CAR_LENGTH * 0.56;
  const ry = CAR_WIDTH * 0.56;
  const cosP = Math.cos(car.psi);
  const sinP = Math.sin(car.psi);

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    const lx = rx * Math.cos(a);
    const ly = ry * Math.sin(a);
    const p = project3D(cam, {
      x: car.x + lx * cosP - ly * sinP,
      y: car.y + lx * sinP + ly * cosP,
      z: 0.002,
    });
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = palette.shadow;
  ctx.globalAlpha = ghost ? 0.4 : 0.85;
  ctx.fill();
  ctx.restore();
}

function drawTrackFloor3D(ctx: CanvasRenderingContext2D, cam: Camera, palette: ThemePalette): void {
  const rOuter = TRACK_ARC_RADIUS + TRACK_HALF_LANE;
  const rInner = TRACK_ARC_RADIUS - TRACK_HALF_LANE;

  // 1. Subtle floor drafting grid (0.5 m step)
  ctx.save();
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 0.8;
  for (let x = -0.5; x <= 7.01; x += 0.5) {
    const a = project3D(cam, { x, y: -2.0, z: 0 });
    const b = project3D(cam, { x, y: 2.0, z: 0 });
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let y = -2.0; y <= 2.01; y += 0.5) {
    const a = project3D(cam, { x: -0.5, y, z: 0 });
    const b = project3D(cam, { x: 7.0, y, z: 0 });
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  // 2. U-hairpin track floor strip
  const fillQuad3D = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): void => {
    const pa = project3D(cam, a);
    const pb = project3D(cam, b);
    const pc = project3D(cam, c);
    const pd = project3D(cam, d);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.lineTo(pc.x, pc.y);
    ctx.lineTo(pd.x, pd.y);
    ctx.closePath();
    ctx.fill();
  };

  ctx.save();
  ctx.fillStyle = palette.trackFloor;
  fillQuad3D(
    { x: 0, y: -rOuter, z: 0.001 },
    { x: TRACK_STRAIGHT_LEN, y: -rOuter, z: 0.001 },
    { x: TRACK_STRAIGHT_LEN, y: -rInner, z: 0.001 },
    { x: 0, y: -rInner, z: 0.001 },
  );
  fillQuad3D(
    { x: 0, y: rInner, z: 0.001 },
    { x: TRACK_STRAIGHT_LEN, y: rInner, z: 0.001 },
    { x: TRACK_STRAIGHT_LEN, y: rOuter, z: 0.001 },
    { x: 0, y: rOuter, z: 0.001 },
  );
  const arcSegs = 28;
  for (let i = 0; i < arcSegs; i += 1) {
    const a0 = -Math.PI / 2 + (i / arcSegs) * Math.PI;
    const a1 = -Math.PI / 2 + ((i + 1) / arcSegs) * Math.PI;
    fillQuad3D(
      { x: TRACK_STRAIGHT_LEN + rInner * Math.cos(a0), y: rInner * Math.sin(a0), z: 0.001 },
      { x: TRACK_STRAIGHT_LEN + rOuter * Math.cos(a0), y: rOuter * Math.sin(a0), z: 0.001 },
      { x: TRACK_STRAIGHT_LEN + rOuter * Math.cos(a1), y: rOuter * Math.sin(a1), z: 0.001 },
      { x: TRACK_STRAIGHT_LEN + rInner * Math.cos(a1), y: rInner * Math.sin(a1), z: 0.001 },
    );
  }
  ctx.restore();

  // 3. Dashed centerline (d = 0)
  ctx.save();
  ctx.strokeStyle = palette.centerline;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  const s0 = project3D(cam, { x: 0, y: -TRACK_ARC_RADIUS, z: 0.003 });
  ctx.moveTo(s0.x, s0.y);
  const s1 = project3D(cam, { x: TRACK_STRAIGHT_LEN, y: -TRACK_ARC_RADIUS, z: 0.003 });
  ctx.lineTo(s1.x, s1.y);
  for (let i = 1; i <= 24; i += 1) {
    const a = -Math.PI / 2 + (i / 24) * Math.PI;
    const p = project3D(cam, {
      x: TRACK_STRAIGHT_LEN + TRACK_ARC_RADIUS * Math.cos(a),
      y: TRACK_ARC_RADIUS * Math.sin(a),
      z: 0.003,
    });
    ctx.lineTo(p.x, p.y);
  }
  const sEnd = project3D(cam, { x: 0, y: TRACK_ARC_RADIUS, z: 0.003 });
  ctx.lineTo(sEnd.x, sEnd.y);
  ctx.stroke();
  ctx.restore();

  // 4. Start & Finish gate lines
  ctx.save();
  const startA = project3D(cam, { x: 0, y: -rOuter, z: 0.004 });
  const startB = project3D(cam, { x: 0, y: -rInner, z: 0.004 });
  ctx.strokeStyle = palette.inkSecondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(startA.x, startA.y);
  ctx.lineTo(startB.x, startB.y);
  ctx.stroke();

  const finA = project3D(cam, { x: 0, y: rInner, z: 0.004 });
  const finB = project3D(cam, { x: 0, y: rOuter, z: 0.004 });
  ctx.strokeStyle = palette.finishLine;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(finA.x, finA.y);
  ctx.lineTo(finB.x, finB.y);
  ctx.stroke();
  ctx.restore();
}

function drawTrail3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  car: CarTelemetry,
  color: string,
  dashed: boolean,
): void {
  if (car.trail.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = dashed ? 1.8 : 2.3;
  if (dashed) {
    ctx.setLineDash([5, 4]);
  }
  ctx.beginPath();
  for (let i = 0; i < car.trail.length; i += 1) {
    const pt = car.trail[i];
    if (!pt) continue;
    const p = project3D(cam, { x: pt.x, y: pt.y, z: 0.006 });
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawImpactMarker(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  crashS: number | null,
  canvasWidth: number,
  canvasHeight: number,
  palette: ThemePalette,
  preferLeft = false,
): void {
  const r = 8;
  ctx.save();
  ctx.strokeStyle = palette.crash;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(screenX - r, screenY - r);
  ctx.lineTo(screenX + r, screenY + r);
  ctx.moveTo(screenX + r, screenY - r);
  ctx.lineTo(screenX - r, screenY + r);
  ctx.stroke();

  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(screenX, screenY, r + 4, 0, Math.PI * 2);
  ctx.stroke();

  if (crashS !== null) {
    const label = `WALL @ s=${crashS.toFixed(2)}m`;
    ctx.font = '500 12px "IBM Plex Mono", ui-monospace, monospace';
    const padX = 7;
    const textWidth = ctx.measureText(label).width;
    const pillW = Math.ceil(textWidth + padX * 2);
    const pillH = 22;

    const rawX = preferLeft ? screenX - pillW - 14 : screenX + 14;
    const rawY = preferLeft ? screenY - pillH - 10 : screenY - pillH - 6;
    const pillX = Math.max(8, Math.min(canvasWidth - pillW - 8, rawX));
    const pillY = Math.max(8, Math.min(canvasHeight - pillH - 8, rawY));

    ctx.fillStyle = palette.bg;
    ctx.strokeStyle = palette.crash;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(pillX, pillY, pillW, pillH, 3);
    } else {
      ctx.rect(pillX, pillY, pillW, pillH);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.crash;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(label, pillX + padX, pillY + pillH / 2 + 0.5);
  }
  ctx.restore();
}

function renderPerspective3D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshot: SimulationSnapshot,
  palette: ThemePalette,
): void {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const cam = createPerspectiveCamera(width, height);
  drawTrackFloor3D(ctx, cam, palette);

  // Ground trails
  drawTrail3D(ctx, cam, snapshot.openLoop, palette.openTrail, true);
  drawTrail3D(ctx, cam, snapshot.closedLoop, palette.closedTrail, false);

  // Car ground shadows
  drawProjectedShadow(ctx, cam, snapshot.openLoop, true, palette);
  drawProjectedShadow(ctx, cam, snapshot.closedLoop, false, palette);

  // Collect all 3D polygons (walls + both cars) and painter's sort by mean z_c descending
  const polys: RenderPoly[] = [];
  buildWallPolys(polys, cam, palette);
  buildCarPolys(polys, cam, snapshot.openLoop, true, palette);
  buildCarPolys(polys, cam, snapshot.closedLoop, false, palette);
  polys.sort((a, b) => b.depth - a.depth);

  for (const poly of polys) {
    const p0 = poly.points[0];
    if (!p0) continue;
    ctx.save();
    ctx.globalAlpha = poly.alpha;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < poly.points.length; i += 1) {
      const p = poly.points[i];
      if (p) ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = poly.fill;
    ctx.fill();
    if (poly.stroke) {
      ctx.strokeStyle = poly.stroke;
      ctx.lineWidth = poly.lineWidth;
      if (poly.dashed) {
        ctx.setLineDash([4, 3]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Anchor labels outside the lanes so finished cars never overlap them (drawn before impact pills).
  ctx.save();
  ctx.font = '500 12px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = "center";

  ctx.fillStyle = palette.inkSecondary;
  ctx.textBaseline = "top";
  const startLabel = project3D(cam, { x: 0, y: -1.78, z: 0.02 });
  const startHalfW = ctx.measureText("START").width / 2;
  ctx.fillText(
    "START",
    Math.max(8 + startHalfW, Math.min(width - 8 - startHalfW, startLabel.x)),
    Math.min(height - 20, startLabel.y + 6),
  );

  ctx.fillStyle = palette.finishLine;
  ctx.textBaseline = "bottom";
  const finishLabel = project3D(cam, { x: 0, y: 1.78, z: 0.02 });
  const finishHalfW = ctx.measureText("FINISH").width / 2;
  ctx.fillText(
    "FINISH",
    Math.max(8 + finishHalfW, Math.min(width - 8 - finishHalfW, finishLabel.x)),
    Math.max(20, finishLabel.y - 4),
  );

  ctx.fillStyle = palette.inkSecondary;
  ctx.textBaseline = "middle";
  const apexLabel = project3D(cam, { x: 4.55, y: 0, z: 0.06 });
  ctx.fillText("R = 1.0 m", apexLabel.x, apexLabel.y);
  ctx.restore();

  // Impact X markers (drawn last so opaque pills always sit on top of labels and track walls).
  for (const car of [snapshot.openLoop, snapshot.closedLoop] as const) {
    if (car.crashPoint) {
      const p = project3D(cam, { x: car.crashPoint.x, y: car.crashPoint.y, z: 0.065 });
      if (p.visible) {
        drawImpactMarker(ctx, p.x, p.y, car.crashS, width, height, palette);
      }
    }
  }
}

function renderTopDownOrtho(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshot: SimulationSnapshot,
  palette: ThemePalette,
): void {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // World bounds: x in [-1.0, 6.85], y in [-1.85, 1.85]
  const minX = -1.0;
  const maxX = 6.85;
  const minY = -1.85;
  const maxY = 1.85;
  const padX = 28;
  const padY = 26;
  const scale = Math.min((width - padX * 2) / (maxX - minX), (height - padY * 2) / (maxY - minY));
  const worldCenterX = (minX + maxX) / 2;
  const worldCenterY = (minY + maxY) / 2;

  const toScreen = (wx: number, wy: number): { x: number; y: number } => ({
    x: width / 2 + (wx - worldCenterX) * scale,
    y: height / 2 - (wy - worldCenterY) * scale,
  });

  // Grid
  ctx.save();
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 0.8;
  for (let x = 0; x <= 6.5; x += 0.5) {
    const a = toScreen(x, -1.75);
    const b = toScreen(x, 1.75);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let y = -1.5; y <= 1.51; y += 0.5) {
    const a = toScreen(-0.5, y);
    const b = toScreen(6.5, y);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  const rOuter = TRACK_ARC_RADIUS + TRACK_HALF_LANE;
  const rInner = TRACK_ARC_RADIUS - TRACK_HALF_LANE;
  const arcCenter = toScreen(TRACK_STRAIGHT_LEN, 0);

  // U-track surface fill (outer CW, inner CCW using even-odd fill)
  ctx.save();
  ctx.fillStyle = palette.trackFloor;
  ctx.beginPath();
  const o0 = toScreen(0, -rOuter);
  const o1 = toScreen(TRACK_STRAIGHT_LEN, -rOuter);
  const o3 = toScreen(0, rOuter);
  ctx.moveTo(o0.x, o0.y);
  ctx.lineTo(o1.x, o1.y);
  ctx.arc(arcCenter.x, arcCenter.y, rOuter * scale, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(o3.x, o3.y);
  ctx.closePath();

  const i0 = toScreen(0, rInner);
  const i1 = toScreen(TRACK_STRAIGHT_LEN, rInner);
  const i3 = toScreen(0, -rInner);
  ctx.moveTo(i0.x, i0.y);
  ctx.lineTo(i1.x, i1.y);
  ctx.arc(arcCenter.x, arcCenter.y, rInner * scale, -Math.PI / 2, Math.PI / 2, false);
  ctx.lineTo(i3.x, i3.y);
  ctx.closePath();
  ctx.fill("evenodd");

  // Walls (outer and inner boundaries)
  ctx.strokeStyle = palette.wallStroke;
  ctx.lineWidth = Math.max(2, 0.045 * scale);
  ctx.beginPath();
  ctx.moveTo(o0.x, o0.y);
  ctx.lineTo(o1.x, o1.y);
  ctx.arc(arcCenter.x, arcCenter.y, rOuter * scale, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(o3.x, o3.y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(i3.x, i3.y);
  ctx.lineTo(toScreen(TRACK_STRAIGHT_LEN, -rInner).x, toScreen(TRACK_STRAIGHT_LEN, -rInner).y);
  ctx.arc(arcCenter.x, arcCenter.y, rInner * scale, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(i0.x, i0.y);
  ctx.stroke();

  // Centerline
  ctx.strokeStyle = palette.centerline;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  const c0 = toScreen(0, -TRACK_ARC_RADIUS);
  const c1 = toScreen(TRACK_STRAIGHT_LEN, -TRACK_ARC_RADIUS);
  const c2 = toScreen(0, TRACK_ARC_RADIUS);
  ctx.moveTo(c0.x, c0.y);
  ctx.lineTo(c1.x, c1.y);
  ctx.arc(arcCenter.x, arcCenter.y, TRACK_ARC_RADIUS * scale, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(c2.x, c2.y);
  ctx.stroke();
  ctx.restore();

  // Start & Finish lines
  ctx.save();
  ctx.strokeStyle = palette.inkSecondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(o0.x, o0.y);
  ctx.lineTo(i3.x, i3.y);
  ctx.stroke();

  ctx.strokeStyle = palette.finishLine;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(i0.x, i0.y);
  ctx.lineTo(o3.x, o3.y);
  ctx.stroke();
  ctx.restore();

  // Trails
  const drawTrail2D = (car: CarTelemetry, color: string, dashed: boolean): void => {
    if (car.trail.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 2 : 2.5;
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let i = 0; i < car.trail.length; i += 1) {
      const pt = car.trail[i];
      if (!pt) continue;
      const p = toScreen(pt.x, pt.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  };
  drawTrail2D(snapshot.openLoop, palette.openTrail, true);
  drawTrail2D(snapshot.closedLoop, palette.closedTrail, false);

  // Cars in 2D top-down view
  const drawCar2D = (car: CarTelemetry, ghost: boolean): void => {
    const p = toScreen(car.x, car.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-car.psi); // screen Y is down, world +psi is CCW
    ctx.globalAlpha = ghost ? 0.5 : 1;

    // 4 wheels
    const wheels = [
      { x: -0.12, y: -0.109, steer: 0 },
      { x: -0.12, y: 0.109, steer: 0 },
      { x: 0.12, y: -0.109, steer: car.delta },
      { x: 0.12, y: 0.109, steer: car.delta },
    ] as const;
    ctx.fillStyle = palette.wheelFill;
    for (const w of wheels) {
      ctx.save();
      ctx.translate(w.x * scale, -w.y * scale);
      ctx.rotate(-w.steer);
      ctx.fillRect(-0.0325 * scale, -0.016 * scale, 0.065 * scale, 0.032 * scale);
      ctx.restore();
    }

    // Body rectangle
    const bodyW = CAR_LENGTH * scale;
    const bodyH = CAR_WIDTH * 0.74 * scale;
    ctx.fillStyle = ghost ? palette.openTop : palette.closedTop;
    ctx.strokeStyle = ghost ? palette.openStroke : palette.wallStroke;
    ctx.lineWidth = 1.2;
    if (ghost) ctx.setLineDash([4, 3]);
    ctx.fillRect(-bodyW / 2, -bodyH / 2, bodyW, bodyH);
    ctx.strokeRect(-bodyW / 2, -bodyH / 2, bodyW, bodyH);
    ctx.restore();
  };
  drawCar2D(snapshot.openLoop, true);
  drawCar2D(snapshot.closedLoop, false);

  // Labels placed outside the lanes so finished cars never overlap them (drawn before impact pills).
  ctx.save();
  ctx.font = '500 12px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = "center";

  ctx.fillStyle = palette.inkSecondary;
  ctx.textBaseline = "top";
  const stL = toScreen(0, -1.78);
  const startHalfW = ctx.measureText("START").width / 2;
  ctx.fillText(
    "START",
    Math.max(8 + startHalfW, Math.min(width - 8 - startHalfW, stL.x)),
    Math.min(height - 20, stL.y),
  );

  ctx.fillStyle = palette.finishLine;
  ctx.textBaseline = "bottom";
  const fiL = toScreen(0, 1.78);
  const finishHalfW = ctx.measureText("FINISH").width / 2;
  ctx.fillText(
    "FINISH",
    Math.max(8 + finishHalfW, Math.min(width - 8 - finishHalfW, fiL.x)),
    Math.max(20, fiL.y),
  );

  ctx.fillStyle = palette.inkSecondary;
  ctx.textBaseline = "middle";
  const apL = toScreen(width < 480 ? 4.8 : 5.0, 0);
  ctx.fillText("R = 1.0 m", apL.x, apL.y);
  ctx.restore();

  // Impact X markers (drawn last so opaque pills always sit cleanly on top).
  for (const car of [snapshot.openLoop, snapshot.closedLoop] as const) {
    if (car.crashPoint) {
      const pt = toScreen(car.crashPoint.x, car.crashPoint.y);
      drawImpactMarker(ctx, pt.x, pt.y, car.crashS, width, height, palette, width < 480);
    }
  }
}

export function renderSimulationFrame(
  canvas: HTMLCanvasElement,
  snapshot: SimulationSnapshot,
  palette: ThemePalette,
  reducedMotion: boolean,
): void {
  const rect = canvas.getBoundingClientRect();
  const cssWidth = Math.max(280, Math.round(rect.width));
  const cssHeight = Math.max(200, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const targetW = Math.round(cssWidth * dpr);
  const targetH = Math.round(cssHeight * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (reducedMotion) {
    renderTopDownOrtho(ctx, cssWidth, cssHeight, snapshot, palette);
  } else {
    renderPerspective3D(ctx, cssWidth, cssHeight, snapshot, palette);
  }
  ctx.restore();
}
