// Optional in a standalone browser. Only the subset used by navigation guards.
// No polyfill. The existing document and keyboard fallback stays active.
interface WorkbenchNavigationEvent extends Event {
  readonly navigationType: 'push' | 'replace' | 'reload' | 'traverse';
  readonly downloadRequest: string | null;
  readonly destination: {readonly sameDocument: boolean; readonly key: string | null; readonly url: string};
}
interface WorkbenchNavigation {
  readonly currentEntry?: {readonly key:string} | null;
  addEventListener(type:'navigate', handle:(event:WorkbenchNavigationEvent)=>void, options?:AddEventListenerOptions):void;
  addEventListener(type:'navigateerror', handle:(event:ErrorEvent)=>void, options?:AddEventListenerOptions):void;
  traverseTo(key:string):unknown;
}
interface Window {readonly navigation?:WorkbenchNavigation}
// Referenced only inside the navigate listener registered on window.navigation.
declare const navigation: WorkbenchNavigation;
