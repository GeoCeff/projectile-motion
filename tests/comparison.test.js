'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const vm = require('vm');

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
        setAttribute() {},
        focus() {},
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
  return sandbox;
}

function makeDefaultValues(overrides = {}) {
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

const {
  buildObjectComparisonRows,
  buildEnvironmentComparisonRows,
  buildComparisonTakeaway
} = loadAppContext();

let passed = 0;

function runTest(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

runTest('object comparison returns all four presets with expected drag ordering on Earth', () => {
  const values = makeDefaultValues();
  const rows = buildObjectComparisonRows(values);

  assert.equal(rows.length, 4);
  assert.deepEqual(Array.from(rows, (r) => r.key), ['baseball', 'tennis', 'pingpong', 'steel']);

  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(byKey.baseball.isCurrent, true);
  assert.equal(byKey.pingpong.isCurrent, false);

  for (const row of rows) {
    assert.ok(Number.isFinite(row.rangeNoDrag) && row.rangeNoDrag > 0);
    assert.ok(Number.isFinite(row.rangeDrag) && row.rangeDrag > 0 && row.rangeDrag <= row.rangeNoDrag);
    assert.ok(Number.isFinite(row.rangeLossPct) && row.rangeLossPct >= 0 && row.rangeLossPct < 100);
    assert.ok(Number.isFinite(row.flightDrag) && row.flightDrag > 0);
    assert.ok(Number.isFinite(row.terminalSpeed) && row.terminalSpeed > 0);
  }

  assert.ok(byKey.pingpong.rangeLossPct > byKey.tennis.rangeLossPct);
  assert.ok(byKey.tennis.rangeLossPct > byKey.baseball.rangeLossPct);
  assert.ok(byKey.baseball.rangeLossPct > byKey.steel.rangeLossPct);

  const takeaway = buildComparisonTakeaway('objects', rows, values);
  assert.ok(takeaway.includes('Ping Pong'));
  assert.ok(takeaway.includes('Steel Ball'));
});

runTest('object comparison shows zero drag loss when air density is zero', () => {
  const values = makeDefaultValues({ rho: 0, rho2: 0 });
  const rows = buildObjectComparisonRows(values);

  for (const row of rows) {
    assert.equal(row.rangeDrag, row.rangeNoDrag);
    assert.equal(row.rangeLossPct, 0);
    assert.equal(row.terminalSpeed, Infinity);
  }

  const takeaway = buildComparisonTakeaway('objects', rows, values);
  assert.ok(takeaway.includes('rho = 0'));
});

runTest('environment comparison shows expected range ordering and vacuum parity', () => {
  const values = makeDefaultValues();
  const rows = buildEnvironmentComparisonRows(values);

  assert.equal(rows.length, 4);
  assert.deepEqual(Array.from(rows, (r) => r.key), ['earth', 'moon', 'mars', 'vacuum']);

  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(byKey.earth.isCurrent, true);
  assert.equal(byKey.vacuum.rangeDrag, byKey.vacuum.rangeNoDrag);
  assert.equal(byKey.vacuum.rangeLossPct, 0);
  assert.equal(byKey.moon.rangeDrag, byKey.moon.rangeNoDrag);
  assert.ok(byKey.moon.rangeDrag > byKey.mars.rangeDrag);
  assert.ok(byKey.mars.rangeDrag > byKey.vacuum.rangeDrag);
  assert.ok(byKey.vacuum.rangeDrag > byKey.earth.rangeDrag);

  const takeaway = buildComparisonTakeaway('environments', rows, values);
  assert.ok(takeaway.includes('Moon'));
  assert.ok(takeaway.includes('Vacuum'));
});

runTest('comparison takeaways handle zero launch speed cleanly', () => {
  const values = makeDefaultValues({ v0: 0 });
  const objectRows = buildObjectComparisonRows(values);
  const envRows = buildEnvironmentComparisonRows(values);

  assert.ok(objectRows.every((r) => r.rangeNoDrag === 0 && r.rangeDrag === 0));
  assert.ok(buildComparisonTakeaway('objects', objectRows, values).includes('0 m/s'));
  assert.ok(buildComparisonTakeaway('environments', envRows, values).includes('0 m/s'));
});

runTest('comparison withholds unfinished simulations instead of ranking partial flights', () => {
  const values = makeDefaultValues({ v0: 40, dt2: 0.0005 });
  const rows = buildEnvironmentComparisonRows(values);
  const incomplete = rows.filter((row) => row.hitStepLimit);
  assert.ok(incomplete.length > 0);
  for (const row of incomplete) {
    assert.equal(row.rangeLossPct, null);
    assert.equal(row.completedFlight, false);
    if (row.dragHitStepLimit) assert.equal(row.flightDrag, null);
    if (row.noDragHitStepLimit) assert.equal(row.rangeNoDrag, null);
  }
  assert.match(buildComparisonTakeaway('environments', rows, values), /incomplete.*withheld/i);
});
console.log(`All ${passed} comparison tests passed.`);
