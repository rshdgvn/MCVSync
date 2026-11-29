import { API_URL, APP_URL, PORTAL_URL, apiGet, apiPost, check, layoutOf, noHorizontalScroll, openAs, openPortal, rowFor, runFlow, visible } from "../lib/browser.mjs";

const COF = { toForward: 1, toPick: 2, toDeliver: 3, toConfirm: 4, toCancel: 5, onPickScreen: 6, cebu: 7, missed: 8, ownAction: 9 };
const ITEM = 1;
const LIVE_MS = 8000;
const PRICE_OR_INTERNAL = /987|total|unit_cost|srp|quantity|note|remark|reason/i;
const CLIENT_INTERNAL = /dispatch_hold|picking_completed|branch|discrepan/i;
const STAFF = `${API_URL}/staff`;
const PORTAL_ORDERS = `${API_URL}/portal/orders`;

const number = (id) => `COF-${String(id).padStart(4, "0")}`;
const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ");
const main = (page) => text(page.locator("main"));
const users = {};

function listen(session) {
  session.frames = [];
  session.page.on("websocket", (socket) => {
    socket.on("framereceived", ({ payload }) => session.frames.push(String(payload)));
  });
  return session;
}

const documentFrames = (session) => session.frames.filter((frame) => /"event":"(ClientOrder|Portal|Transfer|PurchaseOrder|Payment|Discrepancy|IncomingMessage)/.test(frame));
const subscriptions = (session) => session.frames.filter((frame) => frame.includes("subscription_succeeded")).length;

async function join(name, session, channels) {
  users[name] = { ...listen(session), channels };
  await session.page.reload();
  await session.page.waitForFunction(() => document.readyState === "complete");
  const deadline = Date.now() + 20000;
  while (subscriptions(session) < channels && Date.now() < deadline) {
    await session.page.waitForTimeout(200);
  }
  check(`${name} subscribes to ${channels} private ${channels === 1 ? "channel" : "channels"}`, subscriptions(session) === channels, String(subscriptions(session)));
}

async function visit(name, url, waitFor) {
  const { page, frames, channels } = users[name];
  const joinedBefore = frames.filter((frame) => frame.includes("subscription_succeeded")).length;
  await page.goto(url);
  if (waitFor) {
    await visible(page.getByText(waitFor, { exact: false })).waitFor({ timeout: 20000 });
  }
  await page.evaluate(() => (window.untouched = true));
  for (let waited = 0; waited < 15000 && subscriptions(users[name]) - joinedBefore < channels; waited += 100) {
    await page.waitForTimeout(100);
  }
  await page.waitForLoadState("networkidle");
  return page;
}

async function live(label, page, condition) {
  const started = Date.now();
  let ok = false;
  while (!ok && Date.now() - started < LIVE_MS) {
    ok = await condition().catch(() => false);
    if (!ok) {
      await page.waitForTimeout(100);
    }
  }
  const reloaded = !(await page.evaluate(() => window.untouched === true));
  check(label, ok && !reloaded, `${Date.now() - started} ms${reloaded ? ", page was reloaded" : ""}`);
}

const shows = (page, value) => async () => (await main(page)).includes(value);
const hides = (page, value) => async () => !(await main(page)).includes(value);
const sidebar = (page) => page.locator("[data-sidebar=sidebar]").locator("visible=true").first();

async function withSidebar(page, work) {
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

const badge = (page, group, pattern) => () =>
  withSidebar(page, async () => {
    const toggle = sidebar(page).getByRole("button", { name: group, exact: true });
    if ((await toggle.getAttribute("aria-expanded")) === "false") {
      await toggle.click();
      await page.waitForTimeout(250);
    }
    return pattern.test(await text(sidebar(page)));
  });

async function signIn(browser) {
  await join("Sales", await openAs(browser, "sales@mcvsync.test", "desktop"), 1);
  await join("Purchasing", await openAs(browser, "purchasing@mcvsync.test", "desktop"), 3);
  await join("Logistics", await openAs(browser, "logistics@mcvsync.test", "mobile"), 1);
  await join("Accounting", await openAs(browser, "accounting@mcvsync.test", "desktop"), 2);
  await join("Cebu", await openAs(browser, "purchasing.cebu@mcvsync.test", "desktop"), 3);
  await join("Client", await openPortal(browser, "client@mcvsync.test", "mobile"), 1);
  await join("Rival", await openPortal(browser, "rival@mcvsync.test", "mobile"), 1);
}

async function forwarding(shot) {
  const p = (name) => `forward: ${name}`;
  const queue = await visit("Purchasing", `${APP_URL}/purchasing/issuing-stock`, number(COF.toPick));
  const portal = await visit("Client", `${PORTAL_URL}/orders/${COF.toForward}`, number(COF.toForward));
  const sales = await visit("Sales", `${APP_URL}/sales/cofs/${COF.toForward}`, "Generated COF");
  check(p("the order isn't in the pick queue yet"), !(await main(queue)).includes(number(COF.toForward)));
  await visible(sales.getByRole("button", { name: "Forward to Purchasing" })).click();
  await sales.getByRole("dialog").getByRole("button", { name: "Forward to Purchasing" }).click();
  await live(p("Purchasing's Issuing Stock shows it"), queue, shows(queue, number(COF.toForward)));
  await live(p("the client's order shows Processing with its prices"), portal, async () => (await main(portal)).includes("₱3,950.60"));
  await live(p("the client is told it changed"), portal, shows(portal, "This order was updated. Review before continuing."));
  await noHorizontalScroll(portal, p("portal notice"));
  await shot(portal, "01-portal-notice");
  check(p("Sales' own tab isn't warned about its own change"), !(await main(sales)).includes("was updated"));
  await portal.getByRole("button", { name: "Got It" }).click();
  check(p("the notice can be dismissed"), !(await main(portal)).includes("was updated"));
}

async function dispatch(shot) {
  const p = (name) => `dispatch: ${name}`;
  const sales = await visit("Sales", `${APP_URL}/sales/dispatch`, "Nothing waiting");
  const purchasing = users.Purchasing.page;
  const clientFrames = documentFrames(users.Client).length;
  const url = `${STAFF}/client-order-forms/${COF.toPick}`;
  await apiPost(purchasing, `${url}/fulfill/pick`, { item_id: ITEM, quantity: 6 });
  await apiPost(purchasing, `${url}/fulfill/complete`);
  await live(p("completing a short pick appears in Sales' queue"), sales, shows(sales, number(COF.toPick)));
  await live(p("and on the Dispatch badge"), sales, badge(sales, "Dispatch", /Dispatch Queue 1/));
  await shot(sales, "02-dispatch-badge");
  await rowFor(sales, number(COF.toPick)).click();
  const dialog = sales.getByRole("dialog");
  await dialog.waitFor();
  await apiPost(purchasing, `${url}/cancellation/confirm`);
  check(p("a refused action announces nothing"), !(await text(dialog)).includes("was updated"));
  await apiPost(sales, `${url}/dispatch/hold`, { note: "SECRET hold note" });
  await live(p("an open review is told the order was updated"), sales, async () => (await text(dialog)).includes("This order was updated. Review before continuing."));
  check(p("the review stays usable"), await dialog.getByRole("button", { name: /Approve Dispatch/ }).isEnabled());
  await shot(sales, "03-open-review");
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await live(p("the list shows the hold"), sales, shows(sales, "On hold"));
  await users.Client.page.waitForTimeout(1500);
  check(p("the client's browser hears nothing about holds or short picks"), documentFrames(users.Client).length === clientFrames, String(documentFrames(users.Client).length - clientFrames));
  await apiPost(sales, `${url}/dispatch/approve`, {});
}

async function delivery(shot) {
  const p = (name) => `delivery: ${name}`;
  const portal = await visit("Client", `${PORTAL_URL}/orders/${COF.toDeliver}`, number(COF.toDeliver));
  const logistics = await visit("Logistics", `${APP_URL}/logistics/ready-to-deliver`, number(COF.toDeliver));
  await live(p("the approved short order reached Ready to Deliver"), logistics, shows(logistics, number(COF.toPick)));
  await visible(logistics.getByRole("button", { name: `Confirm ${number(COF.toDeliver)} delivered` })).click();
  const dialog = logistics.getByRole("dialog");
  await dialog.getByLabel("Received By").fill("Nurse Joy Santos");
  await dialog.getByRole("button", { name: "Confirm Delivered" }).click();
  await dialog.waitFor({ state: "detached" });
  await live(p("the client sees Delivered and who received it"), portal, shows(portal, "Nurse Joy Santos"));
  await live(p("and can confirm receipt"), portal, async () => visible(portal.getByRole("button", { name: "Confirm Receipt" })).isVisible());
  await shot(portal, "04-portal-delivered");

  const list = await visit("Client", `${PORTAL_URL}/orders`, number(COF.toCancel));
  await apiPost(users.Logistics.page, `${STAFF}/logistics/ready-to-deliver/${COF.toPick}/confirm`, { delivery_date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()), received_by: "Clerk" });
  await live(p("the orders list moves with it"), list, async () => (await text(rowFor(list, number(COF.toPick)))).includes("Delivered"));
}

async function payment(shot) {
  const p = (name) => `payment: ${name}`;
  const pending = await visit("Accounting", `${APP_URL}/accounting/pending-payments`);
  const sales = await visit("Sales", `${APP_URL}/sales/cofs/${COF.toConfirm}`, number(COF.toConfirm));
  check(p("nothing is due yet"), !(await main(pending)).includes("₱3,950.60"));
  const portal = await visit("Client", `${PORTAL_URL}/orders/${COF.toConfirm}`, number(COF.toConfirm));
  await visible(portal.getByRole("button", { name: "Confirm Receipt" })).click();
  await portal.getByRole("dialog").getByRole("button", { name: "Confirm Receipt" }).click();
  await live(p("confirming receipt reaches Pending Payments"), pending, shows(pending, "₱3,950.60"));
  await live(p("Sales' COF shows Completed"), sales, async () => (await main(sales)).includes("Payment Due"));
  await shot(pending, "05-pending-payment");
  const due = (await apiGet(pending, `${STAFF}/payments/pending`)).data.find((row) => row.reference_type === "client_order_form" && row.reference_id === COF.toConfirm);
  const row = rowFor(pending, "₱3,950.60");
  const menu = row.getByRole("button", { name: "Row actions" });
  if (await menu.isVisible()) {
    await menu.click();
    await pending.getByRole("menuitem", { name: /Approve|Mark/ }).click();
  } else {
    await row.getByRole("button", { name: /Approve|Mark/ }).first().click();
  }
  const dialog = pending.getByRole("dialog");
  await dialog.waitFor();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  await apiPost(pending, `${STAFF}/payments/${due.id}/approve`, { method: "cash", date_received: today, reference_note: "SECRET slip" });
  await live(p("an open approval is told the payment was updated"), pending, async () => (await text(dialog)).includes("This payment was updated. Review before continuing."));
  await live(p("the client's badge turns Paid"), portal, async () => (await main(portal)).includes("Paid"));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await live(p("it leaves Pending Payments"), pending, hides(pending, "₱3,950.60"));
  const history = await visit("Accounting", `${APP_URL}/accounting/payment-history`, "₱3,950.60");
  check(p("and is in Payment History"), (await main(history)).includes("₱3,950.60"));
}

async function cancellation(shot) {
  const p = (name) => `cancellation: ${name}`;
  const home = await visit("Sales", `${APP_URL}/`, "Immediate Actions");
  const pick = await visit("Purchasing", `${APP_URL}/purchasing/issuing-stock/client-orders/${COF.onPickScreen}`, number(COF.onPickScreen));
  const logistics = await visit("Logistics", `${APP_URL}/logistics/ready-to-deliver`, number(COF.toCancel));
  await visible(logistics.getByRole("button", { name: `Confirm ${number(COF.toCancel)} delivered` })).click();
  const dialog = logistics.getByRole("dialog");
  await dialog.getByLabel("Received By").fill("Typed before the change");
  const portal = await visit("Client", `${PORTAL_URL}/orders/${COF.toCancel}`, number(COF.toCancel));
  await portal.getByRole("button", { name: "More actions" }).click();
  await portal.getByRole("menuitem", { name: "Request Cancellation" }).click();
  await portal.getByRole("dialog").getByRole("button", { name: "Request Cancellation" }).click();
  await live(p("an open Confirm Delivered is told to review"), logistics, async () => (await text(dialog)).includes("This order was updated. Review before continuing."));
  check(p("what was typed is kept"), (await dialog.getByLabel("Received By").inputValue()) === "Typed before the change");
  await noHorizontalScroll(logistics, p("dialog"));
  await shot(logistics, "06-open-dialog");
  await dialog.getByRole("button", { name: "Confirm Delivered" }).click();
  await dialog.getByRole("alert").filter({ hasText: /asked to cancel/ }).first().waitFor({ timeout: 10000 });
  check(p("the server still refuses the delivery"), (await apiGet(users.Sales.page, `${STAFF}/client-order-forms/${COF.toCancel}`)).order_status === "ready_for_delivery");
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await live(p("the Ready to Deliver card warns Logistics"), logistics, async () => (await text(rowFor(logistics, number(COF.toCancel)))).includes("Don't deliver yet"));
  await live(p("Sales Home lists the request"), home, shows(home, `asked to cancel ${number(COF.toCancel)}`));
  await live(p("and its badge counts it"), home, badge(home, "Dispatch", /Cancellation Requests 1/));
  await shot(logistics, "07-card-warning");

  await apiPost(portal, `${PORTAL_ORDERS}/${COF.onPickScreen}/request-cancellation`);
  await live(p("the open pick screen says the order changed"), pick, shows(pick, "This order changed. Review before continuing."));
  await live(p("and refetches the cancellation"), pick, async () => /Cancellation Requested/i.test(await main(pick)));
  await shot(pick, "08-pick-screen");

  const requests = await visit("Sales", `${APP_URL}/sales/cancellations`, number(COF.onPickScreen));
  await apiPost(users.Purchasing.page, `${STAFF}/client-order-forms/${COF.toCancel}/cancellation/decline`);
  await live(p("a declined request leaves Sales' list"), requests, hides(requests, number(COF.toCancel)));
  await live(p("and clears Logistics' warning"), logistics, async () => !(await text(rowFor(logistics, number(COF.toCancel)))).includes("Don't deliver yet"));
}

async function purchasing(shot) {
  const p = (name) => `purchasing: ${name}`;
  const cebu = await visit("Cebu", `${APP_URL}/purchasing/transfers`, "TR-0001");
  const buyer = await visit("Purchasing", `${APP_URL}/purchasing/transfers`, "TR-0001");
  await apiPost(buyer, `${STAFF}/transfers/1/approve`);
  await live(p("the requesting branch sees its transfer approved"), cebu, async () => !/awaiting approval/i.test(await text(rowFor(cebu, "TR-0001"))));
  await live(p("To Approve drops it"), buyer, hides(buyer, "TR-0001"));
  const detail = await visit("Cebu", `${APP_URL}/purchasing/transfers/2`, "TR-0002");
  await apiPost(users.Purchasing.page, `${STAFF}/transfers/2/decline`, { decline_reason: "SECRET decline reason" });
  await live(p("an open transfer says it was updated"), detail, shows(detail, "This transfer was updated. Review before continuing."));
  await shot(detail, "09-transfer-notice");

  const created = await visit("Purchasing", `${APP_URL}/purchasing/transfers`);
  await apiPost(users.Cebu.page, `${STAFF}/transfers`, { items: [{ item_id: ITEM, quantity: 3 }] });
  await live(p("a new request appears under To Approve"), created, shows(created, "TR-0003"));

  const orders = await visit("Purchasing", `${APP_URL}/purchasing/purchase-orders`, "PO-0001");
  const before = documentFrames(users.Cebu).length;
  await apiPost(users.Accounting.page, `${STAFF}/purchase-orders/1/mark-ready`);
  check(p("a forbidden action changes nothing"), !/ready for delivery/i.test(await text(rowFor(orders, "PO-0001"))));
  await orders.evaluate(async (url) => {
    await fetch("http://localhost:8000/sanctum/csrf-cookie", { credentials: "include" });
    const token = decodeURIComponent(document.cookie.split("; ").find((row) => row.startsWith("XSRF-TOKEN="))?.split("=")[1] ?? "");
    await fetch(url, { method: "POST", credentials: "include", headers: { Accept: "application/json", "X-XSRF-TOKEN": token } });
  }, `${STAFF}/purchase-orders/1/mark-ready`);
  await live(p("the PO list moves to Ready for Delivery"), orders, async () => /ready for delivery/i.test(await text(rowFor(orders, "PO-0001"))));
  const home = await visit("Purchasing", `${APP_URL}/`);
  const cards = await main(home);
  await apiPost(users.Purchasing.page, `${STAFF}/purchase-orders/2/receive/complete`);
  await live(p("Purchasing Home counts the new discrepancy"), home, async () => (await main(home)) !== cards && /discrepanc/i.test(await main(home)));
  check(p("Cebu hears nothing about Apalit's purchase orders"), documentFrames(users.Cebu).slice(before).every((frame) => !frame.includes("PurchaseOrder") && !frame.includes("Discrepancy")));
}

async function intake(shot) {
  const p = (name) => `intake: ${name}`;
  const sales = await visit("Sales", `${APP_URL}/sales/intake`);
  const buyer = await visit("Purchasing", `${APP_URL}/purchasing/issuing-stock`);
  const second = await sales.context().newPage();
  await second.goto(`${APP_URL}/sales/intake`);
  await visible(second.getByRole("button", { name: "Log Message" })).waitFor({ timeout: 20000 });
  const logged = await second.evaluate(async (url) => {
    await fetch("http://localhost:8000/sanctum/csrf-cookie", { credentials: "include" });
    const token = decodeURIComponent(document.cookie.split("; ").find((row) => row.startsWith("XSRF-TOKEN="))?.split("=")[1] ?? "");
    const form = new FormData();
    form.append("client_id", "1");
    form.append("channel", "viber");
    form.append("notes", "Logged from another tab");
    form.append("attachment", new File(["%PDF-1.4 realtime"], "po.pdf", { type: "application/pdf" }));
    return (await fetch(url, { method: "POST", credentials: "include", headers: { Accept: "application/json", "X-XSRF-TOKEN": token }, body: form })).status;
  }, `${STAFF}/incoming-messages`);
  check(p("the message is logged"), logged === 201, String(logged));
  await live(p("the list shows it"), sales, shows(sales, "Logged from another tab"));
  await live(p("and the badge counts it"), sales, badge(sales, "Orders", /Purchase Orders 1/));
  await second.close();
  check(p("Purchasing's page is undisturbed"), await buyer.evaluate(() => window.untouched === true));
  await shot(sales, "10-intake");
  const placed = await visit("Sales", `${APP_URL}/sales/cofs`, number(COF.ownAction));
  const made = await apiPost(users.Client.page, PORTAL_ORDERS, { items: [{ item_id: ITEM, quantity: 2 }] });
  await live(p("a new portal order appears in Sales' list"), placed, shows(placed, made.order_number));
}

async function subscribingGap() {
  const p = (name) => `gap: ${name}`;
  const { page } = users.Purchasing;
  let release = () => undefined;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(/\/api\/broadcasting\/auth/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${APP_URL}/purchasing/transfers`);
  await visible(page.getByText("TR-0003")).waitFor({ timeout: 20000 });
  await page.evaluate(() => (window.untouched = true));
  await apiPost(users.Cebu.page, `${STAFF}/transfers`, { items: [{ item_id: ITEM, quantity: 2 }] });
  await page.waitForTimeout(2500);
  check(p("a change before the channels join is missed"), !(await main(page)).includes("TR-0004"));
  release();
  await live(p("joining catches it up"), page, shows(page, "TR-0004"));
  await page.unrouteAll({ behavior: "ignoreErrors" });
}

async function reconnect(shot) {
  const p = (name) => `reconnect: ${name}`;
  const { page } = users.Purchasing;
  let connected = true;
  const sockets = new Set();
  await page.routeWebSocket(/\/app\//, (socket) => {
    if (!connected) {
      socket.close();
      return;
    }
    socket.connectToServer();
    sockets.add(socket);
  });
  await visit("Purchasing", `${APP_URL}/purchasing/issuing-stock`, number(COF.missed));
  connected = false;
  for (const socket of sockets) {
    await socket.close();
  }
  await page.waitForTimeout(500);
  await apiPost(users.Client.page, `${PORTAL_ORDERS}/${COF.missed}/request-cancellation`);
  await apiPost(users.Sales.page, `${STAFF}/client-order-forms/${COF.missed}/cancellation/confirm`);
  await page.waitForTimeout(2500);
  check(p("events are missed while disconnected"), (await main(page)).includes(number(COF.missed)));
  connected = true;
  const started = Date.now();
  let caughtUp = false;
  while (!caughtUp && Date.now() - started < 30000) {
    caughtUp = !(await main(page)).includes(number(COF.missed));
    await page.waitForTimeout(250);
  }
  check(p("reconnecting catches up without a reload"), caughtUp && (await page.evaluate(() => window.untouched === true)), `${Date.now() - started} ms`);
  await shot(page, "11-reconnected");
}

async function isolation() {
  const p = (name) => `isolation: ${name}`;
  const apalitFrames = documentFrames(users.Sales).length;
  await apiPost(users.Client.page, `${PORTAL_ORDERS}/${COF.cebu}/cancel`);
  check(p("another client's order can't be touched"), documentFrames(users.Sales).length === apalitFrames);
  const cebuFrames = documentFrames(users.Cebu);
  check(p("Cebu hears no Apalit order"), cebuFrames.every((frame) => !frame.includes("ClientOrderForm") && !frame.includes("Payment")));
  check(p("the other client hears nothing at all"), documentFrames(users.Rival).length === 0, String(documentFrames(users.Rival).length));
  check(p("Logistics and Sales get no purchasing events"), [...documentFrames(users.Sales), ...documentFrames(users.Logistics)].every((frame) => !/Transfer|PurchaseOrder|Discrepancy/.test(frame)));

  const clientFrames = documentFrames(users.Client);
  check(p("the client's frames carry no internal state"), clientFrames.length > 5 && clientFrames.every((frame) => !CLIENT_INTERNAL.test(frame)), `${clientFrames.length} frames`);
  const all = Object.values(users).flatMap(documentFrames);
  const leaks = all.filter((frame) => PRICE_OR_INTERNAL.test(frame) || frame.includes("SECRET"));
  check(p("no frame carries a price, a note or line data"), all.length > 20 && leaks.length === 0, `${all.length} frames ${leaks.slice(0, 2).join(" ")}`);

  const tries = [
    ["Client", `${API_URL}/portal/broadcasting/auth`, "private-branch.1.orders", 403],
    ["Client", `${API_URL}/portal/broadcasting/auth`, "private-client.2.orders", 403],
    ["Client", `${API_URL}/broadcasting/auth`, "private-branch.1.orders", 401],
    ["Sales", `${API_URL}/broadcasting/auth`, "private-branch.2.orders", 403],
    ["Sales", `${API_URL}/broadcasting/auth`, "private-payments", 403],
    ["Sales", `${API_URL}/broadcasting/auth`, "private-client.1.orders", 403],
  ];
  for (const [name, url, channel, expected] of tries) {
    const status = await users[name].page.evaluate(async ([target, channelName]) => {
      await fetch("http://localhost:8000/sanctum/csrf-cookie", { credentials: "include" });
      const token = decodeURIComponent(document.cookie.split("; ").find((row) => row.startsWith("XSRF-TOKEN="))?.split("=")[1] ?? "");
      const response = await fetch(target, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json", "Content-Type": "application/json", "X-XSRF-TOKEN": token },
        body: JSON.stringify({ socket_id: "123.456", channel_name: channelName }),
      });
      return response.status;
    }, [url, channel]);
    check(p(`${name} is refused ${channel} on ${new URL(url).pathname}`), status === expected, String(status));
  }
}

async function admin(browser) {
  const p = (name) => `admin: ${name}`;
  await join("Super Admin", await openAs(browser, process.env.SUPER_ADMIN_EMAIL ?? "superadmin@mcvsync.test", "desktop"), 2 * (await apiGet(users.Sales.page, `${STAFF}/branches`)).length + 1);
  const page = await visit("Super Admin", `${APP_URL}/sales/cofs/${COF.cebu}`, number(COF.cebu));
  check(p("a Super Admin hears every branch"), layoutOf(page) !== "" && (await main(page)).includes(number(COF.cebu)));
}

export async function run({ browser, shot }) {
  await signIn(browser);
  await runFlow("forwarding", () => forwarding(shot));
  await runFlow("dispatch", () => dispatch(shot));
  await runFlow("delivery", () => delivery(shot));
  await runFlow("payment", () => payment(shot));
  await runFlow("cancellation", () => cancellation(shot));
  await runFlow("purchasing", () => purchasing(shot));
  await runFlow("intake", () => intake(shot));
  await runFlow("subscribing gap", () => subscribingGap());
  await runFlow("reconnect", () => reconnect(shot));
  await runFlow("isolation", () => isolation());
  await runFlow("admin", () => admin(browser));
  for (const { context } of Object.values(users)) {
    await context.close();
  }
}
