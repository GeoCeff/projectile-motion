'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SERIES_KEYS = ['t', 'yNoDrag', 'vNoDrag', 'aNoDrag', 'yDrag', 'vDrag', 'aDrag'];
const MAX_ITERATIONS = 50000;
const FALL_LIMIT_ERROR = 'Use a larger time step or shorter duration so the simulation can finish quickly.';

function loadAppContext() {
  const appPath = path.resolve(__dirname, '..', 'mobile_app', 'app.js');
  const source = fs.readFileSync(appPath, 'utf8');

  const elements = new Map();
  const makeClassList = () => ({
    toggle() {},
    add() {},
    remove() {}
  });
  const getElement = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        value: '',
        textContent: '',
        innerHTML: '',
        checked: false,
        dataset: {},
        classList: makeClassList(),
        addEventListener() {},
        getContext() {
          return {};
        }
      });
    }
    return elements.get(id);
  };

  function MockChart(context, config) {
    this.canvas = { toBlob() {} };
    this.config = config;
    this.data = config.data;
    this.options = config.options;
  }
  MockChart.defaults = { font: {}, color: '' };
  MockChart.register = () => {};

  const sandbox = {
    Chart: MockChart,
    document: {
      getElementById: getElement,
      querySelectorAll: () => []
    },
    window: {
      location: {
        href: 'http://localhost/mobile_app/index.html',
        hash: '',
        pathname: '/mobile_app/index.html'
      },
      history: { replaceState() {} },
      setTimeout() {
        return 0;
      },
      clearTimeout() {},
      setInterval() {
        return 0;
      },
      clearInterval() {},
      prompt() {},
      navigator: {}
    },
    URL,
    URLSearchParams
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: appPath });
  assert.equal(typeof sandbox.simulateFall, 'function', 'simulateFall must exist in mobile_app/app.js');
  assert.equal(typeof sandbox.validateInputs, 'function', 'validateInputs must exist in mobile_app/app.js');
  return sandbox;
}

function makeValidInputs(overrides = {}) {
  return Object.assign({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 1.2,
    gravity: 9.8,
    tMax: 5,
    dt: 0.01,
    v0: 20,
    angle: 45,
    mass2: 0.145,
    radius2: 0.0366,
    dragCoeff2: 0.5,
    rho2: 1.2,
    gravity2: 9.8,
    dt2: 0.01
  }, overrides);
}

function assertValidation(result, expectedValid, expectedMessage, label) {
  assert.equal(result.valid, expectedValid, `${label}: expected valid=${expectedValid}`);
  assert.equal(result.message, expectedMessage, `${label}: unexpected message`);
}

function assertFiniteEqualLength(result) {
  const expectedLength = result.t.length;
  assert.ok(expectedLength >= 1, 'Expected at least one sample');
  assert.ok(expectedLength <= MAX_ITERATIONS, `Expected <= ${MAX_ITERATIONS} samples, got ${expectedLength}`);

  for (const key of SERIES_KEYS) {
    assert.ok(Array.isArray(result[key]), `${key} must be an array`);
    assert.equal(result[key].length, expectedLength, `${key} length must match t length`);
    for (let i = 0; i < result[key].length; i += 1) {
      assert.ok(Number.isFinite(result[key][i]), `${key}[${i}] must be finite, got ${result[key][i]}`);
    }
  }

  for (let i = 1; i < result.t.length; i += 1) {
    assert.ok(result.t[i] > result.t[i - 1], `t must strictly increase at index ${i}`);
  }
}

function assertInitialAndEndpoint(result, tMax, gravity) {
  assertFiniteEqualLength(result);
  assert.ok(result.t.length >= 2, 'Expected at least t=0 and endpoint samples');

  assert.equal(result.t[0], 0, 'First time sample must be 0');
  assert.equal(result.yNoDrag[0], 0, 'Initial no-drag position must be 0');
  assert.equal(result.vNoDrag[0], 0, 'Initial no-drag velocity must be 0');
  assert.equal(result.aNoDrag[0], -gravity, 'Initial no-drag acceleration must be -gravity');
  assert.equal(result.yDrag[0], 0, 'Initial drag position must be 0');
  assert.equal(result.vDrag[0], 0, 'Initial drag velocity must be 0');
  assert.equal(result.aDrag[0], -gravity, 'Initial drag acceleration must be -gravity');

  assert.equal(result.t[result.t.length - 1], tMax, `Final time sample must equal tMax (${tMax})`);
}

function assertNear(actual, expected, tolerance, label) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

const { simulateFall, validateInputs } = loadAppContext();
let passed = 0;

function runTest(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

runTest('records exact t=0 state before advancing first step', () => {
  const result = simulateFall({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 1.2,
    gravity: 9.8,
    tMax: 2,
    dt: 0.01
  });

  assertInitialAndEndpoint(result, 2, 9.8);
  assert.equal(result.t.length, 201);
  assertNear(result.t[1], 0.01, 1e-12, 't[1]');
  assertNear(result.vNoDrag[1], -0.098, 1e-12, 'vNoDrag[1]');
  assertNear(result.yNoDrag[1], -0.00098, 1e-12, 'yNoDrag[1]');
  assert.equal(result.vDrag[1], result.vNoDrag[1], 'First velocity step has zero initial drag');
  assert.equal(result.yDrag[1], result.yNoDrag[1], 'First position step has zero initial drag');
  assert.ok(result.aDrag[1] > result.aNoDrag[1], 'Drag opposes downward acceleration after velocity builds');
});

runTest('handles non-integer tMax/dt with exact endpoint and shortened last step', () => {
  const r1 = simulateFall({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 1.2,
    gravity: 9.8,
    tMax: 1,
    dt: 0.3
  });
  assertInitialAndEndpoint(r1, 1, 9.8);
  assert.equal(r1.t.length, 5);
  const expectedTimes = [0, 0.3, 0.6, 0.9, 1];
  for (let i = 0; i < expectedTimes.length; i += 1) {
    assertNear(r1.t[i], expectedTimes[i], 1e-12, `t[${i}]`);
  }
  const lastStep1 = r1.t[r1.t.length - 1] - r1.t[r1.t.length - 2];
  assert.ok(lastStep1 > 0 && lastStep1 < 0.3, `Expected shortened last step, got ${lastStep1}`);
  assertNear(lastStep1, 0.1, 1e-12, 'last step for tMax=1, dt=0.3');
  assertNear(r1.vNoDrag[r1.vNoDrag.length - 1], -9.8, 1e-12, 'vNoDrag at t=1');

  const r2 = simulateFall({
    mass: 0.057,
    radius: 0.0335,
    dragCoeff: 0.55,
    rho: 1.2,
    gravity: 9.8,
    tMax: 2,
    dt: 0.07
  });
  assertInitialAndEndpoint(r2, 2, 9.8);
  assert.equal(r2.t.length, 30);
  const lastStep2 = r2.t[r2.t.length - 1] - r2.t[r2.t.length - 2];
  assertNear(lastStep2, 0.04, 1e-12, 'last step for tMax=2, dt=0.07');
  assertNear(r2.vNoDrag[r2.vNoDrag.length - 1], -19.6, 1e-12, 'vNoDrag at t=2');
});

runTest('avoids IEEE-754 overshoot on decimal ratios', () => {
  const cases = [
    { tMax: 0.3, dt: 0.1, expectedLength: 4 },
    { tMax: 0.55, dt: 0.01, expectedLength: 56 },
    { tMax: 0.14, dt: 0.02, expectedLength: 8 }
  ];

  for (const item of cases) {
    const result = simulateFall({
      mass: 0.145,
      radius: 0.0366,
      dragCoeff: 0.5,
      rho: 1.2,
      gravity: 9.8,
      tMax: item.tMax,
      dt: item.dt
    });
    assertInitialAndEndpoint(result, item.tMax, 9.8);
    assert.equal(
      result.t.length,
      item.expectedLength,
      `Unexpected sample count for tMax=${item.tMax}, dt=${item.dt}`
    );
  }
});

runTest('matches ideal and vacuum behavior exactly and tracks kinematics closely', () => {
  const vacuum = simulateFall({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 0,
    gravity: 9.8,
    tMax: 3.1,
    dt: 0.1
  });
  assertInitialAndEndpoint(vacuum, 3.1, 9.8);
  for (let i = 0; i < vacuum.t.length; i += 1) {
    assert.equal(vacuum.yDrag[i], vacuum.yNoDrag[i], `vacuum y mismatch at ${i}`);
    assert.equal(vacuum.vDrag[i], vacuum.vNoDrag[i], `vacuum v mismatch at ${i}`);
    assert.equal(vacuum.aDrag[i], vacuum.aNoDrag[i], `vacuum a mismatch at ${i}`);
  }

  const zeroDragCoeff = simulateFall({
    mass: 0.057,
    radius: 0.0335,
    dragCoeff: 0,
    rho: 1.2,
    gravity: 1.62,
    tMax: 2.5,
    dt: 0.05
  });
  assertInitialAndEndpoint(zeroDragCoeff, 2.5, 1.62);
  for (let i = 0; i < zeroDragCoeff.t.length; i += 1) {
    assert.equal(zeroDragCoeff.yDrag[i], zeroDragCoeff.yNoDrag[i], `zero-C y mismatch at ${i}`);
    assert.equal(zeroDragCoeff.vDrag[i], zeroDragCoeff.vNoDrag[i], `zero-C v mismatch at ${i}`);
    assert.equal(zeroDragCoeff.aDrag[i], zeroDragCoeff.aNoDrag[i], `zero-C a mismatch at ${i}`);
  }

  const idealCheck = simulateFall({
    mass: 0.5,
    radius: 0.025,
    dragCoeff: 0,
    rho: 0,
    gravity: 9.8,
    tMax: 3,
    dt: 0.01
  });
  assertInitialAndEndpoint(idealCheck, 3, 9.8);
  const positionTolerance = 0.5 * 9.8 * 3 * 0.01 + 1e-9;
  for (let i = 0; i < idealCheck.t.length; i += 1) {
    const t = idealCheck.t[i];
    assertNear(idealCheck.aNoDrag[i], -9.8, 1e-12, `aNoDrag[${i}]`);
    assertNear(idealCheck.vNoDrag[i], -9.8 * t, 1e-12, `vNoDrag[${i}]`);
    assertNear(idealCheck.yNoDrag[i], -0.5 * 9.8 * t * t, positionTolerance, `yNoDrag[${i}]`);
  }
});

runTest('preserves quadratic drag classroom behavior with finite values across presets', () => {
  const classroomCases = [
    { name: 'baseball earth', mass: 0.145, radius: 0.0366, dragCoeff: 0.5, rho: 1.2, gravity: 9.8, tMax: 5, dt: 0.01 },
    { name: 'tennis earth', mass: 0.057, radius: 0.0335, dragCoeff: 0.55, rho: 1.2, gravity: 9.8, tMax: 4.3, dt: 0.02 },
    { name: 'pingpong earth', mass: 0.0027, radius: 0.02, dragCoeff: 0.47, rho: 1.2, gravity: 9.8, tMax: 3.5, dt: 0.01 },
    { name: 'steel mars', mass: 0.5, radius: 0.025, dragCoeff: 0.47, rho: 0.02, gravity: 3.71, tMax: 6, dt: 0.05 }
  ];

  for (const params of classroomCases) {
    const result = simulateFall(params);
    assertInitialAndEndpoint(result, params.tMax, params.gravity);

    const area = Math.PI * params.radius * params.radius;
    const vTerm = Math.sqrt((2 * params.mass * params.gravity) / (params.dragCoeff * params.rho * area));
    const last = result.t.length - 1;

    assert.ok(result.yDrag[last] > result.yNoDrag[last], `${params.name}: drag should reduce fall distance`);
    assert.ok(result.vDrag[last] > result.vNoDrag[last], `${params.name}: drag should reduce downward speed`);
    assert.ok(result.aDrag[last] > result.aNoDrag[last], `${params.name}: drag should reduce downward acceleration`);
    assert.ok(Math.abs(result.vDrag[last]) < vTerm, `${params.name}: speed should remain below terminal speed`);

    for (let i = 0; i < result.t.length; i += 1) {
      const v = result.vDrag[i];
      const expectedA = -params.gravity - (0.5 * params.dragCoeff * params.rho * area * v * Math.abs(v)) / params.mass;
      assertNear(result.aDrag[i], expectedA, 1e-12, `${params.name} aDrag[${i}]`);
    }
  }
});

runTest('respects maxIterations bound and handles single-step durations', () => {
  const bounded = simulateFall({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 1.2,
    gravity: 9.8,
    tMax: 1000,
    dt: 0.01
  });
  assertFiniteEqualLength(bounded);
  assert.equal(bounded.t.length, MAX_ITERATIONS);
  assert.equal(bounded.t[0], 0);
  assert.ok(bounded.t[bounded.t.length - 1] < 1000);

  const exactSingle = simulateFall({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 1.2,
    gravity: 9.8,
    tMax: 0.5,
    dt: 0.5
  });
  assertInitialAndEndpoint(exactSingle, 0.5, 9.8);
  assert.equal(exactSingle.t.length, 2);

  const clampedSingle = simulateFall({
    mass: 0.145,
    radius: 0.0366,
    dragCoeff: 0.5,
    rho: 1.2,
    gravity: 9.8,
    tMax: 0.25,
    dt: 0.5
  });
  assertInitialAndEndpoint(clampedSingle, 0.25, 9.8);
  assert.equal(clampedSingle.t.length, 2);
});

runTest('validates maxIterations - 1 free-fall step boundary with integrator tolerance', () => {
  const dt = 0.01;
  const maxReachable = (MAX_ITERATIONS - 1) * dt;
  const timeEpsilon = Math.max(dt * 1e-9, Number.EPSILON * Math.max(1, maxReachable) * 16);

  const exactLimit = makeValidInputs({ tMax: maxReachable, dt });
  assertValidation(validateInputs(exactLimit), true, '', 'exact maxIterations-1');
  const exactResult = simulateFall(exactLimit);
  assertInitialAndEndpoint(exactResult, maxReachable, exactLimit.gravity);
  assert.equal(exactResult.t.length, MAX_ITERATIONS);

  const withinTolerance = makeValidInputs({ tMax: maxReachable + timeEpsilon * 0.5, dt });
  assertValidation(validateInputs(withinTolerance), true, '', 'within dt-based tolerance');
  const toleratedResult = simulateFall(withinTolerance);
  assertInitialAndEndpoint(toleratedResult, withinTolerance.tMax, withinTolerance.gravity);
  assert.equal(toleratedResult.t.length, MAX_ITERATIONS);

  const beyondTolerance = makeValidInputs({ tMax: maxReachable + timeEpsilon * 2, dt });
  assertValidation(validateInputs(beyondTolerance), false, FALL_LIMIT_ERROR, 'beyond dt-based tolerance');

  const exactMaxIterations = makeValidInputs({ tMax: MAX_ITERATIONS * dt, dt });
  assertValidation(validateInputs(exactMaxIterations), false, FALL_LIMIT_ERROR, 'tMax/dt equals maxIterations');

  const decimalExact = makeValidInputs({ tMax: 4999.9, dt: 0.1 });
  assertValidation(validateInputs(decimalExact), true, '', 'decimal exact maxIterations-1');
  const decimalOver = makeValidInputs({ tMax: 5000, dt: 0.1 });
  assertValidation(validateInputs(decimalOver), false, FALL_LIMIT_ERROR, 'decimal maxIterations');

  const smallDt = 1e-6;
  const smallMaxReachable = (MAX_ITERATIONS - 1) * smallDt;
  const smallEpsilon = Math.max(smallDt * 1e-9, Number.EPSILON * Math.max(1, smallMaxReachable) * 16);

  const smallWithin = makeValidInputs({ tMax: smallMaxReachable + smallEpsilon * 0.5, dt: smallDt });
  assertValidation(validateInputs(smallWithin), true, '', 'within EPSILON-based tolerance');
  const smallResult = simulateFall(smallWithin);
  assertInitialAndEndpoint(smallResult, smallWithin.tMax, smallWithin.gravity);
  assert.equal(smallResult.t.length, MAX_ITERATIONS);

  const smallBeyond = makeValidInputs({ tMax: smallMaxReachable + smallEpsilon * 2, dt: smallDt });
  assertValidation(validateInputs(smallBeyond), false, FALL_LIMIT_ERROR, 'beyond EPSILON-based tolerance');

  const smallAtMaxIterations = makeValidInputs({ tMax: MAX_ITERATIONS * smallDt, dt: smallDt });
  assertValidation(validateInputs(smallAtMaxIterations), false, FALL_LIMIT_ERROR, 'small dt at maxIterations');
});

console.log(`All ${passed} free-fall tests passed.`);
