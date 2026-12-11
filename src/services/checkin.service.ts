/**
 * 每日签到（黎明问候）服务层。
 *
 * 行为约定：
 * - 站点侧无「提交」动作，只要带登录 cookie GET `/news.php`，当天首次渲染就会发奖，
 *   因此签到 = 一次 GET + 解析 `#eventpane`；
 * - 自动签到只在「北京时间 >= 8 点」且「当天尚未成功」时执行，一天最多一次；
 * - 手动签到（设置页能力按钮）随时可点，不受 8 点限制，也不会破坏当天状态。
 */

import { flutterTools, pluginConfig } from "breeze-plugin-kit";
import {
  CHECKIN_DEFAULT_HOUR,
  CHECKIN_ENABLED_CONFIG_KEY,
  CHECKIN_HISTORY_LIMIT,
  CHECKIN_HOUR_CONFIG_KEY,
  CHECKIN_STATE_CONFIG_KEY,
  CHECKIN_TIMEZONE,
  emptyCheckinState,
  formatGains,
  isCheckinDone,
  type CheckinResult,
  type CheckinState,
  type CheckinStatus,
} from "../domain/checkin";
import { httpClient } from "../network/client";
import { buildNewsCandidates } from "../network/endpoints";
import { parseGreeting } from "../parsers/greeting.parser";
import { classifyNewsPage, looksLoginBounced } from "./page-verdict";
import {
  buildRequestConfig,
  hasAuthCookie,
  readSettings,
  sanitizeForumCookie,
} from "./settings.service";

/**
 * 登录态复核用的入口：`news.php` 匿名访问也会 200（只是没有问候），
 * 而 `home.php` 未登录必 302 到 `bounce_login.php?b=d&bt=1-1`（实测 1,307 B 的论坛登录页），
 * 用它区分「今天领过了」和「cookie 掉了」。
 */
const LOGIN_PROBE_URL = "https://e-hentai.org/home.php";

/** 同一次 QuickJS 实例内，同一天只自动尝试一次，避免反复请求站点。 */
let autoAttemptDate = "";
let autoKickStarted = false;
let autoInFlight: Promise<CheckinResult | null> | null = null;

function decodeConfigValue(raw: unknown, depth = 0): unknown {
  if (raw === undefined || raw === null || depth > 4) {
    return raw;
  }
  if (typeof raw === "object") {
    const map = raw as Record<string, unknown>;
    if (map.ok === true && "value" in map) {
      return decodeConfigValue(map.value, depth + 1);
    }
    return raw;
  }
  if (typeof raw !== "string") {
    return raw;
  }
  const text = raw.trim();
  if (!text) {
    return "";
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const map = parsed as Record<string, unknown>;
      if (map.ok === true && "value" in map) {
        return decodeConfigValue(map.value, depth + 1);
      }
    }
    return parsed;
  } catch {
    return raw;
  }
}

function decodeBool(raw: unknown, fallback: boolean): boolean {
  const value = decodeConfigValue(raw);
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (text === "true" || text === "1") {
      return true;
    }
    if (text === "false" || text === "0") {
      return false;
    }
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  return fallback;
}

function decodeInt(raw: unknown, fallback: number): number {
  const value = decodeConfigValue(raw);
  // 空字符串会被 Number("") 变成 0，必须显式排除，否则默认值 8 点会被读成 0 点。
  if (value === "" || value === null || value === undefined) {
    return fallback;
  }
  const text = String(value).trim();
  if (!text) {
    return fallback;
  }
  const num = Number(text);
  return Number.isFinite(num) && num >= 0 && num <= 23 ? Math.floor(num) : fallback;
}

/** 北京时间（可通过 CHECKIN_TIMEZONE 调整）下的当前日期、时间与小时。 */
export function nowInCheckinTimezone(): { date: string; time: string; hour: number } {
  const now = new Date();
  try {
    const dateFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: CHECKIN_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const timeFormatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: CHECKIN_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const date = dateFormatter.format(now);
    const time = timeFormatter.format(now);
    const hour = Number(time.slice(0, 2));
    return { date, time, hour: Number.isFinite(hour) ? hour : now.getHours() };
  } catch {
    const pad = (value: number) => String(value).padStart(2, "0");
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    return { date, time, hour: now.getHours() };
  }
}

/** pluginConfig 在宿主没注入 bridge 时会同步抛错，`.catch()` 接不住，只能包 try。 */
async function loadPref(key: string): Promise<string> {
  try {
    const raw = await pluginConfig.load(key, "");
    return typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  } catch {
    return "";
  }
}

export async function readCheckinPrefs(): Promise<{ enabled: boolean; hour: number }> {
  const [rawEnabled, rawHour] = await Promise.all([
    loadPref(CHECKIN_ENABLED_CONFIG_KEY),
    loadPref(CHECKIN_HOUR_CONFIG_KEY),
  ]);
  return {
    enabled: decodeBool(rawEnabled, true),
    hour: decodeInt(rawHour, CHECKIN_DEFAULT_HOUR),
  };
}

export async function saveCheckinPrefs(patch: {
  enabled?: boolean;
  hour?: number;
}): Promise<void> {
  try {
    if (patch.enabled !== undefined) {
      await pluginConfig.save(CHECKIN_ENABLED_CONFIG_KEY, patch.enabled ? "true" : "false");
    }
    if (patch.hour !== undefined) {
      await pluginConfig.save(CHECKIN_HOUR_CONFIG_KEY, String(patch.hour));
    }
  } catch {
    // 宿主没注入 bridge 时静默失败：设置页下次打开会重新读默认值
  }
}

export async function readCheckinState(): Promise<CheckinState> {
  try {
    const raw = await pluginConfig.load(CHECKIN_STATE_CONFIG_KEY, "");
    const value = decodeConfigValue(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return emptyCheckinState();
    }
    const map = value as Record<string, unknown>;
    const history = Array.isArray(map.history)
      ? (map.history as CheckinResult[]).filter((item) => item && typeof item === "object")
      : [];
    const lastResult =
      map.lastResult && typeof map.lastResult === "object"
        ? (map.lastResult as CheckinResult)
        : null;
    return {
      lastDate: typeof map.lastDate === "string" ? map.lastDate : "",
      lastResult,
      history: history.slice(0, CHECKIN_HISTORY_LIMIT),
      lastWarnDate: typeof map.lastWarnDate === "string" ? map.lastWarnDate : "",
    };
  } catch {
    return emptyCheckinState();
  }
}

async function saveCheckinState(state: CheckinState): Promise<void> {
  try {
    await pluginConfig.save(CHECKIN_STATE_CONFIG_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("[EH] 保存签到状态失败", error);
  }
}

function buildResult(input: {
  status: CheckinStatus;
  message: string;
  trigger: "auto" | "manual";
  site: "EH" | "EX";
  gains?: CheckinResult["gains"];
  detail?: string;
}): CheckinResult {
  const { date, time } = nowInCheckinTimezone();
  return {
    status: input.status,
    message: input.message,
    gains: input.gains ?? {},
    trigger: input.trigger,
    site: input.site,
    date,
    at: `${date} ${time}`,
    ...(input.detail ? { detail: input.detail } : {}),
  };
}

async function persistResult(result: CheckinResult): Promise<CheckinResult> {
  const state = await readCheckinState();
  const done = isCheckinDone(result.status);
  const next: CheckinState = {
    lastDate: done ? result.date : state.lastDate,
    lastResult: result,
    history: [result, ...state.history].slice(0, CHECKIN_HISTORY_LIMIT),
  };
  await saveCheckinState(next);
  return result;
}

async function markWarnDate(date: string): Promise<void> {
  const state = await readCheckinState();
  await saveCheckinState({ ...state, lastWarnDate: date });
}

async function showToast(message: string, level: "info" | "success" | "warning" | "error") {
  try {
    await flutterTools.showToast({
      message,
      title: "E-Hentai 签到",
      seconds: 3,
      level,
    });
  } catch {
    // 宿主不支持 toast 时忽略。
  }
}

/**
 * 复核登录态：返回 false 表示 cookie 已经失效。
 * 复核自身出错时返回 true —— 网络抖动不该被当成「掉登录」。
 */
async function probeLoginState(
  settings: Awaited<ReturnType<typeof readSettings>>,
  dropSk: boolean,
): Promise<boolean> {
  try {
    const html = await httpClient.getText(
      LOGIN_PROBE_URL,
      buildRequestConfig(settings, { dropSk }),
    );
    return !looksLoginBounced(html);
  } catch {
    return true;
  }
}

/** 真正发请求并判定结果。 */
export async function runCheckin(options: {
  trigger: "auto" | "manual";
  /** 自动模式下：已过 8 点？ */
  ignoreHourGate?: boolean;
}): Promise<CheckinResult> {
  const trigger = options.trigger;
  const settings = await readSettings(undefined, { skipExProbe: true });
  const site: "EH" | "EX" = settings.site === "EX" ? "EX" : "EH";

  if (!hasAuthCookie(settings) || !sanitizeForumCookie(settings.forumCookie)) {
    return persistResult(
      buildResult({
        status: "unauthorized",
        message: "未检测到登录账号",
        trigger,
        site,
        detail: "请先在插件设置里登录 E-Hentai 账号（ipb_member_id / ipb_pass_hash）",
      }),
    );
  }

  // 里站没有 news.php（实测 404），所以候选里带一条表站兜底：同账号、同 ipb_* 登录态。
  const candidates = buildNewsCandidates(site);
  let html = "";
  let usedSite: "EH" | "EX" = site;
  const failures: string[] = [];
  let fellBack = false;
  /** 命中的候选是否剔了 sk：复核登录态时沿用同一套 cookie 处理。 */
  let usedDropSk = false;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    try {
      html = await httpClient.getText(
        candidate.url,
        buildRequestConfig(settings, { dropSk: candidate.dropSk }),
      );
      usedSite = candidate.site === "EX" ? "EX" : "EH";
      fellBack = index > 0;
      usedDropSk = candidate.dropSk;
      break;
    } catch (error) {
      const detail = String((error as Error | undefined)?.message ?? error ?? "").trim();
      failures.push(`${candidate.url} → ${detail}`);
    }
  }

  if (!html) {
    return persistResult(
      buildResult({
        status: "failed",
        message: "签到请求失败",
        trigger,
        site,
        detail: failures.join(" ‖ ").slice(0, 400),
      }),
    );
  }

  const fallbackNote = fellBack ? "（里站无 news.php，已在表站完成）" : "";

  const greeting = parseGreeting(html);
  if (greeting.found) {
    const gainText = formatGains(greeting.gains);
    return persistResult(
      buildResult({
        status: "success",
        message: `${gainText ? `签到成功：${gainText}` : "签到成功"}${fallbackNote}`,
        trigger,
        site: usedSite,
        gains: greeting.gains,
        detail: greeting.text.slice(0, 200),
      }),
    );
  }

  // 没有 eventpane：先按**结构**判定页面语义。
  // 注意：站点公告正文里就有 `reCAPTCHA` / `Turnstile` 字样，
  // 所以这里不看正文用词，只看「有没有站点导航栏 + 有没有挑战页结构」。
  const verdict = classifyNewsPage(html);
  const plain = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  if (verdict === "banned") {
    return persistResult(
      buildResult({
        status: "failed",
        message: "站点返回 IP 封禁页面",
        trigger,
        site: usedSite,
        detail: plain.slice(0, 200),
      }),
    );
  }

  if (verdict === "login-required") {
    return persistResult(
      buildResult({
        status: "unauthorized",
        message: "登录态失效",
        trigger,
        site: usedSite,
        detail: "请重新登录 E-Hentai 账号",
      }),
    );
  }

  if (verdict === "challenged") {
    return persistResult(
      buildResult({
        status: "failed",
        message: "被站点风控拦截（验证码 / Cloudflare）",
        trigger,
        site: usedSite,
        detail: "稍后再试；表站被拦时可在插件设置里切换站点",
      }),
    );
  }

  // verdict === "quiet"：页面正常但没有问候，多半是今天已经领过。
  // `news.php` 匿名也能 200，所以再打一次 `home.php` 复核登录态，
  // 避免把「cookie 掉了」误判成「已签到」。
  const loggedIn = await probeLoginState(settings, usedDropSk);
  if (!loggedIn) {
    return persistResult(
      buildResult({
        status: "unauthorized",
        message: "登录态失效",
        trigger,
        site: usedSite,
        detail: "home.php 被跳到登录页：请重新登录 E-Hentai 账号",
      }),
    );
  }

  return persistResult(
    buildResult({
      status: "already",
      message: `今日已签到（无新奖励）${fallbackNote}`,
      trigger,
      site: usedSite,
      detail: "黎明问候每天只发一次，明天 8 点后会自动再试",
    }),
  );
}

/**
 * 自动签到入口：init / getInfo / getSettingsBundle 都会调用它。
 * 满足「北京时间 >= hour」且「当天尚未成功」时才真正发请求。
 */
export async function maybeAutoCheckin(): Promise<CheckinResult | null> {
  const prefs = await readCheckinPrefs();
  if (!prefs.enabled) {
    return null;
  }

  const { date, hour } = nowInCheckinTimezone();
  if (autoAttemptDate === date) {
    return null;
  }
  if (hour < prefs.hour) {
    return null;
  }

  const state = await readCheckinState();
  if (state.lastDate === date) {
    autoAttemptDate = date;
    return null;
  }

  if (autoInFlight) {
    return autoInFlight;
  }

  autoAttemptDate = date;
  autoInFlight = (async () => {
    try {
      const result = await runCheckin({ trigger: "auto" });
      if (result.status === "success") {
        await showToast(result.message, "success");
      } else if (result.status === "unauthorized") {
        // 允许同一天稍后（登录之后）重试：这里不锁定 autoAttemptDate。
        autoAttemptDate = "";
        // 每天只提示一次「未登录」，避免每次冷启动都弹。
        const state = await readCheckinState();
        if (state.lastWarnDate !== result.date) {
          await showToast(result.message, "warning");
          await markWarnDate(result.date);
        }
      } else if (result.status === "failed") {
        // 失败允许同一天内下一次调用重试。
        autoAttemptDate = "";
        await showToast(result.message, "error");
      }
      return result;
    } catch (error) {
      autoAttemptDate = "";
      console.warn("[EH] 自动签到异常", error);
      return null;
    } finally {
      autoInFlight = null;
    }
  })();

  return autoInFlight;
}

/** 手动签到（设置页能力按钮 / 功能页按钮）。 */
export async function runCheckinNow(): Promise<{ source: string; data: Record<string, unknown> }> {
  const result = await runCheckin({ trigger: "manual" });
  const level = result.status === "success" ? "success" : result.status === "failed" ? "error" : "info";
  await showToast(
    result.status === "success" || result.status === "already"
      ? result.message
      : `${result.message}${result.detail ? ` · ${result.detail}` : ""}`,
    level,
  );
  return {
    source: "ehentai",
    data: {
      ok: result.status === "success" || result.status === "already",
      status: result.status,
      message: result.message,
      gains: result.gains,
      at: result.at,
    },
  };
}

export function resetCheckinRuntimeState(): void {
  autoAttemptDate = "";
  autoInFlight = null;
  autoKickStarted = false;
}

/**
 * 从任意插件入口（getInfo / getSettingsBundle / 首页列表 / 搜索 / 详情）顺带触发一次
 * 自动签到判定。
 *
 * 为什么需要它：宿主只在「插件同步有 diff」或安装/更新后才调用 `init()`，
 * 冷启动打开 Breeze 未必会走到 init。把判定挂到每个入口上，用户当天第一次
 * 用到这个插件时就会补签到；判定本身有「当天已试过 / 已签到」双重去重，
 * 所以重复调用最多只多读一次本地配置。
 */
export function kickAutoCheckin(reason: string): void {
  if (autoKickStarted) {
    return;
  }
  autoKickStarted = true;
  void maybeAutoCheckin().catch((error) => {
    console.warn(`[EH] 自动签到(${reason})异常`, error);
  });
}
