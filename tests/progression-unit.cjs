const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const ctx=vm.createContext({console,TextEncoder,TextDecoder});
for(const path of ["assets/v9/core.js","assets/v1013/player-status.js","assets/v123/progression.js","assets/v111/storage.js"]){vm.runInContext(fs.readFileSync(path,"utf8"),ctx,{filename:path});}
const run=s=>JSON.parse(JSON.stringify(vm.runInContext(s,ctx)));
vm.runInContext(`
function npcKey(v){return str(v).normalize("NFKC").trim().toLowerCase();}
function countTurns(){return 0;}
function cleanRpg(){return {};}
function cleanExtras(){return {};}
function cleanSocialPosts(){return [];}
function cleanPhone(){return {};}
function cleanAppraisals(){return [];}
function cleanDialogueMoods(){return [];}
function cleanGacha(){return {};}
function cleanTimeFlow(){return {};}
function cleanPlannedNpcs(){return [];}
`,ctx);
const r=run(`(()=>{
const legacy=normalizeWork({id:"legacy",title:"魔物転生 ～弱肉強食の世界で魔族の王へ～",history:"",info:{player:"名前：テスト\\nレベル：9\\n経験値：850 / 900\\nHP：100 / 120\\nMP：50\\n筋力：20\\nスキル：万象捕食｜吸収"}});
const next=clone(legacy);
const story="魔物を倒した。捕食を終えた。";
const events=[{kind:"normal",evidence:"魔物を倒した。"},{kind:"normal",evidence:"魔物を倒した。"},{kind:"boss",evidence:"魔物を倒した。"},{kind:"capture",evidence:"捕食を終えた。"},{kind:"quest",evidence:"ない根拠"}];
const out=xpAward(legacy,next,{story,xpEvents:events});
const slot=cleanState(cleanState(next,true),true),cp=cleanState(legacy);
const muted=clone(legacy),no=xpAward(legacy,muted,{story,xpEvents:events},false);
const regen=xpAward(legacy,clone(legacy),{story,xpEvents:events});
const nr=normalizeWork({id:"new",title:"現代",info:{player:"レベル：制度なし"}});
const reload=normalizeWork(next);
const packed=decodeSavedDb(encodeCompactSave({works:[next]}));
const disabled=normalizeWork({title:"無効",xpConfig:{enabled:false},info:{player:"レベル：4"}});
const d=clone(disabled),dResult=xpAward(disabled,d,{story,xpEvents:events});
return {legacy:legacy.progression,config:legacy.xpConfig,out,progress:next.progression,player:playerCardData(next.info.player),slot:slot.progression,cp:cp.progression,muted:no,regen,nrEnabled:xpEnabled(nr),reload:reload.progression,packed:packed.works[0].progression,disabledResult:dResult,disabledSame:JSON.stringify(disabled)===JSON.stringify(d)};
})()`);
assert.equal(r.legacy.level,9);assert.equal(r.config.multiplier,3);assert.equal(r.out.amount,405);assert.equal(r.progress.level,10);assert.equal(r.progress.xp,355);assert.equal(r.player.hp,"130 / 150");assert.equal(r.player.mp,"65");assert.equal(r.player.str,"28");assert.equal(r.player.skills[0].name,"万象捕食");assert.equal(r.out.unlocked[0].name,"ホブゴブリン");assert.deepEqual(r.slot,r.progress);assert.deepEqual(r.cp,r.legacy);assert.equal(r.muted.amount,0);assert.equal(r.regen.amount,405);assert.equal(r.nrEnabled,false);assert.deepEqual(r.reload,r.progress);assert.deepEqual(r.packed,r.progress);assert.equal(r.disabledResult,null);assert.equal(r.disabledSame,true);
assert.deepEqual(run('xpAdvance({level:1,xp:90,needed:100,last:""},650)'),{state:{level:4,xp:140,needed:400,last:""},count:3});
console.log("PASS: legacy save, duplicate events, invalid evidence, multiple levels, growth, skill retention, evolution, slot/checkpoint, regeneration, enable/disable, storage round trip");
