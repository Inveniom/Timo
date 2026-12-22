const WEB_IFC_VERSION = "0.0.81";
let apiPromise;
async function getApi() {
  if (!apiPromise) apiPromise = (async () => {
    const mod = await import("https://esm.sh/web-ifc@" + WEB_IFC_VERSION);
    const api = new mod.IfcAPI();
    api.SetWasmPath("https://cdn.jsdelivr.net/npm/web-ifc@" + WEB_IFC_VERSION + "/");
    await api.Init(undefined, true);
    return api;
  })();
  return apiPromise;
}
function vecItems(v) {
  const n = typeof v?.size === "function" ? v.size() : Number(v?.size || 0);
  const out = [];
  for (let i = 0; i < n; i++) out.push(v.get(i));
  return out;
}
function simple(v) {
  if (v == null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "object" && "value" in v) return simple(v.value);
  return "";
}
export async function renderIfcViewer(container, file, onSelect = () => {}, onProgress = () => {}) {
  if (!file) throw new Error("Kies eerst een IFC-bestand.");
  const THREE = await import("https://esm.sh/three@0.180.0");
  const api = await getApi();
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress("3D-model openen…");
  const modelID = api.OpenModel(bytes);
  if (modelID < 0) throw new Error("IFC-model kon niet worden geopend.");
  let renderer, animationFrame, observer;
  try {
    container.innerHTML = '<div class="ifc-viewer-stage" style="position:relative;width:100%;height:520px;min-height:360px;background:#111b2b;border-radius:14px;overflow:hidden"><div class="ifc-viewer-loading" style="position:absolute;z-index:2;top:14px;left:16px;color:#dbeafe;font:13px system-ui">Geometrie wordt opgebouwd…</div><div class="ifc-viewer-selection" style="position:absolute;z-index:2;bottom:12px;left:14px;right:14px;color:#e5e7eb;background:#101827cc;padding:10px 12px;border-radius:9px;font:12px system-ui">Klik op een object om het te selecteren.</div></div>';
    const stage = container.querySelector(".ifc-viewer-stage");
    const loading = container.querySelector(".ifc-viewer-loading");
    const selection = container.querySelector(".ifc-viewer-selection");
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111b2b);
    const camera = new THREE.PerspectiveCamera(45, stage.clientWidth / stage.clientHeight, 0.1, 1000000);
    camera.position.set(30, 25, 30);
    renderer = new THREE.WebGLRenderer({antialias:true,alpha:false});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    stage.prepend(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab";
    scene.add(new THREE.HemisphereLight(0xffffff,0x334155,2.1));
    const key = new THREE.DirectionalLight(0xffffff,2.2); key.position.set(30,50,20); scene.add(key);
    const group = new THREE.Group(); scene.add(group);
    const grid = new THREE.GridHelper(100,50,0x64748b,0x334155); grid.position.y=-0.02; scene.add(grid);
    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const selectable = [];
    let selected = null, dragging = false, moved = false, lastX=0,lastY=0, downX=0,downY=0;
    const maxMeshes = 1400;
    let meshCount = 0;
    const allTypes = api.GetAllTypesOfModel(modelID) || [];
    const elements = [];
    for (const type of allTypes) {
      if (!api.IsIfcElement(type.typeID)) continue;
      for (const expressID of vecItems(api.GetLineIDsWithType(modelID,type.typeID,true))) {
        elements.push({expressID,typeName:type.typeName});
        if(elements.length>=maxMeshes) break;
      }
      if(elements.length>=maxMeshes) break;
    }
    const names = new Map(elements.map(x=>[x.expressID,x.typeName]));
    onProgress(elements.length+" IFC-elementen gevonden; geometrie wordt geladen…");
    for (let n=0;n<elements.length;n++) {
      const item=elements[n];
      let flat;
      try { flat=api.GetFlatMesh(modelID,item.expressID); } catch { continue; }
      for (const placed of vecItems(flat.geometries)) {
        let geom;
        try {
          geom=api.GetGeometry(modelID,placed.geometryExpressID);
          const verts=api.GetVertexArray(geom.GetVertexData(),geom.GetVertexDataSize());
          const indices=api.GetIndexArray(geom.GetIndexData(),geom.GetIndexDataSize());
          const positions=new Float32Array(verts.length/2), normals=new Float32Array(verts.length/2);
          for(let k=0;k+5<verts.length;k+=6){
            const j=(k/6)*3;
            positions[j]=verts[k]; positions[j+1]=verts[k+1]; positions[j+2]=verts[k+2];
            normals[j]=verts[k+3]; normals[j+1]=verts[k+4]; normals[j+2]=verts[k+5];
          }
          const buffer=new THREE.BufferGeometry();
          buffer.setAttribute("position",new THREE.BufferAttribute(positions,3));
          buffer.setAttribute("normal",new THREE.BufferAttribute(normals,3));
          buffer.setIndex(new THREE.BufferAttribute(indices,1));
          const c=placed.color||{x:0.72,y:0.78,z:0.86,w:1};
          const material=new THREE.MeshStandardMaterial({color:new THREE.Color(c.x,c.y,c.z),transparent:c.w<1,opacity:c.w??1,side:THREE.DoubleSide,roughness:0.82});
          const object=new THREE.Mesh(buffer,material);
          object.matrix.fromArray(placed.flatTransformation);
          object.matrixAutoUpdate=false;
          object.userData.expressID=item.expressID;
          object.userData.ifcType=names.get(item.expressID)||"IfcElement";
          group.add(object); selectable.push(object); meshCount++;
        } catch(e) { /* skip malformed individual geometry */ }
        finally { if(geom?.delete) geom.delete(); }
      }
      if(n%80===0) onProgress("3D-geometrie: "+(n+1)+" / "+elements.length+" elementen…");
    }
    if(!meshCount) throw new Error("Er is geen renderbare geometrie gevonden in dit IFC-bestand.");
    const bounds=new THREE.Box3().setFromObject(group);
    const sphere=bounds.getBoundingSphere(new THREE.Sphere());
    const radius=Math.max(sphere.radius,1);
    camera.position.set(sphere.center.x+radius*1.7,sphere.center.y+radius*1.3,sphere.center.z+radius*1.7);
    camera.near=Math.max(0.01,radius/10000); camera.far=radius*100; camera.updateProjectionMatrix();
    const target=sphere.center.clone();
    const originalMaterials=new Map(selectable.map(o=>[o,o.material]));
    const restore=()=>{if(selected){selected.material=originalMaterials.get(selected);selected=null;}};
    const pick=(event)=>{
      const rect=renderer.domElement.getBoundingClientRect();
      pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
      pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      const hit=raycaster.intersectObjects(selectable,false)[0];
      restore();
      if(hit){
        selected=hit.object;
        selected.material=originalMaterials.get(selected).clone();
        selected.material.emissive=new THREE.Color(0x1d8cff);
        selected.material.emissiveIntensity=0.65;
        const expressID=selected.userData.expressID;
        const line=api.GetLine(modelID,expressID,true,false)||{};
        const info={expressID,ifcType:selected.userData.ifcType,globalId:simple(line.GlobalId),name:simple(line.Name)||selected.userData.ifcType};
        selection.textContent=info.name+" · "+info.ifcType+" · ExpressID "+expressID+(info.globalId?" · GlobalId "+info.globalId:"");
        onSelect(info);
      } else {
        selection.textContent="Klik op een object om het te selecteren.";
        onSelect(null);
      }
    };
    renderer.domElement.addEventListener("pointerdown",e=>{dragging=true;moved=false;lastX=downX=e.clientX;lastY=downY=e.clientY;renderer.domElement.setPointerCapture(e.pointerId);renderer.domElement.style.cursor="grabbing"});
    renderer.domElement.addEventListener("pointermove",e=>{
      if(!dragging)return;
      const dx=e.clientX-lastX,dy=e.clientY-lastY;
      if(Math.abs(e.clientX-downX)+Math.abs(e.clientY-downY)>4)moved=true;
      lastX=e.clientX;lastY=e.clientY;
      if(moved){group.rotation.y+=dx*0.006;group.rotation.x+=dy*0.006;}
    });
    renderer.domElement.addEventListener("pointerup",e=>{dragging=false;renderer.domElement.style.cursor="grab";if(!moved)pick(e)});
    renderer.domElement.addEventListener("wheel",e=>{e.preventDefault();camera.position.sub(target).multiplyScalar(e.deltaY>0?1.08:0.92).add(target)},{passive:false});
    const resize=()=>{if(!renderer||!stage.isConnected)return;camera.aspect=stage.clientWidth/stage.clientHeight;camera.updateProjectionMatrix();renderer.setSize(stage.clientWidth,stage.clientHeight)};
    observer=new ResizeObserver(resize);observer.observe(stage);
    const animate=()=>{animationFrame=requestAnimationFrame(animate);renderer.render(scene,camera)};animate();
    loading.textContent=meshCount+" geometrische onderdelen · "+elements.length+" elementen · slepen = draaien · scroll = zoomen";
    return {meshCount,elementCount:elements.length,dispose(){cancelAnimationFrame(animationFrame);observer?.disconnect();renderer?.dispose();scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose?.()});renderer?.domElement.remove();api.CloseModel(modelID)}};
  } catch(e) {
    if(animationFrame)cancelAnimationFrame(animationFrame);
    observer?.disconnect();renderer?.dispose();api.CloseModel(modelID);container.innerHTML="";
    throw e;
  }
}
