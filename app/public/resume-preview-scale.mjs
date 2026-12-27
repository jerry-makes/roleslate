// @ts-check
// Screen-only zoom: displayed 100% is 80% of the fixed A4 CSS canvas.
export const PREVIEW_BASE_SCALE=.8;
/** @param {number} value */
export const clampPreviewScale=value=>Math.max(.4,Math.min(1.2,value));
/** @param {number} scale */
export const previewPercent=scale=>Math.round(scale/PREVIEW_BASE_SCALE*100);
