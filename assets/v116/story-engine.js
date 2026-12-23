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
const AI_PROVIDER_KEY="aiworld_ai_provider_v1";
const GLM_CLIENT_MODELS={cfglm:"@cf/zai-org/glm-4.7-flash",glm:"glm-4.7-flash",glm45:"glm-4.5-flash",vision:"glm-4.6v-flash"};
let aiProvider="gemini",aiQueue=Promise.resolve(),glmProtocolVerified=false;
try{const saved=localStorage.getItem(AI_PROVIDER_KEY);if(["gemini","glm-auto","glm45","cfglm"].includes(saved))aiProvider=saved;}catch(e){}
const CF_SAVING_KEY="aiworld_cf_saving_v1",CF_METER_KEY="aiworld_cf_meter_v1";
let cfSaving=true,cfMeterLocal=true;
try{cfSaving=localStorage.getItem(CF_SAVING_KEY)!=="off";}catch(e){}
function cfSavingEnabled(){return aiProvider==="cfglm"&&cfSaving;}
function cfMeterDay(){return new Date().toISOString().slice(0,10);}
let cfMeterMemory=null;
function getCfMeter(){
 const day=cfMeterDay();
 if(cfMeterMemory?.day===day)return cfMeterMemory;
 try{
  const old=JSON.parse(localStorage.getItem(CF_METER_KEY)||"null");
  if(old?.day===day&&["attempts","measured","input","output","neurons","storyCount","storyNeurons"].every(k=>Number.isFinite(old[k])&&old[k]>=0))return cfMeterMemory=old;
 }catch(e){cfMeterLocal=false;}
 return cfMeterMemory={day,attempts:0,measured:0,input:0,output:0,neurons:0,storyCount:0,storyNeurons:0};
}
function renderCfMeter(){
 const el=$("cfMeterStatus");if(!el)return;
 const m=getCfMeter(),fmt=n=>Math.round(n).toLocaleString("ja-JP");
 const unknown=m.attempts-m.measured;
 el.textContent="本日の計測（9時更新）："+m.measured+"件 ／ 入力 "+fmt(m.input)+"・出力 "+fmt(m.output)+" tokens ／ 約 "+fmt(m.neurons)+" / 10,000 Neurons"+(unknown?" ／ 未計測 "+unknown+"件":"")+(m.storyCount?" ／ 物語1回平均 約 "+fmt(m.storyNeurons/m.storyCount)+" Neurons":"")+(cfMeterLocal?"":" ／ 端末保存不可");
}
function recordCfMeter(usage,isStory){
 const m=getCfMeter();m.attempts++;
 if(Number.isSafeInteger(usage?.input)&&usage.input>=0&&Number.isSafeInteger(usage?.output)&&usage.output>=0){
  const neurons=Math.ceil(usage.input*0.0055+usage.output*0.0364);
  m.measured++;m.input+=usage.input;m.output+=usage.output;m.neurons+=neurons;
  if(isStory){m.storyCount++;m.storyNeurons+=neurons;}
 }
 try{localStorage.setItem(CF_METER_KEY,JSON.stringify(m));}catch(e){cfMeterLocal=false;}
 renderCfMeter();
}
async function verifyGlmProtocol(){
 if(glmProtocolVerified)return;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{
  const r=await fetch(api+"?capabilities=1",{cache:"no-store",signal:controller.signal});
  const data=await r.json();
  if(!r.ok||data?.glmProtocol!==1||data?.glmDiagnostics!==2||data?.cfGlm!==1||data?.cfUsage!==1)throw Error("protocol");
  glmProtocolVerified=true;
 }catch(e){throw Error("無料GLM対応サーバーを確認できません。公開反映後に再試行してください。Geminiへは自動送信しません。");}
 finally{clearTimeout(timer);}
}
function requestAI(password,message,options={}){
 const selection=options.vision?"vision":options.test?(aiProvider==="cfglm"?"cfglm":aiProvider==="glm45"?"glm45":"glm-auto"):aiProvider;
 const run=()=>requestAIQueued(password,message,selection,options);
 const next=aiQueue.then(run,run);
 aiQueue=next.catch(()=>{});
 return next;
}
async function requestAIQueued(password,message,selection,options){
 const isGlm=selection!=="gemini";
 if(isGlm)await verifyGlmProtocol();
 const retryable=isGlm?[429,502,503,504]:[502,503,504];
 const deadline=Date.now()+(selection==="cfglm"?(options.test?65000:125000):isGlm?(options.test?30000:120000):STORY_REQUEST_BUDGET);
 const providers=options.test?[selection==="glm-auto"?"glm":selection]:selection==="glm-auto"?["glm","glm45"]:["vision","cfglm"].includes(selection)?[selection]:[selection,selection];
 for(let attempt=0;attempt<providers.length;attempt++){
  const provider=providers[attempt],payload=JSON.stringify({password,message,provider,...(provider==="cfglm"?{cfFreePlan:true,cfSaving:cfSavingEnabled()}:{}),...(options.test?{type:"glm-test"}:{}),...(provider==="vision"?{image:options.image}:{})});
  refreshUsage();
  if(db.usage.count>=db.limit)throw new Error("本日の送信上限に達しました。");
  if(deadline-Date.now()<1000)throw new Error("AIの応答待ちが長いため通信を終了しました。入力内容は保持されています。");
  db.usage.count++;
  if(!await persist()){db.usage.count--;throw new Error("保存できないため通信を停止しました。");}
  refreshUsage();
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(selection==="cfglm"?(options.test?60000:115000):isGlm?(options.test?28000:70000):STORY_REQUEST_TIMEOUT,deadline-Date.now())));
  let code=0,data,glmReason="",glmDetails="",cfUsage=null;
  try{
   const response=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:payload,signal:controller.signal});
   if(!response.ok){code=response.status;if(isGlm){try{const err=await response.json();if(provider==="cfglm")cfUsage=err?.usage;glmReason=err?.reason||"";const us=Number(err?.upstreamStatus),pc=String(err?.providerCode||"");const source=provider==="cfglm"?"Cloudflare":"Z.ai";glmDetails=(us>=400&&us<=599?" / "+source+" HTTP "+us:"")+(/^\d{3,6}$/.test(pc)?" / "+source+" "+pc:"");}catch(e){}}}
   else{
    try{data=await response.json();}
    catch(e){if(controller.signal.aborted||e.name==="AbortError")throw e;throw new Error("AIの応答を読み込めませんでした。入力内容は保持されています。");}
    if(provider==="cfglm"&&data?.model===GLM_CLIENT_MODELS.cfglm)cfUsage=data?.usage;
    if(data?.error){code=Number(data.error.code)||-1;}
   }
  }catch(e){
   if(controller.signal.aborted||e.name==="AbortError"){if(isGlm){code=504;glmReason="client_timeout";}else throw new Error("AIの応答がタイムアウトしました。入力内容は保持されています。");}
   else if(e instanceof TypeError){if(isGlm){code=502;glmReason="browser_network";}else throw new Error("通信に失敗しました。インターネット接続を確認してください。入力内容は保持されています。");}
   else throw e;
  }finally{clearTimeout(timer);if(provider==="cfglm"){try{recordCfMeter(cfUsage,options.story===true);}catch(e){/* 計測失敗で物語を止めない */}}}
  if(code===424&&isGlm)throw new Error((({missing:"CloudflareにZAI_API_KEYが設定されていません。",clipboard:"APIキーの値に変数名が入力されています。Z.aiの実際のキーを設定してください。",auth:"Z.aiがAPIキーを認証できませんでした。キーの値・有効期限を確認してください。",balance:"Z.aiから残高または利用条件のエラーが返りました。入金せず無料モデルの利用条件を確認してください。",permission:"Z.aiがこのAPIの利用を許可していません。キーの権限を確認してください。"})[glmReason]||"GLMのAPIキー未設定・認証・利用権限エラーです。")+" 課金やGeminiへの自動切り替えは行いません。");
  if(code===429&&!isGlm)throw new Error("AI側の利用制限に達しました。時間を置いて再開してください。");
  if(code===401||code===403)throw new Error("通信設定のパスワードを確認してください。");
  const glmCause=({cf_quota:"Cloudflareの日次無料枠に到達しました（画像生成と共通）",cf_busy:"CloudflareのGLMが混雑しています",cf_timeout:"CloudflareのGLM応答がタイムアウト",cf_unbound:"Cloudflare Workers AIの接続設定がありません",cf_plan:"CloudflareのFreeプラン利用を確認してください",cf_error:"CloudflareのGLMが応答できません",upstream:"Z.aiがエラーを返しました",rate:"Z.aiの利用制限・混雑",bad_json:"Z.aiの応答形式が不正",length:"GLMの出力上限に到達",filtered:"GLMの応答がフィルターで停止",empty:"GLMの回答本文が空",reasoning_only:"GLMが思考のみ返しました",timeout:"Z.aiの応答待ちがタイムアウト",network:"CloudflareからZ.aiへの通信失敗",client_timeout:"ブラウザの応答待ちがタイムアウト",browser_network:"ブラウザからCloudflareへの通信失敗"})[glmReason];
  if(retryable.includes(code)){
   if(attempt+1<providers.length&&deadline-Date.now()>=STORY_RETRY_DELAY+10000&&db.usage.count<db.limit){
    status(selection==="glm-auto"?"無料GLM-4.5-Flashへ切り替えます…":"AIサーバーが一時的に応答できません。2秒後に1回だけ再通信します。");
    await sleep(STORY_RETRY_DELAY);
    status("AIに再接続しています…（最終試行）");
    continue;
   }
   throw new Error((isGlm&&glmCause?glmCause:code===429?"AI側の利用制限に達しました":"AIサーバーが一時的に応答できません")+"（"+(isGlm?provider+" / ":"")+code+glmDetails+"）。入力と以前の記録は保持されています。時間を置いて再試行してください。");
  }
  if(code)throw new Error((isGlm&&glmCause?glmCause:"AI通信エラー")+(code>0?"："+code+glmDetails:"")+"。入力内容は保持されています。");
  if(isGlm&&data?.model!==GLM_CLIENT_MODELS[provider])throw Error("無料GLMの応答を確認できないため、記録を変更しません。");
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
const reply=await requestAI(password,message,{story:true}),parsed=parseReply(reply);
if(cfSavingEnabled()&&Array.isArray(parsed?.npcs)){
 const omitted=new Set(promptFocusedNpcs(base,action).filter(n=>n.detailsOmitted).map(n=>npcKey(n.name)));
 for(const n of parsed.npcs)if(n&&omitted.has(npcKey(n.name))){delete n.appearance;delete n.portraitPrompt;}
}
const turn=prepareWorldTurn(action,parsed),result=turn.result;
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
const rpgSkipped=applyRpg(base,next,result);
const walletMismatch=localWalletMismatch(next,result.story);
applyExtras(base,next,result);
next.choices=cleanChoices(result.choices);
const postCount=appendSocialTurn(base,next,result);
const socialReplyCount=applySocialReplies(base,next,result.socialReplies);
const escapedAction=action.replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
const escapedStory=result.story.trim().replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
next.history+="\n\n【あなた】\n"+escapedAction+"\n\n【物語】\n"+escapedStory;
const appraisalCount=appendAppraisals(base,next,result,action);
next.dialogueMoods=cleanDialogueMoods([...(base.dialogueMoods||[]),{turn:countTurns(next.history),format:3,lines:matchDialogueMoods(escapedStory,result.dialogueMoods,storyNpcList(next))}],countTurns(next.history));
next.draft=regenerate?$("action").value:"";
next.revisionNote=turn.protectedAssets?"前回は価格確認のみ。購入・支払い・装備変更は確定していない。確定済み資産を優先し、誤った取引描写を次回に引き継がない。":partialResult(result)?base.revisionNote||"前回の返答で一部の更新情報が不足した。直近の物語をもとに記録を再照合する。":"";
next.lastActive=Date.now();
next.undo=regenerate?w.undo: [...w.undo,{...snapshot(base),historyLength:base.history.length,action,setting:base.setting}].slice(-UNDO_LIMIT);
if(!await replaceCurrent(w,next))throw new Error("保存容量が不足している可能性があります。\n今回の物語は確定していません。以前の記録と入力内容は保持されています。");
syncGame(next);
status((partialResult(result)?"物語を保存しました。一部更新情報が不足したため既存記録を維持しました。":"記憶・図鑑・世界更新／自動セーブ完了！")+(postCount?" SNS："+postCount+"件の新着投稿":next.info.npcs.length?" SNS投稿は今回はありません。":"")+(socialReplyCount?" ／ NPCから"+socialReplyCount+"件の返信":"")+(appraisalCount?" ／ 鑑定結果 "+appraisalCount+"件":"")+(newlyRegisteredPlans.length?" ／ 図鑑登録："+newlyRegisteredPlans.join("・"):"")+(rpgSkipped?" ／ 所持品等の不整合を検知：以前の記録を保持":"")+(walletMismatch?" ／ 所持金の記述と端末に差異あり：端末の「情報を更新（通信なし）」で確認してください。":"")+(turn.protectedAssets?" ／ 価格確認のみ：取引・資産変更を確定せず以前の記録を保持":""));
if(db.audio?.enabled)speakText(escapedStory,next.info.npcs[next.info.npcs.length-1]?.voiceGender||"neutral");
if($("autoPortrait").checked){
const candidates=autoPortraitCandidates(w,next,namedNpcUpdates,result.story);
for(const n of candidates.slice(0,cfSavingEnabled()?1:2)){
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

function initializeGlmControls(){
 const select=$("aiProvider"),note=$("aiProviderStatus"),file=$("glmVisionFile"),button=$("glmVisionSend"),out=$("glmVisionResult");
 select.value=aiProvider;
 const cfNote="Cloudflare Workers Free専用。Z.aiのAPIキー不要。無料枠はNPC画像生成と共通で、上限や混雑時は停止します。Paidプランへ変更した場合は選択しないでください。";
 if(aiProvider==="cfglm")note.textContent=cfNote;
 const savingToggle=$("cfSaving"),panel=$("cfSavingPanel");
 const syncSaving=()=>{panel.hidden=aiProvider!=="cfglm";savingToggle.checked=cfSaving;renderCfMeter();};
 syncSaving();
 savingToggle.addEventListener("change",()=>{if(busy||storageLoading||saving){savingToggle.checked=cfSaving;return;}cfSaving=savingToggle.checked;try{localStorage.setItem(CF_SAVING_KEY,cfSaving?"on":"off");}catch(e){}syncSaving();});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)renderCfMeter();});
 const check=$("glmKeyCheck"),checkOut=$("glmKeyCheckResult");
 check.addEventListener("click",async()=>{
  const password=$("password").value;
  if(!password){checkOut.textContent="通信設定のパスワードを入力してください。";return;}
  check.disabled=true;checkOut.textContent="サーバー設定を確認中…";
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const cap=await fetch(api+"?capabilities=1",{cache:"no-store",signal:controller.signal});
   if(!cap.ok||(await cap.json())?.cfGlm!==1)throw Error("診断対応サーバーの公開反映を待って再試行してください。");
   const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password,type:aiProvider==="cfglm"?"cfglm-check":"glm-check",provider:aiProvider==="cfglm"?"cfglm-check":"glm-check"}),signal:controller.signal});
   if(r.status===401)throw Error("通信設定のパスワードを確認してください。");
   if(!r.ok)throw Error("サーバー設定を確認できませんでした。");
   const data=await r.json();
   if(aiProvider==="cfglm"){checkOut.textContent=data.state==="present"?"設定済み：Cloudflare Workers AIに接続できます。実際の生成・無料枠は接続テストで確認してください。":"Workers AIの接続設定がありません。";return;}
   checkOut.textContent=({missing:"未設定：CloudflareのProductionにZAI_API_KEYがありません。",clipboard:"設定ミス：キーの値がZAI_API_KEYという文字列になっています。",present:"設定済み：キーはサーバーに存在します。Z.aiの認証成功はまだ確認していません。"})[data.state]||"設定状態を確認できませんでした。";
  }catch(e){checkOut.textContent=e.name==="AbortError"?"確認がタイムアウトしました。":e.message;}
  finally{clearTimeout(timer);check.disabled=false;}
 });
 const test=$("glmConnectTest"),testOut=$("glmConnectResult");
 test.addEventListener("click",async()=>{
  if(busy||storageBlocked||storageLoading||saving)return;
  if(aiProvider==="gemini"){testOut.textContent="物語AIで無料GLMを選択してください。";return;}
  const password=$("password").value;
  if(!password){testOut.textContent="通信設定のパスワードを入力してください。";return;}
  busy=true;test.disabled=true;testOut.textContent="短い応答で接続を確認中…（1回のみ）";
  try{const reply=await requestAI(password,"日本語で「接続成功」とだけ返してください。",{test:true});testOut.textContent="接続成功："+reply.slice(0,100);}
  catch(e){testOut.textContent=e.message;}
  finally{busy=false;test.disabled=false;refreshUsage();if(current()){refreshStoryControls();renderChoices();renderSlots();}}
 });
 select.addEventListener("change",()=>{
  if(busy||storageLoading||saving){select.value=aiProvider;return;}
  aiProvider=select.value;
  syncSaving();
  checkOut.textContent="";testOut.textContent="";
  try{localStorage.setItem(AI_PROVIDER_KEY,aiProvider);note.textContent=aiProvider==="cfglm"?cfNote:aiProvider==="gemini"?"従来のGeminiを使用します。Geminiの料金・上限は既存契約に従います。":"無料GLMを選択しました。キー未設定時は停止し、有料GLMやGeminiに自動切り替えしません。";}
  catch(e){note.textContent="この端末では選択を保存できません。次回起動時に再選択してください。";}
 });
 button.addEventListener("click",async()=>{
  if(busy||storageBlocked||storageLoading||saving)return;
  const image=file.files[0],password=$("password").value;
  if(!image||!["image/jpeg","image/png","image/webp"].includes(image.type)||image.size>1000000){out.textContent="JPEG・PNG・WebPの1MB以下の画像を選択してください。";return;}
  if(!password){out.textContent="通信設定のパスワードを入力してください。";return;}
  busy=true;button.disabled=true;out.textContent="画像を読み取っています…";
  try{
   const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error("画像を読み込めませんでした。"));r.readAsDataURL(image);});
   out.textContent=await requestAI(password,"画像の内容を日本語で簡潔に説明してください。",{vision:true,image:data});
  }catch(e){out.textContent=e.message;}
  finally{busy=false;button.disabled=false;refreshUsage();if(current()){refreshStoryControls();renderChoices();renderSlots();}}
 });
}
initializeGlmControls();
