// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {agentHistoryMotion} from './appearance-page.mjs';

export const {installAgentHistoryOrder,replaceAgentHistory}=agentHistoryMotion(reducedSurfaceMotion);
