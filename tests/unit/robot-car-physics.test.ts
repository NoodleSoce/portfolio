import assert from "node:assert/strict";
import test from "node:test";

import type { CarTelemetry, SimParams } from "../../src/scripts/robot-car-sim/physics.ts";
import {
  createSimulation,
  runFullSimulation,
  SIM_DT,
} from "../../src/scripts/robot-car-sim/physics.ts";

const DEG_TO_RAD = Math.PI / 180;

function assertFiniteTelemetry(car: CarTelemetry, label: string): void {
  const numericFields: readonly [string, number][] = [
    ["t", car.t],
    ["s", car.s],
    ["x", car.x],
    ["y", car.y],
    ["psi", car.psi],
    ["vx", car.vx],
    ["vy", car.vy],
    ["r", car.r],
    ["vHat", car.vHat],
    ["u", car.u],
    ["vBatt", car.vBatt],
    ["soc", car.soc],
    ["deltaCmd", car.deltaCmd],
    ["delta", car.delta],
    ["psiHat", car.psiHat],
    ["psiRef", car.psiRef],
    ["eY", car.eY],
    ["eYHat", car.eYHat],
    ["alphaR", car.alphaR],
    ["clearance", car.clearance],
    ["minClearance", car.minClearance],
  ];

  for (const [field, value] of numericFields) {
    assert.ok(Number.isFinite(value), `${label}.${field} must be finite (got ${value})`);
  }

  if (car.finishTime !== null) {
    assert.ok(Number.isFinite(car.finishTime), `${label}.finishTime must be finite`);
  }
  if (car.crashS !== null) {
    assert.ok(Number.isFinite(car.crashS), `${label}.crashS must be finite`);
  }
  if (car.crashPoint !== null) {
    assert.ok(Number.isFinite(car.crashPoint.x), `${label}.crashPoint.x must be finite`);
    assert.ok(Number.isFinite(car.crashPoint.y), `${label}.crashPoint.y must be finite`);
  }

  assert.ok(car.trail.length > 0, `${label}.trail should be non-empty`);
  for (const point of car.trail) {
    assert.ok(Number.isFinite(point.x), `${label}.trail.x must be finite`);
    assert.ok(Number.isFinite(point.y), `${label}.trail.y must be finite`);
  }

  assert.ok(car.vBatt >= 9.0, `${label}.vBatt must stay >= 9.0 V (got ${car.vBatt})`);
  assert.ok(car.soc >= 0 && car.soc <= 1, `${label}.soc must stay in [0, 1] (got ${car.soc})`);
  assert.ok(car.u >= 0 && car.u <= 1, `${label}.u must stay in [0, 1] (got ${car.u})`);
  assert.ok(
    car.status === "finished" || car.status === "crashed" || car.status === "timeout",
    `${label}.status should reach a terminal state (got ${car.status})`,
  );
}

test("robot car nominal calibration finishes open-loop and closed-loop cleanly for 850 g and 575 g", () => {
  for (const massGrams of [850, 575] as const) {
    const nominal = runFullSimulation({
      massGrams,
      mu: 0.8,
      steerBiasDeg: 0,
      backlashDeg: 0,
      initialChargePct: 100,
      seed: 1,
      irEdgeSensor: false,
    });

    assert.equal(
      nominal.openLoop.status,
      "finished",
      `Nominal open-loop should finish for ${massGrams}g`,
    );
    assert.ok(nominal.openLoop.x < 0);
    assert.ok(nominal.openLoop.y > 0);
    assert.notEqual(nominal.openLoop.finishTime, null);
    assert.ok(
      nominal.openLoop.minClearance >= 0.3,
      `Nominal open-loop min clearance should be >= 0.30 m for ${massGrams}g`,
    );

    assert.equal(nominal.closedLoop.status, "finished");
    assert.notEqual(nominal.closedLoop.finishTime, null);
  }
});

test("robot car physics acceptance: seed 1 disturbance crashes open-loop and finishes closed-loop for 850 g and 575 g", () => {
  for (const massGrams of [850, 575] as const) {
    for (const irEdgeSensor of [true, false] as const) {
      const params = {
        massGrams,
        mu: 0.6,
        steerBiasDeg: 2,
        backlashDeg: 3,
        initialChargePct: 70,
        seed: 1,
        irEdgeSensor,
      };
      const runA = runFullSimulation(params);
      const runB = runFullSimulation(params);

      assert.equal(runA.openLoop.crashS, runB.openLoop.crashS);
      assert.equal(runA.closedLoop.finishTime, runB.closedLoop.finishTime);
      assert.equal(runA.closedLoop.minClearance, runB.closedLoop.minClearance);

      assert.equal(
        runA.openLoop.status,
        "crashed",
        `Open-loop should hit wall for ${massGrams}g (IR=${irEdgeSensor})`,
      );
      assert.ok(runA.openLoop.minClearance < 0);
      assert.notEqual(runA.openLoop.crashPoint, null);

      assert.equal(
        runA.closedLoop.status,
        "finished",
        `Closed-loop should finish for ${massGrams}g (IR=${irEdgeSensor})`,
      );
      assert.ok(runA.closedLoop.x < 0);
      assert.ok(runA.closedLoop.y > 0);
      assert.notEqual(runA.closedLoop.finishTime, null);
      assert.ok(
        runA.closedLoop.minClearance >= 0.1,
        `Closed-loop min clearance should be >= 0.10 m for ${massGrams}g (IR=${irEdgeSensor})`,
      );
    }
  }
});

test("battery voltage sags under load and SoC is monotonically non-increasing for 100% vs 30% charge", () => {
  const baseParams: Omit<SimParams, "initialChargePct"> = {
    massGrams: 575,
    mu: 0.8,
    steerBiasDeg: 0,
    backlashDeg: 0,
    seed: 1,
    irEdgeSensor: true,
  };

  const fullSim = createSimulation({ ...baseParams, initialChargePct: 100 });
  const lowSim = createSimulation({ ...baseParams, initialChargePct: 30 });

  let fullSnap = fullSim.getSnapshot();
  let lowSnap = lowSim.getSnapshot();

  assert.ok(Math.abs(fullSnap.openLoop.vBatt - 12.6) < 1e-9);
  assert.ok(Math.abs(lowSnap.openLoop.vBatt - 11.55) < 1e-9);
  assert.equal(fullSnap.openLoop.soc, 1);
  assert.equal(lowSnap.openLoop.soc, 0.3);

  const initialFullOlSoc = fullSnap.openLoop.soc;
  const initialFullClSoc = fullSnap.closedLoop.soc;
  const initialLowOlSoc = lowSnap.openLoop.soc;
  const initialLowClSoc = lowSnap.closedLoop.soc;

  for (let i = 0; i < 20; i += 1) {
    const nextFull = fullSim.advanceBy(0.1);
    const nextLow = lowSim.advanceBy(0.1);

    for (const [prev, curr, label] of [
      [fullSnap.openLoop, nextFull.openLoop, "100% open-loop"],
      [fullSnap.closedLoop, nextFull.closedLoop, "100% closed-loop"],
      [lowSnap.openLoop, nextLow.openLoop, "30% open-loop"],
      [lowSnap.closedLoop, nextLow.closedLoop, "30% closed-loop"],
    ] as const) {
      assert.ok(curr.soc <= prev.soc, `${label} SoC must be monotonically non-increasing`);
      assert.ok(curr.vBatt >= 9.0, `${label} voltage must remain >= 9.0 V`);
      if (curr.u > 0) {
        const voc = 11.1 + 1.5 * curr.soc;
        assert.ok(
          curr.vBatt < voc,
          `${label} should sag below open-circuit voltage under load (vBatt=${curr.vBatt}, voc=${voc})`,
        );
      }
    }

    assert.ok(
      nextLow.openLoop.vBatt < nextFull.openLoop.vBatt,
      "30% charge pack voltage should stay lower than 100% charge under open-loop load",
    );
    assert.ok(
      nextLow.closedLoop.vBatt < nextFull.closedLoop.vBatt,
      "30% charge pack voltage should stay lower than 100% charge under closed-loop load",
    );

    fullSnap = nextFull;
    lowSnap = nextLow;
  }

  assert.ok(fullSnap.openLoop.soc < initialFullOlSoc);
  assert.ok(fullSnap.closedLoop.soc < initialFullClSoc);
  assert.ok(lowSnap.openLoop.soc < initialLowOlSoc);
  assert.ok(lowSnap.closedLoop.soc < initialLowClSoc);

  // Lower battery voltage slows open-loop acceleration while closed-loop raises throttle via feedforward
  assert.ok(lowSnap.openLoop.vx < fullSnap.openLoop.vx);
  assert.ok(lowSnap.openLoop.s < fullSnap.openLoop.s);
  assert.ok(lowSnap.closedLoop.u > fullSnap.closedLoop.u);
});

test("steering static bias curves straight runs symmetrically and linkage backlash produces deadband hysteresis", () => {
  // 1. Static steer bias on Straight 1 (t = 1.5 s, openLoop.deltaCmd === 0)
  const biasBase: Omit<SimParams, "steerBiasDeg"> = {
    massGrams: 850,
    mu: 0.8,
    backlashDeg: 0,
    initialChargePct: 100,
    seed: 1,
    irEdgeSensor: false,
  };

  const zeroBias = createSimulation({ ...biasBase, steerBiasDeg: 0 }).advanceBy(1.5);
  const posBias = createSimulation({ ...biasBase, steerBiasDeg: 2 }).advanceBy(1.5);
  const negBias = createSimulation({ ...biasBase, steerBiasDeg: -2 }).advanceBy(1.5);

  assert.ok(Math.abs(zeroBias.openLoop.delta) < 1e-12);
  assert.ok(Math.abs(zeroBias.openLoop.psi) < 1e-12);
  assert.ok(Math.abs(zeroBias.openLoop.eY) < 1e-12);

  assert.ok(Math.abs(posBias.openLoop.delta - 2 * DEG_TO_RAD) < 1e-9);
  assert.ok(Math.abs(negBias.openLoop.delta + 2 * DEG_TO_RAD) < 1e-9);
  assert.ok(posBias.openLoop.psi > 0.05);
  assert.ok(posBias.openLoop.eY < -0.05);
  assert.ok(negBias.openLoop.psi < -0.05);
  assert.ok(negBias.openLoop.eY > 0.05);
  assert.ok(Math.abs(posBias.openLoop.psi + negBias.openLoop.psi) < 1e-9);
  assert.ok(Math.abs(posBias.openLoop.eY + negBias.openLoop.eY) < 1e-9);

  // 2. Linkage backlash lag during hairpin entry and residual hysteresis after steering returns to 0
  const backlash1Rad = 1 * DEG_TO_RAD;
  const backlash3Rad = 3 * DEG_TO_RAD;
  const backlashBase: Omit<SimParams, "backlashDeg"> = {
    massGrams: 850,
    mu: 0.95,
    steerBiasDeg: 0,
    initialChargePct: 100,
    seed: 1,
    irEdgeSensor: false,
  };
  const noBacklashSim = createSimulation({ ...backlashBase, backlashDeg: 0 });
  const backlash1Sim = createSimulation({ ...backlashBase, backlashDeg: 1 });
  const backlash3Sim = createSimulation({ ...backlashBase, backlashDeg: 3 });

  // Before hairpin turn (t = 2.0 s): all cars command 0 and steer 0
  const preNo = noBacklashSim.advanceBy(2.0);
  const pre1 = backlash1Sim.advanceBy(2.0);
  const pre3 = backlash3Sim.advanceBy(2.0);
  assert.equal(preNo.openLoop.deltaCmd, 0);
  assert.equal(pre1.openLoop.deltaCmd, 0);
  assert.equal(pre3.openLoop.deltaCmd, 0);
  assert.ok(Math.abs(preNo.openLoop.delta) < 1e-12);
  assert.ok(Math.abs(pre1.openLoop.delta) < 1e-12);
  assert.ok(Math.abs(pre3.openLoop.delta) < 1e-12);

  // Mid-hairpin turn (t = 3.6 s, after t1 = 3.051 s): backlash lags servo by exactly backlashRad
  const midNo = noBacklashSim.advanceBy(1.6);
  const mid1 = backlash1Sim.advanceBy(1.6);
  const mid3 = backlash3Sim.advanceBy(1.6);
  assert.equal(midNo.openLoop.status, "running");
  assert.equal(mid1.openLoop.status, "running");
  assert.equal(mid3.openLoop.status, "running");
  assert.ok(midNo.openLoop.deltaCmd > 0.2);
  assert.ok(Math.abs(midNo.openLoop.delta - midNo.openLoop.deltaCmd) < 1e-6);
  assert.ok(
    Math.abs(mid1.openLoop.deltaCmd - mid1.openLoop.delta - backlash1Rad) < 1e-6,
    "1 deg backlash linkage should trail turn-in steering command by 1 deg",
  );
  assert.ok(
    Math.abs(mid3.openLoop.deltaCmd - mid3.openLoop.delta - backlash3Rad) < 1e-6,
    "3 deg backlash linkage should trail turn-in steering command by 3 deg",
  );

  // Just after hairpin exit (t = 4.70 s, after t2 = 4.627 s + servo slew): command returns to 0,
  // zero-backlash returns to 0 while 1 deg backlash retains +1 deg residual hysteresis.
  const postNo = noBacklashSim.advanceBy(1.1);
  const post1 = backlash1Sim.advanceBy(1.1);
  assert.equal(postNo.openLoop.status, "running");
  assert.equal(post1.openLoop.status, "running");
  assert.equal(postNo.openLoop.deltaCmd, 0);
  assert.equal(post1.openLoop.deltaCmd, 0);
  assert.ok(Math.abs(postNo.openLoop.delta) < 1e-6);
  assert.ok(
    Math.abs(post1.openLoop.delta - backlash1Rad) < 1e-6,
    "Backlash linkage should retain +backlashRad residual hysteresis after returning deltaCmd to 0",
  );
});

test("IR edge sensor ON yields measurable centering and clearance improvement over OFF under lateral disturbance", () => {
  const baseParams: Omit<SimParams, "irEdgeSensor"> = {
    massGrams: 850,
    mu: 0.6,
    steerBiasDeg: 2,
    backlashDeg: 3,
    initialChargePct: 70,
    seed: 1,
  };

  const measureRun = (irEdgeSensor: boolean) => {
    const sim = createSimulation({ ...baseParams, irEdgeSensor });
    let maxAbsEy = 0;
    let snap = sim.getSnapshot();
    while (!snap.done) {
      snap = sim.step(12);
      const absEy = Math.abs(snap.closedLoop.eY);
      if (absEy > maxAbsEy) {
        maxAbsEy = absEy;
      }
    }
    return { snap, maxAbsEy };
  };

  const withIr = measureRun(true);
  const withoutIr = measureRun(false);

  assert.equal(withIr.snap.closedLoop.status, "finished");
  assert.equal(withoutIr.snap.closedLoop.status, "finished");
  assert.ok(
    withIr.snap.closedLoop.minClearance > withoutIr.snap.closedLoop.minClearance + 0.02,
    `Expected IR ON minClearance (${withIr.snap.closedLoop.minClearance.toFixed(4)}m) to beat IR OFF (${withoutIr.snap.closedLoop.minClearance.toFixed(4)}m) by > 2 cm`,
  );
  assert.ok(
    withIr.maxAbsEy < withoutIr.maxAbsEy - 0.02,
    `Expected IR ON peak |eY| (${withIr.maxAbsEy.toFixed(4)}m) to beat IR OFF (${withoutIr.maxAbsEy.toFixed(4)}m) by > 2 cm`,
  );
});

test("extreme valid parameter bounds terminate cleanly with finite, NaN-free telemetry and no infinite loops", () => {
  for (const massGrams of [850, 575] as const) {
    for (const irEdgeSensor of [true, false] as const) {
      const snapshot = runFullSimulation({
        massGrams,
        mu: 0.5,
        steerBiasDeg: -4,
        backlashDeg: 3,
        initialChargePct: 0,
        seed: 42,
        irEdgeSensor,
      });

      assert.equal(snapshot.done, true);
      assert.ok(Number.isFinite(snapshot.t));
      assert.ok(snapshot.t > 0 && snapshot.t <= 15.0 + SIM_DT);
      assertFiniteTelemetry(
        snapshot.openLoop,
        `extreme openLoop (${massGrams}g, IR=${irEdgeSensor})`,
      );
      assertFiniteTelemetry(
        snapshot.closedLoop,
        `extreme closedLoop (${massGrams}g, IR=${irEdgeSensor})`,
      );
    }
  }
});

test("advanceBy(0.5) matches incremental step(1) and batched step() determinism bit-for-bit for the same seed", () => {
  const params: SimParams = {
    massGrams: 850,
    mu: 0.6,
    steerBiasDeg: 2,
    backlashDeg: 3,
    initialChargePct: 70,
    seed: 7,
    irEdgeSensor: true,
  };

  const simAdvance = createSimulation(params);
  const simStepOne = createSimulation(params);
  const simStepBatch = createSimulation(params);
  const stepsPerHalfSec = Math.round(0.5 / SIM_DT);

  for (let interval = 0; interval < 3; interval += 1) {
    const snapAdvance = simAdvance.advanceBy(0.5);
    let snapStepOne = simStepOne.getSnapshot();
    for (let i = 0; i < stepsPerHalfSec; i += 1) {
      snapStepOne = simStepOne.step(1);
    }
    const snapStepBatch = simStepBatch.step(stepsPerHalfSec);

    assert.deepEqual(snapAdvance, snapStepOne);
    assert.deepEqual(snapAdvance, snapStepBatch);
  }
});
