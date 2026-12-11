/**
 * `/news.php` 页面判定：**只看结构，不看正文用词**。
 *
 * 为什么不用关键词判定：站点公告正文里会写
 * `Forum logins have also been changed to use Turnstile instead of reCAPTCHA`，
 * 只要正则里带 `captcha`，正常页面就会被判成「被站点风控拦截」。
 * 2026-12-11 实测：`https://e-hentai.org/news.php` 正常返回 200 / 49,887 B，
 * `Cloudflare` 0 次、`captcha` 1 次（就是那句公告）、`eventpane` 0 次。
 *
 * 结构依据（同一次实测）：
 * - 正常页面一定带站点导航栏 `<div id="nb" class="nosel">`；
 * - Cloudflare 挑战页没有导航栏，且带 `cf-chl` / `_cf_chl_opt` / `challenge-platform` /
 *   `id="challenge-form"` / `<title>Just a moment…` / `cf-turnstile` / `g-recaptcha`；
 * - 未登录会被跳到 `bounce_login.php`，页面里是 `name="ipb_login_form"` 的论坛登录表单；
 * - IP 封禁页有确定文案（`temporarily banned` / `IP Banned`），同样没有导航栏。
 *
 * 判定顺序：`#eventpane`（有奖就是成功，压过一切）→ 封禁 → 登录 → 挑战 → 正常。
 */

export type NewsVerdict = "greeting" | "banned" | "challenged" | "login-required" | "quiet";

/** 正常页面必有的站点导航栏（锚到 `<div … id="nb">`，避免正文/注释里的裸字符串误命中）。 */
const NAV_RE = /<div[^>]*\bid=["']nb["']/i;
/** 黎明问候的容器：出现它就说明今天刚发过奖。 */
const EVENTPANE_RE = /id=["']eventpane["']/i;
/** IP 封禁（文案确定，不与风控混淆）。 */
const BANNED_RES = [/temporarily banned/i, /IP\s*Banned/i];
/** 未登录：被弹到 bounce_login.php，或直接是论坛登录表单。 */
const LOGIN_RES = [
  /bounce_login\.php/i,
  /ipb_login_form/i,
  /This page requires you to log on/i,
  /You are not logged in/i,
];
/** 真正的挑战/拦截页才有的结构标记。 */
const CHALLENGE_RES = [
  /cf-chl/i,
  /_cf_chl_opt/i,
  /challenge-platform/i,
  /cdn-cgi\/challenge/i,
  /<title>[^<]*(Just a moment|Attention Required)/i,
  /id=["']challenge-form["']/i,
  /cf-turnstile/i,
  /g-recaptcha/i,
];

/** 页面里有没有黎明问候容器。 */
export function hasEventPane(html: string): boolean {
  return EVENTPANE_RE.test(html);
}

/** 页面是不是「未登录」的表现（`news.php` 与 `home.php` 共用）。 */
export function looksLoginBounced(html: string): boolean {
  return LOGIN_RES.some((re) => re.test(html));
}

/** 判定 `/news.php` 的语义。`html` 必须是原始 HTML，不要先剥标签。 */
export function classifyNewsPage(html: string): NewsVerdict {
  if (!html) {
    return "quiet";
  }
  if (hasEventPane(html)) {
    return "greeting";
  }
  if (BANNED_RES.some((re) => re.test(html))) {
    return "banned";
  }
  if (looksLoginBounced(html)) {
    return "login-required";
  }
  // 挑战页判据必须同时满足：**没有站点导航栏** + 有挑战标记。
  // 公告正文里出现 captcha / turnstile 字样时导航栏还在，因此不会误判。
  if (!NAV_RE.test(html) && CHALLENGE_RES.some((re) => re.test(html))) {
    return "challenged";
  }
  return "quiet";
}
