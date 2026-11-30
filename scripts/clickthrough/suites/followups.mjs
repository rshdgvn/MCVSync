import {
  API_URL,
  APP_URL,
  apiGet,
  check,
  noHorizontalScroll,
  openAs,
  pickFromCombobox,
  rowAction,
  rowFor,
  layoutOf,
  runFlow,
  sidebar,
  visible,
  withSidebar,
} from "../lib/browser.mjs";

const COF = { waiting: 1, held: 2, approved: 3, clean: 4, cancelReady: 5, cancelPartial: 6, awaiting: 7, revision: 8 };
const PRICE_FIELDS = /unit_cost|"total"|discount_percent/;

async function sidebarBadge(page, label, expected) {
  return withSidebar(page, async () => {
    const entry = sidebar(page).locator("li").filter({ has: page.getByRole("link", { name: label, exact: true }) }).last();
    await entry.getByText(expected, { exact: true }).waitFor({ timeout: 15000 }).catch(() => undefined);
    return ((await entry.innerText()) ?? "").replace(label, "").trim();
  });
}

async function salesHome(browser, shot) {
  const p = (name) => `home-${name}`;
  const { context, page } = await openAs(browser, "sales@mcvsync.test", "desktop");

  await visible(page.getByText("Immediate Actions")).waitFor({ timeout: 20000 });
  await visible(page.getByText("COF-0001 is waiting for your dispatch decision")).waitFor({ timeout: 20000 });
  const actions = (await page.getByRole("region", { name: "Immediate actions" }).innerText()).replace(/\s+/g, " ");
  check(p("greets the user"), (await visible(page.getByRole("heading", { name: /^Good (morning|afternoon|evening), Sales$/ })).count()) > 0);
  check(p("a short pick waiting for Sales comes first"), actions.indexOf("COF-0001 is waiting") < actions.indexOf("COF-0002 is on hold"), actions.slice(0, 200));
  check(p("dispatch holds are listed"), actions.includes("COF-0002 is on hold") && actions.includes("Asking Bayanihan"));
  check(p("cancellation requests are listed"), actions.includes("asked to cancel COF-0005") && actions.includes("asked to cancel COF-0006"));
  check(p("messages unconverted for a day are listed"), actions.includes("Order from Bayanihan Pharmacy isn't a COF yet"));
  check(p("COFs waiting on Accounting are listed"), actions.includes("COF-0007 is waiting on Accounting pricing"));
  check(p("stale revisions are listed"), actions.includes("Bayanihan Pharmacy hasn't revised COF-0008"));
  check(p("other branches stay out"), !actions.includes("Cebu Polyclinic"));
  const week = (await page.getByRole("region", { name: "This week" }).innerText()).replace(/\s+/g, " ").toLowerCase();
  const thisWeek = (await apiGet(page, `${API_URL}/staff/sales/home`)).this_week;
  check(
    p("this week shows orders, value and the top client"),
    week.includes(`orders ${thisWeek.order_count}`) && week.includes("order value") && week.includes(`top client ${thisWeek.top_client?.name.toLowerCase()}`),
    week.slice(0, 200),
  );
  await noHorizontalScroll(page, p("home"));
  await shot(page, p("01-desktop"));
  await context.close();

  const mobile = await openAs(browser, "sales@mcvsync.test", "mobile");
  await visible(mobile.page.getByText("COF-0001 is waiting for your dispatch decision")).waitFor({ timeout: 20000 });
  await noHorizontalScroll(mobile.page, p("home mobile"));
  await shot(mobile.page, p("02-mobile"));
  await mobile.context.close();
}

async function dispatchDecisions(browser, shot) {
  const p = (name) => `dispatch-${name}`;
  const { context, page } = await openAs(browser, "sales@mcvsync.test", "desktop");
  const dialog = page.getByRole("dialog");

  await page.goto(`${APP_URL}/sales/dispatch`);
  await visible(page.getByText("COF-0001")).waitFor({ timeout: 20000 });
  check(p("dispatch badge counts waiting orders"), (await sidebarBadge(page, "Dispatch Queue", "2")) === "2");
  check(p("cancellation badge counts open requests"), (await sidebarBadge(page, "Cancellation Requests", "2")) === "2");
  const waitingRow = (await rowFor(page, "COF-0001").innerText()).replace(/\s+/g, " ");
  check(p("each row shows what's short"), waitingRow.includes("Surgical Gloves Medium 6/10") && waitingRow.includes("1 of 2 lines short"), waitingRow);
  check(p("a held order shows who held it"), (await rowFor(page, "COF-0002").innerText()).includes("On hold · Sales Demo"));
  await noHorizontalScroll(page, p("queue"));
  await shot(page, p("01-queue"));

  await rowFor(page, "COF-0002").click();
  await dialog.getByRole("button", { name: "Hold" }).click();
  await dialog.locator("#dispatch-hold-note").fill("");
  await dialog.getByRole("button", { name: "Hold Order" }).click();
  await dialog.getByText("Say why this order is on hold.").waitFor();
  check(p("a hold needs a note"), true);
  await dialog.locator("#dispatch-hold-note").fill("Waiting for the client to confirm 3 boxes.");
  await dialog.getByRole("button", { name: "Hold Order" }).click();
  await visible(page.getByText("COF-0002 is on hold.")).waitFor();
  const held = await apiGet(page, `${API_URL}/staff/client-order-forms/${COF.held}`);
  check(p("the hold note is saved"), held.dispatch_hold?.note === "Waiting for the client to confirm 3 boxes.", JSON.stringify(held.dispatch_hold));

  await rowFor(page, "COF-0001").click();
  const review = (await dialog.innerText()).replace(/\s+/g, " ");
  check(p("the review shows the amount billed as picked"), review.includes("Approving bills ₱734.00") && review.includes("instead of ₱1,190.00"), review.slice(0, 300));
  await shot(page, p("02-review"));
  await dialog.getByRole("button", { name: "Approve Dispatch" }).click();
  const confirm = (await page.getByRole("alertdialog").or(dialog).last().innerText()).replace(/\s+/g, " ");
  check(p("approving explains shortfalls are accepted and billed as picked"), confirm.includes("1 short line is accepted") && confirm.includes("billed ₱734.00"), confirm.slice(0, 260));
  await page.getByRole("button", { name: "Approve Dispatch" }).last().click();
  await visible(page.getByText("COF-0001 is ready for delivery with what was picked.")).waitFor();
  const approved = await apiGet(page, `${API_URL}/staff/client-order-forms/${COF.waiting}`);
  check(p("the order is released with Sales as checker"), approved.order_status === "ready_for_delivery" && approved.checked_by === "Sales Demo", JSON.stringify([approved.order_status, approved.checked_by]));
  check(p("the bill matches what was picked"), approved.total === 734, String(approved.total));

  await page.getByRole("tab", { name: /Approved \/ Cleared/ }).click();
  await visible(page.getByText("COF-0004")).waitFor();
  check(p("the log shows Sales approvals"), (await rowFor(page, "COF-0001").innerText()).includes("Approved by Sales Demo"));
  check(p("the log counts accepted shortfalls"), (await rowFor(page, "COF-0003").innerText()).includes("1 shortfall accepted"));
  check(p("the log shows clean picks as cleared"), (await rowFor(page, "COF-0004").innerText()).includes("Cleared automatically"));
  await shot(page, p("03-log"));
  await context.close();
}

async function cancellations(browser, shot) {
  const p = (name) => `cancel-${name}`;
  const purchasing = await openAs(browser, "purchasing@mcvsync.test", "mobile");
  const responses = [];
  purchasing.page.on("response", async (response) => {
    if (response.url().includes("/cancellation/")) {
      responses.push(await response.text());
    }
  });
  await purchasing.page.goto(`${APP_URL}/purchasing/issuing-stock/client-orders/${COF.cancelPartial}`);
  await visible(purchasing.page.getByText(/Picking is paused/)).waitFor({ timeout: 20000 });
  await visible(purchasing.page.getByRole("button", { name: "Decline" })).click();
  await purchasing.page.getByRole("button", { name: "Decline Request" }).click();
  await visible(purchasing.page.getByText("COF-0006 kept. Picking can resume.")).waitFor();
  await visible(purchasing.page.getByRole("button", { name: "Complete Picking" })).waitFor();
  check(p("purchasing declines from the pick screen and picking resumes"), true);
  check(p("purchasing never receives prices"), responses.length === 1 && !PRICE_FIELDS.test(responses[0]), responses[0]?.slice(0, 160));
  await noHorizontalScroll(purchasing.page, p("pick screen"));
  await purchasing.context.close();

  const { context, page } = await openAs(browser, "sales@mcvsync.test", "mobile");
  await page.goto(`${APP_URL}/sales/cancellations`);
  await visible(page.getByText("COF-0005")).waitFor({ timeout: 20000 });
  check(p("a declined request leaves the list"), (await page.getByText("COF-0006").locator("visible=true").count()) === 0);
  const waiting = (await rowFor(page, "COF-0005").innerText()).replace(/\s+/g, " ");
  const open = await apiGet(page, `${API_URL}/staff/client-order-forms/${COF.cancelReady}`);
  check(p("waiting time counts from the request, not the last update"), new Date(open.cancellation_requested_at) < new Date(open.updated_at) && /[1-9]\d* days?/.test(waiting), waiting);
  await rowAction(page, rowFor(page, "COF-0005"), layoutOf(page), "Confirm Cancellation");
  const text = (await page.getByRole("alertdialog").or(page.getByRole("dialog")).last().innerText()).replace(/\s+/g, " ");
  check(p("confirming after picking explains the stock goes back"), text.includes("goes back to the batches it came from"), text.slice(0, 200));
  await noHorizontalScroll(page, p("confirm dialog"));
  await shot(page, p("01-confirm-mobile"));
  await page.getByRole("button", { name: "Cancel Order" }).click();
  await visible(page.getByText("COF-0005 cancelled.")).waitFor();
  const cancelled = await apiGet(page, `${API_URL}/staff/client-order-forms/${COF.cancelReady}`);
  check(p("the order is cancelled and its DR voided"), cancelled.order_status === "cancelled" && cancelled.dr_number === null, JSON.stringify([cancelled.order_status, cancelled.dr_number]));
  await visible(page.getByText("No open requests")).waitFor();
  await shot(page, p("02-empty-mobile"));
  await context.close();
}

async function clients(browser, shot) {
  const p = (name) => `clients-${name}`;
  const { context, page } = await openAs(browser, "sales@mcvsync.test", "desktop");
  const dialog = page.getByRole("dialog");

  await page.goto(`${APP_URL}/sales/clients`);
  await visible(page.getByText("Quiet Clinic")).waitFor({ timeout: 20000 });
  const list = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  check(p("other branches' clients stay out"), !list.includes("Cebu Polyclinic"));
  const quietDays = Number((await rowFor(page, "Quiet Clinic").innerText()).match(/(\d+) days/)?.[1] ?? 0);
  check(p("a client quiet for 30+ days gets an aging chip"), quietDays >= 30, String(quietDays));
  const demo = (await apiGet(page, `${API_URL}/staff/clients?search=Client%20Demo`)).data?.[0];
  check(p("total orders leave out the cancelled one"), demo?.orders_count === 4 && Boolean(demo?.last_order_at), JSON.stringify(demo).slice(0, 160));
  check(p("the list shows the order count"), (await rowFor(page, "Client Demo").innerText()).includes("4"));
  await page.getByRole("tab", { name: "Reseller" }).click();
  await page.getByText("Quiet Clinic").locator("visible=true").first().waitFor({ state: "detached", timeout: 15000 }).catch(() => undefined);
  check(p("the type tab filters the list"), (await page.getByText("Quiet Clinic").locator("visible=true").count()) === 0 && (await visible(page.getByText("Bayanihan Pharmacy")).count()) > 0);
  await shot(page, p("01-list"));

  await page.getByRole("button", { name: "New Client" }).click();
  await dialog.getByRole("button", { name: "Create Client" }).click();
  await dialog.getByText("Choose the delivery zone.").waitFor();
  check(p("new client validates every field"), (await dialog.getByText("Use at least 8 characters.").count()) === 1);
  await dialog.locator("#client-name").fill("Malolos Dental Clinic");
  await dialog.locator("#client-email").fill("malolos.dental@mcvsync.test");
  await dialog.locator("#client-password").fill("Clickthrough-2026");
  await dialog.locator("#client-contact").fill("0917 555 0177");
  await dialog.locator("#client-address").fill("Malolos, Bulacan");
  await dialog.locator("#client-zone_id").click();
  await page.getByRole("option", { name: "Pampanga/Bulacan" }).click();
  await dialog.locator("#client-client_type").click();
  await page.getByRole("option", { name: "Direct" }).click();
  await dialog.getByRole("button", { name: "Create Client" }).click();
  await page.waitForURL(/\/sales\/clients\/\d+$/);
  await visible(page.getByRole("heading", { name: "Malolos Dental Clinic" })).waitFor();
  check(p("creating a client opens its profile"), true);

  await page.goto(`${APP_URL}/sales/clients`);
  await visible(page.getByText("Client Demo")).waitFor({ timeout: 20000 });
  await rowFor(page, "Client Demo").click();
  await visible(page.getByText("Most Frequently Ordered")).waitFor();
  await visible(page.getByText("Surgical Gloves Medium").first()).waitFor();
  await visible(page.getByText("COF-0007")).waitFor();
  await visible(page.locator("main").getByText("5%", { exact: true })).waitFor({ timeout: 15000 }).catch(() => undefined);
  const profile = (await page.locator("main").innerText()).replace(/\s+/g, " ").toLowerCase();
  check(p("profile shows stats, top items, discounts and history"), profile.includes("total orders 4") && profile.includes("order frequency") && profile.includes("5%") && profile.includes("cof-0007"), profile.slice(0, 300));
  check(p("profile shows lifetime value of delivered orders only"), profile.includes("lifetime value ₱70.00"), profile.slice(0, 300));
  await noHorizontalScroll(page, p("profile"));
  await shot(page, p("02-profile"));
  await page.getByRole("link", { name: "New COF for this Client" }).click();
  await page.waitForURL(/\/sales\/cofs\/new\?client_id=\d+/);
  await visible(page.locator("#cof-client").filter({ hasText: "Client Demo" })).waitFor({ timeout: 15000 }).catch(() => undefined);
  check(p("new COF opens on the manual path with the client chosen"), ((await page.locator("#cof-client").textContent()) ?? "").includes("Client Demo"));
  await context.close();
}

async function discounts(browser, shot) {
  const p = (name) => `discounts-${name}`;
  const { context, page } = await openAs(browser, "sales@mcvsync.test", "mobile");
  const dialog = page.getByRole("dialog");

  await page.goto(`${APP_URL}/sales/discounts`);
  await visible(page.getByText("Client Demo")).waitFor({ timeout: 20000 });
  check(p("other branches' discounts stay out"), (await page.getByText("Cebu Polyclinic").locator("visible=true").count()) === 0);
  await rowAction(page, rowFor(page, "Client Demo", "Surgical Gloves Medium"), layoutOf(page), "Set Discount");
  check(p("set discount prefills the current rate"), (await dialog.locator("#discount-percent").inputValue()) === "5");
  await dialog.locator("#discount-percent").fill("7.5");
  await dialog.getByRole("button", { name: "Save Discount" }).click();
  await visible(page.getByText("Client Demo now gets 7.5% off Surgical Gloves Medium.")).waitFor();
  await visible(page.getByText("7.5%")).waitFor();
  await rowAction(page, rowFor(page, "Client Demo", "Surgical Gloves Medium"), layoutOf(page), "History");
  await dialog.getByText(/current/).waitFor({ timeout: 15000 }).catch(() => undefined);
  const history = (await dialog.innerText()).replace(/\s+/g, " ");
  const rates = history.match(/\d+(\.\d+)?%/g) ?? [];
  check(p("history keeps every rate, newest first"), JSON.stringify(rates) === JSON.stringify(["7.5%", "5%"]) && history.includes("current"), history.slice(0, 200));
  await noHorizontalScroll(page, p("history"));
  await shot(page, p("01-history-mobile"));
  await page.keyboard.press("Escape");

  await page.goto(`${APP_URL}/sales/discounts`);
  await visible(page.getByText("Client Demo")).waitFor({ timeout: 20000 });
  await page.getByPlaceholder("Search by client, item or SKU…").fill("nothing-matches");
  await visible(page.getByText("No discounts found")).waitFor();
  check(p("search filters the list"), true);
  await context.close();

  const desktop = await openAs(browser, "sales@mcvsync.test", "desktop");
  await desktop.page.goto(`${APP_URL}/sales/discounts`);
  await visible(desktop.page.getByRole("button", { name: "Set Discount" })).click();
  await pickFromCombobox(desktop.page, "discount-client", "Search Client", "Bayan", "Bayanihan Pharmacy");
  await pickFromCombobox(desktop.page, "discount-item", "Search Item", "MSK", /Face Mask Box/);
  await desktop.page.getByRole("dialog").locator("#discount-percent").fill("3");
  await desktop.page.getByRole("dialog").getByRole("button", { name: "Save Discount" }).click();
  await visible(desktop.page.getByText("Bayanihan Pharmacy now gets 3% off Face Mask Box.")).waitFor();
  check(p("a new client and item discount can be set"), true);
  await desktop.context.close();
}

async function access(browser) {
  const p = (name) => `access-${name}`;
  const { context, page } = await openAs(browser, "purchasing@mcvsync.test", "desktop");
  for (const path of ["/sales/dispatch", "/sales/cancellations", "/sales/clients", "/sales/discounts"]) {
    await page.goto(`${APP_URL}${path}`);
    await page.waitForURL(/\/unauthorized/);
  }
  check(p("purchasing cannot open the Sales follow-up pages"), true);
  const home = await apiGet(page, `${API_URL}/staff/sales/home`);
  check(p("the server refuses Sales Home to purchasing"), home.message === "This action is unauthorized.", JSON.stringify(home).slice(0, 120));
  await context.close();
}

export async function run({ browser, shot }) {
  await runFlow("sales home", () => salesHome(browser, shot));
  await runFlow("dispatch decisions", () => dispatchDecisions(browser, shot));
  await runFlow("cancellations", () => cancellations(browser, shot));
  await runFlow("clients", () => clients(browser, shot));
  await runFlow("discounts", () => discounts(browser, shot));
  await runFlow("access", () => access(browser));
}
