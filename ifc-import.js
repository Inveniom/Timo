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
function valueOf(v) {
  if (v == null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.map(valueOf);
  if (typeof v === "object") {
    if (Object.prototype.hasOwnProperty.call(v, "value")) return valueOf(v.value);
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === "expressID" || k === "type") continue;
      const clean = valueOf(x);
      if (clean !== undefined && typeof clean !== "function") out[k] = clean;
    }
    return out;
  }
  return undefined;
}
function vectorItems(vector) {
  if (Array.isArray(vector)) return vector;
  if (vector && typeof vector.size === "function" && typeof vector.get === "function") {
    const items = [];
    for (let i = 0; i < vector.size(); i++) items.push(vector.get(i));
    return items;
  }
  if (vector && typeof vector.size === "number" && typeof vector.get === "function") {
    const items = [];
    for (let i = 0; i < vector.size; i++) items.push(vector.get(i));
    return items;
  }
  return [];
}
export async function importIfcFile(file, onProgress = () => {}) {
  if (!file || !/\.ifc$/i.test(file.name)) throw new Error("Selecteer een .ifc-bestand.");
  if (file.size > 250 * 1024 * 1024) throw new Error("Het IFC-bestand is groter dan 250 MB. Gebruik een kleinere export.");
  onProgress("IFC-engine laden…");
  const api = await getApi();
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress("IFC-model openen…");
  const modelID = api.OpenModel(bytes);
  if (modelID < 0) throw new Error("Dit IFC-bestand kon niet worden geopend. Controleer of het een geldige IFC-SPF-export is.");
  try {
    const schema = api.GetModelSchema(modelID);
    const types = api.GetAllTypesOfModel(modelID) || [];
    const objects = [];
    const seen = new Set();
    const maxObjects = 2000;
    for (const type of types) {
      if (!api.IsIfcElement(type.typeID)) continue;
      const ids = vectorItems(api.GetLineIDsWithType(modelID, type.typeID, true));
      for (const expressID of ids) {
        if (objects.length >= maxObjects) break;
        const line = api.GetLine(modelID, expressID, true, false) || {};
        const rawGuid = valueOf(line.GlobalId);
        const guid = typeof rawGuid === "string" ? rawGuid : "";
        const name = valueOf(line.Name) || valueOf(line.ObjectType) || type.typeName;
        const objectId = guid || "IFC-" + schema + "-" + expressID;
        if (seen.has(objectId)) continue;
        seen.add(objectId);
        const properties = {};
        for (const [key, raw] of Object.entries(line)) {
          if (["GlobalId", "Name", "ObjectType", "Description", "Tag", "OwnerHistory", "Representation", "ObjectPlacement"].includes(key)) continue;
          const val = valueOf(raw);
          if (val !== undefined && (typeof val !== "object" || val === null || Array.isArray(val))) properties[key] = val;
        }
        const propertySets = {};
        try {
          const psets = await api.properties.getPropertySets(modelID, Number(expressID), true, true);
          for (const pset of (Array.isArray(psets) ? psets : [])) {
            const psetName = String(valueOf(pset.Name) || "");
            if (!psetName) continue;
            const values = {};
            for (const prop of (Array.isArray(pset.HasProperties) ? pset.HasProperties : [])) {
              const propName = String(valueOf(prop.Name) || "");
              if (!propName) continue;
              const rawValue = prop.NominalValue ?? prop.Value ?? prop.ListValues;
              const propValue = valueOf(rawValue);
              if (propValue !== undefined) values[propName] = propValue;
            }
            if (Object.keys(values).length) propertySets[psetName] = values;
          }
        } catch (propertyError) {
          // Keep the IFC element even when a model's property relations are incomplete.
        }
        objects.push({
          objectId, globalId: guid || objectId, expressID: Number(expressID),
          ifcType: type.typeName, name: String(name),
          description: valueOf(line.Description) || "",
          tag: valueOf(line.Tag) || "", properties, propertySets
        });
      }
      if (objects.length >= maxObjects) break;
      if (objects.length && objects.length % 250 === 0) onProgress(objects.length + " objecten ingelezen…");
    }
    if (!objects.length) throw new Error("Het IFC-bestand bevat geen herkenbare IfcElement-objecten.");
    return { fileName: file.name, fileSize: file.size, schema, objectCount: objects.length, truncated: objects.length >= maxObjects, objects };
  } finally {
    api.CloseModel(modelID);
  }
}
