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
async function manualExpression(name,requestedMood){
refreshUsage();const blocked=imageBlockReason();if(blocked){status(blocked);return;}
const w=current(),n=w?.info.npcs.find(x=>x.name===name);if(!n)return;
if(!n.appearance&&!n.portraitPrompt){status("先に外見を設定してください。");return;}
const mood=requestedMood||prompt("生成する表情：笑顔 / 怒り / 悲しみ / 驚き","笑顔");
if(!MOODS.slice(1).includes(mood))return;
if(!confirm(n.name+"の「"+mood+"」を"+(n.expressions?.[mood]?"再生成":"生成")+"しますか？ 画像生成枠を1回消費します。"))return;
busy=true;refreshUsage();renderInfo();status(n.name+"の表情を生成中…");
try{
const img=await requestImage("Anime visual novel character portrait, one fully clothed character, consistent appearance, plain background, no text. Expression: "+mood+"; Appearance: "+(n.portraitPrompt||n.appearance)+"; Japanese appearance: "+n.appearance,320,0.55,90000);
const old=n.expressions;n.expressions={...old,[mood]:img};if(!await persist()){n.expressions=old;throw Error("保存容量不足");}
imageStatus(n.name+"："+mood+"の画像を保存しました。");
status("表情差分を保存しました。物語のアイコンは通常画像に固定されています。");
}catch(e){imageStatus(e.message||"画像生成失敗");status(e.message||"画像生成失敗");}finally{busy=false;refreshUsage();renderInfo();showStory();}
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
function npcManualPanel(w,n,quickActions=false,editor=false){
 const pickBatch=(zip=false,mood="")=>editor?pickEditorBatch(n.name,zip,mood):pickManualBatch(n.name,zip);
 const pickOne=mood=>editor?pickEditorBatch(n.name,false,mood):pickManualImage({kind:"npc",name:n.name,mood});
 const removeOne=mood=>editor?removeEditorNpcImage(n.name,mood):removeManualImage({kind:"npc",name:n.name,mood});
 const panel=document.createElement("details");panel.className="manual-image-panel";panel.open=true;
 const count=MOODS.filter(m=>manualNpcImage(w,n.name,m)).length;
 const summary=document.createElement("summary");summary.textContent="自分の画像を登録（"+count+"/5）";panel.appendChild(summary);
 if(!quickActions){const batch=manualControl("＋ 画像をまとめて選ぶ（最大5枚）",()=>pickBatch());panel.appendChild(batch);panel.appendChild(manualControl("＋ ZIPで画像を一括登録",()=>pickBatch(true)));}
 const grid=document.createElement("div");grid.className="manual-slot-grid";
 for(const mood of MOODS){
  const card=document.createElement("div");card.className="manual-slot";
  const image=manualNpcImage(w,n.name,mood);
  const pick=manualControl("",()=>pickOne(mood));pick.className="manual-slot-pick";
  pick.setAttribute("aria-label",n.name+"の"+mood+"画像を"+(image?"変更":"登録"));
  const preview=document.createElement(image?"img":"span");
  if(image){preview.src=image;preview.alt=mood;preview.loading="lazy";}else{preview.className="manual-slot-empty";preview.textContent="＋";preview.setAttribute("aria-hidden","true");}
  const label=document.createElement("strong");label.textContent=mood;
  const state=document.createElement("small");state.textContent=image?"変更":"画像を選ぶ";
  pick.append(preview,label,state);card.appendChild(pick);
  if(image){const del=manualControl("外す",()=>removeOne(mood));del.classList.add("manual-slot-remove");del.setAttribute("aria-label",n.name+"の"+mood+"手動画像を外す");card.appendChild(del);}
  grid.appendChild(card);
 }
 panel.appendChild(grid);
 if(editor){if(editorBatchDraft?.session===editorImageSession&&npcKey(editorBatchDraft.name)===npcKey(n.name))panel.appendChild(renderManualBatch(w,editorBatchDraft));}
 else if(manualBatchDraft?.workId===w.id&&npcKey(manualBatchDraft.name)===npcKey(n.name))panel.appendChild(renderManualBatch(w,manualBatchDraft));
 const hint=document.createElement("p");hint.className="small";hint.textContent=editor?"画像を確認して編集に追加し、最後に「作品を保存」で確定します。AI画像は残ります。":"画像枠をタップして登録。まとめて選ぶとファイル名から表情を推定し、保存前に確認できます。AI画像は残ります。";panel.appendChild(hint);
 return panel;
}
function guessImageMood(filename){
 const name=str(filename).normalize("NFKC").toLowerCase().replace(/\.[^.]+$/,"");
 const matches=[];
 const patterns=[["通常",/(?:通常|基本|標準|通常立ち絵)|(?:^|[ _.-])(?:normal|neutral|base|default|portrait)(?:$|[ _.-])/],["笑顔",/(?:笑顔|微笑|笑い)|(?:^|[ _.-])(?:smile|smiling|happy|happiness|joy)(?:$|[ _.-])/],["怒り",/(?:怒り|怒顔|怒る)|(?:^|[ _.-])(?:anger|angry|mad)(?:$|[ _.-])/],["悲しみ",/(?:悲しみ|悲しい|泣き|涙)|(?:^|[ _.-])(?:sad|sadness|cry|crying)(?:$|[ _.-])/],["驚き",/(?:驚き|驚く|びっくり)|(?:^|[ _.-])(?:surprise|surprised|shock|shocked)(?:$|[ _.-])/]];
 for(const [mood,re] of patterns)if(re.test(name))matches.push(mood);
 return matches.length===1?matches[0]:"";
}
function assignBatchMoods(files,manifest={}){
 const seen=new Set();
 const guessed=files.map(file=>{const key=npcKey(planFilename(file.name)),matches=MOODS.filter(m=>manifest[m]?.file&&npcKey(planFilename(manifest[m].file))===key);return matches.length===1?matches[0]:matches.length>1?"":guessImageMood(file.name);});
 const assigned=guessed.map(m=>{if(!m||seen.has(m))return "";seen.add(m);return m;});
 if(files.length===5&&seen.size===4&&!seen.has("通常")&&guessed.filter(m=>!m).length===1)assigned[guessed.indexOf("")]="通常";
 return assigned;
}
function npcImageTargetExists(w,name){
 return !!w&&(w.info.npcs.some(n=>npcKey(n.name)===npcKey(name))||!!plannedNpc(w,name));
}
function pickManualBatch(name,zip=false){
 const w=current();if(!w||busy||storageBlocked||!npcImageTargetExists(w,name))return;
 if(!manualNpc(w,name)&&w.manualImages.npcs.length>=MANUAL_NPC_LIMIT){status("手動画像を登録できる人物は1作品100人までです。");return;}
 if(manualBatchDraft&&!confirm("未保存の一括選択を破棄して新しく画像を選びますか？"))return;
 pendingManualBatch={name,workId:w.id};const field=$(zip?"manualImageZipFile":"manualImageBatchFile");field.value="";field.click();
}
function renderManualBatch(w,draft){
 const wrap=document.createElement("div");wrap.className="manual-batch-list";wrap.setAttribute("data-batch-preview","");
 const title=document.createElement("strong");title.textContent=draft.editor?"画像と表情を確認して編集に追加":"画像と表情を確認して保存";wrap.appendChild(title);
 const selectors=[];
 for(const [i,item] of draft.items.entries()){
  const row=document.createElement("div");row.className="manual-batch-row";
  const img=document.createElement("img");img.src=item.image;img.alt=item.filename;
  const content=document.createElement("div"),file=document.createElement("small");file.textContent=item.filename;
  const select=document.createElement("select");select.setAttribute("aria-label",item.filename+"の表情");select.setAttribute("data-manual-image","");
  for(const m of ["",...MOODS]){const opt=document.createElement("option");opt.value=m;opt.textContent=m?m+(manualNpcImage(w,draft.name,m)?"（登録済み・変更）":""):"選択しない";select.appendChild(opt);}
  select.value=item.mood;select.disabled=busy||storageBlocked;
  select.onchange=()=>{item.mood=select.value;validate();};selectors.push(select);content.append(file,select);row.append(img,content);wrap.appendChild(row);
 }
 const feedback=document.createElement("p");feedback.className="small";feedback.setAttribute("role","status");wrap.appendChild(feedback);
 const row=document.createElement("div");row.className="row";
 const save=manualControl(draft.editor?"選んだ画像を編集に追加":"選んだ画像を保存",()=>draft.editor?saveEditorBatch(draft):saveManualBatch(draft));save.removeAttribute("data-manual-image");
 const cancel=manualControl("キャンセル",()=>{if(draft.editor){if(editorBatchDraft===draft){editorBatchDraft=null;refreshEditorImages();}}else if(manualBatchDraft===draft){manualBatchDraft=null;renderInfo();} });row.append(save,cancel);wrap.appendChild(row);
 function validate(){
  const moods=draft.items.map(x=>x.mood).filter(Boolean),duplicate=new Set(moods).size!==moods.length;
  feedback.textContent=duplicate?"同じ表情を複数選んでいます。1枚ずつ割り当ててください。":moods.length?moods.length+"枚を保存します。未選択の画像・既存の他の表情は変更しません。":"保存する画像の表情を選択してください。";
  save.disabled=busy||storageBlocked||duplicate||!moods.length;
 }
 validate();return wrap;
}
function mergeNpcBatchData(old,name,items){
 const assignments=items.filter(x=>x.mood);
 if(!assignments.length||assignments.some(x=>!MOODS.includes(x.mood)||!imageData(x.image,90000))||new Set(assignments.map(x=>x.mood)).size!==assignments.length)throw Error("画像の表情またはデータを確認してください。");
 const next=cleanManualImages(old);
 let n=next.npcs.find(x=>npcKey(x.name)===npcKey(name));
 if(!n){if(next.npcs.length>=MANUAL_NPC_LIMIT)throw Error("人物画像の登録上限です。");n={name,portrait:"",expressions:{}};next.npcs.push(n);}
 for(const item of assignments){if(item.mood==="通常")n.portrait=item.image;else n.expressions[item.mood]=item.image;}
 return {next,count:assignments.length};
}
async function applyNpcImageBatch(w,name,items){
 if(!npcImageTargetExists(w,name))throw Error("対象の人物が見つかりません。");
 const old=w.manualImages,{next,count}=mergeNpcBatchData(old,name,items);
 w.manualImages=next;if(!await persist()){w.manualImages=old;throw Error("保存容量が不足しています。以前の画像とセーブは保持されています。");}
 return count;
}
async function saveManualBatch(draft){
 const w=current();if(busy||storageBlocked||manualBatchDraft!==draft||!w||w.id!==draft.workId)return;
 const replacements=draft.items.filter(x=>x.mood&&manualNpcImage(w,draft.name,x.mood));
 if(replacements.length&&!confirm("登録済みの "+replacements.map(x=>x.mood).join("・")+" の手動画像を変更しますか？ AI画像や他の表情は残ります。"))return;
 try{const count=await applyNpcImageBatch(w,draft.name,draft.items);manualBatchDraft=null;renderInfo();showStory();status(count+"枚の手動画像を保存しました。AI通信は使用していません。");}catch(e){status(e.message);}
}
const ZIP_MAX_BYTES=30*1024*1024,ZIP_MAX_TOTAL=60*1024*1024;
const ZIP_IMAGE_TYPES={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",bmp:"image/bmp",heic:"image/heic",heif:"image/heif",avif:"image/avif"};
function zipCrc32(bytes){
 let crc=0xffffffff;
 for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
async function inflateZipImage(bytes,method,size){
 if(method===0){if(bytes.length!==size)throw Error("ZIPの画像サイズが一致しません。");return bytes;}
 if(method!==8)throw Error("このZIP圧縮方式には対応していません。");
 if(typeof DecompressionStream!=="function")throw Error("このブラウザはZIP展開に未対応です。iPhoneのSafariを更新するか、展開済み画像を選択してください。");
 let stream;
 try{stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));}catch(e){throw Error("このブラウザではZIPを展開できません。展開済み画像を選択してください。");}
 const reader=stream.getReader(),output=new Uint8Array(size);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>size)throw Error("ZIPの展開サイズが上限を超えました。");output.set(value,offset);offset+=value.length;}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}
 finally{reader.releaseLock();}
 if(offset!==size)throw Error("ZIPの画像サイズが一致しません。");return output;
}
async function unpackImageZip(file){
 if(!file||file.size>ZIP_MAX_BYTES||file.size<22)throw Error("30MB以下の正常なZIPを選択してください。");
 const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}}
 if(end<0)throw Error("ZIPが破損しているか、対応外の形式です。");
 const count=u16(end+10),centralSize=u32(end+12),centralStart=u32(end+16),centralEnd=centralStart+centralSize;
 if(u16(end+4)||u16(end+6)||u16(end+8)!==count||count>256||centralEnd>end)throw Error("分割ZIP、ZIP64、または項目数の多いZIPには対応していません。");
 const entries=[];let pos=centralStart,total=0;
 for(let i=0;i<count;i++){
  if(pos+46>centralEnd||u32(pos)!==0x02014b50)throw Error("ZIPの目録が破損しています。");
  const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),compressed=u32(pos+20),size=u32(pos+24),nameLen=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),offset=u32(pos+42);
  const next=pos+46+nameLen+extra+comment;if(next>centralEnd)throw Error("ZIPの目録が破損しています。");
  let path;const encoded=bytes.subarray(pos+46,pos+46+nameLen);
  try{path=new TextDecoder("utf-8",{fatal:true}).decode(encoded);}catch{path=new TextDecoder("shift_jis").decode(encoded);}
  pos=next;const parts=path.replace(/\\/g,"/").split("/"),name=parts[parts.length-1],ext=name.split(".").pop().toLowerCase(),type=ZIP_IMAGE_TYPES[ext];
  if(!name||typeof type!=="string"||parts.some(x=>x==="__MACOSX"||x.startsWith(".")))continue;
  if(flags&1)throw Error("パスワード付きZIPには対応していません。");
  if(method!==0&&method!==8)throw Error("このZIP圧縮方式には対応していません。");
  total+=size;if(!size||size>ZIP_MAX_BYTES||total>ZIP_MAX_TOTAL||entries.length>=5)throw Error("ZIPには画像5枚まで、各30MB以下・展開後合計60MB以下で入れてください。");
  if(offset+30>centralStart||u32(offset)!==0x04034b50||u16(offset+8)!==method||(u16(offset+6)&1))throw Error("ZIPの画像情報が破損しています。");
  const start=offset+30+u16(offset+26)+u16(offset+28);
  if(start+compressed>centralStart)throw Error("ZIPの画像データが破損しています。");
  entries.push({name,type,method,crc,size,start,compressed});
 }
 if(pos!==centralEnd)throw Error("ZIPの目録サイズが一致しません。");
 if(!entries.length)throw Error("ZIPの中に対応する画像がありません。");
 const files=[];
 for(const e of entries){const data=await inflateZipImage(bytes.subarray(e.start,e.start+e.compressed),e.method,e.size);if(zipCrc32(data)!==e.crc)throw Error("ZIP内の画像が破損しています。");files.push(new File([data],e.name,{type:e.type}));}
 return files;
}
async function handleManualBatch(field,zip=false){
 let files=Array.from(field.files||[]);const target=pendingManualBatch,w=current();pendingManualBatch=null;field.value="";
 if(!files.length||!target||!w||w.id!==target.workId||busy||storageBlocked)return;
 busy=true;refreshUsage();
 try{
  if(zip){status("ZIPを展開中…");files=await unpackImageZip(files[0]);}
  if(files.length>5)throw Error("画像は一度に5枚まで選択してください。");
  if(files.some(f=>f.size>30*1024*1024||f.type&&!f.type.startsWith("image/")))throw Error("30MB以下の画像を選択してください。");
  const moods=assignBatchMoods(files,plannedNpc(w,target.name)?.expressions||{}),items=[];
  for(const [i,file] of files.entries()){
   status("画像を圧縮中… "+(i+1)+"/"+files.length);const url=URL.createObjectURL(file);
   try{items.push({filename:file.name||"画像 "+(i+1),mood:moods[i],image:await compressedImage(url,320,.6,90000)});}finally{URL.revokeObjectURL(url);}
  }
  if(current()!==w||!npcImageTargetExists(w,target.name))throw Error("対象の人物が変わったため選択を中止しました。");
  manualBatchDraft={...target,items};status("画像の表情を確認して保存してください。");
 }catch(e){status(e.message||"画像を読み込めませんでした。JPEG・PNGなどでお試しください。");}
 finally{busy=false;refreshUsage();renderInfo();if(manualBatchDraft?.workId===w.id&&npcKey(manualBatchDraft.name)===npcKey(target.name)){const root=$(activeGameTab==="Plans"?"panePlans":"panePeople");root?.querySelector("[data-batch-preview]")?.scrollIntoView({block:"nearest"});}}
}
$("manualImageBatchFile").addEventListener("change",()=>handleManualBatch($("manualImageBatchFile")));
$("manualImageZipFile").addEventListener("change",()=>handleManualBatch($("manualImageZipFile"),true));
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
 if(target.kind==="npc"&&!w.info.npcs.some(n=>n.name===target.name)&&!plannedNpc(w,target.name))return;
 if(target.kind==="npc"&&!manualNpc(w,target.name)&&w.manualImages.npcs.length>=MANUAL_NPC_LIMIT){status("手動画像を登録できる人物は1作品100人までです。");return;}
 const previous=target.kind==="player"?w.manualImages.player:target.kind==="npc"?manualNpcImage(w,target.name,target.mood):"";
 if(previous&&!confirm("登録済みの手動画像を変更しますか？ AI画像はそのまま残ります。"))return;
 pendingManualImage={...target,workId:w.id};const field=$("manualImageFile");field.value="";field.click();
}
async function updateManualImage(w,target,image){
 const old=w.manualImages,next=cleanManualImages(old);
 if(target.kind==="player")next.player=image;
 else if(target.kind==="npc"){
  if(!MOODS.includes(target.mood)||(!w.info.npcs.some(n=>n.name===target.name)&&!plannedNpc(w,target.name)))throw Error("対象の人物が見つかりません。");
  let n=next.npcs.find(n=>npcKey(n.name)===npcKey(target.name));
  if(!n){if(!image)return;if(next.npcs.length>=MANUAL_NPC_LIMIT)throw Error("人物画像の登録上限です。");n={name:target.name,portrait:"",expressions:{}};next.npcs.push(n);}
  if(target.mood==="通常")n.portrait=image;else if(image)n.expressions[target.mood]=image;else delete n.expressions[target.mood];
  next.npcs=next.npcs.filter(n=>n.portrait||Object.keys(n.expressions).length);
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
