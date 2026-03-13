/**
 * Yagi Antenna Array SVG Generator — top-down view
 *
 * drawAntennaArray(antennas, options) → full SVG string
 *
 * Each antenna radiates from a central hub point outward.
 * Antennas have stable IDs so they can be highlighted externally.
 *
 * @param {Array} antennas  Array of antenna configs:
 *   [{ elements, direction, label, color, omni }, ...]
 *   - elements  {number}  Total elements (reflector + driven + directors). Min 2. Default: 5
 *   - direction {number}  Bearing in degrees. 0=right, 90=down, 180=left, 270=up
 *   - label     {string}  Port label e.g. "Port 0"
 *   - color     {string}  Per-antenna color override (falls back to options.color)
 *   - omni      {boolean} If true, draws an omni ring instead of a Yagi. Default: false
 *
 * @param {Object} options  Global options:
 *   - size         {number}  SVG canvas size in px. Default: 400
 *   - color        {string}  Default antenna color. Default: '#e8e8e8'
 *   - hubRadius    {number}  Radius of centre hub circle. Default: 8
 *   - antennaScale {number}  Scale of each antenna relative to canvas. Default: 0.28
 *   - idPrefix     {string}  Prefix for antenna group IDs. Default: 'antenna'
 *   - gap          {number}  Gap between hub edge and antenna reflector, in px. Default: 50
 *   - omniRadius   {number}  Radius of the omni ring (should be < gap). Default: 38
 *
 * Addressing individual antennas:
 *   Each antenna group gets id="${idPrefix}-${index}"
 *   e.g. #antenna-0, #antenna-1, #antenna-2 ...
 *
 *   Use the helper functions:
 *     highlightAntenna(svgEl, 0, '#00ff88')
 *     clearAntenna(svgEl, 0, '#4a9eff')
 *     flashAntenna(svgEl, 0, '#00ff88', '#4a9eff', 1500)
 *
 *   For the omni ring use index 'omni':
 *     highlightAntenna(svgEl, 'omni', '#00ff88')
 *     flashAntenna(svgEl, 'omni', '#00ff88', '#4a9eff', 1500)
 */
function drawAntennaArray(antennas, {
  size         = 400,
  color        = '#e8e8e8',
  hubRadius    = 8,
  antennaScale = 0.28,
  idPrefix     = 'antenna',
  gap          = 50,
  omniRadius   = 38,
} = {}) {
  const cx = size / 2;
  const cy = size / 2;
  const antennaSize = size * antennaScale;

  // ── Antenna geometry (local space, pointing right, reflector at x=0) ─────────
  function buildAntennaLines(elements, c) {
    if (elements < 2) elements = 2;

    const boomLength   = antennaSize * 0.95;
    const reflectorLen = antennaSize * 0.52;
    const drivenLen    = antennaSize * 0.44;
    const numDirectors = elements - 2;

    const reflectorX    = 0;
    const drivenX       = boomLength * 0.16;
    const directorStart = drivenX + boomLength * 0.14;
    const directorEnd   = boomLength - boomLength * 0.04;
    const directorSpan  = directorEnd - directorStart;

    const strokeW = Math.max(1.2, antennaSize * 0.018);
    const feedGap = antennaSize * 0.03;
    const lines   = [];

    // Boom
    lines.push(`<line x1="${reflectorX}" y1="0" x2="${boomLength}" y2="0" stroke="${c}" stroke-width="${strokeW}" stroke-linecap="round"/>`);

    // Reflector
    lines.push(`<line x1="${reflectorX}" y1="${-reflectorLen/2}" x2="${reflectorX}" y2="${reflectorLen/2}" stroke="${c}" stroke-width="${strokeW}" stroke-linecap="round"/>`);

    // Driven element
    lines.push(`<line x1="${drivenX}" y1="${-drivenLen/2}" x2="${drivenX}" y2="${-feedGap/2}" stroke="${c}" stroke-width="${strokeW*1.3}" stroke-linecap="round"/>`);
    lines.push(`<line x1="${drivenX}" y1="${feedGap/2}" x2="${drivenX}" y2="${drivenLen/2}" stroke="${c}" stroke-width="${strokeW*1.3}" stroke-linecap="round"/>`);
    lines.push(`<circle cx="${drivenX}" cy="0" r="${strokeW*1.1}" fill="${c}"/>`);

    // Directors
    for (let i = 0; i < numDirectors; i++) {
      const t   = numDirectors === 1 ? 0.5 : i / (numDirectors - 1);
      const len = antennaSize * (0.36 - 0.08 * t);
      const x   = numDirectors === 1
        ? (directorStart + directorEnd) / 2
        : directorStart + t * directorSpan;
      lines.push(`<line x1="${x}" y1="${-len/2}" x2="${x}" y2="${len/2}" stroke="${c}" stroke-width="${strokeW}" stroke-linecap="round"/>`);
    }

    // Arrowhead at tip
    const arrowX  = boomLength + antennaSize * 0.03;
    const arrowHW = antennaSize * 0.045;
    const arrowL  = antennaSize * 0.07;
    lines.push(`<polygon points="${arrowX},0 ${arrowX-arrowL},${-arrowHW} ${arrowX-arrowL},${arrowHW}" fill="${c}" opacity="0.85"/>`);

    return lines.join('\n      ');
  }

  // ── Per-antenna groups ────────────────────────────────────────────────────────
  // Separate omni entries from directional yagis
  const omniAnts  = antennas.filter(a => a.omni);
  const yagiAnts  = antennas.filter(a => !a.omni);

  const groups = yagiAnts.map((ant, i) => {
    const { elements = 5, direction = 0, label = '', color: antColor } = ant;
    const c      = antColor || color;
    const offset = hubRadius + gap;

    // Label sits just beyond the arrowhead tip
    const labelOffset = antennaSize * 1.08;
    const fontSize    = Math.max(9, size * 0.032);
    const labelEl     = label
      ? `<text x="${labelOffset}" y="0" dominant-baseline="middle" font-family="monospace" font-size="${fontSize}" fill="${c}" opacity="0.75">${label}</text>`
      : '';

    // Use original index from full antennas array for stable IDs
    const origIndex = antennas.indexOf(ant);
    

    return `
  <!-- ${label || 'antenna-' + ant.port} -->
  <g id="${idPrefix}-${ant.port}" data-direction="${direction}" data-elements="${elements}" transform="translate(${cx},${cy}) rotate(${direction-90}) translate(${offset},0)" style="transition: opacity 0.3s, filter 0.3s">
    ${buildAntennaLines(elements, c)}
    ${labelEl}
  </g>`;
  });

  // ── Omni ring(s) ─────────────────────────────────────────────────────────────
  // Drawn as a dashed circle centred on the hub, sized to sit inside the gap.
  // If multiple omni antennas exist, each gets its own ring (slightly different radius).
  const omniGroups = omniAnts.map((ant, oi) => {
    const { label = '', color: antColor } = ant;
    const c          = antColor || color;
    const origIndex  = antennas.indexOf(ant);
    const r          = omniRadius + oi * 6;   // offset rings slightly if multiple omnis
    const strokeW    = Math.max(1.5, size * 0.014);
    const fontSize   = Math.max(9, size * 0.032);
    const dashLen    = Math.max(4, r * 0.22);

    // Small label at top of the ring
    const labelEl = label
      ? `<text x="0" y="${-(r + strokeW * 2 + 3)}" text-anchor="middle" font-family="monospace" font-size="${fontSize}" fill="${c}" opacity="0.75">${label}</text>`
      : '';

    return `
  <!-- omni: ${label || 'omni-' + oi} -->
  <g id="${idPrefix}-${ant.port}" data-type="omni" transform="translate(${cx},${cy})" style="transition: opacity 0.3s, filter 0.3s">
    <circle cx="0" cy="0" r="${r}"
      fill="none" stroke="${c}" stroke-width="${strokeW}"
      stroke-dasharray="${dashLen} ${dashLen * 0.6}" opacity="0.85"/>
    ${labelEl}
  </g>`;
  });

  // ── Hub ───────────────────────────────────────────────────────────────────────
  const hub = `<circle id="${idPrefix}-hub" cx="${cx}" cy="${cy}" r="${hubRadius}" fill="${color}" opacity="0.9"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  ${omniGroups.join('')}
  ${groups.join('')}
  ${hub}
</svg>`;
}


// ── Highlight helpers ─────────────────────────────────────────────────────────

/**
 * Highlight a single antenna by index (works for both Yagi and omni).
 * @param {SVGElement} svgEl   The SVG DOM element
 * @param {number}     index   Antenna index (position in original antennas array)
 * @param {string}     color   Highlight color. Default: '#00ff88'
 * @param {string}     idPrefix
 */
function highlightAntenna(svgEl, index, color = '#00ff88', idPrefix = 'antenna') {
  const group = svgEl.getElementById(`${idPrefix}-${index}`);
  if (!group) return;
  const isOmni = group.dataset.type === 'omni';
  if (isOmni) {
    const ring = group.querySelector('circle');
    if (ring) { ring.setAttribute('stroke', color); ring.style.opacity = '1'; }
  } else {
    group.querySelectorAll('line, polygon, circle').forEach(el => {
      el.setAttribute('stroke', color);
      el.setAttribute('fill', color);
    });
  }
  group.style.opacity = '1';
  group.style.filter  = `drop-shadow(0 0 5px ${color})`;
}

/**
 * Restore an antenna to its base (dimmed) appearance.
 * @param {SVGElement} svgEl
 * @param {number}     index
 * @param {string}     color   Base color to restore to. Default: '#e8e8e8'
 * @param {string}     idPrefix
 */
function clearAntenna(svgEl, index, color = '#e8e8e8', idPrefix = 'antenna') {
  const group = svgEl.getElementById(`${idPrefix}-${index}`);
  if (!group) return;
  const isOmni = group.dataset.type === 'omni';
  if (isOmni) {
    const ring = group.querySelector('circle');
    if (ring) ring.setAttribute('stroke', color);
  } else {
    group.querySelectorAll('line, polygon, circle').forEach(el => {
      el.setAttribute('stroke', color);
      el.setAttribute('fill', color);
    });
  }
  group.style.opacity = '0.5';
  group.style.filter  = 'none';
}

/**
 * Flash an antenna briefly then restore — useful for detection events.
 * @param {SVGElement} svgEl
 * @param {number}     index
 * @param {string}     highlightColor  Default: '#00ff88'
 * @param {string}     baseColor       Default: '#e8e8e8'
 * @param {number}     durationMs      Default: 1500
 * @param {string}     idPrefix
 */
function flashAntenna(svgEl, index, highlightColor = '#00ff88', baseColor = '#e8e8e8', durationMs = 1500, idPrefix = 'antenna') {
  //console.log(`Flash Antenna: ${index}, ${highlightColor}, ${idPrefix}`)
  highlightAntenna(svgEl, index, highlightColor, idPrefix);
  setTimeout(() => clearAntenna(svgEl, index, baseColor, idPrefix), durationMs);
}


// ── Demo ──────────────────────────────────────────────────────────────────────
if (typeof require !== 'undefined' && require.main === module) {
  const fs   = require('fs');
  const path = require('path');

  // Mix of Yagi and one omni antenna
  const antennas = [
    { omni: true,                        label: 'Omni'   },
    { elements: 5, direction: 0,         label: 'Port 0' },
    { elements: 7, direction: 72,        label: 'Port 1' },
    { elements: 5, direction: 144,       label: 'Port 2' },
    { elements: 6, direction: 216,       label: 'Port 3' },
    { elements: 4, direction: 288,       label: 'Port 4' },
  ];

  const svgString = drawAntennaArray(antennas, {
    size: 400, color: '#4a9eff', hubRadius: 10, gap: 50, omniRadius: 38,
  });

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Antenna Array — Top Down</title>
  <style>
    body {
      background: #0a0f1a;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      font-family: monospace;
      color: #4a9eff;
      gap: 24px;
    }
    h2 { margin: 0; opacity: 0.6; letter-spacing: 0.15em; font-size: 13px; }
    .controls { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
    button {
      background: #0d1626;
      border: 1px solid #4a9eff44;
      color: #4a9eff;
      padding: 6px 14px;
      border-radius: 4px;
      cursor: pointer;
      font-family: monospace;
      font-size: 12px;
    }
    button:hover { background: #4a9eff22; }
  </style>
</head>
<body>
  <h2>ANTENNA ARRAY — TOP DOWN VIEW</h2>
  <div id="array-wrap">${svgString}</div>
  <div class="controls">
    ${antennas.map((a, i) => `<button onclick="demo(${i})">${a.label || 'ant-'+i}</button>`).join('')}
    <button onclick="demoAll()">Flash All</button>
  </div>

  <script>
    ${drawAntennaArray.toString()}
    ${highlightAntenna.toString()}
    ${clearAntenna.toString()}
    ${flashAntenna.toString()}

    const svg = document.querySelector('#array-wrap svg');

    // Start all antennas dimmed
    ${antennas.map((_, i) => `clearAntenna(svg, ${i}, '#4a9eff');`).join('\n    ')}

    function demo(i) { flashAntenna(svg, i, '#00ff88', '#4a9eff', 1500); }

    function demoAll() {
      ${antennas.map((_, i) => `setTimeout(() => demo(${i}), ${i * 200});`).join('\n      ')}
    }

    // Simulate random detections
    setInterval(() => {
      demo(Math.floor(Math.random() * ${antennas.length}));
    }, 2000);
  </script>
</body>
</html>`;

  fs.writeFileSync(path.join('/mnt/user-data/outputs', 'yagi-array-demo.html'), html);
  console.log('Demo written to yagi-array-demo.html');
}

if (typeof module !== 'undefined') module.exports = { drawAntennaArray, highlightAntenna, clearAntenna, flashAntenna };