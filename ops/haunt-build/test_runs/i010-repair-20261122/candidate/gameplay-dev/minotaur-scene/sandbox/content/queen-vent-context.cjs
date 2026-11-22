'use strict';
// Pure canonical geometry predicate shared by the standalone ward and adapter.
// Returns the stable fixture object from the frozen source data, never a copy.
const {layouts}=require('../contract.cjs');
const {devFixtures}=require('./web-haunt-definitions.json');
const approved=new Map(layouts.map(room=>[room.roomId,{schema:room.schemaVersion,frame:room.frameId,graph:JSON.stringify(room.graph),placements:JSON.stringify(room.placements)}]));
const nodes=Object.freeze(['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth']);
function fixtureForRoom(room){
 const canonical=approved.get(room?.roomId),fixture=devFixtures.find(x=>x.roomId===room?.roomId&&x.fixtureOnly===true&&x.simulated===true);let graph,placements;
 try{graph=JSON.stringify(room?.graph);placements=JSON.stringify(room?.placements);}catch{return null;}
 if(!canonical||!fixture||room.schemaVersion!==canonical.schema||room.frameId!==canonical.frame||!Number.isSafeInteger(room.revision)||room.revision<0||graph!==canonical.graph||placements!==canonical.placements)return null;
 for(const node of nodes){const anchor=room.anchors?.find(x=>x.id===node);if(!anchor||JSON.stringify(anchor.position)!==JSON.stringify(fixture.nodes[node])||room.placements?.[node]!==node)return null;}
 return fixture;
}
module.exports={fixtureForRoom};
