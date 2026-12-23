const JSZIP_URL="https://esm.sh/jszip@3.10.1";
let zipPromise;
async function getZip(){if(!zipPromise)zipPromise=import(JSZIP_URL).then(m=>m.default||m);return zipPromise}
function locals(node,name){return Array.from(node?.getElementsByTagName("*")||[]).filter(x=>(x.localName||x.nodeName).split(":").pop().toLowerCase()===name.toLowerCase())}
function local(node,name){return locals(node,name)[0]}
function value(node,name){return String(local(node,name)?.textContent||"").trim()}
function parseXml(text){const d=new DOMParser().parseFromString(text,"application/xml");if(d.querySelector("parsererror"))throw new Error("BCF XML bevat een parsefout.");return d}
function uuid(){return globalThis.crypto?.randomUUID?.()||"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)})}
function escXml(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}
export async function importBcfFile(file){
 if(!file||!(/\.bcf$/i.test(file.name)||/\.zip$/i.test(file.name)))throw new Error("Selecteer een .bcf- of .zip-bestand.");
 const JSZip=await getZip(),zip=await JSZip.loadAsync(file),paths=Object.keys(zip.files).filter(p=>!zip.files[p].dir&&/\/markup\.bcf$/i.test(p));
 if(!paths.length)throw new Error("Geen markup.bcf-topics gevonden. Dit lijkt geen BCF ZIP-container.");
 const issues=[];
 for(const path of paths){
  const folder=path.slice(0,path.lastIndexOf("/")+1),xml=await zip.file(path).async("text"),doc=parseXml(xml),topic=local(doc,"Topic");
  if(!topic)continue;
  const topicGuid=topic.getAttribute("Guid")||uuid(),title=value(topic,"Title")||"BCF-issue",description=value(topic,"Description"),priority=value(topic,"Priority")||"Normaal",status=value(topic,"TopicStatus")||"Open",assignedTo=value(topic,"AssignedTo");
  const objectIds=[];
  for(const vp of locals(doc,"ViewPoint")){
   const vpFile=vp.textContent?.trim();
   if(!vpFile||!zip.file(folder+vpFile))continue;
   const vdoc=parseXml(await zip.file(folder+vpFile).async("text"));
   for(const selection of locals(vdoc,"Selection"))for(const component of locals(selection,"Component")){
    const guid=component.getAttribute("IfcGuid");if(guid&&!objectIds.includes(guid))objectIds.push(guid);
   }
  }
  issues.push({id:"bcf-"+topicGuid,topicGuid,title,description,priority,status,assignedTo,objectId:objectIds[0]||"",objectIds,objectName:"",ifcType:"",revision:"",source:"BCF-import",releaseAllowed:false});
 }
 if(!issues.length)throw new Error("Geen bruikbare BCF-topics aangetroffen.");
 return issues;
}
export async function exportBcfFile(issues){
 if(!Array.isArray(issues)||!issues.length)throw new Error("Er zijn geen issues om te exporteren.");
 const JSZip=await getZip(),zip=new JSZip();
 zip.file("bcf.version",'<?xml version="1.0" encoding="UTF-8"?><Version VersionId="2.1"/>');
 zip.file("project.bcfp",'<?xml version="1.0" encoding="UTF-8"?><ProjectExtension/>');
 for(const issue of issues){
  const topicGuid=issue.topicGuid||uuid(),viewGuid=uuid(),folder=topicGuid+"/",created=issue.createdAt||new Date().toISOString();
  const topicStatus=issue.status==="Gesloten"?"Closed":issue.status==="In behandeling"?"In Progress":issue.status||"Open";
  const markup='<?xml version="1.0" encoding="UTF-8"?>'+
   '<Markup><Header/><Topic Guid="'+escXml(topicGuid)+'" TopicType="Issue" TopicStatus="'+escXml(topicStatus)+'">'+
   '<Title>'+escXml(issue.title)+'</Title><Priority>'+escXml(issue.priority||"Normal")+'</Priority><Index>0</Index>'+
   '<CreationDate>'+escXml(created)+'</CreationDate><CreationAuthor>'+escXml(issue.createdBy||"Thimo365")+'</CreationAuthor>'+
   '<ModifiedDate>'+escXml(issue.updatedAt||created)+'</ModifiedDate><ModifiedAuthor>'+escXml(issue.createdBy||"Thimo365")+'</ModifiedAuthor>'+
   (issue.assignedTo?'<AssignedTo>'+escXml(issue.assignedTo)+'</AssignedTo>':'')+
   '<Description>'+escXml(issue.description||"")+'</Description></Topic>'+
   '<Viewpoints><ViewPoint Guid="'+escXml(viewGuid)+'">viewpoint.bcfv</ViewPoint></Viewpoints></Markup>';
  const componentIds=Array.isArray(issue.objectIds)&&issue.objectIds.length?issue.objectIds:(issue.objectId?[issue.objectId]:[]);
  const selection=componentIds.length?'<Selection>'+componentIds.map(guid=>'<Component IfcGuid="'+escXml(guid)+'"/>').join("")+'</Selection>':'<Selection/>';
  const viewpoint='<?xml version="1.0" encoding="UTF-8"?>'+
   '<VisualizationInfo Guid="'+escXml(viewGuid)+'"><Components>'+selection+'</Components>'+
   '<PerspectiveCamera><CameraViewPoint><X>0</X><Y>0</Y><Z>0</Z></CameraViewPoint>'+
   '<CameraDirection><X>0</X><Y>0</Y><Z>1</Z></CameraDirection><CameraUpVector><X>0</X><Y>1</Y><Z>0</Z></CameraUpVector>'+
   '<FieldOfView>60</FieldOfView><AspectRatio>1.7777778</AspectRatio></PerspectiveCamera></VisualizationInfo>';
  zip.file(folder+"markup.bcf",markup);zip.file(folder+"viewpoint.bcfv",viewpoint);
 }
 return zip.generateAsync({type:"blob",mimeType:"application/zip",compression:"DEFLATE"});
}
