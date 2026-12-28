const maxIterations = 50000;

const chartColors = {
  blue: '#2d70b3',
  blueFill: 'rgba(45, 112, 179, 0.12)',
  red: '#c74440',
  redFill: 'rgba(199, 68, 64, 0.12)',
  text: '#202124',
  muted: '#667085',
  grid: 'rgba(102, 112, 133, 0.18)'
};

const defaultValues = {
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
};

const presets = {
  baseball: { mass: 0.145, radius: 0.0366, dragCoeff: 0.5, v0: 20, angle: 45 },
  tennis: { mass: 0.057, radius: 0.0335, dragCoeff: 0.55, v0: 18, angle: 42 },
  pingpong: { mass: 0.0027, radius: 0.02, dragCoeff: 0.47, v0: 12, angle: 50 },
  steel: { mass: 0.5, radius: 0.025, dragCoeff: 0.47, v0: 22, angle: 40 }
};

const environments = {
  earth: { rho: 1.2, gravity: 9.8 },
  moon: { rho: 0, gravity: 1.62 },
  mars: { rho: 0.02, gravity: 3.71 },
  vacuum: { rho: 0, gravity: 9.8 }
};

const presetLabels = {
  baseball: 'Baseball',
  tennis: 'Tennis Ball',
  pingpong: 'Ping Pong',
  steel: 'Steel Ball'
};

const environmentLabels = {
  earth: 'Earth',
  moon: 'Moon',
  mars: 'Mars',
  vacuum: 'Vacuum'
};

const inputIds = Object.keys(defaultValues);
const lastResults = { fall: null, projectile: null };
const chartsByCanvasId = {};
const animationState = { playing: false, timer: null, time: 0 };
const comparisonLabState = {
  mode: 'objects',
  isStale: false,
  lastRenderedKey: null,
  cache: {
    objects: { projectileKey: null, projectileByKey: null, fallKey: null, fallByKey: null },
    environments: { projectileKey: null, projectileByKey: null, fallKey: null, fallByKey: null }
  }
};
let autoRunTimer = null;

Chart.defaults.font.family = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
Chart.defaults.color = chartColors.muted;
Chart.register({
  id: 'canvasBackground',
  beforeDraw(chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
});

function getArea(radius) {
  return Math.PI * radius * radius;
}

function getTerminalVelocity({ mass, radius, dragCoeff, rho, gravity }) {
  const area = getArea(radius);

  if (dragCoeff <= 0 || rho <= 0 || area <= 0) {
    return Infinity;
  }

  return Math.sqrt((2 * mass * gravity) / (dragCoeff * rho * area));
}

function getFallTimeEpsilon(dt, tMax) {
  return Math.max(dt * 1e-9, Number.EPSILON * Math.max(1, tMax) * 16);
}

function simulateFall({ mass, radius, dragCoeff, rho, gravity, dt, tMax }) {
  const area = getArea(radius);
  const t = [0];
  const yNoDrag = [0];
  const vNoDrag = [0];
  const aNoDrag = [-gravity];
  const yDrag = [0];
  const vDrag = [0];
  const aDrag = [-gravity];

  let time = 0;
  let y1 = 0;
  let v1 = 0;
  let y2 = 0;
  let v2 = 0;

  const timeEpsilon = getFallTimeEpsilon(dt, tMax);
  const getDragAcceleration = (velocity) =>
    -gravity - (0.5 * dragCoeff * rho * area * velocity * Math.abs(velocity)) / mass;

  for (let index = 1; index < maxIterations && time < tMax; index += 1) {
    const candidateTime = index * dt;
    const isFinalStep = candidateTime >= tMax - timeEpsilon;
    const nextTime = isFinalStep ? tMax : candidateTime;
    const step = nextTime - time;

    if (step <= 0) {
      break;
    }

    const a1 = -gravity;
    v1 += a1 * step;
    y1 += v1 * step;

    const a2 = getDragAcceleration(v2);
    v2 += a2 * step;
    y2 += v2 * step;

    time = nextTime;

    t.push(time);
    yNoDrag.push(y1);
    vNoDrag.push(v1);
    aNoDrag.push(a1);
    yDrag.push(y2);
    vDrag.push(v2);
    aDrag.push(getDragAcceleration(v2));
  }

  return { t, yNoDrag, vNoDrag, aNoDrag, yDrag, vDrag, aDrag };
}

function simulateProjectile({ v0, angle, mass, radius, dragCoeff, rho, gravity, dt }) {
  const area = getArea(radius);
  const angleRad = (angle * Math.PI) / 180;
  const xNoDrag = [];
  const yNoDrag = [];
  const xDrag = [];
  const yDrag = [];
  const tNoDrag = [];
  const tDrag = [];
  const energyNoDrag = [];
  const energyDrag = [];

  let x1 = 0;
  let y1 = 0;
  let vxOne = v0 * Math.cos(angleRad);
  let vyOne = v0 * Math.sin(angleRad);
  let x2 = 0;
  let y2 = 0;
  let vxTwo = vxOne;
  let vyTwo = vyOne;

  let noDragIterations = 0;
  for (; y1 >= 0 && noDragIterations < maxIterations; noDragIterations += 1) {
    tNoDrag.push(noDragIterations * dt);
    xNoDrag.push(x1);
    yNoDrag.push(y1);
    energyNoDrag.push(0.5 * mass * (vxOne * vxOne + vyOne * vyOne) + mass * gravity * y1);
    vyOne -= gravity * dt;
    x1 += vxOne * dt;
    y1 += vyOne * dt;
  }

  let dragIterations = 0;
  for (; y2 >= 0 && dragIterations < maxIterations; dragIterations += 1) {
    tDrag.push(dragIterations * dt);
    xDrag.push(x2);
    yDrag.push(y2);
    const speed = Math.sqrt(vxTwo * vxTwo + vyTwo * vyTwo);
    energyDrag.push(0.5 * mass * speed * speed + mass * gravity * y2);
    const dragX = (0.5 * dragCoeff * rho * area * vxTwo * Math.abs(speed)) / mass;
    const dragY = (0.5 * dragCoeff * rho * area * vyTwo * Math.abs(speed)) / mass;
    vxTwo -= dragX * dt;
    vyTwo += (-gravity - dragY) * dt;
    x2 += vxTwo * dt;
    y2 += vyTwo * dt;
  }

  const noDragHitStepLimit = noDragIterations >= maxIterations && y1 >= 0;
  const dragHitStepLimit = dragIterations >= maxIterations && y2 >= 0;

  return {
    xNoDrag,
    yNoDrag,
    xDrag,
    yDrag,
    tNoDrag,
    tDrag,
    energyNoDrag,
    energyDrag,
    noDragHitStepLimit,
    dragHitStepLimit,
    hitStepLimit: noDragHitStepLimit || dragHitStepLimit
  };
}

function createChart(context, config) {
  return new Chart(context, config);
}

function basePlugins(title) {
  return {
    title: { display: false, text: title },
    legend: {
      align: 'start',
      labels: { color: chartColors.muted, boxWidth: 28, boxHeight: 3, usePointStyle: true }
    },
    tooltip: {
      backgroundColor: chartColors.text,
      padding: 10,
      titleColor: '#ffffff',
      bodyColor: '#ffffff',
      displayColors: true
    }
  };
}

function buildLineConfig(labels, datasets, title) {
  return {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 260 },
      interaction: { intersect: false, mode: 'index' },
      elements: { point: { radius: 0, hoverRadius: 4 }, line: { borderWidth: 2.5 } },
      plugins: basePlugins(title),
      scales: {
        x: { ticks: { color: chartColors.muted, maxTicksLimit: 8 }, grid: { color: chartColors.grid } },
        y: { ticks: { color: chartColors.muted, maxTicksLimit: 7 }, grid: { color: chartColors.grid } }
      }
    }
  };
}

function buildTrajectoryConfig(datasets) {
  return {
    type: 'scatter',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 260 },
      interaction: { intersect: false, mode: 'nearest' },
      elements: { point: { radius: 0, hoverRadius: 4 }, line: { borderWidth: 2.5 } },
      plugins: basePlugins('Projectile Path Comparison'),
      scales: {
        x: {
          title: { display: true, text: 'Horizontal distance (m)', color: chartColors.muted },
          ticks: { color: chartColors.muted, maxTicksLimit: 9 },
          grid: { color: chartColors.grid }
        },
        y: {
          title: { display: true, text: 'Vertical height (m)', color: chartColors.muted },
          ticks: { color: chartColors.muted, maxTicksLimit: 7 },
          grid: { color: chartColors.grid },
          min: 0
        }
      }
    }
  };
}

function makeDataset(label, data, color, fillColor) {
  return {
    label,
    data,
    borderColor: color,
    backgroundColor: fillColor,
    tension: 0.25,
    showLine: true,
    fill: false
  };
}

function makeMarkerDataset(label, color) {
  return {
    label,
    data: [],
    borderColor: color,
    backgroundColor: color,
    pointRadius: 6,
    pointHoverRadius: 7,
    showLine: false
  };
}

function getInput(id) {
  return document.getElementById(id);
}

function getInputValue(id) {
  return parseFloat(getInput(id).value);
}

function readInputs() {
  return inputIds.reduce((values, id) => {
    values[id] = getInputValue(id);
    return values;
  }, {});
}

function validateInputs(values) {
  const rules = [
    ['mass', values.mass > 0],
    ['radius', values.radius > 0],
    ['dragCoeff', values.dragCoeff >= 0],
    ['rho', values.rho >= 0],
    ['gravity', values.gravity > 0],
    ['tMax', values.tMax > 0],
    ['dt', values.dt > 0 && values.dt <= values.tMax],
    ['v0', values.v0 >= 0],
    ['angle', values.angle >= 0 && values.angle <= 90],
    ['mass2', values.mass2 > 0],
    ['radius2', values.radius2 > 0],
    ['dragCoeff2', values.dragCoeff2 >= 0],
    ['rho2', values.rho2 >= 0],
    ['gravity2', values.gravity2 > 0],
    ['dt2', values.dt2 > 0]
  ];

  const invalid = rules.filter(([, isValid]) => !isValid).map(([id]) => id);

  inputIds.forEach((id) => getInput(id).classList.toggle('is-invalid', invalid.includes(id)));

  if (invalid.length > 0) {
    return {
      valid: false,
      message: 'Check highlighted inputs. Values must be positive, and angle must be between 0 and 90 degrees.'
    };
  }

  const fallTimeEpsilon = getFallTimeEpsilon(values.dt, values.tMax);
  const exceedsFallLimit = !((maxIterations - 1) * values.dt >= values.tMax - fallTimeEpsilon);

  if (exceedsFallLimit || values.dt2 < 0.0005) {
    return {
      valid: false,
      message: 'Use a larger time step or shorter duration so the simulation can finish quickly.'
    };
  }

  return { valid: true, message: '' };
}

function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) {
    return 'N/A';
  }

  return value.toFixed(digits);
}

function getPointAtTime(times, xs, ys, time) {
  if (!times.length) {
    return { x: 0, y: 0 };
  }

  let index = times.findIndex((value) => value >= time);
  if (index === -1) {
    index = times.length - 1;
  }

  return { x: xs[index], y: ys[index] };
}

function lastValue(values) {
  return values[values.length - 1];
}

function maxValue(values) {
  if (!values.length) {
    return 0;
  }

  let max = values[0];
  for (let index = 1; index < values.length; index += 1) {
    if (values[index] > max) {
      max = values[index];
    }
  }
  return max;
}

function makeCacheKey(parts) {
  return parts
    .map((value) => (typeof value === 'number' ? String(value === 0 ? 0 : value) : String(value)))
    .join('|');
}

function getCachedEntry(bucket, keyField, dataField, key, computeFn) {
  if (bucket[keyField] === key && bucket[dataField]) {
    return bucket[dataField];
  }

  const data = computeFn();
  bucket[keyField] = key;
  bucket[dataField] = data;
  return data;
}

function clearComparisonCache() {
  comparisonLabState.lastRenderedKey = null;
  comparisonLabState.cache.objects = { projectileKey: null, projectileByKey: null, fallKey: null, fallByKey: null };
  comparisonLabState.cache.environments = { projectileKey: null, projectileByKey: null, fallKey: null, fallByKey: null };
}

function getObjectProjectileKey(values) {
  return makeCacheKey([values.v0, values.angle, values.rho2, values.gravity2, values.dt2]);
}

function getObjectFallKey(values) {
  return makeCacheKey([values.rho, values.gravity, values.dt, values.tMax]);
}

function getEnvironmentProjectileKey(values) {
  return makeCacheKey([values.v0, values.angle, values.mass2, values.radius2, values.dragCoeff2, values.dt2]);
}

function getEnvironmentFallKey(values) {
  return makeCacheKey([values.mass, values.radius, values.dragCoeff, values.dt, values.tMax]);
}

function summarizeProjectileComparison(projectile) {
  const noDragHitStepLimit = Boolean(projectile.noDragHitStepLimit);
  const dragHitStepLimit = Boolean(projectile.dragHitStepLimit);
  const hitStepLimit = noDragHitStepLimit || dragHitStepLimit;
  const rangeNoDrag = noDragHitStepLimit ? null : maxValue(projectile.xNoDrag);
  const rangeDrag = dragHitStepLimit ? null : maxValue(projectile.xDrag);
  const apexNoDrag = noDragHitStepLimit ? null : maxValue(projectile.yNoDrag);
  const apexDrag = dragHitStepLimit ? null : maxValue(projectile.yDrag);

  return {
    rangeNoDrag,
    rangeDrag,
    rangeLossPct: hitStepLimit ? null : percentDifference(rangeNoDrag, rangeDrag),
    flightNoDrag: noDragHitStepLimit ? null : lastValue(projectile.tNoDrag),
    flightDrag: dragHitStepLimit ? null : lastValue(projectile.tDrag),
    apexNoDrag,
    apexDrag,
    noDragHitStepLimit,
    dragHitStepLimit,
    hitStepLimit,
    completedFlight: !hitStepLimit
  };
}

function formatList(labels) {
  if (labels.length <= 1) {
    return labels[0] || '';
  }

  if (labels.length === 2) {
    return `${labels[0]} and ${labels[1]}`;
  }

  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

function getComparisonTableHeadHtml(isObjects) {
  const firstCol = isObjects ? 'Preset' : 'Environment';
  return `<tr><th>${firstCol}</th><th>Launch Range (Ideal vs Drag)</th><th>Launch Loss</th><th>Launch Drag Time</th><th>Vertical Fall v_term</th><th>Load</th></tr>`;
}

function buildComparisonSubtitle(mode, values) {
  if (mode === 'objects') {
    const envMatches = isClose(values.gravity, values.gravity2) && isClose(values.rho, values.rho2);
    const launchPart = `Launch metrics use sports-ball launch settings (${formatNumber(values.v0, 0)} m/s, ${formatNumber(values.angle, 0)} deg, g=${formatNumber(values.gravity2, 2)} m/s^2, rho=${formatNumber(values.rho2, 2)} kg/m^3)`;
    const fallPart = envMatches
      ? 'Vertical Fall v_term uses matching fall settings.'
      : `Vertical Fall v_term uses fall settings (g=${formatNumber(values.gravity, 2)} m/s^2, rho=${formatNumber(values.rho, 2)} kg/m^3).`;
    return `${launchPart}. ${fallPart}`;
  }

  const objMatches =
    isClose(values.mass, values.mass2) &&
    isClose(values.radius, values.radius2) &&
    isClose(values.dragCoeff, values.dragCoeff2);
  const launchPart = `Launch metrics use sports-ball launch object (m=${formatNumber(values.mass2, 4)} kg, r=${formatNumber(values.radius2, 4)} m, C=${formatNumber(values.dragCoeff2, 2)} at ${formatNumber(values.v0, 0)} m/s, ${formatNumber(values.angle, 0)} deg)`;
  const fallPart = objMatches
    ? 'Vertical Fall v_term uses matching fall object.'
    : `Vertical Fall v_term uses fall object (m=${formatNumber(values.mass, 4)} kg, r=${formatNumber(values.radius, 4)} m, C=${formatNumber(values.dragCoeff, 2)}).`;
  return `${launchPart}. ${fallPart}`;
}

function percentDifference(ideal, actual) {
  if (!Number.isFinite(ideal) || ideal === 0) {
    return 0;
  }

  return ((ideal - actual) / ideal) * 100;
}

function isClose(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function setAttrSafe(element, name, value) {
  if (element && typeof element.setAttribute === 'function') {
    element.setAttribute(name, value);
  }
}

function buildObjectComparisonRows(values) {
  const bucket = comparisonLabState.cache.objects;
  const projectileKey = getObjectProjectileKey(values);
  const fallKey = getObjectFallKey(values);

  const projectileByKey = getCachedEntry(bucket, 'projectileKey', 'projectileByKey', projectileKey, () => {
    const results = {};
    Object.entries(presets).forEach(([key, preset]) => {
      const projectile = simulateProjectile({
        v0: values.v0,
        angle: values.angle,
        mass: preset.mass,
        radius: preset.radius,
        dragCoeff: preset.dragCoeff,
        rho: values.rho2,
        gravity: values.gravity2,
        dt: values.dt2
      });
      results[key] = summarizeProjectileComparison(projectile);
    });
    return results;
  });

  const fallByKey = getCachedEntry(bucket, 'fallKey', 'fallByKey', fallKey, () => {
    const results = {};
    Object.entries(presets).forEach(([key, preset]) => {
      const fall = simulateFall({
        mass: preset.mass,
        radius: preset.radius,
        dragCoeff: preset.dragCoeff,
        rho: values.rho,
        gravity: values.gravity,
        dt: values.dt,
        tMax: values.tMax
      });
      results[key] = {
        fallDistanceNoDrag: Math.abs(lastValue(fall.yNoDrag)),
        fallDistanceDrag: Math.abs(lastValue(fall.yDrag)),
        terminalSpeed: getTerminalVelocity({
          mass: preset.mass,
          radius: preset.radius,
          dragCoeff: preset.dragCoeff,
          rho: values.rho,
          gravity: values.gravity
        })
      };
    });
    return results;
  });

  return Object.entries(presets).map(([key, preset]) => ({
    key,
    label: presetLabels[key] || key,
    mass: preset.mass,
    radius: preset.radius,
    dragCoeff: preset.dragCoeff,
    ...projectileByKey[key],
    ...fallByKey[key],
    isCurrent:
      isClose(values.mass2, preset.mass) &&
      isClose(values.radius2, preset.radius) &&
      isClose(values.dragCoeff2, preset.dragCoeff)
  }));
}

function buildEnvironmentComparisonRows(values) {
  const bucket = comparisonLabState.cache.environments;
  const projectileKey = getEnvironmentProjectileKey(values);
  const fallKey = getEnvironmentFallKey(values);

  const projectileByKey = getCachedEntry(bucket, 'projectileKey', 'projectileByKey', projectileKey, () => {
    const results = {};
    Object.entries(environments).forEach(([key, env]) => {
      const projectile = simulateProjectile({
        v0: values.v0,
        angle: values.angle,
        mass: values.mass2,
        radius: values.radius2,
        dragCoeff: values.dragCoeff2,
        rho: env.rho,
        gravity: env.gravity,
        dt: values.dt2
      });
      results[key] = summarizeProjectileComparison(projectile);
    });
    return results;
  });

  const fallByKey = getCachedEntry(bucket, 'fallKey', 'fallByKey', fallKey, () => {
    const results = {};
    Object.entries(environments).forEach(([key, env]) => {
      const fall = simulateFall({
        mass: values.mass,
        radius: values.radius,
        dragCoeff: values.dragCoeff,
        rho: env.rho,
        gravity: env.gravity,
        dt: values.dt,
        tMax: values.tMax
      });
      results[key] = {
        fallDistanceNoDrag: Math.abs(lastValue(fall.yNoDrag)),
        fallDistanceDrag: Math.abs(lastValue(fall.yDrag)),
        terminalSpeed: getTerminalVelocity({
          mass: values.mass,
          radius: values.radius,
          dragCoeff: values.dragCoeff,
          rho: env.rho,
          gravity: env.gravity
        })
      };
    });
    return results;
  });

  return Object.entries(environments).map(([key, env]) => ({
    key,
    label: environmentLabels[key] || key,
    gravity: env.gravity,
    rho: env.rho,
    ...projectileByKey[key],
    ...fallByKey[key],
    isCurrent: isClose(values.gravity2, env.gravity) && isClose(values.rho2, env.rho)
  }));
}

function buildComparisonTakeaway(mode, rows, values) {
  if (!rows.length) {
    return '';
  }

  const incompleteRows = rows.filter((row) => row.hitStepLimit);

  if (mode === 'objects') {
    if (values.v0 === 0) {
      const slowest = rows.reduce((best, row) => (row.terminalSpeed < best.terminalSpeed ? row : best), rows[0]);
      if (!Number.isFinite(slowest.terminalSpeed)) {
        return `At 0 m/s launch speed, horizontal range is 0 m for all presets. With vertical-fall air density rho = 0 kg/m^3, all objects fall ${formatNumber(slowest.fallDistanceNoDrag)} m in ${formatNumber(values.tMax, 1)} s regardless of mass.`;
      }
      return `At 0 m/s launch speed, horizontal range is 0 m for all presets. Under the current vertical-fall settings over ${formatNumber(values.tMax, 1)} s, ${slowest.label} has the lowest terminal speed (${formatNumber(slowest.terminalSpeed)} m/s) because drag slows lighter, lower-density objects more strongly.`;
    }

    if (incompleteRows.length > 0) {
      if (incompleteRows.length === rows.length) {
        return `Comparison incomplete: all ${rows.length} presets reached the ${maxIterations}-step launch cap before landing, so completed flight metrics and preset rankings are withheld. Increase the launch time step (dt) or lower launch speed to compare full flights.`;
      }
      const names = formatList(incompleteRows.map((row) => row.label));
      return `Comparison incomplete: ${names} reached the ${maxIterations}-step launch cap before landing, so ranked drag-loss comparisons across all presets are withheld. Increase the launch time step (dt) to compare completed flights.`;
    }

    if (values.rho2 === 0) {
      return `With launch air density rho = 0 kg/m^3, drag disappears and all four objects follow the same ideal path (${formatNumber(rows[0].rangeNoDrag)} m range, ${formatNumber(rows[0].flightNoDrag)} s flight time). Increase launch air density to compare how mass and size separate the trajectories.`;
    }

    const mostDrag = rows.reduce((best, row) => (row.rangeLossPct > best.rangeLossPct ? row : best), rows[0]);
    const leastDrag = rows.reduce((best, row) => (row.rangeLossPct < best.rangeLossPct ? row : best), rows[0]);
    return `Takeaway: With the same ${formatNumber(values.v0, 0)} m/s, ${formatNumber(values.angle, 0)} deg launch, ${mostDrag.label} loses ${formatNumber(mostDrag.rangeLossPct, 1)}% of its ideal range while ${leastDrag.label} loses ${formatNumber(leastDrag.rangeLossPct, 1)}%. Smaller mass-to-area ratio makes quadratic drag decelerate an object faster.`;
  }

  const earth = rows.find((row) => row.key === 'earth');
  const moon = rows.find((row) => row.key === 'moon');
  const vacuum = rows.find((row) => row.key === 'vacuum');

  if (values.v0 === 0 && earth && moon) {
    return `At 0 m/s launch speed, horizontal range is 0 m everywhere. Under the current vertical-fall object settings over ${formatNumber(values.tMax, 1)} s, the object drops ${formatNumber(earth.fallDistanceDrag)} m on Earth versus ${formatNumber(moon.fallDistanceDrag)} m on the Moon due to lower gravity.`;
  }

  if (incompleteRows.length > 0) {
    if (incompleteRows.length === rows.length) {
      return `Comparison incomplete: all ${rows.length} environments reached the ${maxIterations}-step launch cap before landing, so completed flight metrics and cross-environment rankings are withheld. Increase the launch time step (dt) or lower launch speed to compare full flights.`;
    }
    const names = formatList(incompleteRows.map((row) => row.label));
    return `Comparison incomplete: ${names} reached the ${maxIterations}-step launch cap before landing, so cross-environment range ratios and rankings are withheld. Increase the launch time step (dt) to compare completed flights.`;
  }

  if (earth && moon && vacuum && earth.rangeDrag > 0) {
    const ratio = moon.rangeDrag / earth.rangeDrag;
    return `Takeaway: Compared with Earth (${formatNumber(earth.rangeDrag)} m with drag, ${formatNumber(earth.rangeLossPct, 1)}% loss), the Moon sends the same launch ${formatNumber(ratio, 1)}x farther (${formatNumber(moon.rangeDrag)} m) because gravity is weaker and air density is zero. Vacuum keeps Earth gravity (${formatNumber(vacuum.gravity, 1)} m/s^2) but removes drag loss.`;
  }

  return 'Takeaway: Lower gravity stretches flight time and range, while lower air density reduces the gap between ideal and drag-aware motion.';
}

function renderComparisonLabInvalid(message) {
  const isObjects = comparisonLabState.mode === 'objects';
  const lab = document.getElementById('comparisonLab');
  const subtitle = document.getElementById('comparisonLabSubtitle');
  const notice = document.getElementById('comparisonLabNotice');
  const head = document.getElementById('comparisonLabHead');
  const body = document.getElementById('comparisonLabBody');
  const takeaway = document.getElementById('comparisonLabTakeaway');
  const footnote = document.getElementById('comparisonLabFootnote');

  comparisonLabState.isStale = true;
  comparisonLabState.lastRenderedKey = null;

  if (lab && lab.classList) {
    lab.classList.add('is-invalid');
  }
  if (notice) {
    notice.hidden = false;
    notice.textContent = `Comparison paused: ${message}`;
  }
  if (subtitle) {
    subtitle.textContent = 'Comparison paused until all simulation inputs are valid.';
  }
  if (head) {
    head.innerHTML = getComparisonTableHeadHtml(isObjects);
  }
  if (body) {
    body.innerHTML =
      '<tr class="comparison-empty-row"><td colspan="6">Comparison values are unavailable while inputs have validation errors. Fix highlighted inputs to refresh.</td></tr>';
  }
  if (takeaway) {
    takeaway.hidden = true;
    takeaway.textContent = '';
  }
  if (footnote) {
    footnote.textContent = 'Previous comparison numbers were cleared so stale values are not mistaken for current inputs.';
  }
}

function renderComparisonLab(values) {
  const mode = comparisonLabState.mode;
  const isObjects = mode === 'objects';
  const rows = isObjects ? buildObjectComparisonRows(values) : buildEnvironmentComparisonRows(values);
  const renderKey = makeCacheKey([
    mode,
    isObjects ? getObjectProjectileKey(values) : getEnvironmentProjectileKey(values),
    isObjects ? getObjectFallKey(values) : getEnvironmentFallKey(values),
    rows.map((row) => (row.isCurrent ? '1' : '0')).join('')
  ]);

  if (!comparisonLabState.isStale && comparisonLabState.lastRenderedKey === renderKey) {
    return;
  }

  const maxRange = rows.reduce((max, row) => {
    const ideal = row.noDragHitStepLimit ? 0 : row.rangeNoDrag;
    const drag = row.dragHitStepLimit ? 0 : row.rangeDrag;
    return Math.max(max, ideal, drag);
  }, 0);
  const anyHitLimit = rows.some((row) => row.hitStepLimit);

  const lab = document.getElementById('comparisonLab');
  const notice = document.getElementById('comparisonLabNotice');
  const subtitle = document.getElementById('comparisonLabSubtitle');
  const caption = document.getElementById('comparisonLabCaption');
  const head = document.getElementById('comparisonLabHead');
  const body = document.getElementById('comparisonLabBody');
  const takeaway = document.getElementById('comparisonLabTakeaway');
  const footnote = document.getElementById('comparisonLabFootnote');

  if (lab && lab.classList) {
    lab.classList.remove('is-invalid');
  }
  if (notice) {
    notice.hidden = true;
    notice.textContent = '';
  }
  if (takeaway) {
    takeaway.hidden = false;
  }

  subtitle.textContent = buildComparisonSubtitle(mode, values);
  caption.textContent = isObjects
    ? 'Comparison of classroom sports-ball presets: launch range, loss, and drag time use Projectile Launch settings; terminal speed uses Vertical Fall settings.'
    : 'Comparison of Earth, Moon, Mars, and Vacuum: launch range, loss, and drag time use Projectile Launch object settings; terminal speed uses Vertical Fall object settings.';

  head.innerHTML = getComparisonTableHeadHtml(isObjects);

  body.innerHTML = rows
    .map((row) => {
      const idealWidth = !row.noDragHitStepLimit && maxRange > 0 ? Math.min(100, (row.rangeNoDrag / maxRange) * 100) : 0;
      const dragWidth = !row.dragHitStepLimit && maxRange > 0 ? Math.min(100, (row.rangeDrag / maxRange) * 100) : 0;
      const meta = isObjects
        ? `${formatNumber(row.mass, 4)} kg, r=${formatNumber(row.radius, 4)} m, C=${formatNumber(row.dragCoeff, 2)}`
        : `g=${formatNumber(row.gravity, 2)} m/s^2, rho=${formatNumber(row.rho, 2)} kg/m^3`;
      const idealText = row.noDragHitStepLimit ? 'Ideal: step cap' : `Ideal ${formatNumber(row.rangeNoDrag)} m`;
      const dragText = row.dragHitStepLimit ? 'Drag: step cap' : `Drag ${formatNumber(row.rangeDrag)} m`;
      const lossText = row.hitStepLimit ? 'Incomplete' : `${formatNumber(row.rangeLossPct, 1)}%`;
      const dragTimeText = row.dragHitStepLimit ? 'Step cap' : `${formatNumber(row.flightDrag)} s`;
      const termText = Number.isFinite(row.terminalSpeed) ? `${formatNumber(row.terminalSpeed)} m/s` : 'No drag';
      const currentBadge = row.isCurrent ? '<span class="comparison-current-tag">Current</span>' : '';
      const capBadge = row.hitStepLimit ? '<span class="comparison-cap-tag">Step cap</span>' : '';
      const rowClasses = [row.isCurrent ? 'is-current' : '', row.hitStepLimit ? 'is-incomplete' : '']
        .filter(Boolean)
        .join(' ');
      const loadAttr = isObjects ? `data-load-preset="${row.key}"` : `data-load-environment="${row.key}"`;

      return `<tr class="${rowClasses}">` +
        `<td><span class="comparison-item-name">${row.label}${currentBadge}${capBadge}</span><span class="comparison-item-meta">${meta}</span></td>` +
        `<td class="range-compare-cell">` +
          `<div class="range-compare-values">` +
            `<span class="range-val-ideal">${idealText}</span>` +
            `<span class="range-val-drag">${dragText}</span>` +
          `</div>` +
          `<div class="range-bar-track" aria-hidden="true">` +
            `<span class="range-bar-ideal" style="width:${formatNumber(idealWidth, 1)}%"></span>` +
            `<span class="range-bar-drag" style="width:${formatNumber(dragWidth, 1)}%"></span>` +
          `</div>` +
        `</td>` +
        `<td>${lossText}</td>` +
        `<td>${dragTimeText}</td>` +
        `<td>${termText}</td>` +
        `<td><button class="comparison-load-btn" type="button" ${loadAttr}>Use</button></td>` +
        `</tr>`;
    })
    .join('');

  takeaway.textContent = buildComparisonTakeaway(mode, rows, values);
  const scopeNote = `Launch columns use Projectile Launch settings (dt=${formatNumber(values.dt2, 3)} s); Vertical Fall v_term uses Vertical Fall settings (tMax=${formatNumber(values.tMax, 1)} s, dt=${formatNumber(values.dt, 3)} s). Quadratic drag only; no wind, lift, or spin.`;
  footnote.textContent = anyHitLimit
    ? `Note: rows marked "Step cap" reached the ${maxIterations}-step launch cap before landing; increase launch dt for completed flights. ${scopeNote}`
    : scopeNote;

  comparisonLabState.isStale = false;
  comparisonLabState.lastRenderedKey = renderKey;
}

function setComparisonMode(mode, focusTab = false) {
  comparisonLabState.mode = mode === 'environments' ? 'environments' : 'objects';
  const objectsTab = document.getElementById('compareTabObjects');
  const envTab = document.getElementById('compareTabEnvironments');
  const panel = document.getElementById('comparisonLabPanel');
  const isObjects = comparisonLabState.mode === 'objects';

  objectsTab.classList.toggle('is-active', isObjects);
  envTab.classList.toggle('is-active', !isObjects);
  setAttrSafe(objectsTab, 'aria-selected', String(isObjects));
  setAttrSafe(envTab, 'aria-selected', String(!isObjects));
  setAttrSafe(objectsTab, 'tabindex', isObjects ? '0' : '-1');
  setAttrSafe(envTab, 'tabindex', isObjects ? '-1' : '0');
  setAttrSafe(panel, 'aria-labelledby', isObjects ? 'compareTabObjects' : 'compareTabEnvironments');

  if (focusTab) {
    const targetTab = isObjects ? objectsTab : envTab;
    if (typeof targetTab.focus === 'function') {
      targetTab.focus();
    }
  }

  const values = readInputs();
  const validation = validateInputs(values);
  if (validation.valid) {
    renderComparisonLab(values);
  } else {
    setStatus(validation.message, 'error');
    renderComparisonLabInvalid(validation.message);
  }
}

function setMetrics(id, metrics) {
  document.getElementById(id).innerHTML = metrics
    .map(({ label, value }) => `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`)
    .join('');
}

function setStatus(message, type = 'info') {
  const status = document.getElementById('statusMessage');
  status.textContent = message;
  status.classList.toggle('is-warning', type === 'warning');
  status.classList.toggle('is-error', type === 'error');
}

function updateChart(chart, config) {
  chart.config.type = config.type;
  chart.config.data = config.data;
  chart.config.options = config.options;
  chart.update();
}

function updateSliderLabels() {
  document.getElementById('v0SliderValue').textContent = `${formatNumber(getInputValue('v0'), 0)} m/s`;
  document.getElementById('angleSliderValue').textContent = `${formatNumber(getInputValue('angle'), 0)} deg`;
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function renderFall(values) {
  const payload = {
    mass: values.mass,
    radius: values.radius,
    dragCoeff: values.dragCoeff,
    rho: values.rho,
    gravity: values.gravity,
    dt: values.dt,
    tMax: values.tMax
  };
  const result = simulateFall(payload);
  const labels = result.t.map((value) => value.toFixed(2));

  updateChart(
    chartY,
    buildLineConfig(labels, [
      makeDataset('No Air Resistance', result.yNoDrag, chartColors.blue, chartColors.blueFill),
      makeDataset('With Air Resistance', result.yDrag, chartColors.red, chartColors.redFill)
    ], 'Position vs Time')
  );

  updateChart(
    chartV,
    buildLineConfig(labels, [
      makeDataset('No Air Resistance', result.vNoDrag, chartColors.blue, chartColors.blueFill),
      makeDataset('With Air Resistance', result.vDrag, chartColors.red, chartColors.redFill)
    ], 'Velocity vs Time')
  );

  updateChart(
    chartA,
    buildLineConfig(labels, [
      makeDataset('No Air Resistance', result.aNoDrag, chartColors.blue, chartColors.blueFill),
      makeDataset('With Air Resistance', result.aDrag, chartColors.red, chartColors.redFill)
    ], 'Acceleration vs Time')
  );

  const terminalVelocity = getTerminalVelocity(payload);
  lastResults.fall = result;

  setMetrics('fallMetrics', [
    { label: 'No drag y', value: `${formatNumber(lastValue(result.yNoDrag))} m` },
    { label: 'Drag y', value: `${formatNumber(lastValue(result.yDrag))} m` },
    { label: 'Drag v', value: `${formatNumber(lastValue(result.vDrag))} m/s` },
    { label: 'Terminal speed', value: `${formatNumber(terminalVelocity)} m/s` }
  ]);
}

function renderProjectile(values) {
  const payload = {
    v0: values.v0,
    angle: values.angle,
    mass: values.mass2,
    radius: values.radius2,
    dragCoeff: values.dragCoeff2,
    rho: values.rho2,
    gravity: values.gravity2,
    dt: values.dt2
  };
  const result = simulateProjectile(payload);
  const rangeNoDrag = maxValue(result.xNoDrag);
  const rangeDrag = maxValue(result.xDrag);
  const apexNoDrag = maxValue(result.yNoDrag);
  const apexDrag = maxValue(result.yDrag);

  updateChart(
    chartXY,
    buildTrajectoryConfig([
      makeDataset(
        'No Air Resistance',
        result.xNoDrag.map((x, index) => ({ x, y: result.yNoDrag[index] })),
        chartColors.blue,
        chartColors.blueFill
      ),
      makeDataset(
        'With Air Resistance',
        result.xDrag.map((x, index) => ({ x, y: result.yDrag[index] })),
        chartColors.red,
        chartColors.redFill
      ),
      makeMarkerDataset('Ideal position', chartColors.blue),
      makeMarkerDataset('Drag position', chartColors.red)
    ])
  );

  const energyTimes = result.tNoDrag.length >= result.tDrag.length ? result.tNoDrag : result.tDrag;
  const energyLabels = energyTimes.map((value) => value.toFixed(2));
  updateChart(
    chartEnergy,
    buildLineConfig(energyLabels, [
      makeDataset('No Air Resistance', result.energyNoDrag, chartColors.blue, chartColors.blueFill),
      makeDataset('With Air Resistance', result.energyDrag, chartColors.red, chartColors.redFill)
    ], 'Mechanical Energy vs Time')
  );

  lastResults.projectile = result;
  updateAnimationControls(result);
  updateAnimationFrame(animationState.time);
  updateComparisonTable({
    rangeNoDrag,
    rangeDrag,
    apexNoDrag,
    apexDrag,
    result
  });

  setMetrics('projectileMetrics', [
    { label: 'No drag range', value: `${formatNumber(rangeNoDrag)} m` },
    { label: 'Drag range', value: `${formatNumber(rangeDrag)} m` },
    { label: 'Range loss', value: `${formatNumber(percentDifference(rangeNoDrag, rangeDrag), 1)}%` },
    { label: 'Flight time', value: `${formatNumber(lastValue(result.tDrag))} s` },
    { label: 'No drag apex', value: `${formatNumber(apexNoDrag)} m` },
    { label: 'Drag apex', value: `${formatNumber(apexDrag)} m` }
  ]);
}

function updateAnimationControls(result) {
  const maxTime = Math.max(lastValue(result.tNoDrag), lastValue(result.tDrag));
  const timeSlider = document.getElementById('timeSlider');
  timeSlider.max = formatNumber(maxTime, 2);
  timeSlider.step = formatNumber(Math.max(getInputValue('dt2'), 0.01), 3);

  if (animationState.time > maxTime) {
    animationState.time = 0;
    timeSlider.value = 0;
  }
}

function updateAnimationFrame(time) {
  if (!lastResults.projectile || !chartXY.data.datasets[2] || !chartXY.data.datasets[3]) {
    return;
  }

  const result = lastResults.projectile;
  animationState.time = Math.min(time, Math.max(lastValue(result.tNoDrag), lastValue(result.tDrag)));
  document.getElementById('timeSlider').value = animationState.time;
  document.getElementById('timeReadout').textContent = `${formatNumber(animationState.time, 2)} s`;

  chartXY.data.datasets[2].data = [getPointAtTime(result.tNoDrag, result.xNoDrag, result.yNoDrag, animationState.time)];
  chartXY.data.datasets[3].data = [getPointAtTime(result.tDrag, result.xDrag, result.yDrag, animationState.time)];
  chartXY.update('none');
}

function updateComparisonTable({ rangeNoDrag, rangeDrag, apexNoDrag, apexDrag, result }) {
  const idealEnergyEnd = lastValue(result.energyNoDrag);
  const dragEnergyEnd = lastValue(result.energyDrag);
  const rows = [
    ['Ideal', `${formatNumber(rangeNoDrag)} m`, `${formatNumber(apexNoDrag)} m`, `${formatNumber(lastValue(result.tNoDrag))} s`, `${formatNumber(idealEnergyEnd)} J`],
    ['With drag', `${formatNumber(rangeDrag)} m`, `${formatNumber(apexDrag)} m`, `${formatNumber(lastValue(result.tDrag))} s`, `${formatNumber(dragEnergyEnd)} J`]
  ];

  document.getElementById('comparisonTable').innerHTML = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
    .join('');
}

function renderAll() {
  const values = readInputs();
  const validation = validateInputs(values);

  if (!validation.valid) {
    setStatus(validation.message, 'error');
    renderComparisonLabInvalid(validation.message);
    return;
  }

  renderFall(values);
  renderProjectile(values);
  renderComparisonLab(values);
  setStatus(`Updated with g=${formatNumber(values.gravity, 2)} m/s^2 for fall and g=${formatNumber(values.gravity2, 2)} m/s^2 for launch.`);
}

function scheduleAutoRun() {
  stopAnimation();

  if (!document.getElementById('autoRun').checked) {
    const validation = validateInputs(readInputs());
    if (!validation.valid) {
      setStatus(validation.message, 'error');
      renderComparisonLabInvalid(validation.message);
    } else {
      setStatus('Auto update is paused. Press a run button to refresh the graphs.', 'warning');
    }
    return;
  }

  window.clearTimeout(autoRunTimer);
  autoRunTimer = window.setTimeout(renderAll, 180);
}

function stopAnimation() {
  animationState.playing = false;
  window.clearInterval(animationState.timer);
  document.getElementById('playTrajectory').textContent = 'Play';
}

function toggleAnimation() {
  if (!lastResults.projectile) {
    return;
  }

  if (animationState.playing) {
    stopAnimation();
    return;
  }

  animationState.playing = true;
  document.getElementById('playTrajectory').textContent = 'Pause';
  animationState.timer = window.setInterval(() => {
    const result = lastResults.projectile;
    const maxTime = Math.max(lastValue(result.tNoDrag), lastValue(result.tDrag));
    const nextTime = animationState.time + Math.max(getInputValue('dt2') * 6, 0.03);

    if (nextTime >= maxTime) {
      updateAnimationFrame(maxTime);
      stopAnimation();
      return;
    }

    updateAnimationFrame(nextTime);
  }, 80);
}

function setValues(values) {
  Object.entries(values).forEach(([id, value]) => {
    getInput(id).value = value;
  });
  syncSlidersFromInputs();
}

function syncSlidersFromInputs() {
  getInput('v0Slider').value = getInputValue('v0');
  getInput('angleSlider').value = getInputValue('angle');
  updateSliderLabels();
}

function syncInputFromSlider(sliderId, inputId) {
  getInput(inputId).value = getInput(sliderId).value;
  updateSliderLabels();
  scheduleAutoRun();
}

function applyPreset(name) {
  const preset = presets[name];

  setValues({
    mass: preset.mass,
    radius: preset.radius,
    dragCoeff: preset.dragCoeff,
    mass2: preset.mass,
    radius2: preset.radius,
    dragCoeff2: preset.dragCoeff,
    v0: preset.v0,
    angle: preset.angle
  });

  document.querySelectorAll('.preset-button').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.preset === name);
  });

  renderAll();
}

function applyEnvironment(name) {
  const environment = environments[name];

  setValues({
    rho: environment.rho,
    rho2: environment.rho,
    gravity: environment.gravity,
    gravity2: environment.gravity
  });

  document.querySelectorAll('[data-environment]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.environment === name);
  });

  renderAll();
}

function resetAll() {
  setValues(defaultValues);
  document.querySelectorAll('.preset-button').forEach((button) => button.classList.remove('is-active'));
  window.history.replaceState(null, '', window.location.pathname);
  renderAll();
}

function rowsToCsv(rows) {
  return rows.map((row) => row.map((value) => String(value)).join(',')).join('\n');
}

function exportCsv() {
  if (!lastResults.fall || !lastResults.projectile) {
    renderAll();
  }

  const rows = [
    ['section', 'series', 't_s', 'x_m', 'y_m', 'velocity_m_s', 'acceleration_m_s2', 'energy_j']
  ];

  lastResults.fall.t.forEach((time, index) => {
    rows.push(['fall', 'no_drag', formatNumber(time, 4), '', formatNumber(lastResults.fall.yNoDrag[index], 4), formatNumber(lastResults.fall.vNoDrag[index], 4), formatNumber(lastResults.fall.aNoDrag[index], 4), '']);
    rows.push(['fall', 'with_drag', formatNumber(time, 4), '', formatNumber(lastResults.fall.yDrag[index], 4), formatNumber(lastResults.fall.vDrag[index], 4), formatNumber(lastResults.fall.aDrag[index], 4), '']);
  });

  lastResults.projectile.xNoDrag.forEach((x, index) => {
    rows.push(['projectile', 'no_drag', formatNumber(lastResults.projectile.tNoDrag[index], 4), formatNumber(x, 4), formatNumber(lastResults.projectile.yNoDrag[index], 4), '', '', formatNumber(lastResults.projectile.energyNoDrag[index], 4)]);
  });

  lastResults.projectile.xDrag.forEach((x, index) => {
    rows.push(['projectile', 'with_drag', formatNumber(lastResults.projectile.tDrag[index], 4), formatNumber(x, 4), formatNumber(lastResults.projectile.yDrag[index], 4), '', '', formatNumber(lastResults.projectile.energyDrag[index], 4)]);
  });

  const blob = new Blob([rowsToCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'projectile-motion-results.csv';
  link.click();
  URL.revokeObjectURL(url);
  setStatus('CSV exported with fall and projectile data.');
}

function buildShareUrl() {
  const url = new URL(window.location.href);
  const values = readInputs();
  url.hash = new URLSearchParams(
    Object.entries(values).map(([key, value]) => [key, String(value)])
  ).toString();
  return url.toString();
}

async function copyShareLink() {
  const shareUrl = buildShareUrl();
  window.history.replaceState(null, '', shareUrl);

  try {
    await navigator.clipboard.writeText(shareUrl);
    setStatus('Share link copied with the current simulation values.');
  } catch (error) {
    window.prompt('Copy this share link:', shareUrl);
    setStatus('Copy the share link from the prompt.');
  }
}

function downloadChart(canvasId) {
  const chart = chartsByCanvasId[canvasId];

  if (!chart) {
    setStatus('Chart is not ready yet.', 'warning');
    return;
  }

  const title = chart.options.plugins.title.text || canvasId;
  chart.canvas.toBlob((blob) => {
    if (!blob) {
      setStatus('Could not export this chart image.', 'error');
      return;
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugify(title)}.png`;
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      link.remove();
    }, 1000);
    setStatus(`${title} exported as a PNG image.`);
  }, 'image/png');
}

function loadHashState() {
  if (!window.location.hash) {
    return;
  }

  const params = new URLSearchParams(window.location.hash.slice(1));
  const values = {};

  inputIds.forEach((id) => {
    if (params.has(id)) {
      const value = parseFloat(params.get(id));
      if (Number.isFinite(value)) {
        values[id] = value;
      }
    }
  });

  setValues(values);
}

const chartY = createChart(document.getElementById('chartY').getContext('2d'), buildLineConfig([], [], ''));
const chartV = createChart(document.getElementById('chartV').getContext('2d'), buildLineConfig([], [], ''));
const chartA = createChart(document.getElementById('chartA').getContext('2d'), buildLineConfig([], [], ''));
const chartXY = createChart(
  document.getElementById('chartXY').getContext('2d'),
  buildTrajectoryConfig([])
);
const chartEnergy = createChart(
  document.getElementById('chartEnergy').getContext('2d'),
  buildLineConfig([], [], '')
);

Object.assign(chartsByCanvasId, {
  chartY,
  chartV,
  chartA,
  chartXY,
  chartEnergy
});

document.getElementById('runFall').addEventListener('click', () => {
  const values = readInputs();
  const validation = validateInputs(values);
  if (!validation.valid) {
    setStatus(validation.message, 'error');
    renderComparisonLabInvalid(validation.message);
    return;
  }

  renderFall(values);
  renderComparisonLab(values);
  setStatus('Vertical motion updated.');
});

document.getElementById('runProjectile').addEventListener('click', () => {
  const values = readInputs();
  const validation = validateInputs(values);
  if (!validation.valid) {
    setStatus(validation.message, 'error');
    renderComparisonLabInvalid(validation.message);
    return;
  }

  renderProjectile(values);
  renderComparisonLab(values);
  setStatus('Projectile path updated.');
});

document.querySelectorAll('[data-compare-mode]').forEach((tab) => {
  tab.addEventListener('click', () => setComparisonMode(tab.dataset.compareMode));
  tab.addEventListener('keydown', (event) => {
    const key = event.key;
    if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'Home' || key === 'End') {
      event.preventDefault();
      if (key === 'Home') {
        setComparisonMode('objects', true);
      } else if (key === 'End') {
        setComparisonMode('environments', true);
      } else {
        setComparisonMode(comparisonLabState.mode === 'objects' ? 'environments' : 'objects', true);
      }
    }
  });
});

document.getElementById('comparisonLabBody').addEventListener('click', (event) => {
  const target = event.target;
  if (!target || typeof target.closest !== 'function') {
    return;
  }

  const button = target.closest('.comparison-load-btn');
  if (!button) {
    return;
  }

  if (button.dataset.loadPreset) {
    applyPreset(button.dataset.loadPreset);
  } else if (button.dataset.loadEnvironment) {
    applyEnvironment(button.dataset.loadEnvironment);
  }
});

document.getElementById('resetAll').addEventListener('click', resetAll);
document.getElementById('exportCsv').addEventListener('click', exportCsv);
document.getElementById('copyShareLink').addEventListener('click', copyShareLink);
document.getElementById('autoRun').addEventListener('change', scheduleAutoRun);
document.getElementById('playTrajectory').addEventListener('click', toggleAnimation);
document.getElementById('timeSlider').addEventListener('input', (event) => {
  stopAnimation();
  updateAnimationFrame(parseFloat(event.target.value));
});
document.getElementById('v0Slider').addEventListener('input', () => syncInputFromSlider('v0Slider', 'v0'));
document.getElementById('angleSlider').addEventListener('input', () => syncInputFromSlider('angleSlider', 'angle'));

document.querySelectorAll('.preset-button').forEach((button) => {
  if (button.dataset.preset) {
    button.addEventListener('click', () => applyPreset(button.dataset.preset));
  }
});

document.querySelectorAll('[data-environment]').forEach((button) => {
  button.addEventListener('click', () => applyEnvironment(button.dataset.environment));
});

document.querySelectorAll('[data-chart]').forEach((button) => {
  button.addEventListener('click', () => downloadChart(button.dataset.chart));
});

inputIds.forEach((id) => {
  getInput(id).addEventListener('input', () => {
    if (id === 'v0' || id === 'angle') {
      syncSlidersFromInputs();
    }
    scheduleAutoRun();
  });
});

loadHashState();
syncSlidersFromInputs();
renderAll();
