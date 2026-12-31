// 页面自己用的固定值。前后台共用的在 ../shared/constants.ts。
import { API_PREFIX } from '../shared/api.ts';

export const NS = 'dsh-todo-hub';
export const PANEL = 'todo-hub';
/** 请求地址相对页面的 baseURI，所以去掉开头的斜杠。 */
export const API = API_PREFIX.slice(1);
export const PAGE_POLL = 60_000;
export const BADGE_POLL = 300_000;
export const IMAGE_NAME = /\.(png|jpe?g|gif|webp)$/i;
/** 重复待办的撤销提示多留一会儿，撤销是找回步骤勾选的唯一办法。 */
export const UNDO_TOAST = 20_000;
export const REMIND_TICK = 30_000;
export const REMIND_REFRESH = 300_000;
/** DSH 没开时错过的提醒，只补这么久以内的。 */
export const REMIND_WINDOW = 24 * 3_600_000;
export const DETAIL_STEP = 24;
export const NAV_WIDTH = 216;
export const LIST_MIN = 480;
export const COMMON_ZONES = ['Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles'];
