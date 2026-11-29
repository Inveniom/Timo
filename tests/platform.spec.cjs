const { test, expect } = require("@playwright/test");

test("customer, staff and supplier share one project and terrain editor works", async ({ page }) => {
  test.setTimeout(120000);
  page.on("console", msg => console.log("BROWSER", msg.type(), msg.text()));
  page.on("pageerror", err => console.log("PAGEERROR", err.message));
  page.on("requestfailed", req => console.log("REQUESTFAILED", req.url(), req.failure()?.errorText));
  const api = "http://127.0.0.1:8787";
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  await page.goto("http://127.0.0.1:4173/?api=" + encodeURIComponent(api), { waitUntil: "domcontentloaded", timeout: 30000 });
  await expect(page.locator("#main")).toContainText("Uw bericht aan Thimo", { timeout: 30000 });
  await expect(page.locator("#thimoChatPanel")).toBeVisible();
  await expect(page.locator(".workspace-launchpad")).toBeVisible();
  await expect(page.locator(".launch-tile")).toHaveCount(3);
  await expect(page.locator("#chatInput")).toBeVisible();
  console.log("CHECKPOINT client loaded");
  // init() renders the client shell before the asynchronous /api/auth and /api/state handshake completes.
  // Wait for the central session before testing chat; otherwise bindChat correctly rejects the request.
  await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem("thimo365-next") || "{}").remoteStatus === "connected"; } catch { return false; } }, null, { timeout: 30000 });
  await expect(page.locator("#main")).toContainText("Uw bericht aan Thimo");
  await page.route("**/api/chat", route => route.fulfill({status:200, contentType:"application/json", body:JSON.stringify({answer:"Thimo testantwoord", proposal:"Testvoorstel voor Parkzicht"})}));
  await page.locator("#chatInput").fill("Kan er een extra entree komen?");
  await page.locator("#chatInput").press("Enter");
  await expect(page.locator("#chatLog")).toContainText("Thimo testantwoord");
  await expect(page.locator("#proposalText")).toContainText("Testvoorstel voor Parkzicht");
  await expect(page.locator("#contextSelect option")).toHaveCount(3);

  // The client chooses a project and changes the authoritative unit/floor brief.
  await page.locator("#clientBriefForm input[name=units]").fill("24");
  await page.locator("#clientBriefForm input[name=floors]").fill("3");
  await page.locator("#clientBriefForm button[type=submit]").click();
  await expect(page.locator("#clientBriefForm input[name=units]")).toHaveValue("24");
  await page.waitForTimeout(1200);
  await expect(page.locator("#clientBriefForm input[name=floors]")).toHaveValue("3");

  // Project location is editable in logistics and a changed address must move the map.
  await page.route("https://nominatim.openstreetmap.org/search**", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify([{lat:"52.5100",lon:"6.0900",display_name:"Teststraat 42, Zwolle, Nederland",address:{road:"Teststraat",house_number:"42",city:"Zwolle",country_code:"nl"}}])
  }));
  await page.locator("#nav [data-page=logistics]").evaluate(el => el.click());
  await expect(page.locator("#logisticsLocationForm")).toBeVisible();
  await page.locator('#logisticsLocationForm input[name="address"]').fill("Teststraat 42");
  await page.locator('#logisticsLocationForm input[name="city"]').fill("Zwolle");
  await page.locator('#logisticsLocationForm button[type="submit"]').click();
  await expect(page.locator("#main")).toContainText("Teststraat 42");
  await page.locator("#nav [data-page=design]").evaluate(el => el.click());
  await expect(page.locator("#locationMap")).toBeVisible();
  await expect(page.locator("#locationMapStatus")).toContainText("Teststraat 42, Zwolle, Nederland", {timeout:15000});

  // A selected unit can be rotated in 90-degree steps and dragged to a new position.
  const firstUnit = page.locator("#terrain svg [data-unit]").first();
  await firstUnit.click();
  await expect(page.locator("#unitRotation")).toBeVisible();
  await page.locator('[data-action="rotate"]').click();
  await expect(page.locator("#unitRotation")).toHaveValue("90");
  await page.locator('[data-action="rotate-left"]').click();
  await expect(page.locator("#unitRotation")).toHaveValue("0");
  const xBeforeDrag = await page.locator("#unitX").inputValue();
  const selectedBox = await page.locator("#terrain svg [data-unit].selected").boundingBox();
  await page.mouse.move(selectedBox.x + selectedBox.width/2, selectedBox.y + selectedBox.height/2);
  await page.mouse.down();
  await page.mouse.move(selectedBox.x + selectedBox.width/2 + 28, selectedBox.y + selectedBox.height/2 + 18, {steps:5});
  await page.mouse.up();
  await expect.poll(async()=>page.locator("#unitX").inputValue()).not.toBe(xBeforeDrag);
  
  // Only one terrain rotation handle remains; units have no individual white handles.
  const siteBoundary = page.locator("#locationMap .map-site-boundary");
  await expect(siteBoundary).toBeVisible();
  await expect(page.locator("#locationMap .leaflet-marker-icon")).toHaveCount(1);
  const unitCount = await page.locator("#locationMap .map-unit-shape").count();
  await page.locator("#mapRotation").evaluate(el=>{el.value="37";el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))});
  await expect(page.locator("#mapRotationValue")).toContainText("37°");
  await expect(page.locator("#locationMap .map-unit-shape")).toHaveCount(unitCount);
  // Free rotation through the 0–359 degree control rotates the entire site,
  // while all unit shapes remain fixed relative to the terrain.
  const boundaryBeforeRotation = await siteBoundary.getAttribute("d");
  await page.locator("#mapRotation").evaluate(el=>{el.value="62";el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))});
  await expect(page.locator("#mapRotationValue")).toContainText("62°");
  await expect.poll(()=>siteBoundary.getAttribute("d")).not.toBe(boundaryBeforeRotation);
  await expect(page.locator("#locationMap .map-unit-shape")).toHaveCount(unitCount);
  // Staff sees the same project and can edit its product cost components.
  await page.locator("#roleSelect").selectOption("staff");
  await expect(page.locator("#main")).toContainText("Goedemiddag, projectteam", {timeout:30000});
  console.log("CHECKPOINT staff loaded");
  // The Gantt timeline is directly manipulable: moving a bar shifts both dates,
  // resizing its right edge changes the duration and end date.
  await page.locator("#nav [data-page=planning]").click();
  await expect(page.locator("#planningBoard .gantt-bar").first()).toBeVisible();
  let ganttBar = page.locator("#planningBoard .gantt-bar").first();
  const ganttId = await ganttBar.getAttribute("data-gantt-id");
  const originalStart = await ganttBar.getAttribute("data-start");
  const originalEnd = await ganttBar.getAttribute("data-end");
  let ganttBox = await ganttBar.boundingBox();
  await page.mouse.move(ganttBox.x + ganttBox.width/2, ganttBox.y + ganttBox.height/2);
  await page.mouse.down();
  await page.mouse.move(ganttBox.x + ganttBox.width/2 + 90, ganttBox.y + ganttBox.height/2, {steps:8});
  await page.mouse.up();
  ganttBar = page.locator('#planningBoard [data-gantt-id="' + ganttId + '"]');
  await expect.poll(()=>ganttBar.getAttribute("data-start")).not.toBe(originalStart);
  await expect.poll(()=>ganttBar.getAttribute("data-end")).not.toBe(originalEnd);
  const movedEnd = await ganttBar.getAttribute("data-end");
  // Precise duration edits are available in the task detail editor as well.
  await page.locator('#planningBoard [data-edit-task="' + ganttId + '"]').click();
  const dueField = page.locator('#quickTaskForm input[name="due"]');
  const durationField = page.locator('#quickTaskForm input[name="durationDays"]');
  const dueBeforeDurationEdit = await dueField.inputValue();
  await durationField.fill("10");
  await expect(dueField).not.toHaveValue(dueBeforeDurationEdit);
  await page.locator("#modalSave").click();
  ganttBar = page.locator('#planningBoard [data-gantt-id="' + ganttId + '"]');
  await expect.poll(()=>ganttBar.getAttribute("data-end")).not.toBe(movedEnd);
  await expect(page.locator("#planningBoard .gantt-bar").first()).toBeVisible();
  console.log("CHECKPOINT draggable Gantt timeline and editable duration work");
  await expect(page.locator(".launch-tile")).toHaveCount(5);
  await page.locator("#nav [data-page=knowledge]").evaluate(el => el.click());
  await expect(page.locator("#main")).toContainText("Moederinformatie");
  await expect(page.locator("#main")).toContainText("Positionering Thimo365");
  await page.locator("#main [data-master-add]").click();
  await page.locator("#modal input[name=category]").fill("Browser test");
  await page.locator("#modal input[name=title]").fill("Testitem moederinformatie");
  await page.locator("#modal textarea[name=value]").fill("Dit is een controle op toevoegen en bewerken.");
  await page.locator("#modalSave").click();
  await expect(page.locator("#main")).toContainText("Testitem moederinformatie");
  await page.locator('#main [data-master-edit]').last().click();
  await page.locator("#modal textarea[name=value]").fill("Gewijzigde moederinformatie.");
  await page.locator("#modalSave").click();
  await expect(page.locator("#main")).toContainText("Gewijzigde moederinformatie.");
  await page.locator("#nav [data-page=cockpit]").evaluate(el => el.click());
  await expect(page.locator("#main")).toContainText("Projectcockpit");
  await page.locator("#contextSelect").selectOption("p-parkzicht");
  await page.locator("#nav [data-page=products]").evaluate(el => el.click());
  await expect(page.locator("#main")).toContainText("Financiën per unit en onderdeel");
  await expect(page.locator("#main [data-edit-cost]").first()).toBeVisible();
  await page.locator("#main [data-edit-cost]").first().click();
  await page.locator("#modal input[name=cost]").fill("12345");
  await page.locator("#modalSave").click();
  await expect(page.locator("#modal")).not.toBeVisible();
  await page.locator("#main [data-edit-cost]").first().click();
  await expect(page.locator("#modal input[name=cost]")).toHaveValue("12345");
  await page.locator("#modal .modal-close").click();

  // A staff-created task assigned to a supplier appears in that supplier's workspace.
  await page.locator("#nav [data-page=tasks]").evaluate(el => el.click());
  await page.locator("#main [data-action=new-task]").click();
  await page.locator("#modal input[name=title]").fill("Browser test · montagecontrole");
  await page.locator('#modal [data-choice-group="projectId"] [data-choice-value="p-parkzicht"]').click();
  // Phase and notes are intentionally grouped under the collapsed advanced section.
  await page.locator("#quickTaskForm details summary").click();
  await page.locator('#modal [data-choice-group="phase"] [data-choice-value="5"]').click();
  await page.locator("#modal input[name=owner]").fill("Projectregie");
  await page.locator("#modal input[name=due]").fill("2026-12-15");
  await page.locator('#modal [data-choice-group="priority"] [data-choice-value="Hoog"]').click();
  await page.locator('#modal [data-choice-group="status"] [data-choice-value="Nog niet gestart"]').click();
  await page.locator('#modal [data-choice-group="supplierId"] [data-choice-value="s-1"]').click();
  await page.locator("#modalSave").click();
  await expect(page.locator("#modal")).not.toBeVisible();

  // Verify that staff can reopen and edit the task, including its quick-choice controls.
  await page.locator('#main [data-edit-task]').filter({hasText:"Browser test · montagecontrole"}).click();
  await expect(page.locator("#quickTaskForm input[name=title]")).toBeEditable();
  await page.locator("#quickTaskForm input[name=title]").fill("Bewerkbare demo taak");
  await page.locator("#quickTaskForm input[name=owner]").fill("Test projectleider");
  await page.locator('#modal [data-quick-group="priority"] [data-choice-value="Kritiek"]').click();
  await page.locator('#modal [data-quick-group="status"] [data-choice-value="In behandeling"]').click();
  await page.locator("#quickTaskForm details summary").click();
  await page.locator("#quickTaskForm textarea[name=notes]").fill("Aangepaste werkinstructie.");
  await page.locator("#modalSave").click();
  await expect(page.locator("#modal")).not.toBeVisible();
  await expect(page.locator("#main")).toContainText("Bewerkbare demo taak");
  await page.waitForTimeout(3000);

  await page.locator("#roleSelect").selectOption("supplier");
  await expect(page.locator("#main")).toContainText("Uw leverancierswerkplaats", {timeout:30000});
  await expect(page.locator(".launch-tile")).toHaveCount(5);
  await expect(page.locator("#main")).toContainText("Levering aanmelden");
  await expect(page.locator("#main")).toContainText("Technische documentatie");
  await expect(page.locator("#main")).toContainText("Vraagstukken");
  await page.locator("#nav [data-page=supplier-profile]").click();
  await expect(page.locator("#supplierProfileForm")).toBeVisible();
  await page.locator("#supplierProfileForm input[name=contactName]").fill("Test contact");
  await page.locator("#supplierProfileForm button[type=submit]").click();
  await expect(page.locator("#supplierProfileForm")).toBeVisible();
  await expect(page.locator("#supplierProfileForm input[name=contactName]")).toHaveValue("Test contact");
  await page.locator("#nav [data-page=home]").click();
  await expect(page.locator("#supplierChatPanel")).toBeVisible();
  await expect(page.locator("#main")).toContainText("Wat hebben we van u nodig?");
  await expect(page.locator("#main")).toContainText("Certificaten & verklaringen");
  await page.locator("#supplierChatInput").fill("Welke documenten moet ik aanleveren?");
  await page.locator("#supplierChatInput").press("Enter");
  await expect(page.locator("#supplierChatLog")).toContainText("Thimo testantwoord");
  await page.locator("#main [data-supplier-requirement]").first().click();
  await expect(page.locator("#modal")).toBeVisible();
  await expect(page.locator("#modal input[name=title]")).toHaveValue("Aanlevering: Technische datasheet");
  await page.locator("#modalCancel").click();
  console.log("CHECKPOINT supplier loaded with AI Partnercoach and handover checklist");
  // Customer can open the terrain editor, switch floors and drag a module.
  await page.locator("#roleSelect").selectOption("client");
  await expect(page.locator("#main")).toContainText("Kies uw standaardunit");
  await page.locator("#nav [data-page=design]").evaluate(el => el.click());
  await expect(page.locator("#terrain svg")).toBeVisible({timeout:30000});
  console.log("CHECKPOINT terrain loaded");
  await expect(page.locator(".floor-tab")).toHaveCount(3);
  // The terrain editor cannot silently change the Step 1 total.
  await page.locator("#main [data-action=add-unit]").click();
  await expect(page.locator("#main .card:has(#terrain) h2").first()).toContainText("24 units");
  const floorCounts = async () => (await page.locator(".floor-tab").allTextContents()).reduce((sum, label) => sum + Number((label.match(/·\s*(\d+) units/) || [])[1] || 0), 0);
  await expect.poll(floorCounts).toBe(24);
  // Adding a floor reallocates an existing unit instead of creating a 25th unit.
  await page.locator("#main [data-action=add-floor]").click();
  await expect(page.locator(".floor-tab")).toHaveCount(4);
  await expect.poll(floorCounts).toBe(24);
  const unit = page.locator("#terrain [data-unit]").first();
  const before = await unit.getAttribute("transform");
  const rect = await unit.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 45, rect.y + rect.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => unit.getAttribute("transform")).not.toBe(before);
  await page.locator(".floor-tab").nth(1).click();
  await expect(page.locator("#terrain [data-unit]")).toHaveCount(8);

  // The fictitious database is a separate Cloudflare Durable Object SQLite namespace.
  await page.locator("#roleSelect").selectOption("staff");
  await page.locator("#databaseSelect").selectOption("demo");
  await expect.poll(async()=>await page.locator("#projectName").textContent()).toContain("PARKZICHT");
  await expect(page.locator("#databaseSelect")).toHaveValue("demo");
  await page.locator("#nav [data-page=tasks]").click();
  await expect(page.locator("#main")).toContainText("Eerste maakbaarheidstoets");
});
