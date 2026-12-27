// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {resizeSurfaceOnce} from './surface-size.mjs';
import {createPoolGallery} from './appearance-page.mjs';

export const {updatePoolNumber,installPoolGalleryLayout,installPoolHeaderA}=
  createPoolGallery(reducedSurfaceMotion,resizeSurfaceOnce);
