/**
 * 「每日签到」功能页（`getFunctionPage` 的 `id === "checkin"` 分支）渲染数据。
 *
 * 宿主功能页只支持 chip-list / action-grid / comic-section-list / comic-grid
 * 四种区块，因此签到状态用 chip-list 呈现：
 * - 第一块：今日状态 + 奖励 + 站点；
 * - 第二块：最近若干天的签到记录。
 * 每个 chip 都带 `openWeb` 动作，点一下即可打开站点 news.php 亲眼看结果。
 */

import type { FunctionPageContract } from "breeze-plugin-kit";
import {
  formatGains,
  isCheckinDone,
  type CheckinResult,
  type CheckinState,
} from "../domain/checkin";
import { CHECKIN_NEWS_PATH } from "../domain/checkin";
import { EH_BASE_URL, EX_BASE_URL, PLUGIN_SOURCE } from "../domain/constants";

type ChipItem = {
  label: string;
  action: {
    type: "openWeb";
    payload: { title: string; url: string };
  };
};

function newsUrl(site: "EH" | "EX"): string {
  return new URL(CHECKIN_NEWS_PATH, site === "EX" ? EX_BASE_URL : EH_BASE_URL).toString();
}

function chip(label: string, site: "EH" | "EX"): ChipItem {
  return {
    label,
    action: { type: "openWeb", payload: { title: "E-Hentai 签到页", url: newsUrl(site) } },
  };
}

function statusLabel(result: CheckinResult | null, today: string): string {
  if (!result) {
    return "尚无签到记录 · 点「立即签到」";
  }
  const done = isCheckinDone(result.status);
  const siteName = result.site === "EX" ? "里站" : "表站";
  if (result.status === "success") {
    return `今日已签到（${siteName}）· ${formatGains(result.gains) || "已领取"}`;
  }
  if (result.status === "already") {
    return `今日已签到（${siteName}）`;
  }
  if (result.status === "unauthorized") {
    return `需要登录 · ${result.message}`;
  }
  if (result.status === "failed") {
    return `${done ? "已签到" : "签到失败"} · ${result.message}`;
  }
  return `${result.message}${result.detail ? ` · ${result.detail}` : ""}`;
}

function historyLabel(result: CheckinResult): string {
  const siteName = result.site === "EX" ? "里站" : "表站";
  const gains = formatGains(result.gains);
  const time = result.at.slice(11, 16);
  switch (result.status) {
    case "success":
      return `${result.date} ${time} · ${siteName} · 成功${gains ? ` · ${gains}` : ""}`;
    case "already":
      return `${result.date} ${time} · ${siteName} · 今日已签到`;
    case "unauthorized":
      return `${result.date} ${time} · ${siteName} · 需要登录`;
    case "skipped":
      return `${result.date} ${time} · ${siteName} · ${result.message}`;
    default:
      return `${result.date} ${time} · ${siteName} · ${result.message}`;
  }
}

export function mapCheckinFunctionPage(input: {
  state: CheckinState;
  today: string;
  enabled: boolean;
  hour: number;
}): FunctionPageContract {
  const last = input.state.lastResult;
  const site: "EH" | "EX" = last?.site === "EX" ? "EX" : "EH";
  const autoText = input.enabled
    ? `自动签到：已开启 · 每天 ${input.hour}:00（北京时间）后首次打开 Breeze 触发`
    : "自动签到：已关闭（可在插件设置里打开）";

  const statusItems: ChipItem[] = [
    chip(statusLabel(last, input.today), site),
    chip(autoText, site),
    chip(
      input.state.lastDate === input.today
        ? `今日状态：已完成（${input.state.lastDate}）`
        : "今日状态：待签到",
      site,
    ),
  ];

  const historyItems: ChipItem[] = input.state.history.length
    ? input.state.history.map((item) => chip(historyLabel(item), item.site === "EX" ? "EX" : "EH"))
    : [chip("暂无历史记录", site)];

  return {
    source: PLUGIN_SOURCE,
    scheme: {
      version: "1.0.0",
      type: "page",
      title: "每日签到",
      body: {
        type: "list",
        children: [
          { type: "chip-list", key: "status" },
          { type: "chip-list", key: "history" },
        ],
      },
    },
    data: {
      status: { items: statusItems },
      history: { items: historyItems },
      hasReachedMax: true,
    },
  };
}
