// @ts-check
/** @import {HomeHost, ReadHome} from '../../ui/src/home-workspace.ts' */
import {workbenchUrl} from './workbench-paths.mjs';
import {mountHomeWorkspace} from './appearance-page.mjs';
import {pageState} from './session-navigation.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';

import {removeSurface} from './surface-motion.mjs';
import {scheduleForm} from './calendar-client.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {requestJson,checkedProfileKey} from './request-json.mjs';
import {homeStages,homeLimits,projectHome} from './home-data.mjs';

/** @param {HomeHost} root @param {ReadHome} get */
export function renderHome(root,get){
  return mountHomeWorkspace(root,get,{
    workbenchUrl,pageState,showReadPlaceholder,updateTourInventory,removeSurface,
    scheduleForm,createDrawer,requestJson,checkedProfileKey,homeStages,homeLimits,projectHome,
    loadSchedule:()=>import('./appearance-page.mjs')
  });
}
