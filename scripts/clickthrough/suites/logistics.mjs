import { API_URL, APP_URL, apiGet, apiPost, check, goOffline, noHorizontalScroll, openAs, rowFor, runFlow, visible } from "../lib/browser.mjs";

const COF = { conflict: 2, fresh: 4, cebu: 7 };
const LOGISTICS = "logistics@mcvsync.test";
const READY = `${APP_URL}/logistics/ready-to-deliver`;
const MIN_TAP = 44;

const businessDay = (offset = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(Date.now() + offset * 86_400_000));
const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ");
const confirmButton = (page, number) => visible(page.getByRole("button", { name: `Confirm ${number} delivered` }));
const sheetButton = (page) => page.getByRole("dialog").getByRole("button", { name: "Confirm Delivered" });
const confirmUrl = (id) => `${API_URL}/staff/logistics/ready-to-deliver/${id}/confirm`;

async function home(browser, shot) {
  for (const mode of ["mobile", "desktop"]) {
    const p = (name) => `home-${mode}-${name}`;
    const { context, page } = await openAs(browser, LOGISTICS, mode);
    await confirmButton(page, "COF-0001").waitFor({ timeout: 20000 });
    const summary = await apiGet(page, `${API_URL}/staff/logistics/summary`);
    const main = (await text(page.locator("main"))).toLowerCase();
    check(p("ready count leaves out other branches"), summary.ready_to_deliver === 4 && main.includes("ready to deliver 4 "), main.slice(0, 160));
    check(p("shows delivered today and the average delivery time"), main.includes("delivered today 0") && /avg\. delivery time [\d.]+ (hrs|days)/.test(main), main.slice(0, 240));
    check(p("average time says it is measured to confirmation"), main.includes("from ready to confirmed, this week"));
    await noHorizontalScroll(page, p("home"));
    await shot(page, p("01"));
    await visible(page.locator("a").filter({ hasText: "Delivered Today" })).click();
    await page.waitForURL(new RegExp(businessDay()));
    check(p("delivered today opens today's history"), true);
    await context.close();
  }
}

async function incoming(browser, shot) {
  const p = (name) => `incoming-${name}`;
  const { context, page } = await openAs(browser, LOGISTICS, "mobile");
  await page.goto(`${APP_URL}/logistics/incoming-orders`);
  await visible(page.getByText("COF-0005")).waitFor({ timeout: 20000 });
  const list = await text(page.locator("main"));
  check(p("lists only orders being picked"), list.includes("COF-0006") && !list.includes("COF-0001") && !list.includes("COF-0007"), list.slice(0, 200));
  check(p("an undated order says so"), (await text(rowFor(page, "COF-0006"))).includes("No date set"));
  check(p("is read-only"), (await page.getByRole("list", { name: "Incoming orders" }).getByRole("button").count()) === 0);
  await noHorizontalScroll(page, p("list"));
  await shot(page, p("01-mobile"));
  await readyQueue(page, shot);
  await context.close();
}

async function readyQueue(page, shot) {
  const p = (name) => `ready-${name}`;
  await page.goto(READY);
  await visible(page.getByText("COF-0001")).waitFor({ timeout: 20000 });
  const list = await text(page.locator("main"));
  const order = [...list.matchAll(/COF-\d{4}/g)].map((match) => match[0]);
  check(p("longest waiting first"), JSON.stringify(order) === JSON.stringify(["COF-0001", "COF-0002", "COF-0003", "COF-0004"]), order.join(","));
  const card = rowFor(page, "COF-0001");
  const details = await text(card);
  check(p("card shows the full address and order total"), details.includes("City of San Fernando, Pampanga") && details.includes("₱1,200.00"), details);
  check(p("an aging order is flagged"), (await card.getByText("3 days").getAttribute("class")).includes("warning"));
  check(p("a newer order is not flagged"), !(await rowFor(page, "COF-0003").getByText("1 day", { exact: true }).getAttribute("class")).includes("warning"));
  check(p("the long address wraps instead of being cut"), await card.getByText(/Villanueva Medical/).evaluate((node) => node.scrollWidth <= node.clientWidth));
  const buttons = page.getByRole("button", { name: /^Confirm COF-\d{4} delivered$/ }).locator("visible=true");
  const boxes = await buttons.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).map(({ width, height }) => ({ width, height })));
  check(p("confirm buttons are full width and thumb sized"), boxes.length === 4 && boxes.every((box) => box.height >= MIN_TAP && box.width >= 250), JSON.stringify(boxes[0]));
  await noHorizontalScroll(page, p("list"));
  await shot(page, p("01-mobile"));

  const call = card.getByRole("link", { name: /^Call Client Demo at / });
  const callBox = await call.boundingBox();
  check(p("the contact number dials on tap and is thumb sized"), (await call.getAttribute("href")) === "tel:09170000000" && callBox.height >= MIN_TAP, JSON.stringify(callBox));
  const blocked = rowFor(page, "COF-0003");
  const warning = await text(blocked);
  check(p("an open cancellation request warns on the card with its time"), warning.includes("Don't deliver yet. The client asked to cancel on "), warning);
  check(p("confirming it is disabled and the reason is written out"), (await confirmButton(page, "COF-0003").isDisabled()) && warning.includes("Can't be delivered until Sales or Purchasing settles the cancellation request."));
  check(p("other orders carry no warning and stay enabled"), !details.includes("Don't deliver") && (await confirmButton(page, "COF-0001").isEnabled()));
  await shot(page, p("03-warning"));

  const cardTop = (await card.boundingBox()).y;
  await page.setViewportSize({ width: 360, height: Math.round(cardTop + 170) });
  const viewport = page.viewportSize();
  await shot(page, p("02-sticky"));
  const cardBox = await card.boundingBox();
  const stuck = await confirmButton(page, "COF-0001").boundingBox();
  check(
    p("the card runs past the screen but its button stays on it"),
    cardBox.y + cardBox.height > viewport.height && stuck.y + stuck.height <= viewport.height + 1,
    JSON.stringify({ cardBox, stuck, viewport }),
  );
  for (const height of [140, 120, 100, 80, 60, 30]) {
    await page.setViewportSize({ width: 360, height: Math.round(cardTop + height) });
    const client = await card.getByText("Client Demo").boundingBox();
    const button = await confirmButton(page, "COF-0001").boundingBox();
    check(p(`the button never covers the COF number or client (${height}px showing)`), button.y >= client.y + client.height, JSON.stringify({ client, button }));
  }
}

async function confirming(browser, shot) {
  const p = (name) => `confirm-${name}`;
  const { context, page } = await openAs(browser, LOGISTICS, "mobile");
  const dialog = page.getByRole("dialog");
  const posts = [];
  page.on("request", (request) => request.method() === "POST" && request.url().endsWith("/confirm") && posts.push(request.postDataJSON()));
  await page.goto(READY);
  await confirmButton(page, "COF-0001").click({ timeout: 20000 });
  const date = dialog.locator("#delivery-date");
  check(p("delivery date defaults to today and can't be later"), (await date.inputValue()) === businessDay() && (await date.getAttribute("max")) === businessDay());
  await sheetButton(page).click();
  await dialog.getByText("Enter the name of the person who received the order.").waitFor();
  check(p("received by is required"), posts.length === 0);
  await dialog.locator("#delivery-received-by").fill("  Maria Santos  ");
  await date.fill(businessDay(1));
  await sheetButton(page).click();
  await dialog.getByText("The delivery date can't be in the future.").waitFor();
  await date.fill(businessDay(-4));
  await sheetButton(page).click();
  await dialog.getByText("The delivery date can't be before the order was ready for delivery.").waitFor();
  check(p("future and before-ready dates are refused without a request"), posts.length === 0);
  await date.fill(businessDay(-1));
  check(p("a corrected field drops its error"), (await dialog.getByRole("alert").count()) === 0);
  await dialog.locator("#delivery-notes").fill("Left at the front desk.");
  await page.waitForTimeout(300);
  await noHorizontalScroll(page, p("sheet"));
  await shot(page, p("01-sheet"));
  await sheetButton(page).evaluate((button) => {
    button.click();
    button.click();
  });
  await visible(page.getByText("COF-0001 delivered to Maria Santos.")).waitFor({ timeout: 15000 });
  check(p("a double tap sends one request"), posts.length === 1, JSON.stringify(posts));
  check(
    p("sends the trimmed name, date and notes"),
    posts[0]?.received_by === "Maria Santos" && posts[0]?.delivery_date === businessDay(-1) && posts[0]?.notes === "Left at the front desk.",
    JSON.stringify(posts[0]),
  );
  await page.getByText("COF-0001", { exact: true }).locator("visible=true").waitFor({ state: "detached", timeout: 15000 });
  check(p("the order leaves the queue"), true);

  await page.route("**/staff/logistics/ready-to-deliver*", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.forEach((row) => Object.assign(row, { cancellation_requested: false, cancellation_requested_at: null }));
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await confirmButton(page, "COF-0003").click({ timeout: 20000 });
  await dialog.locator("#delivery-received-by").fill("Maria Santos");
  await sheetButton(page).click();
  await dialog.getByText("Sales or Purchasing must resolve the request before it can be delivered.").waitFor();
  check(p("a queue that is out of date still can't deliver a cancelling order"), true);
  await shot(page, p("02-cancellation"));
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.reload();
  await confirmButton(page, "COF-0002").waitFor({ timeout: 20000 });

  await confirmButton(page, "COF-0002").click();
  await dialog.locator("#delivery-received-by").fill("Second Driver");
  await apiPost(page, confirmUrl(COF.conflict), { delivery_date: businessDay(), received_by: "First Driver" });
  await sheetButton(page).click();
  await dialog.getByRole("heading", { name: "Already Confirmed Delivered" }).waitFor();
  check(p("a 409 has its own message"), (await text(dialog)).includes("Nothing was recorded twice"));
  await shot(page, p("03-conflict"));
  await dialog.getByRole("button", { name: "Back to the Queue" }).click();
  await page.getByText("COF-0002", { exact: true }).locator("visible=true").waitFor({ state: "detached", timeout: 15000 });
  const history = await apiGet(page, `${API_URL}/staff/logistics/delivery-history`);
  const records = history.data.filter((row) => row.cof_number === "COF-0002");
  check(p("the first confirmation is the one kept"), records.length === 1 && records[0].received_by === "First Driver", JSON.stringify(records));
  await context.close();
}

async function offline(browser, shot) {
  const p = (name) => `offline-${name}`;
  const { context, page } = await openAs(browser, LOGISTICS, "mobile");
  const dialog = page.getByRole("dialog");
  await page.goto(READY);
  await confirmButton(page, "COF-0004").waitFor({ timeout: 20000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await confirmButton(page, "COF-0004").click({ timeout: 20000 });
  await dialog.locator("#delivery-received-by").fill("Offline Receiver");
  await goOffline(context, page);
  await dialog.getByText(/You're offline/).waitFor();
  check(p("confirming is disabled without signal"), await sheetButton(page).isDisabled());
  await shot(page, p("01-sheet"));
  await context.setOffline(false);
  await dialog.getByText(/You're offline/).waitFor({ state: "detached" });
  check(p("what was typed survives the dropout"), (await dialog.locator("#delivery-received-by").inputValue()) === "Offline Receiver");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await goOffline(context, page);
  await page.reload();
  await confirmButton(page, "COF-0004").waitFor({ timeout: 20000 });
  check(p("the queue reopens offline, read-only"), await confirmButton(page, "COF-0004").isDisabled());
  await shot(page, p("02-reload"));
  await context.close();
}

async function history(browser, shot) {
  const p = (name) => `history-${name}`;
  const { context, page } = await openAs(browser, LOGISTICS, "mobile");
  await page.goto(`${APP_URL}/logistics/delivery-history`);
  await visible(page.getByText("COF-0008")).waitFor({ timeout: 20000 });
  const numbers = [...(await text(page.locator("main"))).matchAll(/COF-\d{4}/g)].map((match) => match[0]);
  check(p("newest first with the oldest last"), numbers[0] === "COF-0002" && numbers.at(-1) === "COF-0008", numbers.join(","));
  const record = await text(rowFor(page, "COF-0001"));
  check(p("shows the delivery notes"), record.includes("Left at the front desk."), record);
  check(p("shows who received and who confirmed"), record.includes("Maria Santos") && record.includes("Logistics Demo"), record);
  await noHorizontalScroll(page, p("list"));
  await shot(page, p("01-mobile"));
  await page.locator("#history-from").fill(businessDay(-1));
  await page.getByText("COF-0008").locator("visible=true").waitFor({ state: "detached", timeout: 15000 });
  check(p("the from date filters"), (await page.getByText("COF-0009").locator("visible=true").count()) === 1);
  await page.locator("#history-to").fill(businessDay(-2));
  await page.getByText("The end date can't be before the start date.").waitFor();
  check(p("a reversed range is explained"), true);
  await noHorizontalScroll(page, p("reversed range"));
  await shot(page, p("02-range-error"));
  await page.getByRole("button", { name: "Clear Dates" }).click();
  await visible(page.getByText("COF-0008")).waitFor();
  check(p("clearing the dates brings everything back"), true);
  const foreign = await apiPost(page, confirmUrl(COF.cebu), { delivery_date: businessDay(), received_by: "x" });
  check(p("another branch's order can't be confirmed"), !foreign.received_by && Boolean(foreign.message), JSON.stringify(foreign).slice(0, 100));
  await context.close();
}

async function access(browser) {
  const p = (name) => `access-${name}`;
  const admin = await openAs(browser, "admin@mcvsync.test", "desktop");
  await admin.page.goto(READY);
  await visible(admin.page.getByText("COF-0007")).waitFor({ timeout: 20000 });
  check(p("admin sees every branch but can't confirm"), (await admin.page.getByRole("button", { name: /delivered$/ }).count()) === 0);
  await admin.context.close();

  const sales = await openAs(browser, "sales@mcvsync.test", "desktop");
  await sales.page.goto(`${APP_URL}/logistics/delivery-history`);
  await visible(sales.page.getByText("COF-0008")).waitFor({ timeout: 20000 });
  check(p("sales can read delivery history"), true);
  await sales.page.goto(READY);
  await sales.page.waitForURL(/\/unauthorized/);
  const refused = await apiPost(sales.page, confirmUrl(COF.fresh), { delivery_date: businessDay(), received_by: "x" });
  check(p("sales can't open the queue or confirm"), refused.message === "This action is unauthorized.", JSON.stringify(refused).slice(0, 100));
  await sales.context.close();

  const purchasing = await openAs(browser, "purchasing@mcvsync.test", "desktop");
  for (const path of ["incoming-orders", "ready-to-deliver", "delivery-history"]) {
    await purchasing.page.goto(`${APP_URL}/logistics/${path}`);
    await purchasing.page.waitForURL(/\/unauthorized/);
  }
  check(p("purchasing can't open any Logistics page"), true);
  await purchasing.context.close();
}

export async function run({ browser, shot }) {
  await runFlow("home", () => home(browser, shot));
  await runFlow("incoming orders and ready queue", () => incoming(browser, shot));
  await runFlow("confirm delivered", () => confirming(browser, shot));
  await runFlow("offline", () => offline(browser, shot));
  await runFlow("delivery history", () => history(browser, shot));
  await runFlow("access", () => access(browser));
}
