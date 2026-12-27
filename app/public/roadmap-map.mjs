// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {createRoadmapMap} from './appearance-page.mjs';

/**
 * @typedef {Parameters<typeof createRoadmapMap>} Options
 * @param {Options[0]} saved
 * @param {Options[1]} closePreview
 * @param {Options[2]} openNode
 */
export function createMap(saved,closePreview,openNode){
 return createRoadmapMap(saved,closePreview,openNode,reducedSurfaceMotion);
}
