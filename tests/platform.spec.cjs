const { test, expect } = require("@playwright/test");

test("customer, staff and supplier share one project and terrain editor works", async ({ page }) => {
  test.setTimeout(180000);
  page.on("console", msg => console.log("BROWSER", msg.type(), msg.text()));
  page.on("pageerror", err => console.log("PAGEERROR", err.message));
  page.on("requestfailed", req => console.log("REQUESTFAILED", req.url(), req.failure()?.errorText));
  const api = "http://127.0.0.1:8787";
  // Simulate an older browser save that has projects/products but lacks newer collections such as tasks.
  await page.addInitScript(() => localStorage.setItem("thimo365-next", JSON.stringify({projects:[{id:"p1",name:"Legacy Parkzicht",city:"Zwolle",units:12}],products:[{id:"m1",name:"Legacy unit"}],selectedProject:"p1"})));
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  await page.goto("http://127.0.0.1:4173/?api=" + encodeURIComponent(api), { waitUntil: "domcontentloaded", timeout: 30000 });
  await expect(page.locator("#main")).toContainText("Uw project, helder in beeld", { timeout: 30000 });
  console.log("CHECKPOINT client loaded");
  // init() renders the client shell before the asynchronous /api/auth and /api/state handshake completes.
  // Wait for the central session before testing chat; otherwise bindChat correctly rejects the request.
  await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem("thimo365-next") || "{}").remoteStatus === "connected"; } catch { return false; } }, null, { timeout: 30000 });
  await expect(page.locator("#main")).toContainText("Uw bericht aan Thimo");
  await page.route("**/api/chat", route => { const body=route.request().postDataJSON(); const result=body?.mode==="supplier"?{answer:"Thimo testantwoord",question:{title:"Partnercoach testvraag",body:"Graag technische datasheet en revisie bevestigen.",blocking:false}}:{answer:"Thimo testantwoord",proposal:"Testvoorstel voor Parkzicht"}; return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(result)}); });
  await page.locator("#chatInput").fill("Kan er een extra entree komen?");
  await page.locator("#chatInput").press("Enter");
  await expect(page.locator("#chatLog")).toContainText("Thimo testantwoord");
  await expect(page.locator("#proposalText")).toContainText("Testvoorstel voor Parkzicht");
  await expect(page.locator("#main")).toContainText("Afstemming met Thimo bijgewerkt", {timeout:15000});
  await expect(page.locator("#contextSelect option")).toHaveCount(3);

  // The client chooses a project and changes the authoritative unit/floor brief.
  await page.locator("#clientBriefForm input[name=units]").fill("24");
  await page.locator("#clientBriefForm input[name=floors]").fill("3");
  await page.locator("#clientBriefForm button[type=submit]").click();
  await expect(page.locator("#clientBriefForm input[name=units]")).toHaveValue("24");
  await page.waitForTimeout(1200);
  await expect(page.locator("#clientBriefForm input[name=floors]")).toHaveValue("3");

  // Staff sees the same project and can edit its product cost components.
  await page.locator("#roleSelect").selectOption("staff");
  await expect(page.locator("#main")).toContainText("Goedemiddag, projectteam", {timeout:30000});
  console.log("CHECKPOINT staff loaded");
  await expect(page.locator("#staffChatForm")).toBeVisible();
  await page.locator("#staffChatInput").fill("Wat zijn de belangrijkste blokkades in dit project?");
  await page.locator("#staffChatInput").press("Enter");
  await expect(page.locator("#staffChatLog")).toContainText("Thimo testantwoord");
  await expect(page.locator("#staffChatLog")).toContainText("Voorgesteld actieplan (ter beoordeling):");
  await expect(page.locator("#staffChatLog")).toContainText("Testvoorstel voor Parkzicht");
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
  await page.locator("#modal select[name=projectId]").selectOption("p-parkzicht");
  await page.locator("#modal select[name=phase]").selectOption("5");
  await page.locator("#modal input[name=owner]").fill("Projectregie");
  await page.locator("#modal input[name=due]").fill("2026-12-15");
  await page.locator("#modal select[name=priority]").selectOption("Hoog");
  await page.locator("#modal select[name=status]").selectOption("Nog niet gestart");
  await page.locator("#modal select[name=supplierId]").selectOption("s-1");
  const dependencyId=await page.evaluate(()=>{const d=JSON.parse(localStorage.getItem("thimo365-next"));return d.tasks.find(t=>t.projectId==="p-parkzicht"&&t.status!=="Afgerond")?.id||""});
  if(dependencyId) await page.locator("#modal select[name=dependsOn]").selectOption(dependencyId);
  await page.locator("#modalSave").click();
  await expect(page.locator("#modal")).not.toBeVisible();
  const dependentTaskId=await page.evaluate(()=>JSON.parse(localStorage.getItem("thimo365-next")).tasks.find(t=>t.title==="Browser test · montagecontrole")?.id);
  await page.waitForTimeout(1000);

  // The staff planning page must be a real visual workspace, not the former static table.
  await expect(page.locator("#main")).toContainText("Zesweekse tijdlijn");
  await expect(page.locator("#timeline-task-heading")).toHaveCount(0);
  await expect(page.locator("[data-timeline-task]").first()).toBeVisible();
  const taskId = await page.locator("[data-timeline-task]").first().getAttribute("data-timeline-task");
  const taskBar = page.locator('[data-timeline-task="' + taskId + '"]');
  const barBox = await taskBar.boundingBox();
  const dueBefore = await page.locator('[data-timeline-track="' + taskId + '"]').evaluate(el => el.closest(".timeline-row").innerText);
  await page.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(barBox.x + barBox.width / 2 + 70, barBox.y + barBox.height / 2, {steps:8});
  await page.mouse.up();
  await expect(page.locator("#saveAllTasks")).toBeEnabled();
  await page.locator("#saveAllTasks").click();
  await expect(page.locator("#saveAllTasks")).toBeDisabled();

  // Owner, deadline and priority are directly editable from the card and saved together.
  await page.locator('[data-task-view="board"]').click();
  const taskCard = page.locator('[data-task-card="' + taskId + '"]');
  const dependentCard=page.locator('[data-task-card="' + dependentTaskId + '"]');
  const completionField=dependentCard.locator('[data-task-field="status"]');
  const beforeCompletion=await completionField.inputValue();
  await completionField.selectOption("Afgerond");
  if(dependencyId) await expect(completionField).toHaveValue(beforeCompletion);
  await taskCard.locator('[data-task-field="owner"]').fill("Planningsteam test");
  await taskCard.locator('[data-task-field="owner"]').dispatchEvent("change");
  await taskCard.locator('[data-task-field="priority"]').selectOption("Kritiek");
  await expect(page.locator("#saveAllTasks")).toBeEnabled();
  await page.locator("#saveAllTasks").click();
  await expect(page.locator("#saveAllTasks")).toBeDisabled();

  // The list remains available as a secondary editing view.
  await page.locator('[data-task-view="list"]').click();
  await expect(page.locator(".task-list")).toBeVisible();
  await expect(page.locator('.task-list [data-task-field="owner"]').first()).toBeVisible();

  await page.waitForTimeout(2000);

  await page.locator("#roleSelect").selectOption("supplier");
  await expect(page.locator("#main")).toContainText("Uw projectwerkplek", {timeout:30000});
  console.log("CHECKPOINT supplier loaded");
  await page.locator("#nav [data-page=tasks]").click();
  console.log("CHECKPOINT supplier tasks page");
  await expect(page.locator("#main")).toContainText("Browser test · montagecontrole", { timeout: 10000 });
  console.log("CHECKPOINT supplier task visible");
  await page.locator("#nav [data-page=deliveries]").click();
  await page.locator("#main [data-action=new-delivery]").click();
  await page.locator("#modal input[name=item]").fill("Browser test · levering gevelpanelen");
  await page.locator("#modalSave").click();
  await expect(page.locator("#modal")).not.toBeVisible();
  await expect(page.locator("#main")).toContainText("Browser test · levering gevelpanelen");
  await page.locator("#nav [data-page=home]").click();
  console.log("CHECKPOINT supplier home returned");
  await expect(page.locator("#supplierChatForm")).toBeVisible();
  await expect(page.locator("#supplierChatLog")).toContainText("Welkom bij Thimo Partnercoach");
  await expect(page.locator("#supplierProfileForm")).toBeVisible();
  await page.locator("#supplierProfileForm input[name=contactName]").fill("Partneracceptatie test");
  await page.locator("#supplierProfileForm").locator("button[type=submit]").click();
  console.log("CHECKPOINT supplier profile submitted");
  await page.locator("#supplierChatInput").fill("Welke stukken moet ik aanleveren?");
  await page.locator("#supplierChatInput").press("Enter");
  await expect(page.locator("#supplierChatLog")).toContainText("Thimo testantwoord");
  console.log("CHECKPOINT supplier chat answered");
  await page.locator("#nav [data-page=questions]").click();
  await expect(page.locator("#main")).toContainText("Partnercoach testvraag");
  console.log("CHECKPOINT supplier question visible");
  await page.locator("#roleSelect").selectOption("staff");
  await expect(page.locator("#main")).toContainText("Goedemiddag, projectteam", {timeout:30000});
  await page.locator("#nav [data-page=deliveries]").click();
  console.log("CHECKPOINT staff deliveries opened");
  await expect(page.locator("#main")).toContainText("Browser test · levering gevelpanelen");
  await page.locator("#main tr").filter({hasText:"Browser test · levering gevelpanelen"}).locator("[data-delivery]").click();
  await page.locator("#modal select[name=status]").selectOption("Ontvangen");
  await page.locator("#modalSave").click();
  console.log("CHECKPOINT delivery status submitted");
  await expect(page.locator("#toast")).toContainText("centraal opgeslagen");
  await page.locator("#nav [data-page=home]").click();
  await expect(page.locator("#staffChatLog")).toContainText("Thimo testantwoord");
  await page.locator("#nav [data-page=delta]").click();
  console.log("CHECKPOINT delta page opened");
  await page.locator("#main [data-action=run-delta]").click();
  await expect(page.locator("#deltaResult")).toContainText("opvolgtaak aangemaakt");
  await page.locator("#nav [data-page=tasks]").click();
  await expect(page.locator("#main")).toContainText("Beoordeel IFC-revisie VO-02");
  await page.locator("#nav [data-page=delta]").click();
  await page.locator("#main [data-action=new-bcf-issue]").click();
  await page.locator("#modal input[name=title]").fill("Browser test · IFC clash");
  await page.locator("#modal input[name=objectId]").fill("2Y4F8$ThimoIFCObject");
  await page.locator("#modal textarea[name=description]").fill("Controleer de aansluiting met de aangrenzende gevel.");
  await page.locator("#modalSave").click();
  await expect(page.locator("#main")).toContainText("Browser test · IFC clash");
  await page.locator("#nav [data-page=tasks]").click();
  await expect(page.locator("#main")).toContainText("Beoordeel BIM-issue: Browser test · IFC clash");
  await page.locator("#nav [data-page=questions]").click();
  await expect(page.locator("#main")).toContainText("Partnercoach testvraag");
  const supplierQuestionCard=page.locator('#main .grid.cols-2 > .card').filter({hasText:"Partnercoach testvraag"});
  await supplierQuestionCard.locator('[data-answer]').fill("De datasheet is ontvangen en wordt door engineering beoordeeld.");
  await supplierQuestionCard.locator('[data-public]').check();
  await supplierQuestionCard.locator('[data-save-answer]').click();
  await expect(page.locator("#toast")).toContainText("Antwoord centraal opgeslagen");
  await page.locator("#roleSelect").selectOption("supplier");
  await expect(page.locator("#main")).toContainText("Uw projectwerkplek", {timeout:30000});
  await expect(page.locator("#supplierChatLog")).toContainText("Thimo testantwoord");
  await page.locator("#nav [data-page=questions]").click();
  await expect(page.locator("#main")).toContainText("De datasheet is ontvangen en wordt door engineering beoordeeld.");
  await page.locator("#nav [data-page=tasks]").click();
  await expect(page.locator("#main")).toContainText("Browser test · montagecontrole", { timeout: 10000 });

  // Customer can open the terrain editor, switch floors and drag a module.
  await page.locator("#roleSelect").selectOption("client");
  await expect(page.locator("#main")).toContainText("Kies uw standaardunit");
  await page.locator("#nav [data-page=logistics]").click();
  await expect(page.locator("#main")).toContainText("Browser test · levering gevelpanelen");
  await page.locator("#nav [data-page=home]").click();
  await page.locator("#nav [data-page=design]").evaluate(el => el.click());
  await expect(page.locator("#terrain svg")).toBeVisible({timeout:30000});
  console.log("CHECKPOINT terrain loaded");
  await expect(page.locator(".floor-tab")).toHaveCount(3);
  // The terrain editor cannot silently change the Step 1 total.
  await page.locator("#main [data-action=add-unit]").click();
  await expect(page.locator("#main h2")).toContainText("24 units");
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
});
