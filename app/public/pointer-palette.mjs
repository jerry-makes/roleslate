// @ts-check
// SVG cursors are separate images, so they cannot inherit CSS theme variables.
// Use only the validated seed, never an arbitrary style or URL from a renderer.
/** @param {string|null|undefined} accent @param {unknown} custom @param {string|null|undefined} mode */
export function pointerSeed(accent, custom, mode) {
  if (mode === 'system') return 'system';
  if (accent === 'custom' && typeof custom === 'string' && /^#[\da-f]{6}$/i.test(custom)) return custom.toLowerCase();
  if (accent === 'teal') return '#14665d';
  if (accent === 'blue') return '#2456a8';
  return '#6351a3';
}

/** @param {string} seed */
export function arrowPalette(seed) {
  // Keep the same hit targets and interaction states with native artwork.
  if (seed === 'system') return {
    '--wb-arrow': 'auto', '--wb-point': 'pointer', '--wb-press': 'pointer',
    '--wb-text': 'text', '--wb-sort': 'grab', '--wb-sorting': 'grabbing',
    '--wb-width': 'col-resize', '--wb-height': 'row-resize'
  };
  // A contrasting keyline keeps the chosen hue recognizable even on a matching surface.
  const [r,g,b] = (/** @type {RegExpMatchArray} */(seed.slice(1).match(/../g))).map(hex => {
    const v = parseInt(hex, 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  const edge = .2126*r + .7152*g + .0722*b > .18 ? '%23171822' : 'white';
  const ink = seed.replace('#', '%23');
  /** @param {number} w @param {number} h @param {number} x @param {number} y @param {string} fallback @param {string} drawing */
  const symbol = (w, h, x, y, fallback, drawing) =>
    `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${drawing}</svg>") ${x} ${y},${fallback}`;
  /** @param {number} width @param {string} path */
  const strokes = (width, path) =>
    `<g fill='none' stroke-linejoin='round' stroke-linecap='round'><path stroke='${edge}' stroke-width='${width+1.5}' d='${path}'/><path stroke='${ink}' stroke-width='${width}' d='${path}'/></g>`;
  // Fill to the stroke centerline, sharing the tip, outer corner and notch.
  const upper = 'M3 3L15 10.5 9 11.5';
  const shape = upper + ' 6 17Z';
  /** @param {number} width @param {boolean} down @param {string} fallback */
  const cursor = (width, down, fallback) => {
    const fill = down ? `<path fill='${ink}' d='${upper}Z'/>` : '';
    return symbol(19, 21, 3, 3, fallback, `<g fill='none' stroke-linejoin='round'><path stroke='${edge}' stroke-width='${width+1.5}' d='${shape}'/><path stroke='${ink}' stroke-width='${width}' d='${shape}'/></g>${fill}`);
  };
  return {
    '--wb-arrow': cursor(1.25, false, 'auto'),
    '--wb-point': cursor(2, false, 'pointer'),
    '--wb-press': cursor(2, true, 'pointer'),
    '--wb-text': symbol(11, 21, 5, 10, 'text',
      strokes(1.3, 'M2.5 3Q5.5 3 5.5 5Q5.5 3 8.5 3M5.5 5V16M2.5 18Q5.5 18 5.5 16Q5.5 18 8.5 18')),
    '--wb-sort': symbol(17, 23, 8, 11, 'grab',
      strokes(1.6, 'M5 6L8.5 3 12 6M5 17L8.5 20 12 17') +
      strokes(2.2, 'M6.5 9.5h.1m3.9 0h.1M6.5 13.5h.1m3.9 0h.1')),
    '--wb-sorting': symbol(17, 23, 8, 11, 'grabbing',
      strokes(1.8, 'M5 5.5L8.5 2.5 12 5.5M5 17.5L8.5 20.5 12 17.5') +
      `<rect x='4.5' y='8.5' width='8' height='6' rx='2' stroke='${edge}' stroke-width='1.3' fill='${ink}'/>`),
    '--wb-width': symbol(23, 17, 11, 8, 'col-resize',
      strokes(1.5, 'M6.5 5L3 8.5 6.5 12M3 8.5H19.5M16 5L19.5 8.5 16 12M11.5 3V14')),
    '--wb-height': symbol(17, 23, 8, 11, 'row-resize',
      strokes(1.5, 'M5 6.5L8.5 3 12 6.5M8.5 3V19.5M5 16L8.5 19.5 12 16M3 11.5H14'))
  };
}
