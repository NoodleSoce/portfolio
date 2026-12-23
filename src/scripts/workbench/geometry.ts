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

interface ShadowSprite {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
}

const SHADOW_STEPS = 14;
const SHADOW_SIGMOID_K = 1.7;

/**
 * Offscreen pre-baked soft shadow sprite cache.
 * Generates Gaussian-profiled rounded-rect and disc shadows from CSS token probe colors
 * with zero Canvas 2D `shadowBlur` calls during both bake and per-frame draws.
 */
export class ShadowSpriteCache {
  private readonly sprites = new Map<string, ShadowSprite>();
  private scratch: HTMLCanvasElement | null = null;
  private shadowColor = "";
  private maskColor = "";

  setColors(shadowColor: string, maskColor: string): void {
    if (this.shadowColor === shadowColor && this.maskColor === maskColor) return;
    this.clear();
    this.shadowColor = shadowColor;
    this.maskColor = maskColor;
  }

  getBoxSprite(
    w: number,
    h: number,
    radius: number,
    scale: number,
    blurPx: number,
  ): ShadowSprite | null {
    if (!this.shadowColor || !this.maskColor || typeof document === "undefined") return null;

    const sw = Math.max(1, Math.round(w * scale * 2) / 2);
    const sh = Math.max(1, Math.round(h * scale * 2) / 2);
    const sr = Math.max(0, Math.round(radius * scale * 2) / 2);
    const blur = Math.max(2, Math.round(blurPx * 2) / 2);
    const key = `b:${sw}:${sh}:${sr}:${blur}`;

    const cached = this.sprites.get(key);
    if (cached) return cached;

    const pad = Math.ceil(blur * 1.35) + 2;
    const canvasW = Math.ceil(sw + pad * 2);
    const canvasH = Math.ceil(sh + pad * 2);
    const canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const sctx = canvas.getContext("2d");
    if (!sctx) return null;

    const x0 = (canvasW - sw) * 0.5;
    const y0 = (canvasH - sh) * 0.5;
    const sigma = Math.max(1.5, blur * 0.5);
    const dOuter = blur * 1.25;
    const dInner = -Math.min(blur * 0.55, Math.min(sw, sh) * 0.44);
    const rawOuter = 1 / (1 + Math.exp((SHADOW_SIGMOID_K * dOuter) / sigma));
    const normDenom = Math.max(0.001, 1 - rawOuter);

    sctx.fillStyle = this.maskColor;
    let prevCum = 0;
    for (let i = 0; i < SHADOW_STEPS; i += 1) {
      const t = (i + 1) / SHADOW_STEPS;
      const d = dOuter + (dInner - dOuter) * t;
      const rw = sw + d * 2;
      const rh = sh + d * 2;
      if (rw <= 0.5 || rh <= 0.5) continue;

      const raw = 1 / (1 + Math.exp((SHADOW_SIGMOID_K * d) / sigma));
      const targetCum = Math.min(0.995, Math.max(prevCum, (raw - rawOuter) / normDenom));
      const stepAlpha = (targetCum - prevCum) / Math.max(0.001, 1 - prevCum);
      prevCum = targetCum;
      if (stepAlpha <= 0.001) continue;

      sctx.globalAlpha = stepAlpha;
      const rr = Math.max(0, sr + Math.max(0, d));
      traceRoundRect(sctx, x0 - d, y0 - d, rw, rh, rr);
      sctx.fill();
    }

    this.tintAndBoost(sctx, canvas, canvasW, canvasH);
    const sprite: ShadowSprite = { canvas, width: canvasW, height: canvasH };
    this.sprites.set(key, sprite);
    return sprite;
  }

  getCylinderSprite(radiusLocal: number, scale: number, blurPx: number): ShadowSprite | null {
    if (!this.shadowColor || !this.maskColor || typeof document === "undefined") return null;

    const sr = Math.max(1, Math.round(radiusLocal * scale * 2) / 2);
    const blur = Math.max(2, Math.round(blurPx * 2) / 2);
    const key = `c:${sr}:${blur}`;

    const cached = this.sprites.get(key);
    if (cached) return cached;

    const pad = Math.ceil(blur * 1.35) + 2;
    const size = Math.ceil((sr + pad) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const sctx = canvas.getContext("2d");
    if (!sctx) return null;

    const cx = size * 0.5;
    const cy = size * 0.5;
    const sigma = Math.max(1.5, blur * 0.5);
    const dOuter = blur * 1.25;
    const dInner = -Math.min(blur * 0.55, sr * 0.65);
    const rawOuter = 1 / (1 + Math.exp((SHADOW_SIGMOID_K * dOuter) / sigma));
    const normDenom = Math.max(0.001, 1 - rawOuter);

    sctx.fillStyle = this.maskColor;
    let prevCum = 0;
    for (let i = 0; i < SHADOW_STEPS; i += 1) {
      const t = (i + 1) / SHADOW_STEPS;
      const d = dOuter + (dInner - dOuter) * t;
      const r = sr + d;
      if (r <= 0.4) continue;

      const raw = 1 / (1 + Math.exp((SHADOW_SIGMOID_K * d) / sigma));
      const targetCum = Math.min(0.995, Math.max(prevCum, (raw - rawOuter) / normDenom));
      const stepAlpha = (targetCum - prevCum) / Math.max(0.001, 1 - prevCum);
      prevCum = targetCum;
      if (stepAlpha <= 0.001) continue;

      sctx.globalAlpha = stepAlpha;
      sctx.beginPath();
      sctx.arc(cx, cy, r, 0, Math.PI * 2);
      sctx.fill();
    }

    this.tintAndBoost(sctx, canvas, size, size);
    const sprite: ShadowSprite = { canvas, width: size, height: size };
    this.sprites.set(key, sprite);
    return sprite;
  }

  releaseScratch(): void {
    if (this.scratch) {
      this.scratch.width = 0;
      this.scratch.height = 0;
      this.scratch = null;
    }
  }

  clear(): void {
    for (const sprite of this.sprites.values()) {
      sprite.canvas.width = 0;
      sprite.canvas.height = 0;
    }
    this.sprites.clear();
    this.releaseScratch();
  }

  private tintAndBoost(
    sctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
  ): void {
    // Apply exact theme shadowCast color & alpha onto the Gaussian alpha mask
    sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = "source-in";
    sctx.fillStyle = this.shadowColor;
    sctx.fillRect(0, 0, width, height);

    // Subtle secondary composite pass to preserve rich studio grounding weight in Light & Dark
    if (!this.scratch) {
      this.scratch = document.createElement("canvas");
    }
    this.scratch.width = width;
    this.scratch.height = height;
    const tmpCtx = this.scratch.getContext("2d");
    if (tmpCtx) {
      tmpCtx.clearRect(0, 0, width, height);
      tmpCtx.drawImage(canvas, 0, 0);
      sctx.globalCompositeOperation = "source-over";
      sctx.globalAlpha = 0.55;
      sctx.drawImage(this.scratch, 0, 0);
      sctx.globalAlpha = 1;
    }
  }
}

export interface ExtrudedBoxStyle {
  readonly top: string;
  readonly side: string;
  readonly sideLit?: string;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly radius?: number;
  readonly shadowAmbient?: string;
  readonly shadowCache?: ShadowSpriteCache;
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

  // Grounded studio shadows via pre-baked soft shadow sprites (zero per-frame shadowBlur)
  if (style.castShadow && style.shadowCache && style.shadowAmbient) {
    const heightSpan = Math.max(2, z1);
    const ox = cam.lightDx * heightSpan;
    const oy = cam.lightDy * heightSpan;
    const baseHeight = Math.max(2, z1Local * frame.scale);
    const baseBlur = Math.min(26, 5 + baseHeight * 0.45);
    const sprite = style.shadowCache.getBoxSprite(w, h, radius, frame.scale, baseBlur);

    if (sprite) {
      const shadowOrigin = projectPoint(cam, frame.originX + ox, frame.originY + oy, 0);
      const liftSpread = 1 + frame.liftZ * 0.0045;
      const liftAlpha = Math.max(0.58, 1 - frame.liftZ * 0.015);
      const drawW = sprite.width * liftSpread;
      const drawH = sprite.height * liftSpread;

      ctx.save();
      ctx.globalAlpha *= liftAlpha;
      ctx.translate(shadowOrigin.x, shadowOrigin.y);
      ctx.rotate(frame.angle);
      ctx.translate(lx * frame.scale, ly * frame.scale);
      ctx.drawImage(sprite.canvas, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
    }

    // Tight ambient occlusion contact perimeter when close to the mat
    const aoAlpha = Math.max(0.28, 1 - frame.liftZ * 0.025);
    ctx.save();
    ctx.globalAlpha *= aoAlpha;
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
    readonly shadowCache?: ShadowSpriteCache;
    readonly castShadow?: boolean;
  },
): void {
  const worldCenter = localToWorld(frame, lx, ly);
  const z0 = (frame.liftZ + z0Local) * frame.scale;
  const z1 = (frame.liftZ + z1Local) * frame.scale;

  if (style.castShadow && style.shadowCache) {
    const ox = cam.lightDx * z1;
    const oy = cam.lightDy * z1;
    const baseHeight = Math.max(2, z1Local * frame.scale);
    const baseBlur = Math.min(18, 4 + baseHeight * 0.4);
    const sprite = style.shadowCache.getCylinderSprite(radiusLocal, frame.scale, baseBlur);
    if (sprite) {
      const liftSpread = 1 + frame.liftZ * 0.0045;
      const liftAlpha = Math.max(0.58, 1 - frame.liftZ * 0.015);
      const drawW = sprite.width * liftSpread;
      const drawH = sprite.height * liftSpread;
      ctx.save();
      ctx.globalAlpha *= liftAlpha;
      ctx.drawImage(
        sprite.canvas,
        worldCenter.x + ox - drawW * 0.5,
        worldCenter.y + oy - drawH * 0.5,
        drawW,
        drawH,
      );
      ctx.restore();
    }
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
