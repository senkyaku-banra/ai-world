const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("index.html","utf8"),ids=new Map();
class Element{
 constructor(){this.children=[];this.dataset={};this.value="";this.classList={toggle(){},add(){},contains(){return false}};}
 addEventListener(){} replaceChildren(){this.children=[];} append(...v){this.children.push(...v);} appendChild(v){this.children.push(v);} setAttribute(){}
}
const ctx=vm.createContext({console,document:{getElementById(id){if(!ids.has(id))ids.set(id,new Element());return ids.get(id)},createElement(){return new Element()}}});
const run=s=>vm.runInContext(s,ctx);
for(const m of html.matchAll(/<script src="([^"?]+)/g))if(!/\/(startup|storage-health)\.js$/.test(m[1]))vm.runInContext(fs.readFileSync(m[1],"utf8"),ctx);
run('globalThis.w=normalizeWork({id:"new",title:"新しい異世界",setting:"魔法世界"});globalThis.old=clone(w);globalThis.turn="\\n\\n【あなた】\\n行動\\n\\n【物語】\\n結果";');
assert.equal(run('w.gacha.enabled'),false);
assert.equal(run('gachaStoryContext(w)'),"");
run('w.gacha=configureGacha(w.gacha,true,false,w.history);applyGachaClock(w)');
assert.equal(run('w.gacha.tickets'),1);assert.equal(run('w.scene.time'),"朝");
assert.equal(run('rollGachaRarity(false,()=>0.39)'),"N");
assert.equal(run('rollGachaRarity(false,()=>0.40)'),"R");
assert.equal(run('rollGachaRarity(false,()=>0.70)'),"SR");
assert.equal(run('rollGachaRarity(false,()=>0.90)'),"SSR");
assert.equal(run('rollGachaRarity(false,()=>0.98)'),"UR");
assert.equal(run('rollGachaRarity(true,()=>0)'),"UR");
run('w.history+=turn;applyGachaClock(w,true)');
assert.equal(run('w.scene.time'),"昼");
run('w.history+=turn;applyGachaClock(w,true)');
assert.equal(run('w.scene.time'),"夜");
run('w.history+=turn;applyGachaClock(w,true)');
assert.equal(run('w.scene.time'),"朝");assert.equal(run('w.scene.date'),"2日目");assert.equal(run('w.gacha.tickets'),2);
run('w.history=w.history.slice(0,-turn.length);applyGachaClock(w);w.history+=turn;applyGachaClock(w,true)');
assert.equal(run('w.gacha.tickets'),2);
assert.equal(run('configureGacha(configureGacha(w.gacha,false,false,w.history),true,false,w.history).tickets'),2);
assert.equal(run('resetGacha(w.gacha).tickets'),1);
assert.equal(run('normalizeWork(JSON.parse(JSON.stringify(w))).gacha.tickets'),2);
assert.equal(run('snapshot(w,true).gacha.tickets'),2);
assert.equal(run('snapshot(w).gacha'),undefined);
assert.throws(()=>run('parseGachaReply(\'{"name":"火","detail":"炎"}\',["火"])'));
assert.throws(()=>run('parseGachaReply("invalid",[])'));
run('db.works=[w];currentId=w.id;$("password").value="test";refreshUsage=()=>{};refreshStoryControls=()=>{};renderSlots=()=>{};renderChoices=()=>{};renderPlayerCards=()=>{};persist=async()=>true;requestAI=async()=>JSON.stringify({name:"星門",detail:"遠くへ転移する",rarity:"N"});w.gacha.urOnly=true;');
(async()=>{
 await run('drawGacha("random")');
 assert.equal(run('current().gacha.tickets'),1);assert.equal(run('current().gacha.skills[0].rarity'),"UR");assert.equal(run('current().gacha.skills[0].name'),"星門");
 assert(run('buildMessage(current(),"星門を使う").includes("遠くへ転移する")'));
 run('$("gachaWish").value="空を飛びたい";requestAI=async(p,m)=>{if(!m.includes("空を飛びたい"))throw Error("wish missing");return JSON.stringify({name:"飛翔",detail:"自由に空を飛ぶ"});}');
 await run('drawGacha("wish")');assert.equal(run('current().gacha.tickets'),0);assert.equal(run('current().gacha.skills[1].mode'),"wish");
 await run('drawGacha("random")');assert.equal(run('current().gacha.skills.length'),2);
 run('current().gacha.tickets=1;requestAI=async()=>{throw Error("通信失敗")};');
 await run('drawGacha("random")');assert.equal(run('current().gacha.tickets'),1);assert.equal(run('current().gacha.skills.length'),2);
 run('requestAI=async()=>JSON.stringify({name:"時間",detail:"時を止める"});persist=async()=>false;');
 await run('drawGacha("random")');assert.equal(run('current().gacha.tickets'),1);assert.equal(run('current().gacha.skills.length'),2);
 console.log("PASS: opt-in, normal and UR rates, clock, daily reward, rollback protection, save/load, AI result validation, wish/random, failures preserve ticket");
})().catch(e=>{console.error(e);process.exitCode=1});
