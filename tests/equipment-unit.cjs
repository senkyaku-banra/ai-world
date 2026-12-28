const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const ctx=vm.createContext({console});
for(const p of ["assets/v9/core.js","assets/v124/equipment.js","assets/v1012/rpg.js","assets/v113/local-assets.js","assets/v118/manual-assets.js","assets/v1013/player-status.js","assets/v123/progression.js"])vm.runInContext(fs.readFileSync(p,"utf8"),ctx,{filename:p});
vm.runInContext(`function npcKey(s){return str(s).normalize("NFKC").trim().toLowerCase();}function countTurns(){return 4;}function storyParts(){return [{action:"装備確認",story:"装備：武器：旧剣"}];}function namedExchangeInStory(){return false;}`,ctx);
const run=s=>JSON.parse(JSON.stringify(vm.runInContext(s,ctx)));
const r=run(`(()=>{
 const w={history:"",scene:{},info:{player:"筋力：20",npcs:[]},rpg:{items:[{name:"鉄の剣",qty:1,kind:"武器"},{name:"旧剣",qty:1},{name:"革鎧",qty:1}],wallet:[{currency:"金貨",amount:5}],equipment:[{slot:"武器",item:"旧剣"}]}};
 const gear=gearEdit(w,{original:"武器",slot:"武器",item:"鉄の剣",bonus:{str:5}});
 const a={...w,rpg:gear};const total=gearTotal(a),effective=gearEffective("20","str",total);
 let dup=false;try{gearEdit(a,{slot:"左手",item:"鉄の剣",bonus:{str:5}});}catch(e){dup=true;}
 const clear=gearEdit(a,{original:"武器",slot:"武器"});
 const reequipped=gearEdit({...a,rpg:clear},{original:"武器",slot:"武器",item:"鉄の剣",bonus:clear.items[0].bonus});
 const added=gearEdit(a,{slot:"頭",item:"鉄の兜",allowNew:true,bonus:{vit:3}});
 const stale=localAssetProposal(a);
 const renamed=gearEdit(a,{original:"武器",slot:"右手",item:"鉄の剣",bonus:{str:5}});
 const normalized=cleanRpg(reequipped,{});
 const next=clone(a);const issue=applyRpg(a,next,{story:"革鎧を装備した。金貨を支払った。",rpg:{moneyChanges:[{currency:"金貨",delta:-99,evidence:"金貨を支払った。"}],equipmentChanges:[{slot:"胴",item:"革鎧",evidence:"革鎧を装備した。"}]}});
 const next2=clone(a);const issue2=applyRpg(a,next2,{story:"金貨を1枚獲得した。存在しない剣を装備した。",rpg:{moneyChanges:[{currency:"金貨",delta:1,evidence:"金貨を1枚獲得した。"}],equipmentChanges:[{slot:"武器",item:"存在しない剣",evidence:"存在しない剣を装備した。"}]}});
 const next3=clone(a);const issue3=applyRpg(a,next3,{story:"鉄の剣を売却した。金貨を1枚獲得した。",rpg:{itemChanges:[{name:"鉄の剣",delta:-1,evidence:"鉄の剣を売却した。"}],moneyChanges:[{currency:"金貨",delta:1,evidence:"金貨を1枚獲得した。"}]}});
 const next4=clone(a);applyRpg(a,next4,{story:"装備：武器：旧剣"},true);
 const next5=clone(a);applyRpg(a,next5,{story:"装備：武器：旧剣"},false);
 const next6=clone(w);const issue6=applyRpg(w,next6,{story:"鉄 の 剣を装備した。",rpg:{equipmentChanges:[{slot:"メイン武器",item:"鉄 の 剣",evidence:"鉄 の 剣を装備した。"}]}});
 const unknown=clone(w);unknown.rpg.equipment=null;const first=clone(unknown);applyRpg(unknown,first,{story:"鉄の剣を装備した。",rpg:{equipmentChanges:[{slot:"武器",item:"鉄の剣",evidence:"鉄の剣を装備した。"}]}});
 return {gear,total,effective,dup,clear,reequipped,added,stale,renamed,normalized,issue,next:next.rpg,issue2,next2:next2.rpg,issue3,next3:next3.rpg,next4:next4.rpg,next5:next5.rpg,issue6,next6:next6.rpg,first:first.rpg};
})()`);
assert.equal(r.gear.equipment[0].item,"鉄の剣");assert.equal(r.gear.items[0].qty,1);assert.equal(r.total.str,5);assert.equal(r.effective,"25");assert.ok(r.dup);assert.equal(r.clear.equipment.length,0);assert.ok(r.clear.gearSlots.includes("武器"));assert.equal(r.reequipped.items[0].bonus.str,5);assert.equal(r.added.items.at(-1).name,"鉄の兜");assert.equal(r.stale.changes.length,0);assert.equal(r.renamed.equipment[0].slot,"右手");assert.deepEqual(r.normalized,r.reequipped);assert.ok(r.issue.includes("所持金"));assert.equal(r.next.wallet[0].amount,5);assert.equal(r.next.equipment.length,2);assert.ok(r.issue2.includes("装備"));assert.equal(r.next2.wallet[0].amount,6);assert.equal(r.next2.equipment[0].item,"鉄の剣");assert.ok(r.issue3.includes("装備"));assert.equal(r.next3.wallet[0].amount,5);assert.equal(r.next3.items[0].qty,1);assert.equal(r.next4.equipment[0].item,"旧剣");assert.equal(r.next5.equipment[0].item,"鉄の剣");assert.equal(r.issue6,"");assert.equal(r.next6.equipment[0].item,"鉄の剣");assert.equal(r.next6.equipment.length,1);assert.equal(r.first.equipment[0].item,"鉄の剣");
console.log("PASS: equip/unequip, custom slots, bonuses, no duplicate, manual registration, stale refresh, save roundtrip, independent transactions, protection of equipped stock, explicit fallback, safe alias, initial gear");
