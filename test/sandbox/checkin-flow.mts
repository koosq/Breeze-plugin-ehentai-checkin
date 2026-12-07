import * as cheerio from "cheerio";
import fs from "node:fs";

const cfg: Record<string, string> = {
  ipb_member_id: JSON.stringify({ ok: true, value: "12345" }),
  ipb_pass_hash: JSON.stringify({ ok: true, value: "deadbeef" }),
  site: JSON.stringify({ ok: true, value: "EH" }),
  checkinEnabled: JSON.stringify({ ok: true, value: "true" }),
  checkinHour: JSON.stringify({ ok: true, value: "8" }),
};
const toasts: string[] = [];

(globalThis as any).BreezeHtml = { load: (h: string) => cheerio.load(h) };
(globalThis as any).bridge = {
  call: async (method: string, ...args: string[]) => {
    if (method === "dart.getAppVersion") return "3.1.3";
    if (method === "dart.getLocaleInfo") return JSON.stringify({ timeZone: "Asia/Shanghai" });
    if (method === "flutter.showToast") { toasts.push(JSON.parse(args[0]!).message); return true; }
    if (method === "load_plugin_config") return cfg[args[0]] ?? args[1] ?? "";
    if (method === "save_plugin_config") { cfg[args[0]] = String(args[1] ?? ""); return JSON.stringify({ ok: true }); }
    return "";
  },
  validateIntegrity: async () => true,
};

const fixture = fs.readFileSync(
  "/tmp/ehp_src/EhPanda-main/AppPackage/Sources/TestingSupport/Resources/Parser/Other/GalleryDetailWithGreeting.html",
  "utf8",
);

const { httpClient } = await import("../../src/network/client.ts");
let mode: "greeting" | "empty" | "bounced" = "greeting";
(httpClient as any).getText = async (url: string) => {
  console.log("GET", url, "mode", mode);
  if (mode === "greeting") return fixture;
  if (mode === "empty") return "<html><body><div id='gdd'>no eventpane here</div></body></html>";
  return "<html><body><a href='https://forums.e-hentai.org/index.php?act=Login&CODE=00'>Login</a></body></html>";
};

const svc = await import("../../src/services/checkin.service.ts");

console.log("prefs:", JSON.stringify(await svc.readCheckinPrefs()));

const fresh = await svc.runCheckin({ trigger: "manual" });
console.log("fresh:", JSON.stringify({ status: fresh.status, gains: fresh.gains, msg: fresh.message }));

mode = "empty";
const again = await svc.runCheckin({ trigger: "manual" });
console.log("again:", JSON.stringify({ status: again.status, msg: again.message }));

mode = "bounced";
const bounced = await svc.runCheckin({ trigger: "manual" });
console.log("bounced:", JSON.stringify({ status: bounced.status, msg: bounced.message }));

const state = await svc.readCheckinState();
console.log("state.lastDate:", state.lastDate, "history:", state.history.length);

// 自动签到：当天已有成功记录 → 不再请求
mode = "greeting";
const auto = await svc.maybeAutoCheckin();
console.log("auto after success:", auto === null ? "skipped" : JSON.stringify(auto.status));

console.log("toasts:", JSON.stringify(toasts));

// ---- 自动签到门控 ----
const now = svc.nowInCheckinTimezone();
const freshCfg = () => {
  cfg[svc.CHECKIN_KEYS?.state ?? "checkinState"] = JSON.stringify({ ok: true, value: "" });
};
// 清空当天记录：直接把 state 置空
const { pluginConfig } = await import("breeze-plugin-kit");
await pluginConfig.save("checkinState", "");
svc.resetCheckinRuntimeState();

mode = "greeting";
await svc.saveCheckinPrefs({ enabled: true, hour: Math.max(0, now.hour - 1) });
const autoRun = await svc.maybeAutoCheckin();
console.log("auto (hour passed):", autoRun ? autoRun.status : "skipped", "toasts:", JSON.stringify(toasts));

// 同一天再次触发 → 去重
svc.resetCheckinRuntimeState();
const autoAgain = await svc.maybeAutoCheckin();
console.log("auto dedupe:", autoAgain === null ? "skipped" : autoAgain.status);

// 小时门控：把起始时间推到当前小时之后
const laterHour = Math.min(23, now.hour + 1);
if (laterHour > now.hour) {
  await pluginConfig.save("checkinState", "");
  await svc.saveCheckinPrefs({ enabled: true, hour: laterHour });
  svc.resetCheckinRuntimeState();
  const gated = await svc.maybeAutoCheckin();
  console.log(`auto hour gate (hour<${laterHour}):`, gated === null ? "skipped" : gated.status);
} else {
  console.log("auto hour gate: 当前小时=23，跳过该用例");
}

// 关闭开关 → 不触发
await svc.saveCheckinPrefs({ enabled: false });
svc.resetCheckinRuntimeState();
const disabled = await svc.maybeAutoCheckin();
console.log("auto disabled:", disabled === null ? "skipped" : disabled.status);
