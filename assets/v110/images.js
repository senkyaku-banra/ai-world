function autoPortraitCandidates(previous,next,returned,story=""){
const active=new Set((Array.isArray(returned)?returned:[]).filter(x=>x&&typeof x.name==="string"&&x.socialOnly!==true).map(x=>npcKey(x.name)));
const old=new Map(previous.info.npcs.map(n=>[npcKey(n.name),n]));
const now=Date.now();
return next.info.npcs.filter(n=>{
const k=npcKey(n.name),before=old.get(k);
const newlyMet=!before||before.socialOnly;
return !n.socialOnly&&!n.portrait&&!manualNpcImage(next,n.name)&&(usableText(n.appearance)||usableText(n.portraitPrompt))&&(newlyMet||active.has(k)||str(story).normalize("NFKC").includes(n.name.normalize("NFKC")))&&(!n.portraitAttemptAt||now-n.portraitAttemptAt>=PORTRAIT_RETRY_MS);
}).sort((a,b)=>Number(!!old.get(npcKey(a.name))&&!old.get(npcKey(a.name)).socialOnly)-Number(!!old.get(npcKey(b.name))&&!old.get(npcKey(b.name)).socialOnly));
}
function imageStatus(text){
$("imageStatus").textContent=text;
}
async function generatePortrait(w,n,password,replace=false){
if(n.portrait&&!replace)return;
if(!usableText(n.appearance)&&!usableText(n.portraitPrompt))throw Error("外見情報を設定してから画像を生成してください。");
refreshUsage();
if(db.portraitUsage.count>=PORTRAIT_LIMIT)throw Error("本日の画像生成上限です。");
if(!password)throw Error("通信設定のパスワードを入力してください。");
const previous=n.portrait,priorAttempt=n.portraitAttemptAt,priorError=n.portraitError;
n.portraitAttemptAt=Date.now();n.portraitError="";
if(!await persist()){n.portraitAttemptAt=priorAttempt;n.portraitError=priorError;throw Error("保存容量不足");}
status(n.name+"の画像を生成中…（物語は保存済み）");
try{
const prompt=("High quality anime visual novel character portrait, single person, fully clothed, plain background, no text, no letters, no signature, no watermark. Strictly follow character appearance: "+(n.portraitPrompt||n.appearance)+"; Japanese reference: "+n.appearance+"; Role: "+n.role+"; World: "+w.title+" "+w.setting.slice(0,250)).slice(0,1800);
n.portrait=await requestImage(prompt,320,0.55,90000,password);
n.portraitError="";
if(!await persist()){n.portrait=previous;throw Error("保存容量不足。以前の画像・物語は保持されています。");}
renderInfo();showStory();status(n.name+"の画像を保存しました！");
imageStatus(n.name+"：生成・圧縮・保存完了");
}catch(e){
n.portrait=previous;n.portraitError=str(e.message||"画像生成失敗").slice(0,200);
await persist();imageStatus(n.name+"："+n.portraitError);
throw e;
}
}
async function editNpcProfile(name){
if(busy||storageBlocked)return;
const n=current()?.info.npcs.find(x=>x.name===name);if(!n)return;
const personality=prompt("性格・話し方・口調（次の応答から維持）",n.personality);
if(personality===null)return;
const goal=prompt("人物の目的",n.goal||"");if(goal===null)return;
const old={...n};n.personality=trimField(personality,500);n.goal=trimField(goal,500);
if(!await persist()){Object.assign(n,old);return;}
renderInfo();status("人格と目的を保存しました。");
}
async function compressedImage(src,maxSide,quality,maxLength){
const img=new Image();
await new Promise((resolve,reject)=>{
const timer=setTimeout(()=>reject(Error("画像の読み込みがタイムアウトしました。")),20000);
img.onload=()=>{clearTimeout(timer);resolve();};
img.onerror=()=>{clearTimeout(timer);reject(Error("返された画像を読み込めませんでした。"));};
img.src=src;
});
const width=img.naturalWidth||img.width,height=img.naturalHeight||img.height;
if(!(width>0&&height>0))throw Error("画像のサイズを取得できませんでした。");
const c=document.createElement("canvas"),ctx=c.getContext("2d");
if(!ctx)throw Error("このブラウザでは画像を圧縮できません。");
for(let sizeAttempt=0;sizeAttempt<4;sizeAttempt++){
const scale=Math.min(1,maxSide*Math.pow(.8,sizeAttempt)/Math.max(width,height));
c.width=Math.max(1,Math.round(width*scale));c.height=Math.max(1,Math.round(height*scale));
ctx.fillStyle="#ffffff";ctx.fillRect(0,0,c.width,c.height);
ctx.drawImage(img,0,0,c.width,c.height);
for(let q=quality;q>=.24;q-=.1){
const data=c.toDataURL("image/jpeg",q);
if(imageData(data,maxLength))return data;
}
}
throw Error("画像を保存できるサイズに圧縮できませんでした。");
}
function imagePayloadSource(payload){
let raw=typeof payload==="string"?payload:payload?.image??payload?.result?.image??payload?.data?.image;
if(raw&&typeof raw==="object")raw=raw.base64??raw.image;
if(typeof raw!=="string"||!raw||raw.length>15000000)throw Error("画像サーバーから有効な画像データが返されませんでした。");
const match=raw.trim().match(/^data:image\/(jpeg|jpg|png|webp);base64,([\s\S]+)$/i);
const body=(match?match[2]:raw).replace(/\s/g,"").replace(/-/g,"+").replace(/_/g,"/");
if(!/^[A-Za-z0-9+/]+={0,2}$/.test(body))throw Error("画像データの形式が正しくありません。");
const mime=body.startsWith("/9j/")?"jpeg":body.startsWith("iVBORw0KGgo")?"png":body.startsWith("UklGR")?"webp":match?.[1]?.toLowerCase().replace("jpg","jpeg");
if(!mime)throw Error("画像の形式（JPEG・PNG・WebP）を確認できませんでした。");
return "data:image/"+mime+";base64,"+body;
}
function imageHttpError(code){
if(code===401||code===403)return "画像通信の認証・権限エラー（"+code+"）。通信設定のパスワードを確認し、正しい場合は画像サーバー側の設定を確認してください。";
if(code===429)return "画像生成側の利用上限・混雑に達しました（429）。Cloudflare Workers AIの場合、無料枠は日本時間9時にリセットされます。";
if([502,503,504].includes(code))return "画像生成サーバーが混雑・停止中です（"+code+"）。時間を置いて再試行してください。";
return "画像生成サーバーが通信エラーを返しました（"+code+"）。";
}
async function requestImage(promptText,maxSide,quality,maxLength,password=$("password").value){
refreshUsage();if(db.portraitUsage.count>=PORTRAIT_LIMIT)throw Error("本日の画像生成上限です。");
if(!password)throw Error("通信設定のパスワードを入力してください。");
db.portraitUsage.count++;if(!await persist()){db.portraitUsage.count--;throw Error("保存容量不足");}refreshUsage();
imageStatus("画像サーバーに接続中…");
const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
let objectUrl="";
try{
let r;
try{r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password,type:"portrait",prompt:promptText.slice(0,1800)}),signal:controller.signal});}
catch(e){throw Error(e.name==="AbortError"?"画像生成がタイムアウトしました（90秒）。時間を置いて再試行してください。":"画像サーバーに接続できません。ネット接続を確認してください。");}
if(!r.ok)throw Error(imageHttpError(r.status));
const contentType=r.headers?.get?.("content-type")||"";
let src;
if(/^image\/(jpeg|png|webp)(?:;|$)/i.test(contentType)){
const blob=await r.blob();if(!blob.size||blob.size>11000000)throw Error("画像データの容量が正しくありません。");
objectUrl=URL.createObjectURL(blob);src=objectUrl;
}else{
let data;try{data=await r.json();}catch(e){throw Error("画像サーバーの応答を読み込めませんでした。");}
if(data?.error||data?.success===false){const code=Number(data?.error?.code||data?.errors?.[0]?.code);throw Error(code>=400&&code<=599?imageHttpError(code):"画像サーバーが生成エラーを返しました。");}
src=imagePayloadSource(data);
}
imageStatus("画像取得成功。保存用に圧縮中…");
const result=await compressedImage(src,maxSide,quality,maxLength);
imageStatus("画像取得・圧縮完了");
return result;
}catch(e){imageStatus(str(e.message)||"画像生成失敗");throw e;}
finally{clearTimeout(timer);if(objectUrl)URL.revokeObjectURL(objectUrl);}
}
async function generateBackground(){
refreshUsage();const blocked=imageBlockReason();if(blocked){status(blocked);return;}
const w=current(),place=w?.scene.place;if(!place)return;
if(!confirm("現在地「"+place+"」の背景を画像生成しますか？ 画像生成枠を1回消費します。"))return;
if(!w.backgrounds[place]&&Object.keys(w.backgrounds).length>=20){status("背景の保存上限（20か所）です。不要な背景を削除してください。");return;}
busy=true;refreshUsage();renderInfo();status("背景を生成中…");
try{
const loc=w.scene.locations.find(x=>x.name===place);
const img=await requestImage("Wide landscape visual novel environment background, detailed scenery, no people, no characters, no text, no watermark. Place: "+place+"; "+(loc?.detail||"")+"; World: "+w.setting.slice(0,700),640,0.6,MAX_SCENE_IMAGE);
const old=w.backgrounds[place];w.backgrounds[place]=img;if(!await persist()){if(old)w.backgrounds[place]=old;else delete w.backgrounds[place];throw Error("保存容量不足");}
imageStatus(place+"：背景を保存しました。");
status("現在地の背景を保存しました。");
}catch(e){imageStatus(e.message||"画像生成失敗");status(e.message||"画像生成失敗");}finally{busy=false;refreshUsage();renderInfo();}
}
async function removeBackground(){
const w=current(),place=w?.scene.place;if(!place||busy||storageBlocked||!w.backgrounds[place])return;
const old=w.backgrounds[place];delete w.backgrounds[place];if(!await persist()){w.backgrounds[place]=old;return;}
renderInfo();status("背景を外しました。");
}
$("backgroundFile").addEventListener("change",async()=>{
const w=current(),place=w?.scene.place,file=$("backgroundFile").files[0];
if(!file||!place||busy||storageBlocked)return;
if(!w.backgrounds[place]&&Object.keys(w.backgrounds).length>=20){status("背景の保存上限（20か所）です。");$("backgroundFile").value="";return;}
const url=URL.createObjectURL(file);busy=true;refreshUsage();renderInfo();
try{
const image=await compressedImage(url,640,0.6,MAX_SCENE_IMAGE);
const old=w.backgrounds[place];w.backgrounds[place]=image;if(!await persist()){if(old)w.backgrounds[place]=old;else delete w.backgrounds[place];throw Error("保存容量不足");}
status("背景を保存しました。");
}catch(e){status(e.message);}finally{URL.revokeObjectURL(url);$("backgroundFile").value="";busy=false;refreshUsage();renderInfo();}
});
function manualControl(text,action){
 const btn=makeButton(text,"secondary",action);btn.type="button";btn.setAttribute("data-manual-image","");btn.disabled=busy||storageBlocked;return btn;
}
// One active portrait per NPC. Legacy expression data is kept only for old saves.
function npcImageTargetExists(w,name){
 return !!w&&(w.info.npcs.some(n=>npcKey(n.name)===npcKey(name))||!!plannedNpc(w,name));
}
function npcManualPanel(w,n,quickActions=false,editor=false){
 const panel=document.createElement("div");panel.className="manual-image-panel";
 const image=manualNpcImage(w,n.name);
 const row=document.createElement("div");row.className="row";
 row.append(manualControl(image?"立ち絵を変更":"＋ 立ち絵を登録",()=>editor?pickEditorPortrait(n.name):pickManualImage({kind:"npc",name:n.name,mood:"通常"})));
 if(image)row.append(manualControl("手動画像を外す",()=>editor?removeEditorNpcImage(n.name):removeManualImage({kind:"npc",name:n.name,mood:"通常"})));
 panel.appendChild(row);
 if(!quickActions&&image){const preview=document.createElement("img");preview.src=image;preview.alt=n.name;preview.loading="lazy";panel.appendChild(preview);}
 if(editor&&editorPortraitDraft?.session===editorImageSession&&npcKey(editorPortraitDraft.name)===npcKey(n.name))panel.appendChild(renderEditorPortraitDraft(editorPortraitDraft));
 return panel;
}
function mergeNpcPortraitData(old,name,image){
 if(image&&!imageData(image,90000))throw Error("画像データを確認してください。");
 const next=cleanManualImages(old);
 let n=next.npcs.find(n=>npcKey(n.name)===npcKey(name));
 if(!n){if(!image)return next;if(next.npcs.length>=MANUAL_NPC_LIMIT)throw Error("人物画像の登録上限です。");n={name,portrait:"",expressions:{}};next.npcs.push(n);}
 n.portrait=image;
 next.npcs=next.npcs.filter(n=>n.portrait||Object.keys(n.expressions||{}).length);
 return next;
}
function renderPlayerImage(w){
 const panel=$("playerImagePanel");panel.replaceChildren();panel.className="manual-image-panel";
 if(w.manualImages?.player){const img=document.createElement("img");img.src=w.manualImages.player;img.alt="主人公の画像";panel.appendChild(img);}
 const row=document.createElement("div");row.className="row";row.append(manualControl(w.manualImages?.player?"画像を変更":"主人公の画像を登録",()=>pickManualImage({kind:"player"})));
 if(w.manualImages?.player)row.append(manualControl("画像を外す",()=>removeManualImage({kind:"player"})));
 panel.append(row);
}
function pickEventImage(){
 const w=current();if(!w||busy||storageBlocked)return;
 if(w.manualImages.events.length>=MANUAL_EVENT_LIMIT){status("イベント画像は1作品30枚までです。不要な画像を外してください。");return;}
 const key=$("eventImageTurn").value,scene=eventScenes(w).find(p=>p.turn+"|"+p.anchor===key);
 if(!scene){status("表示する場面を選択してください。");return;}
 pickManualImage({kind:"event",turn:scene.turn,anchor:scene.anchor,title:trimField($("eventImageTitle").value,100)||"イベント画像"});
}
function pickManualImage(target){
 const w=current();if(!w||busy||storageBlocked)return;
 if(target.kind==="npc"&&(!npcImageTargetExists(w,target.name)||(target.mood&&target.mood!=="通常")))return;
 if(target.kind==="npc"&&!manualNpc(w,target.name)&&w.manualImages.npcs.length>=MANUAL_NPC_LIMIT){status("手動画像を登録できる人物は1作品100人までです。");return;}
 const previous=target.kind==="player"?w.manualImages.player:target.kind==="npc"?manualNpcImage(w,target.name,target.mood):"";
 if(previous&&!confirm("登録済みの手動画像を変更しますか？ AI画像はそのまま残ります。"))return;
 pendingManualImage={...target,workId:w.id};const field=$("manualImageFile");field.value="";field.click();
}
async function updateManualImage(w,target,image){
 const old=w.manualImages;let next=cleanManualImages(old);
 if(target.kind==="player")next.player=image;
 else if(target.kind==="npc"){
  if((target.mood&&target.mood!=="通常")||!npcImageTargetExists(w,target.name))throw Error("対象の人物または立ち絵を確認してください。");
  next=mergeNpcPortraitData(old,target.name,image);
 }else if(target.kind==="event"){
  if(next.events.length>=MANUAL_EVENT_LIMIT)throw Error("イベント画像の登録上限です。");
  if(!eventScenes(w).some(p=>p.turn===target.turn&&p.anchor===target.anchor))throw Error("選んだ場面が変更されています。");
  next.events.push({id:uid(),title:target.title,turn:target.turn,anchor:target.anchor,image});
 }else throw Error("画像の登録先が不明です。");
 w.manualImages=next;if(!await persist()){w.manualImages=old;throw Error("保存容量が不足しています。以前の画像とセーブは保持されています。");}
}
async function removeManualImage(target){
 const w=current();if(!w||busy||storageBlocked)return;
 const old=target.kind==="player"?w.manualImages.player:manualNpcImage(w,target.name,target.mood);
 if(!old){status("この項目には手動画像がありません。");return;}
 if(!confirm("手動画像を外しますか？ AI画像は残ります。"))return;
 try{await updateManualImage(w,target,"");renderInfo();showStory();status("手動画像を外しました。");}catch(e){status(e.message);}
}
async function removeEventImage(id){
 const w=current();if(!w||busy||storageBlocked||!w.manualImages.events.some(e=>e.id===id)||!confirm("このイベント画像を物語とアルバムから外しますか？"))return;
 const old=w.manualImages;w.manualImages={...old,events:old.events.filter(e=>e.id!==id)};
 if(!await persist()){w.manualImages=old;return;}renderInfo();showStory();status("イベント画像を外しました。");
}
$("manualImageFile").addEventListener("change",async()=>{
 const field=$("manualImageFile"),file=field.files[0],target=pendingManualImage,w=current();pendingManualImage=null;field.value="";
 if(!file||!target||!w||w.id!==target.workId||busy||storageBlocked)return;
 if(file.size>30*1024*1024){status("画像は30MB以下にしてください。");return;}
 if(file.type&&!file.type.startsWith("image/")){status("画像ファイルを選択してください。");return;}
 const url=URL.createObjectURL(file);busy=true;refreshUsage();status("画像を圧縮中…");
 try{
 const event=target.kind==="event",image=await compressedImage(url,event?640:320,event ? .65 : .6,event?MAX_SCENE_IMAGE:90000);
 if(current()!==w)throw Error("作品が切り替わったため登録を中止しました。");
 await updateManualImage(w,target,image);if(event)$("eventImageTitle").value="";
 status("手動画像を保存しました。AI通信枠は消費していません。");
 }catch(e){status(e.message||"画像を登録できませんでした。JPEG・PNGなどでお試しください。");}
 finally{URL.revokeObjectURL(url);busy=false;refreshUsage();renderInfo();showStory();}
});
async function editAppearance(name){
if(busy||storageBlocked)return;
const n=current()?.info.npcs.find(x=>x.name===name);if(!n)return;
const value=window.prompt("外見設定（性別・年齢・種族・髪型・髪色・瞳・体格・顔立ち・服装・特徴）",n.appearance);
if(value===null||!value.trim())return;
const old={...n};n.appearance=value.trim().slice(0,1000);n.portraitPrompt="";n.appearanceLocked=true;
if(!await persist()){Object.assign(n,old);return;}
renderInfo();status("外見を保存しました。画像を再生成すると反映されます。");
}
async function manualPortrait(name){
refreshUsage();const blocked=imageBlockReason();if(blocked){status(blocked);return;}
const w=current();const n=w?.info.npcs.find(x=>x.name===name);if(!n)return;
if(n.portrait&&!confirm("画像を再生成しますか？ 成功するまで以前の画像は保持されます。"))return;
busy=true;refreshUsage();renderInfo();
try{const password=$("password").value;
if(!password)throw Error("通信設定のパスワードを入力してください。");

await generatePortrait(w,n,password,true);}catch(e){imageStatus(e.message||"画像生成失敗");status(e.message||"画像生成失敗");}finally{busy=false;refreshUsage();renderInfo();}
}
