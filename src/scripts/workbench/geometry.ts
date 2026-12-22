export interface TopDownCamera {
  readonly camX: number;
  readonly camY: number;
  readonly camZ: number;
  readonly lightDx: number;
  readonly lightDy: number;
}

export interface LocalFrame {
  readonly originX: number;
  readonly originY: number;
  readonly angle: number;
  readonly scale: number;
  readonly liftZ: number;
}

export interface ExtrudedBoxStyle {
  readonly top: string;
  readonly side: string;
  readonly sideLit?: string;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly radius?: number;
  readonly shadowAmbient?: string;
  readonly shadowCast?: string;
  readonly castShadow?: boolean;
}

export function createTopDownCamera(
  width: number,
  height: number,
  parallaxX: number,
  parallaxY: number,
): TopDownCamera {
  const span = Math.max(width, height);
  return {
    camX: width * 0.5 + parallaxX * 28,
    camY: height * 0.5 + parallaxY * 22,
    camZ: span * 1.45,
    lightDx: 0.42,
    lightDy: 0.55,
  };
}

export function projectPoint(
  cam: TopDownCamera,
  wx: number,
  wy: number,
  z: number,
): { readonly x: number; readonly y: number; readonly scale: number } {
  const denom = Math.max(120, cam.camZ - z);
  const scale = cam.camZ / denom;
  return {
    x: cam.camX + (wx - cam.camX) * scale,
    y: cam.camY + (wy - cam.camY) * scale,
    scale,
  };
}

function localToWorld(
  frame: LocalFrame,
  lx: number,
  ly: number,
): { readonly x: number; readonly y: number } {
  const cos = Math.cos(frame.angle);
  const sin = Math.sin(frame.angle);
  const sx = lx * frame.scale;
  const sy = ly * frame.scale;
  return {
    x: frame.originX + sx * cos - sy * sin,
    y: frame.originY + sx * sin + sy * cos,
  };
}

export function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5));
  ctx.beginPath();
  if (radius > 0 && typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.rect(x, y, w, h);
  }
}

export function withTopPlane(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  frame: LocalFrame,
  zLocal: number,
  draw: () => void,
): void {
  const worldZ = (frame.liftZ + zLocal) * frame.scale;
  const projectedOrigin = projectPoint(cam, frame.originX, frame.originY, worldZ);
  ctx.save();
  ctx.translate(projectedOrigin.x, projectedOrigin.y);
  ctx.rotate(frame.angle);
  ctx.scale(projectedOrigin.scale * frame.scale, projectedOrigin.scale * frame.scale);
  draw();
  ctx.restore();
}

export function drawExtrudedBox(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  frame: LocalFrame,
  lx: number,
  ly: number,
  w: number,
  h: number,
  z0Local: number,
  z1Local: number,
  style: ExtrudedBoxStyle,
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const z0 = (frame.liftZ + z0Local) * frame.scale;
  const z1 = (frame.liftZ + z1Local) * frame.scale;
  const radius = style.radius ?? 0;

  // Grounded studio shadows (only on base-level or lifted solids when enabled)
  if (style.castShadow && style.shadowCast && style.shadowAmbient) {
    const heightSpan = Math.max(2, z1);
    const ox = cam.lightDx * heightSpan;
    const oy = cam.lightDy * heightSpan;
    const shadowBlur = Math.min(26, 5 + heightSpan * 0.45);
    const shadowOrigin = projectPoint(cam, frame.originX + ox, frame.originY + oy, 0);

    ctx.save();
    ctx.translate(shadowOrigin.x, shadowOrigin.y);
    ctx.rotate(frame.angle);
    ctx.scale(frame.scale, frame.scale);
    ctx.shadowColor = style.shadowCast;
    ctx.shadowBlur = shadowBlur;
    ctx.fillStyle = style.shadowCast;
    traceRoundRect(ctx, lx - hw, ly - hh, w, h, radius);
    ctx.fill();
    ctx.restore();

    // Tight ambient occlusion contact perimeter when close to the mat
    const aoAlpha = Math.max(0.28, 1 - frame.liftZ * 0.025);
    ctx.save();
    ctx.globalAlpha = aoAlpha;
    ctx.translate(frame.originX + ox * 0.2, frame.originY + oy * 0.2);
    ctx.rotate(frame.angle);
    ctx.scale(frame.scale, frame.scale);
    ctx.fillStyle = style.shadowAmbient;
    traceRoundRect(ctx, lx - hw - 1.5, ly - hh - 1.5, w + 3, h + 3, radius + 1.5);
    ctx.fill();
    ctx.restore();
  }

  // World-space corners of the oriented footprint (CCW in screen Y-down coords)
  const localCorners: readonly (readonly [number, number])[] = [
    [lx - hw, ly - hh],
    [lx + hw, ly - hh],
    [lx + hw, ly + hh],
    [lx - hw, ly + hh],
  ];

  const worldCorners = localCorners.map(([cx, cy]) => localToWorld(frame, cx, cy));
  const botPts = worldCorners.map((pt) => projectPoint(cam, pt.x, pt.y, z0));
  const topPts = worldCorners.map((pt) => projectPoint(cam, pt.x, pt.y, z1));

  // Draw visible extruded side walls facing toward the overhead camera center
  if (z1 - z0 > 0.35) {
    for (let i = 0; i < 4; i += 1) {
      const next = (i + 1) % 4;
      const w0 = worldCorners[i];
      const w1 = worldCorners[next];
      const b0 = botPts[i];
      const b1 = botPts[next];
      const t0 = topPts[i];
      const t1 = topPts[next];
      if (!w0 || !w1 || !b0 || !b1 || !t0 || !t1) continue;

      const ex = w1.x - w0.x;
      const ey = w1.y - w0.y;
      // Outward 2D normal for clockwise screen-space corners
      const nx = ey;
      const ny = -ex;
      const midX = (w0.x + w1.x) * 0.5;
      const midY = (w0.y + w1.y) * 0.5;
      const toCamX = cam.camX - midX;
      const toCamY = cam.camY - midY;

      if (nx * toCamX + ny * toCamY <= 0) continue;

      const litSide = nx * -cam.lightDx + ny * -cam.lightDy > 0;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(b0.x, b0.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.lineTo(t1.x, t1.y);
      ctx.lineTo(t0.x, t0.y);
      ctx.closePath();
      ctx.fillStyle = litSide && style.sideLit ? style.sideLit : style.side;
      ctx.fill();
      if (style.stroke) {
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = Math.max(0.6, (style.lineWidth ?? 1) * 0.8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Draw top face on exact projected horizontal plane z1Local
  withTopPlane(ctx, cam, frame, z1Local, () => {
    traceRoundRect(ctx, lx - hw, ly - hh, w, h, radius);
    ctx.fillStyle = style.top;
    ctx.fill();
    if (style.stroke) {
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.lineWidth ?? 1;
      ctx.stroke();
    }
  });
}

export function drawExtrudedCylinder(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  frame: LocalFrame,
  lx: number,
  ly: number,
  radiusLocal: number,
  z0Local: number,
  z1Local: number,
  style: {
    readonly top: string;
    readonly side: string;
    readonly stroke?: string;
    readonly lineWidth?: number;
    readonly shadowCast?: string;
    readonly castShadow?: boolean;
  },
): void {
  const worldCenter = localToWorld(frame, lx, ly);
  const z0 = (frame.liftZ + z0Local) * frame.scale;
  const z1 = (frame.liftZ + z1Local) * frame.scale;

  if (style.castShadow && style.shadowCast) {
    const ox = cam.lightDx * z1;
    const oy = cam.lightDy * z1;
    ctx.save();
    ctx.fillStyle = style.shadowCast;
    ctx.shadowColor = style.shadowCast;
    ctx.shadowBlur = Math.min(18, 4 + z1 * 0.4);
    ctx.beginPath();
    ctx.arc(worldCenter.x + ox, worldCenter.y + oy, radiusLocal * frame.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const bot = projectPoint(cam, worldCenter.x, worldCenter.y, z0);
  const top = projectPoint(cam, worldCenter.x, worldCenter.y, z1);
  const rBot = radiusLocal * frame.scale * bot.scale;
  const rTop = radiusLocal * frame.scale * top.scale;

  // Extruded barrel fill between bottom and top discs
  const dx = top.x - bot.x;
  const dy = top.y - bot.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.25) {
    const ux = -dy / dist;
    const uy = dx / dist;
    ctx.save();
    ctx.fillStyle = style.side;
    ctx.beginPath();
    ctx.arc(bot.x, bot.y, rBot, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(bot.x + ux * rBot, bot.y + uy * rBot);
    ctx.lineTo(top.x + ux * rTop, top.y + uy * rTop);
    ctx.lineTo(top.x - ux * rTop, top.y - uy * rTop);
    ctx.lineTo(bot.x - ux * rBot, bot.y - uy * rBot);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Top disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(top.x, top.y, rTop, 0, Math.PI * 2);
  ctx.fillStyle = style.top;
  ctx.fill();
  if (style.stroke) {
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = style.lineWidth ?? 1;
    ctx.stroke();
  }
  ctx.restore();
}
