import test from "node:test";
import assert from "node:assert/strict";
import { validateIdsProfile } from "../ids-validator.js";

test("IDS property rules detect missing and incorrect IFC values",()=>{
 const profile={name:"Thimo test",specifications:[{name:"Walls",entities:["ifcwall"],rules:[
  {kind:"property",propertySet:"Pset_WallCommon",propertyName:"IsExternal",expected:"true",required:true},
  {kind:"property",propertySet:"Pset_WallCommon",propertyName:"FireRating",expected:"60min",required:true}
 ]}]};
 const objects=[
  {objectId:"wall-1",globalId:"wall-1",ifcType:"IfcWall",name:"Buitenwand",propertySets:{Pset_WallCommon:{IsExternal:true,FireRating:"60min"}}},
  {objectId:"wall-2",ifcType:"IfcWall",name:"Binnenwand",propertySets:{Pset_WallCommon:{IsExternal:false}}}
 ];
 const report=validateIdsProfile(objects,profile);
 assert.equal(report.total,2);assert.equal(report.passed,1);assert.equal(report.failed,1);
 assert.match(report.results[1].failures.join(" "),/Ontbreekt/);
 assert.match(report.results[1].failures.join(" "),/verwacht/);
});
