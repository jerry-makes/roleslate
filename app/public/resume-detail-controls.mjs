// @ts-check
import {openDateCalendar} from './date-calendar.mjs';
import {removeSurface} from './surface-motion.mjs';
import {imageCanvas,avatarData} from './resume-photo.mjs';
import {createMonthPicker,createPhotoCropper} from './appearance-page.mjs';

export const monthPicker=createMonthPicker(openDateCalendar);
export const cropResumePhoto=createPhotoCropper({imageCanvas,avatarData,removeSurface});
