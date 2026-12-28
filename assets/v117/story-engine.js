function validResult(obj){
return obj&&typeof obj==="object"&&!Array.isArray(obj)&&typeof obj.story==="string"&&obj.story.trim()&&/[ぁ-んァ-ヶ一-龯]/.test(obj.story);
}
function partialResult(obj){
return !["memory","player","party","quests","world"].every(k=>typeof obj[k]==="string")||!Array.isArray(obj.npcs);
}
function repairJson(text){
let output="";
let inside=false;
let escaped=false;

for(const ch of text){
if(inside){
if(escaped){
output+=ch;
escaped=false;
}else if(ch==="\\"){
output+=ch;
escaped=true;
}else if(ch==='"'){
output+=ch;
inside=false;
}else if(ch.charCodeAt(0)<32){
output+=JSON.stringify(ch).slice(1,-1);
}else{
output+=ch;
}
}else{
if(ch==='"')inside=true;
output+=ch;
}
}

let fixed="";
inside=false;
escaped=false;

for(let i=0;i<output.length;i++){
const ch=output[i];

if(inside){
fixed+=ch;

if(escaped){
escaped=false;
}else if(ch==="\\"){
escaped=true;
}else if(ch==='"'){
inside=false;
}
}else{
if(ch==='"'){
inside=true;
fixed+=ch;
}else if(ch===","){
let j=i+1;

while(j<output.length&&/\s/.test(output[j]))j++;

if(output[j]!=="}"&&output[j]!=="]"){
fixed+=ch;
}
}else{
fixed+=ch;
}
}
}

return fixed;
}

function parseReply(reply){
const cleaned=reply.trim()
.replace(/^\uFEFF/,"")
.replace(/^```(?:json)?\s*/i,"")
.replace(/\s*```$/,"");

const candidates=[cleaned];

const start=cleaned.indexOf("{");
const end=cleaned.lastIndexOf("}");

if(start>=0&&end>start){
candidates.push(cleaned.slice(start,end+1));
}

for(const candidate of candidates){
for(const text of [candidate,repairJson(candidate)]){
try{
const obj=JSON.parse(text);

if(validResult(obj)){
return obj;
}
}catch(e){}
}
}

throw new Error(
"AIの出力形式が崩れました。\n物語・記憶・図鑑は変更していません。\n入力内容は保持されています。もう一度お試しください。"
);
}

// 送信回数を抑え、ヘッダーだけでなく応答本文も同じタイムアウトで保護する。
const STORY_REQUEST_TIMEOUT=45000;
const STORY_REQUEST_BUDGET=75000;
const STORY_RETRY_DELAY=2000;
// Gemini only; other provider settings remain in the archived Ver.11.6 assets.
const AI_PROVIDER_KEY="aiworld_ai_provider_v1";
let aiQueue=Promise.resolve();
try{localStorage.setItem(AI_PROVIDER_KEY,"gemini");}catch(e){}
function requestAI(password,message){
 const run=()=>requestAIQueued(password,message);
 const next=aiQueue.then(run,run);
 aiQueue=next.catch(()=>{});
 return next;
}
async function requestAIQueued(password,message){
 const deadline=Date.now()+STORY_REQUEST_BUDGET;
 const payload=JSON.stringify({password,message,provider:"gemini"});
 for(let attempt=0;attempt<2;attempt++){
  refreshUsage();
  if(db.usage.count>=db.limit)throw new Error("本日の送信上限に達しました。");
  if(deadline-Date.now()<1000)throw new Error("AIの応答待ちが長いため通信を終了しました。入力内容は保持されています。");
  db.usage.count++;
  if(!await persist()){db.usage.count--;throw new Error("保存できないため通信を停止しました。");}
  refreshUsage();
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(STORY_REQUEST_TIMEOUT,deadline-Date.now())));
  let code=0,data;
  try{
   const response=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:payload,signal:controller.signal});
   if(!response.ok)code=response.status;
   else{
    try{data=await response.json();}
    catch(e){if(controller.signal.aborted||e.name==="AbortError")throw e;throw new Error("AIの応答を読み込めませんでした。入力内容は保持されています。");}
    if(data?.error)code=Number(data.error.code)||-1;
   }
  }catch(e){
   if(controller.signal.aborted||e.name==="AbortError")throw new Error("AIの応答がタイムアウトしました。入力内容は保持されています。");
   if(e instanceof TypeError)throw new Error("通信に失敗しました。インターネット接続を確認してください。入力内容は保持されています。");
   throw e;
  }finally{clearTimeout(timer);}
  if(code===429)throw new Error("AI側の利用制限に達しました。時間を置いて再開してください。");
  if(code===401||code===403)throw new Error("通信設定のパスワードを確認してください。");
  if([502,503,504].includes(code)){
   if(attempt===0&&deadline-Date.now()>=STORY_RETRY_DELAY+10000&&db.usage.count<db.limit){
    status("AIサーバーが一時的に応答できません。2秒後に1回だけ再通信します。");
    await sleep(STORY_RETRY_DELAY);
    status("AIに再接続しています…（最終試行）");
    continue;
   }
   throw new Error("AIサーバーが一時的に応答できません（"+code+"）。入力と以前の記録は保持されています。時間を置いて再試行してください。");
  }
  if(code)throw new Error("AI通信エラー："+code+"。入力内容は保持されています。");
  const reply=data?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||"").join("\n")||data?.reply||data?.text;
  if(typeof reply!=="string"||!reply.trim())throw new Error("AIの返答を取得できませんでした。入力内容は保持されています。");
  return reply;
 }
 throw new Error("再通信の上限に達しました。時間を置いてください。");
}

function usableText(value){
const text=str(value).trim();

return text&&
!["不明","変更なし","更新なし","同上"].includes(text);
}

function mergeScene(old,raw){
if(!raw||typeof raw!=="object")return old;
const sc=cleanScene(raw),next=cleanScene(old);
for(const k of ["place","date","time","season","inventory"])if(usableText(sc[k]))next[k]=sc[k];
const locations=new Map(next.locations.map(x=>[npcKey(x.name),x]));
for(const x of sc.locations){
const k=npcKey(x.name),prior=locations.get(k)||{};
locations.set(k,{name:prior.name||x.name,detail:x.detail||prior.detail||"",connection:x.connection||prior.connection||""});
}
if(next.place&&!locations.has(npcKey(next.place)))locations.set(npcKey(next.place),{name:next.place,detail:"",connection:old.place&&old.place!==next.place?old.place:""});
next.locations=[...locations.values()].slice(-60);
const relations=new Map(next.relations.map(x=>[npcKey(x.from)+"|"+npcKey(x.to),x]));
for(const x of sc.relations)relations.set(npcKey(x.from)+"|"+npcKey(x.to),x);
next.relations=[...relations.values()].slice(-60);
next.events=[...new Set([...next.events,...sc.events])].slice(-30);
return next;
}
async function play(options={}){
if(busy||storageBlocked)return;
clearTimeout(draftTimer);
refreshUsage();
const w=current();
if(!w)return;
const regenerate=options.regenerate===true,cp=options.checkpoint;
const action=regenerate?cp?.action:$("action").value.trim();syncComposePreview();
const password=$("password").value;
if(!action){status("行動やセリフを入力してください。");if(isTouchDevice())beginCompose();return;}
endCompose();
if(!password){persistDraft();selectGameTab("Settings");$("appConnection").open=true;status("通信設定にパスワードを入力して、物語タブに戻ってください。");return;}
if(db.usage.count>=db.limit){status("本日の送信上限に達しました。");return;}
xpUnlockSound();
busy=true;
$("send").disabled=true;$("gameSetting").disabled=true;$("memory").disabled=true;$("action").disabled=true;syncComposePreview();
refreshStoryControls();renderChoices();renderSlots();
status(regenerate?"別の展開を生成中…":"AIが物語と記録を生成中…");
const before=clone(w);
try{
if(!regenerate){
w.setting=$("gameSetting").value;w.memory=$("memory").value;w.draft=action;
if(!await persist()){Object.assign(w,before);throw new Error("保存できないため通信を停止しました。");}
}
const base=regenerate?restoreCheckpoint(w,cp):w;
const message=buildMessage(base,action,regenerate);
const reply=await requestAI(password,message),turn=prepareWorldTurn(action,parseReply(reply)),result=turn.result;
const next=clone(base);
if(!turn.protectedAssets&&usableText(result.memory))next.memory=result.memory;
if(!turn.policy.priceInquiry&&usableText(result.player))next.info.player=mergePlayerStatus(base.info.player,result.player);
for(const k of ["party","quests","world"])if(usableText(result[k]))next.info[k]=result[k];
const recoveredIntroductions=recoverNamedIntroductions(base,result);
const namedNpcUpdates=filterPlannedEncounters(base,result,filterNamedNpcUpdates(base,result,action,recoveredIntroductions),action,recoveredIntroductions);
next.info.npcs=filterArchivedNpcs(base,mergeNpcs(base.info.npcs,namedNpcUpdates));
const newlyRegisteredPlans=next.info.npcs.filter(n=>!base.info.npcs.some(p=>npcKey(p.name)===npcKey(n.name))).map(n=>n.name);
updateSocialContacts(next,result);
next.info.npcs.forEach(assignNpcVoice);
next.scene=mergeScene(base.scene,result.scene);
if(turn.policy.priceInquiry)next.scene.inventory=base.scene.inventory;
const rpgSkipped=applyRpg(base,next,result,!turn.policy.priceInquiry&&/(?:装備|着用|身につけ|身に付け|外す|脱ぐ|持ち替え)/.test(action)&&!/(?:確認|鑑定|教えて|一覧|どう|おすすめ|？|\?)/.test(action));
const walletMismatch=localWalletMismatch(next,result.story);
applyExtras(base,next,result);
// The local RPG values, not narrative-only snapshots, are authoritative.
if(!turn.policy.priceInquiry&&["items","wallet","equipment"].some(k=>next.rpg[k]!==null))manualAssetSync(next);
const xpResult=xpAward(base,next,result,!turn.policy.priceInquiry&&!turn.protectedAssets);
next.choices=cleanChoices(result.choices);
const postCount=appendSocialTurn(base,next,result);
const socialReplyCount=applySocialReplies(base,next,result.socialReplies);
const escapedAction=action.replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
const escapedStory=result.story.trim().replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
next.history+="\n\n【あなた】\n"+escapedAction+"\n\n【物語】\n"+escapedStory;
const appraisalCount=appendAppraisals(base,next,result,action);
next.dialogueMoods=cleanDialogueMoods([...(base.dialogueMoods||[]),{turn:countTurns(next.history),format:3,lines:matchDialogueMoods(escapedStory,result.dialogueMoods,storyNpcList(next))}],countTurns(next.history));
recordTimeFlow(base,next,regenerate);
const gachaReward=applyGachaClock(next,!regenerate);
next.draft=regenerate?$("action").value:"";
next.revisionNote=turn.protectedAssets?"前回は価格確認のみ。購入・支払い・装備変更は確定していない。確定済み資産を優先し、誤った取引描写を次回に引き継がない。":partialResult(result)?base.revisionNote||"前回の返答で一部の更新情報が不足した。直近の物語をもとに記録を再照合する。":"";
next.lastActive=Date.now();
next.undo=regenerate?w.undo: [...w.undo,{...snapshot(base),historyLength:base.history.length,action,setting:base.setting}].slice(-UNDO_LIMIT);
if(!await replaceCurrent(w,next))throw new Error("保存容量が不足している可能性があります。\n今回の物語は確定していません。以前の記録と入力内容は保持されています。");
syncGame(next);xpNotify(xpResult);
status((partialResult(result)?"物語を保存しました。一部更新情報が不足したため既存記録を維持しました。":"記憶・図鑑・世界更新／自動セーブ完了！")+(xpResult?.amount?" ／ EXP +"+xpResult.amount+(xpResult.count?" ／ Lv."+xpResult.level:""):"")+(gachaReward?" ／ ガチャチケット +"+gachaReward+"枚":"")+(postCount?" SNS："+postCount+"件の新着投稿":next.info.npcs.length?" SNS投稿は今回はありません。":"")+(socialReplyCount?" ／ NPCから"+socialReplyCount+"件の返信":"")+(appraisalCount?" ／ 鑑定結果 "+appraisalCount+"件":"")+(newlyRegisteredPlans.length?" ／ 図鑑登録："+newlyRegisteredPlans.join("・"):"")+(rpgSkipped?" ／ 記録保護："+rpgSkipped:"")+(walletMismatch?" ／ 所持金の記述と端末に差異あり：端末の「情報を更新（通信なし）」で確認してください。":"")+(turn.protectedAssets?" ／ 価格確認のみ：取引・資産変更を確定せず以前の記録を保持":""));
if(db.audio?.enabled)speakText(escapedStory,next.info.npcs[next.info.npcs.length-1]?.voiceGender||"neutral");
if($("autoPortrait").checked){
const candidates=autoPortraitCandidates(w,next,namedNpcUpdates,result.story);
for(const n of candidates.slice(0,2)){
 if(db.portraitUsage.count>=PORTRAIT_LIMIT-PORTRAIT_MANUAL_RESERVE){imageStatus("手動生成用に残りの画像枠を確保しています。");break;}
 try{await generatePortrait(next,n,password);}catch(e){status("物語は保存済み。画像："+e.message);break;}
}
}
}catch(e){status(e.message||"予期しないエラーが発生しました。");}
finally{
busy=false;$("gameSetting").disabled=false;$("memory").disabled=false;$("action").disabled=false;syncComposePreview();
refreshUsage();renderChoices();renderInfo();
}
}



