// @ts-check
import {overflowTitle} from './text-overflow-title.mjs';
import {resumeScreenPreview} from './resume-screen-preview.mjs';
import {editableArchive} from './resume-edit-transition.mjs';

// Use the same local profile credential, archive transition and preview surface
// as the other native pages. The React entry is already loaded by My Jobs.
/** @param {{dialog:HTMLDialogElement}} drawer @param {import('../../ui/src/archive-transition').PreviewOptions} options */
export function linkedResumePreview(drawer,{mount,canEdit=async()=>true}) {
  return mount(drawer.dialog,{
    canEdit,overflowTitle,editableArchive,screen:resumeScreenPreview,
    read:(id,signal)=>fetch('/api/profile/career/print?id='+encodeURIComponent(id),{
      headers:{'x-profile-key':/** @type {string} */ (localStorage.getItem('career-profile-local-key'))},signal
    }),
    files:()=>/** @type {import('../../ui/src/archive-transition').PrintHost} */(window).desktopAPI?.generatedFiles
  });
}
