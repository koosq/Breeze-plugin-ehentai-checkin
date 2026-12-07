import { describe, expect, test } from "@rstest/core";
import { buildNewsCandidates } from "../src/network/endpoints";

/**
 * 签到页候选：里站没有 news.php（实测 404），必须能回落到表站。
 * 站点事实见 src/network/endpoints.ts 的 buildNewsCandidates 注释。
 */
describe("checkin news candidates", () => {
  test("EH 设置下只打表站", () => {
    const candidates = buildNewsCandidates("EH");
    expect(candidates.map((item) => item.url)).toEqual(["https://e-hentai.org/news.php"]);
    expect(candidates[0]?.dropSk).toBe(false);
  });

  test("EX 设置下先打里站，再回落到表站并剔掉 sk", () => {
    const candidates = buildNewsCandidates("EX");
    expect(candidates.map((item) => item.url)).toEqual([
      "https://exhentai.org/news.php",
      "https://e-hentai.org/news.php",
    ]);
    expect(candidates[0]?.dropSk).toBe(false);
    expect(candidates[1]?.dropSk).toBe(true);
    expect(candidates[1]?.site).toBe("EH");
  });
});
