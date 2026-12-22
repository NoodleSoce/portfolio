import {
  createTopDownCamera,
  drawExtrudedBox,
  drawExtrudedCylinder,
  type LocalFrame,
  traceRoundRect,
  withTopPlane,
} from "./geometry";
import type { WorkbenchPalette } from "./types";

function drawEsdGridAndRulers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: WorkbenchPalette,
): void {
  // Base matte Graphite-Stone ESD mat fill
  ctx.fillStyle = palette.matBg;
  ctx.fillRect(0, 0, width, height);

  // Subtle overhead studio softbox radial illumination
  const centerGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    Math.min(width, height) * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  centerGrad.addColorStop(0, palette.matHighlight);
  centerGrad.addColorStop(0.62, palette.matBg);
  centerGrad.addColorStop(1, palette.matVignette);
  ctx.fillStyle = centerGrad;
  ctx.fillRect(0, 0, width, height);

  const margin = Math.max(22, Math.min(34, width * 0.024));
  const innerX = margin;
  const innerY = margin;
  const innerW = width - margin * 2;
  const innerH = height - margin * 2;

  // Fine cm / 5cm drafting grid inside the ESD mat perimeter
  const cell = Math.max(22, Math.min(30, Math.round(width / 52)));
  const originX = Math.floor(width * 0.5);
  const originY = Math.floor(height * 0.5);

  ctx.save();
  ctx.beginPath();
  ctx.rect(innerX, innerY, innerW, innerH);
  ctx.clip();

  // Minor grid lines (1 cm)
  ctx.strokeStyle = palette.matGridMinor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = originX % cell; x <= innerX + innerW; x += cell) {
    if (x < innerX) continue;
    const snapped = Math.round(x) + 0.5;
    ctx.moveTo(snapped, innerY);
    ctx.lineTo(snapped, innerY + innerH);
  }
  for (let y = originY % cell; y <= innerY + innerH; y += cell) {
    if (y < innerY) continue;
    const snapped = Math.round(y) + 0.5;
    ctx.moveTo(innerX, snapped);
    ctx.lineTo(innerX + innerW, snapped);
  }
  ctx.stroke();

  // Major 5 cm grid lines
  const majorStep = cell * 5;
  ctx.strokeStyle = palette.matGridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = originX; x <= innerX + innerW; x += majorStep) {
    const snapped = Math.round(x) + 0.5;
    ctx.moveTo(snapped, innerY);
    ctx.lineTo(snapped, innerY + innerH);
  }
  for (let x = originX - majorStep; x >= innerX; x -= majorStep) {
    const snapped = Math.round(x) + 0.5;
    ctx.moveTo(snapped, innerY);
    ctx.lineTo(snapped, innerY + innerH);
  }
  for (let y = originY; y <= innerY + innerH; y += majorStep) {
    const snapped = Math.round(y) + 0.5;
    ctx.moveTo(innerX, snapped);
    ctx.lineTo(innerX + innerW, snapped);
  }
  for (let y = originY - majorStep; y >= innerY; y -= majorStep) {
    const snapped = Math.round(y) + 0.5;
    ctx.moveTo(innerX, snapped);
    ctx.lineTo(innerX + innerW, snapped);
  }
  ctx.stroke();

  // Subtle center crosshair calibration ticks on the open studio mat
  const crossGap = Math.min(width * 0.21, 285);
  ctx.strokeStyle = palette.matStencil;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(originX - crossGap - 14, originY + 0.5);
  ctx.lineTo(originX - crossGap, originY + 0.5);
  ctx.moveTo(originX + crossGap, originY + 0.5);
  ctx.lineTo(originX + crossGap + 14, originY + 0.5);
  ctx.stroke();

  ctx.restore();

  // Perimeter mat border rule
  ctx.strokeStyle = palette.matGridMajor;
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.round(innerX) + 0.5,
    Math.round(innerY) + 0.5,
    Math.round(innerW),
    Math.round(innerH),
  );

  // Perimeter mm / cm ruler markings along top & bottom edges, cm ticks along left & right
  const mmStep = cell / 5;
  ctx.save();
  ctx.strokeStyle = palette.matRulerTick;
  ctx.fillStyle = palette.matStencil;
  ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
  ctx.lineWidth = 1;

  // Top & Bottom horizontal rulers
  let tickIdx = 0;
  for (let x = innerX; x <= innerX + innerW + 0.5; x += mmStep) {
    const snapped = Math.round(x) + 0.5;
    const isMajor5 = tickIdx % 25 === 0;
    const isCm = tickIdx % 5 === 0;
    const len = isMajor5 ? 10 : isCm ? 6.5 : 3.2;

    ctx.beginPath();
    ctx.moveTo(snapped, innerY);
    ctx.lineTo(snapped, innerY - len);
    ctx.moveTo(snapped, innerY + innerH);
    ctx.lineTo(snapped, innerY + innerH + len);
    ctx.stroke();

    if (isMajor5 && tickIdx > 0 && x < innerX + innerW - 24) {
      const cmVal = String(Math.round(tickIdx / 5)).padStart(2, "0");
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(cmVal, snapped, innerY - 11);
      ctx.textBaseline = "top";
      ctx.fillText(cmVal, snapped, innerY + innerH + 11);
    }
    tickIdx += 1;
  }

  // Left & Right vertical rulers
  let vIdx = 0;
  for (let y = innerY; y <= innerY + innerH + 0.5; y += mmStep) {
    const snapped = Math.round(y) + 0.5;
    const isMajor5 = vIdx % 25 === 0;
    const isCm = vIdx % 5 === 0;
    const len = isMajor5 ? 9 : isCm ? 6 : 3;

    ctx.beginPath();
    ctx.moveTo(innerX, snapped);
    ctx.lineTo(innerX - len, snapped);
    ctx.moveTo(innerX + innerW, snapped);
    ctx.lineTo(innerX + innerW + len, snapped);
    ctx.stroke();

    if (isMajor5 && vIdx > 0 && y < innerY + innerH - 20) {
      const cmVal = String(Math.round(vIdx / 5)).padStart(2, "0");
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(cmVal, innerX - 10, snapped);
    }
    vIdx += 1;
  }

  // Corner alignment fiducials (+)
  const fiducials = [
    [innerX + 12, innerY + 12],
    [innerX + innerW - 12, innerY + 12],
    [innerX + 12, innerY + innerH - 12],
    [innerX + innerW - 12, innerY + innerH - 12],
  ] as const;
  ctx.strokeStyle = palette.matStencil;
  ctx.lineWidth = 1.1;
  for (const [fx, fy] of fiducials) {
    ctx.beginPath();
    ctx.moveTo(fx - 5, fy);
    ctx.lineTo(fx + 5, fy);
    ctx.moveTo(fx, fy - 5);
    ctx.lineTo(fx, fy + 5);
    ctx.stroke();
  }

  // Subtle industrial ESD mat technical stencil (bottom-left and top-right mat margins)
  ctx.fillStyle = palette.matStencil;
  ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("ESD SAFE MAT · 10^6–10^9 OHM · METRIC SCALE 1:1", innerX + 24, innerY + innerH - 8);
  ctx.textAlign = "right";
  ctx.fillText("BENCH 01 // OVERHEAD 90°", innerX + innerW - 24, innerY + innerH - 8);
  ctx.restore();
}

function drawStainlessRuler(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: WorkbenchPalette,
): void {
  const unit = Math.max(0.6, Math.min(1.1, Math.min(width / 1440, height / 900)));
  const cam = createTopDownCamera(width, height, 0, 0);
  const frame: LocalFrame = {
    originX: width * 0.5,
    originY: height * 0.095,
    angle: (-0.7 * Math.PI) / 180,
    scale: unit,
    liftZ: 0,
  };

  const rulerW = 340;
  const rulerH = 34;

  drawExtrudedBox(ctx, cam, frame, 0, 0, rulerW, rulerH, 0, 4.5, {
    top: palette.metalTop,
    side: palette.metalSide,
    sideLit: palette.metalHighlight,
    stroke: palette.metalSide,
    lineWidth: 1,
    radius: 2.5,
    shadowAmbient: palette.shadowAmbient,
    shadowCast: palette.shadowCast,
    castShadow: true,
  });

  withTopPlane(ctx, cam, frame, 4.5, () => {
    // Subtle brushed steel longitudinal highlight strip
    ctx.fillStyle = palette.metalHighlight;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(-rulerW * 0.5 + 2, -rulerH * 0.5 + 3, rulerW - 4, 6);
    ctx.globalAlpha = 1;

    // Hanging hole on the right end
    ctx.beginPath();
    ctx.arc(rulerW * 0.5 - 15, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = palette.matBg;
    ctx.fill();
    ctx.strokeStyle = palette.metalSide;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Etched metric mm & cm graduations along bottom edge
    const startX = -rulerW * 0.5 + 14;
    const totalMm = 150;
    const pxPerMm = (rulerW - 44) / totalMm;
    ctx.strokeStyle = palette.inkPrimary;
    ctx.fillStyle = palette.inkPrimary;
    ctx.lineWidth = 0.85;
    ctx.font = '500 7.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    for (let mm = 0; mm <= totalMm; mm += 1) {
      const x = startX + mm * pxPerMm;
      const isCm = mm % 10 === 0;
      const isHalfCm = mm % 5 === 0;
      const tickLen = isCm ? 11 : isHalfCm ? 7.5 : 4.2;

      ctx.beginPath();
      ctx.moveTo(x, rulerH * 0.5);
      ctx.lineTo(x, rulerH * 0.5 - tickLen);
      ctx.stroke();

      if (isCm && mm % 20 === 0) {
        ctx.fillText(String(mm / 10), x, rulerH * 0.5 - 12);
      }
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '600 7px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText("STAINLESS · 150 MM", startX + 2, -rulerH * 0.5 + 5);
  });
}

function drawXl830lMultimeter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: WorkbenchPalette,
): void {
  if (width < 1080) return;

  const unit = Math.max(0.65, Math.min(1.08, Math.min(width / 1440, height / 900)));
  const cam = createTopDownCamera(width, height, 0, 0);
  const frame: LocalFrame = {
    originX: width * 0.098,
    originY: height * 0.49,
    angle: (3.5 * Math.PI) / 180,
    scale: unit,
    liftZ: 0,
  };

  // Neatly tucked probe leads behind/beside the DMM (mat level z=0..3)
  withTopPlane(ctx, cam, frame, 1.5, () => {
    ctx.lineCap = "round";
    ctx.lineWidth = 3.2;

    // Red lead curving gently from V-Ohm jack to parked probe handle
    ctx.strokeStyle = palette.wireRed;
    ctx.beginPath();
    ctx.moveTo(0, 56);
    ctx.bezierCurveTo(6, 78, 56, 74, 58, 36);
    ctx.stroke();

    // Black lead curving from COM jack to parked probe handle
    ctx.strokeStyle = palette.wireBlack;
    ctx.beginPath();
    ctx.moveTo(20, 56);
    ctx.bezierCurveTo(28, 86, 72, 82, 70, 42);
    ctx.stroke();

    // Red & black probe handles + stainless needle tips
    const drawProbe = (x: number, y: number, color: string): void => {
      ctx.fillStyle = color;
      traceRoundRect(ctx, x - 3.5, y - 42, 7, 46, 2);
      ctx.fill();
      ctx.strokeStyle = palette.metalHighlight;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y - 42);
      ctx.lineTo(x, y - 55);
      ctx.stroke();
    };
    drawProbe(58, 36, palette.wireRed);
    drawProbe(70, 42, palette.wireBlack);
  });

  // Protective matte Safety Orange rubber holster
  drawExtrudedBox(ctx, cam, frame, 0, 0, 88, 134, 0, 14, {
    top: palette.accentOrange,
    side: palette.darkChassisSide,
    sideLit: palette.accentOrange,
    stroke: palette.darkChassisSide,
    lineWidth: 1,
    radius: 8,
    shadowAmbient: palette.shadowAmbient,
    shadowCast: palette.shadowCast,
    castShadow: true,
  });

  // Recessed matte dark polymer faceplate
  drawExtrudedBox(ctx, cam, frame, 0, 0, 74, 120, 14, 17, {
    top: palette.darkChassisTop,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.9,
    radius: 4,
  });

  withTopPlane(ctx, cam, frame, 17.2, () => {
    // Top model silkscreen
    ctx.fillStyle = palette.metalHighlight;
    ctx.font = '600 7px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("XL830L", -30, -51);
    ctx.textAlign = "right";
    ctx.fillStyle = palette.accentOrange;
    ctx.fillText("DMM", 30, -51);

    // Monochrome LCD display bay showing 5.00 V rail check
    traceRoundRect(ctx, -30, -43, 60, 26, 2);
    ctx.fillStyle = palette.dmmScreen;
    ctx.fill();
    ctx.strokeStyle = palette.darkChassisSide;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.dmmInk;
    ctx.font = '600 13px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("5.00", 24, -29);
    ctx.font = '500 6.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "left";
    ctx.fillText("DC V", -26, -34);

    // Rotary range ring markings
    ctx.strokeStyle = palette.metalSide;
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 21, 9 + Math.sin(a) * 21);
      ctx.lineTo(Math.cos(a) * 25, 9 + Math.sin(a) * 25);
      ctx.stroke();
    }

    // Three shrouded banana jacks (10A, VΩmA, COM)
    const jacks = [
      { x: -20, color: palette.wireRed },
      { x: 0, color: palette.wireRed },
      { x: 20, color: palette.wireBlack },
    ] as const;
    for (const jack of jacks) {
      ctx.beginPath();
      ctx.arc(jack.x, 47, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = jack.color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(jack.x, 47, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = palette.darkChassisSide;
      ctx.fill();
    }
  });

  // Raised rotary selector dial knob
  drawExtrudedCylinder(ctx, cam, frame, 0, 9, 17, 17, 23, {
    top: palette.rubberTire,
    side: palette.darkChassisSide,
    stroke: palette.metalSide,
    lineWidth: 0.9,
  });

  // Selector pointer bar pointing to 20V DC
  withTopPlane(ctx, cam, frame, 23.2, () => {
    ctx.save();
    ctx.translate(0, 9);
    ctx.rotate(-0.95);
    traceRoundRect(ctx, -14, -3.2, 28, 6.4, 2);
    ctx.fillStyle = palette.darkChassisTop;
    ctx.fill();
    ctx.strokeStyle = palette.metalSide;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Orange pointer tip
    ctx.fillStyle = palette.accentOrange;
    ctx.fillRect(7, -1.8, 6, 3.6);
    ctx.restore();
  });
}

function drawEsdGroundSnap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: WorkbenchPalette,
): void {
  if (width < 1080) return;

  const unit = Math.max(0.65, Math.min(1.08, Math.min(width / 1440, height / 900)));
  const cam = createTopDownCamera(width, height, 0, 0);
  const frame: LocalFrame = {
    originX: width * 0.915,
    originY: height * 0.49,
    angle: 0,
    scale: unit,
    liftZ: 0,
  };

  // Thin ESD earth lead exiting to the right edge of the workbench
  withTopPlane(ctx, cam, frame, 1, () => {
    ctx.strokeStyle = palette.wireBlack;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.bezierCurveTo(38, -6, 62, 10, 120, 4);
    ctx.stroke();

    ctx.fillStyle = palette.matStencil;
    ctx.font = '500 8px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("ESD GND", 0, 22);
    ctx.fillText("1 MΩ", 0, 32);
  });

  // Grounding snap stud base + metallic 10mm button
  drawExtrudedCylinder(ctx, cam, frame, 0, 0, 15, 0, 6, {
    top: palette.darkChassisTop,
    side: palette.darkChassisSide,
    stroke: palette.metalSide,
    lineWidth: 0.9,
    shadowCast: palette.shadowCast,
    castShadow: true,
  });

  drawExtrudedCylinder(ctx, cam, frame, 0, 0, 7.5, 6, 10, {
    top: palette.metalTop,
    side: palette.metalSide,
    stroke: palette.metalHighlight,
    lineWidth: 0.8,
  });
}

export function renderStaticMatLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: WorkbenchPalette,
): void {
  drawEsdGridAndRulers(ctx, width, height, palette);
  drawStainlessRuler(ctx, width, height, palette);
  drawXl830lMultimeter(ctx, width, height, palette);
  drawEsdGroundSnap(ctx, width, height, palette);
}
