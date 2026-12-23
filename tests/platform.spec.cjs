const { test, expect } = require("@playwright/test");

test("Thimo365 v2 uses the real Worker for all three portals and renders IFC meshes", async ({ page }) => {
  test.setTimeout(300000);
  page.on("pageerror", e => console.log("PAGEERROR", e.stack || e.message));
  page.on("console", msg => console.log("BROWSER_CONSOLE",msg.type(),msg.text()));
  page.on("response", async r => { if(r.url().includes("/api/")&&r.status()>=400)console.log("API_RESPONSE_ERROR",r.status(),r.url(),(await r.text()).slice(0,1200)); });
  page.on("dialog", d => d.accept());
  let demoDatabaseHeaderSeen=false;
  page.on("request", req => { if(req.url().endsWith("/api/auth")&&req.headers()["x-thimo-database"]==="demo")demoDatabaseHeaderSeen=true; });
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  const api="http://127.0.0.1:8787";
  await page.goto("http://127.0.0.1:4173/?api="+encodeURIComponent(api),{waitUntil:"domcontentloaded"});
  await expect(page.locator("#t2-login-form")).toBeVisible();
  await expect(page.locator(".t2-login-card")).toContainText("DEMO-OMGEVING");

  // Staff: portfolio, planning, Flex Engine and object/revision management.
  await page.locator('#t2-login-form select[name="role"]').selectOption("staff");
  await page.locator("#t2-login-form button[type=submit]").click();
  await expect(page.locator(".t2-sidebar")).toContainText("Thimo Team");
  expect(demoDatabaseHeaderSeen).toBeTruthy();
  await expect(page.locator("#t2-content")).toContainText("Alle projecten");
  await page.locator("#t2-project-select").selectOption("p-parkzicht");
  await page.locator('[data-page="planning"]').click();
  await page.locator('#t2-task-form input[name="title"]').fill("Acceptance · montage voorbereiden");
  await page.locator('#t2-task-form button[type=submit]').click();
  await page.waitForTimeout(500);
  console.log("TASK_CREATE_TOAST",await page.locator("#t2-toast").textContent());
  const task=page.locator(".t2-task-card").filter({hasText:"Acceptance · montage voorbereiden"});
  await expect(task).toBeVisible();
  await expect(task).toHaveAttribute("draggable","true");
  console.log("TASK_SOURCE_BOX",await task.boundingBox(),await task.innerText(),await page.locator(".t2-task-card").evaluateAll(els=>els.map(el=>({id:el.dataset.task,title:el.querySelector("b")?.textContent,box:(()=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()}))));
  await task.dragTo(page.locator('.t2-lane[data-lane="In uitvoering"]'),{sourcePosition:{x:100,y:140}});
  await expect(page.locator("#t2-toast")).toContainText("Planning bijgewerkt.");
  await expect(page.locator('.t2-lane[data-lane="In uitvoering"]')).toContainText("Acceptance · montage voorbereiden");
  await page.locator('[data-page="cockpit"]').click();
  await page.locator('[data-page="planning"]').click();
  await expect(page.locator('.t2-lane[data-lane="In uitvoering"]')).toContainText("Acceptance · montage voorbereiden");
  await page.locator('[data-page="flex"]').click();
  await expect(page.locator("#t2-content")).toContainText("Flex Engine");
  await page.locator('[data-action="save-flex"]').click();
  await expect(page.locator("#t2-content")).toContainText("Beslisvensters opslaan");
  await page.locator('[data-page="products"]').click();
  await page.locator('form[data-cost-form="cost-2"] input[name="cost"]').fill("52000");
  await page.locator('form[data-cost-form="cost-2"] button[data-action="save-cost"]').click();
  await expect(page.locator('form[data-cost-form="cost-2"] input[name="cost"]')).toHaveValue("52000");
  await page.locator('[data-page="agents"]').click();
  await expect(page.locator(".t2-agent-menu button")).toHaveCount(6);
  await page.locator('[data-page="knowledge"]').click();
  await page.locator('#t2-master-form input[name="title"]').fill("Test kennisitem v2");
  await page.locator('#t2-master-form textarea[name="value"]').fill("Centrale broninformatie voor acceptatietest.");
  await page.locator('#t2-master-form button[type=submit]').click();
  await expect(page.locator("#t2-content")).toContainText("Test kennisitem v2");

  // Real IFC sample: test actual geometry generation, not merely a placeholder canvas.
  await page.locator('[data-page="delta"]').click();
  const response=await fetch("https://raw.githubusercontent.com/opensourceBIM/TestFiles/master/TestData/data/ifc4.ifc");
  expect(response.ok).toBeTruthy();
  const source=Buffer.from(await response.arrayBuffer()).toString("utf8").replace("IFC4RC4","IFC4");
  await page.locator("#t2-ifc-file").setInputFiles({name:"acceptance.ifc",mimeType:"application/octet-stream",buffer:Buffer.from(source)});
  await expect(page.locator("#t2-ifc-status")).toContainText("revisievergelijking gereed",{timeout:180000});
  await expect(page.locator("#t2-ifc-viewer canvas")).toBeVisible({timeout:180000});
  await expect(page.locator(".ifc-viewer-loading")).toHaveText(/[1-9][0-9]* geometrische onderdelen/,{timeout:180000});
  await expect(page.locator("#t2-delta-report")).toContainText("menselijke beoordeling vereist");
  const idsXml='<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Acceptance IDS</title></info><specifications><specification name="Wall name"><applicability><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Test wall</simpleValue></value></attribute></requirements></specification></specifications></ids>';
  await page.locator("#t2-ids-file").setInputFiles({name:"acceptance.ids",mimeType:"application/xml",buffer:Buffer.from(idsXml)});
  await expect(page.locator("#t2-ids-status")).toContainText("Acceptance IDS");
  await page.locator('[data-action="validate-ids"]').click();
  await expect(page.locator("#t2-content")).toContainText("IDS-regels");

  // BCF 2.1 round-trip: preserve a topic linked to multiple IFC components.
  const bcfBase64=await page.evaluate(async()=>{
    const mod=await import("https://esm.sh/jszip@3.10.1"),JSZip=mod.default||mod,zip=new JSZip();
    const topic="12345678-1234-4234-8234-123456789abc",view="22345678-1234-4234-8234-123456789abc";
    const g1="0123456789ABCDEFGHIJKL",g2="1123456789ABCDEFGHIJKL";
    zip.file("bcf.version",'<?xml version="1.0"?><Version VersionId="2.1"/>');
    zip.file("project.bcfp",'<?xml version="1.0"?><ProjectExtension/>');
    zip.file(topic+"/markup.bcf",'<?xml version="1.0"?><Markup><Header/><Topic Guid="'+topic+'" TopicType="Issue" TopicStatus="Open"><Title>BCF multi-object acceptance</Title><Description>Round-trip test</Description></Topic><Viewpoints><ViewPoint Guid="'+view+'">viewpoint.bcfv</ViewPoint></Viewpoints></Markup>');
    zip.file(topic+"/viewpoint.bcfv",'<?xml version="1.0"?><VisualizationInfo Guid="'+view+'"><Components><Selection><Component IfcGuid="'+g1+'"/><Component IfcGuid="'+g2+'"/></Selection></Components></VisualizationInfo>');
    return zip.generateAsync({type:"base64"});
  });
  await page.locator("#t2-bcf-file").setInputFiles({name:"acceptance.bcf",mimeType:"application/zip",buffer:Buffer.from(bcfBase64,"base64")});
  await expect(page.locator("#t2-content")).toContainText("BCF multi-object acceptance");
  const [bcfDownload]=await Promise.all([page.waitForEvent("download"),page.locator('[data-action="export-bcf"]').click()]);
  const bcfStream=await bcfDownload.createReadStream(),bcfChunks=[];
  for await (const chunk of bcfStream) bcfChunks.push(chunk);
  const exportedBcf=Buffer.concat(bcfChunks).toString("base64");
  const exportedMarkup=await page.evaluate(async base64=>{
    const mod=await import("https://esm.sh/jszip@3.10.1"),JSZip=mod.default||mod,zip=await JSZip.loadAsync(base64,{base64:true});
    const path=Object.keys(zip.files).find(p=>p.toLowerCase().endsWith("/viewpoint.bcfv"));
    return path?zip.file(path).async("text"):"";
  },exportedBcf);
  expect(exportedMarkup).toContain('IfcGuid="0123456789ABCDEFGHIJKL"');
  expect(exportedMarkup).toContain('IfcGuid="1123456789ABCDEFGHIJKL"');

  await page.locator('[data-action="accept-delta"]').click();
  await expect(page.locator("#t2-delta-report")).toContainText("Geaccepteerd als modelstand");
  await page.locator('[data-page="objects"]').click();
  await expect(page.locator("#t2-content")).toContainText("Objectdatabase");
  await expect(page.locator(".t2-object-row").first()).toBeVisible();
  await page.locator('[data-page="relationships"]').click();
  await expect(page.locator("#t2-content")).toContainText("Ketenrelaties");
  await page.locator('#t2-relationship-form select[name="sourceObjectId"]').selectOption({index:0});
  await page.locator('#t2-relationship-form select[name="targetObjectId"]').selectOption("");
  await page.locator('#t2-relationship-form select[name="supplierId"]').selectOption("s-1");
  await page.locator('#t2-relationship-form input[name="impactScope"]').fill("Maakbaarheid en capaciteit");
  await page.locator('#t2-relationship-form button[type=submit]').click();
  await expect(page.locator("#t2-content")).toContainText("Demo leverancier constructie");

  // Supplier: only its own assignments and its own technical passport.
  await page.locator('[data-action="logout"]').click();
  await page.locator('#t2-login-form select[name="role"]').selectOption("supplier");
  await page.locator("#t2-login-form button[type=submit]").click();
  await expect(page.locator(".t2-sidebar")).toContainText("Leveranciersportaal");
  await expect(page.locator("#t2-content")).toContainText("Demo leverancier constructie");
  await page.locator('[data-page="passport"]').click();
  await page.locator('input[name="manufacturingLimits"]').fill("Panelen tot 3,6 meter");
  await page.locator('input[name="tolerances"]').fill("± 2 mm, te valideren");
  await page.locator('input[name="fileFormats"]').fill("IFC, PDF, CSV");
  await page.locator('#t2-passport-form button[type=submit]').click();
  await expect(page.locator("#t2-content")).toContainText("Leverancier bevestigd");
  await page.locator('[data-page="work"]').click();
  await expect(page.locator("#t2-content")).toContainText("Eerste maakbaarheidstoets");

  // Client: separate customer view, no supplier data or internal cost data.
  await page.locator('[data-action="logout"]').click();
  await page.locator('#t2-login-form select[name="role"]').selectOption("client");
  await page.locator("#t2-login-form button[type=submit]").click();
  await expect(page.locator(".t2-sidebar")).toContainText("Klantomgeving");
  await expect(page.locator("#t2-content")).toContainText("Welkom bij PARKZICHT");
  await expect(page.locator("#t2-content")).not.toContainText("Demo leverancier constructie");
  await expect(page.locator("#t2-content")).not.toContainText("52000");
  await page.locator('[data-page="design"]').click();
  await expect(page.locator("#t2-site-stage")).toBeVisible();
  await expect(page.locator(".t2-floor-tabs button")).toHaveCount(3);
  await page.locator('.t2-floor-tabs button[data-floor="1"]').click();
  await expect(page.locator("#t2-unit-group .t2-site-unit")).toHaveCount(8);
  await page.locator('[data-action="save-layout"]').click();
  await expect(page.locator("#t2-toast")).toContainText("Terreinopstelling opgeslagen");
  await page.locator('[data-page="logistics"]').click();
  await page.locator('input[name="projectAddress"]').fill("Teststraat 1, Zwolle");
  await page.locator('input[name="deliveryWindow"]').fill("Q2 2027");
  await page.locator('#t2-logistics-form button[type=submit]').click();
  await expect(page.locator("#t2-toast")).toContainText("Logistieke uitgangspunten opgeslagen");
  await page.locator('[data-page="proposal"]').click();
  await expect(page.locator("#t2-content")).toContainText("Voorlopig klantvoorstel");
  await page.locator('[data-page="agent"]').click();
  await expect(page.locator("#t2-content")).toContainText("Thimo Ontwerpadviseur");
  await expect(page.locator(".t2-agent-menu button")).toHaveCount(1);
  await page.locator('[data-page="questions"]').click();
  await page.locator('#t2-question-form input[name="title"]').fill("Vraag over de gevel");
  await page.locator('#t2-question-form textarea[name="body"]').fill("Welke informatie is nog nodig?");
  await page.locator('#t2-question-form button[type=submit]').click();
  await expect(page.locator("#t2-content")).toContainText("Vraag over de gevel");
  await page.locator('[data-page="documents"]').click();
  await expect(page.locator("#t2-content")).toContainText("Beveiligde bestandskluis niet geconfigureerd");
});
