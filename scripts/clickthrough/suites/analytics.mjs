import { API_URL, APP_URL, apiGet, check, goOffline, layoutOf, noHorizontalScroll, openAs, openFromSidebar, pickFromCombobox, rowFor, runFlow, visible } from "../lib/browser.mjs";

const SALES = "sales@mcvsync.test";
const ANALYTICS = `${APP_URL}/sales/clients-analytics`;
const COF = { large: "COF-0004", small: "COF-0005", short: "COF-0006", manual: "COF-0007", cebu: "COF-0009", pending: "COF-0010" };
const CHART_CHUNK = /OrdersTrendChart-.*\.js/;
const STOCK_LEAK = /SECRET-LOT|4,?321|batch_number|on_hand|"available"|"quantity_available"|"reserved"/;
const MIN_TAP = 44;

const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ");
const main = (page) => text(page.locator("main"));
const peso = (value) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);
const expiryBodies = [];
const inventoryCalls = [];

function watch(page) {
  page.on("response", async (response) => {
    if (response.request().method() !== "GET") {
      return;
    }
    if (/\/api\/staff\/(batches|stock|inventory|items)(\/|\?|$)/.test(response.url())) {
      inventoryCalls.push(response.url());
    }
    if (/\/api\/staff\/sales\/(expiry-alerts|items|analytics)/.test(response.url())) {
      expiryBodies.push({ url: response.url(), body: await response.text().catch(() => "") });
    }
  });
}

async function open(browser, mode, email = SALES) {
  const session = await openAs(browser, email, mode);
  watch(session.page);
  return session;
}

async function choosePeriod(page, label) {
  await page.getByRole("combobox", { name: "Period" }).click();
  await page.getByRole("option", { name: label }).click();
}

const trend = ({ current, previous }) => `${Math.abs(Math.round(((current - previous) / previous) * 100))}%`;

async function overview(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `overview-${mode}-${name}`;
    const { context, page } = await open(browser, mode);
    const chunks = [];
    page.on("request", (request) => CHART_CHUNK.test(request.url()) && chunks.push(request.url()));
    await page.goto(APP_URL);
    await visible(page.getByText("This Week", { exact: false })).waitFor({ timeout: 20000 });
    check(p("Home doesn't load the chart library"), chunks.length === 0, chunks.join(","));

    await page.goto(`${ANALYTICS}?period=last_30`);
    await page.locator(".recharts-surface").first().waitFor({ timeout: 20000 });
    check(p("the chart library loads only with the Overview"), chunks.length > 0);
    const data = await apiGet(page, `${API_URL}/staff/sales/analytics?period=last_30`);
    const body = await main(page);
    check(p("cards show the server's figures"), body.includes(String(data.summary.orders.current)) && body.includes(peso(data.summary.order_value.current)), JSON.stringify(data.summary));
    check(p("cards compare with the prior period"), body.includes(trend(data.summary.order_value)) && body.includes(`vs ${peso(data.summary.order_value.previous)}`), body.slice(0, 600));
    check(p("the discrepancy rate and fulfillment time are shown"), body.includes(`${data.summary.discrepancy_rate.current}%`) && /avg\. fulfillment time [\d.]+ (hrs|days)/i.test(body));
    check(p("two charts with one axis each, not a dual axis"), (await page.locator(".recharts-surface").count()) === 2 && (await page.locator(".recharts-yAxis").count()) === 2);
    const weeksWithOrders = data.weekly.filter((week) => week.order_count > 0).length;
    check(p("eight weeks are plotted"), data.weekly.length === 8 && (await page.locator(".recharts-bar-rectangle").count()) === weeksWithOrders && (await page.locator(".recharts-line-dot").count()) === 8, `${await page.locator(".recharts-bar-rectangle").count()}`);
    check(p("portal and manual are one stacked bar with numbers"), await page.getByRole("img", { name: `${data.sources.portal} portal and ${data.sources.manual} manual orders` }).isVisible());
    check(p("there is no pie"), (await page.locator(".recharts-pie").count()) === 0);
    const clients = await text(page.getByRole("list", { name: "Top Clients" }));
    check(p("top clients rank by value"), clients.indexOf("Client Demo") >= 0 && clients.indexOf("Client Demo") < clients.indexOf("Bayanihan"), clients);
    check(p("quiet clients are listed with their age"), /Quiet Clinic 45 days/.test(await text(page.getByRole("list", { name: "Clients Going Quiet" }))));
    check(p("other branches stay out"), !body.includes("Cebu Polyclinic"));
    await noHorizontalScroll(page, p("page"));
    await shot(page, p("01"));

    await page.getByText("View as table").click();
    const rows = await page.getByRole("table", { name: "Orders and value per week" }).locator("tbody tr").count();
    check(p("the chart has a table equivalent"), rows === 8, String(rows));
    if (layoutOf(page) === "desktop") {
      await page.locator(".recharts-surface").first().hover({ position: { x: 300, y: 60 } });
      check(p("hovering shows the week's exact numbers"), await visible(page.getByText(/^Week of /)).waitFor({ timeout: 5000 }).then(() => true, () => false));
    } else {
      const summary = await page.getByText("View as table").boundingBox();
      check(p("the table toggle is a full-size tap target"), summary.height >= MIN_TAP, String(summary.height));
    }

    await choosePeriod(page, "Last 90 Days");
    await page.waitForURL(/period=last_90/);
    const longer = await apiGet(page, `${API_URL}/staff/sales/analytics?period=last_90`);
    await visible(page.getByText(peso(longer.summary.order_value.current))).waitFor({ timeout: 15000 });
    check(p("the period changes the figures and survives a reload"), true);
    await page.reload();
    await visible(page.getByText(peso(longer.summary.order_value.current))).waitFor({ timeout: 20000 });
    check(p("with nothing before it, a card says so instead of a fake trend"), (await main(page)).includes("Nothing to compare"));
    await context.close();
  }
}

async function tabs(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `tabs-${mode}-${name}`;
    const { context, page } = await open(browser, mode);
    await page.goto(`${ANALYTICS}?tab=clients`);
    await visible(page.getByText("Bayanihan Pharmacy")).waitFor({ timeout: 20000 });
    const list = await main(page);
    check(p("client insights start with the highest value"), list.indexOf("Client Demo") < list.indexOf("Bayanihan Pharmacy"), list.slice(0, 300));
    check(p("show order rhythm and lifetime value"), /Every \d+ days/.test(list) && list.includes("₱9,100.00"), list.slice(0, 500));
    check(p("leave out other branches"), !list.includes("Cebu Polyclinic"));
    check(p("the chart library isn't loaded here"), (await page.locator(".recharts-surface").count()) === 0);
    await noHorizontalScroll(page, p("clients"));
    await shot(page, p("01-clients"));
    await page.getByRole("tab", { name: "Most Overdue" }).click();
    await page.waitForTimeout(600);
    await page.getByPlaceholder("Search by client…").fill("quiet");
    await visible(page.getByText("Quiet Clinic")).waitFor();
    await page.waitForFunction(() => !document.querySelector("main").innerText.includes("Bayanihan"));
    check(p("search filters on the server"), true);
    await rowFor(page, "Quiet Clinic").click();
    await page.waitForURL(/\/sales\/clients\/\d+/);
    check(p("a row opens the client profile"), true);

    await page.goto(`${ANALYTICS}?tab=items&period=last_30`);
    await visible(page.getByText("Surgical Gloves Medium")).waitFor({ timeout: 20000 });
    const best = await main(page);
    check(p("best sellers come first"), best.indexOf("Surgical Gloves Medium") < best.indexOf("Sterile Gauze Pad"));
    check(p("items never ordered are included"), best.includes("Face Shield") && best.includes("Never ordered"));
    await noHorizontalScroll(page, p("items"));
    await shot(page, p("02-items"));
    await page.getByRole("tab", { name: "Slow Sellers" }).click();
    await page.waitForFunction(() => {
      const list = document.querySelector("main").innerText;
      return list.indexOf("Face Shield") >= 0 && list.indexOf("Face Shield") < list.indexOf("Surgical Gloves Medium");
    });
    check(p("slow sellers reverse the ranking"), true);
    await context.close();
  }
}

async function profile(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `pattern-${mode}-${name}`;
    const { context, page } = await open(browser, mode);
    await page.goto(`${ANALYTICS}?tab=clients`);
    await visible(page.getByText("Client Demo")).waitFor({ timeout: 20000 });
    await rowFor(page, "Client Demo").click();
    const section = page.getByRole("region", { name: "Order pattern" });
    await section.getByRole("list", { name: "Recent order sizes, oldest first" }).waitFor({ timeout: 20000 });
    const bars = section.getByRole("list", { name: "Recent order sizes, oldest first" }).getByRole("listitem");
    check(p("one bar per forwarded order"), (await bars.count()) === 5, String(await bars.count()));
    const unusual = await text(section.getByRole("list", { name: "Unusual orders, newest first" }));
    check(p("unusual orders are named, newest first"), unusual.indexOf(COF.small) >= 0 && unusual.indexOf(COF.small) < unusual.indexOf(COF.large) && /Unusually small/.test(unusual) && /Unusually large/.test(unusual), unusual);
    check(p("each bar reads out its order"), /COF-0004.*₱6,000.00, unusually large/.test((await bars.nth(3).textContent()) ?? ""));
    check(p("the profile chart doesn't load the chart library"), (await page.locator(".recharts-surface").count()) === 0);
    await noHorizontalScroll(page, p("profile"));
    await section.scrollIntoViewIfNeeded();
    await shot(page, p("01"));
    await section.getByRole("link", { name: COF.large }).click();
    await page.waitForURL(/\/sales\/cofs\/4$/);
    check(p("an unusual order opens its COF"), true);
    await context.close();
  }
}

async function nearExpiry(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `expiry-${mode}-${name}`;
    const { context, page } = await open(browser, mode);
    await page.goto(APP_URL);
    const card = page.getByRole("region", { name: "Near-expiry discounts" });
    await card.waitFor({ timeout: 20000 });
    const body = await text(card);
    check(p("the card suggests the tier for the days left"), /Saline Solution 1L.*30%.*5 days left/.test(body) && /Isopropyl Alcohol.*20%.*14 days left/.test(body), body);
    check(p("expired and far-off items aren't suggested"), !body.includes("Expired Saline") && !body.includes("Povidone"));
    check(p("no stock figures"), !STOCK_LEAK.test(body));
    await noHorizontalScroll(page, p("home"));
    await shot(page, p("01-home"));

    const apply = card.getByRole("button", { name: "Apply discount to Isopropyl Alcohol" });
    if (layoutOf(page) === "mobile") {
      check(p("apply is a full-size tap target"), (await apply.boundingBox()).height >= MIN_TAP);
    }
    await apply.click();
    const dialog = page.getByRole("dialog");
    check(p("the dialog starts from the suggestion"), (await dialog.locator("#discount-percent").inputValue()) === "20" && (await text(dialog)).includes("Isopropyl Alcohol"));
    await dialog.getByRole("button", { name: "Save Discount" }).click();
    check(p("a client must be chosen"), await dialog.getByText("Choose the client.").isVisible());
    await pickFromCombobox(page, "discount-client", "Search Client", "Bayanihan", /Bayanihan/);
    await dialog.locator("#discount-percent").fill(mode === "mobile" ? "18" : "17");
    await dialog.getByRole("button", { name: "Save Discount" }).click();
    await dialog.waitFor({ state: "detached" });
    const saved = await apiGet(page, `${API_URL}/staff/client-discounts?search=Isopropyl`);
    check(p("Sales can adjust the percent before saving"), saved.data[0]?.discount_percent === (mode === "mobile" ? 18 : 17) && saved.data[0]?.client?.name === "Bayanihan Pharmacy", JSON.stringify(saved.data[0]?.discount_percent));

    await card.getByRole("button", { name: "Apply discount to Saline Solution 1L" }).click();
    await pickFromCombobox(page, "discount-client", "Search Client", "Client Demo", /Client Demo/);
    await dialog.getByText("This client now gets 12% off this item.").waitFor({ timeout: 10000 });
    check(p("the client's current discount is shown before overwriting it"), true);
    await shot(page, p("02-dialog"));
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await card.getByRole("link", { name: /^View all/ }).click();
    await page.waitForURL(/items-expiry/);
    await visible(page.getByText("Povidone Iodine")).waitFor({ timeout: 15000 });
    check(p("the full list includes expired and unsuggested items"), /Expired/.test(await text(rowFor(page, "Expired Saline"))) && (await rowFor(page, "Povidone Iodine").getByRole("button", { name: /Apply discount/ }).count()) === 0);
    const expired = page.locator("tr, li").locator("visible=true").filter({ hasText: "Expired" });
    check(p("expired rows carry the badge and no suggestion"), (await expired.filter({ hasText: "Isopropyl Alcohol" }).count()) === 1 && (await expired.getByRole("button", { name: /Apply discount/ }).count()) === 0 && !/%/.test(await text(expired.filter({ hasText: "Isopropyl Alcohol" }))));
    check(p("sellable stock of the same item keeps its suggestion"), /20%/.test(await text(rowFor(page, "Isopropyl Alcohol", "14 days left"))));
    check(p("another branch's near-expiry stock stays out"), !(await main(page)).includes("Cebu") && !(await main(page)).includes("9 days left"));
    await noHorizontalScroll(page, p("list"));
    await shot(page, p("03-list"));

    await openFromSidebar(page, "All Items");
    await visible(page.getByText("Face Shield")).waitFor({ timeout: 15000 });
    const items = await main(page);
    check(p("all items shows the catalog without stock or prices"), items.includes("FSH-01") && !items.includes("₱") && !STOCK_LEAK.test(items), items.slice(0, 200));
    await noHorizontalScroll(page, p("items"));
    await context.close();
  }
}

async function documents(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `documents-${mode}-${name}`;
    const { context, page } = await open(browser, mode);
    await page.goto(APP_URL);
    await openFromSidebar(page, "Documents");
    await visible(page.getByText(COF.pending)).waitFor({ timeout: 20000 });
    const all = await main(page);
    check(p("lists COFs and the receipts issued for them"), all.includes(COF.large) && all.includes("DR-0004") && /delivery receipt/i.test(all) && /client order form/i.test(all));
    check(p("other branches stay out"), !all.includes(COF.cebu));
    await noHorizontalScroll(page, p("list"));
    await shot(page, p("01-all"));
    await page.getByRole("tab", { name: "Delivery Receipts" }).click();
    await page.waitForURL(/type=dr/);
    await page.waitForFunction((pending) => !document.querySelector("main").innerText.includes(pending), COF.pending);
    check(p("the receipts tab shows only receipts"), (await main(page)).includes("DR-0001"));
    await page.getByPlaceholder("Search by COF#, DR# or client…").fill("DR-0006");
    await page.waitForFunction(() => !document.querySelector("main").innerText.includes("DR-0001"));
    const row = rowFor(page, "DR-0006");
    check(p("search finds a DR number"), (await text(row)).includes("Bayanihan Pharmacy"));
    const [download] = await Promise.all([page.waitForEvent("download"), row.click()]);
    check(p("a receipt downloads as a PDF named after its number"), download.suggestedFilename() === "DR-0006.pdf", download.suggestedFilename());
    await page.getByPlaceholder("Search by COF#, DR# or client…").fill("");
    await page.getByRole("tab", { name: "Client Order Forms" }).click();
    await visible(page.getByText(COF.pending)).waitFor();
    check(p("the COF tab has no receipts"), !(await main(page)).includes("DR-0001"));
    await rowFor(page, COF.pending).click();
    await page.waitForURL(/\/sales\/cofs\/10$/);
    check(p("a COF row opens the COF"), true);
    await page.goto(`${APP_URL}/sales/documents`);
    await page.getByPlaceholder("Search by COF#, DR# or client…").fill("no such document");
    await page.getByText("No documents found").waitFor({ timeout: 15000 });
    check(p("an empty search says so"), true);
    await context.close();
  }
}

async function failures(browser, shot) {
  const p = (name) => `failures-${name}`;
  const { context, page } = await open(browser, "mobile");
  await page.route(/\/api\/staff\/sales\/analytics/, (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"Server Error"}' }));
  await page.goto(ANALYTICS);
  await page.getByRole("button", { name: "Retry" }).waitFor({ timeout: 20000 });
  check(p("a failed load offers a retry"), true);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.getByRole("button", { name: "Retry" }).click();
  await page.locator(".recharts-surface").first().waitFor({ timeout: 20000 });
  check(p("retrying recovers"), true);
  await page.goto(APP_URL);
  await page.getByRole("region", { name: "Near-expiry discounts" }).waitFor({ timeout: 20000 });
  await goOffline(context, page);
  check(p("discounts can't be changed offline"), await page.getByRole("button", { name: "Apply discount to Saline Solution 1L" }).isDisabled());
  await shot(page, p("01-offline"));
  await context.close();

  for (const [email, label] of [["purchasing@mcvsync.test", "Purchasing"], ["logistics@mcvsync.test", "Logistics"], ["accounting@mcvsync.test", "Accounting"]]) {
    const other = await openAs(browser, email, "desktop");
    await other.page.goto(ANALYTICS);
    await other.page.waitForURL(/unauthorized/, { timeout: 15000 });
    check(p(`${label} can't open Sales analytics`), true);
    await other.context.close();
  }

  const admin = await openAs(browser, "purchasing@mcvsync.test", "desktop");
  const status = await admin.page.evaluate(async (url) => (await fetch(url, { credentials: "include", headers: { Accept: "application/json" } })).status, `${API_URL}/staff/sales/analytics`);
  check(p("the server refuses it too"), status === 403, String(status));
  await admin.context.close();
}

export async function run({ browser, shot }) {
  await runFlow("overview", () => overview(browser, shot));
  await runFlow("tabs", () => tabs(browser, shot));
  await runFlow("profile", () => profile(browser, shot));
  await runFlow("near expiry", () => nearExpiry(browser, shot));
  await runFlow("documents", () => documents(browser, shot));
  await runFlow("failures", () => failures(browser, shot));
  const leaks = expiryBodies.filter(({ body }) => STOCK_LEAK.test(body));
  check("no Sales response reveals stock or batches", expiryBodies.length > 20 && leaks.length === 0, `${expiryBodies.length} responses ${leaks.map(({ url }) => url).join(" ")}`);
  check("no Sales screen calls an inventory endpoint", inventoryCalls.length === 0, inventoryCalls.join(" "));
}
