const { test, expect } = require("@playwright/test");

test("Thimo365 v2: role portals, project workflows and real IFC geometry", async ({ page }) => {
  test.setTimeout(240000);
  page.on("pageerror", e => console.log("PAGEERROR", e.stack || e.message));
  page.on("dialog", d => d.accept());
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  const api = "https://timo-agent.martijn-d1c.workers.dev";
  const data = {
    customers:[{id:"c-parkzicht",name:"PARKZICHT",contact:"Testklant"}],
    projects:[{id:"p-parkzicht",customerId:"c-parkzicht",name:"PARKZICHT",code:"TH-TEST-01",phase:0,status:"Intake",unitCount:12,floorCount:2,moduleId:"m-365",location:"Zwolle",target:"Wonen",planning:"Nog te bepalen",layout:{},proposal:"Testproject"}],
    products:[{id:"m-365",code:"THIMO365",name:"Thimo365",description:"Demo module",version:"1.0",status:"Concept",lengthM:7.2,widthM:3.6}],
    costs:[{id:"cost-1",productId:"m-365",component:"Basisunit",unit:"per unit",cost:51000,sale:63000,status:"Fictieve demo"}],
    tasks:[{id:"task-1",projectId:"p-parkzicht",supplierId:"s-1",supplierName:"Gevelpartner",title:"Gevelmaatvoering controleren",scope:"Controleer de maatvoering van het gevelpakket.",status:"Nog niet gestart",priority:"Normaal",phase:1,due:"2027-01-15"}],
    suppliers:[{id:"s-1",name:"Gevelpartner BV",specialism:"Gevel",contactName:"Testcontact",capacity:"2 lijnen",leadTime:"6 weken",passportStatus:"Ter validatie"}],
    questions:[],decisions:[],documents:[],deliveries:[],requirements:[],changes:[],supplierAgreements:[],
    controls:[],phaseChecks:[],phaseReleases:[],aiHandovers:[],bimModels:[],bimIssues:[],bimRequirements:[],bimChecks:[],
    masterInfo:[],projectEvents:[],audit:[],agentConversations:[],objects:[],objectRevisions:[],deltaReports:[],flexRules:[]
  };
  let activeRole = "staff", pendingObjects = [];
  const cors = {"Access-Control-Allow-Origin":"http://127.0.0.1:4173","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
  const json = (route,status,body) => route.fulfill({status,headers:{...cors,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const clone = x => JSON.parse(JSON.stringify(x));
  await page.route("https://timo-agent.martijn-d1c.workers.dev/**", async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(req.method()==="OPTIONS") return route.fulfill({status:204,headers:cors});
    if(path==="/api/health") return json(route,200,{status:"ok",demo:true,aiReady:true,documentStorage:false,capabilities:{ifcImport:true,ifcRevisionCompare:true,fullSchemaValidation:false,centralDocumentStorage:false}});
    if(path==="/api/access-options") return json(route,200,{projects:[{id:"p-parkzicht",name:"PARKZICHT",code:"TH-TEST-01"}],suppliers:[{id:"s-1",name:"Gevelpartner BV"}]});
    if(path==="/api/auth"){const b=req.postDataJSON();activeRole=b.role;return json(route,200,{token:"test-session-token"})}
    if(path==="/api/state"){
      const d=clone(data);
      if(activeRole==="client"){
        d.projects=d.projects.filter(x=>x.id==="p-parkzicht");d.customers=d.customers.filter(x=>x.id==="c-parkzicht");
        d.costs=[];d.products=d.products.map(({cost,sale,...x})=>x);d.tasks=[];d.suppliers=[];d.audit=[];d.flexRules=[];
        d.questions=d.questions.filter(q=>q.source!=="supplier"&&q.visibility!=="internal");d.decisions=d.decisions.filter(x=>x.visibility==="customer"&&x.status==="Goedgekeurd");
        d.documents=d.documents.filter(x=>x.audience!=="internal"&&["Goedgekeurd","Vrijgegeven"].includes(x.status)&&x.publishedAt);
        d.objects=[];d.objectRevisions=[];d.deltaReports=[];d.bimModels=[];d.bimIssues=[];d.agentConversations=d.agentConversations.filter(x=>x.agentRole==="client");
      } else if(activeRole==="supplier"){
        d.projects=d.projects.filter(p=>d.tasks.some(t=>t.projectId===p.id&&t.supplierId==="s-1"));
        d.tasks=d.tasks.filter(t=>t.supplierId==="s-1");d.suppliers=d.suppliers.filter(s=>s.id==="s-1");d.customers=[];d.costs=[];d.products=d.products.map(({cost,sale,...x})=>x);
        d.decisions=[];d.requirements=[];d.changes=[];d.supplierAgreements=[];d.objects=[];d.objectRevisions=[];d.deltaReports=[];d.flexRules=[];d.audit=[];
        d.questions=d.questions.filter(q=>q.source==="supplier");d.documents=d.documents.filter(x=>["supplier","all"].includes(x.audience)&&["Goedgekeurd","Vrijgegeven"].includes(x.status));
      }
      return json(route,200,{data:d,role:activeRole});
    }
    if(path==="/api/chat") return json(route,200,{answer:"Thimo heeft de projectcontext ontvangen. Dit is een testantwoord.",proposal:"",question:null});
    if(path==="/api/record"){
      const b=req.postDataJSON();data[b.collection]=data[b.collection]||[];
      const i=data[b.collection].findIndex(x=>x.id===b.record.id);
      if(i>=0)data[b.collection][i]=b.record;else data[b.collection].push(b.record);
      return json(route,201,{ok:true,id:b.record.id});
    }
    if(path==="/api/objects")return json(route,200,{objects:data.objects.filter(x=>x.projectId==="p-parkzicht"),revisions:data.objectRevisions});
    if(path==="/api/delta/compare"){
      const b=req.postDataJSON();pendingObjects=b.proposed||[];
      const report={id:"delta-test",projectId:b.projectId,label:b.label,baseRevision:b.baseRevision,proposedRevision:b.proposedRevision,counts:{toegevoegd:pendingObjects.length,gewijzigd:0,verwijderd:0,hoog:0},changes:[],status:"Analyse · menselijke beoordeling vereist",releaseAllowed:false,snapshotId:"snapshot-test"};
      data.deltaReports=[report];data.objectRevisions.push({id:"snapshot-test",projectId:b.projectId,objectId:"__snapshot__",snapshot:{objects:pendingObjects,reportId:"delta-test"}});
      return json(route,201,{report});
    }
    if(path==="/api/delta/accept"){
      data.objects=pendingObjects.map(o=>({...o,id:o.objectId,projectId:"p-parkzicht",revision:1}));
      data.deltaReports[0].status="Geaccepteerd als modelstand";
      return json(route,200,{ok:true,report:data.deltaReports[0],objectCount:data.objects.length});
    }
    return json(route,200,{ok:true});
  });
  await page.goto("http://127.0.0.1:4173/",{waitUntil:"domcontentloaded"});
  await expect(page.locator("#t2-login-form")).toBeVisible();
  await expect(page.locator(".t2-login-card")).toContainText("DEMO-OMGEVING");

  // Staff portal and editable planning
  await page.locator('#t2-login-form select[name="role"]').selectOption("staff");
  await page.locator("#t2-login-form button[type=submit]").click();
  await expect(page.locator(".t2-sidebar")).toContainText("Thimo Team");
  await expect(page.locator("#t2-content")).toContainText("Projectportfolio");
  await page.locator('[data-page="planning"]').click();
  await page.locator('#t2-task-form input[name="title"]').fill("Acceptance · montage voorbereiden");
  await page.locator('#t2-task-form button[type=submit]').click();
  const task=page.locator(".t2-task-card").filter({hasText:"Acceptance · montage voorbereiden"});
  await expect(task).toBeVisible();
  await task.dragTo(page.locator('.t2-lane[data-lane="In uitvoering"]'));
  await expect(page.locator('.t2-lane[data-lane="In uitvoering"]')).toContainText("Acceptance · montage voorbereiden");

  // Delta Engine: the IFC geometry must create actual meshes, not only a canvas.
  await page.locator('[data-page="delta"]').click();
  const response=await fetch("https://raw.githubusercontent.com/opensourceBIM/TestFiles/master/TestData/data/ifc4.ifc");
  expect(response.ok).toBeTruthy();
  const source=Buffer.from(await response.arrayBuffer()).toString("utf8").replace("IFC4RC4","IFC4");
  await page.locator("#t2-ifc-file").setInputFiles({name:"acceptance.ifc",mimeType:"application/octet-stream",buffer:Buffer.from(source)});
  await expect(page.locator("#t2-ifc-status")).toContainText("revisievergelijking gereed",{timeout:120000});
  await expect(page.locator("#t2-ifc-viewer canvas")).toBeVisible({timeout:180000});
  await expect(page.locator(".ifc-viewer-loading")).toContainText("geometrische onderdelen",{timeout:180000});
  await expect(page.locator("#t2-delta-report")).toContainText("menselijke beoordeling vereist");
  await page.locator('[data-action="accept-delta"]').click();
  await expect(page.locator("#t2-delta-report")).toContainText("Geaccepteerd als modelstand");
  await page.locator('[data-page="objects"]').click();
  await expect(page.locator("#t2-content")).toContainText("Objectdatabase");
  await expect(page.locator(".t2-object-row").first()).toBeVisible();

  // Supplier portal, passport and assigned task isolation
  await page.locator('[data-action="logout"]').click();
  await page.locator('#t2-login-form select[name="role"]').selectOption("supplier");
  await page.locator("#t2-login-form button[type=submit]").click();
  await expect(page.locator(".t2-sidebar")).toContainText("Leveranciersportaal");
  await expect(page.locator("#t2-content")).toContainText("Gevelpartner BV");
  await page.locator('[data-page="passport"]').click();
  await page.locator('input[name="manufacturingLimits"]').fill("Panelen tot 3,6 meter");
  await page.locator('input[name="tolerances"]').fill("± 2 mm, te valideren");
  await page.locator('input[name="fileFormats"]').fill("IFC, PDF, CSV");
  await page.locator('#t2-passport-form button[type=submit]').click();
  await expect(page.locator("#t2-content")).toContainText("Leverancier bevestigd");
  await page.locator('[data-page="work"]').click();
  await expect(page.locator("#t2-content")).toContainText("Gevelmaatvoering controleren");

  // Customer portal is separate and does not expose internal costs or suppliers.
  await page.locator('[data-action="logout"]').click();
  await page.locator('#t2-login-form select[name="role"]').selectOption("client");
  await page.locator("#t2-login-form button[type=submit]").click();
  await expect(page.locator(".t2-sidebar")).toContainText("Klantomgeving");
  await expect(page.locator("#t2-content")).toContainText("Welkom bij PARKZICHT");
  await expect(page.locator("#t2-content")).not.toContainText("Gevelpartner BV");
  await page.locator('[data-page="questions"]').click();
  await page.locator('#t2-question-form input[name="title"]').fill("Vraag over de gevel");
  await page.locator('#t2-question-form textarea[name="body"]').fill("Welke informatie is nog nodig?");
  await page.locator('#t2-question-form button[type=submit]').click();
  await expect(page.locator("#t2-content")).toContainText("Vraag over de gevel");
  await page.locator('[data-page="documents"]').click();
  await expect(page.locator("#t2-content")).toContainText("Beveiligde bestandskluis niet geconfigureerd");
});
