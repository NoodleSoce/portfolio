export type MassOption = 850 | 575;
type CarStatus = "running" | "finished" | "crashed" | "timeout";
type TrackPhase = "straight-1" | "hairpin" | "straight-2" | "finish";

export interface SimParams {
  readonly massGrams: MassOption;
  readonly mu: number;
  readonly steerBiasDeg: number;
  readonly backlashDeg: number;
  readonly initialChargePct: number;
  readonly seed: number;
  readonly irEdgeSensor: boolean;
}

interface Point2D {
  readonly x: number;
  readonly y: number;
}

interface TrailPoint {
  readonly x: number;
  readonly y: number;
}

export interface CarTelemetry {
  readonly t: number;
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly psi: number;
  readonly vx: number;
  readonly vy: number;
  readonly r: number;
  readonly vHat: number;
  readonly u: number;
  readonly vBatt: number;
  readonly soc: number;
  readonly deltaCmd: number;
  readonly delta: number;
  readonly psiHat: number;
  readonly psiRef: number;
  readonly eY: number;
  readonly eYHat: number;
  readonly alphaR: number;
  readonly clearance: number;
  readonly minClearance: number;
  readonly phase: TrackPhase;
  readonly status: CarStatus;
  readonly finishTime: number | null;
  readonly crashS: number | null;
  readonly crashPoint: Point2D | null;
  readonly trail: readonly TrailPoint[];
}

interface OpenLoopCalibration {
  readonly t1: number;
  readonly t2: number;
}

export interface SimulationSnapshot {
  readonly t: number;
  readonly params: SimParams;
  readonly openLoop: CarTelemetry;
  readonly closedLoop: CarTelemetry;
  readonly calibration: OpenLoopCalibration;
  readonly done: boolean;
}

export const SIM_DT = 1 / 240;
export const TRACK_STRAIGHT_LEN = 5.0;
export const TRACK_ARC_RADIUS = 1.0;
export const TRACK_HALF_LANE = 0.5;
export const CAR_LENGTH = 0.35;
export const CAR_WIDTH = 0.25;

export const DEFAULT_SIM_PARAMS: SimParams = {
  massGrams: 850,
  mu: 0.6,
  steerBiasDeg: 2.0,
  backlashDeg: 3.0,
  initialChargePct: 70,
  seed: 1,
  irEdgeSensor: true,
};

const CONTROL_DT = 0.01;
const G = 9.81;
const WHEELBASE = 0.24;
const LF = 0.12;
const LR = 0.12;
const HALF_LENGTH = CAR_LENGTH / 2;
const HALF_WIDTH = CAR_WIDTH / 2;
const F_STALL = 6.0;
const V_MAX = 6.0;
const C_RR = 0.03;
const C_D = 0.05;
const C_BAR = 10.0;
const SERVO_RATE_LIMIT = 10.5;
const MAX_STEER_RAD = (28 * Math.PI) / 180;
const OPEN_LOOP_THROTTLE = 0.45;
const OPEN_LOOP_TURN_DELTA = Math.atan(WHEELBASE / TRACK_ARC_RADIUS);
const LOW_SPEED_THRESHOLD = 0.3;
const MAX_RUN_TIME = 15.0;
const TRAIL_SAMPLE_INTERVAL = 4;

// Closed-loop sensor noise & bias parameters
const GYRO_BIAS_RAD_S = (0.5 * Math.PI) / 180;
const GYRO_NOISE_STD = 0.012;
const ENCODER_NOISE_STD = 0.025;
const IR_EDGE_NOISE_STD = 0.006;

// Closed-loop controller gains
const SPEED_KP = 0.15;
const SPEED_KI = 0.4;
const SPEED_INT_LIMIT = 0.3;
const YAW_KP = 1.25;
const YAW_KI = 0.45;
const YAW_INT_LIMIT = 0.3;
const YAW_KD = 0.08;
const CENTER_KY = 0.85;
const CENTER_CLIP = 0.22;

const DEG_TO_RAD = Math.PI / 180;

function clip(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createNormalRng(seed: number): () => number {
  const uniform = mulberry32(seed);
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    let u1 = 0;
    let u2 = 0;
    while (u1 <= 1e-12) {
      u1 = uniform();
    }
    u2 = uniform();
    const mag = Math.sqrt(-2.0 * Math.log(u1));
    const angle = 2.0 * Math.PI * u2;
    spare = mag * Math.sin(angle);
    return mag * Math.cos(angle);
  };
}

function signedTrackDistance(x: number, y: number): number {
  if (x <= TRACK_STRAIGHT_LEN) {
    return Math.abs(y) - TRACK_ARC_RADIUS;
  }
  return Math.hypot(x - TRACK_STRAIGHT_LEN, y) - TRACK_ARC_RADIUS;
}

function trackArcLength(x: number, y: number): number {
  if (x > TRACK_STRAIGHT_LEN) {
    return TRACK_STRAIGHT_LEN + Math.atan2(y, x - TRACK_STRAIGHT_LEN) + Math.PI / 2;
  }
  if (y <= 0) {
    return x;
  }
  return TRACK_STRAIGHT_LEN + Math.PI + (TRACK_STRAIGHT_LEN - x);
}

function getTrackPhase(x: number, y: number, finished: boolean): TrackPhase {
  if (finished) return "finish";
  if (x > TRACK_STRAIGHT_LEN) return "hairpin";
  return y <= 0 ? "straight-1" : "straight-2";
}

function evaluateCorners(
  x: number,
  y: number,
  psi: number,
): { maxAbsD: number; worstCorner: Point2D } {
  const cosP = Math.cos(psi);
  const sinP = Math.sin(psi);
  const perpX = -sinP;
  const perpY = cosP;

  let maxAbsD = -1;
  let worstCorner: Point2D = { x, y };

  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const cx = x + sx * HALF_LENGTH * cosP + sy * HALF_WIDTH * perpX;
      const cy = y + sx * HALF_LENGTH * sinP + sy * HALF_WIDTH * perpY;
      const absD = Math.abs(signedTrackDistance(cx, cy));
      if (absD > maxAbsD) {
        maxAbsD = absD;
        worstCorner = { x: cx, y: cy };
      }
    }
  }

  return { maxAbsD, worstCorner };
}

function getMassConfig(massGrams: MassOption): {
  massKg: number;
  iz: number;
  rInt: number;
  capacityAs: number;
} {
  const massKg = massGrams / 1000;
  const iz = (massKg * (CAR_LENGTH * CAR_LENGTH + CAR_WIDTH * CAR_WIDTH)) / 12;
  const isHeavy = massGrams === 850;
  return {
    massKg,
    iz,
    rInt: isHeavy ? 0.045 : 0.075,
    capacityAs: isHeavy ? 4.2 * 3600 : 0.65 * 3600,
  };
}

interface InternalCarState {
  t: number;
  x: number;
  y: number;
  psi: number;
  vx: number;
  vy: number;
  r: number;
  deltaServo: number;
  deltaLink: number;
  deltaCmd: number;
  delta: number;
  u: number;
  soc: number;
  vBatt: number;
  alphaR: number;
  vHat: number;
  psiHat: number;
  psiRef: number;
  xHat: number;
  yHat: number;
  eYHat: number;
  intEv: number;
  intEpsi: number;
  ctrlAccum: number;
  minClearance: number;
  clearance: number;
  status: CarStatus;
  finishTime: number | null;
  crashS: number | null;
  crashPoint: Point2D | null;
  stepCount: number;
  trail: TrailPoint[];
}

function createInitialCarState(initialChargePct: number, steerBiasRad: number): InternalCarState {
  const soc = clip(initialChargePct / 100, 0, 1);
  const voc = 11.1 + 1.5 * soc;
  const startX = 0;
  const startY = -TRACK_ARC_RADIUS;
  const startPsi = 0;
  const { maxAbsD } = evaluateCorners(startX, startY, startPsi);
  const initialClearance = TRACK_HALF_LANE - maxAbsD;

  return {
    t: 0,
    x: startX,
    y: startY,
    psi: startPsi,
    vx: 0,
    vy: 0,
    r: 0,
    deltaServo: 0,
    deltaLink: 0,
    deltaCmd: 0,
    delta: steerBiasRad,
    u: 0,
    soc,
    vBatt: voc,
    alphaR: 0,
    vHat: 0,
    psiHat: 0,
    psiRef: 0,
    xHat: startX,
    yHat: startY,
    eYHat: 0,
    intEv: 0,
    intEpsi: 0,
    ctrlAccum: CONTROL_DT, // trigger initial control tick at t = 0
    minClearance: initialClearance,
    clearance: initialClearance,
    status: "running",
    finishTime: null,
    crashS: null,
    crashPoint: null,
    stepCount: 0,
    trail: [{ x: startX, y: startY }],
  };
}

function getClosedLoopReference(sHat: number): {
  vRef: number;
  rRef: number;
  psiRef: number;
} {
  const arcEnd = TRACK_STRAIGHT_LEN + Math.PI;
  if (sHat < TRACK_STRAIGHT_LEN) {
    // Pre-brake smoothly in the final 0.85 m of straight 1 so entry speed into the 1 m hairpin
    // stays safely inside the mu = 0.6 tire friction circle without reverse braking.
    const brakeStart = TRACK_STRAIGHT_LEN - 0.85;
    let vRef = 2.8;
    if (sHat > brakeStart) {
      const frac = clip((sHat - brakeStart) / 0.85, 0, 1);
      vRef = 2.8 - frac * (2.8 - 1.8);
    }
    return { vRef, rRef: 0, psiRef: 0 };
  }
  if (sHat <= arcEnd) {
    const vRef = 1.8;
    return {
      vRef,
      rRef: vRef / TRACK_ARC_RADIUS,
      psiRef: sHat - TRACK_STRAIGHT_LEN,
    };
  }
  return { vRef: 2.8, rRef: 0, psiRef: Math.PI };
}

function stepVehiclePhysics(
  car: InternalCarState,
  mode: "open-loop" | "closed-loop",
  params: SimParams,
  calibration: OpenLoopCalibration,
  randn: () => number,
  recordTrail: boolean,
): void {
  if (car.status !== "running") return;

  const { massKg, iz, rInt, capacityAs } = getMassConfig(params.massGrams);
  const fzf = (massKg * G) / 2;
  const fzr = fzf;
  const biasRad = params.steerBiasDeg * DEG_TO_RAD;
  const backlashRad = Math.max(0, params.backlashDeg * DEG_TO_RAD);

  // 1. Controller update
  if (mode === "open-loop") {
    car.u = OPEN_LOOP_THROTTLE;
    const inTurn = car.t >= calibration.t1 && car.t <= calibration.t2;
    car.deltaCmd = inTurn ? OPEN_LOOP_TURN_DELTA : 0;
    const sNow = trackArcLength(car.x, car.y);
    const ref = getClosedLoopReference(sNow);
    car.psiRef = ref.psiRef;
    car.psiHat = car.psi;
    car.vHat = car.vx;
    car.eYHat = signedTrackDistance(car.x, car.y);
  } else {
    car.ctrlAccum += SIM_DT;
    while (car.ctrlAccum >= CONTROL_DT - 1e-9) {
      car.ctrlAccum -= CONTROL_DT;

      // Sensor measurements (100 Hz)
      const vHat = Math.max(0, car.vx + ENCODER_NOISE_STD * randn());
      const rHat = car.r + GYRO_BIAS_RAD_S + GYRO_NOISE_STD * randn();
      car.vHat = vHat;

      // Integrate dead reckoning only after t > 0
      if (car.t > 0) {
        car.psiHat += rHat * CONTROL_DT;
        car.xHat += vHat * Math.cos(car.psiHat) * CONTROL_DT;
        car.yHat += vHat * Math.sin(car.psiHat) * CONTROL_DT;
      }

      const trueEY = signedTrackDistance(car.x, car.y);
      const deadReckonEY = signedTrackDistance(car.xHat, car.yHat);
      let eYHat: number;

      if (params.irEdgeSensor) {
        eYHat = trueEY + IR_EDGE_NOISE_STD * randn();
        // Gently pull dead-reckoned lateral position toward optical lane-edge measurement
        const corr = (eYHat - deadReckonEY) * 0.25;
        if (car.xHat <= TRACK_STRAIGHT_LEN) {
          const signY = car.yHat >= 0 ? 1 : -1;
          car.yHat += signY * corr;
        } else {
          const dx = car.xHat - TRACK_STRAIGHT_LEN;
          const dy = car.yHat;
          const rad = Math.hypot(dx, dy);
          if (rad > 1e-4) {
            car.xHat += (dx / rad) * corr;
            car.yHat += (dy / rad) * corr;
          }
        }
      } else {
        eYHat = deadReckonEY;
      }

      car.eYHat = eYHat;

      const sHat = trackArcLength(car.xHat, car.yHat);
      const ref = getClosedLoopReference(sHat);
      car.psiRef = ref.psiRef;

      // Speed PI with voltage feedforward and anti-windup
      const sVHat = clip(car.vBatt / 12.6, 0.72, 1.05);
      const eV = ref.vRef - vHat;
      const uFeedforward = ref.vRef / V_MAX / sVHat;
      const nextIntEv = clip(car.intEv + eV * CONTROL_DT, -SPEED_INT_LIMIT, SPEED_INT_LIMIT);
      const uRaw = uFeedforward + SPEED_KP * eV + SPEED_KI * nextIntEv;
      const uClamped = clip(uRaw, 0, 1);
      // Conditional integration: avoid winding up when already saturated in the same direction
      if (uRaw === uClamped || (uRaw > 1 && eV < 0) || (uRaw < 0 && eV > 0)) {
        car.intEv = nextIntEv;
      }
      car.u = uClamped;

      // Yaw hold + centering (d > 0 is outward/right of CCW travel, so +delta steers left/inward)
      const ePsi = wrapAngle(ref.psiRef - car.psiHat);
      const nextIntEpsi = clip(car.intEpsi + ePsi * CONTROL_DT, -YAW_INT_LIMIT, YAW_INT_LIMIT);
      const ffSteer = Math.atan((WHEELBASE * ref.rRef) / Math.max(vHat, LOW_SPEED_THRESHOLD));
      const centeringTerm = clip(CENTER_KY * eYHat, -CENTER_CLIP, CENTER_CLIP);
      const deltaUnsat =
        ffSteer + YAW_KP * ePsi + YAW_KI * nextIntEpsi + YAW_KD * (ref.rRef - rHat) + centeringTerm;
      const deltaSat = clip(deltaUnsat, -MAX_STEER_RAD, MAX_STEER_RAD);
      if (
        deltaUnsat === deltaSat ||
        (deltaUnsat > MAX_STEER_RAD && ePsi < 0) ||
        (deltaUnsat < -MAX_STEER_RAD && ePsi > 0)
      ) {
        car.intEpsi = nextIntEpsi;
      }
      car.deltaCmd = deltaSat;
    }
  }

  // 2. Battery sag & depletion
  const currentA = car.u * 20.0;
  const voc = 11.1 + 1.5 * car.soc;
  const vBatt = Math.max(9.0, voc - rInt * currentA);
  car.vBatt = vBatt;
  car.soc = Math.max(0, car.soc - (currentA * SIM_DT) / capacityAs);
  const sV = vBatt / 12.6;

  // 3. MG90S steering actuator: clamp -> rate limit -> linkage backlash -> static bias
  const targetDelta = clip(car.deltaCmd, -MAX_STEER_RAD, MAX_STEER_RAD);
  const maxStep = SERVO_RATE_LIMIT * SIM_DT;
  car.deltaServo += clip(targetDelta - car.deltaServo, -maxStep, maxStep);
  const linkDiff = car.deltaServo - car.deltaLink;
  if (Math.abs(linkDiff) > backlashRad) {
    car.deltaLink = car.deltaServo - backlashRad * Math.sign(linkDiff);
  }
  car.delta = car.deltaLink + biasRad;

  // 4. Longitudinal drive force
  let fx = F_STALL * (car.u * sV - car.vx / V_MAX) - C_RR * massKg * G - C_D * car.vx * car.vx;
  if (car.vx <= 1e-6 && fx < 0) {
    fx = 0;
  }

  // 5. Tire forces & vehicle dynamics (semi-implicit Euler)
  const mu = params.mu;
  if (car.vx >= LOW_SPEED_THRESHOLD) {
    const alphaF = car.delta - Math.atan2(car.vy + LF * car.r, car.vx);
    const alphaR = -Math.atan2(car.vy - LR * car.r, car.vx);
    car.alphaR = alphaR;

    const fyfLimit = mu * fzf;
    const fyf = clip(C_BAR * fzf * alphaF, -fyfLimit, fyfLimit);

    const fxrLimit = mu * fzr;
    const fxr = clip(fx, -fxrLimit, fxrLimit);

    const fyrLimit = Math.sqrt(Math.max(0, fxrLimit * fxrLimit - fxr * fxr));
    const fyr = clip(C_BAR * fzr * alphaR, -fyrLimit, fyrLimit);

    const sinD = Math.sin(car.delta);
    const cosD = Math.cos(car.delta);

    const vxDot = (fxr - fyf * sinD) / massKg + car.vy * car.r;
    const vyDot = (fyr + fyf * cosD) / massKg - car.vx * car.r;
    const rDot = (LF * fyf * cosD - LR * fyr) / iz;

    car.vx = Math.max(0, car.vx + vxDot * SIM_DT);
    car.vy += vyDot * SIM_DT;
    car.r += rDot * SIM_DT;
  } else {
    const fxrLimit = mu * fzr;
    const fxr = clip(fx, -fxrLimit, fxrLimit);
    car.vx = Math.max(0, car.vx + (fxr / massKg) * SIM_DT);
    const tanD = Math.tan(car.delta);
    const beta = Math.atan((LR * tanD) / WHEELBASE);
    car.r = (car.vx * Math.cos(beta) * tanD) / WHEELBASE;
    car.vy = car.vx * Math.tan(beta);
    car.alphaR = 0;
  }

  const cosP = Math.cos(car.psi);
  const sinP = Math.sin(car.psi);
  car.x += (car.vx * cosP - car.vy * sinP) * SIM_DT;
  car.y += (car.vx * sinP + car.vy * cosP) * SIM_DT;
  car.psi += car.r * SIM_DT;
  car.t += SIM_DT;
  car.stepCount += 1;

  // 6. Wall collision & finish detection
  const { maxAbsD, worstCorner } = evaluateCorners(car.x, car.y, car.psi);
  const clearance = TRACK_HALF_LANE - maxAbsD;
  car.clearance = clearance;
  if (clearance < car.minClearance) {
    car.minClearance = clearance;
  }

  if (maxAbsD > TRACK_HALF_LANE) {
    car.status = "crashed";
    car.crashS = trackArcLength(car.x, car.y);
    car.crashPoint = worstCorner;
    if (recordTrail) {
      car.trail.push({ x: car.x, y: car.y });
    }
    return;
  }

  if (car.x < 0 && car.y > 0) {
    car.status = "finished";
    car.finishTime = car.t;
    if (recordTrail) {
      car.trail.push({ x: car.x, y: car.y });
    }
    return;
  }

  if (car.t >= MAX_RUN_TIME) {
    car.status = "timeout";
    if (recordTrail) {
      car.trail.push({ x: car.x, y: car.y });
    }
    return;
  }

  if (recordTrail && car.stepCount % TRAIL_SAMPLE_INTERVAL === 0) {
    car.trail.push({ x: car.x, y: car.y });
  }
}

const calibrationCache = new Map<MassOption, OpenLoopCalibration>();

function evaluateOpenLoopCandidate(
  massGrams: MassOption,
  t1: number,
  t2: number,
): { finished: boolean; minClearance: number; score: number } {
  const nominalParams: SimParams = {
    massGrams,
    mu: 0.8,
    steerBiasDeg: 0,
    backlashDeg: 0,
    initialChargePct: 100,
    seed: 1,
    irEdgeSensor: false,
  };
  const car = createInitialCarState(100, 0);
  const dummyRandn = () => 0;
  const cal: OpenLoopCalibration = { t1, t2 };
  const maxSteps = Math.ceil(MAX_RUN_TIME / SIM_DT);

  for (let i = 0; i < maxSteps && car.status === "running"; i += 1) {
    stepVehiclePhysics(car, "open-loop", nominalParams, cal, dummyRandn, false);
  }

  if (car.status === "finished") {
    return {
      finished: true,
      minClearance: car.minClearance,
      score: 100 + car.minClearance,
    };
  }
  const sProgress = trackArcLength(car.x, car.y);
  return {
    finished: false,
    minClearance: car.minClearance,
    score: sProgress,
  };
}

function calibrateOpenLoop(massGrams: MassOption): OpenLoopCalibration {
  const cached = calibrationCache.get(massGrams);
  if (cached) return cached;

  // Estimate t1 directly by running straight until x crosses 5.0 m
  const nominalParams: SimParams = {
    massGrams,
    mu: 0.8,
    steerBiasDeg: 0,
    backlashDeg: 0,
    initialChargePct: 100,
    seed: 1,
    irEdgeSensor: false,
  };
  const probe = createInitialCarState(100, 0);
  const dummyRandn = () => 0;
  const straightOnly: OpenLoopCalibration = { t1: 99, t2: 99 };
  let approxT1 = 2.0;
  let speedAtEntry = 2.5;
  while (probe.status === "running" && probe.t < 6.0) {
    stepVehiclePhysics(probe, "open-loop", nominalParams, straightOnly, dummyRandn, false);
    if (probe.x >= TRACK_STRAIGHT_LEN) {
      approxT1 = probe.t;
      speedAtEntry = Math.max(probe.vx, 1.0);
      break;
    }
  }
  const approxDuration = Math.PI / speedAtEntry;

  // Coarse grid search around estimated (t1, duration), then local refinement
  let bestT1 = approxT1;
  let bestDur = approxDuration;
  let bestScore = -Infinity;

  for (let dt1 = -0.14; dt1 <= 0.141; dt1 += 0.02) {
    for (let ddur = -0.24; ddur <= 0.241; ddur += 0.02) {
      const t1 = Math.max(0.5, approxT1 + dt1);
      const dur = Math.max(0.5, approxDuration + ddur);
      const res = evaluateOpenLoopCandidate(massGrams, t1, t1 + dur);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestT1 = t1;
        bestDur = dur;
      }
    }
  }

  // Fine grid refinement (2 ms resolution)
  const centerT1 = bestT1;
  const centerDur = bestDur;
  for (let dt1 = -0.02; dt1 <= 0.021; dt1 += 0.002) {
    for (let ddur = -0.02; ddur <= 0.021; ddur += 0.002) {
      const t1 = centerT1 + dt1;
      const dur = centerDur + ddur;
      const res = evaluateOpenLoopCandidate(massGrams, t1, t1 + dur);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestT1 = t1;
        bestDur = dur;
      }
    }
  }

  const result: OpenLoopCalibration = {
    t1: Math.round(bestT1 * 1000) / 1000,
    t2: Math.round((bestT1 + bestDur) * 1000) / 1000,
  };
  calibrationCache.set(massGrams, result);
  return result;
}

function toTelemetry(car: InternalCarState): CarTelemetry {
  return {
    t: car.t,
    s: trackArcLength(car.x, car.y),
    x: car.x,
    y: car.y,
    psi: car.psi,
    vx: car.vx,
    vy: car.vy,
    r: car.r,
    vHat: car.vHat,
    u: car.u,
    vBatt: car.vBatt,
    soc: car.soc,
    deltaCmd: car.deltaCmd,
    delta: car.delta,
    psiHat: car.psiHat,
    psiRef: car.psiRef,
    eY: signedTrackDistance(car.x, car.y),
    eYHat: car.eYHat,
    alphaR: car.alphaR,
    clearance: car.clearance,
    minClearance: car.minClearance,
    phase: getTrackPhase(car.x, car.y, car.status === "finished"),
    status: car.status,
    finishTime: car.finishTime,
    crashS: car.crashS,
    crashPoint: car.crashPoint,
    trail: car.trail,
  };
}

export interface RobotCarSimulation {
  step(substeps?: number): SimulationSnapshot;
  advanceBy(seconds: number): SimulationSnapshot;
  runToCompletion(maxTime?: number): SimulationSnapshot;
  getSnapshot(): SimulationSnapshot;
}

export function createSimulation(rawParams: SimParams): RobotCarSimulation {
  const params: SimParams = {
    massGrams: rawParams.massGrams === 575 ? 575 : 850,
    mu: clip(rawParams.mu, 0.5, 0.95),
    steerBiasDeg: clip(rawParams.steerBiasDeg, -4, 4),
    backlashDeg: clip(rawParams.backlashDeg, 0, 3),
    initialChargePct: clip(rawParams.initialChargePct, 0, 100),
    seed: Math.trunc(rawParams.seed) || 1,
    irEdgeSensor: Boolean(rawParams.irEdgeSensor),
  };

  const calibration = calibrateOpenLoop(params.massGrams);
  const biasRad = params.steerBiasDeg * DEG_TO_RAD;
  const openLoop = createInitialCarState(params.initialChargePct, biasRad);
  const closedLoop = createInitialCarState(params.initialChargePct, biasRad);
  const openRandn = createNormalRng(params.seed);
  const closedRandn = createNormalRng(params.seed);
  let simTime = 0;

  const isDone = (): boolean => openLoop.status !== "running" && closedLoop.status !== "running";

  const getSnapshot = (): SimulationSnapshot => ({
    t: simTime,
    params,
    openLoop: toTelemetry(openLoop),
    closedLoop: toTelemetry(closedLoop),
    calibration,
    done: isDone(),
  });

  const step = (substeps = 1): SimulationSnapshot => {
    const count = Math.max(0, Math.trunc(substeps));
    for (let i = 0; i < count; i += 1) {
      if (isDone()) break;
      stepVehiclePhysics(openLoop, "open-loop", params, calibration, openRandn, true);
      stepVehiclePhysics(closedLoop, "closed-loop", params, calibration, closedRandn, true);
      simTime += SIM_DT;
    }
    return getSnapshot();
  };

  const advanceBy = (seconds: number): SimulationSnapshot => {
    const steps = Math.max(1, Math.round(seconds / SIM_DT));
    return step(steps);
  };

  const runToCompletion = (maxTime = MAX_RUN_TIME): SimulationSnapshot => {
    const maxSteps = Math.ceil(maxTime / SIM_DT);
    for (let i = 0; i < maxSteps && !isDone(); i += 1) {
      stepVehiclePhysics(openLoop, "open-loop", params, calibration, openRandn, true);
      stepVehiclePhysics(closedLoop, "closed-loop", params, calibration, closedRandn, true);
      simTime += SIM_DT;
    }
    return getSnapshot();
  };

  return { step, advanceBy, runToCompletion, getSnapshot };
}

export function runFullSimulation(params: SimParams, maxTime = MAX_RUN_TIME): SimulationSnapshot {
  return createSimulation(params).runToCompletion(maxTime);
}
