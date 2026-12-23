/* Run from repository root: node tests/v99-regression.cjs */
"use strict";
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const html=read("index.html");
const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1].split("?")[0]);
const sheets=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1].split("?")[0]);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,"duplicate HTML ids");
assert.equal(new Set(scripts).size,scripts.length,"duplicate scripts");
for(const asset of [...scripts,...sheets])assert(fs.existsSync(path.join(root,asset)),asset+" is missing");
const content=scripts.map(read);
content.forEach((source,i)=>new vm.Script(source,{filename:scripts[i]}));
new vm.Script(content.join("\n;\n"),{filename:"combined-app.js"});
const names=content.flatMap(s=>[...s.matchAll(/^(?:async\s+)?function\s+([\w$]+)\s*\(/gm)].map(m=>m[1]));
assert.equal(new Set(names).size,names.length,"duplicate named functions");
const ctx=vm.createContext({document:{getElementById:()=>({addEventListener(){}})},console});
const run=code=>vm.runInContext(code,ctx);
for(const p of scripts.filter(p=>!p.endsWith("/startup.js")&&!p.endsWith("/storage-health.js")))vm.runInContext(read(p),ctx,{filename:p});

run("globalThis.testOld=\"名前：リク\\n年齢：22歳\\nランク：C\\nレベル：12\\nスキル：鑑定｜物を調べる\";\nglobalThis.testWork=normalizeWork({id:\"test\",title:\"テスト\",setting:\"中世の世界。銀貨を使う。\",info:{player:testOld,npcs:[],party:\"\",quests:\"\",world:\"\"},memory:\"鉄の剣は銀貨50枚\",history:\"\\n\\n【あなた】\\n剣を見せて\\n\\n【物語】\\n店員「この剣はいかがですか？」\",scene:{place:\"市場\"},rpg:{items:[{name:\"剣\",qty:1}],wallet:[{currency:\"銀貨\",amount:100}],equipment:[{slot:\"武器\",item:\"剣\"}]}});\nglobalThis.updated=mergePlayerStatus(testOld,\"ランク：B\\nレベル：13\\nスキル：鑑定｜物を調べる\");\nglobalThis.retained=mergePlayerStatus(updated,\"ランク：\\nレベル：変更なし\\n現在地：市場\");\nglobalThis.loaded=normalizeWork(JSON.parse(JSON.stringify(testWork)));\nglobalThis.checkpoint={...snapshot(testWork),historyLength:testWork.history.length,action:\"待つ\",setting:testWork.setting};\nglobalThis.restored=restoreCheckpoint({...testWork,info:{...testWork.info,player:updated}},checkpoint);\nglobalThis.pricePrompt=buildMessage(testWork,\"いくら？\");\nglobalThis.result=parseReply(JSON.stringify({story:\"店員「銀貨50枚です。」\",memory:\"剣は銀貨50枚\",player:\"ランク：B\",npcs:[],party:\"\",quests:\"\",world:\"\"}));\nglobalThis.nextRpg=clone(testWork); applyRpg(testWork,nextRpg,{story:\"銀貨50枚を支払って短剣を購入した。\",rpg:{itemChanges:[{name:\"短剣\",delta:1,evidence:\"銀貨50枚を支払って短剣を購入した。\"}],moneyChanges:[{currency:\"銀貨\",delta:-50,evidence:\"銀貨50枚を支払って短剣を購入した。\"}]}});\nglobalThis.invalidRpg=clone(testWork); globalThis.skipped=applyRpg(testWork,invalidRpg,{story:\"銀貨200枚を支払った。\",rpg:{moneyChanges:[{currency:\"銀貨\",delta:-200,evidence:\"銀貨200枚を支払った。\"}]}});\n");
assert.equal(run("playerCardData(updated).rank"),"B");
assert.equal(run("playerCardData(updated).level"),"13");
assert.equal(run("playerCardData(retained).rank"),"B");
assert.equal(run("playerCardData(retained).level"),"13");
assert.equal(run("playerCardData(retained).skills[0].name"),"鑑定");
assert.equal(run("playerCardData('ランク：\\nレベル：12').level"),"12");
assert.equal(run("loaded.info.player"),run("testOld"));
assert.equal(run("restored.info.player"),run("testOld"));
assert.equal(run("loaded.rpg.wallet[0].amount"),100);
assert.equal(run("nextRpg.rpg.wallet[0].amount"),50);
assert.equal(run("nextRpg.rpg.items.find(i=>i.name==='短剣').qty"),1);
assert.equal(run("invalidRpg.rpg.wallet[0].amount"),100);
assert.equal(run("skipped"),true);
assert(run("pricePrompt").includes("今回のstoryの最初の実質的なセリフで直接答える"));
assert(run("pricePrompt").includes("価格を尋ねただけでは購入成立"));
assert.equal(run("result.story"),"店員「銀貨50枚です。」");
console.log("PASS: asset links, syntax, names/IDs, old save, checkpoint, player status, prompt, response JSON, inventory/money safety");

run("globalThis.bugQuote=\"「あの、私の名前はクリスといいます。もしよろしければ、一緒にパーティーを組んで冒険をしませんか？」\";\nglobalThis.bugStory=\"親しみやすい微笑みを向け、\\n\"+bugQuote+\"\\nと明るく自ら名乗った。\";\nglobalThis.bugWorld=normalizeWork({id:\"bug\",title:\"再現\",history:\"\",info:{player:\"名前：主人公\",npcs:[{name:\"ルナ\",appearance:\"受付嬢\"}]},plannedNpcs:[{name:\"クリス\",role:\"冒険者\",appearance:\"銀髪\"}]});\nglobalThis.bugResult={story:bugStory,npcs:[{name:\"私の名前はクリス\",nameSource:\"self\",nameEvidence:bugQuote},{name:\"クリス\",nameSource:\"self\",nameEvidence:bugQuote,encountered:true,encounterEvidence:bugQuote}],dialogueMoods:[{line:1,name:\"ルナ\",speakerId:speakerIdFor(\"ルナ\"),quote:bugQuote,occurrence:1,mood:\"通常\"}]};\nglobalThis.bugRecovered=recoverNamedIntroductions(bugWorld,bugResult);\nglobalThis.bugUpdates=filterPlannedEncounters(bugWorld,bugResult,filterNamedNpcUpdates(bugWorld,bugResult,\"\",bugRecovered),\"\",bugRecovered);\nglobalThis.bugNpcs=mergeNpcs(bugWorld.info.npcs,bugUpdates);\nglobalThis.bugTokens=compileDialogueTokens(bugStory,bugResult.dialogueMoods,bugNpcs).filter(t=>t.type===\"dialogue\");\nglobalThis.bugReplay=storyDialogueTokens(bugStory,bugNpcs,{format:3,lines:[{line:1,name:\"ルナ\",speakerId:speakerIdFor(\"ルナ\"),quote:bugQuote,quoteStart:bugStory.indexOf(\"「\"),occurrence:1,mood:\"通常\"}]}).filter(t=>t.type===\"dialogue\");\nglobalThis.third=compileDialogueTokens(\"ルナ「彼女の名前はクリスといいます。」\",[],bugNpcs).filter(t=>t.type===\"dialogue\");\nglobalThis.wrongExplicit=compileDialogueTokens(\"ルナ\"+bugQuote,bugResult.dialogueMoods,bugNpcs).filter(t=>t.type===\"dialogue\");\nglobalThis.unknownPic=compileDialogueTokens(bugStory,bugResult.dialogueMoods,bugWorld.info.npcs).filter(t=>t.type===\"dialogue\");\n");

assert.equal(run("isPersonalNpcName('私の名前はクリス')"),false);
assert.equal(run("isPersonalNpcName('クリス')"),true);
assert.equal(run("bugRecovered.size"),1);
assert.equal(run("bugUpdates.filter(n=>n.name==='クリス').length"),1);
assert.equal(run("bugUpdates.some(n=>n.name==='私の名前はクリス')"),false);
assert.equal(run("bugTokens.length"),1);
assert.equal(run("bugTokens[0].name"),"クリス");
assert.equal(run("bugTokens[0].npc.name"),"クリス");
assert.equal(run("bugReplay[0].name"),"クリス");
assert.equal(run("wrongExplicit[0].name"),"クリス");
assert.equal(run("third[0].name"),"ルナ");
assert.equal(run("unknownPic[0].name"),"クリス");
assert.equal(run("unknownPic[0].npc"),null);
assert.equal(run("explicitSelfIntroductionName('私は冒険者です。')"),"");
assert.equal(run("explicitSelfIntroductionName('彼女の名前はクリスといいます。')"),"");
console.log("PASS: explicit self-introduction identity, duplicate prevention, historical replay and third-person isolation");

assert.equal(run("compileDialogueTokens('あなた'+bugQuote,bugResult.dialogueMoods,bugNpcs).filter(t=>t.type==='dialogue').length"),0);
assert.equal(run("recoverNamedIntroductions(bugWorld,{story:bugStory,npcs:[{name:'私の名前はクリス',nameSource:'self',nameEvidence:bugQuote}]}).size"),1);

 
// Ver.10.0: identical AI reply under a price question vs explicit purchase.
for(const action of ["いくら？","「いくら？」","この剣はいくら？","剣の値段を教えて","報酬は？","料金を教えてください","価格は？"]){
 assert.equal(run("worldActionPolicy("+JSON.stringify(action)+").priceInquiry"),true,action);
}
for(const action of ["いくら？買う","安ければ買う","この剣を買います","銀貨50枚を払う","いくらか聞いて購入する","いくらなら売る？","鑑定して","10枚渡す","装備する"]){
 assert.equal(run("worldActionPolicy("+JSON.stringify(action)+").priceInquiry"),false,action);
}
run(`
globalThis.falsePurchase={story:"銀貨50枚を支払って短剣を購入した。",rpg:{itemChanges:[{name:"短剣",delta:1,evidence:"銀貨50枚を支払って短剣を購入した。"}],moneyChanges:[{currency:"銀貨",delta:-50,evidence:"銀貨50枚を支払って短剣を購入した。"}],relationships:[]}};
globalThis.guard=prepareWorldTurn("いくら？",falsePurchase);
globalThis.safePrice=clone(testWork);applyRpg(testWork,safePrice,guard.result);
globalThis.explicitBuy=clone(testWork);applyRpg(testWork,explicitBuy,prepareWorldTurn("短剣を購入する",falsePurchase).result);
globalThis.unknownAssets=normalizeWork({id:"new",title:"新規"});
globalThis.noSeed=clone(unknownAssets);applyRpg(unknownAssets,noSeed,prepareWorldTurn("値段は？",{story:"銀貨50枚です。",rpg:{initial:{wallet:[{currency:"銀貨",amount:100}],items:[],equipment:[]}}}).result);
`);
assert.equal(run("guard.protectedAssets"),true);
assert.equal(run("safePrice.rpg.wallet[0].amount"),100);
assert.equal(run("safePrice.rpg.items.some(i=>i.name==='短剣')"),false);
assert.equal(run("safePrice.rpg.equipment[0].item"),"剣");
assert.equal(run("falsePurchase.rpg.moneyChanges[0].delta"),-50);
assert.equal(run("explicitBuy.rpg.wallet[0].amount"),50);
assert.equal(run("explicitBuy.rpg.items.find(i=>i.name==='短剣').qty"),1);
assert.equal(run("noSeed.rpg.wallet"),null);
assert.equal(run("noSeed.rpg.items"),null);
assert.equal(run("prepareWorldTurn('いくら？',{story:'銀貨50枚です。'}).protectedAssets"),false);
assert(run("pricePrompt").includes("ゲーム側の判定：価格確認のみ"));
assert(!run("buildMessage(testWork,'この剣を購入する')").includes("ゲーム側の判定：価格確認のみ"));
console.log("PASS: dedicated action policy, baseline 100→50 vs guarded 100→100, explicit purchase, equipment and unknown assets");
