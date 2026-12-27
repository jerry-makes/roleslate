// @ts-check
/** @typedef {import('../../ui/src/RoadmapTour').RoadmapGlobal} RoadmapGlobal */
import {mountRoadmap} from './appearance-page.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {beginTourVisit,finishTourVisit} from './product-tour-topics.mjs';
import {createMap} from './roadmap-map.mjs';
import {showDemoClick} from './roadmap-pointer.mjs';
import {taskArea} from './shell-view.mjs';
import * as steps from './roadmap-steps.mjs';

const inPractice=document.documentElement.hasAttribute('data-roadmap-practice');
export function installRoadmap(){
  return mountRoadmap({
    steps,createMap,showDemoClick,inPractice,reducedSurfaceMotion,beginTourVisit,finishTourVisit,
    areaPath:path=>taskArea(path)[2],
    ensureSurface:exit=>/** @type {typeof window & RoadmapGlobal} */ (window).ensureRoadmapSurface(exit),
    session:()=>/** @type {typeof globalThis & RoadmapGlobal} */ (globalThis).desktopAPI?.roadmap,
    loadTabs:()=>import('./time-route-view.mjs'),
    loadPageTour:()=>import('./product-tour.mjs'),
    loadToast:()=>import('./ui-surfaces.mjs')
  });
}
