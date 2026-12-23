const WEB_IFC_VERSION = "0.0.81";
let apiPromise;
let threePromise;
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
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
async function getThree() {
  if (!threePromise) threePromise = import("https://esm.sh/three@0.180.0");
  return threePromise;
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
function makeToolbar(stage) {
  const bar = document.createElement("div");
  bar.className = "ifc-viewer-toolbar";
  bar.style.cssText = "position:absolute;z-index:4;top:12px;right:12px;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end";
  for (const [action, label] of [["home","Passend"],["wire","Draadmodel"],["fit","Zoom selectie"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.viewerAction = action; b.textContent = label;
    b.style.cssText = "border:1px solid #536176;background:#1e293bcc;color:#f8fafc;border-radius:8px;padding:7px 10px;font:12px system-ui;cursor:pointer";
    bar.append(b);
  }
  stage.append(bar);
  return bar;
}
export async function renderIfcViewer(container, file, onSelect = () => {}, onProgress = () => {}) {
  if (!file) throw new Error("Kies eerst een IFC-bestand.");
  if (!container || !container.isConnected) throw new Error("De 3D-viewer is niet zichtbaar op de pagina.");
  onProgress("3D-engine laden…");
  const [THREE, api] = await Promise.all([getThree(), getApi()]);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let modelID = -1, renderer = null, animationFrame = 0, observer = null, disposed = false;
  const geometries = new Set(), materials = new Set();
  try {
    modelID = api.OpenModel(bytes);
    if (modelID < 0) throw new Error("De IFC-engine kan dit model niet openen.");
    container.innerHTML = '<div class="ifc-viewer-stage" style="position:relative;width:100%;height:560px;min-height:400px;background:#111b2b;border-radius:14px;overflow:hidden"><div class="ifc-viewer-loading" style="position:absolute;z-index:3;top:14px;left:16px;right:180px;color:#dbeafe;font:13px system-ui">Model wordt voorbereid…</div><div class="ifc-viewer-selection" style="position:absolute;z-index:3;bottom:12px;left:14px;right:14px;color:#e5e7eb;background:#101827dd;padding:10px 12px;border-radius:9px;font:12px system-ui">Klik op een object om het te selecteren. Sleep om te draaien.</div></div>';
    const stage = container.querySelector(".ifc-viewer-stage");
    const loading = stage.querySelector(".ifc-viewer-loading");
    const selection = stage.querySelector(".ifc-viewer-selection");
    makeToolbar(stage);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111b2b);
    const camera = new THREE.PerspectiveCamera(42, Math.max(1,stage.clientWidth)/Math.max(1,stage.clientHeight), 0.01, 1e9);
    const rendererOptions = {antialias:true,alpha:false,powerPreference:"high-performance",stencil:false,depth:true};
    renderer = new THREE.WebGLRenderer(rendererOptions);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(Math.max(1,stage.clientWidth), Math.max(1,stage.clientHeight));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none;cursor:grab";
    stage.prepend(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff,0x34445b,2.0));
    const key = new THREE.DirectionalLight(0xffffff,2.1); key.position.set(1,2,1); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff,0.7); fill.position.set(-1,0.5,-1); scene.add(fill);
    const modelGroup = new THREE.Group(); scene.add(modelGroup);
    const grid = new THREE.GridHelper(100,50,0x64748b,0x334155); scene.add(grid);
    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const selectable = [], elementByExpress = new Map();
    let selected = null, wireframe = false, rotating = false, moved = false, downX = 0, downY = 0, lastX = 0, lastY = 0, panning = false;
    let theta = Math.PI / 4, phi = Math.PI / 3, distance = 80;
    const target = new THREE.Vector3();
    const maxElements = 12000;
    const types = api.GetAllTypesOfModel(modelID) || [];
    const elements = [];
    for (const type of types) {
      if (!api.IsIfcElement(type.typeID)) continue;
      for (const expressID of vecItems(api.GetLineIDsWithType(modelID,type.typeID,true))) {
        elements.push({expressID,typeName:type.typeName});
        if (elements.length >= maxElements) break;
      }
      if (elements.length >= maxElements) break;
    }
    if (!elements.length) throw new Error("Dit IFC-model bevat geen herkenbare IfcElement-objecten.");
    onProgress(elements.length + " IFC-objecten gevonden. 3D-geometrie wordt opgebouwd…");
    const yieldEvery = 12;
    let meshCount = 0, skipped = 0;
    for (let n=0; n<elements.length; n++) {
      if (disposed) throw new Error("3D-opbouw is geannuleerd.");
      const item = elements[n];
      let flat;
      try { flat = api.GetFlatMesh(modelID,item.expressID); }
      catch { skipped++; continue; }
      for (const placed of vecItems(flat?.geometries)) {
        let geom;
        try {
          geom = api.GetGeometry(modelID,placed.geometryExpressID);
          const vertexData = api.GetVertexArray(geom.GetVertexData(),geom.GetVertexDataSize());
          const indexData = api.GetIndexArray(geom.GetIndexData(),geom.GetIndexDataSize());
          if (!vertexData?.length || !indexData?.length) { skipped++; continue; }
          const vertexCount = Math.floor(vertexData.length / 6);
          const positions = new Float32Array(vertexCount * 3);
          const normals = new Float32Array(vertexCount * 3);
          for (let k=0;k<vertexCount;k++) {
            const src=k*6,dst=k*3;
            positions[dst]=vertexData[src]; positions[dst+1]=vertexData[src+1]; positions[dst+2]=vertexData[src+2];
            normals[dst]=vertexData[src+3]; normals[dst+1]=vertexData[src+4]; normals[dst+2]=vertexData[src+5];
          }
          const buffer = new THREE.BufferGeometry();
          buffer.setAttribute("position",new THREE.BufferAttribute(positions,3));
          buffer.setAttribute("normal",new THREE.BufferAttribute(normals,3));
          buffer.setIndex(Array.from(indexData));
          buffer.computeBoundingSphere();
          const color = placed.color || {x:0.72,y:0.78,z:0.86,w:1};
          const mat = new THREE.MeshStandardMaterial({
            color:new THREE.Color(Number(color.x??0.72),Number(color.y??0.78),Number(color.z??0.86)),
            transparent:Number(color.w??1)<0.999,opacity:Number(color.w??1),side:THREE.DoubleSide,
            roughness:0.82,metalness:0.02
          });
          const mesh = new THREE.Mesh(buffer,mat);
          const transform = placed.flatTransformation;
          if (!transform || transform.length !== 16) { buffer.dispose(); mat.dispose(); skipped++; continue; }
          mesh.matrix.fromArray(Array.from(transform));
          mesh.matrixAutoUpdate = false;
          mesh.userData.expressID = item.expressID;
          mesh.userData.ifcType = item.typeName;
          mesh.userData.baseMaterial = mat;
          modelGroup.add(mesh); selectable.push(mesh); geometries.add(buffer); materials.add(mat); meshCount++;
          elementByExpress.set(item.expressID,item.typeName);
        } catch { skipped++; }
        finally { if (geom?.delete) geom.delete(); }
      }
      if (n % yieldEvery === 0 || n === elements.length-1) {
        const pct = Math.round(((n+1)/elements.length)*100);
        onProgress("3D-geometrie opbouwen: " + pct + "% · " + meshCount + " onderdelen");
        await nextFrame();
      }
    }
    if (!meshCount) throw new Error("Er is geen renderbare geometrie gevonden. Controleer of het IFC-bestand geometrische Representations bevat.");
    const bounds = new THREE.Box3().setFromObject(modelGroup);
    if (bounds.isEmpty()) throw new Error("De geometrie is geladen, maar het model heeft geen bruikbare afmetingen.");
    const center = bounds.getCenter(new THREE.Vector3());
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius,0.5);
    modelGroup.position.sub(center);
    target.set(0,0,0);
    distance = Math.max(radius*2.7,2);
    grid.scale.setScalar(Math.max(radius/50,0.01));
    grid.position.y = -radius*0.52;
    const fitCamera = () => {
      camera.position.set(
        target.x + distance*Math.sin(phi)*Math.cos(theta),
        target.y + distance*Math.cos(phi),
        target.z + distance*Math.sin(phi)*Math.sin(theta)
      );
      camera.near = Math.max(0.001,distance/100000);
      camera.far = Math.max(distance*100,1000);
      camera.updateProjectionMatrix();
      camera.lookAt(target);
    };
    fitCamera();
    const restoreSelected = () => {
      if (!selected) return;
      selected.material = selected.userData.baseMaterial;
      selected = null;
    };
    const selectAt = event => {
      const rect=renderer.domElement.getBoundingClientRect();
      pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
      pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      const hit=raycaster.intersectObjects(selectable,false)[0];
      restoreSelected();
      if (!hit) { selection.textContent="Geen object geraakt. Klik op een element in het model."; onSelect(null); return; }
      selected=hit.object;
      const highlight=selected.userData.baseMaterial.clone();
      highlight.emissive=new THREE.Color(0x1769d2); highlight.emissiveIntensity=0.55;
      highlight.wireframe=wireframe; selected.material=highlight; materials.add(highlight);
      const expressID=selected.userData.expressID;
      const line=api.GetLine(modelID,expressID,true,false)||{};
      const info={expressID,ifcType:selected.userData.ifcType,globalId:simple(line.GlobalId),name:simple(line.Name)||simple(line.ObjectType)||selected.userData.ifcType};
      selection.textContent=info.name+" · "+info.ifcType+" · ExpressID "+expressID+(info.globalId?" · "+info.globalId:"");
      onSelect(info);
    };
    const canvas=renderer.domElement;
    canvas.addEventListener("pointerdown",e=>{
      if(e.button!==0&&e.button!==1)return;
      rotating=e.button===0&&!e.shiftKey; panning=e.button===1||e.shiftKey;
      moved=false;downX=lastX=e.clientX;downY=lastY=e.clientY;
      canvas.setPointerCapture(e.pointerId);canvas.style.cursor="grabbing";
    });
    canvas.addEventListener("pointermove",e=>{
      if(!rotating&&!panning)return;
      const dx=e.clientX-lastX,dy=e.clientY-lastY;
      if(Math.abs(e.clientX-downX)+Math.abs(e.clientY-downY)>3)moved=true;
      lastX=e.clientX;lastY=e.clientY;
      if(rotating){theta-=dx*0.006;phi=Math.max(0.08,Math.min(Math.PI-0.08,phi+dy*0.006));fitCamera();}
      if(panning){const scale=distance/Math.max(300,stage.clientHeight);const right=new THREE.Vector3().subVectors(camera.position,target).cross(camera.up).normalize();const up=new THREE.Vector3().crossVectors(right,new THREE.Vector3().subVectors(camera.position,target).normalize()).normalize();target.addScaledVector(right,-dx*scale);target.addScaledVector(up,dy*scale);fitCamera();}
    });
    canvas.addEventListener("pointerup",e=>{rotating=false;panning=false;canvas.style.cursor="grab";if(!moved&&e.button===0)selectAt(e)});
    canvas.addEventListener("pointercancel",()=>{rotating=false;panning=false;canvas.style.cursor="grab"});
    canvas.addEventListener("wheel",e=>{e.preventDefault();distance=Math.max(radius*0.04,Math.min(radius*40,distance*Math.exp(e.deltaY*0.001)));fitCamera()},{passive:false});
    stage.querySelectorAll("[data-viewer-action]").forEach(b=>b.addEventListener("click",()=>{
      const action=b.dataset.viewerAction;
      if(action==="home"){theta=Math.PI/4;phi=Math.PI/3;target.set(0,0,0);distance=Math.max(radius*2.7,2);fitCamera()}
      if(action==="wire"){wireframe=!wireframe;for(const m of selectable)m.material.wireframe=wireframe;b.textContent=wireframe?"Vlak model":"Draadmodel"}
      if(action==="fit"&&selected){const box=new THREE.Box3().setFromObject(selected);const s=box.getBoundingSphere(new THREE.Sphere());target.copy(s.center).add(modelGroup.position);distance=Math.max(s.radius*4,1);fitCamera()}
    }));
    const resize=()=>{if(disposed||!renderer||!stage.isConnected)return;const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)};
    observer=new ResizeObserver(resize);observer.observe(stage);
    const animate=()=>{if(disposed)return;animationFrame=requestAnimationFrame(animate);renderer.render(scene,camera)};animate();
    loading.textContent=meshCount+" geometrische onderdelen · "+elements.length+" IFC-objecten · "+skipped+" onderdelen overgeslagen";
    return {
      meshCount,elementCount:elements.length,skipped,
      dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(animationFrame);observer?.disconnect();renderer?.dispose();scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose?.()});if(modelID>=0)api.CloseModel(modelID);renderer?.domElement.remove();}
    };
  } catch(error) {
    disposed=true;cancelAnimationFrame(animationFrame);observer?.disconnect();renderer?.dispose();
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
    if(modelID>=0)api.CloseModel(modelID);
    container.innerHTML="";
    throw error;
  }
}
