// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {playRoadmapClick} from './appearance-page.mjs';

export {roadmapFrame} from './appearance-page.mjs';
/** @param {Parameters<typeof playRoadmapClick>[0]} actions */
export const showDemoClick=actions=>playRoadmapClick(actions,reducedSurfaceMotion);
