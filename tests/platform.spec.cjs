const { test, expect } = require("@playwright/test");

test("new Thimo365 shell exposes all three roles, agents and BIM workspace", async ({ page }) => {
  test.setTimeout(90000);
  page.on("pageerror", e => console.log("PAGEERROR", e.stack||e.message));
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  const api = "http://127.0.0.1:8787";
  const mockData = {
    projects:[{id:"p-parkzicht",customerId:"c-parkzicht",name:"Parkzicht",location:"Zwolle",unitCount:12,floorCount:2,moduleId:"m-365",phase:0,status:"Actief",target:"Wonen",planning:"Nog te bepalen",layout:{},proposal:"Voorlopig voorstel"}],
    projectOptions:[{id:"p-parkzicht",name:"Parkzicht",customerId:"c-parkzicht"},{id:"p-groenehof",name:"De Groene Hof",customerId:"c-groenehof"},{id:"p-haven",name:"Havenkwartier",customerId:"c-haven"}],
    products:[{id:"m-365",code:"THIMO365",name:"Thimo365",category:"Standaardmodule",description:"Demo unit",status:"Concept",lengthM:7.2,widthM:3.6}],
    tasks:[{id:"t-1",projectId:"p-parkzicht",supplierId:"s-1",title:"Controle maatvoering",status:"Nog niet gestart",phase:1,due:"2027-01-15"}],
    suppliers:[{id:"s-1",name:"Demo leverancier",specialism:"Montage"}],
    questions:[],decisions:[],documents:[],costs:[{id:"c-1",productId:"m-365",component:"Basisunit",unit:"per unit",cost:51000,sale:63000}],
    deliveries:[],bimIssues:[],projectEvents:[],agentConversations:[],objects:[],objectRevisions:[],deltaReports:[]
  };
  const cors = {"Access-Control-Allow-Origin":"http://127.0.0.1:4173","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
  const json = (route,status,body) => route.fulfill({status,headers:{...cors,"Content-Type":"application/json"},body:JSON.stringify(body)});
  await page.route("**/api/**", async route => {
    const req=route.request(),path=new URL(req.url()).pathname;
    if(req.method()==="OPTIONS") return route.fulfill({status:204,headers:cors});
    if(path==="/api/auth") return json(route,200,{token:"browser-test-token"});
    if(path==="/api/state") return json(route,200,{data:mockData,role:"staff"});
    if(path==="/api/chat") return json(route,200,{answer:"Thimo testantwoord",proposal:"Testvoorstel",question:null});
    if(path==="/api/record") {
      const body=req.postDataJSON();
      if(body?.collection && body?.record) {
        mockData[body.collection]=mockData[body.collection]||[];
        const ix=mockData[body.collection].findIndex(x=>x.id===body.record.id);
        if(ix>=0) mockData[body.collection][ix]=body.record; else mockData[body.collection].push(body.record);
      }
      return json(route,201,{ok:true});
    }
    if(path==="/api/delta/compare"&&req.method()==="POST") {
      const body=req.postDataJSON();
      mockData.objects=(body.proposed||[]).map(o=>({...o,projectId:body.projectId}));
      const report={id:"delta-test",projectId:body.projectId,counts:{toegevoegd:body.proposed?.length||0,gewijzigd:0,verwijderd:0,hoog:0},changes:[],status:"Analyse · menselijke beoordeling vereist",releaseAllowed:false};
      mockData.deltaReports=[report];
      return json(route,201,{report});
    }
    if(path==="/api/objects") return json(route,200,{objects:mockData.objects||[],revisions:mockData.objectRevisions||[]});
    return json(route,200,{ok:true,report:{counts:{},changes:[],releaseAllowed:false}});
  });
  await page.goto("http://127.0.0.1:4173/?api=" + encodeURIComponent(api), {waitUntil:"domcontentloaded"});
  await expect(page.locator("#mainContent")).toContainText("Van eerste idee tot");
  await expect(page.locator("#roleSelect")).toBeVisible();
  await expect(page.locator("#projectSelect option")).toHaveCount(3);
  await page.locator("#roleSelect").selectOption("staff");
  await expect(page.locator("#mainContent")).toContainText("Thimo Projectregie");
  await page.locator(".nav [data-page=settings]").click();
  await expect(page.locator("#mainContent")).toContainText("Projectgegevens");
  await page.locator("#pLocation").fill("Testlocatie Zwolle");
  await page.locator("#projectForm button[type=submit]").click();
  await expect(page.locator("#toast")).toContainText("Projectgegevens opgeslagen");
  await page.locator(".nav [data-page=activity]").click();
  await expect(page.locator("#mainContent")).toContainText("Projectactiviteit");
  await page.locator(".nav [data-page=questions]").click();
  await page.locator("#qTitle").fill("Acceptance test vraag");
  await page.locator("#qBody").fill("Kan de planning worden bevestigd?");
  await page.locator("#questionForm button[type=submit]").click();
  await expect(page.locator("#mainContent")).toContainText("Acceptance test vraag");
  await page.locator(".nav [data-page=products]").click();
  await expect(page.locator("#mainContent")).toContainText("Producten & kostprijzen");
  await page.locator(".nav [data-page=documents]").click();
  await page.locator("#documentFile").setInputFiles({name:"projectnota.txt",mimeType:"text/plain",buffer:Buffer.from("Testdocument")});
  await page.locator("#documentForm button[type=submit]").click();
  await expect(page.locator("#mainContent")).toContainText("projectnota.txt");
  await page.locator(".nav [data-page=design]").click();
  await page.locator("#terrainW").fill("100");
  await page.locator("#terrainD").fill("50");
  await page.locator("#applyTerrain").click();
  await expect(page.locator("#unitGroup")).toBeVisible();
  await page.locator("#groupRotation").evaluate(el=>{el.value="90";el.dispatchEvent(new Event("input",{bubbles:true}))});
  await page.locator("#saveLayout").click();
  await expect(page.locator("#toast")).toContainText("Terreinopstelling opgeslagen");
  await page.locator(".nav [data-page=agents]").click();
  await expect(page.locator("#mainContent")).toContainText("AI-agents die samenwerken");
  await expect(page.locator("#mainContent")).toContainText("Thimo Ontwerpadviseur");
  await expect(page.locator("#mainContent")).toContainText("Thimo Partnercoach");
  await page.locator("#mainContent [data-agent=staff]").click();
  await page.locator("#chatInput").fill("Wat is de projectstatus?");
  await page.locator("#chatForm button[type=submit]").click();
  await expect(page.locator("#chatLog")).toContainText("Thimo testantwoord");
  await page.locator(".nav [data-page=planning]").click();
  await expect(page.locator("#mainContent")).toContainText("Planning & taken");
  await page.locator("#newTaskBtn").click();
  await page.locator("#newTaskTitle").fill("Acceptance · controle montage");
  await page.locator("#newTaskOwner").fill("Projectregie");
  await page.locator("#saveNewTask").click();
  const taskCard=page.locator("[data-task-card]").filter({hasText:"Acceptance · controle montage"});
  await expect(taskCard).toBeVisible();
  await taskCard.dragTo(page.locator("[data-status-lane='In uitvoering']"));
  await expect(page.locator("[data-status-lane='In uitvoering'] [data-task-card]").filter({hasText:"Acceptance · controle montage"})).toBeVisible();
  await page.locator(".nav [data-page=bim]").click();
  await expect(page.locator("#mainContent")).toContainText("Van IFC-model naar gecontroleerde ketenregie.");
  await expect(page.locator("#ifcInput")).toHaveAttribute("accept", ".ifc");
  await expect(page.locator("#idsInputBtn")).toBeVisible();
  await expect(page.locator("#bcfInputBtn")).toBeVisible();
  await expect(page.locator("#bcfExportBtn")).toBeVisible();
  const ifcResponse=await fetch("https://raw.githubusercontent.com/opensourceBIM/TestFiles/master/TestData/data/ifc4.ifc");
  expect(ifcResponse.ok).toBeTruthy();
  const ifcText=Buffer.from(await ifcResponse.arrayBuffer()).toString("utf8").replace("IFC4RC4","IFC4");
  const ifcBuffer=Buffer.from(ifcText,"utf8");
  await page.locator("#ifcInput").setInputFiles({name:"sample.ifc",mimeType:"application/octet-stream",buffer:ifcBuffer});
  await expect(page.locator("#ifcStatus")).toContainText("IFC-data ingelezen",{timeout:90000});
  await expect(page.locator("#ifcObjects .ifc-object").first()).toBeVisible();
  await expect(page.locator("#viewerCount")).toContainText("3D-viewer gereed",{timeout:180000});
  await expect(page.locator("#ifcViewer canvas")).toBeVisible();
  await expect(page.locator("#objectRegistryStats")).toContainText("objecten geregistreerd");
  await page.locator("#ifcRevisionInput").setInputFiles({name:"sample-revision.ifc",mimeType:"application/octet-stream",buffer:ifcBuffer});
  await expect(page.locator("#deltaStatus")).toContainText("Vergelijking gereed",{timeout:90000});
  await expect(page.locator("#deltaReport")).toContainText("wijzigingen met hoge prioriteit");
  await expect(page.locator("#supplierPassportForm")).toBeVisible();
  await expect(page.locator("#compilePackageBtn")).toBeVisible();
  await expect(page.locator("#mainContent")).toContainText("Van pilot naar ketenregie");
  await expect(page.locator("#mainContent")).toContainText("Zelfstandige producenten, één regielaag");
  await expect(page.locator("#mainContent")).toContainText("≥70%");
  await page.locator("#roleSelect").selectOption("supplier");
  await expect(page.locator("#mainContent")).toContainText("Leveranciersomgeving");
  await page.locator(".nav [data-page=partners]").click();
  await expect(page.locator("#supplierProfile")).toBeVisible();
  await page.locator("#sContact").fill("Demo contact");
  await page.locator("#sManufacturingLimits").fill("Gevelpanelen tot 3,6 meter");
  await page.locator("#sTolerances").fill("± 2 mm, te valideren");
  await page.locator("#sFileFormats").fill("IFC, PDF, CSV");
  await page.locator("#sSustainability").fill("EPD beschikbaar");
  await page.locator("#sPassportConfirm").check();
  await page.locator("#supplierProfile button[type=submit]").click();
  await expect(page.locator("#toast")).toContainText("leveranciersprofiel is bijgewerkt");
  await expect(page.locator("#mainContent")).toContainText("Leverancier bevestigd");
  await page.locator(".nav [data-page=agents]").click();
  await expect(page.locator("#mainContent")).toContainText("Thimo Partnercoach");
  await page.locator("#roleSelect").selectOption("client");
  await expect(page.locator("#mainContent")).toContainText("Klantomgeving");
  await page.locator(".nav [data-page=projects]").click();
  await expect(page.locator("#mainContent")).toContainText("Parkzicht");
});
