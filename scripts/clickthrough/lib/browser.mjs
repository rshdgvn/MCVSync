import path from "node:path";

export const APP_URL = "http://localhost:5173";
export const PORTAL_URL = "http://localhost:5174";
export const API_URL = "http://localhost:8000/api";
export const PASSWORD = "Clickthrough-2026";
export const VIEWPORTS = {
  mobile: { width: 360, height: 740 },
  desktop: { width: 1440, height: 900 },
};

let forcedViewport = null;

export function forceViewport(mode) {
  forcedViewport = mode;
}

const results = [];
const pageErrors = [];

export function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
}

export function finish() {
  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" | "));
  const failed = results.filter((result) => !result.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  return failed;
}

export const visible = (locator) => locator.locator("visible=true").first();

export async function openAs(browser, email, requestedMode) {
  const mode = forcedViewport ?? requestedMode;
  const context = await browser.newContext({
    viewport: VIEWPORTS[mode],
    isMobile: mode === "mobile",
    hasTouch: mode === "mobile",
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`${email}/${mode}: ${error.message}`));
  await signIn(page, APP_URL, email);
  return { context, page };
}

async function signIn(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20000 });
}

const portalSessions = new Map();

export async function openPortal(browser, email, requestedMode, options = {}) {
  const mode = forcedViewport ?? requestedMode;
  const context = await browser.newContext({
    viewport: VIEWPORTS[mode],
    isMobile: mode === "mobile",
    hasTouch: mode === "mobile",
    storageState: portalSessions.get(email),
    ...options,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`${email}/${mode}: ${error.message}`));
  if (!portalSessions.has(email)) {
    await signIn(page, PORTAL_URL, email);
    const { cookies } = await context.storageState();
    portalSessions.set(email, { cookies, origins: [] });
  }
  return { context, page };
}

export async function apiGet(page, url) {
  return page.evaluate(async (target) => {
    const response = await fetch(target, { credentials: "include", headers: { Accept: "application/json" } });
    return response.json();
  }, url);
}

export async function apiPost(page, url, body = null, headers = {}) {
  return page.evaluate(async ({ target, payload, extraHeaders }) => {
    await fetch("http://localhost:8000/sanctum/csrf-cookie", { credentials: "include" });
    const token = decodeURIComponent(
      document.cookie
        .split("; ")
        .find((row) => row.startsWith("XSRF-TOKEN="))
        ?.split("=")[1] ?? "",
    );
    const response = await fetch(target, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json", "X-XSRF-TOKEN": token, ...extraHeaders },
      body: payload === null ? undefined : JSON.stringify(payload),
    });
    return response.json();
  }, { target: url, payload: body, extraHeaders: headers });
}

export async function noHorizontalScroll(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  check(`${label}: no horizontal scroll`, scrollWidth <= innerWidth, `${scrollWidth} <= ${innerWidth}`);
}

export function screenshotter(directory) {
  return (page, name) => page.screenshot({ path: path.join(directory, `${name}.png`), fullPage: true });
}

export async function scan(page, code) {
  const input = page.getByLabel("Barcode");
  await input.fill(code);
  await input.press("Enter");
}

export async function scanPanelPinned(page, label) {
  const panel = page.getByRole("region", { name: "Scan panel" });
  const original = page.viewportSize();
  const phone = original.width < 1024;
  await page.setViewportSize({ width: original.width, height: phone ? 480 : 400 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(150);
  const state = await panel.evaluate((node) => {
    const { top, bottom } = node.getBoundingClientRect();
    const banner = [...document.querySelectorAll('[role="status"]')].find((status) => status.textContent.startsWith("Offline"));
    const input = node.querySelector('input[aria-label="Barcode"]').getBoundingClientRect();
    const hit = document.elementFromPoint(input.left + 60, input.top + input.height / 2);
    return {
      top,
      bottom,
      scrolled: window.scrollY,
      bannerBottom: banner ? banner.getBoundingClientRect().bottom : 0,
      inputReachable: Boolean(hit?.closest('[aria-label="Scan panel"]')),
      position: getComputedStyle(node).position,
    };
  });
  if (phone) {
    check(`${label}: scan panel stays pinned while scrolled`, state.scrolled > 100 && Math.abs(state.top - state.bannerBottom) <= 1, JSON.stringify(state));
    check(`${label}: barcode input stays reachable`, state.inputReachable, JSON.stringify(state));
    check(`${label}: pinned panel leaves room for the lines`, state.bottom < 480 - 68, JSON.stringify(state));
  } else {
    check(`${label}: scan panel sits in its column on desktop`, state.position === "static", JSON.stringify(state));
  }
  await page.setViewportSize(original);
  await page.evaluate(() => window.scrollTo(0, 0));
  await noHorizontalScroll(page, `${label}: pinned panel`);
}

export async function runFlow(label, flow) {
  try {
    await flow();
  } catch (error) {
    check(`${label} flow completed`, false, error.message.split("\n")[0]);
    console.log(error.stack);
  }
}

export function layoutOf(page) {
  return page.viewportSize().width < 768 ? "mobile" : "desktop";
}

export async function openLineTab(page, name) {
  const tab = page.getByRole("tab", { name });
  if (await tab.isVisible()) {
    await tab.click();
  }
}

export async function openFromSidebar(page, name) {
  if (layoutOf(page) === "mobile") {
    await page.getByRole("button", { name: "Toggle Sidebar" }).locator("visible=true").first().click();
  }
  await visible(page.getByRole("link", { name, exact: true })).click();
}

export const sidebar = (page) => page.locator("[data-sidebar=sidebar]").locator("visible=true").first();

export async function withSidebar(page, work) {
  if (layoutOf(page) === "desktop") {
    return work();
  }
  if ((await sidebar(page).count()) === 0) {
    await page.getByRole("button", { name: "Toggle Sidebar" }).locator("visible=true").first().click();
    await sidebar(page).waitFor();
  }
  const result = await work();
  await page.keyboard.press("Escape");
  await sidebar(page).waitFor({ state: "detached" });
  return result;
}

export function rowFor(page, ...texts) {
  return texts.reduce((rows, text) => rows.filter({ hasText: text }), page.locator("tr, li").locator("visible=true")).first();
}

export async function rowAction(page, row, mode, label) {
  if (mode === "mobile") {
    await row.getByRole("button", { name: "Row actions" }).click();
    await page.getByRole("menuitem", { name: label }).click();
    return;
  }
  await row.getByRole("button", { name: label }).click();
}

export async function pickFromCombobox(page, triggerId, searchLabel, search, optionName) {
  await page.locator(`#${triggerId}`).click();
  await page.getByLabel(searchLabel).fill(search);
  await visible(page.getByRole("option", { name: optionName })).locator("button").click();
}

const PENDING_LINK = 'a[aria-label$="offline changes waiting to sync"]';
const QUEUE_WRITE = /\/(receive\/confirm|receive\/discrepancy|fulfill\/pick)$/;

export async function pendingCount(page) {
  const link = page.locator(PENDING_LINK).first();
  if ((await link.count()) === 0) {
    return 0;
  }
  const label = await link.getAttribute("aria-label", { timeout: 1000 }).catch(() => null);
  return label ? Number.parseInt(label, 10) : 0;
}

export async function waitForPendingCount(page, expected, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if ((await pendingCount(page)) === expected) {
      return true;
    }
    await page.waitForTimeout(250);
  }
  return false;
}

export async function goOffline(context, page) {
  await context.setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
}

export function recordQueueWrites(page) {
  const writes = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && QUEUE_WRITE.test(request.url())) {
      writes.push({ url: request.url(), body: JSON.parse(request.postData() ?? "{}"), key: request.headers()["idempotency-key"] });
    }
  });
  return writes;
}
