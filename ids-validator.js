const localName = node => String(node?.localName || node?.nodeName || "").split(":").pop().toLowerCase();
function children(node,name){return Array.from(node?.children||[]).filter(x=>localName(x)===name.toLowerCase())}
function descendants(node,name){return Array.from(node?.getElementsByTagName("*")||[]).filter(x=>localName(x)===name.toLowerCase())}
function simple(node){if(!node)return "";const s=descendants(node,"simpleValue")[0];return String(s?.textContent||node.textContent||"").trim()}
export function parseIdsXml(xmlText){
 if(typeof DOMParser==="undefined")throw new Error("IDS XML kan alleen in een browser worden ingelezen.");
 const doc=new DOMParser().parseFromString(String(xmlText),"application/xml");
 if(doc.querySelector("parsererror"))throw new Error("Het IDS-bestand bevat ongeldige XML.");
 const root=doc.documentElement;if(localName(root)!=="ids")throw new Error("Dit XML-bestand is geen buildingSMART IDS-bestand.");
 const specs=descendants(root,"specification").map((spec,i)=>{
  const applicability=children(spec,"applicability")[0],requirements=children(spec,"requirements")[0];
  const entityNodes=descendants(applicability,"entity");
  const entities=entityNodes.map(n=>simple(children(n,"name")[0])).filter(Boolean).map(x=>x.toLowerCase());
  const rules=[];
  for(const p of descendants(requirements,"property")){
   const pset=simple(children(p,"propertySet")[0]),name=simple(children(p,"baseName")[0]),valueNode=children(p,"value")[0];
   if(!pset||!name)continue;
   rules.push({kind:"property",propertySet:pset,propertyName:name,expected:valueNode?simple(valueNode):null,required:true});
  }
  for(const attr of descendants(requirements,"attribute")){
   const name=simple(children(attr,"name")[0]),valueNode=children(attr,"value")[0];
   if(name)rules.push({kind:"attribute",propertyName:name,expected:valueNode?simple(valueNode):null,required:true});
  }
  return {id:"ids-spec-"+(i+1),name:spec.getAttribute("name")||"Specificatie "+(i+1),entities,rules};
 }).filter(x=>x.rules.length);
 if(!specs.length)throw new Error("Geen ondersteunde IDS-specificaties gevonden. Deze eerste versie ondersteunt entity-toepassing en property-/attribute-eisen.");
 return {name:descendants(root,"title")[0]?.textContent?.trim()||"IDS-profiel",specifications:specs,source:"IDS XML",unsupported:descendants(root,"material").length+descendants(root,"classification").length+descendants(root,"partOf").length};
}
function normalized(v){return String(v??"").trim().toLowerCase()}
export function validateIdsProfile(objects,profile){
 if(!Array.isArray(objects)||!profile?.specifications?.length)throw new Error("Importeer eerst IFC-objecten en een IDS-bestand.");
 const results=[];
 for(const spec of profile.specifications){
  const applicable=objects.filter(o=>!spec.entities.length||spec.entities.includes(normalized(o.ifcType)));
  for(const obj of applicable){
   const failures=[];
   for(const rule of spec.rules){
    let actual;
    if(rule.kind==="attribute")actual=obj[rule.propertyName]??obj.properties?.[rule.propertyName];
    else actual=obj.propertySets?.[rule.propertySet]?.[rule.propertyName]??obj.properties?.[rule.propertySet+"."+rule.propertyName];
    if(rule.required&&(actual===undefined||actual===null||actual===""))failures.push("Ontbreekt: "+(rule.propertySet?rule.propertySet+".":"")+rule.propertyName);
    else if(rule.expected!==null&&rule.expected!==""&&actual!==undefined&&normalized(actual)!==normalized(rule.expected))failures.push("Waarde "+(rule.propertySet?rule.propertySet+".":"")+rule.propertyName+" is '"+String(actual)+"', verwacht '"+rule.expected+"'");
   }
   results.push({specification:spec.name,objectId:obj.globalId||obj.objectId||String(obj.expressID||""),name:obj.name||obj.objectId||"IFC-object",ifcType:obj.ifcType||"",passed:failures.length===0,failures});
  }
 }
 const failed=results.filter(x=>!x.passed).length;
 return {profile:profile.name,total:results.length,passed:results.length-failed,failed,results,unsupported:profile.unsupported||0};
}
