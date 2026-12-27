// @ts-check
import {createResumeScreen} from './appearance-page.mjs';
// Screen-only controls shared by saved resumes and immutable job archives.
// The source HTML and print dimensions are never rewritten in storage.
const screenStyles='@media screen{#resume-output:not([data-screen-ready=true]){visibility:hidden}html,body{margin:0;padding:0}body{overflow:auto;background:transparent}.resume-output-actions{display:none!important}.resume-screen-center{display:flex;justify-content:center;min-width:100%;box-sizing:border-box}#resume-output{flex:none;margin:0!important;padding-top:0!important;transform-origin:top center}}@media print{.resume-screen-center{display:block!important;width:auto!important;min-width:0!important}#resume-output{zoom:1!important}.resume-output-actions{display:none!important}}';
// Keep vertical scrolling on the document. Only the export sheet pans across
// its viewport, so hiding its horizontal track cannot hide the vertical one.
const panStyles=`@media screen{
 html[data-fit-scroll]{scrollbar-gutter:stable}
 /* Use the laid-out A4 sheet, including the template's own rounding of 210mm. */
 #resume-output{width:max-content;display:flow-root}
 .resume-screen-center{justify-content:safe center;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}
 .resume-screen-center[tabindex]{cursor:grab}
 .resume-screen-center[data-panning]{cursor:grabbing;user-select:none}
}`;

/** @param {HTMLIFrameElement} frame @param {Parameters<typeof createResumeScreen>[2]} [options] */
export function resumeScreenPreview(frame, options = {}) {
  const styles = options.panOverflow ? screenStyles + panStyles : screenStyles;
  return createResumeScreen(frame, styles, options);
}
