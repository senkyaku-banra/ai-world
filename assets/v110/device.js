function renderEventOptions(w){
 const select=$("eventImageTurn"),previous=select.dataset.work===w.id?select.value:"";
 select.dataset.work=w.id;select.replaceChildren();
 for(const p of eventScenes(w)){const opt=document.createElement("option");opt.value=p.turn+"|"+p.anchor;opt.textContent=p.label;select.appendChild(opt);}
 select.value=[...select.options].some(o=>o.value===previous)?previous:select.options[select.options.length-1]?.value||"";
}
function renderAlbum(w){
const album=$("albumGrid");album.replaceChildren();renderEventOptions(w);
const images=[];
if(w.manualImages?.player)images.push({src:w.manualImages.player,label:"主人公 ・ 手動画像"});
for(const n of w.manualImages?.npcs||[]){if(n.portrait)images.push({src:n.portrait,label:n.name+" ・ 手動画像"});for(const [mood,pic] of Object.entries(n.expressions||{}))images.push({src:pic,label:n.name+" ・ "+mood+"（手動）"});}
const scenes=eventScenes(w);for(const e of w.manualImages?.events||[])images.push({src:e.image,label:e.title+" ・ "+(scenes.some(p=>p.turn===e.turn&&p.anchor===e.anchor)?(e.turn?"ターン "+e.turn:"導入"):"過去の場面・アルバムのみ"),eventId:e.id});
if(w.cover)images.push({src:w.cover,label:"作品サムネイル"});
for(const n of w.info.npcs){if(n.portrait)images.push({src:n.portrait,label:n.name});for(const [mood,pic] of Object.entries(n.expressions||{}))if(pic)images.push({src:pic,label:n.name+" ・ "+mood});}
for(const e of w.npcArchive||[]){const n=e.npc;if(n.portrait)images.push({src:n.portrait,label:n.name+" ・ 削除済み記録"});for(const [mood,pic] of Object.entries(n.expressions||{}))if(pic)images.push({src:pic,label:n.name+" ・ "+mood+"（削除済み記録）"});}
for(const [place,src] of Object.entries(w.backgrounds||{}))if(src)images.push({src,label:place+" ・ 背景"});
if(!images.length){const empty=document.createElement("div");empty.className="empty-feed";empty.textContent="まだ保存済み画像がありません。";album.appendChild(empty);return;}
for(const item of images){
const card=document.createElement("div");card.className="album-card";
const img=document.createElement("img");img.src=item.src;img.alt=item.label;img.loading="lazy";
const label=document.createElement("span");label.textContent=item.label;card.append(img,label);if(item.eventId){const del=makeButton("イベント画像を外す","secondary",()=>removeEventImage(item.eventId));del.setAttribute("data-manual-image","");del.disabled=busy||storageBlocked;card.appendChild(del);}album.appendChild(card);
}
}
function renderDevice(w){
const past=countTurns(w.history);
$("deviceTurn").textContent="ターン "+past;
$("devicePlace").textContent=w.scene.place||"場所未確定";
$("deviceDate").textContent=[w.scene.date,w.scene.time,w.scene.season].filter(Boolean).join(" ・ ")||"日時未確定";
const image=w.backgrounds?.[w.scene.place]||w.cover||"";
const wall=$("deviceWallpaper");wall.classList.toggle("hidden",!image);$("terminalHome").classList.toggle("has-wallpaper",!!image);if(image)wall.src=image;else wall.removeAttribute("src");
renderSocial(w);if(activeGameTab==="Album")renderAlbum(w);if(activeGameTab==="Phone")renderPhone(w);if(activeGameTab==="Appraisal")renderAppraisals(w);if(activeGameTab==="Plans")renderPlanPanel("game",w);
}
function renderScene(w){
const sc=w.scene;
$("scenePlace").textContent=sc.place||"場所未確定";
const meta=$("sceneMeta");meta.replaceChildren();
for(const val of [sc.date,sc.time,sc.season].filter(Boolean)){const chip=document.createElement("span");chip.textContent=val;meta.appendChild(chip);}
const banner=$("sceneBanner"),image=w.backgrounds?.[sc.place];
banner.classList.toggle("has-art",!!image);banner.style.backgroundImage=image?"url("+image+")":"";
const preview=$("scenePreview");preview.classList.toggle("hidden",!image);if(image)preview.src=image;else preview.removeAttribute("src");
$("sceneInfo").textContent=["現在地："+(sc.place||"未確定"),"日付："+(sc.date||"未確定"),"時刻："+(sc.time||"未確定"),"季節："+(sc.season||"未確定"),"所持品・所持金："+(sc.inventory||"主人公ステータスを参照")].join("\n");
const map=$("mapList");map.replaceChildren();
const knownPlaces=cleanRpg(w.rpg,w.scene).visited.map(rpgKey);
for(const loc of sc.locations){
const node=document.createElement("li");node.className="map-node"+(loc.name===sc.place?" current-node":"");
const name=document.createElement("strong");name.textContent=(loc.name===sc.place?"現在地：":"")+loc.name;node.appendChild(name);
for(const t of [loc.detail,loc.connection&&"つながり："+loc.connection].filter(Boolean)){const d=document.createElement("small");d.textContent=t;node.appendChild(d);}
if(rpgKey(loc.name)!==rpgKey(sc.place)){node.append(rpgText("small",knownPlaces.includes(rpgKey(loc.name))?"訪問済み":"判明済み・未訪問"),rpgButton("移動を入力",loc.name+"へ移動する。移動可能な経路で向かう。"));}
map.appendChild(node);
}
if(!sc.locations.length){const li=document.createElement("li");li.className="small";li.textContent="物語で判明した場所が記録されます。";map.appendChild(li);}
$("relationshipInfo").textContent=sc.relations.length?sc.relations.map(r=>r.from+" → "+r.to+"："+r.state).join("\n"):"NPC同士の関係はまだ記録されていません。";
$("eventInfo").textContent=sc.events.length?"世界の出来事（最新）\n"+sc.events.slice(-8).reverse().map(e=>"・"+e).join("\n"):"世界イベントはまだ記録されていません。";
renderSlots();refreshStoryControls();renderDevice(w);
for(const name of cleanRpg(w.rpg,w.scene).visited.filter(x=>!sc.locations.some(l=>rpgKey(l.name)===rpgKey(x)))){const node=document.createElement("li");node.className="map-node";node.append(rpgText("strong",name),rpgText("small","訪問済み"),...(rpgKey(name)!==rpgKey(sc.place)?[rpgButton("移動を入力",name+"へ移動する。移動可能な経路で向かう。")]:[]));map.append(node);}
renderRpg(w);renderShops(w);renderExchange(w);
}
function renderSlots(){
const w=current(),list=$("slots");list.replaceChildren();if(!w)return;
w.slots.forEach((slot,i)=>{
const node=document.createElement("div");node.className="slot";
const title=document.createElement("strong");title.textContent="スロット "+(i+1);node.appendChild(title);
const detail=document.createElement("p");detail.className="small";detail.textContent=slot?new Date(slot.savedAt).toLocaleString("ja-JP")+"｜"+(slot.state.scene.place||"場所未確定"):"未使用";node.appendChild(detail);
const row=document.createElement("div");row.className="row";
const save=makeButton("保存","secondary",()=>saveSlot(i)),load=makeButton("ロード","secondary",()=>loadSlot(i)),del=makeButton("削除","danger",()=>deleteSlot(i));
save.disabled=busy||storageBlocked;load.disabled=del.disabled=busy||storageBlocked||!slot;
row.append(save,load,del);node.appendChild(row);list.appendChild(node);
});
}
function snapshot(w,withHistory=false){
const state=cleanState(w,withHistory);
if(!withHistory)state.info.npcs=state.info.npcs.map(n=>({...n,portrait:"",expressions:{}}));
return state;
}
function restoreCheckpoint(w,cp){
const out=clone(w),state=cleanState(cp);
state.info.npcs=state.info.npcs.map(n=>{
const old=w.info.npcs.find(x=>npcKey(x.name)===npcKey(n.name));
return old?{...n,portrait:old.portrait,expressions:old.expressions,portraitAttemptAt:old.portraitAttemptAt,portraitError:old.portraitError}:n;
});
Object.assign(out,state,{history:w.history.slice(0,cp.historyLength),draft:cp.action,setting:cp.setting});
out.info.npcs=filterArchivedNpcs(out,out.info.npcs);
return out;
}
async function replaceCurrent(old,next){
const index=db.works.findIndex(x=>x.id===old.id);if(index<0)return false;
db.works[index]=next;
if(!await persist()){db.works[index]=old;return false;}
return true;
}
function syncGame(w){
$("gameSetting").value=w.setting;$("memory").value=w.memory;$("action").value=w.draft;$("autonomous").checked=w.autonomous;
showStory();renderInfo();
}
async function undoStory(){
const w=current(),cp=w?.undo.at(-1);if(busy||storageBlocked||!cp)return;
if(!confirm("直前の物語・記憶・世界状態を巻き戻しますか？ 消費済みの通信回数は戻りません。"))return;
const next=restoreCheckpoint(w,cp);next.undo=w.undo.slice(0,-1);if(str(cp.action).startsWith(SHOP_ACTION))next.draft=w.draft;
if(await replaceCurrent(w,next)){syncGame(next);status("直前の行動前に戻しました。");}
}
async function regenerateStory(){
if(isShopLocalTurn(current())){status("店舗取引は巻き戻してから再取引してください。");return;}
const w=current(),cp=w?.undo.at(-1);if(busy||storageBlocked||!cp)return;
if(!confirm("直前の物語を別の展開に再生成しますか？ 成功するまで現在の物語を保持します。"))return;
await play({regenerate:true,checkpoint:cp});
}
function editLatestStory(){
if(isShopLocalTurn(current())){status("店舗取引は巻き戻してから再取引してください。");return;}
const w=current();if(!w||busy||storageBlocked)return;
const last=storyParts(w.history).at(-1);if(last?.action===undefined)return;
storyEditSession={id:w.id,history:w.history};
$("storyEditText").value=last.story;$("storyEditor").classList.toggle("hidden",false);$("storyEditText").focus({preventScroll:true});
}
function cancelStoryEdit(){
storyEditSession=null;$("storyEditor").classList.add("hidden");
}
async function commitStoryEdit(){
const w=current();if(!w||busy||storageBlocked||!storyEditSession)return;
if(w.id!==storyEditSession.id||w.history!==storyEditSession.history){cancelStoryEdit();status("物語が変わったため編集を開き直してください。");return;}
const last=storyParts(w.history).at(-1),value=$("storyEditText").value.trim();
if(!value){status("物語を入力してください。");return;}
if(value===last.story){cancelStoryEdit();return;}
const updated=value.replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
const next=clone(w);
next.history=w.history.slice(0,last.start)+"\n\n【あなた】\n"+last.action+"\n\n【物語】\n"+updated;
next.revisionNote=("最新の物語をユーザーが修正。修正後の本文を事実として、矛盾する記憶・状態を次の応答で修正する。修正後："+updated).slice(0,1600);
next.choices=[];next.draft=$("action").value;
next.socialPosts=cleanSocialPosts(w.socialPosts).filter(p=>p.kind==="player"||p.turn<countTurns(w.history));
next.dialogueMoods=cleanDialogueMoods(w.dialogueMoods,countTurns(w.history)-1);
next.appraisals=cleanAppraisals(w.appraisals,countTurns(w.history)-1);
const checkpoint=w.undo.at(-1);next.extras=cleanExtras(checkpoint?.historyLength===last.start&&checkpoint.extras?checkpoint.extras:w.extras,countTurns(w.history)-1);
if(await replaceCurrent(w,next)){syncGame(next);status("文章を保存しました。次の行動で記録を再照合します。");}
}
async function saveSlot(i){
const w=current();if(!w||busy||storageBlocked)return;
if(w.slots[i]&&!confirm("このスロットを上書きしますか？"))return;
if(!await saveCurrent(true))return;
const old=w.slots[i];w.slots[i]={savedAt:Date.now(),state:snapshot(w,true),setting:w.setting};
if(!await persist()){w.slots[i]=old;return;}
renderSlots();status("スロット "+(i+1)+" に保存しました。");
}
async function loadSlot(i){
const w=current(),slot=w?.slots[i];if(!slot||busy||storageBlocked)return;
if(!confirm("このスロットをロードしますか？ 現在の進行は置き換わります。"))return;
const next={...clone(w),...clone(slot.state),setting:slot.setting,undo:[]};
next.info.npcs=filterArchivedNpcs(next,next.info.npcs);
if(await replaceCurrent(w,next)){syncGame(next);status("スロット "+(i+1)+" をロードしました。");}
}
async function deleteSlot(i){
const w=current();if(!w||busy||storageBlocked||!w.slots[i]||!confirm("このスロットを削除しますか？"))return;
const old=w.slots[i];w.slots[i]=null;if(!await persist()){w.slots[i]=old;return;}renderSlots();status("スロットを削除しました。");
}
function persistDraft(){
syncComposePreview();
const w=current();if(!w||busy||saving||storageBlocked||storageLoading)return;
w.draft=$("action").value;storeDraftJournal(w);
}
async function advanceWorld(){
if(busy||storageBlocked)return;
const value=prompt("どのくらい時間を進めますか？（例：30分、翌朝、3日）","1時間");
if(value===null||!value.trim())return;
if($("action").value.trim()&&!confirm("入力中の行動を時間経過に置き換えますか？"))return;
$("action").value="時間を進める："+value.trim().slice(0,120)+"。私の意思や行動は決めず、周囲とNPCの変化を描写して。";
await play();
}

function inferVoiceGender(n){const t=(str(n.appearance)+" "+str(n.role)+" "+str(n.personality)).toLowerCase();if(/女性|女の子|少女|female|woman|girl/.test(t))return "female";if(/男性|男の子|少年|male|man|boy/.test(t))return "male";return "neutral";}
function assignNpcVoice(n){if(!n.voiceGender||n.voiceGender==="neutral")n.voiceGender=inferVoiceGender(n);}
function syncVoiceControls(){if($("voiceEnabled"))$("voiceEnabled").checked=!!db.audio?.enabled;if($("voiceVolume"))$("voiceVolume").value=String(db.audio?.volume??0.8);}
async function saveAudioSettings(){const old=clone(db.audio||{enabled:false,volume:0.8});db.audio={enabled:$("voiceEnabled").checked,volume:Number($("voiceVolume").value)};if(!await persist()){db.audio=old;syncVoiceControls();return;}if(!db.audio.enabled&&"speechSynthesis" in window)speechSynthesis.cancel();}
function chooseJapaneseVoice(gender){if(!("speechSynthesis" in window))return null;const voices=speechSynthesis.getVoices().filter(v=>/^ja(-|_)/i.test(v.lang));if(!voices.length)return null;const re=gender==="female"?/female|woman|女性|美咲|花|京子|あかり/i:gender==="male"?/male|man|男性|一郎|太郎|健太/i:null;return (re?voices.find(v=>re.test(v.name)):null)||voices[0];}
function speakText(text,gender="neutral"){if(!db.audio?.enabled||!("speechSynthesis" in window)||!text)return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang="ja-JP";u.volume=db.audio.volume??0.8;const v=chooseJapaneseVoice(gender);if(v)u.voice=v;speechSynthesis.speak(u);}
function speakCurrentStory(){const w=current();if(!w)return;const text=str(w.history).split("【物語】").pop().trim();const npc=w.info.npcs[w.info.npcs.length-1];speakText(text,npc?.voiceGender||"neutral");}

function renderInfo(){
const w=current();
if(!w)return;

const info=w.info;

renderPlayerCards(w);renderPlayerImage(w);
$("partyInfo").textContent=info.party||"まだ仲間情報がありません。";
$("questInfo").textContent=info.quests||"まだ依頼情報がありません。";
$("worldInfo").textContent=info.world||"まだ世界情勢の情報がありません。";

$("npcCount").textContent=info.npcs.length;
renderScene(w);

const list=$("npcList");
list.replaceChildren();renderNpcArchive(w);
const update=makeButton("↻ 図鑑を更新（通信なし）","secondary",refreshLocalNpcs);update.disabled=busy||storageBlocked;list.appendChild(update);
const recover=makeButton("＋ 遭遇済みの人物を手動登録","secondary",registerKnownNpcManually);recover.disabled=busy||storageBlocked;list.appendChild(recover);

if(!info.npcs.length){
const empty=document.createElement("p");empty.className="small";empty.textContent="人物の名前が判明すると自動登録されます。";list.appendChild(empty);
return;
}

info.npcs.forEach((n,index)=>{
const card=document.createElement("div");
card.className="character";
card.setAttribute("data-speaker-tone",String(speakerTone(n.name)));

const title=document.createElement("h3");
title.textContent=n.name;
card.appendChild(title);
const registered=phoneHasContact(w,n.name);
const phoneButton=makeButton(registered?"電話帳に登録済み・開く":"＋ 電話帳に登録","phone-register",()=>registered?selectGameTab("Phone"):addPhoneContact(n.name));
phoneButton.disabled=busy||storageBlocked||(!registered&&!phoneNpcAvailable(w,n.name));card.appendChild(phoneButton);
const imageActions=document.createElement("div");imageActions.className="npc-image-actions";
imageActions.append(manualControl("＋ 自分の画像を貼る",()=>pickManualImage({kind:"npc",name:n.name,mood:"通常"})),manualControl("＋ 表情画像をまとめて登録",()=>pickManualBatch(n.name)));
const zipButton=manualControl("＋ ZIPで画像を一括登録",()=>pickManualBatch(n.name,true));zipButton.classList.add("zip-upload");imageActions.appendChild(zipButton);
card.appendChild(imageActions);
if(avatarFor(n)){const img=document.createElement("img");img.src=avatarFor(n);img.alt=n.name;img.style.cssText="width:100%;max-width:15rem;border-radius:.625rem;display:block;margin:.5rem auto";card.appendChild(img);}
card.appendChild(npcManualPanel(w,n,true));
const edit=makeButton("外見を編集","secondary",()=>editAppearance(n.name));edit.disabled=busy||storageBlocked;card.appendChild(edit);
const b=makeButton(n.portrait?"画像を再生成":"画像を生成","secondary",()=>manualPortrait(n.name));b.setAttribute("data-image-generate","");card.appendChild(b);
if(n.portraitError){const error=document.createElement("p");error.className="small portrait-error";error.textContent="前回の画像生成："+n.portraitError;card.appendChild(error);}
else if(!n.portrait&&!manualNpcImage(w,n.name)){const pending=document.createElement("p");pending.className="small";pending.textContent=n.socialOnly?"まだ直接出会っていない人物です。":usableText(n.appearance)||usableText(n.portraitPrompt)?"画像未生成・手動でも生成できます。":"外見情報が未設定です。";card.appendChild(pending);}
const profile=makeButton("人格・口調を編集","secondary",()=>editNpcProfile(n.name));profile.disabled=busy||storageBlocked;card.appendChild(profile);
const gallery=document.createElement("div");gallery.className="expression-gallery";
const galleryTitle=document.createElement("h4");galleryTitle.textContent="表情差分";gallery.appendChild(galleryTitle);
const note=document.createElement("p");note.className="expression-note";note.textContent="会話の感情に合わせて保存済み画像を自動表示。未生成時は通常画像を使用します。";gallery.appendChild(note);
const grid=document.createElement("div");grid.className="expression-grid";
const icons=["🙂","😠","😢","😲"];
for(const [i,mood] of MOODS.slice(1).entries()){
 const manual=manualNpcImage(w,n.name,mood),has=!!n.expressions?.[mood],shown=manual||n.expressions?.[mood];
 const opt=makeButton("","expression-option",()=>manualExpression(n.name,mood));
 opt.setAttribute("data-image-generate","");
 const visual=document.createElement(shown?"img":"span");
 if(shown){visual.src=shown;visual.alt=n.name+"・"+mood;}else{visual.className="expression-placeholder";visual.textContent=icons[i];visual.setAttribute("aria-hidden","true");}
 const label=document.createElement("strong");label.textContent=mood;
 const state=document.createElement("small");state.textContent=manual?"手動画像／AI"+(has?"再生成":"生成"):has?"再生成":"生成（1回）";
 opt.setAttribute("aria-label",n.name+"の"+mood+"を"+(has?"再生成":"生成"));opt.append(visual,label,state);grid.appendChild(opt);
}
gallery.appendChild(grid);card.appendChild(gallery);


const detail=document.createElement("div");
detail.className="info";

detail.textContent=[
"職業・役割："+(n.role||"不明"),
"性格："+(n.personality||"不明"),
"所属："+(n.affiliation||"不明"),
"関係："+(n.relationship||"不明"),
"外見："+(n.appearance||"不明"),
"現在の状態："+(n.state||"不明"),
"目標："+(n.goal||"不明"),
"気分："+(n.mood||"通常"),
"好感度："+(rpgRelation(w,n).affinity===null?"未記録":rpgRelation(w,n).affinity+" / 100"),
"成長・変化："+(n.growth||"未記録"),
"登場："+(n.socialOnly?"SNSで判明（まだ直接出会っていない）":"通常登録"),
"SNS："+(n.socialContact?"交流した重要人物":"未交流・対象外")
].join("\n");

card.appendChild(detail);
appendNpcAppraisal(card,w,n);appendNpcMemory(card,w,n);
const remove=makeButton("図鑑から削除","danger",()=>archiveNpc(w.id,index,n));remove.disabled=busy||storageBlocked;card.appendChild(remove);
list.appendChild(card);
});
refreshImageControls();
}

function renderNpcArchive(w){
 const entries=w.npcArchive||[],panel=$("npcArchivePanel"),list=$("npcArchiveList");
 panel.classList.toggle("hidden",!entries.length);$("npcArchiveCount").textContent=entries.length;list.replaceChildren();
 for(const e of entries){
  const row=document.createElement("div");row.className="slot";
  const name=document.createElement("strong");name.textContent=e.npc.name;row.appendChild(name);
  const detail=document.createElement("p");detail.className="small";detail.textContent=[e.npc.role,e.npc.appearance,e.block?"自動再登録を停止中":"同名の別記録は維持"].filter(Boolean).join("｜");row.appendChild(detail);
  const restore=makeButton("図鑑に復元","secondary",()=>restoreArchivedNpc(e.id));restore.disabled=busy||storageBlocked;row.appendChild(restore);list.appendChild(row);
 }
}
async function archiveNpc(workId,index,npc){
 const w=current();if(!w||w.id!==workId||busy||storageBlocked||w.info.npcs[index]!==npc)return;
 const name=npc.name;
 if(!confirm("「"+name+"」のこの登録を図鑑から削除しますか？\n物語・画像は残り、削除済み一覧から復元できます。"))return;
 const next=clone(w),removed=next.info.npcs.splice(index,1)[0],key=npcKey(name);
 next.npcArchive=next.npcArchive||[];
 next.npcArchive.push({id:uid(),npc:removed,block:!next.info.npcs.some(n=>npcKey(n.name)===key),removedAt:Date.now()});
 if(!await replaceCurrent(w,next))return;
 renderInfo();showStory();status(name+"の図鑑登録を削除しました。復元できます。");
}
async function restoreArchivedNpc(id){
 const w=current();if(!w||busy||storageBlocked)return;
 const entry=(w.npcArchive||[]).find(e=>e.id===id);if(!entry)return;
 if(w.info.npcs.some(n=>npcKey(n.name)===npcKey(entry.npc.name))){status("同名の人物が図鑑にいます。こちらを復元するには、先に図鑑にある同名の記録を削除してください。");return;}
 const next=clone(w),index=next.npcArchive.findIndex(e=>e.id===id);
 const restored=next.npcArchive.splice(index,1)[0];next.info.npcs.push(restored.npc);
 for(const e of next.npcArchive)if(npcKey(e.npc.name)===npcKey(restored.npc.name))e.block=false;
 if(!await replaceCurrent(w,next))return;
 renderInfo();showStory();status(restored.npc.name+"を図鑑に復元しました。");
}
async function saveCurrent(silent=false){
const w=current();

if(!w||busy||storageBlocked)return false;

const backup=clone(w);

w.setting=$("gameSetting").value;
w.memory=$("memory").value;
w.draft=$("action").value;

const ok=await persist();

if(!ok){
Object.assign(w,backup);
}else if(!silent){
status("セーブしました！");
}

return ok;
}

async function loadCurrent(){
if(busy)return;

try{
const saved=normalizeDb(await readSavedDb());
const w=saved.works.find(x=>x.id===currentId);

if(!w)throw new Error();

db.works=db.works.map(x=>x.id===w.id?w:x);

openGame(w.id);
status("ロードしました！");

}catch(e){
status("ロードに失敗しました。");
}
}

async function resetStory(){
if(busy||storageBlocked)return;

if(!confirm("この作品の物語・記憶・図鑑を初期化しますか？ セーブスロット・背景・手動画像は残ります。"))return;

const w=current();
if(!w)return;

const backup=clone(w);

w.history="";
w.memory="";
w.draft="";
w.info=emptyInfo();
w.scene=cleanScene();w.rpg=cleanRpg();w.extras=cleanExtras();w.choices=[];w.socialPosts=[];w.phone=cleanPhone();w.appraisals=[];w.dialogueMoods=[];w.undo=[];w.revisionNote="";w.lastActive=0;

if(!await persist()){
Object.assign(w,backup);
return;
}

$("memory").value="";
$("action").value="";

showStory();
renderInfo();
status("物語を初期化しました。");
}

