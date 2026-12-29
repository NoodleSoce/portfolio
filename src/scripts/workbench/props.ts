import {
  drawExtrudedBox,
  drawExtrudedCylinder,
  type LocalFrame,
  projectPoint,
  type ShadowSpriteCache,
  type TopDownCamera,
  traceRoundRect,
  withTopPlane,
} from "./geometry";
import {
  type PropLayout,
  type PropLayouts,
  WORKBENCH_PROP_IDS,
  type WorkbenchPalette,
  type WorkbenchPropId,
  type WorkbenchRenderState,
} from "./types";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeCenterScaleMult(layout: PropLayout, width: number, height: number): number {
  const maxScaleW = (width * 0.275) / Math.max(1, layout.w);
  const maxScaleH = (height * 0.44) / Math.max(1, layout.h);
  return clamp(Math.min(1.32, maxScaleW, maxScaleH), 1.15, 1.32);
}

function makeFrame(layout: PropLayout, liftZ: number): LocalFrame {
  return {
    originX: layout.cx,
    originY: layout.cy,
    angle: layout.angle,
    scale: layout.scale,
    liftZ,
  };
}

function drawRobotCar3D(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  layout: PropLayout,
  palette: WorkbenchPalette,
  shadowCache: ShadowSpriteCache,
  liftZ: number,
  steerAngle: number,
): void {
  const frame = makeFrame(layout, liftZ);

  // 1. Front & rear solid axles + tie rod beneath chassis
  drawExtrudedBox(ctx, cam, frame, -62, 0, 8, 128, 4, 9, {
    top: palette.metalTop,
    side: palette.metalSide,
    stroke: palette.metalSide,
    lineWidth: 0.7,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });
  drawExtrudedBox(ctx, cam, frame, 60, 0, 7, 124, 4, 8.5, {
    top: palette.metalTop,
    side: palette.metalSide,
    stroke: palette.metalSide,
    lineWidth: 0.7,
  });

  // 2. Four 65mm foam-insert rubber tires protruding past the PLA+ chassis
  const wheelCoords = [
    { x: -62, y: -67, steer: 0 },
    { x: -62, y: 67, steer: 0 },
    { x: 60, y: -66, steer: steerAngle },
    { x: 60, y: 66, steer: steerAngle },
  ] as const;

  for (const wheel of wheelCoords) {
    const wheelFrame: LocalFrame = {
      originX:
        frame.originX +
        (wheel.x * Math.cos(frame.angle) - wheel.y * Math.sin(frame.angle)) * frame.scale,
      originY:
        frame.originY +
        (wheel.x * Math.sin(frame.angle) + wheel.y * Math.cos(frame.angle)) * frame.scale,
      angle: frame.angle + wheel.steer,
      scale: frame.scale,
      liftZ,
    };

    drawExtrudedBox(ctx, cam, wheelFrame, 0, 0, 48, 22, 0, 17, {
      top: palette.rubberTire,
      side: palette.darkChassisSide,
      stroke: palette.darkChassisSide,
      lineWidth: 1,
      radius: 5,
      shadowAmbient: palette.shadowAmbient,
      shadowCache,
      castShadow: true,
    });

    // Subtle tire tread lines & inner aluminum bearing collar
    withTopPlane(ctx, cam, wheelFrame, 17.2, () => {
      ctx.strokeStyle = palette.rubberTread;
      ctx.lineWidth = 1;
      for (let tx = -16; tx <= 16; tx += 8) {
        ctx.beginPath();
        ctx.moveTo(tx, -9.5);
        ctx.lineTo(tx, 9.5);
        ctx.stroke();
      }
      ctx.fillStyle = palette.metalTop;
      ctx.fillRect(-5, wheel.y < 0 ? 7 : -10, 10, 3);
    });
  }

  // 3. PLA+ Carduino II chassis main deck + custom side wings + reinforced front bumper
  drawExtrudedBox(ctx, cam, frame, -6, 0, 186, 86, 6, 13, {
    top: palette.darkChassisTop,
    side: palette.darkChassisSide,
    stroke: palette.metalSide,
    lineWidth: 1,
    radius: 10,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  // Custom PLA+ side wings (Safety Orange accent trim)
  drawExtrudedBox(ctx, cam, frame, -2, -46, 88, 20, 8, 13.5, {
    top: palette.accentOrange,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.9,
    radius: 4,
  });
  drawExtrudedBox(ctx, cam, frame, -2, 46, 88, 20, 8, 13.5, {
    top: palette.accentOrange,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.9,
    radius: 4,
  });

  // Reinforced front nose bumper
  drawExtrudedBox(ctx, cam, frame, 94, 0, 18, 72, 7, 15, {
    top: palette.accentOrange,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.9,
    radius: 6,
  });

  // 4. Rear A2212 1000KV brushless motor bell + 2:1 herringbone gear reduction
  drawExtrudedCylinder(ctx, cam, frame, -80, -21, 16, 13, 25, {
    top: palette.metalTop,
    side: palette.metalSide,
    stroke: palette.darkChassisSide,
    lineWidth: 1,
  });

  withTopPlane(ctx, cam, frame, 25.2, () => {
    // Brushless bell ventilation slots + gold shaft collar
    ctx.strokeStyle = palette.darkChassisSide;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 6 - 80, Math.sin(a) * 6 - 21);
      ctx.lineTo(Math.cos(a) * 12.5 - 80, Math.sin(a) * 12.5 - 21);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(-80, -21, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = palette.pcbCopper;
    ctx.fill();
  });

  // 2:1 PLA+ herringbone rear spur gear on the rear axle
  drawExtrudedBox(ctx, cam, frame, -62, 18, 22, 16, 13, 21, {
    top: palette.accentOrange,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.8,
    radius: 2,
  });
  withTopPlane(ctx, cam, frame, 21.2, () => {
    // Herringbone V-teeth lines
    ctx.strokeStyle = palette.darkChassisSide;
    ctx.lineWidth = 0.9;
    for (let gx = -70; gx <= -54; gx += 4) {
      ctx.beginPath();
      ctx.moveTo(gx, 11);
      ctx.lineTo(gx + 2, 18);
      ctx.lineTo(gx, 25);
      ctx.stroke();
    }
  });

  // 5. 4200 mAh 3S LiPo battery pack + strap + XT60 plug
  drawExtrudedBox(ctx, cam, frame, -12, 0, 74, 42, 13, 28, {
    top: palette.lipoBody,
    side: palette.darkChassisSide,
    stroke: palette.metalSide,
    lineWidth: 0.9,
    radius: 3.5,
  });
  withTopPlane(ctx, cam, frame, 28.2, () => {
    // Battery spec stripe + retention strap
    ctx.fillStyle = palette.lipoStripe;
    ctx.fillRect(-42, -16, 58, 8);
    ctx.fillStyle = palette.rubberTire;
    ctx.fillRect(-6, -21.5, 11, 43);
    ctx.fillStyle = palette.metalHighlight;
    ctx.font = '600 6.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("3S LiPo 4200", -40, 8);
  });
  // XT60 connector block
  drawExtrudedBox(ctx, cam, frame, -54, -2, 11, 14, 14, 21, {
    top: palette.lipoStripe,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.7,
    radius: 1.5,
  });

  // 6. ELEGOO UNO R3 Cobalt PCB + USB-B port + perfboard harness wing
  drawExtrudedBox(ctx, cam, frame, 42, -4, 48, 36, 13, 20, {
    top: palette.accentCobalt,
    side: palette.darkChassisSide,
    stroke: palette.metalHighlight,
    lineWidth: 0.8,
    radius: 2,
  });
  withTopPlane(ctx, cam, frame, 20.2, () => {
    // USB-B metallic port on front edge of UNO
    ctx.fillStyle = palette.metalTop;
    ctx.fillRect(58, -14, 10, 10);
    // ATmega328P DIP IC
    ctx.fillStyle = palette.darkChassisTop;
    ctx.fillRect(28, -9, 22, 9);
    // Pin header rails
    ctx.fillStyle = palette.darkChassisSide;
    ctx.fillRect(22, -20, 38, 3.5);
    ctx.fillRect(22, 9.5, 38, 3.5);
    // Tiny perfboard strip on side wing + MG90S steering servo up front
    ctx.fillStyle = palette.pcbCopper;
    ctx.fillRect(-16, 40, 28, 12);
    ctx.fillStyle = palette.darkChassisTop;
    ctx.fillRect(68, -12, 13, 24);
  });
}

function drawStm32Monitor3D(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  layout: PropLayout,
  palette: WorkbenchPalette,
  shadowCache: ShadowSpriteCache,
  liftZ: number,
  activeStrength: number,
  reducedMotion: boolean,
): void {
  const frame = makeFrame(layout, liftZ);

  // 4-bit ribbon wires routing from STM32 Nucleo PCB to LM016L LCD & sensor cluster
  withTopPlane(ctx, cam, frame, 3, () => {
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    const wireColors = [
      palette.accentTeal,
      palette.accentCobalt,
      palette.accentOrange,
      palette.metalSide,
    ] as const;
    for (let i = 0; i < 4; i += 1) {
      const y = -48 + i * 10;
      ctx.strokeStyle = wireColors[i] ?? palette.accentTeal;
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.lineTo(-4, y);
      ctx.lineTo(4, y + 4);
      ctx.lineTo(16, y + 4);
      ctx.stroke();
    }
    // Sensor analog bus leads (PC0-PC2)
    ctx.strokeStyle = palette.accentTeal;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i += 1) {
      const y = 26 + i * 9;
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.lineTo(16, y);
      ctx.stroke();
    }
  });

  // 1. STM32L476RG Nucleo-64 PCB (left half)
  drawExtrudedBox(ctx, cam, frame, -62, 0, 86, 138, 0, 8, {
    top: palette.pcbTop,
    side: palette.pcbSide,
    sideLit: palette.metalHighlight,
    stroke: palette.metalSide,
    lineWidth: 1,
    radius: 3.5,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  // Metallic USB Mini-B connector at top edge of Nucleo
  drawExtrudedBox(ctx, cam, frame, -62, -64, 22, 16, 8, 14, {
    top: palette.metalTop,
    side: palette.metalSide,
    stroke: palette.metalSide,
    lineWidth: 0.8,
    radius: 1.5,
  });

  // Central LQFP-64 STM32L476RG IC rotated 45deg
  drawExtrudedBox(ctx, cam, frame, -62, 10, 26, 26, 8, 12.5, {
    top: palette.darkChassisTop,
    side: palette.darkChassisSide,
    stroke: palette.pcbCopper,
    lineWidth: 0.9,
    radius: 1.5,
  });

  withTopPlane(ctx, cam, frame, 8.2, () => {
    // Silkscreen perimeter line
    ctx.strokeStyle = palette.accentTeal;
    ctx.lineWidth = 1;
    ctx.strokeRect(-100, -63, 76, 126);

    // ST-LINK breakaway score line
    ctx.strokeStyle = palette.metalSide;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(-102, -32);
    ctx.lineTo(-22, -32);
    ctx.stroke();
    ctx.setLineDash([]);

    // Dual-row Morpho pin headers along left & right edges
    ctx.fillStyle = palette.darkChassisTop;
    ctx.fillRect(-98, -22, 8, 82);
    ctx.fillRect(-34, -22, 8, 82);

    ctx.fillStyle = palette.pcbCopper;
    for (let py = -18; py <= 56; py += 7.5) {
      ctx.fillRect(-96.5, py, 2, 2);
      ctx.fillRect(-92.5, py, 2, 2);
      ctx.fillRect(-32.5, py, 2, 2);
      ctx.fillRect(-28.5, py, 2, 2);
    }

    // Blue User & Black Reset tactile switches
    ctx.fillStyle = palette.accentCobalt;
    ctx.fillRect(-84, -48, 11, 11);
    ctx.fillStyle = palette.darkChassisTop;
    ctx.fillRect(-52, -48, 11, 11);

    // PCB silkscreen label
    ctx.fillStyle = palette.inkPrimary;
    ctx.font = '600 6.8px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("STM32L476RG", -62, 46);
    ctx.fillStyle = palette.accentTeal;
    ctx.font = '600 6px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText("ADC1 · 12-BIT", -62, 56);
  });

  // 2. LM016L 16x2 Character LCD Module (top-right)
  drawExtrudedBox(ctx, cam, frame, 60, -34, 120, 62, 0, 10, {
    top: palette.accentTeal,
    side: palette.pcbSide,
    stroke: palette.darkChassisSide,
    lineWidth: 1,
    radius: 3,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  // Raised black LCD bezel + backlit phosphor screen
  drawExtrudedBox(ctx, cam, frame, 60, -31, 104, 44, 10, 15.5, {
    top: palette.lcdBezel,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.9,
    radius: 2,
  });

  withTopPlane(ctx, cam, frame, 15.7, () => {
    // Backlit 16x2 glass panel
    traceRoundRect(ctx, 14, -47, 92, 32, 1.5);
    ctx.fillStyle = palette.lcdScreen;
    ctx.fill();

    // Crisp monospace readings
    ctx.fillStyle = palette.lcdInk;
    ctx.font = '600 8.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("Temp: 24.50 C", 20, -37);
    ctx.fillText("Normal_", 20, -24);
  });

  // Gold 16-pin header pads along top edge of LCD PCB
  withTopPlane(ctx, cam, frame, 10.2, () => {
    ctx.fillStyle = palette.pcbCopper;
    for (let i = 0; i < 16; i += 1) {
      ctx.beginPath();
      ctx.arc(10 + i * 6.4, -59, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 3. Sensor, PA4-PA7 LED & 5V Piezo Buzzer Cluster (bottom-right)
  drawExtrudedBox(ctx, cam, frame, 60, 42, 120, 64, 0, 7, {
    top: palette.pcbTop,
    side: palette.pcbSide,
    stroke: palette.metalSide,
    lineWidth: 1,
    radius: 3,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  withTopPlane(ctx, cam, frame, 7.2, () => {
    // Three sensor breakouts (TC1047A, APDS-9002, HIH-5030)
    const sensors = [
      { x: 14, label: "TC1047" },
      { x: 46, label: "APDS" },
      { x: 76, label: "HIH50" },
    ] as const;
    for (const s of sensors) {
      ctx.fillStyle = palette.darkChassisTop;
      traceRoundRect(ctx, s.x - 6, 17, 22, 14, 1.5);
      ctx.fill();
      ctx.fillStyle = palette.metalHighlight;
      ctx.font = '500 5.5px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.label, s.x + 5, 24);
    }

    // PA4-PA7 status/alert LED row (PA4 steady lit, intensifies on hover/select)
    const ledGlow = reducedMotion ? 1 : 0.85 + 0.15 * activeStrength;
    for (let i = 0; i < 4; i += 1) {
      const lx = 14 + i * 16;
      const ly = 44;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.4, 0, Math.PI * 2);
      if (i === 0) {
        ctx.save();
        ctx.fillStyle = palette.ledGreen;
        ctx.globalAlpha *= ledGlow;
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = palette.metalSide;
        ctx.fill();
      }
      ctx.strokeStyle = palette.darkChassisSide;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // PC11-PC13 active-low push buttons
    for (let i = 0; i < 3; i += 1) {
      const bx = 14 + i * 20;
      ctx.fillStyle = palette.metalTop;
      ctx.fillRect(bx - 5, 55, 10, 10);
      ctx.beginPath();
      ctx.arc(bx, 60, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = palette.darkChassisTop;
      ctx.fill();
    }
  });

  // 5V Piezo Buzzer cylinder (PA9 -> 2N2222)
  drawExtrudedCylinder(ctx, cam, frame, 98, 50, 14, 7, 17, {
    top: palette.darkChassisTop,
    side: palette.darkChassisSide,
    stroke: palette.metalSide,
    lineWidth: 0.9,
  });
  withTopPlane(ctx, cam, frame, 17.2, () => {
    ctx.beginPath();
    ctx.arc(98, 50, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = palette.darkChassisSide;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(98, 50, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = palette.pcbCopper;
    ctx.fill();
  });
}

function drawEliteBookServer3D(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  layout: PropLayout,
  palette: WorkbenchPalette,
  shadowCache: ShadowSpriteCache,
  liftZ: number,
  activeStrength: number,
  reducedMotion: boolean,
): void {
  const frame = makeFrame(layout, liftZ);

  // Braided Systems Cobalt Ethernet patch cable sweeping from RJ-45 adapter toward bench edge
  withTopPlane(ctx, cam, frame, 2.5, () => {
    ctx.strokeStyle = palette.accentCobalt;
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(128, -14);
    ctx.bezierCurveTo(154, -14, 152, 46, 128, 76);
    ctx.stroke();

    // Subtle braid sheen
    ctx.save();
    ctx.strokeStyle = palette.metalHighlight;
    ctx.globalAlpha *= 0.25;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  });

  // USB-C to RJ-45 Ethernet dongle plugged into right chassis edge
  drawExtrudedBox(ctx, cam, frame, 118, -14, 28, 18, 2, 11, {
    top: palette.accentCobalt,
    side: palette.darkChassisSide,
    stroke: palette.darkChassisSide,
    lineWidth: 0.9,
    radius: 2.5,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  // Main HP EliteBook brushed anodized aluminum chassis (closed headless server)
  drawExtrudedBox(ctx, cam, frame, -12, 0, 214, 146, 0, 15, {
    top: palette.metalTop,
    side: palette.metalSide,
    sideLit: palette.metalHighlight,
    stroke: palette.metalSide,
    lineWidth: 1.1,
    radius: 9,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  withTopPlane(ctx, cam, frame, 15.2, () => {
    // Precision chamfered inner lid perimeter line
    ctx.save();
    traceRoundRect(ctx, -114, -68, 204, 136, 7);
    ctx.strokeStyle = palette.metalHighlight;
    ctx.globalAlpha *= 0.5;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Subtle diagonal anodized brushed-metal light band
    ctx.save();
    traceRoundRect(ctx, -118, -72, 212, 144, 8);
    ctx.clip();
    const grad = ctx.createLinearGradient(-118, -72, 94, 72);
    grad.addColorStop(0, "transparent");
    grad.addColorStop(0.45, palette.metalHighlight);
    grad.addColorStop(0.55, "transparent");
    ctx.globalAlpha *= 0.22;
    ctx.fillStyle = grad;
    ctx.fillRect(-118, -72, 212, 144);
    ctx.restore();

    // Rear hinge exhaust bar along top edge
    traceRoundRect(ctx, -84, -71, 144, 7, 2);
    ctx.fillStyle = palette.darkChassisTop;
    ctx.fill();

    // Minimalist geometric center emblem (4 crisp slanted bars)
    ctx.strokeStyle = palette.metalSide;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    for (let i = -1; i <= 2; i += 1) {
      const ex = -12 + i * 7;
      ctx.beginPath();
      ctx.moveTo(ex - 3, 12);
      ctx.lineTo(ex + 3, -12);
      ctx.stroke();
    }

    // Engraved industrial host spec badge (bottom-right lid corner)
    ctx.fillStyle = palette.inkPrimary;
    ctx.font = '600 7px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("DEBIAN 13.8 · LUKS", 84, 54);
    ctx.fillStyle = palette.inkSecondary;
    ctx.fillText("PODMAN QUADLETS · IN PROGRESS", 84, 63);

    // Front-left power & disk LEDs (steady at rest, brighten on hover/select)
    const powerGlow = reducedMotion ? 1 : 0.86 + 0.14 * activeStrength;
    ctx.save();
    ctx.beginPath();
    ctx.arc(-96, 60, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = palette.ledGreen;
    ctx.globalAlpha *= powerGlow;
    ctx.fill();
    ctx.restore();

    const diskGlow = reducedMotion ? 1 : 0.65 + 0.35 * activeStrength;
    ctx.save();
    ctx.beginPath();
    ctx.arc(-86, 60, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = palette.ledAmber;
    ctx.globalAlpha *= diskGlow;
    ctx.fill();
    ctx.restore();
  });

  // Ethernet link LED on the RJ-45 dongle
  withTopPlane(ctx, cam, frame, 11.2, () => {
    ctx.beginPath();
    ctx.arc(122, -14, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = palette.ledGreen;
    ctx.fill();
  });
}

function drawCvSheet3D(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  layout: PropLayout,
  palette: WorkbenchPalette,
  shadowCache: ShadowSpriteCache,
  liftZ: number,
): void {
  const frame = makeFrame(layout, liftZ);

  // Underlying secondary archival drafting sheet slightly skewed for tactile physical depth
  const underFrame: LocalFrame = {
    ...frame,
    angle: frame.angle + (2.6 * Math.PI) / 180,
  };
  drawExtrudedBox(ctx, cam, underFrame, 3, 4, 152, 198, 0, 2, {
    top: palette.paperSide,
    side: palette.metalSide,
    stroke: palette.metalSide,
    lineWidth: 0.7,
    radius: 1.5,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  // Top A4 CV / About drafting sheet
  drawExtrudedBox(ctx, cam, frame, 0, 0, 152, 198, 2, 5.5, {
    top: palette.paperTop,
    side: palette.paperSide,
    stroke: palette.metalSide,
    lineWidth: 0.9,
    radius: 1.5,
    shadowAmbient: palette.shadowAmbient,
    shadowCache,
    castShadow: true,
  });

  withTopPlane(ctx, cam, frame, 5.7, () => {
    // Safety Orange precision top bar accent
    ctx.fillStyle = palette.accentOrange;
    ctx.fillRect(-64, -86, 128, 3);

    // Header block: OMAR HAMDAN + AUS COE
    ctx.fillStyle = palette.inkPrimary;
    ctx.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("OMAR HAMDAN", -64, -77);

    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '500 6.2px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText("B.S. COMPUTER ENGINEERING · AUS", -64, -64);
    ctx.fillText("SUMMER 2027 · COE 497 INTERNSHIP", -64, -55);

    // Section divider rules & clean micro-typeset schematic bars (zero GPA/phone)
    const sections = [
      { y: -38, title: "EDUCATION", widths: [118, 96, 108] },
      { y: 2, title: "PROJECTS", widths: [122, 114, 92, 116] },
      { y: 50, title: "SKILLS & HONORS", widths: [106, 120, 88] },
    ] as const;

    for (const section of sections) {
      ctx.fillStyle = palette.accentCobalt;
      ctx.font = '600 6px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(section.title, -64, section.y);

      ctx.strokeStyle = palette.paperLine;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-64, section.y + 8.5);
      ctx.lineTo(64, section.y + 8.5);
      ctx.stroke();

      ctx.fillStyle = palette.paperLine;
      section.widths.forEach((barW, idx) => {
        ctx.fillRect(-64, section.y + 13 + idx * 6.5, barW, 2.5);
      });
    }

    // Bottom-right datasheet revision stamp
    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '500 5.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = "right";
    ctx.fillText("CV // 1-PAGE PDF", 64, 86);
  });

  // Top-right anodized aluminum drafting clip holding the corner
  drawExtrudedBox(ctx, cam, frame, 48, -94, 34, 16, 5.5, 11, {
    top: palette.darkChassisTop,
    side: palette.darkChassisSide,
    stroke: palette.metalSide,
    lineWidth: 0.8,
    radius: 2,
  });
  withTopPlane(ctx, cam, frame, 11.2, () => {
    ctx.fillStyle = palette.accentOrange;
    ctx.fillRect(36, -96, 24, 3.5);
  });
}

function drawReticleAndLeader(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  homeLayout: PropLayout,
  drawLayout: PropLayout,
  scaleMult: number,
  liftZ: number,
  palette: WorkbenchPalette,
  hoverStrength: number,
  selectStrength: number,
  width: number,
  height: number,
): void {
  const active = Math.max(hoverStrength, selectStrength);
  if (active <= 0.01) return;

  const accent = palette[drawLayout.accentKey];
  const pad = (16 - active * 5) * scaleMult;
  const hw = drawLayout.w * scaleMult * 0.5 + pad;
  const hh = drawLayout.h * scaleMult * 0.5 + pad;
  const corner = 16;

  // Project reticle center locked onto the lifted, scaled prop
  const zReticle = Math.max(liftZ, hoverStrength * 6 + selectStrength * 10) * drawLayout.scale;
  const projected = projectPoint(cam, drawLayout.cx, drawLayout.cy, zReticle);
  const centerX = drawLayout.cx + (projected.x - drawLayout.cx) * scaleMult;
  const centerY = drawLayout.cy + (projected.y - drawLayout.cy) * scaleMult;

  ctx.save();
  ctx.globalAlpha = Math.min(1, active * 0.95);
  ctx.strokeStyle = accent;
  ctx.lineWidth = selectStrength > 0.2 ? 2 : 1.5;
  ctx.lineCap = "square";

  const x0 = centerX - hw;
  const x1 = centerX + hw;
  const y0 = centerY - hh;
  const y1 = centerY + hh;

  // Four Braun/TE industrial corner L-brackets
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x0, y0 + corner);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + corner, y0);
  // Top-right
  ctx.moveTo(x1 - corner, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y0 + corner);
  // Bottom-right
  ctx.moveTo(x1, y1 - corner);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - corner, y1);
  // Bottom-left
  ctx.moveTo(x0 + corner, y1);
  ctx.lineTo(x0, y1);
  ctx.lineTo(x0, y1 - corner);
  ctx.stroke();

  // Subtle dashed perimeter frame when selected
  if (selectStrength > 0.05) {
    ctx.globalAlpha = selectStrength * 0.42;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setLineDash([]);
  }

  // Orthogonal 45-degree PCB leader trace linking centered prop back to its vacated-corner card
  const leaderAlpha = clamp((selectStrength - 0.45) / 0.55, 0, 1);
  if (leaderAlpha > 0.01) {
    const isLeft = homeLayout.cx < width * 0.5;
    const isTop = homeLayout.cy < height * 0.5;
    const startX = isLeft ? x0 : x1;
    const startY = isTop ? y0 + 28 : y1 - 28;
    const cardInsetX = Math.max(32, Math.min(44, width * 0.028));
    const cardW = Math.max(328, Math.min(420, width * 0.308));
    const targetX = isLeft ? cardInsetX + cardW + 12 : width - cardInsetX - cardW - 12;
    const targetY = isTop ? Math.min(y0 - 18, height * 0.3) : Math.max(y1 + 18, height * 0.7);
    const horizontalGap = isLeft ? startX - targetX : targetX - startX;

    if (horizontalGap > 24) {
      const midX = startX + (targetX - startX) * 0.42;
      const jog = Math.min(20, horizontalGap * 0.3);

      ctx.globalAlpha = leaderAlpha * 0.85;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(midX, startY);
      ctx.lineTo(midX + (isLeft ? -jog : jog), targetY);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();

      // Terminal via pads at both ends
      ctx.fillStyle = palette.matBg;
      ctx.beginPath();
      ctx.arc(startX, startY, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(targetX, targetY, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function renderWorkbenchProps(
  ctx: CanvasRenderingContext2D,
  cam: TopDownCamera,
  layouts: PropLayouts,
  palette: WorkbenchPalette,
  shadowCache: ShadowSpriteCache,
  state: WorkbenchRenderState,
): void {
  let totalSelect = 0;
  for (const id of WORKBENCH_PROP_IDS) {
    totalSelect += clamp(state.anims[id].select, 0, 1);
  }

  const renderSingle = (id: WorkbenchPropId): void => {
    const homeLayout = layouts[id];
    const anim = state.anims[id];
    const hoverT = clamp(anim.hover, 0, 1);
    const selectT = clamp(anim.select, 0, 1);
    const activeStrength = Math.max(hoverT, selectT);

    const drawCx = homeLayout.cx + (state.width * 0.5 - homeLayout.cx) * selectT;
    const drawCy = homeLayout.cy + (state.height * 0.5 - homeLayout.cy) * selectT;
    const drawAngle = homeLayout.angle * (1 - selectT);
    const targetScaleMult = computeCenterScaleMult(homeLayout, state.width, state.height);
    const scaleMult = 1 + (targetScaleMult - 1) * selectT;

    // Keep base layout.scale constant so ShadowSpriteCache stays 100% cache-hit during slide
    const drawLayout: PropLayout =
      selectT > 0
        ? {
            ...homeLayout,
            cx: drawCx,
            cy: drawCy,
            angle: drawAngle,
          }
        : homeLayout;

    const liftZ = state.reducedMotion
      ? 0
      : hoverT * 7 * (1 - selectT) + selectT * 13 + Math.sin(selectT * Math.PI) * 7;

    const otherSelect = clamp(totalSelect - selectT, 0, 1);
    const dimBase = 0.38 * (1 - hoverT * 0.6);
    const alpha = 1 - otherSelect * (1 - selectT) * dimBase;

    ctx.save();
    if (alpha < 0.999) {
      ctx.globalAlpha = alpha;
    }
    if (scaleMult !== 1) {
      ctx.translate(drawCx, drawCy);
      ctx.scale(scaleMult, scaleMult);
      ctx.translate(-drawCx, -drawCy);
    }

    switch (id) {
      case "robot-car": {
        const steer = state.reducedMotion ? 0 : hoverT * 0.12 + selectT * 0.16;
        drawRobotCar3D(ctx, cam, drawLayout, palette, shadowCache, liftZ, steer);
        break;
      }
      case "stm32-env-monitor":
        drawStm32Monitor3D(
          ctx,
          cam,
          drawLayout,
          palette,
          shadowCache,
          liftZ,
          activeStrength,
          state.reducedMotion,
        );
        break;
      case "debian-home-server":
        drawEliteBookServer3D(
          ctx,
          cam,
          drawLayout,
          palette,
          shadowCache,
          liftZ,
          activeStrength,
          state.reducedMotion,
        );
        break;
      case "cv-about":
        drawCvSheet3D(ctx, cam, drawLayout, palette, shadowCache, liftZ);
        break;
    }

    ctx.restore();

    drawReticleAndLeader(
      ctx,
      cam,
      homeLayout,
      drawLayout,
      scaleMult,
      liftZ,
      palette,
      hoverT,
      selectT,
      state.width,
      state.height,
    );
  };

  // Keep active and returning props elevated above idle props throughout forward and reverse glides
  const ordered: WorkbenchPropId[] = [...WORKBENCH_PROP_IDS];
  ordered.sort((a, b) => {
    const score = (id: WorkbenchPropId): number => {
      const anim = state.anims[id];
      if (id === state.selectedId) return 30 + anim.select;
      if (anim.select > 0) return 20 + anim.select;
      if (id === state.hoveredId) return 10 + anim.hover;
      return anim.hover;
    };
    return score(a) - score(b);
  });

  for (const id of ordered) {
    renderSingle(id);
  }
}
