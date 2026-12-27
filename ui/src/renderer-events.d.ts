import type {PreloadAPI} from '../preload-contract';

// Web sessions have no bridge. Even on desktop, unknown request details
// are filtered by the original event handlers before they can be stored.
declare global {
  // The bare name is used only inside the feature-detected desktop branch.
  // Do not add native capabilities to window or globalThis on web pages.
  const desktopAPI: PreloadAPI | undefined;
  interface WindowEventMap {
    'career-safe-operation-error': CustomEvent<{code?: unknown}>;
    'career-safe-request-error': CustomEvent<{code?: unknown; httpStatus?: number}>;
  }
}
