import {importIfcFile} from "./ifc-import.js";
import {renderIfcViewer} from "./ifc-viewer.js";
import {parseIdsXml,validateIdsProfile} from "./ids-validator.js";
import {importBcfFile,exportBcfFile} from "./bcf-exchange.js";

const API=new URLSearchParams(location.search).get("api")||"https://timo-agent.martijn-d1c.workers.dev";
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=prefix=>(prefix||"r")+"-"+crypto.randomUUID();
const PHASES=["Klantvraag & productkeuze","Ontwerp · VO / DO","Contractvorming","Technisch ontwerp · TO","Productievrijgave","Productie, levering & afsluiting"];
const AGENTS=[
 {id:"ifc",name:"IFC Intelligence",desc:"Modelstructuur, objecten, revisies en modelkwaliteit.",icon:"◈"},
 {id:"chain",name:"Ketenagent",desc:"Leveranciersimpact, raakvlakken en werkpakketten.",icon:"⇄"},
 {id:"quality",name:"Quality Agent",desc:"Eisen, toleranties, afwijkingen en bewijsvoering.",icon:"✓"},
 {id:"planning",name:"Planning Agent",desc:"Beslisdata, capaciteit, afhankelijkheden en levervensters.",icon:"◷"},
 {id:"design",name:"Design Agent",desc:"Maakbare alternatieven en gevolgen voor interfaces.",icon:"⌖"},
 {id:"supplier",name:"Supplier Assistant",desc:"Leveranciersvragen, aanleveringen en terugmeldingen.",icon:"⬡"}
];
const NAV={
 client:[["overview","Overzicht"],["intake","Projectuitgangspunten"],["design","Terrein & units"],["logistics","Logistiek"],["proposal","Voorlopig voorstel"],["questions","Vraagstukken"],["decisions","Besluiten"],["documents","Documenten"],["agent","Thimo adviseur"]],
 staff:[["portfolio","Projectportfolio"],["cockpit","Projectregie"],["design","Terrein & units"],["logistics","Logistiek & transport"],["planning","Planning & taken"],["objects","Objectdatabase"],["relationships","Ketenrelaties"],["delta","Delta Engine"],["suppliers","Leveranciersnetwerk"],["flex","Flex Engine"],["compiler","Thimo Compiler"],["products","Productbibliotheek"],["knowledge","Kennisbank"],["documents","Documentbeheer"],["agents","AI-agenten"],["audit","Audit & historie"]],
 supplier:[["work","Mijn opdrachten"],["passport","Leverancierspaspoort"],["questions","Vragen & afwijkingen"],["deliveries","Leveringen"],["documents","Vrijgegeven informatie"],["agent","Partnercoach"]]
};
const S={role:null,page:"overview",projectId:"",supplierId:"",token:"",health:null,options:{projects:[],suppliers:[]},data:null,chat:[],agent:"chain",ifcFile:null,ifcData:null,viewer:null,ids:null,idsProfile:null,idsReport:null,delta:null,selectedObject:null,layoutDraft:null,notice:"",busy:false};
const PHASE_CODES=["INTAKE","VO","CONTRACT","TO","RELEASE","DELIVERY"];
const DEFAULT_FLEX=[
 ["Hoofdconstructie",["Open","Open","Toets","Toets","Toets","Toets"]],
 ["Gevelmaatvoering",["Open","Open","Open","Toets","Toets","Toets"]],
 ["Sparingen",["Open","Open","Open","Toets","Toets","Toets"]],
 ["Installatieposities",["Open","Open","Open","Open","Toets","Toets"]],
 ["Kleur en afwerking",["Open","Open","Open","Open","Open","Toets"]],
 ["Losse inrichting",["Open","Open","Open","Open","Open","Open"]]
];
async function request(path,method="GET",body){
 const res=await fetch(API+path,{method,headers:{"Content-Type":"application/json",...(S.health?.demo?{"X-Thimo-Database":"demo"}:{}),...(S.token?{Authorization:"Bearer "+S.token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const json=await res.json().catch(()=>({error:"De server gaf geen geldige JSON terug."}));
 if(!res.ok)throw new Error(json.error||("Serverfout "+res.status));
 return json;
}
async function refresh(){const r=await request("/api/state");S.data=r.data;if(S.role==="staff"){const profile=(S.data.bimRequirements||[]).filter(x=>x.projectId===S.projectId&&x.profile).slice(-1)[0];if(profile)S.idsProfile=profile.profile;const check=(S.data.bimChecks||[]).filter(x=>x.projectId===S.projectId).slice(-1)[0];if(check)S.idsReport=check;}return S.data}
async function save(collection,record){await request("/api/record","POST",{collection,record});return record}
function agentIdentity(){return S.role==="staff"?S.agent:S.role==="supplier"?"supplier":"design"}
function restoreAgentConversation(){const id=agentIdentity(),item=(S.data?.agentConversations||[]).find(x=>x.projectId===S.projectId&&x.agentRole===S.role&&x.agentId===id&&(S.role!=="supplier"||x.supplierId===S.supplierId));S.chat=item?.messages||[]}
function currentProject(){return (S.data?.projects||[]).find(p=>p.id===S.projectId)||S.data?.projects?.[0]||null}
function currentSupplier(){return (S.data?.suppliers||[]).find(p=>p.id===S.supplierId)||S.data?.suppliers?.[0]||null}
function projectTasks(){return (S.data?.tasks||[]).filter(t=>t.projectId===S.projectId)}
function phaseName(n){return PHASES[Math.max(0,Math.min(PHASES.length-1,Number(n)||0))]}
function money(v){return v==null||v===""?"—":new Intl.NumberFormat("nl-NL",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(Number(v))}
function date(v){if(!v)return"Niet gepland";const d=new Date(v);return Number.isNaN(+d)?esc(v):d.toLocaleDateString("nl-NL")}
function toast(msg,type="info"){const n=$("#t2-toast");if(!n)return;n.textContent=msg;n.dataset.type=type;n.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>n.classList.remove("show"),4200)}
function panel(title,body,extra=""){return '<section class="t2-panel '+extra+'"><div class="t2-panel-head"><h2>'+title+'</h2></div>'+body+'</section>'}
function metric(label,value,sub=""){return '<article class="t2-metric"><span>'+label+'</span><strong>'+value+'</strong><small>'+sub+'</small></article>'}
function tag(value,kind="neutral"){return '<span class="t2-tag '+kind+'">'+esc(value)+'</span>'}
function field(label,name,value="",type="text",extra=""){return '<label class="t2-field"><span>'+label+'</span><input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>'}
function selectField(label,name,items,value){return '<label class="t2-field"><span>'+label+'</span><select name="'+name+'">'+items.map(x=>'<option value="'+esc(x.value)+'" '+(String(x.value)===String(value)?"selected":"")+'>'+esc(x.label)+'</option>').join("")+'</select></label>'}
function textarea(label,name,value="",rows=3){return '<label class="t2-field"><span>'+label+'</span><textarea name="'+name+'" rows="'+rows+'">'+esc(value)+'</textarea></label>'}
function button(label,action,kind="primary",attrs=""){return '<button class="t2-btn '+kind+'" data-action="'+action+'" '+attrs+'>'+label+'</button>'}
function empty(title,body){return '<div class="t2-empty"><b>'+title+'</b><p>'+body+'</p></div>'}
function login(){
 const h=S.health||{},demo=h.demo===true,projects=S.options.projects||[],suppliers=S.options.suppliers||[];
 return '<main class="t2-login"><div class="t2-login-brand"><div class="t2-mark">t</div><div><b>thimo365</b><small>INTELLIGENT SUPPLY CHAIN PLATFORM</small></div></div><section class="t2-login-card"><div class="t2-eyebrow">ÉÉN KETEN · ÉÉN GECONTROLEERDE PROJECTSTAND</div><h1>De regie over<br>het hele bouwproces.</h1><p>Thimo365 verbindt klant, projectregie, ontwerpers en producenten vanuit één versiegebonden informatieketen.</p>'+tag(demo?"DEMO-OMGEVING":"BEVEILIGDE OMGEVING",demo?"warning":"success")+'<form id="t2-login-form"><label class="t2-field"><span>Ik log in als</span><select name="role"><option value="staff">Thimo Team · projectregie</option><option value="client">Klantomgeving</option><option value="supplier">Leveranciersomgeving</option></select></label><div id="t2-access-fields">'+loginAccessFields("staff",demo,projects,suppliers)+'</div><label class="t2-field"><span>Toegangscode</span><input name="accessCode" type="password" autocomplete="current-password" placeholder="'+(demo?"Niet nodig in de demo":"Vul uw toegangscode in")+'" '+(demo?"disabled":"")+'></label><button class="t2-btn primary wide" type="submit">Veilig aanmelden <span>→</span></button><div id="t2-login-error" class="t2-warning" role="alert" aria-live="polite" hidden></div></form><div class="t2-login-foot">Eén centrale projectdatabase · Rolgebonden toegang · Menselijke vrijgave</div></section><div class="t2-login-bottom">THIMO365 CORE <span>·</span> BIM <span>·</span> SUPPLIER PORTAL <span>·</span> PROJECT INTELLIGENCE</div></main>';
}
function loginAccessFields(role,demo,projects,suppliers){
 if(role==="client")return demo?selectField("Project","projectId",projects.map(p=>({value:p.id,label:p.name+" · "+(p.code||"")})),projects[0]?.id||"p-parkzicht"):field("Project-ID","projectId","","text",'placeholder="Projectcode of project-ID"');
 if(role==="supplier")return demo?selectField("Leveranciersaccount","supplierId",suppliers.map(p=>({value:p.id,label:p.name})),suppliers[0]?.id||"s-1"):field("Leveranciers-ID","supplierId","","text",'placeholder="Uw leveranciers-ID"');
 return demo?'<div class="t2-demo-note">Je betreedt de fictieve testomgeving. De gegevens zijn demonstratiegegevens.</div>':field("Medewerkersaccount","staffId","","text",'placeholder="Medewerkersaccount"');
}
function shell(){
 const roleName={client:"Klantomgeving",staff:"Thimo Team",supplier:"Leveranciersportaal"}[S.role];
 const nav=NAV[S.role]||[];
 const p=currentProject();
 return '<div class="t2-shell"><aside class="t2-sidebar"><div class="t2-brand"><div class="t2-mark">t</div><div><b>thimo365</b><small>SUPPLY CHAIN INTELLIGENCE</small></div></div><div class="t2-side-context"><span class="t2-eyebrow">WERKRUIMTE</span><b>'+roleName+'</b><small>'+(S.health?.demo?"Demo · fictieve gegevens":"Beveiligde sessie")+'</small></div><nav class="t2-nav">'+nav.map(n=>'<button data-page="'+n[0]+'" class="'+(S.page===n[0]?"active":"")+'"><span>'+navIcon(n[0])+'</span>'+n[1]+'</button>').join("")+'</nav><div class="t2-side-bottom"><div class="t2-connection"><i></i><span>Database verbonden</span></div><button data-action="logout" class="t2-logout">↗ Afmelden / omgeving wisselen</button></div></aside><main class="t2-main"><header class="t2-topbar"><div><span class="t2-eyebrow">'+roleName.toUpperCase()+'</span><b>'+(p?esc(p.name):"Projectoverzicht")+'</b></div><div class="t2-top-actions">'+((S.role==="staff"||S.role==="supplier")&&S.data.projects?.length?'<select id="t2-project-select" aria-label="Actief project">'+S.data.projects.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===S.projectId?"selected":"")+'>'+esc(x.name)+'</option>').join("")+'</select>':"")+'<span class="t2-top-status">'+(S.health?.demo?"DEMO":"LIVE")+'</span></div></header><div id="t2-content" class="t2-content"></div></main><div id="t2-toast" class="t2-toast"></div></div>';
}
function navIcon(page){return ({overview:"⌂",intake:"⌖",design:"▧",logistics:"⇢",proposal:"▤",knowledge:"◈",relationships:"⟷",questions:"?",decisions:"✓",documents:"▤",agent:"✦",portfolio:"▦",cockpit:"◫",planning:"◷",objects:"⬡",delta:"⇄",suppliers:"⌘",flex:"◈",compiler:"⇢",products:"▧",agents:"✧",audit:"≋",work:"▤",passport:"◇",deliveries:"⇥"})[page]||"·"}
function pageHeader(kicker,title,sub,actions=""){return '<div class="t2-page-head"><div><div class="t2-eyebrow">'+kicker+'</div><h1>'+title+'</h1><p>'+sub+'</p></div><div class="t2-page-actions">'+actions+'</div></div>'}
function overview(){
 const p=currentProject();if(!p)return pageHeader("PROJECT","Nog geen project","Er is geen project aan deze sessie gekoppeld.")+empty("Geen project beschikbaar","Laat Thimo Team een project aanmaken of koppel uw account aan een project.");
 if(S.role==="client"){
  const qs=(S.data.questions||[]).filter(q=>q.projectId===p.id),docs=(S.data.documents||[]).filter(d=>d.projectId===p.id),events=(S.data.projectEvents||[]).filter(e=>e.projectId===p.id);
  return pageHeader("PROJECTOVERZICHT","Welkom bij "+esc(p.name),"Uw projectinformatie, openstaande punten en besluiten op één plek.",button("Stel een vraag","goto-questions","primary"))+'<div class="t2-hero"><div><span class="t2-eyebrow">UW PROJECT · '+esc(p.code||"THIMO365")+'</span><h2>Van idee naar<br><em>gerealiseerd project.</em></h2><p>Thimo365 houdt uw uitgangspunten, ontwerpkeuzes en projectafspraken bij elkaar. U ziet steeds welke informatie is vastgesteld en wat nog wordt beoordeeld.</p><div class="t2-hero-meta">'+tag(phaseName(p.phase),"blue")+tag(p.status||"In voorbereiding")+'</div></div><div class="t2-hero-visual"><div class="t2-orbit orbit-a"></div><div class="t2-orbit orbit-b"></div><div class="t2-orbit-core">T<span>365</span></div><small>ÉÉN PROJECTSTAND</small></div></div><div class="t2-metrics">'+metric("Standaardunit",esc((S.data.products||[]).find(x=>x.id===p.moduleId)?.name||"Nog te kiezen"),"Productkeuze") + metric("Aantal units",esc(p.unitCount||"Nog vast te stellen"),"Kaderstellend projecttotaal")+metric("Openstaande vragen",qs.filter(x=>!["Gesloten","Verwerkt"].includes(x.status)).length,"Uw vraagstukken")+metric("Gepubliceerde documenten",docs.length,"Vrijgegeven informatie")+'</div><div class="t2-grid-2">'+panel("Projectuitgangspunten",'<div class="t2-summary-row"><span>Locatie</span><b>'+esc(p.location||"Nog niet ingevuld")+'</b></div><div class="t2-summary-row"><span>Doelgroep / gebruik</span><b>'+esc(p.target||"Nog niet ingevuld")+'</b></div><div class="t2-summary-row"><span>Planning</span><b>'+esc(p.planning||"Nog niet vastgesteld")+'</b></div><div class="t2-summary-row"><span>Huidige fase</span><b>'+esc(phaseName(p.phase))+'</b></div>'+button("Uitgangspunten bekijken","goto-intake","ghost"))+panel("Recente projectactiviteit",events.slice(-4).reverse().map(e=>'<div class="t2-activity"><i></i><div><b>'+esc(e.title)+'</b><small>'+esc(e.detail||"")+' · '+date(e.createdAt)+'</small></div></div>').join("")||empty("Nog geen activiteit","Zodra projectinformatie wordt verwerkt, verschijnt hier de voortgang."))+'</div>';
 }
 if(S.role==="supplier"){
  const tasks=S.data.tasks||[],qs=S.data.questions||[],deliveries=S.data.deliveries||[],sup=currentSupplier()||{};
  return pageHeader("LEVERANCIERSWERKPLEK","Uw opdrachten en afspraken","Alleen de informatie en taken die aan uw leveranciersaccount zijn toegewezen.")+'<div class="t2-hero supplier-hero"><div><span class="t2-eyebrow">PARTNERPORTAAL</span><h2>'+esc(sup.name||"Uw organisatie")+'</h2><p>Uw opdracht, technische eisen, versies, vragen en leveringen in één overzicht. Ingediende informatie wordt pas geldig na beoordeling door Thimo365.</p>'+tag(sup.passportStatus||"Paspoort niet bevestigd","warning")+'</div><div class="t2-hero-visual"><div class="t2-orbit orbit-a"></div><div class="t2-orbit orbit-b"></div><div class="t2-orbit-core">SP<span>365</span></div><small>SUPPLIER PORTAL</small></div></div><div class="t2-metrics">'+metric("Toegewezen opdrachten",tasks.length,"Uw scope")+metric("Openstaande taken",tasks.filter(t=>!["Afgerond","Gereed"].includes(t.status)).length,"Actie vereist")+metric("Open vragen",qs.filter(q=>!["Gesloten","Verwerkt"].includes(q.status)).length,"Terugkoppeling")+metric("Leveringen",deliveries.length,"Aangemeld en gepland")+'</div>'+panel("Eerstvolgende acties",tasks.filter(t=>!["Afgerond","Gereed"].includes(t.status)).slice(0,5).map(taskRow).join("")||empty("Geen open opdrachten","Er zijn op dit moment geen open taken aan uw account toegewezen.")) ;
 }
 const projects=S.data.projects||[],tasks=S.data.tasks||[],questions=S.data.questions||[],reports=S.data.deltaReports||[];
 return pageHeader("THIMO365 CORE","Ketenregie in één overzicht","De actuele stand van projecten, objecten, leveranciers en besluitvorming.")+'<div class="t2-hero"><div><span class="t2-eyebrow">THIMO365 · DIGITAL SUPPLY CHAIN CONTROL</span><h2>Niet zelf de fabriek.<br><em>Wel de intelligentie.</em></h2><p>Verbind ontwerp, engineering, zelfstandige producenten, logistiek en montage vanuit één gecontroleerde informatieketen.</p><div class="t2-hero-meta">'+tag("Objectdatabase","blue")+tag("Delta Engine","blue")+tag("Supplier Portal","blue")+'</div></div><div class="t2-hero-visual"><div class="t2-orbit orbit-a"></div><div class="t2-orbit orbit-b"></div><div class="t2-orbit-core">T<span>365</span></div><small>THIMO365 CORE</small></div></div><div class="t2-metrics">'+metric("Actieve projecten",projects.length,"Centrale portfolio")+metric("Open taken",tasks.filter(t=>!["Afgerond","Gereed"].includes(t.status)).length,"Alle projecten")+metric("Open vraagstukken",questions.filter(q=>!["Gesloten","Verwerkt"].includes(q.status)).length,"Besluitvorming")+metric("Revisierapporten",reports.length,"Delta Engine")+'</div><div class="t2-grid-2">'+panel("Projectportfolio",projects.map(p=>'<button class="t2-project-row" data-project="'+esc(p.id)+'"><span><b>'+esc(p.name)+'</b><small>'+esc(p.code||"")+' · '+esc(p.location||"Locatie onbekend")+'</small></span><span>'+tag(phaseName(p.phase),"blue")+' <b>→</b></span></button>').join(""))+panel("Ketenactiviteiten",(S.data.projectEvents||[]).slice(-5).reverse().map(e=>'<div class="t2-activity"><i></i><div><b>'+esc(e.title)+'</b><small>'+esc(e.detail||"")+' · '+date(e.createdAt)+'</small></div></div>').join("")||empty("Nog geen gebeurtenissen","Projectactiviteiten worden hier chronologisch bijgehouden."))+'</div>';
}
function taskRow(t){return '<div class="t2-task-row"><div><b>'+esc(t.title)+'</b><small>'+esc(t.owner||t.supplierName||"Nog toe te wijzen")+' · deadline '+date(t.due)+'</small></div>'+tag(t.status||"Open",t.status==="Afgerond"?"success":"warning")+'</div>'}
function intake(){
 const p=currentProject()||{},products=S.data.products||[];
 return pageHeader("PROJECTINFORMATIE","Projectuitgangspunten","De klantvraag wordt de basis voor eisen, productkeuze, ontwerp en leveranciersscope.")+panel("Projectbasis",'<form id="t2-project-form" class="t2-form-grid">'+field("Projectnaam","name",p.name||"")+field("Projectlocatie / adres","location",p.location||"")+selectField("Standaardunit","moduleId",products.map(x=>({value:x.id,label:x.code+" · "+x.name})),p.moduleId)+field("Totaal aantal units","unitCount",p.unitCount||1,"number",'min="1" max="500" required')+field("Aantal bouwlagen","floorCount",p.floorCount||1,"number",'min="1" max="6" required')+field("Doelgroep / gebruik","target",p.target||"")+field("Gewenste planning","planning",p.planning||"")+field("Indicatief budget (klantopgave)","clientBudget",p.clientBudget||"","text")+'<div class="t2-form-wide">'+textarea("Aanvullende uitgangspunten","proposal",p.proposal||"",4)+'</div><div class="t2-form-wide t2-form-end">'+button("Uitgangspunten opslaan","save-project","primary",'type="submit"')+'</div></form>')+panel("Belangrijke afspraak",'<p>Het totale aantal units uit deze projectbasis is leidend. De verdeling over bouwlagen, de terreininpassing en de logistieke haalbaarheid moeten daarop aansluiten. Een wijziging van uitgangspunten wordt als vraagstuk aan Thimo Team voorgelegd en is niet automatisch een ontwerp- of productieopdracht.</p>');
}
function design(){
 const p=currentProject()||{},m=(S.data.products||[]).find(x=>x.id===p.moduleId)||{},l=p.layout||{};
 const count=Math.max(1,Number(p.unitCount)||1),floorCount=Math.max(1,Number(p.floorCount)||1),terrainW=Number(l.terrainWidthM)||50,terrainD=Number(l.terrainDepthM)||40;
 const unitW=Number(l.unitWidthM)||Number(m.widthM)||5.4,unitL=Number(l.unitLengthM)||Number(m.lengthM)||10.2;
 const floorCounts=Array.isArray(l.floorCounts)&&l.floorCounts.length===floorCount?l.floorCounts:Array.from({length:floorCount},(_,i)=>Math.floor(count/floorCount)+(i<count%floorCount?1:0));const activeFloor=Math.max(0,Math.min(floorCount-1,Number(l.activeFloor)||0)),visibleCount=Number(floorCounts[activeFloor])||0;
 const cols=Math.max(1,Math.ceil(Math.sqrt(visibleCount*terrainW/terrainD))),rows=Math.ceil(visibleCount/cols);
 const scale=Math.min(640/terrainW,380/terrainD),unitPxW=unitW*scale,unitPxL=unitL*scale;
 const x=l.xM!==undefined?Number(l.xM)*scale:Number(l.x??24),y=l.yM!==undefined?Number(l.yM)*scale:Number(l.y??24),rotation=Number(l.rotation)||0;
 S.layoutDraft={x,y,rotation,terrainW,terrainD,unitW,unitL,activeFloor};
 const demoDims=!(m.widthM&&m.lengthM)&&!(l.unitWidthM&&l.unitLengthM);
 return pageHeader("RUIMTELIJK ONTWERP","Terrein & unitopstelling","Plaats de volledige unitgroep op schaal, verschuif en roteer de groep als één geheel.")+panel("Uitgangspunten en schaal",'<div class="t2-form-grid">'+field("Terreinbreedte (m)","terrainWidthM",terrainW,"number",'min="1" step=".1" id="t2-terrain-width"')+field("Terreindiepte (m)","terrainDepthM",terrainD,"number",'min="1" step=".1" id="t2-terrain-depth"')+field("Unitbreedte (m)","unitWidthM",unitW,"number",'min=".1" step=".01" id="t2-unit-width"')+field("Unitlengte (m)","unitLengthM",unitL,"number",'min=".1" step=".01" id="t2-unit-length"')+field("Units per bouwlaag (komma-gescheiden)","floorCounts",floorCounts.join(","),"text",'id="t2-floor-counts"')+'</div><div class="t2-design-warning">'+(demoDims?"Demo-/projectaanname: de standaardunitmaten zijn niet gevalideerd. Vul de goedgekeurde productmaatvoering in voordat u dit als ontwerp gebruikt.":"Productmaatvoering uit de gekoppelde productkaart of projectinstellingen.")+' Het totaal aantal units ('+count+') volgt uit de projectbasis. De schaal gebruikt de hierboven ingevoerde afmetingen; dit is nog geen gegeorefereerde kadastrale kaart.</div>')+panel("Interactieve terreinopstelling",'<div class="t2-site-controls"><label>Groepsrotatie <input id="t2-layout-rotation" type="range" min="0" max="359" value="'+rotation+'"> <b id="t2-layout-angle">'+rotation+'°</b></label><span>Sleep een unit om de hele groep te verplaatsen.</span></div><div class="t2-floor-tabs">'+floorCounts.map((n,i)=>'<button data-floor="'+i+'" class="'+(i===activeFloor?"active":"")+'">Bouwlaag '+(i+1)+' · '+n+' units</button>').join("")+'</div><div id="t2-site-stage" class="t2-site-stage" data-terrain-width="'+terrainW+'" data-terrain-depth="'+terrainD+'"><div class="t2-site-boundary"><span>TERREINGRENS · '+terrainW+' × '+terrainD+' m</span></div><div id="t2-unit-group" class="t2-unit-group" style="left:'+x+'px;top:'+y+'px;width:'+(cols*unitPxW+(cols-1)*4)+'px;height:'+(rows*unitPxL+(rows-1)*4)+'px;grid-template-columns:repeat('+cols+','+unitPxW+'px);grid-auto-rows:'+unitPxL+'px;transform:rotate('+rotation+'deg)">'+Array.from({length:visibleCount},(_,i)=>'<div class="t2-site-unit"><b>UNIT '+String(i+1).padStart(2,"0")+'</b><small>'+unitW+' × '+unitL+' m</small></div>').join("")+'</div></div><div class="t2-site-actions">'+button("Opstelling opslaan","save-layout","primary")+'<span>Bouwlaag '+(activeFloor+1)+' · '+visibleCount+' van '+count+' units · '+cols+' kolommen · '+rows+' rijen · '+Math.round(scale*100)/100+' px/m</span></div>')+panel("Ontwerpgrens",'<p>Deze opstelling is een schaalvaste conceptuele terreinindeling. Afstanden tot perceelgrenzen, brandweerroute, parkeren, kabels en leidingen, fundering, kraanopstelplaats, vergunningen en transport moeten afzonderlijk worden gecontroleerd. De kaart is nog niet gekoppeld aan kadastrale of geografische gegevens.</p>');
}
function logistics(){
 const p=currentProject()||{},r=p.routeNotes||{};
 return pageHeader("TRANSPORT & PLAATSING","Logistiek naar projectlocatie","Een afzonderlijk logistiek venster voor transport, havenoverslag, bereikbaarheid en montage.")+panel("Logistieke uitgangspunten",'<form id="t2-logistics-form" class="t2-form-grid">'+field("Vertrekpunt / producent","origin",r.origin||"Leverancier / productielocatie")+field("Overzeese overslag","port",r.port||"Port of Rotterdam")+field("Projectadres","projectAddress",p.location||"")+field("Gewenst levervenster","deliveryWindow",r.deliveryWindow||"")+field("Maximale transportlengte (m)","maxLength",r.maxLength||"","number",'min="0" step=".1"')+field("Maximale transportbreedte (m)","maxWidth",r.maxWidth||"","number",'min="0" step=".1"')+field("Kraan / losvoorziening","crane",r.crane||"")+field("Toegang / routebeperkingen","access",r.access||"")+'<div class="t2-form-wide">'+textarea("Transport- en montageaandachtspunten","notes",r.notes||"",3)+'</div><div class="t2-form-wide t2-form-end">'+button("Logistieke uitgangspunten opslaan","save-logistics","primary",'type="submit"')+'</div></form>')+panel("Voorgestelde logistieke keten",'<div class="t2-logistics-flow"><div><b>01 · Producent</b><small>Productie en gereedmelding</small></div><span>→</span><div><b>02 · Port of Rotterdam</b><small>Overslag en documentcontrole</small></div><span>→</span><div><b>03 · Projectlocatie</b><small>Transport, lossen en montage</small></div></div><div class="t2-design-warning">De route is een procesuitgangspunt, geen geboekte verscheping of gevalideerde transportroute. Afmetingen, gewichten, vergunningen, kraanbereik en levervensters moeten door de logistieke partner worden bevestigd.</div>');
}
function proposal(){
 const p=currentProject()||{},m=(S.data.products||[]).find(x=>x.id===p.moduleId)||{},l=p.layout||{},r=p.routeNotes||{};
 const count=Number(p.unitCount)||0,price=p.quotePrice;
 return pageHeader("KLANTVOORSTEL","Voorlopig klantvoorstel · "+esc(p.name||""),"Een overzicht van de huidige projectuitgangspunten. Dit is nog geen offerte, contract of technische vrijgave.")+'<div class="t2-proposal"><div class="t2-proposal-top"><span class="t2-eyebrow">THIMO365 · PROJECTVOORSTEL</span><h2>'+esc(p.name||"Nieuw project")+'</h2><p>'+esc(p.location||"Projectlocatie nog niet ingevuld")+'</p>'+tag("VOORLOPIG · TER BEOORDELING","warning")+'</div><div class="t2-proposal-body"><div class="t2-proposal-section"><h3>01 · Product en omvang</h3><div class="t2-summary-row"><span>Standaardunit</span><b>'+esc(m.name||"Nog te kiezen")+'</b></div><div class="t2-summary-row"><span>Totaal aantal units</span><b>'+count+'</b></div><div class="t2-summary-row"><span>Bouwlagen</span><b>'+esc(p.floorCount||"Nog vast te stellen")+'</b></div><div class="t2-summary-row"><span>Productmaatvoering</span><b>'+(l.unitWidthM&&l.unitLengthM?esc(l.unitWidthM+" × "+l.unitLengthM+" m"):"Nog te bevestigen")+'</b></div></div><div class="t2-proposal-section"><h3>02 · Terrein en bereikbaarheid</h3><div class="t2-summary-row"><span>Terrein</span><b>'+(l.terrainWidthM&&l.terrainDepthM?esc(l.terrainWidthM+" × "+l.terrainDepthM+" m"):"Nog niet ingemeten")+'</b></div><div class="t2-summary-row"><span>Unitopstelling</span><b>'+(l.units?.length||"Nog niet opgeslagen")+' geplaatste units</b></div><div class="t2-summary-row"><span>Transportketen</span><b>'+esc(r.port||"Port of Rotterdam")+' → projectlocatie</b></div><div class="t2-summary-row"><span>Levervenster</span><b>'+esc(r.deliveryWindow||"Nog te bepalen")+'</b></div></div><div class="t2-proposal-section"><h3>03 · Financiële uitgangspunten</h3><div class="t2-summary-row"><span>Indicatief budget (klantopgave)</span><b>'+esc(p.clientBudget||"Niet opgegeven")+'</b></div><div class="t2-summary-row"><span>Offerteprijs</span><b>'+((price&&Number(price)>0)?money(price):"Nog niet vastgesteld")+'</b></div><p>Er worden geen fictieve demo-kostprijzen of niet-goedgekeurde verkoopprijzen als aanbod getoond. Een formele prijs volgt na interne calculatie en bevoegde beoordeling.</p></div><div class="t2-proposal-section"><h3>04 · Nog te beoordelen</h3><p>'+esc(p.proposal||"Technische uitgangspunten, locatie, terreinpassing, logistiek, planning en leveranciersscope worden gezamenlijk uitgewerkt.")+'</p><p>Constructie, brandveiligheid, installaties, vergunningen, transport en productie vereisen specialistische toetsing. Pas na de vereiste besluiten wordt een definitieve offerte of opdracht vrijgegeven.</p></div></div><div class="t2-proposal-foot">Thimo365 · '+esc(p.code||"Project")+' · '+date(p.createdAt||new Date().toISOString())+'</div></div>'+button("Vraag Thimo om toelichting","goto-agent","ghost");
}
function portfolio(){
 const ps=S.data.projects||[];
 return pageHeader("PROJECTPORTFOLIO","Alle projecten","Eén centrale projectbasis met aparte projectstatus, fase, klant en leveranciers.")+panel("Projecten",'<div class="t2-table-wrap"><table class="t2-table"><thead><tr><th>Project</th><th>Klant</th><th>Fase</th><th>Units</th><th>Status</th><th></th></tr></thead><tbody>'+ps.map(p=>'<tr><td><b>'+esc(p.name)+'</b><small>'+esc(p.code||"")+'</small></td><td>'+esc((S.data.customers||[]).find(c=>c.id===p.customerId)?.name||"—")+'</td><td>'+esc(phaseName(p.phase))+'</td><td>'+esc(p.unitCount||"—")+'</td><td>'+tag(p.status||"Open")+'</td><td><button class="t2-btn tiny ghost" data-project="'+esc(p.id)+'">Open →</button></td></tr>').join("")+'</tbody></table></div>')+panel("Nieuw project",'<form id="t2-new-project" class="t2-form-grid">'+field("Projectnaam","name","","text",'required')+field("Projectcode","code","","text",'required')+selectField("Klant","customerId",(S.data.customers||[]).map(c=>({value:c.id,label:c.name})),S.data.customers?.[0]?.id)+field("Aantal units","unitCount","1","number",'min="1" required')+field("Locatie","location","")+'<div class="t2-form-wide t2-form-end">'+button("Project toevoegen","create-project","primary",'type="submit"')+'</div></form>');
}
function cockpit(){
 const p=currentProject()||{},tasks=projectTasks(),qs=(S.data.questions||[]).filter(q=>q.projectId===S.projectId),decisions=(S.data.decisions||[]).filter(d=>d.projectId===S.projectId),releases=(S.data.phaseReleases||[]).filter(r=>r.projectId===S.projectId);
 return pageHeader("PROJECTREGIE","Projectcockpit · "+esc(p.name||""),"Van klantvraag tot productie: eisen, besluiten, risico's, leveranciers en fasepoorten.")+'<div class="t2-phase-track">'+PHASES.map((n,i)=>'<div class="t2-phase '+(i===Number(p.phase)?"current":i<Number(p.phase)?"done":"")+'"><span>0'+(i+1)+'</span><b>'+n+'</b></div>').join("")+'</div><div class="t2-metrics">'+metric("Open taken",tasks.filter(t=>!["Afgerond","Gereed"].includes(t.status)).length,"Projecttaken")+metric("Vraagstukken",qs.filter(q=>!["Gesloten","Verwerkt"].includes(q.status)).length,"Te behandelen")+metric("Besluiten",decisions.length,"Geregistreerd")+metric("Fasevrijgaven",releases.length,"Auditbaar")+'</div><div class="t2-grid-2">'+panel("Projectinformatie",'<div class="t2-summary-row"><span>Project</span><b>'+esc(p.code||p.name)+'</b></div><div class="t2-summary-row"><span>Fase</span><b>'+esc(phaseName(p.phase))+'</b></div><div class="t2-summary-row"><span>Module</span><b>'+esc((S.data.products||[]).find(x=>x.id===p.moduleId)?.name||"Niet gekoppeld")+'</b></div><div class="t2-summary-row"><span>Projectlocatie</span><b>'+esc(p.location||"Ontbreekt")+'</b></div>'+button("Projectgegevens wijzigen","goto-project","ghost"))+panel("Besluiten en blokkades",qs.filter(q=>q.blocking||!["Gesloten","Verwerkt"].includes(q.status)).slice(0,6).map(q=>'<div class="t2-list-item"><div><b>'+esc(q.title)+'</b><small>'+esc(q.body||"")+'</small></div>'+tag(q.status||"Open",q.blocking?"danger":"warning")+'</div>').join("")||empty("Geen open blokkades","Er zijn geen openstaande blokkades geregistreerd."))+'</div>'+panel("Fasepoort · '+esc(phaseName(p.phase))+'",'<p>Een faseovergang vereist vastgelegde controles, bevoegde goedkeuring, actuele bronversies en afhandeling van blokkerende punten. Een AI-antwoord, upload of stilzwijgen geldt nooit als vrijgave.</p><form id="t2-phase-check" class="t2-form-grid">'+field("Controle / criterium","title","","text",'required')+selectField("Resultaat","result",[{value:"Voldoet",label:"Voldoet"},{value:"Niet voldaan",label:"Niet voldaan"},{value:"N.v.t. · gemotiveerd",label:"N.v.t. · gemotiveerd"}],"Voldoet")+textarea("Bewijs / bron / toelichting","evidence","",2)+'<div class="t2-form-wide t2-form-end">'+button("Controle vastleggen","add-phase-check","primary",'type="submit"')+'</div></form><div class="t2-record-list">'+(S.data.phaseChecks||[]).filter(x=>x.projectId===S.projectId&&Number(x.phase)===Number(p.phase)).map(x=>'<div class="t2-list-item"><b>'+esc(x.title)+'</b>'+tag(x.result,x.result==="Voldoet"?"success":"warning")+'</div>').join("")+'</div>'+button("Fasevrijgave aanvragen","release-phase","ghost") );
}
function planning(){
 const tasks=projectTasks(),statuses=["Nog niet gestart","In uitvoering","Ter beoordeling","Afgerond"];
 return pageHeader("WERKPLANNING","Taken & planning","Een bewerkbaar werkbord met eigenaar, leverancier, fase, deadline en afhankelijkheden.")+'<div class="t2-kanban">'+statuses.map(st=>'<section class="t2-lane" data-lane="'+esc(st)+'"><header><b>'+st+'</b><span>'+tasks.filter(t=>t.status===st).length+'</span></header>'+tasks.filter(t=>t.status===st).map(t=>'<article class="t2-task-card" draggable="true" data-task="'+esc(t.id)+'"><div class="t2-task-card-top">'+tag(t.priority||"Normaal",t.priority==="Hoog"?"danger":"neutral")+'<span>'+esc(PHASE_CODES[Number(t.phase)||0])+'</span></div><b>'+esc(t.title)+'</b><p>'+esc(t.scope||t.description||"")+'</p><small>'+esc(t.owner||"Geen eigenaar")+' · '+date(t.due)+'</small><select class="t2-task-status" data-task-status="'+esc(t.id)+'">'+statuses.map(x=>'<option '+(x===t.status?"selected":"")+'>'+x+'</option>').join("")+'</select><button class="t2-text-btn" data-edit-task="'+esc(t.id)+'">Bewerken →</button></article>').join("")+'</section>').join("")+'</div>'+panel("Nieuwe taak",'<form id="t2-task-form" class="t2-form-grid">'+field("Taaknaam","title","","text",'required')+field("Verantwoordelijke","owner","Projectregie")+selectField("Leverancier","supplierId",[{value:"",label:"Niet gekoppeld"},...(S.data.suppliers||[]).map(s=>({value:s.id,label:s.name}))],"")+selectField("Fase","phase",PHASES.map((x,i)=>({value:i,label:x})),Number(currentProject()?.phase)||0)+selectField("Prioriteit","priority",["Laag","Normaal","Hoog","Kritiek"].map(x=>({value:x,label:x})),"Normaal")+field("Deadline","due","","date")+textarea("Scope / resultaat","scope","",2)+'<div class="t2-form-wide t2-form-end">'+button("Taak aanmaken","create-task","primary",'type="submit"')+'</div></form>');
}
function objects(){
 const objs=(S.data.objects||[]).filter(x=>x.projectId===S.projectId);
 return pageHeader("THIMO365 CORE","Objectdatabase","Elk bouwdeel krijgt een stabiele Thimo-ID, IFC GlobalId, revisie, eigenschappen en relaties.",button("Naar Delta Engine","goto-delta","primary"))+panel("Objectregister · "+objs.length+" objecten",'<div class="t2-search-row"><input id="t2-object-search" placeholder="Zoek op Thimo-ID, GlobalId, naam of type…"></div><div id="t2-object-list" class="t2-object-list">'+(objs.length?objs.map(objectRow).join(""):empty("Nog geen objecten geregistreerd","Importeer een IFC-model via Delta Engine om de eerste objectrevisie in te lezen."))+'</div>')+panel("Objectidentiteit en historie",'<p>De Thimo-ID blijft de interne sleutel. IFC GlobalId wordt als externe modelidentiteit bijgehouden. Als een GUID ontbreekt of verandert, is matching op type, naam, verdieping en eigenschappen een voorstel dat door een medewerker moet worden beoordeeld; het systeem mag niet stilzwijgend aannemen dat twee objecten gelijk zijn.</p>');
}
function objectRow(o){return '<button class="t2-object-row" data-object="'+esc(o.objectId||o.globalId)+'"><span class="t2-object-symbol">⬡</span><span><b>'+esc(o.name||o.objectId)+'</b><small>'+esc(o.ifcType||"IFC-element")+' · '+esc(o.globalId||"Geen GlobalId")+'</small></span><span>'+tag("Rev. "+(o.revision||1),"blue")+'</span></button>'}
function delta(){
 const reports=(S.data.deltaReports||[]).filter(r=>r.projectId===S.projectId).sort((a,b)=>String(a.createdAt||"").localeCompare(String(b.createdAt||"")));
 return pageHeader("MODELINTELLIGENCE","Delta Engine","Vergelijk twee IFC-revisies, leg verschillen vast en onderzoek de gevolgen voor leveranciers en raakvlakken.")+'<div class="t2-grid-2">'+panel("1 · Basisrevisie",'<p>De huidige geaccepteerde objectstand uit de centrale Thimo-objectdatabase.</p><div class="t2-big-number">'+(S.data.objects||[]).filter(x=>x.projectId===S.projectId).length+'</div><small>Objecten in geaccepteerde modelstand</small>')+panel("2 · Nieuwe revisie",'<p>Importeer de volgende IFC-revisie. De nieuwe versie wordt eerst vergeleken; de bestaande modelstand wordt niet overschreven.</p><label class="t2-upload"><input id="t2-ifc-file" type="file" accept=".ifc"><span>＋ Kies IFC-bestand</span><small>IFC-SPF · maximaal 250 MB</small></label><div id="t2-ifc-status" class="t2-status-line">Wacht op IFC-bestand.</div>')+'</div><div class="t2-grid-2">'+panel("3 · 3D-modelviewer",'<div id="t2-ifc-viewer" class="t2-viewer-placeholder">Na het inlezen verschijnt hier het 3D-model. Sleep om te draaien, scroll om te zoomen en selecteer een object voor details.</div><div id="t2-object-detail" class="t2-object-detail">Geen object geselecteerd.</div>')+panel("4 · Revisieverschillen",'<div id="t2-delta-report">'+(reports.length?reports.slice(-1).map(reportCard).join(""):empty("Nog geen revisievergelijking","Na import van een IFC-revisie verschijnt hier het verschilrapport."))+'</div>')+'</div>'+panel("5 · IDS-eisen en validatie",'<div class="t2-upload"><input id="t2-ids-file" type="file" accept=".ids,.xml"><span>＋ Kies IDS-bestand</span><small>buildingSMART IDS · XML</small></div><div id="t2-ids-status" class="t2-status-line">'+(S.idsProfile?esc(S.idsProfile.name)+" · "+S.idsProfile.specifications.length+" specificaties geladen":"Nog geen IDS-profiel geladen.")+'</div>'+button("Valideer IDS tegen huidig IFC-model","validate-ids","ghost")+(S.idsReport?'<div class="t2-metrics compact">'+metric("IDS-regels",S.idsReport.total||0)+metric("Voldoet",S.idsReport.passed||0)+metric("Afwijkingen",S.idsReport.failed||0)+metric("Niet ondersteund",S.idsReport.unsupported||0)+'</div><small class="t2-muted">Eerste IDS-implementatie ondersteunt entity-toepassing en property-/attribute-eisen. Controleer het volledige IDS-profiel en de toepasselijkheid voordat u conclusies trekt.</small>':""))+panel("6 · BCF-issues en objectkoppeling",'<div class="t2-upload"><input id="t2-bcf-file" type="file" accept=".bcf,.zip"><span>＋ Importeer BCF 2.1</span><small>BCF ZIP-container · topics en geselecteerde IFC-objecten</small></div><div class="t2-site-actions">'+button("Exporteer projectissues als BCF","export-bcf","ghost")+'<span>'+(S.data.bimIssues||[]).filter(x=>x.projectId===S.projectId).length+' issues in project</span></div><div class="t2-record-list">'+(S.data.bimIssues||[]).filter(x=>x.projectId===S.projectId).map(x=>'<div class="t2-list-item"><div><b>'+esc(x.title)+'</b><small>'+esc(x.ifcGlobalId||x.objectId||"Niet gekoppeld")+' · '+esc(x.description||"")+'</small></div>'+tag(x.status||"Open",x.objectRefMissing?"warning":"neutral")+'</div>').join("")+'</div>')+panel("Revisiehistorie",reports.slice().reverse().map(r=>'<div class="t2-list-item"><div><b>'+esc(r.label||"Revisievergelijking")+'</b><small>'+date(r.createdAt)+' · '+esc(r.baseRevision||"Basis")+" → "+esc(r.proposedRevision||"Nieuw")+'</small></div>'+tag(r.status||"Analyse","warning")+'</div>').join("")||empty("Nog geen historie","Geaccepteerde revisies worden hier vastgelegd."));
}
function reportCard(r){const c=r.counts||{};return '<div class="t2-metrics compact">'+metric("Gewijzigd",c.gewijzigd||0)+metric("Toegevoegd",c.toegevoegd||0)+metric("Verwijderd",c.verwijderd||0)+metric("Hoge impact",c.hoog||0)+'</div><p>'+esc(r.status||"Menselijke beoordeling vereist")+'</p><div class="t2-record-list">'+(r.changes||[]).slice(0,12).map(x=>'<div class="t2-list-item"><div><b>'+esc(x.objectId)+'</b><small>'+esc(x.kind)+' · '+esc((x.changedFields||[]).join(", "))+' · Ketenimpact: '+esc((x.impactRelations||[]).map(r=>r.supplierName||r.relationType).join(", ")||"Nog geen gekoppelde relaties")+'</small></div>'+tag(x.severity||"middel",x.severity==="hoog"?"danger":"warning")+'</div>').join("")+'</div>'+(r.status==="Geaccepteerd als modelstand"?"":button("Beoordeeld · accepteer als nieuwe modelstand","accept-delta","primary",'data-report="'+esc(r.id)+'"'))+'<small class="t2-muted">Accepteren legt alleen de nieuwe modelstand vast. Het is geen technische of productievrijgave.</small>'}
function relationships(){
 const objects=(S.data.objects||[]).filter(x=>x.projectId===S.projectId),suppliers=S.data.suppliers||[],rels=(S.data.objectRelations||[]).filter(x=>x.projectId===S.projectId);
 const objectOptions=objects.map(o=>({value:o.objectId,label:(o.objectId||"")+" · "+(o.name||o.ifcType||"Object")})),supplierOptions=[{value:"",label:"Geen leverancier gekoppeld"},...suppliers.map(s=>({value:s.id,label:s.name}))];
 return pageHeader("KNOWLEDGE GRAPH","Ketenrelaties","Leg relaties vast tussen bouwdelen, raakvlakken, leveranciers, productie en montage. Deze eerste versie gebruikt relationele records; geen autonome technische gevolgtrekking.")+(objects.length?panel("Nieuwe relatie vastleggen",'<form id="t2-relationship-form" class="t2-form-grid">'+selectField("Bronobject / Thimo-ID","sourceObjectId",objectOptions,objectOptions[0]?.value||"")+selectField("Relatietype","relationType",["Raakt aan","Wordt geproduceerd door","Is afhankelijk van","Wordt getransporteerd door","Wordt gemonteerd door","Vereist toets van","Heeft aansluiting met"].map(x=>({value:x,label:x})),"Raakt aan")+selectField("Doelobject (optioneel)","targetObjectId",[{value:"",label:"Geen doelobject"},...objectOptions], "")+selectField("Leverancier (optioneel)","supplierId",supplierOptions,"")+field("Impactscope","impactScope","Maakbaarheid, capaciteit en planning")+ '<div class="t2-form-wide">'+textarea("Toelichting / bron / revisie","note","",3)+'</div><div class="t2-form-wide t2-form-end">'+button("Relatie opslaan","create-relationship","primary",'type="submit"')+'</div></form>'):panel("Objectdatabase nog leeg",'<p>Importeer eerst een IFC-model en accepteer de beoordeelde modelstand. Daarna kunnen objecten en hun relaties worden geregistreerd.</p>'))+panel("Relaties in dit project · "+rels.length,rels.map(r=>{const a=objects.find(o=>o.objectId===r.sourceObjectId),b=objects.find(o=>o.objectId===r.targetObjectId);return '<div class="t2-list-item"><div><b>'+esc(a?.name||r.sourceObjectId)+'</b><small>'+esc(r.relationType)+' → '+esc(b?.name||r.supplierName||"Geen gekoppelde doelpartij")+' · '+esc(r.impactScope||"")+'</small></div>'+tag(r.status||"Actief","neutral")+'</div>'}).join("")||empty("Nog geen ketenrelaties","Leg een object-object- of object-leverancierrelatie vast."))+panel("Gebruik in Delta Engine",'<p>Bij een volgende IFC-revisie worden wijzigingen gekoppeld aan geregistreerde relaties. De uitkomst is een impactkandidaat voor menselijke beoordeling, geen automatisch technisch oordeel.</p>');
}
async function createRelationship(form){
 const fd=new FormData(form),supplierId=String(fd.get("supplierId")||""),supplier=(S.data.suppliers||[]).find(x=>x.id===supplierId);
 await save("objectRelations",{id:uid("rel"),projectId:S.projectId,sourceObjectId:String(fd.get("sourceObjectId")||""),targetObjectId:String(fd.get("targetObjectId")||""),supplierId,supplierName:supplier?.name||"",relationType:String(fd.get("relationType")||""),impactScope:String(fd.get("impactScope")||""),note:String(fd.get("note")||""),status:"Actief",createdAt:new Date().toISOString(),createdBy:"Thimo Team"});
 await refresh();renderContent();toast("Ketenrelatie opgeslagen.");
}
function suppliers(){
 const ss=S.data.suppliers||[],tasks=S.data.tasks||[];
 return pageHeader("PARTNERNETWERK","Leveranciersregie","Een netwerk van zelfstandige producenten. Thimo365 beheert scope, eisen, capaciteit, interfaces en vrijgaven.")+panel("Leveranciers",'<div class="t2-table-wrap"><table class="t2-table"><thead><tr><th>Leverancier</th><th>Specialisme</th><th>Capaciteit</th><th>Doorlooptijd</th><th>Paspoort</th><th>Opdrachten</th></tr></thead><tbody>'+ss.map(s=>'<tr data-supplier="'+esc(s.id)+'"><td><b>'+esc(s.name)+'</b><small>'+esc(s.contactName||"")+'</small></td><td>'+esc(s.specialism||"—")+'</td><td>'+esc(s.capacity||"—")+'</td><td>'+esc(s.leadTime||"—")+'</td><td>'+tag(s.passportStatus||"Concept",s.passportStatus==="Gevalideerd"?"success":"warning")+'</td><td>'+tasks.filter(t=>t.supplierId===s.id).length+'</td></tr>').join("")+'</tbody></table></div>')+panel("Nieuwe leveranciersopdracht",'<form id="t2-supplier-task" class="t2-form-grid">'+selectField("Leverancier","supplierId",ss.map(s=>({value:s.id,label:s.name})),ss[0]?.id)+field("Opdracht","title","","text",'required')+selectField("Fase","phase",PHASES.map((x,i)=>({value:i,label:x})),Number(currentProject()?.phase)||0)+field("Deadline","due","","date")+textarea("Scope en vereiste informatie","scope","",3)+'<div class="t2-form-wide t2-form-end">'+button("Opdracht versturen","create-supplier-task","primary",'type="submit"')+'</div></form>');
}
function passport(){
 const s=currentSupplier()||{},staff=S.role==="staff";
 return pageHeader("SUPPLIER PASSPORT","Technisch leverancierspaspoort",staff?"Beoordeel maakgrenzen, toleranties, formaten, capaciteit en bewijsstukken.":"Houd uw technische bedrijfsgegevens actueel. Uw bevestiging is nog geen technische goedkeuring.")+(staff?panel("Leverancier selecteren",selectField("Leverancier","supplierId",(S.data.suppliers||[]).map(x=>({value:x.id,label:x.name})),S.supplierId||s.id)):"")+panel("Leveranciersgegevens",'<form id="t2-passport-form" class="t2-form-grid">'+field("Organisatie","name",s.name||"","text",S.role==="supplier"?"readonly":"")+field("Contactpersoon","contactName",s.contactName||"")+field("E-mailadres","email",s.email||"","email")+field("Telefoon","phone",s.phone||"")+field("Specialisme","specialism",s.specialism||"")+field("Productiecapaciteit","capacity",s.capacity||"")+field("Capaciteit / beschikbare slots","capacitySlots",s.capacitySlots||"")+field("Gemiddelde doorlooptijd","leadTime",s.leadTime||"")+field("Wijzigingsdeadline","changeDeadline",s.changeDeadline||"")+field("Maakgrenzen","manufacturingLimits",s.manufacturingLimits||"")+field("Materialen en maakprocessen","materials",s.materials||"")+field("Toleranties en meetmethode","tolerances",s.tolerances||"")+field("Benodigde inputdata","requiredData",s.requiredData||"")+field("Bestandsformaten","fileFormats",s.fileFormats||"")+field("Prijsgrondslag","priceBasis",s.priceBasis||"")+field("Certificeringen","certifications",s.certifications||"")+field("Duurzaamheid / EPD","sustainability",s.sustainability||"")+textarea("Leverings- en kwaliteitsinformatie","deliveryInfo",s.deliveryInfo||"",3)+'<div class="t2-form-wide t2-passport-state">'+tag(s.passportStatus||"Niet bevestigd",s.passportStatus==="Gevalideerd"?"success":"warning")+'<small>Laatste wijziging: '+date(s.profileUpdatedAt)+'</small></div><div class="t2-form-wide t2-form-end">'+button(staff?"Paspoort opslaan":"Gegevens bevestigen en indienen","save-passport","primary",'type="submit"')+'</div></form>')+(staff?panel("Technische beoordeling",'<p>Een leveranciersbevestiging is geen technische goedkeuring. Beoordeel bewijs, geldigheid, scope en toepassingsgebied voordat het paspoort de status Gevalideerd krijgt.</p>'+selectField("Beoordelingsstatus","passportStatus",["Concept","Ter validatie","Leverancier bevestigd","Gevalideerd","Afgekeurd"].map(x=>({value:x,label:x})),s.passportStatus||"Concept")+button("Beoordelingsstatus opslaan","validate-passport","ghost")):"");
}
function flex(){
 const p=currentProject(),rules=(S.data.flexRules||[]).filter(x=>x.projectId===S.projectId);
 return pageHeader("BESLISLOGICA","Flex Engine","Bevries niet het hele ontwerp op één moment. Beheer per eigenschap de beslisvensters, afhankelijkheden en nieuwe-vrijgavevoorwaarden.")+panel("Eigenschap × projectfase",'<div class="t2-table-wrap"><table class="t2-table t2-flex-table"><thead><tr><th>Eigenschap</th>'+["SO","VO","DO","TO","Vrijgave","Productie"].map(x=>'<th>'+x+'</th>').join("")+'</tr></thead><tbody>'+DEFAULT_FLEX.map((row,i)=>{const saved=rules.find(x=>x.property===row[0]);const vals=saved?.stages||row[1];return '<tr><td><b>'+row[0]+'</b></td>'+vals.map((v,j)=>'<td><select data-flex-property="'+esc(row[0])+'" data-stage="'+j+'">'+["Open","Toets","Vast","Vrij binnen opties","Nieuwe vrijgave"].map(x=>'<option '+(x===v?"selected":"")+'>'+x+'</option>').join("")+'</select></td>').join("")+'</tr>'}).join("")+'</tbody></table></div><div class="t2-flex-note">Indicatieve standaardmatrix. Deadlines en bevriezing worden per project bevestigd door producent, engineer en planning. Een wijziging na vrijgave start altijd een impacttoets.</div>'+button("Beslisvensters opslaan","save-flex","primary"))+panel("Wijzigingsroutes",'<div class="t2-grid-3"><article class="t2-route-card"><b>A · Vrij</b><p>Binnen overeengekomen opties en vóór de beslisdeadline.</p><small>Voorbeeld: kleurkeuze binnen vastgestelde opties.</small></article><article class="t2-route-card"><b>B · Beheersbaar</b><p>Toets kosten, techniek, interfaces en planning.</p><small>Voorbeeld: niet-dragende indelingswijziging.</small></article><article class="t2-route-card danger"><b>C · Ingrijpend</b><p>Formele herbeoordeling en nieuwe vrijgave vereist.</p><small>Voorbeeld: draagstructuur of brandcompartiment.</small></article></div>');
}
function compiler(){
 const objs=(S.data.objects||[]).filter(x=>x.projectId===S.projectId),sup=S.data.suppliers||[];
 return pageHeader("PRODUCTIEOVERDRACHT","Thimo Compiler","Stel een gecontroleerd informatiepakket samen per leverancier en discipline. Een IFC-ontwerpmodel is nooit zelfstandig een machineopdracht.")+panel("Werkpakket configureren",'<form id="t2-compile-form" class="t2-form-grid">'+selectField("Leverancier","supplierId",sup.map(s=>({value:s.id,label:s.name})),sup[0]?.id)+selectField("Discipline","discipline",["Gevel","Staal","Prefab beton","Installatie","Algemeen"].map(x=>({value:x,label:x})), "Gevel")+field("Pakketnaam","packageName",currentProject()?.name+" · Werkpakket")+field("Bronrevisie","revision","Modelstand "+(S.data.objectRevisions||[]).length)+textarea("Aanvullende eisen / opmerkingen","notes","",2)+'<div class="t2-form-wide"><div class="t2-check-grid"><label><input type="checkbox" name="ids" checked> IDS-eisen gecontroleerd</label><label><input type="checkbox" name="bcf"> BCF-issues opgenomen</label><label><input type="checkbox" name="passport" checked> Leverancierspaspoort beschikbaar</label><label><input type="checkbox" name="engineering"> Productie-engineering gevalideerd</label></div></div><div class="t2-form-wide"><b>Objecten in pakket</b><div class="t2-select-objects">'+objs.slice(0,150).map(o=>'<label><input type="checkbox" name="objects" value="'+esc(o.objectId)+'" checked> '+esc(o.name||o.objectId)+' <small>'+esc(o.ifcType||"")+'</small></label>').join("")+'</div></div><div class="t2-form-wide t2-form-end">'+button("Conceptpakket samenstellen","noop","primary",'type="submit"')+'</div></form>')+panel("Veiligheidsgrens",'<p>De compiler maakt een conceptueel overdrachtsmanifest met objecten, bronrevisie, eisen en validatiestatus. Productieformaten zoals DSTV, Unitechnik en BVBS vereisen gevalideerde productie-engineering en een leveranciersspecifieke koppeling. Alleen een bevoegde medewerker kan een pakket vrijgeven.</p><div id="t2-compile-result"></div>');
}
function knowledge(){
 const items=S.data.masterInfo||[];
 return pageHeader("CENTRALE KENNIS","Kennisbank & moederinformatie","Beheer gevalideerde projectoverstijgende uitgangspunten, bronverwijzingen en technische kennis.")+panel("Nieuwe kennis toevoegen",'<form id="t2-master-form" class="t2-form-grid">'+field("Categorie","category","Techniek")+field("Titel","title","")+field("Bronsoort","sourceType","Norm / productspecificatie")+field("Bron / eigenaar","sourceName","")+field("Bron-URL","sourceUrl","")+selectField("Status","status",["Concept","Ter controle","Gevalideerd"].map(x=>({value:x,label:x})),"Concept")+'<div class="t2-form-wide">'+textarea("Inhoud / uitgangspunt","value","",4)+textarea("Toelichting en toepassingsgebied","note","",2)+'</div><div class="t2-form-wide t2-form-end">'+button("Kennisitem toevoegen","create-master","primary",'type="submit"')+'</div></form>')+panel("Bestaande kennisitems · "+items.length,items.map(x=>'<form class="t2-master-card" data-master-form="'+esc(x.id)+'"><div class="t2-master-head"><b>'+esc(x.title||"Naamloos kennisitem")+'</b>'+tag(x.status||"Concept",x.status==="Gevalideerd"?"success":"warning")+'</div><div class="t2-form-grid">'+field("Categorie","category",x.category||"")+field("Titel","title",x.title||"")+field("Bronsoort","sourceType",x.sourceType||"")+field("Bron / eigenaar","sourceName",x.sourceName||"")+field("Bron-URL","sourceUrl",x.sourceUrl||"")+selectField("Status","status",["Concept","Ter controle","Gevalideerd"].map(s=>({value:s,label:s})),x.status||"Concept")+'<div class="t2-form-wide">'+textarea("Inhoud / uitgangspunt","value",x.value||"",3)+textarea("Toelichting","note",x.note||"",2)+'</div><div class="t2-form-wide t2-form-end">'+button("Wijzigingen opslaan","save-master","ghost",'type="submit"')+'</div></div></form>').join("")||empty("Nog geen kennisitems","Voeg een eerste bron of uitgangspunt toe."));
}
function products(){
 const ps=S.data.products||[],cs=S.data.costs||[];
 return pageHeader("MOEDERINFORMATIE","Productbibliotheek & calculatie","Beheer productversies, opties en afzonderlijke kostprijs- en verkoopprijsgrondslagen.")+panel("Producten en modules",ps.map(p=>'<form class="t2-product-row" data-product-form="'+esc(p.id)+'"><div><b>'+esc(p.code)+" · "+esc(p.name)+'</b><small>'+esc(p.status||"Concept")+' · '+esc(p.version||"")+'</small></div><input name="description" value="'+esc(p.description||"")+'" aria-label="Omschrijving"><input name="lengthM" type="number" step=".01" value="'+esc(p.lengthM??"")+'" placeholder="Lengte m"><input name="widthM" type="number" step=".01" value="'+esc(p.widthM??"")+'" placeholder="Breedte m"><button class="t2-btn tiny ghost" type="submit">Opslaan</button></form>').join(""))+panel("Financiële regels · intern",'<div class="t2-table-wrap"><table class="t2-table"><thead><tr><th>Onderdeel</th><th>Eenheid</th><th>Kostprijs</th><th>Verkoopprijs</th><th>Status</th></tr></thead><tbody>'+cs.map(c=>'<tr><td colspan="5"><form class="t2-cost-row" data-cost-form="'+esc(c.id)+'"><input name="component" value="'+esc(c.component)+'" aria-label="Onderdeel"><input name="unit" value="'+esc(c.unit)+'" aria-label="Eenheid"><input name="cost" type="number" step=".01" value="'+esc(c.cost)+'" aria-label="Kostprijs"><input name="sale" type="number" step=".01" value="'+esc(c.sale)+'" aria-label="Verkoopprijs"><button class="t2-btn tiny ghost" type="button" data-action="save-cost" data-cost-id="'+esc(c.id)+'">Opslaan</button></form></td></tr>').join("")+'</tbody></table></div><small class="t2-muted">Interne kostprijzen en marges zijn uitsluitend zichtbaar in Thimo Team. Alle demo-bedragen blijven fictief totdat ze formeel zijn gevalideerd.</small>');
}
function documents(){
 const docs=(S.data.documents||[]),ready=S.health?.documentStorage===true;
 return pageHeader("DOCUMENTBEHEER","Documenten & revisies","Bronbestand, revisie, doelgroep, status en vrijgave blijven aan elkaar gekoppeld.")+(S.role==="staff"?panel("Document toevoegen",ready?'<form id="t2-document-form" class="t2-form-grid">'+field("Documentnaam","filename","","text",'required')+selectField("Doelgroep","audience",[{value:"internal",label:"Intern"},{value:"customer",label:"Klant"},{value:"supplier",label:"Leverancier"},{value:"all",label:"Alle partijen"}],"internal")+selectField("Status","status",["Concept","Ter beoordeling","Goedgekeurd","Vrijgegeven"].map(x=>({value:x,label:x})),"Concept")+'<div class="t2-form-wide"><input type="file" name="file" required></div><div class="t2-form-wide t2-form-end">'+button("Bestand veilig opslaan","upload-document","primary",'type="submit"')+'</div></form>':'<div class="t2-warning"><b>Beveiligde bestandskluis niet geconfigureerd.</b><p>De Cloudflare R2-binding DOCUMENTS ontbreekt. Daarom is upload/download hier bewust uitgeschakeld. Een bestandsnaam of browsercache wordt niet als centrale opslag gepresenteerd.</p></div>'):"") + (S.role!=="staff"&&!ready?panel("Beveiligde bestandsopslag",'<div class="t2-warning"><b>Beveiligde bestandskluis niet geconfigureerd.</b><p>De Cloudflare R2-binding DOCUMENTS ontbreekt. Daarom is upload/download bewust uitgeschakeld; browsercache is geen gedeelde opslag.</p></div>'):"") +panel("Projectdocumenten",docs.length?'<div class="t2-record-list">'+docs.map(d=>'<div class="t2-list-item"><div><b>'+esc(d.name||d.filename)+'</b><small>'+esc(d.version||"")+' · '+esc(d.audience||"")+' · '+date(d.createdAt||d.uploadedAt)+'</small></div>'+tag(d.status||"Concept",["Vrijgegeven","Goedgekeurd"].includes(d.status)?"success":"warning")+'</div>').join("")+'</div>':empty("Geen documenten beschikbaar","Er zijn nog geen documenten gekoppeld aan deze projectstand."));
}
function questions(){
 const qs=(S.data.questions||[]).filter(q=>S.role==="staff"||S.role==="supplier"||q.projectId===S.projectId);
 return pageHeader("VRAAGSTUKKEN","Vragen, afwijkingen & antwoorden","Een vraag is pas gesloten nadat het antwoord is verwerkt en gecontroleerd.")+panel("Nieuw vraagstuk",'<form id="t2-question-form" class="t2-form-grid">'+field("Onderwerp","title","","text",'required')+selectField("Type","kind",["Vraag","Technische afwijking","Informatie ontbreekt","Wijzigingsverzoek","Leveringsmelding"].map(x=>({value:x,label:x})),"Vraag")+textarea("Toelichting","body","",3)+'<div class="t2-form-wide t2-form-end">'+button("Vraagstuk indienen","create-question","primary",'type="submit"')+'</div></form>')+panel("Open vraagstukken",qs.slice().reverse().map(q=>'<article class="t2-question"><div class="t2-question-head"><b>'+esc(q.title)+'</b>'+tag(q.status||"Open",q.blocking?"danger":"warning")+'</div><p>'+esc(q.body||"")+'</p><small>'+esc(q.source||"")+' · '+date(q.createdAt)+'</small>'+(S.role==="staff"?'<form data-answer-question="'+esc(q.id)+'" class="t2-answer-form">'+textarea("Intern antwoord / klantantwoord","answer",q.answer||q.publicAnswer||"",2)+selectField("Zichtbaarheid","visibility",[{value:"internal",label:"Intern"},{value:"customer",label:"Klant"},{value:"supplier",label:"Leverancier"}],q.visibility||"internal")+selectField("Status","status",["Open","In behandeling","Ter besluitvorming","Besloten","Verwerkt","Gecontroleerd","Gesloten"].map(x=>({value:x,label:x})),q.status||"Open")+'<button class="t2-btn tiny ghost" type="submit">Antwoord en status opslaan</button></form>':q.publicAnswer?'<div class="t2-answer"><b>Antwoord Thimo365</b><p>'+esc(q.publicAnswer)+'</p></div>':"")+'</article>').join("")||empty("Geen vraagstukken","Nieuwe vragen en afwijkingen verschijnen hier met een eigenaar en status."));
}
function decisions(){
 const ds=(S.data.decisions||[]).filter(d=>S.role==="staff"||d.visibility==="customer");
 return pageHeader("BESLUITVORMING","Besluiten & vrijgaven","Een besluit, de verwerking ervan en de controle op de nieuwe projectstand zijn afzonderlijke stappen.")+panel("Besluitenregister",ds.slice().reverse().map(d=>'<div class="t2-list-item"><div><b>'+esc(d.title)+'</b><small>'+esc(d.text||"")+' · '+esc(d.owner||"")+' · '+date(d.createdAt)+'</small></div>'+tag(d.status||"Concept",d.status==="Goedgekeurd"?"success":"warning")+'</div>').join("")||empty("Nog geen besluiten","Besluiten worden hier vastgelegd met beslisser, bevoegdheid en gevolgen."));
}
function agentPage(){
 const visibleAgents=S.role==="staff"?AGENTS:S.role==="supplier"?[AGENTS.find(a=>a.id==="supplier")]:[{...AGENTS.find(a=>a.id==="design"),name:"Thimo Ontwerpadviseur",desc:"Uw digitale adviseur voor projectvraag, productkeuze en ontwerpuitgangspunten."}];
 const agent=visibleAgents.find(a=>a.id===S.agent)||visibleAgents[0],messages=S.chat||[];
 return pageHeader("THIMO INTELLIGENCE",S.role==="staff"?"AI-regie met zes specialismen":S.role==="supplier"?"Thimo Partnercoach":"Thimo Ontwerpadviseur",S.role==="staff"?"AI ondersteunt en verklaart. Software valideert. Bevoegde mensen beoordelen en geven vrij.":"Uw gesprek blijft gekoppeld aan uw project en de informatie die binnen uw omgeving beschikbaar is.")+'<div class="t2-agent-layout"><aside class="t2-agent-menu">'+visibleAgents.map(a=>'<button data-agent="'+a.id+'" class="'+(a.id===S.agent?"active":"")+'"><span>'+a.icon+'</span><b>'+a.name+'</b><small>'+a.desc+'</small></button>').join("")+'</aside><section class="t2-agent-chat"><header><div><b>'+agent.name+'</b><small>'+agent.desc+'</small></div>'+tag("Brongebonden ondersteuning","blue")+'</header><div id="t2-chat-log" class="t2-chat-log">'+(messages.length?messages.map(m=>'<div class="t2-chat-bubble '+(m.role==="assistant"?"assistant":"user")+'">'+esc(m.content)+'</div>').join(""):'<div class="t2-chat-welcome"><b>Waarmee kan ik helpen?</b><p>Ik gebruik de gegevens die binnen uw rol en project beschikbaar zijn. Ontbrekende informatie benoem ik expliciet.</p></div>')+'</div><form id="t2-chat-form" class="t2-chat-compose"><textarea name="message" rows="2" placeholder="Stel uw vraag aan '+agent.name+'…" required></textarea><button class="t2-btn primary" type="submit">Verstuur ↑</button></form></section></div>';
}
function work(){
 const tasks=S.data.tasks||[];
 return pageHeader("MIJN OPDRACHTEN","Leverancierswerkpakket","Uw toegewezen scope, eisen, bronrevisies, deadlines en retourinformatie.")+panel("Toegewezen opdrachten",tasks.map(t=>'<article class="t2-work-card"><div class="t2-question-head"><b>'+esc(t.title)+'</b>'+tag(t.status||"Open",t.status==="Afgerond"?"success":"warning")+'</div><p>'+esc(t.scope||t.description||"")+'</p><div class="t2-work-meta"><span>Deadline · '+date(t.due)+'</span><span>Fase · '+esc(phaseName(t.phase))+'</span></div><form data-supplier-task="'+esc(t.id)+'">'+selectField("Voortgang","status",["Nog niet gestart","In uitvoering","Ter beoordeling","Afgerond"].map(x=>({value:x,label:x})),t.status||"Nog niet gestart")+'<button class="t2-btn tiny ghost" type="submit">Voortgang bijwerken</button></form></article>').join("")||empty("Geen opdrachten toegewezen","Thimo Team heeft nog geen werkpakket aan uw leveranciersaccount gekoppeld."));
}
function deliveries(){
 const ds=S.data.deliveries||[],tasks=S.data.tasks||[];
 return pageHeader("LOGISTIEK","Leveringen & retourmeldingen","Leveringen zijn gekoppeld aan een specifieke opdracht, leverancier, project en ontvangstmoment.")+panel("Levering aanmelden",'<form id="t2-delivery-form" class="t2-form-grid">'+selectField("Opdracht","taskId",tasks.map(t=>({value:t.id,label:t.title})),tasks[0]?.id)+field("Onderdeel / zending","item","","text",'required')+field("Referentie / pakbon","reference","")+field("Verwachte datum","date","","date")+textarea("Opmerking / afwijking","note","",2)+'<div class="t2-form-wide t2-form-end">'+button("Levering aanmelden","create-delivery","primary",'type="submit"')+'</div></form>')+panel("Leveringsoverzicht",ds.slice().reverse().map(d=>'<div class="t2-list-item"><div><b>'+esc(d.item||d.reference||"Levering")+'</b><small>'+date(d.date)+' · '+esc(d.reference||"")+'</small></div>'+tag(d.status||"Aangemeld")+'</div>').join("")||empty("Geen leveringen","Aangemelde en geplande leveringen verschijnen hier."));
}
function audit(){
 const events=(S.data.projectEvents||[]).filter(e=>!S.projectId||e.projectId===S.projectId).slice().reverse();
 return pageHeader("HERLEIDBAARHEID","Audit & projecthistorie","Wie deed wat, wanneer, op basis van welke versie en met welk gevolg.")+panel("Projectlogboek",events.map(e=>'<div class="t2-activity"><i></i><div><b>'+esc(e.title)+'</b><p>'+esc(e.detail||"")+'</p><small>'+date(e.createdAt)+' · '+esc(e.actor||"")+' · '+esc(e.type||"")+'</small></div></div>').join("")||empty("Nog geen historie","Mutaties en besluiten verschijnen hier chronologisch."));
}
function wireDesign(){
 const stage=$("#t2-site-stage"),group=$("#t2-unit-group"),rotation=$("#t2-layout-rotation");
 if(!stage||!group)return;
 let dragging=false,startX=0,startY=0,originX=0,originY=0;
 group.addEventListener("pointerdown",e=>{dragging=true;startX=e.clientX;startY=e.clientY;originX=Number.parseFloat(group.style.left)||0;originY=Number.parseFloat(group.style.top)||0;group.setPointerCapture(e.pointerId);group.classList.add("dragging");e.preventDefault()});
 group.addEventListener("pointermove",e=>{if(!dragging)return;const maxX=Math.max(0,stage.clientWidth-group.offsetWidth),maxY=Math.max(0,stage.clientHeight-group.offsetHeight);const x=Math.max(0,Math.min(maxX,originX+e.clientX-startX)),y=Math.max(0,Math.min(maxY,originY+e.clientY-startY));group.style.left=x+"px";group.style.top=y+"px";S.layoutDraft.x=x;S.layoutDraft.y=y});
 const stop=()=>{dragging=false;group.classList.remove("dragging")};
 group.addEventListener("pointerup",stop);group.addEventListener("pointercancel",stop);
 if(rotation)rotation.addEventListener("input",()=>{const v=Number(rotation.value)||0;group.style.transform="rotate("+v+"deg)";S.layoutDraft.rotation=v;const label=$("#t2-layout-angle");if(label)label.textContent=v+"°"});
}
async function saveLayout(){
 const p=currentProject();if(!p)throw new Error("Geen project geselecteerd.");
 const terrainW=Number($("#t2-terrain-width")?.value),terrainD=Number($("#t2-terrain-depth")?.value),unitW=Number($("#t2-unit-width")?.value),unitL=Number($("#t2-unit-length")?.value);
 if([terrainW,terrainD,unitW,unitL].some(x=>!Number.isFinite(x)||x<=0))throw new Error("Vul geldige terrein- en unitafmetingen in.");
 const floorCount=Math.max(1,Number(p.floorCount)||1),floorCounts=String($("#t2-floor-counts")?.value||"").split(",").map(x=>Number(x.trim())),count=Number(p.unitCount)||0;
 if(floorCounts.length!==floorCount||floorCounts.some(x=>!Number.isInteger(x)||x<0)||floorCounts.reduce((a,x)=>a+x,0)!==count)throw new Error("De verdeling per bouwlaag moet uit "+floorCount+" gehele aantallen bestaan en exact optellen tot "+count+" units.");
 const activeFloor=Math.max(0,Math.min(floorCount-1,Number(S.layoutDraft?.activeFloor)||0)),visibleCount=floorCounts[activeFloor]||0,cols=Math.max(1,Math.ceil(Math.sqrt(visibleCount*terrainW/terrainD))),rows=Math.ceil(visibleCount/cols),scale=Math.min(640/terrainW,380/terrainD);
 const units=[];let serial=1;floorCounts.forEach((n,f)=>{const columns=Math.max(1,Math.ceil(Math.sqrt(n*terrainW/terrainD)));for(let i=0;i<n;i++)units.push({id:"unit-"+String(serial++).padStart(3,"0"),x:i%columns,y:Math.floor(i/columns),floor:f})});
 const layout={...(p.layout||{}),terrainWidthM:terrainW,terrainDepthM:terrainD,unitWidthM:unitW,unitLengthM:unitL,x:Number(S.layoutDraft?.x)||0,y:Number(S.layoutDraft?.y)||0,xM:(Number(S.layoutDraft?.x)||0)/scale,yM:(Number(S.layoutDraft?.y)||0)/scale,rotation:Number(S.layoutDraft?.rotation)||0,activeFloor,floorCounts,units,grid:{columns:cols,rows},dimensionStatus:"Projectinvoer · technische maatvoering te bevestigen",updatedAt:new Date().toISOString()};
 await save("projects",{...p,layout});await refresh();renderContent();toast("Terreinopstelling opgeslagen. Technische en geografische toetsing blijft vereist.","success");
}
async function saveLogistics(form){
 const p=currentProject(),fd=new FormData(form);
 const routeNotes={origin:String(fd.get("origin")||""),port:String(fd.get("port")||"Port of Rotterdam"),deliveryWindow:String(fd.get("deliveryWindow")||""),maxLength:String(fd.get("maxLength")||""),maxWidth:String(fd.get("maxWidth")||""),crane:String(fd.get("crane")||""),access:String(fd.get("access")||""),notes:String(fd.get("notes")||""),updatedAt:new Date().toISOString()};
 await save("projects",{...p,location:String(fd.get("projectAddress")||p.location||""),routeNotes});await refresh();renderContent();toast("Logistieke uitgangspunten opgeslagen; transport nog niet geboekt.","success");
}
function renderContent(){
 const pages={overview,intake,design,logistics,proposal,portfolio,cockpit,planning,objects,relationships,delta,suppliers,passport,flex,compiler,products,knowledge,documents,questions,decisions,agent:agentPage,agents:agentPage,work,deliveries,audit};
 const root=$("#t2-content");if(!root)return;
 root.innerHTML=(pages[S.page]||overview)();
 if(S.page==="delta"&&S.ifcData)mountViewer();
 if(S.page==="objects")wireObjectSearch();
}
function render(){
 if(!S.token){$("#app").innerHTML=login();return}
 $("#app").innerHTML=shell();renderContent();
}
async function boot(){
 try{S.health=await request("/api/health");}catch(e){S.health={error:e.message};}
 if(S.health?.demo){try{S.options=await request("/api/access-options")}catch(e){S.notice=e.message}}
 render();
}
async function signIn(form){
 const fd=new FormData(form),role=String(fd.get("role")),body={role,projectId:String(fd.get("projectId")||""),supplierId:String(fd.get("supplierId")||""),accessCode:String(fd.get("accessCode")||"")};
 if(role==="client"&&!body.projectId)throw new Error("Kies een project.");
 if(role==="supplier"&&!body.supplierId)throw new Error("Kies een leveranciersaccount.");
 const auth=await request("/api/auth","POST",body);S.token=auth.token;S.role=role;S.projectId=body.projectId;S.supplierId=body.supplierId;
 await refresh();
 if(role==="staff"&&!S.projectId)S.projectId=S.data.projects?.[0]?.id||"";
 if(role==="supplier")S.projectId=S.data.projects?.[0]?.id||"";
 // The first state response already contains the staff portfolio or supplier-assigned projects.
 // Avoid a second full state read during sign-in; this is especially important on the DO free tier.
 const convo=(S.data.agentConversations||[]).find(x=>x.projectId===S.projectId&&x.agentRole===role&&(role!=="supplier"||x.supplierId===S.supplierId));S.chat=convo?.messages||[];
 if(role==="client")S.projectId=S.data.projects?.[0]?.id||body.projectId;
 S.page=role==="staff"?"portfolio":"overview";S.agent=role==="client"?"design":role==="supplier"?"supplier":"chain";render();toast("Verbonden met de centrale Thimo365-projectdatabase.","success");
}
async function switchProject(id){S.projectId=id;await refresh();S.ifcData=null;S.delta=null;render()}
async function signOut(){S.token="";S.data=null;S.role=null;S.chat=[];S.ifcData=null;if(S.viewer){S.viewer.dispose();S.viewer=null}render()}
async function submitProject(form){
 const fd=new FormData(form),p=currentProject();const next={...p,name:String(fd.get("name")||p.name),location:String(fd.get("location")||""),moduleId:String(fd.get("moduleId")||p.moduleId),unitCount:Number(fd.get("unitCount")),floorCount:Number(fd.get("floorCount")),target:String(fd.get("target")||""),planning:String(fd.get("planning")||""),clientBudget:String(fd.get("clientBudget")||""),proposal:String(fd.get("proposal")||p.proposal||"")};
 await save("projects",next);await refresh();toast("Projectuitgangspunten opgeslagen. Wijzigingen wachten waar nodig op beoordeling.","success");renderContent();
}
async function createProject(form){
 const fd=new FormData(form),p={id:uid("project"),customerId:String(fd.get("customerId")||""),name:String(fd.get("name")||""),code:String(fd.get("code")||""),unitCount:Number(fd.get("unitCount")||1),floorCount:1,phase:0,status:"Intake",moduleId:S.data.products?.[0]?.id||"",location:String(fd.get("location")||""),layout:{},createdAt:new Date().toISOString()};
 await save("projects",p);await refresh();S.projectId=p.id;S.page="cockpit";renderContent();toast("Nieuw project aangemaakt.","success");
}
async function createTask(form){
 const fd=new FormData(form),task={id:uid("task"),projectId:S.projectId,title:String(fd.get("title")||""),owner:String(fd.get("owner")||""),supplierId:String(fd.get("supplierId")||""),phase:Number(fd.get("phase")||0),priority:String(fd.get("priority")||"Normaal"),due:String(fd.get("due")||""),scope:String(fd.get("scope")||""),status:"Nog niet gestart",createdAt:new Date().toISOString()};
 await save("tasks",task);await refresh();renderContent();toast("Taak toegevoegd aan de centrale planning.","success");
}
async function createSupplierTask(form){
 const fd=new FormData(form),s=(S.data.suppliers||[]).find(x=>x.id===String(fd.get("supplierId")));
 const task={id:uid("task"),projectId:S.projectId,supplierId:s?.id||"",supplierName:s?.name||"",title:String(fd.get("title")||""),phase:Number(fd.get("phase")||0),due:String(fd.get("due")||""),scope:String(fd.get("scope")||""),priority:"Normaal",status:"Nog niet gestart",owner:s?.name||"Leverancier",createdAt:new Date().toISOString()};
 if(!task.supplierId)throw new Error("Kies een leverancier.");await save("tasks",task);await refresh();renderContent();toast("Leveranciersopdracht aangemaakt.","success");
}
async function createQuestion(form){
 const fd=new FormData(form),q={id:uid("question"),projectId:S.projectId,title:String(fd.get("title")||""),kind:String(fd.get("kind")||"Vraag"),body:String(fd.get("body")||""),source:S.role,status:"Open",visibility:S.role==="client"?"customer":S.role==="supplier"?"supplier":"internal",blocking:false,createdAt:new Date().toISOString()};
 await save("questions",q);await refresh();renderContent();toast("Vraagstuk geregistreerd.","success");
}
async function answerQuestion(form){
 const id=form.dataset.answerQuestion,q=(S.data.questions||[]).find(x=>x.id===id);if(!q)return;
 const fd=new FormData(form);const answer=String(fd.get("answer")||"");const next={...q,answer,publicAnswer:String(fd.get("visibility"))==="customer"?answer:q.publicAnswer,visibility:String(fd.get("visibility")),status:String(fd.get("status")),updatedAt:new Date().toISOString()};
 await save("questions",next);await refresh();renderContent();toast("Vraagstuk bijgewerkt.","success");
}
async function saveTaskStatus(form){
 const id=form.dataset.supplierTask,t=(S.data.tasks||[]).find(x=>x.id===id);if(!t)return;
 const fd=new FormData(form);await save("tasks",{...t,status:String(fd.get("status")),updatedAt:new Date().toISOString()});await refresh();renderContent();toast("Voortgang bijgewerkt.","success");
}
async function saveSupplierPassport(form){
 const fd=new FormData(form),old=currentSupplier()||{};const keys=["name","contactName","email","phone","specialism","capacity","capacitySlots","leadTime","changeDeadline","manufacturingLimits","materials","tolerances","requiredData","fileFormats","priceBasis","certifications","sustainability","deliveryInfo"];
 const next={...old,id:S.supplierId||old.id};for(const k of keys)if(fd.has(k))next[k]=String(fd.get(k)||"");
 if(S.role==="supplier"){next.passportStatus="Leverancier bevestigd";next.passportConfirmedAt=new Date().toISOString()}
 next.profileUpdatedAt=new Date().toISOString();await save("suppliers",next);await refresh();renderContent();toast(S.role==="supplier"?"Paspoort bevestigd en ter beoordeling aangeboden.":"Paspoort bijgewerkt.","success");
}
async function validatePassport(){
 const s=currentSupplier();if(!s)throw new Error("Geen leverancier geselecteerd.");
 const status=$('select[name="passportStatus"]')?.value||"Concept";
 await save("suppliers",{...s,passportStatus:status,passportApprovedAt:status==="Gevalideerd"?new Date().toISOString():null,passportReviewedBy:"Thimo Team",passportReviewedAt:new Date().toISOString()});await refresh();renderContent();toast("Paspoortstatus bijgewerkt.","success");
}
async function createDelivery(form){
 const fd=new FormData(form),task=(S.data.tasks||[]).find(x=>x.id===String(fd.get("taskId")));if(!task)throw new Error("Kies een geldige opdracht.");
 const d={id:uid("delivery"),projectId:task.projectId,taskId:task.id,supplierId:S.supplierId||task.supplierId,item:String(fd.get("item")||""),reference:String(fd.get("reference")||""),date:String(fd.get("date")||""),note:String(fd.get("note")||""),status:"Aangemeld",visibility:"internal",createdAt:new Date().toISOString()};
 await save("deliveries",d);await refresh();renderContent();toast("Levering aangemeld; ontvangstbevestiging volgt door Thimo Team.","success");
}
async function createPhaseCheck(form){
 const fd=new FormData(form),r={id:uid("phasecheck"),projectId:S.projectId,phase:Number(currentProject()?.phase)||0,title:String(fd.get("title")||""),result:String(fd.get("result")||""),evidence:String(fd.get("evidence")||""),createdAt:new Date().toISOString(),createdBy:"staff"};
 await save("phaseChecks",r);await refresh();renderContent();toast("Fasecontrole geregistreerd.");
}
async function releasePhase(){
 const p=currentProject(),phase=Number(p.phase)||0,checks=(S.data.phaseChecks||[]).filter(x=>x.projectId===S.projectId&&Number(x.phase)===phase),openQuestions=(S.data.questions||[]).filter(q=>q.projectId===S.projectId&&q.blocking&&!["Gesloten","Verwerkt"].includes(q.status)),openCritical=projectTasks().filter(t=>["Kritiek","Hoog"].includes(t.priority)&&t.status!=="Afgerond");
 const failed=checks.filter(x=>x.result!=="Voldoet"&&x.result!=="N.v.t. · gemotiveerd");
 if(!checks.length||failed.length||openQuestions.length||openCritical.length)throw new Error("Fasevrijgave geblokkeerd: registreer eerst de vereiste controles en los open blokkades/kritieke taken op.");
 if(!confirm("Bevestig dat de fase-informatie, specialistische beoordelingen en bevoegdheden buiten deze checklist zijn gecontroleerd. Dit legt een formeel fasebesluit vast."))return;
 const r={id:uid("release"),projectId:S.projectId,phase,phaseName:phaseName(phase),status:"Vrijgegeven",visibility:"internal",checks:checks.map(x=>x.id),approvedBy:"Thimo Team",approvedAt:new Date().toISOString(),sourceRevision:(S.data.bimModels||[]).slice(-1)[0]?.revision||"Niet gekoppeld"};
 await save("phaseReleases",r);await save("projects",{...p,phase:Math.min(5,phase+1),status:"Fase "+(phase+1)+" vrijgegeven"});await refresh();renderContent();toast("Fasebesluit geregistreerd. De volgende fase is geopend.","success");
}
async function saveFlex(){
 const sels=$$("[data-flex-property]"),map=new Map();for(const el of sels){const name=el.dataset.flexProperty,stage=Number(el.dataset.stage);if(!map.has(name))map.set(name,Array(6).fill("Open"));map.get(name)[stage]=el.value}
 for(const [property,stages] of map){const old=(S.data.flexRules||[]).find(x=>x.projectId===S.projectId&&x.property===property);await save("flexRules",{...(old||{}),id:old?.id||uid("flex"),projectId:S.projectId,property,stages,updatedAt:new Date().toISOString(),updatedBy:"staff"})}
 await refresh();renderContent();toast("Flex Engine-beslisvensters opgeslagen.","success");
}
async function compareIfc(file){
 if(!file)return;if(S.viewer){S.viewer.dispose();S.viewer=null}S.ifcFile=file;
 const status=$("#t2-ifc-status");if(status)status.textContent="IFC-bestand wordt ingelezen…";
 try{
  const parsed=await importIfcFile(file,msg=>{if(status)status.textContent=msg});
  S.ifcData=parsed;
  const old=await request("/api/objects?projectId="+encodeURIComponent(S.projectId));
  const base=(old.objects||[]).map(o=>({objectId:o.objectId,globalId:o.globalId,ifcType:o.ifcType,name:o.name,discipline:o.discipline,storey:o.storey,properties:o.properties||{}}));
  const byGuid=new Map((old.objects||[]).filter(o=>o.globalId).map(o=>[o.globalId,o.objectId]));const next=parsed.objects.map(o=>({objectId:byGuid.get(o.globalId)||uid("THIMO"),globalId:o.globalId||"",ifcType:o.ifcType,name:o.name,discipline:"Onbekend",storey:o.properties?.CompositionType||"",properties:{...o.properties,...o.propertySets}}));
  const label=prompt("Naam van deze IFC-revisie:",file.name.replace(/\.ifc$/i,""))||file.name;
  const r=await request("/api/delta/compare","POST",{projectId:S.projectId,base,proposed:next,label,baseRevision:base.length?"Geaccepteerde modelstand":"Eerste import",proposedRevision:label});
  S.delta=r.report;await refresh();renderContent();
  const refreshedStatus=$("#t2-ifc-status");if(refreshedStatus)refreshedStatus.textContent="IFC-data ingelezen · "+parsed.schema+" · "+parsed.objectCount+" objecten · revisievergelijking gereed. De nieuwe modelstand is nog niet geaccepteerd.";
  toast("IFC ingelezen en vergeleken. Beoordeel de verschillen voordat u de modelstand accepteert.","success");
 }catch(e){if(status)status.textContent="IFC-import mislukt: "+e.message;toast(e.message,"error")}
}
async function mountViewer(){
 const node=$("#t2-ifc-viewer");if(!node||!S.ifcFile)return;
 try{if(S.viewer)S.viewer.dispose();S.viewer=await renderIfcViewer(node,S.ifcFile,info=>{S.selectedObject=info;const el=$("#t2-object-detail");if(el)el.textContent=info.name+" · "+info.ifcType+" · "+info.globalId;},msg=>{const el=$("#t2-ifc-status");if(el)el.textContent="IFC-data ingelezen · revisievergelijking gereed · "+msg})}catch(e){node.innerHTML='<div class="t2-warning">3D-weergave kon niet worden opgebouwd: '+esc(e.message)+'. De IFC-data-import en objectlijst zijn afzonderlijk beschikbaar.</div>'}
}
async function acceptDelta(id){
 const report=(S.data.deltaReports||[]).find(x=>x.id===id)||S.delta;if(!report)throw new Error("Geen revisierapport geselecteerd.");
 if(!confirm("Accepteer deze revisie als nieuwe modelstand? Dit is geen technische goedkeuring en geen productievrijgave."))return;
 await request("/api/delta/accept","POST",{reportId:id,note:"Handmatig beoordeeld door Thimo Team"});
 await refresh();S.delta=null;renderContent();toast("Nieuwe IFC-modelstand vastgelegd. Technische en productie-vrijgave blijven afzonderlijk.","success");
}
async function compilePackage(form){
 const fd=new FormData(form),selected=fd.getAll("objects"),objs=(S.data.objects||[]).filter(o=>o.projectId===S.projectId&&selected.includes(o.objectId));
 const supplier=(S.data.suppliers||[]).find(x=>x.id===String(fd.get("supplierId"))),issues=(S.data.bimIssues||[]).filter(x=>x.projectId===S.projectId&&!["Gesloten","Opgelost"].includes(x.status));
 const manifest={id:uid("package"),projectId:S.projectId,projectName:currentProject()?.name,supplierId:supplier?.id||"",supplierName:supplier?.name||"",discipline:String(fd.get("discipline")||""),packageName:String(fd.get("packageName")||""),sourceRevision:String(fd.get("revision")||""),createdAt:new Date().toISOString(),createdBy:"Thimo Team",status:"Concept · menselijke vrijgave vereist",objects:objs.map(o=>({thimoId:o.objectId,globalId:o.globalId,ifcType:o.ifcType,name:o.name,properties:o.properties})),checks:{ids:!!(S.idsReport&&S.idsReport.total>0&&S.idsReport.failed===0),idsReportId:S.idsReport?.id||null,bcf:fd.get("bcf")==="on",supplierPassport:!!(supplier?.passportStatus==="Gevalideerd"),productionEngineering:fd.get("engineering")==="on",openBcfIssues:issues.length},notes:String(fd.get("notes")||""),productionOutputGenerated:false,releaseAllowed:false};
 await save("bimModels",{id:manifest.id,projectId:S.projectId,name:manifest.packageName,revision:manifest.sourceRevision,kind:"Thimo Compiler manifest",status:manifest.status,supplierId:manifest.supplierId,createdAt:manifest.createdAt,manifest});
 const blob=new Blob([JSON.stringify(manifest,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="thimo365-"+manifest.id+".json";a.click();URL.revokeObjectURL(url);
 await refresh();const out=$("#t2-compile-result");if(out)out.innerHTML='<div class="t2-success"><b>Conceptmanifest aangemaakt.</b><p>'+objs.length+' objecten · '+esc(supplier?.name||"Geen leverancier")+' · '+(issues.length?'BCF-issues moeten worden verwerkt':'Geen open BCF-issues gevonden')+'</p><small>Geen machinebestand en geen productievrijgave. De bevoegde engineer en Thimo Team moeten het pakket beoordelen.</small></div>';toast("Conceptmanifest aangemaakt en als JSON geëxporteerd.","success");
}
async function uploadDocument(form){
 const fd=new FormData(form),file=fd.get("file");if(!(file instanceof File)||!file.size)throw new Error("Kies een bestand.");
 if(file.size>8*1024*1024)throw new Error("Maximale bestandsgrootte is 8 MB.");
 const b64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=()=>reject(new Error("Bestand kon niet worden gelezen."));r.readAsDataURL(file)});
 const uploaded=await request("/api/documents","POST",{projectId:S.projectId,filename:String(fd.get("filename")||file.name),contentType:file.type||"application/octet-stream",contentBase64:b64,audience:String(fd.get("audience")),status:String(fd.get("status"))});
 const doc={...uploaded.document,name:uploaded.document.filename,version:"1",createdAt:uploaded.document.uploadedAt};await save("documents",doc);await refresh();renderContent();toast("Document veilig in de projectkluis opgeslagen.","success");
}
async function sendAgent(form){
 const fd=new FormData(form),text=String(fd.get("message")||"").trim();if(!text)return;
 S.chat.push({role:"user",content:text});renderContent();const agent=AGENTS.find(a=>a.id===S.agent)||AGENTS[0];
 const prompt="Focusrol: "+agent.name+". Taak: "+agent.desc+" Werk vanuit de actuele projectdata. Benoem feiten, aannames, ontbrekende gegevens en vervolgacties. Neem geen technische, contractuele of productievrijgavebesluiten.";
 try{
  const history=S.chat.slice(0,-1).slice(-10);const r=await request("/api/chat","POST",{mode:S.role==="client"?"client":S.role==="supplier"?"supplier":"staff",agentId:S.role==="staff"?S.agent:S.role==="supplier"?"supplier":"design",projectId:S.projectId,supplierId:S.supplierId,messages:[...history,{role:"user",content:prompt+"\n\n"+text}]});
  const answer=r.answer||"Ik kon geen antwoord opstellen.";S.chat.push({role:"assistant",content:answer});
  if(r.question){const q={id:uid("question"),projectId:S.projectId,title:r.question.title,body:r.question.body,source:S.role,status:"Open",visibility:S.role==="client"?"customer":S.role==="supplier"?"supplier":"internal",blocking:!!r.question.blocking,createdAt:new Date().toISOString()};await save("questions",q)}
  const convo={id:"conversation-"+S.role+"-"+S.projectId+"-"+(S.supplierId||"none")+"-"+agentIdentity(),projectId:S.projectId,agentRole:S.role,agentId:agentIdentity(),supplierId:S.supplierId||undefined,messages:S.chat.slice(-20),updatedAt:new Date().toISOString()};
  await save("agentConversations",convo);await refresh();renderContent();
 }catch(e){S.chat.push({role:"assistant",content:"De AI-service is op dit moment niet beschikbaar: "+e.message});renderContent();toast(e.message,"error")}
}
async function loadIdsFile(file){
 if(!file) return;
 try{const xml=await file.text(),profile=parseIdsXml(xml);S.idsProfile=profile;await save("bimRequirements",{id:"ids-profile-"+S.projectId,projectId:S.projectId,name:profile.name,filename:file.name,profile,updatedAt:new Date().toISOString()});await refresh();renderContent();toast("IDS-profiel ingelezen. Controleer de ondersteunde regels en bronversie.","success")}
 catch(e){toast("IDS-import mislukt: "+e.message,"error")}
}
async function validateIds(){
 if(!S.ifcData?.objects?.length)throw new Error("Importeer eerst een IFC-model in deze BIM-werkplek.");
 if(!S.idsProfile)throw new Error("Importeer eerst een IDS-bestand.");
 const report=validateIdsProfile(S.ifcData.objects,S.idsProfile);
 const record={id:uid("ids-check"),projectId:S.projectId,profileName:report.profile,total:report.total,passed:report.passed,failed:report.failed,unsupported:report.unsupported,results:report.results.filter(x=>!x.passed).slice(0,100),sourceIfc:S.ifcFile?.name||"",createdAt:new Date().toISOString()};
 S.idsReport=record;await save("bimChecks",record);await refresh();renderContent();toast("IDS-check gereed: "+report.passed+" voldoet · "+report.failed+" afwijkingen.","success");
}
async function loadBcfFile(file){
 if(!file)return;
 try{const imported=await importBcfFile(file),objects=(S.data.objects||[]).filter(x=>x.projectId===S.projectId);
  for(const issue of imported){const globalIds=Array.isArray(issue.objectIds)?issue.objectIds:(issue.objectId?[issue.objectId]:[]),linked=globalIds.map(guid=>objects.find(o=>o.globalId===guid)).filter(Boolean);await save("bimIssues",{...issue,projectId:S.projectId,ifcGlobalId:globalIds[0]||"",ifcGlobalIds:globalIds,objectId:linked[0]?.objectId||"",objectIds:linked.map(o=>o.objectId),thimoId:linked[0]?.objectId||"",objectRefMissing:globalIds.length>0&&linked.length!==globalIds.length,createdAt:new Date().toISOString()})}
  await refresh();renderContent();toast(imported.length+" BCF-issues geïmporteerd. Controleer objectkoppelingen en eigenaarschap.","success");
 }catch(e){toast("BCF-import mislukt: "+e.message,"error")}
}
async function exportBcf(){
 const issues=(S.data.bimIssues||[]).filter(x=>x.projectId===S.projectId);
 if(!issues.length)throw new Error("Er zijn nog geen BCF-issues voor dit project.");
 const blob=await exportBcfFile(issues.map(x=>({...x,objectId:x.ifcGlobalId||"",objectIds:x.ifcGlobalIds|| (x.ifcGlobalId?[x.ifcGlobalId]:[])}))),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="thimo365-"+S.projectId+"-issues.bcf";a.click();URL.revokeObjectURL(url);toast("BCF 2.1-export aangemaakt.","success");
}
function wireObjectSearch(){const i=$("#t2-object-search");if(i)i.oninput=()=>{const q=i.value.toLowerCase();$$(".t2-object-row").forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(q))}}
function editTask(id){
 const t=(S.data.tasks||[]).find(x=>x.id===id);if(!t)return;
 const title=prompt("Taaknaam",t.title);if(title===null)return;
 const status=prompt("Status (Nog niet gestart / In uitvoering / Ter beoordeling / Afgerond)",t.status||"Nog niet gestart");if(status===null)return;
 const due=prompt("Deadline (YYYY-MM-DD)",t.due||"");if(due===null)return;
 save("tasks",{...t,title,status,due,updatedAt:new Date().toISOString()}).then(async()=>{await refresh();renderContent();toast("Taak bijgewerkt.")}).catch(e=>toast(e.message,"error"));
}
function bindDragDrop(){
 let dragged=null;
 Array.from(document.querySelectorAll(".t2-task-card")).forEach(el=>{
  el.addEventListener("dragstart",e=>{
   dragged=el.dataset.task||"";
   if(e.dataTransfer){e.dataTransfer.setData("text/plain",dragged);e.dataTransfer.effectAllowed="move"}
  });
  el.addEventListener("dragend",()=>{dragged=null});
 });
 Array.from(document.querySelectorAll(".t2-lane")).forEach(l=>{
  l.addEventListener("dragover",e=>{e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect="move"});
  l.addEventListener("drop",async e=>{
   e.preventDefault();
   const taskId=(e.dataTransfer?.getData("text/plain")||dragged||"").trim();
   const targetStatus=l.dataset.lane||"";
   if(!taskId||!targetStatus)return;
   const t=(S.data.tasks||[]).find(x=>x.id===taskId);
   if(!t){toast("De versleepte taak is niet meer beschikbaar. Ververs de planning.","error");dragged=null;return}
   try{
    await save("tasks",{...t,status:targetStatus,updatedAt:new Date().toISOString()});
    await refresh();
    const saved=(S.data.tasks||[]).find(x=>x.id===taskId);
    if(!saved||saved.status!==targetStatus)throw new Error("De statuswijziging is niet teruggelezen uit de centrale database. De planning is niet bevestigd.");
    renderContent();
    console.log("THIMO_PLAN_DROP_DEBUG",JSON.stringify({page:S.page,projectId:S.projectId,taskId,status:saved?.status,taskCount:(S.data.tasks||[]).length,tasks:(S.data.tasks||[]).map(x=>({id:x.id,title:x.title,status:x.status,projectId:x.projectId})),laneText:document.querySelector('.t2-lane[data-lane="'+targetStatus+'"]')?.innerText||"missing"}));
    toast("Planning bijgewerkt.","success");
   }catch(err){toast(err.message,"error")}
   dragged=null;
  });
 });
}
document.addEventListener("change",e=>{
 if(e.target.name==="role"){const form=$("#t2-login-form");if(form){const role=e.target.value;$("#t2-access-fields").innerHTML=loginAccessFields(role,S.health?.demo,S.options.projects,S.options.suppliers);}}
 if(e.target.id==="t2-project-select")switchProject(e.target.value).catch(err=>toast(err.message,"error"));
 if(e.target.name==="supplierId"&&S.role==="staff"){S.supplierId=e.target.value;renderContent()}
 if(e.target.id==="t2-ifc-file"&&e.target.files?.[0])compareIfc(e.target.files[0]);
 if(e.target.id==="t2-ids-file"&&e.target.files?.[0])loadIdsFile(e.target.files[0]);
 if(e.target.id==="t2-bcf-file"&&e.target.files?.[0])loadBcfFile(e.target.files[0]);
});
document.addEventListener("submit",async e=>{
 const f=e.target;if(!f.matches("form"))return;e.preventDefault();
 try{
  if(f.id==="t2-login-form")await signIn(f);
  else if(f.id==="t2-project-form")await submitProject(f);
  else if(f.id==="t2-new-project")await createProject(f);
  else if(f.id==="t2-task-form")await createTask(f);
  else if(f.id==="t2-logistics-form")await saveLogistics(f);
  else if(f.id==="t2-relationship-form")await createRelationship(f);
  else if(f.id==="t2-supplier-task")await createSupplierTask(f);
  else if(f.id==="t2-question-form")await createQuestion(f);
  else if(f.id==="t2-passport-form")await saveSupplierPassport(f);
  else if(f.id==="t2-delivery-form")await createDelivery(f);
  else if(f.id==="t2-phase-check")await createPhaseCheck(f);
  else if(f.id==="t2-compile-form")await compilePackage(f);
  else if(f.id==="t2-document-form")await uploadDocument(f);
  else if(f.id==="t2-chat-form")await sendAgent(f);
  else if(f.dataset.answerQuestion)await answerQuestion(f);
  else if(f.dataset.supplierTask)await saveTaskStatus(f);
  else if(f.dataset.productForm){const id=f.dataset.productForm,p=(S.data.products||[]).find(x=>x.id===id);if(p){const fd=new FormData(f);await save("products",{...p,description:String(fd.get("description")||""),lengthM:Number(fd.get("lengthM"))||null,widthM:Number(fd.get("widthM"))||null,updatedAt:new Date().toISOString()});await refresh();toast("Productgegevens opgeslagen.")}}
  
  else if(f.id==="t2-master-form"||f.dataset.masterForm){const id=f.dataset.masterForm,old=(S.data.masterInfo||[]).find(x=>x.id===id)||{},fd=new FormData(f);await save("masterInfo",{...old,id:id||uid("master"),category:String(fd.get("category")||""),title:String(fd.get("title")||""),sourceType:String(fd.get("sourceType")||""),sourceName:String(fd.get("sourceName")||""),sourceUrl:String(fd.get("sourceUrl")||""),status:String(fd.get("status")||"Concept"),value:String(fd.get("value")||""),note:String(fd.get("note")||""),updatedAt:new Date().toISOString()});await refresh();renderContent();toast(id?"Kennisitem bijgewerkt.":"Kennisitem toegevoegd.")}
 }catch(err){if(f.id==="t2-login-form"){const box=$("#t2-login-error");if(box){box.hidden=false;box.textContent=err.message||"Aanmelden is niet gelukt. Probeer het later opnieuw."}const submit=f.querySelector('button[type="submit"]');if(submit){submit.disabled=false;submit.textContent="Opnieuw proberen →"}}else toast(err.message,"error")}
});
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-action],[data-page],[data-agent],[data-project],[data-edit-task],[data-object],[data-supplier]");if(!b)return;
 try{
  if(b.dataset.page){S.page=b.dataset.page;if(S.page==="agent"||S.page==="agents"){S.chat=[];await refresh();restoreAgentConversation()}renderContent()}
  else if(b.dataset.agent){S.agent=b.dataset.agent;S.page="agent";S.chat=[];await refresh();restoreAgentConversation();renderContent()}
  else if(b.dataset.project){S.projectId=b.dataset.project;await refresh();S.page="cockpit";render()}
  else if(b.dataset.editTask)editTask(b.dataset.editTask);
  else if(b.dataset.supplier){S.supplierId=b.dataset.supplier;S.page="passport";renderContent()}
  else if(b.dataset.object){const o=(S.data.objects||[]).find(x=>x.projectId===S.projectId&&(x.objectId===b.dataset.object||x.globalId===b.dataset.object));if(o){const d=$("#t2-object-detail");if(d)d.textContent=JSON.stringify(o,null,2)}}
  else switch(b.dataset.action){
   case"logout":await signOut();break;
   case"goto-questions":S.page="questions";renderContent();break;
   case"goto-intake":S.page="intake";renderContent();break;
   case"goto-project":S.page="intake";renderContent();break;
   case"goto-delta":S.page="delta";renderContent();break;
   case"goto-agent":S.page="agent";renderContent();break;
   case"save-layout":await saveLayout();break;
   case"save-cost":{const form=b.closest("form"),id=b.dataset.costId,old=(S.data.costs||[]).find(x=>x.id===id);if(!form||!old)throw new Error("Kostprijsregel niet gevonden.");const fd=new FormData(form);await save("costs",{...old,component:String(fd.get("component")||""),unit:String(fd.get("unit")||""),cost:Number(fd.get("cost")),sale:Number(fd.get("sale")),updatedAt:new Date().toISOString()});await refresh();renderContent();toast("Kostprijs- en verkoopprijsregel opgeslagen.");break;}
   case"select-floor":{const p=currentProject();if(p)p.layout={...(p.layout||{}),activeFloor:Number(b.dataset.floor)||0};S.layoutDraft=S.layoutDraft||{};S.layoutDraft.activeFloor=Number(b.dataset.floor)||0;renderContent();break;}
   case"save-flex":await saveFlex();break;
   case"validate-passport":await validatePassport();break;
   case"release-phase":await releasePhase();break;
   case"accept-delta":await acceptDelta(b.dataset.report);break;
   case"validate-ids":await validateIds();break;
   case"export-bcf":await exportBcf();break;
   case"compile":{const f=$("#t2-compile-form");if(f)await compilePackage(f);break}
  }
 }catch(err){toast(err.message,"error")}
});
document.addEventListener("change",e=>{
 if(e.target.matches("[data-flex-property]"))e.target.dataset.changed="true";
 if(e.target.matches("[data-task-status]")){const t=(S.data.tasks||[]).find(x=>x.id===e.target.dataset.taskStatus);if(t)save("tasks",{...t,status:e.target.value,updatedAt:new Date().toISOString()}).then(async()=>{await refresh();renderContent();toast("Taakstatus opgeslagen.")}).catch(err=>toast(err.message,"error"))}
});
window.addEventListener("dragend",()=>{});
const originalRenderContent=renderContent;
renderContent=function(){if(S.page!=="delta"&&S.viewer){S.viewer.dispose();S.viewer=null}originalRenderContent();if(S.page==="planning")bindDragDrop();if(S.page==="design")wireDesign()};
boot();
