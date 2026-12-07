import { EH_BASE_URL, EX_BASE_URL } from "../domain/constants";
import { CHECKIN_NEWS_PATH } from "../domain/checkin";
import type { SiteSetting } from "../domain/types";
import { splitComicId } from "../utils/guards";
import { validationError } from "../errors/plugin-error";
import { ensureAllowedHostUrl } from "../utils/url";

function resolveSiteBase(site: SiteSetting): string {
  return site === "EX" ? EX_BASE_URL : EH_BASE_URL;
}

export function buildSearchEndpoint(
  keyword: string,
  page: number,
  site: SiteSetting,
  extraQuery?: Record<string, unknown>,
): string {
  const url = new URL("/", resolveSiteBase(site));
  url.searchParams.set("f_search", keyword);
  for (const [key, rawValue] of Object.entries(extraQuery ?? {})) {
    if (rawValue === undefined || rawValue === null) {
      continue;
    }
    const value = String(rawValue).trim();
    if (!value) {
      continue;
    }
    url.searchParams.set(key, value);
  }
  if (page > 1) {
    url.searchParams.set("page", String(page - 1));
  }
  return ensureAllowedHostUrl(url.toString());
}

export function buildSearchNavigationEndpoint(navigationUrl: string, site: SiteSetting): string {
  return ensureAllowedHostUrl(navigationUrl, resolveSiteBase(site));
}

export function buildFavoritesEndpoint(
  site: SiteSetting,
  options?: { favcat?: string; sort?: string },
): string {
  const url = new URL("/favorites.php", resolveSiteBase(site));
  const favcat = String(options?.favcat ?? "")
    .trim()
    .toLowerCase();
  if (favcat && favcat !== "a" && favcat !== "all") {
    url.searchParams.set("favcat", favcat);
  }
  const sort = String(options?.sort ?? "")
    .trim()
    .toLowerCase();
  if (sort && sort !== "f") {
    url.searchParams.set("inline_set", `fs_${sort}`);
  }
  // 注意：e-hentai / exhentai 的收藏页会忽略 `?page=` 参数（实测 `?page=1`
  // 与 `?page=2` 返回与第一页完全相同的内容），翻页必须使用页面导航里的
  // `next` 游标（`favorites.php?next=...`）。因此这里不再拼接 `page` 参数，
  // 取第 N 页时由 getFavoritesService 从第一页开始跟随 nextUrl 逐页跳转。
  return ensureAllowedHostUrl(url.toString());
}

export function buildFavoritePopupEndpoint(comicId: string, site: SiteSetting): string {
  const { gid, token } = splitComicId(comicId);
  if (!gid || !token) {
    throw validationError("comicId format is invalid");
  }
  const url = new URL("/gallerypopups.php", resolveSiteBase(site));
  url.searchParams.set("gid", gid);
  url.searchParams.set("t", token);
  url.searchParams.set("act", "addfav");
  return ensureAllowedHostUrl(url.toString());
}

export function buildDetailEndpoint(comicId: string, site: SiteSetting, page = 0): string {
  const { gid, token } = splitComicId(comicId);
  if (!gid || !token) {
    throw validationError("comicId format is invalid");
  }
  const url = new URL(`/g/${gid}/${token}/`, resolveSiteBase(site));
  if (page > 0) {
    url.searchParams.set("p", String(page));
  }
  return ensureAllowedHostUrl(url.toString());
}

export function buildCommentsEndpoint(comicId: string, site: SiteSetting): string {
  const url = new URL(buildDetailEndpoint(comicId, site));
  url.searchParams.set("hc", "1");
  return ensureAllowedHostUrl(url.toString());
}

export function buildImagePageEndpoint(imagePageUrl: string, reloadKey?: string): string {
  const url = new URL(ensureAllowedHostUrl(imagePageUrl));
  const normalizedReloadKey = String(reloadKey ?? "").trim();
  if (normalizedReloadKey) {
    url.searchParams.set("nl", normalizedReloadKey);
  }
  return ensureAllowedHostUrl(url.toString());
}

/**
 * 「黎明问候」（每日签到）页面。
 *
 * 站点在当天首次带登录 cookie 加载该页时发放奖励，并把结果写进
 * `<div id="eventpane">`。GET 即可，无二次提交。
 */
export function buildNewsEndpoint(site: SiteSetting): string {
  return ensureAllowedHostUrl(new URL(CHECKIN_NEWS_PATH, resolveSiteBase(site)).toString());
}

export type NewsCandidate = {
  url: string;
  /** 这次请求实际打到的站点 */
  site: SiteSetting;
  /** 跨站回落时剔掉 sk（sk 与站点绑定，带过去会被当成别的会话） */
  dropSk: boolean;
};

/**
 * 签到页候选列表，按优先级排列。
 *
 * 站点事实（2026-12 实测，未带 cookie）：
 * - `https://e-hentai.org/news.php` → 200，带 `#eventpane`（黎明问候）的页面只在表站；
 * - `https://exhentai.org/news.php` → 404，里站没有这个路径（`/` 也只会 302 到 forums remoteapi）。
 *
 * 两个站共用同一套 `ipb_member_id` / `ipb_pass_hash`，所以里站账号也能在表站签到；
 * 里站设置下先打里站，404 再回落到表站，并剔掉 sk。
 */
export function buildNewsCandidates(site: SiteSetting): NewsCandidate[] {
  const tableUrl = ensureAllowedHostUrl(new URL(CHECKIN_NEWS_PATH, EH_BASE_URL).toString());
  if (site !== "EX") {
    return [{ url: tableUrl, site: "EH", dropSk: false }];
  }
  return [
    {
      url: ensureAllowedHostUrl(new URL(CHECKIN_NEWS_PATH, EX_BASE_URL).toString()),
      site: "EX",
      dropSk: false,
    },
    { url: tableUrl, site: "EH", dropSk: true },
  ];
}
