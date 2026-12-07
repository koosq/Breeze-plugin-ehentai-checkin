/**
 * 每日签到（E-Hentai「黎明问候」）领域模型。
 *
 * 站点机制（已从 https://github.com/EhPanda-Team/EhPanda 的
 * `Parser+Greeting.swift` / `Request.swift#GreetingRequest` 求证）：
 * 每天第一次带登录 cookie 访问 `news.php` 时，服务端在页面里插入
 * `<div id="eventpane">`，其中包含
 *   <p>It is the dawn of a new day!</p>
 *   <p>You gain <strong>30</strong> EXP, <strong>329</strong> Credits!</p>
 * 奖励在页面渲染时即已发放（无二次提交，GET 即可），刷新时间按北京时间计算。
 */

export const CHECKIN_ENABLED_CONFIG_KEY = "checkinEnabled";
export const CHECKIN_HOUR_CONFIG_KEY = "checkinHour";
export const CHECKIN_STATE_CONFIG_KEY = "checkinState";
/** 站点「黎明问候」刷新时间：北京时间 8 点。 */
export const CHECKIN_DEFAULT_HOUR = 8;
export const CHECKIN_TIMEZONE = "Asia/Shanghai";
export const CHECKIN_NEWS_PATH = "/news.php";
export const CHECKIN_HISTORY_LIMIT = 14;

export type CheckinGain = {
  EXP?: number;
  Credits?: number;
  GP?: number;
  Hath?: number;
};

export type CheckinStatus = "success" | "already" | "skipped" | "unauthorized" | "failed";

export type CheckinResult = {
  /** 本次判定结果。 */
  status: CheckinStatus;
  /** 展示用短句，例如「今日已签到」「签到成功」。 */
  message: string;
  /** 奖励（仅 success 时有值）。 */
  gains: CheckinGain;
  /** 触发方式：自动（启动 / 8 点后首次调用）或手动（设置页「立即签到」）。 */
  trigger: "auto" | "manual";
  /** 判定时的站点，EH=表站，EX=里站。 */
  site: "EH" | "EX";
  /** 本地（北京时间）日期，yyyy-MM-dd。 */
  date: string;
  /** 本地（北京时间）时间，yyyy-MM-dd HH:mm:ss。 */
  at: string;
  /** 失败 / 跳过原因补充（已格式化，可直接展示）。 */
  detail?: string;
};

export type CheckinState = {
  /** 最近一次「已签到 / 成功」对应的本地日期。 */
  lastDate: string;
  /** 最近一次判定结果。 */
  lastResult: CheckinResult | null;
  /** 最近若干条结果，最新在前。 */
  history: CheckinResult[];
  /** 最近一次「未登录」提示的日期，避免每次冷启动都弹 toast。 */
  lastWarnDate?: string;
};

export function emptyCheckinState(): CheckinState {
  return { lastDate: "", lastResult: null, history: [] };
}

export function formatGains(gains: CheckinGain): string {
  const parts: string[] = [];
  if (gains.EXP) {
    parts.push(`EXP +${gains.EXP}`);
  }
  if (gains.Credits) {
    parts.push(`Credits +${gains.Credits}`);
  }
  if (gains.GP) {
    parts.push(`GP +${gains.GP}`);
  }
  if (gains.Hath) {
    parts.push(`Hath +${gains.Hath}`);
  }
  return parts.join(" · ");
}

export function isCheckinDone(status: CheckinStatus): boolean {
  return status === "success" || status === "already";
}
