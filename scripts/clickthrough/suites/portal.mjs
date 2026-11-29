import { API_URL, PORTAL_URL, apiGet, apiPost, check, goOffline, layoutOf, noHorizontalScroll, openPortal, rowFor, runFlow, visible } from "../lib/browser.mjs";

const CLIENT = "client@mcvsync.test";
const RIVAL = "rival@mcvsync.test";
const ORDER = {
  pending: 1, stale: 2, revision: 3, shortHeld: 4, processing: 5, readyShort: 6, cancelRequested: 7, toConfirm: 8,
  toReport: 9, withIssue: 10, due: 11, paid: 12, cancelled: 13, cancelledLate: 14, rival: 15, staleRequest: 16,
};
const RETIRED_ITEM = 4;
const ORDERS = `${PORTAL_URL}/orders`;
const ORDERS_API = `${API_URL}/portal/orders`;
const NO_SW = { serviceWorkers: "block" };
const MIN_TAP = 44;
const INTERNAL = /SECRET|bank_transfer|remarks|discrepan|on_hand|reserved|available|"stock|quantity_picked|prepared_by|checked_by|dispatch|batch|branch|differs|submission|Rival/;

const responses = [];
const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ");
const businessDay = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(Date.now() + offset * 86_400_000));
const longDate = (offset = 0) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }).format(new Date(Date.now() + offset * 86_400_000));
const number = (id) => `COF-${String(id).padStart(4, "0")}`;
const dialog = (page) => page.getByRole("dialog");

function withoutDebugTrace(body) {
  try {
    const { trace, file, line, exception, ...visibleBody } = JSON.parse(body);
    return JSON.stringify(visibleBody);
  } catch {
    return body;
  }
}

function record(page) {
  page.on("response", async (response) => {
    if (response.url().includes("/api/portal/") && response.request().method() !== "OPTIONS") {
      const body = await response.text().catch(() => "");
      responses.push({ url: response.url(), body: withoutDebugTrace(body) });
    }
  });
}

async function open(browser, email, mode, options) {
  const session = await openPortal(browser, email, mode, options);
  record(session.page);
  return session;
}

async function openOrder(page, id) {
  await page.goto(`${ORDERS}/${id}`);
  await page.getByRole("heading", { name: number(id) }).waitFor({ timeout: 20000 });
  return text(page.locator("main"));
}

async function waitForStatus(page, label) {
  await page.locator("main").getByText(label, { exact: true }).first().waitFor({ timeout: 15000 });
}

async function overflow(page, label) {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: label }).click();
}

const primary = (page, name) => visible(page.locator("main").getByRole("button", { name, exact: true }));

async function openReview(page) {
  if (layoutOf(page) === "mobile") {
    await page.getByRole("button", { name: /^View Order/ }).click();
    await dialog(page).getByRole("link", { name: "Review Order" }).or(dialog(page).getByRole("button", { name: "Review Order" })).first().click();
  } else {
    await visible(page.locator("aside").getByText("Review Order")).click();
  }
  await page.waitForURL(/\/orders\/review/);
  await page.getByLabel("Notes").waitFor();
}

async function build(page, items) {
  await page.goto(`${PORTAL_URL}/items`);
  await visible(page.getByRole("button", { name: "Start Order" })).click();
  for (const [name, quantity] of items) {
    await rowFor(page, name).getByRole("button", { name: "Add", exact: true }).click();
    const input = visible(rowFor(page, name).getByLabel(`quantity for ${name}`, { exact: true }));
    await input.fill(String(quantity));
    await input.press("Enter");
  }
  await openReview(page);
}

const countOrders = async (page) => (await apiGet(page, ORDERS_API)).counts.all;

async function placing(browser, shot) {
  const p = (name) => `placing-${name}`;
  const { context, page } = await open(browser, CLIENT, "mobile", NO_SW);
  await page.goto(`${PORTAL_URL}/items`);
  await visible(page.getByText("Surgical Gloves Medium")).waitFor({ timeout: 20000 });
  check(p("the catalog hides inactive items and prices"), !(await text(page.locator("main"))).match(/Mercury|₱/));
  const before = await countOrders(page);
  await build(page, [["Surgical Gloves Medium", 12], ["Sterile Gauze Pad", 3]]);
  const review = await text(page.locator("main"));
  check(p("review shows the lines and total quantity without prices"), review.includes("Surgical Gloves Medium") && review.includes("Total quantity 15") && !review.includes("₱"), review);
  await noHorizontalScroll(page, p("review"));
  const place = visible(page.getByRole("button", { name: "Place Order" }));
  if (layoutOf(page) === "mobile") {
    check(p("place order is a full-size tap target"), (await place.boundingBox()).height >= MIN_TAP);
  }
  await page.getByLabel("Notes").fill("Please call before delivering.");
  await page.locator("#order-po-number").fill("PO-CLINIC-77");
  check(p("the date picker starts today"), (await page.locator("#order-delivery-date").getAttribute("min")) === businessDay());
  await page.locator("#order-delivery-date").fill(businessDay(-1));
  await shot(page, p("01-review"));

  await visible(page.getByRole("button", { name: "Place Order" })).click();
  await page.locator("#order-delivery-date-error").waitFor({ timeout: 15000 });
  check(p("the server refuses a past delivery date next to the field"), (await text(page.locator("#order-delivery-date-error"))).includes("Choose today or a later delivery date."));
  await shot(page, p("01b-past-date"));
  await page.locator("#order-delivery-date").fill(businessDay(5));

  const keys = [];
  let lose = true;
  await page.route(ORDERS_API, async (route) => {
    if (route.request().method() !== "POST") {
      return route.continue();
    }
    keys.push(route.request().headers()["idempotency-key"]);
    const response = await route.fetch();
    return lose ? route.abort("connectionreset") : route.fulfill({ response });
  });
  await place.dblclick();
  await page.getByText("it won't be placed twice").waitFor({ timeout: 15000 });
  check(p("a double tap sends one request"), keys.length === 1, String(keys.length));
  await shot(page, p("02-unconfirmed"));
  lose = false;
  await place.click();
  await page.getByRole("heading", { name: "Order Placed" }).waitFor({ timeout: 15000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  check(p("the retry reuses the same key"), keys.length === 2 && keys[0] === keys[1] && Boolean(keys[0]));
  check(p("the lost response did not create a second order"), (await countOrders(page)) === before + 1);
  check(p("success says it is pending approval"), (await text(page.locator("main"))).includes("pending approval"));
  await noHorizontalScroll(page, p("success"));
  await shot(page, p("03-success"));
  await visible(page.locator("main").getByText("View Order")).click();
  await page.getByRole("heading", { name: /COF-/ }).waitFor();
  const detail = await text(page.locator("main"));
  check(p("the new order shows its note and no prices"), detail.includes("Please call before delivering.") && detail.includes("PO-CLINIC-77") && detail.includes(longDate(5)) && detail.includes("Prices appear here once we approve") && !detail.includes("₱"), detail);
  await page.goto(`${ORDERS}/review`);
  check(p("the draft is cleared after placing"), await page.getByText("No items added yet").waitFor({ timeout: 10000 }).then(() => true));

  await conflict(page, shot);
  await unavailable(page, shot);
  await context.close();
}

async function conflict(page, shot) {
  const p = (name) => `conflict-${name}`;
  await build(page, [["Face Shield", 2]]);
  const before = await countOrders(page);
  await page.route(ORDERS_API, async (route) => {
    if (route.request().method() !== "POST") {
      return route.continue();
    }
    await route.fetch();
    return route.abort("connectionreset");
  });
  await visible(page.getByRole("button", { name: "Place Order" })).click();
  await page.getByText("it won't be placed twice").waitFor({ timeout: 15000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.getByRole("button", { name: "Increase quantity for Face Shield" }).click();
  await visible(page.getByRole("button", { name: "Place Order" })).click();
  await page.getByText("An earlier attempt at this order already went through").waitFor({ timeout: 15000 });
  check(p("editing after a lost response can't order twice"), (await countOrders(page)) === before + 1);
  check(p("placing again is blocked"), await visible(page.getByRole("button", { name: "Place Order" })).isDisabled());
  await noHorizontalScroll(page, p("review"));
  await shot(page, p("01"));
  await page.getByRole("button", { name: "Go to Orders" }).click();
  await page.waitForURL(/\/orders$/);
  check(p("the way out leads to Orders"), true);
}

async function unavailable(page, shot) {
  const p = (name) => `unavailable-${name}`;
  await build(page, [["Face Shield", 2], ["Surgical Gloves Medium", 1]]);
  await page.route(ORDERS_API, async (route) => {
    if (route.request().method() !== "POST") {
      return route.continue();
    }
    const payload = route.request().postDataJSON();
    payload.items[0].item_id = RETIRED_ITEM;
    const headers = { ...route.request().headers() };
    delete headers["content-length"];
    return route.continue({ postData: JSON.stringify(payload), headers });
  });
  await visible(page.getByRole("button", { name: "Place Order" })).click();
  const error = page.getByRole("list", { name: "Items in your order" }).getByRole("alert");
  await error.waitFor({ timeout: 15000 });
  const line = page.getByRole("list", { name: "Items in your order" }).getByRole("listitem").filter({ has: page.getByRole("alert") });
  check(p("the refused item carries its own message"), (await text(line)).includes("Face Shield") && (await text(line)).includes("no longer available"), await text(line));
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await shot(page, p("01"));
  await page.getByRole("button", { name: "Remove Face Shield" }).click();
  check(p("editing clears the stale message"), (await error.count()) === 0);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Discard Order" }).click();
  await page.waitForURL(/\/items$/);
  check(p("discarding empties the draft"), await visible(page.getByRole("button", { name: "Start Order" })).isVisible());
}

async function list(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `list-${mode}-${name}`;
    const { context, page } = await open(browser, CLIENT, mode, NO_SW);
    await page.goto(ORDERS);
    await page.getByRole("tab", { name: /All Orders/ }).waitFor({ timeout: 20000 });
    await visible(page.getByText(/^COF-/)).waitFor({ timeout: 20000 });
    const { counts } = await apiGet(page, ORDERS_API);
    const tabs = await Promise.all((await page.getByRole("tab").all()).map(text));
    const expected = [["All Orders", "all"], ["Pending Approval", "pending_approval"], ["Needs Revision", "needs_revision"], ["Processing", "processing"], ["Ready for Delivery", "ready_for_delivery"], ["Delivered", "delivered"], ["Completed", "completed"], ["Cancelled", "cancelled"]];
    check(p("tabs carry the server counts"), JSON.stringify(tabs) === JSON.stringify(expected.map(([label, key]) => `${label} ${counts[key]}`)), tabs.join(" | "));
    check(p("another client's order is not listed"), !(await text(page.locator("main"))).includes(number(ORDER.rival)));
    await noHorizontalScroll(page, p("all"));
    await shot(page, p("01-all"));
    await page.getByRole("button", { name: "Next page" }).or(page.getByRole("button", { name: "Next" })).first().click();
    await page.waitForURL(/page=2/);
    await visible(page.getByText(number(ORDER.pending))).waitFor({ timeout: 15000 });
    check(p("the second page is loaded from the server"), true);
    await page.getByRole("tab", { name: /^Completed/ }).click();
    await page.waitForURL(/status=completed/);
    await visible(page.getByText(number(ORDER.due))).waitFor();
    await page.waitForFunction(() => !document.querySelector("main").innerText.includes("Cancellation Requested"));
    const due = await text(rowFor(page, number(ORDER.due)));
    const paid = await text(rowFor(page, number(ORDER.paid)));
    check(p("payment badge is separate from the status"), due.includes("Completed") && due.includes("Payment Due") && paid.includes("Completed") && paid.includes("Paid"), `${due} / ${paid}`);
    await shot(page, p("02-completed"));
    await page.getByRole("tab", { name: /^Delivered/ }).click();
    await visible(page.getByText(number(ORDER.withIssue))).waitFor();
    check(p("delivered orders say what to do next"), (await text(rowFor(page, number(ORDER.withIssue)))).includes("We're looking into your issue"));
    await page.reload();
    await visible(page.getByText(number(ORDER.withIssue))).waitFor({ timeout: 20000 });
    check(p("the chosen tab survives a reload"), (await page.getByRole("tab", { name: /^Delivered/ }).getAttribute("aria-selected")) === "true");
    await context.close();
  }
}

async function details(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `detail-${mode}-${name}`;
    const { context, page } = await open(browser, CLIENT, mode, NO_SW);

    const held = await openOrder(page, ORDER.shortHeld);
    check(p("a short order under review looks like any processing order"), held.includes("Processing") && held.includes("8 Box") && held.includes("Face Shield") && !/short|hold|discrepan|SECRET/i.test(held), held);
    await noHorizontalScroll(page, p("processing"));
    await shot(page, p("01-processing"));

    const ready = await openOrder(page, ORDER.readyShort);
    check(p("from ready on it lists only what is billed"), ready.includes("4 Box") && ready.includes("₱480.00") && !ready.includes("10 Box") && !ready.includes("Face Shield"), ready);
    check(p("the timeline marks the current step"), (await text(page.locator("[aria-current=step]").filter({ hasText: /\d/ }).last())).includes("Ready for Delivery"));

    const requested = await openOrder(page, ORDER.cancelRequested);
    check(p("an open cancellation request is explained and not offered again"), requested.includes("You asked to cancel this order") && (await page.getByRole("button", { name: "More actions" }).count()) === 0, requested);

    const revision = await openOrder(page, ORDER.revision);
    check(p("needs revision shows Sales' reason"), revision.includes("Please confirm the glove quantity"), revision);
    await shot(page, p("02-revision"));

    const pending = await openOrder(page, ORDER.pending);
    check(p("a pending order shows the client's own note, not Sales' remarks"), pending.includes("Please deliver before noon.") && !pending.includes("₱"), pending);

    const due = await openOrder(page, ORDER.due);
    check(p("a completed order is dated"), (await text(page.getByRole("list", { name: "Order status timeline" }).getByRole("listitem").last())).includes(longDate()));
    check(p("a completed order shows who received it and when payment is due"), due.includes("Front desk") && due.includes("Payment Due") && /due date [A-Z][a-z]{2} \d/i.test(due) && due.includes("₱600.00"), due);
    await noHorizontalScroll(page, p("completed"));
    await shot(page, p("03-completed"));

    const late = await openOrder(page, ORDER.cancelledLate);
    check(p("a cancelled order shows no amount"), late.includes("Nothing to pay") && late.includes("9 Box") && !late.includes("₱600.00"), late);
    await shot(page, p("04-cancelled"));
    const early = await openOrder(page, ORDER.cancelled);
    check(p("a cancelled order is dated"), (await text(page.getByRole("list", { name: "Order status timeline" }).getByRole("listitem").last())).includes(longDate()));
    check(p("a cancelled order offers no actions"), !/Confirm Receipt|Revise Order|Report an Issue/.test(early) && (await page.getByRole("button", { name: "More actions" }).count()) === 0);

    await page.goto(`${ORDERS}/${ORDER.rival}`);
    await page.getByText("Order not found").waitFor({ timeout: 15000 });
    check(p("another client's order is not found"), true);
    await context.close();
  }
}

async function actions(browser, shot) {
  const p = (name) => `actions-${name}`;
  const { context, page } = await open(browser, CLIENT, "desktop", NO_SW);

  await openOrder(page, ORDER.pending);
  await overflow(page, "Cancel Order");
  await dialog(page).getByRole("button", { name: "Keep Order" }).click();
  check(p("keeping the order changes nothing"), (await apiGet(page, `${ORDERS_API}/${ORDER.pending}`)).order_status === "pending_approval");
  await overflow(page, "Cancel Order");
  await shot(page, p("01-cancel"));
  await dialog(page).getByRole("button", { name: "Cancel Order" }).click();
  await page.getByText("Nothing to pay").waitFor({ timeout: 15000 });
  check(p("a pending order cancels right away"), (await apiGet(page, `${ORDERS_API}/${ORDER.pending}`)).order_status === "cancelled");

  await openOrder(page, ORDER.stale);
  await apiPost(page, `${ORDERS_API}/${ORDER.stale}/cancel`);
  await overflow(page, "Cancel Order");
  await dialog(page).getByRole("button", { name: "Cancel Order" }).click();
  await dialog(page).getByRole("alert").waitFor({ timeout: 15000 });
  check(p("a stale cancel shows the server's reason"), (await text(dialog(page).getByRole("alert"))).includes("Only an order pending approval or needing revision"));
  await page.getByText("Nothing to pay").waitFor({ state: "attached", timeout: 15000 });
  check(p("and the page catches up with the server"), true);
  await dialog(page).getByRole("button", { name: "Keep Order" }).click();

  await openOrder(page, ORDER.processing);
  await overflow(page, "Request Cancellation");
  await dialog(page).getByRole("button", { name: "Request Cancellation" }).dblclick();
  await page.getByText("You asked to cancel this order").waitFor({ timeout: 15000 });
  check(p("a processing order only requests cancellation"), (await apiGet(page, `${ORDERS_API}/${ORDER.processing}`)).order_status === "processing");
  await shot(page, p("02-requested"));

  await openOrder(page, ORDER.staleRequest);
  await apiPost(page, `${ORDERS_API}/${ORDER.staleRequest}/request-cancellation`);
  await overflow(page, "Request Cancellation");
  await dialog(page).getByRole("button", { name: "Request Cancellation" }).click();
  await dialog(page).getByRole("alert").waitFor({ timeout: 15000 });
  check(p("a second request shows the server's reason"), (await text(dialog(page).getByRole("alert"))).includes("already been requested"));
  await dialog(page).getByRole("button", { name: "Keep Order" }).click();

  await openOrder(page, ORDER.toReport);
  await primary(page, "Report an Issue").click();
  await dialog(page).getByRole("button", { name: "Send Report" }).click();
  check(p("an issue needs a description"), await dialog(page).getByText("Tell us what went wrong.").isVisible());
  await noHorizontalScroll(page, p("report dialog"));
  await dialog(page).getByLabel("What happened?").fill("Two boxes were wet.");
  await dialog(page).getByRole("button", { name: "Send Report" }).click();
  await page.getByText("Two boxes were wet.").waitFor({ timeout: 15000 });
  check(p("a reported issue leaves the order delivered and can't be sent twice"), (await apiGet(page, `${ORDERS_API}/${ORDER.toReport}`)).order_status === "delivered" && (await page.getByRole("button", { name: "Report an Issue" }).count()) === 0);
  await shot(page, p("03-issue"));

  const before = await openOrder(page, ORDER.toConfirm);
  check(p("delivered shows the date, receiver and discounted total"), before.includes("Nurse Joy Santos") && before.includes("10%") && before.includes("₱690.00"), before);
  if (layoutOf(page) === "mobile") {
    const box = await primary(page, "Confirm Receipt").boundingBox();
    check(p("confirm receipt is a pinned full-size tap target"), box.height >= MIN_TAP && box.y + box.height <= 740, JSON.stringify(box));
  }
  await shot(page, p("04-delivered"));
  await primary(page, "Confirm Receipt").click();
  check(p("confirming says what becomes payable"), (await text(dialog(page))).includes("₱690.00 becomes payable (30 Days)"));
  await shot(page, p("05-confirm"));
  await dialog(page).getByRole("button", { name: "Confirm Receipt" }).dblclick();
  await waitForStatus(page, "Payment Due");
  const confirmed = await apiGet(page, `${ORDERS_API}/${ORDER.toConfirm}`);
  check(p("confirming completes the order with a due date"), confirmed.order_status === "completed" && confirmed.payment_status === "payment_due" && Boolean(confirmed.payment_due_date), JSON.stringify([confirmed.order_status, confirmed.payment_due_date]));

  await openOrder(page, ORDER.withIssue);
  await apiPost(page, `${ORDERS_API}/${ORDER.withIssue}/confirm`);
  await primary(page, "Confirm Receipt").click();
  await dialog(page).getByRole("button", { name: "Confirm Receipt" }).click();
  await dialog(page).getByRole("alert").waitFor({ timeout: 15000 });
  check(p("a stale confirm shows the server's reason"), (await text(dialog(page).getByRole("alert"))).includes("Only a delivered order can be confirmed"));
  await context.close();
}

async function revising(browser, shot) {
  const p = (name) => `revising-${name}`;
  const { context, page } = await open(browser, CLIENT, "mobile", NO_SW);
  await openOrder(page, ORDER.revision);
  await primary(page, "Revise Order").click();
  await page.waitForURL(/\/orders\/review/);
  await page.getByLabel("Notes").waitFor();
  const review = await text(page.locator("main"));
  check(p("the revision starts from the order with Sales' reason"), review.includes("Please confirm the glove quantity") && review.includes("Surgical Gloves Medium") && (await page.getByLabel("Notes").inputValue()) === "For the new room.", review);
  check(p("and keeps the client's own date and PO number"), (await page.locator("#order-po-number").inputValue()) === "PO-ROOM-9" && (await page.locator("#order-delivery-date").inputValue()) === businessDay(4));
  await page.locator("#order-po-number").fill("PO-ROOM-10");
  const gloves = page.getByLabel("quantity for Surgical Gloves Medium", { exact: true });
  await gloves.fill("50");
  await gloves.press("Enter");
  await page.getByRole("button", { name: "Remove Sterile Gauze Pad" }).click();
  await noHorizontalScroll(page, p("review"));
  await shot(page, p("01-review"));
  await visible(page.locator("main").getByText("Add Items")).click();
  await page.waitForURL(/\/items$/);
  check(p("the catalog says which order is being changed"), await page.getByText(`Adding items to ${number(ORDER.revision)}`).waitFor({ timeout: 10000 }).then(() => true));
  await rowFor(page, "Face Shield").getByRole("button", { name: "Add", exact: true }).click();
  await openReview(page);
  let posts = 0;
  page.on("request", (request) => (posts += request.method() === "POST" && request.url().endsWith("/resubmit") ? 1 : 0));
  await visible(page.getByRole("button", { name: "Resubmit Order" })).dblclick();
  await page.getByRole("heading", { name: "Order Resubmitted" }).waitFor({ timeout: 15000 });
  const order = await apiGet(page, `${ORDERS_API}/${ORDER.revision}`);
  const lines = order.items.map((line) => `${line.item.name} ${line.quantity}`).sort();
  check(p("resubmitting sends it back for approval once"), posts === 1 && order.order_status === "pending_approval" && order.revision_reason === null, `${posts} ${order.order_status}`);
  check(p("with the changed PO number"), order.client_po_number === "PO-ROOM-10" && order.requested_delivery_date === businessDay(4), order.client_po_number);
  check(p("with the changed lines"), JSON.stringify(lines) === JSON.stringify(["Face Shield 1", "Surgical Gloves Medium 50"]), lines.join(", "));
  await context.close();
}

async function offline(browser, shot) {
  const p = (name) => `offline-${name}`;
  const { context, page } = await open(browser, CLIENT, "mobile");
  await page.goto(PORTAL_URL);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto(ORDERS);
  await visible(page.getByText(/^COF-/)).waitFor({ timeout: 20000 });
  await openOrder(page, ORDER.staleRequest);
  await build(page, [["Face Shield", 1]]);
  await goOffline(context, page);
  check(p("placing an order is disabled offline"), await visible(page.getByRole("button", { name: "Place Order" })).isDisabled());
  check(p("nothing is queued to send later"), !(await text(page.locator("body"))).toLowerCase().includes("waiting to sync"));
  await shot(page, p("01-review"));

  await page.goto(ORDERS);
  await visible(page.getByText(/^COF-/)).waitFor({ timeout: 20000 });
  check(p("the order list opens after an offline reload"), (await text(page.locator("body"))).includes("Offline"));
  await page.goto(`${ORDERS}/${ORDER.staleRequest}`);
  await page.getByRole("heading", { name: number(ORDER.staleRequest) }).waitFor({ timeout: 20000 });
  check(p("a viewed order opens offline"), true);
  await noHorizontalScroll(page, p("order"));
  await shot(page, p("02-order"));
  await page.goto(`${ORDERS}/${ORDER.paid}`);
  await page.getByText("You're offline.").waitFor({ timeout: 20000 });
  check(p("an order never viewed says it needs a connection"), await page.getByRole("button", { name: /Try again|Retry/i }).isVisible());

  await context.setOffline(false);
  await page.goto(ORDERS);
  await visible(page.getByText(/^COF-/)).waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: "Log Out" }).click();
  await page.waitForURL(/\/login/);
  const cached = await page.evaluate(async () => {
    const request = indexedDB.open("mcvsync_portal");
    const db = await new Promise((resolve) => (request.onsuccess = () => resolve(request.result)));
    const count = (name) => new Promise((resolve) => (db.transaction(name).objectStore(name).count().onsuccess = (event) => resolve(event.target.result)));
    return Promise.all(["cached_orders", "cached_session", "cached_items"].map(count));
  });
  check(p("signing out clears every cached order"), cached.every((total) => total === 0), cached.join(","));
  await context.close();

  const other = await open(browser, RIVAL, "mobile");
  await other.page.goto(ORDERS);
  await visible(other.page.getByText(number(ORDER.rival))).waitFor({ timeout: 20000 });
  check(p("the other client sees only its own order"), (await apiGet(other.page, ORDERS_API)).counts.all === 1);
  await other.context.close();
}

export async function run({ browser, shot }) {
  await runFlow("list", () => list(browser, shot));
  await runFlow("details", () => details(browser, shot));
  await runFlow("placing", () => placing(browser, shot));
  await runFlow("actions", () => actions(browser, shot));
  await runFlow("revising", () => revising(browser, shot));
  const client = responses.length;
  await runFlow("offline", () => offline(browser, shot));
  const leaks = responses.slice(0, client).filter(({ body }) => INTERNAL.test(body));
  check("no portal response carries internal notes, discrepancies, stock or other clients", client > 50 && leaks.length === 0, `${client} responses; ${leaks.map(({ url, body }) => `${url}: ${body.match(INTERNAL)[0]}`).join(" | ")}`);
}
