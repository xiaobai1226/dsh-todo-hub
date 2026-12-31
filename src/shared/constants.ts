// 前后台都要用的固定值。

/** 收件箱项目的固定 id。 */
export const INBOX = 'inbox';
/** 页面能上传的单个文件上限。 */
export const UPLOAD_LIMIT = 50 * 1024 * 1024;
/** 跟进有变化后，在清单和「今天」里标出来的时长。 */
export const CHANGED_MS = 48 * 3_600_000;
/** 详情面板宽度范围。样式里的数字与这里一致。 */
export const DETAIL_MIN = 400;
export const DETAIL_MAX = 960;

export const fileSize = (bytes: number): string =>
  (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
