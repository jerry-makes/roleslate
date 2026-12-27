// @ts-check
import {validatePresentation,windowThemeColor} from './presentation.mjs';

/**
 * @typedef {{isDestroyed():boolean,setBackgroundColor(color:string):void}} WindowFrame
 * @typedef {object} NativeTheme
 * @property {import('../ui/src/presentation.ts').Presentation['colorMode']} themeSource
 * @property {boolean} shouldUseDarkColors
 * @property {(event:'updated',callback:()=>void)=>void} on
 * @property {(event:'updated',callback:()=>void)=>void} off
 */

/**
 * @param {Awaited<ReturnType<typeof import('./presentation.mjs').createPresentationStore>>} store
 * @param {NativeTheme} nativeTheme
 * @param {()=>WindowFrame | undefined} window
 */
export function createWindowAppearance(store,nativeTheme,window) {
  let appearance=store.initial;
  nativeTheme.themeSource=appearance.colorMode;
  const color=()=>windowThemeColor(appearance,nativeTheme.shouldUseDarkColors);
  const paintFrame=()=>{
    const frame=window();
    if (frame&&!frame.isDestroyed()) frame.setBackgroundColor(color());
  };
  return {
    current:()=>appearance,
    color,
    pointerAccent:()=>appearance.defaultAccent===true?'purple':appearance.accent,
    /** @param {{once:(event:'closed',callback:()=>void)=>void}} frame */
    follow(frame) {
      nativeTheme.on('updated',paintFrame);
      frame.once('closed',()=>nativeTheme.off('updated',paintFrame));
    },
    /** @param {unknown} input */
    async save(input) {
      const next=validatePresentation(input);
      const result=await store.save(next);
      const previous=appearance;
      appearance=next;
      // A navigation-only preference must not repaint either renderer mid-fold.
      const modeChanged=nativeTheme.themeSource!==next.colorMode;
      if (modeChanged) nativeTheme.themeSource=next.colorMode;
      const dark=nativeTheme.shouldUseDarkColors;
      if (modeChanged||windowThemeColor(previous,dark)!==windowThemeColor(next,dark)) paintFrame();
      return result;
    }
  };
}
