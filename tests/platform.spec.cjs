const { test, expect } = require("@playwright/test");

test("new Thimo365 shell exposes all three roles, agents and BIM workspace", async ({ page }) => {
  test.setTimeout(90000);
  page.on("pageerror", e => console.log("PAGEERROR", e.message));
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  const api = "http://127.0.0.1:8787";
  await page.route("**/api/chat", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({answer:"Thimo testantwoord",proposal:"Testvoorstel",question:null})
  }));
  await page.goto("http://127.0.0.1:4173/?api=" + encodeURIComponent(api), {waitUntil:"domcontentloaded"});
  await expect(page.locator("#mainContent")).toContainText("Van eerste idee tot");
  await expect(page.locator("#roleSelect")).toBeVisible();
  await page.locator("#roleSelect").selectOption("staff");
  await expect(page.locator("#mainContent")).toContainText("Thimo Projectregie");
  await page.locator("#mainContent [data-page=agents]").click();
  await expect(page.locator("#mainContent")).toContainText("AI-agents die samenwerken");
  await expect(page.locator("#mainContent")).toContainText("Thimo Ontwerpadviseur");
  await expect(page.locator("#mainContent")).toContainText("Thimo Partnercoach");
  await page.locator("#mainContent [data-agent=staff]").click();
  await page.locator("#chatInput").fill("Wat is de projectstatus?");
  await page.locator("#chatForm button[type=submit]").click();
  await expect(page.locator("#chatLog")).toContainText("Thimo testantwoord");
  await page.locator("#mainContent [data-page=bim]").click();
  await expect(page.locator("#mainContent")).toContainText("Modelbeheer & BIM");
  await expect(page.locator("#ifcInput")).toHaveAttribute("accept", ".ifc");
  await expect(page.locator("#idsInputBtn")).toBeVisible();
  await page.locator("#roleSelect").selectOption("supplier");
  await expect(page.locator("#mainContent")).toContainText("Leveranciersomgeving");
  await page.locator("#mainContent [data-page=agents]").click();
  await expect(page.locator("#mainContent")).toContainText("Thimo Partnercoach");
  await page.locator("#roleSelect").selectOption("client");
  await expect(page.locator("#mainContent")).toContainText("Klantomgeving");
  await page.locator("#mainContent [data-page=projects]").click();
  await expect(page.locator("#mainContent")).toContainText("Parkzicht");
});
