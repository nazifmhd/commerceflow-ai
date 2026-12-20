import { expect, test, type Page } from "@playwright/test";

// Wording that must never appear to a client.
const BANNED = /\b(demo|synthetic|persona|lorem|mock data|fake data|sample data|undefined|NaN)\b/i;
const IGNORE = /favicon|Download the React DevTools/;
const SHOTS = process.env.SHOTS; // folder for screenshots, optional

async function as(page: Page, name: string) {
  await page.goto("/signin");
  await page.getByRole("button", { name: new RegExp(name) }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signin"));
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${page.url()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  return errors;
}

async function clean(page: Page, path: string, shot?: string) {
  await page.goto(path);
  await expect(page.locator("h1").first()).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text, `banned wording on ${path}`).not.toMatch(BANNED);
  expect(text, `permission denied on ${path}`).not.toMatch(/You don.t have access/i);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(1);
  if (SHOTS && shot) await page.screenshot({ path: `${SHOTS}/${shot}.png`, fullPage: true });
}

test("every page renders for each role without errors or banned wording", async ({ page }) => {
  const errors = watch(page);
  await clean(page, "/", "home");
  await clean(page, "/shop", "shop");
  await page.goto("/signin");
  await expect(page.locator("body")).not.toContainText(BANNED);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/signin.png`, fullPage: true });

  const plan: [string, string[]][] = [
    ["Clara Whitfield", ["/console", "/console/orders", "/console/fulfilment", "/console/returns", "/console/catalogue", "/console/catalogue/HF-1003", "/console/inventory", "/console/inventory?tab=replenish", "/console/inventory?tab=transfers", "/console/inventory?tab=counts", "/console/inventory?tab=orders", "/console/inventory?tab=movements", "/console/customers", "/console/customers/CUS-1001", "/console/campaigns", "/console/intelligence", "/console/reports", "/console/ai", "/console/audit", "/console/settings"]],
    ["Owen Pryce", ["/console/orders", "/console/orders/ORD-30485", "/console/support"]],
    ["Sanjay Patel", ["/console/fulfilment", "/console/returns"]],
    ["Freya Lindqvist", ["/console/intelligence?tab=demand", "/console/intelligence?tab=margin", "/console/intelligence?tab=cohorts", "/console/intelligence?tab=copilot"]],
    ["Leah Morgan", ["/console/support", "/console/returns"]],
    ["Theo Bancroft", ["/console/campaigns?tab=assistant", "/console/campaigns?tab=promotions", "/console/campaigns?tab=segments"]],
    ["Jamie Doyle", ["/pick"]],
  ];
  for (const [who, paths] of plan) {
    await as(page, who);
    for (const p of paths) await clean(page, p, `${who.split(" ")[0].toLowerCase()}${p.replace(/[^\w]+/g, "-")}`);
  }
  await as(page, "Priya Shah");
  for (const p of ["/account", "/account?tab=rewards", "/account?tab=details", "/account?tab=help", "/bag"]) await clean(page, p, `priya${p.replace(/[^\w]+/g, "-")}`);

  // A permission boundary is explained, not a crash
  await as(page, "Leah Morgan");
  await page.goto("/console/campaigns");
  await expect(page.locator("body")).toContainText(/access/i);

  expect(errors.filter((e) => !IGNORE.test(e))).toEqual([]);
});

test("phone layouts don't scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = watch(page);
  await clean(page, "/", "m-home");
  await clean(page, "/shop", "m-shop");
  await as(page, "Jamie Doyle");
  await clean(page, "/pick", "m-pick");
  await as(page, "Priya Shah");
  await clean(page, "/account", "m-account");
  await as(page, "Clara Whitfield");
  for (const p of ["/console", "/console/orders", "/console/inventory", "/console/reports", "/console/intelligence?tab=demand", "/console/campaigns", "/console/settings"]) await clean(page, p, `m${p.replace(/[^\w]+/g, "-")}`);
  expect(errors.filter((e) => !IGNORE.test(e))).toEqual([]);
});

test("search to refunded return through the interface", async ({ page }) => {
  const errors = watch(page);
  const shot = async (n: string) => {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/flow-${n}.png` });
  };

  // Priya asks for a gift and adds two things
  await as(page, "Priya Shah");
  await page.goto("/shop?assistant=1");
  const ask = page.getByRole("textbox", { name: "Ask the Shopping Assistant" });
  await ask.fill("A gift for my sister who loves cooking, under £60");
  await ask.press("Enter");
  await expect(page.locator("[data-rec]").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await shot("assistant");
  await page.locator('[data-rec="HF-1003"]').getByRole("button").click();
  await page.locator('[data-rec="HF-1007"]').getByRole("button").click();

  // Checkout with the offer; a declined card first
  await page.goto("/bag");
  await page.getByRole("textbox", { name: /code/i }).fill("HOSTING15");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("button", { name: "Remove the code" })).toBeVisible();
  await shot("bag");
  await page.goto("/checkout");
  await page.getByText(/ending 0002/).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText(/declined the payment/)).toBeVisible();
  await page.getByText(/ending 4242/).click();
  await shot("checkout");
  await page.getByRole("button", { name: "Place order" }).click();
  await page.waitForURL(/order=ORD-/);
  const ref = new URL(page.url()).searchParams.get("order")!;
  await shot("placed");

  // Owen releases it
  await as(page, "Owen Pryce");
  await page.goto("/console/fulfilment");
  await page.getByRole("checkbox", { name: new RegExp(`Select ${ref}`) }).check();
  await page.getByRole("button", { name: "Release wave" }).click();
  await expect(page.getByText(/Wave .* released/).first()).toBeVisible();

  // Jamie picks, packs and dispatches on a phone
  await page.setViewportSize({ width: 390, height: 844 });
  await as(page, "Jamie Doyle");
  await page.goto("/pick");
  await page.locator(`[data-order="${ref}"]`).click();
  await page.getByRole("button", { name: "Start picking" }).click();
  await shot("pick");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: /^Picked/ }).click();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await shot("pack");
  await page.getByRole("button", { name: "Mark as packed" }).click();
  await page.getByRole("button", { name: "Hand to carrier" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });

  // Owen records the delivery
  await as(page, "Owen Pryce");
  await page.goto(`/console/orders/${ref}`);
  await page.getByRole("combobox", { name: "Carrier update" }).selectOption("Delivered");
  await page.getByRole("button", { name: "Record update" }).click();
  await expect(page.getByText(/Recorded: delivered/)).toBeVisible();
  await shot("order");

  // Priya returns the apron
  await as(page, "Priya Shah");
  await page.goto(`/account?order=${ref}`);
  await page.getByRole("button", { name: "Return something" }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: /Apron/ }).check();
  await shot("return");
  await page.getByRole("button", { name: "Request return" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  // Leah approves; Sanjay receives, inspects and refunds
  const rtn = await page.evaluate((r) => {
    const s = JSON.parse(localStorage.getItem("commerceflow-workspace")!).state;
    const o = s.orders.find((x: { ref: string }) => x.ref === r);
    return s.returns.find((x: { orderId: string }) => x.orderId === o.id).ref as string;
  }, ref);
  await as(page, "Leah Morgan");
  await page.goto(`/console/returns?return=${rtn}`);
  await page.getByRole("button", { name: /^Approve, / }).first().click();
  await expect(page.getByText("Return approved")).toBeVisible();
  await as(page, "Sanjay Patel");
  await page.goto(`/console/returns?return=${rtn}`);
  await page.getByRole("button", { name: "Mark as received" }).first().click();
  await page.goto(`/console/returns?return=${rtn}`);
  await page.getByRole("button", { name: "Issue refund" }).first().click();
  await expect(page.getByText("Refund issued")).toBeVisible();

  // Ben's final-sale platter is refused
  await as(page, "Ben Carter");
  await page.goto("/account?tab=help");
  const help = page.getByRole("textbox", { name: /Ask the Customer Support Agent/ });
  await help.fill("Can I return the serving platter?");
  await help.press("Enter");
  await expect(page.getByText(/final-sale items can only be returned/).first()).toBeVisible({ timeout: 20_000 });

  // Theo drafts a campaign and approves it
  await as(page, "Theo Bancroft");
  await page.goto("/console/campaigns?tab=assistant");
  const brief = page.getByRole("textbox", { name: "Ask the Campaign Assistant" });
  await brief.fill("Hosting season email for home cooks");
  await brief.press("Enter");
  await expect(page.getByRole("button", { name: /Approve/ }).first()).toBeVisible({ timeout: 20_000 });
  await shot("campaign");

  // Leah drafts a reply
  await as(page, "Leah Morgan");
  await page.goto("/console/support");
  await page.getByRole("button", { name: "Draft a reply" }).click();
  await expect(page.getByText(/Drafted from their orders/)).toBeVisible({ timeout: 20_000 });
  await shot("support");

  expect(errors.filter((e) => !IGNORE.test(e))).toEqual([]);
});
