/**
 * 解析 E-Hentai / ExHentai 的「黎明问候」区块（`#eventpane`）。
 *
 * 页面结构（EhPanda fixture `GalleryDetailWithGreeting.html` 实测）：
 * <div id="eventpane">
 *   <p>It is the dawn of a new day!</p>
 *   <p>Reflecting on your journey so far, ...</p>
 *   <p>You gain <strong>30</strong> EXP, <strong>329</strong> Credits!</p>
 * </div>
 * GP / Hath 出现时同样是 `You gain <strong>N</strong> GP, ...` 的形式。
 */

import type { CheerioAPI } from "breeze-plugin-kit";
import type { CheckinGain } from "../domain/checkin";

export type GreetingParse = {
  /** 页面里是否出现 `#eventpane`（= 今天这次请求触发了新的黎明问候）。 */
  found: boolean;
  /** 是否出现「dawn of a new day」字样。 */
  dawn: boolean;
  /** 解析出的奖励。 */
  gains: CheckinGain;
  /** 区块纯文本，便于日志与兜底展示。 */
  text: string;
};

const GAIN_TYPE_RE = /(EXP|Credits|GP|Hath)\b/gi;
const NUMBER_TYPE_RE = /([\d][\d,]*)\s*(EXP|Credits|GP|Hath)\b/gi;
const TYPE_NUMBER_RE = /(EXP|Credits|GP|Hath)\s*[:+]?\s*([\d][\d,]*)/gi;

function toInt(raw: string): number {
  const value = Number(String(raw).replace(/[, ]/g, ""));
  return Number.isFinite(value) ? value : 0;
}

function assignGain(gains: CheckinGain, type: string, amount: number): void {
  if (!amount) {
    return;
  }
  switch (type.toUpperCase()) {
    case "EXP":
      gains.EXP = (gains.EXP ?? 0) + amount;
      break;
    case "CREDITS":
      gains.Credits = (gains.Credits ?? 0) + amount;
      break;
    case "GP":
      gains.GP = (gains.GP ?? 0) + amount;
      break;
    case "HATH":
      gains.Hath = (gains.Hath ?? 0) + amount;
      break;
    default:
      break;
  }
}

/**
 * 从任意文本里抽出「数值 + 类型」组合。
 * 先按 `30 EXP, 329 Credits` 顺序匹配；没有命中再按 `EXP: 30` 反向匹配。
 */
export function parseGains(text: string): CheckinGain {
  const gains: CheckinGain = {};
  const source = String(text ?? "");
  if (!source) {
    return gains;
  }
  let matched = false;
  for (const match of source.matchAll(NUMBER_TYPE_RE)) {
    matched = true;
    assignGain(gains, match[2], toInt(match[1]));
  }
  if (!matched && GAIN_TYPE_RE.test(source)) {
    for (const match of source.matchAll(TYPE_NUMBER_RE)) {
      assignGain(gains, match[1], toInt(match[2]));
    }
  }
  GAIN_TYPE_RE.lastIndex = 0;
  return gains;
}

export function parseGreeting(html: string): GreetingParse {
  const raw = String(html ?? "");
  if (!raw.trim()) {
    return { found: false, dawn: false, gains: {}, text: "" };
  }

  let paneText = "";
  let found = false;
  try {
    const $: CheerioAPI = BreezeHtml.load(raw);
    const $pane = $("#eventpane");
    found = $pane.length > 0;
    if (found) {
      paneText = $pane.text();
    }
  } catch {
    // BreezeHtml 不可用时退回正则（旧版宿主兜底）。
    const match = raw.match(/<div[^>]*id=["']eventpane["'][^>]*>([\s\S]*?)<\/div>/i);
    if (match) {
      found = true;
      paneText = match[1].replace(/<[^>]+>/g, " ");
    }
  }

  const normalized = paneText.replace(/\s+/g, " ").trim();
  return {
    found,
    dawn: /dawn of a new day/i.test(normalized),
    gains: found ? parseGains(normalized) : {},
    text: normalized,
  };
}
