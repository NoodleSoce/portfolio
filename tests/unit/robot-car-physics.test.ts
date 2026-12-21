import assert from "node:assert/strict";
import test from "node:test";

import { runFullSimulation } from "../../src/scripts/robot-car-sim/physics.ts";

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
