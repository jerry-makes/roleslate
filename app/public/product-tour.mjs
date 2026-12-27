// @ts-check
import {enterFloatingSurface,removeFloatingSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {createPageTour} from './appearance-page.mjs';
import * as entries from './product-tour-topics.mjs';
import * as examples from './product-tour-examples.mjs';
import * as sections from './product-tour-sections.mjs';
import {featureRegion} from './tour-feature-region.mjs';
import {productTourCopy} from './product-tour-copy.mjs';
import {showResultToast} from './ui-surfaces.mjs';

export const installPageTour=createPageTour({
  entries,examples,sections,featureRegion,productTourCopy,showResultToast,
  enterFloatingSurface,removeFloatingSurface,reducedSurfaceMotion,
  loadDriverModule:()=>import('/vendor/driver.mjs'),
  loadEditor:()=>import('./preparation-client.mjs')
});
