import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "@rstest/core";
import { classifyNewsPage, hasEventPane, looksLoginBounced } from "../src/services/page-verdict";

function fixture(name: string): string {
  return readFileSync(join(__dirname, "fixtures", name), "utf8");
}

describe("classifyNewsPage", () => {
  it("公告正文提到 Turnstile/reCAPTCHA 但导航栏还在 → quiet（不是挑战页）", () => {
    const html = fixture("news-announcement.html");
    expect(html.includes("reCAPTCHA")).toBe(true);
    expect(classifyNewsPage(html)).toBe("quiet");
  });

  it("只有 eventpane → greeting", () => {
    expect(classifyNewsPage(fixture("news-eventpane.html"))).toBe("greeting");
  });

  it("eventpane 压过其它标记", () => {
    const html = `<div id="eventpane">x</div><p>temporarily banned</p>`;
    expect(classifyNewsPage(html)).toBe("greeting");
  });

  it("真正的 Cloudflare 挑战页 → challenged", () => {
    expect(classifyNewsPage(fixture("news-challenge.html"))).toBe("challenged");
  });

  it("有导航栏时即便带 cf-chl 也不算挑战 → quiet", () => {
    const html = `<div id="nb" class="nosel">nav</div><script>_cf_chl_opt</script>`;
    expect(classifyNewsPage(html)).toBe("quiet");
  });

  it("未登录弹回 bounce_login.php → login-required", () => {
    expect(classifyNewsPage(fixture("news-bounce-login.html"))).toBe("login-required");
  });

  it("IP 封禁 → banned", () => {
    expect(classifyNewsPage(`<p>Your IP address has been temporarily banned.</p>`)).toBe("banned");
  });

  it("普通新闻页 → quiet", () => {
    expect(classifyNewsPage(`<div id="nb" class="nosel">nav</div><div class="news">x</div>`)).toBe("quiet");
  });

  it("空串 → quiet", () => {
    expect(classifyNewsPage("")).toBe("quiet");
  });

  it("注释里的裸 id=\"nb\" 串不能当导航栏（必须锚到 div 标签）", () => {
    const html = `<p>see id="nb" in docs</p><script>_cf_chl_opt</script>`;
    expect(classifyNewsPage(html)).toBe("challenged");
  });
});

describe("登录态辅助", () => {
  it("home.php 正常页不是登录跳转", () => {
    const html = fixture("home-logged-in.html");
    expect(looksLoginBounced(html)).toBe(false);
    expect(classifyNewsPage(html)).toBe("quiet");
  });

  it("home.php 被跳到登录页 → looksLoginBounced", () => {
    expect(looksLoginBounced(fixture("news-bounce-login.html"))).toBe(true);
  });

  it("hasEventPane 只认容器 id", () => {
    expect(hasEventPane(`<div id="eventpane">`)).toBe(true);
    expect(hasEventPane(`eventpane`)).toBe(false);
  });
});
