const fs = require("fs");
const vm = require("vm");
const cheerio = require("cheerio");

const code = fs.readFileSync("dist/breeze-plugin-ehentai-checkin.bundle.cjs", "utf8");
const store = Object.create(null);
const calls = [];

const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, queueMicrotask,
  URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, Promise, JSON, Math, Date,
  bridge: {
    call: async (method, payload) => {
      calls.push([method, String(payload || "").slice(0, 80)]);
      if (method === "dart.getAppVersion") return "3.1.3";
      if (method === "flutter.showToast") { console.log("[toast]", JSON.parse(payload).message); return true; }
      if (method === "dart.getLocaleInfo") return JSON.stringify({ timeZone: "Asia/Shanghai" });
      if (method.includes("cache.get")) return "";
      if (method.includes("config.load")) return JSON.stringify({ ok: true, value: "" });
      return "";
    },
    validateIntegrity: async () => true,
  },
  pluginConfig: {
    load: async (key, fallback) => (key in store ? store[key] : fallback),
    save: async (key, value) => { store[key] = value; },
  },
  cache: { get: async () => null, set: async () => true, remove: async () => true },
  flutterTools: {
    showToast: async (payload) => { console.log("[toast]", payload.message); return true; },
    getLocaleInfo: async () => ({ timeZone: "Asia/Shanghai", language: "zh" }),
    getAppVersion: async () => "3.1.3",
    openWebView: async () => true,
  },
  native: {},
  fronting: undefined,
  BreezeHtml: { load: (html) => cheerio.load(html) },
  Breeze: { crypto: { sha256Hex: async (s) => require("crypto").createHash("sha256").update(s).digest("hex") } },
};
sandbox.globalThis = sandbox;
sandbox.module = { exports: {} };
sandbox.exports = sandbox.module.exports;
sandbox.process = process;
const ctx = vm.createContext(sandbox);
vm.runInContext(code, ctx, { filename: "bundle.cjs" });
const mod = sandbox.module.exports;
const api = mod && mod.default ? mod.default : mod;
console.log("bridge calls:", JSON.stringify(calls.slice(0,6)));
console.log("exports:", Object.keys(api).length, "runCheckInNow:", typeof api.runCheckInNow);

(async () => {
  const info = await api.getInfo({}, {});
  console.log("info.name:", info.data?.name ?? info.name, "version:", info.data?.version ?? info.version);
  const entry = (info.data?.function ?? info.function ?? []).find((f) => f.id === "checkin");
  console.log("checkin entry:", JSON.stringify(entry?.action));

  const page = await api.getFunctionPage({ id: "checkin", extern: {} });
  console.log("page.type:", page.scheme?.type, "title:", page.scheme?.title,
    "blocks:", page.scheme?.body?.children?.map((c) => c.key).join(","));
  console.log("status chips:", page.data?.status?.items?.map((i) => i.label).join(" | "));

  const caps = await api.getCapabilitiesBundle();
  console.log("capabilities:", caps.scheme?.actions?.map((a) => a.title + ":" + a.fnPath).join(", "));

  const settings = await api.getSettingsBundle();
  const sections = settings.scheme?.sections ?? [];
  console.log("settings sections:", sections.map((s) => s.id).join(","),
    "checkin values:", settings.data?.values?.checkinEnabled, settings.data?.values?.checkinHour);

  // 手动签到（无 cookie → 期望 unauthorized）
  const res = await api.runCheckInNow();
  console.log("manual checkin result:", JSON.stringify(res.data));
})().catch((err) => { console.error("SMOKE FAILED", err); process.exit(1); });
