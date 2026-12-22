function cleanState(raw={},includeHistory=false,legacyHistory=str(raw?.history)){
const state={
memory:str(raw?.memory),info:normalizeInfo(raw?.info,legacyHistory),scene:cleanScene(raw?.scene),rpg:cleanRpg(raw?.rpg,raw?.scene),extras:cleanExtras(raw?.extras,includeHistory?countTurns(raw?.history):Infinity),choices:cleanChoices(raw?.choices),
socialPosts:cleanSocialPosts(raw?.socialPosts,includeHistory?countTurns(raw?.history):Infinity),
phone:cleanPhone(raw?.phone,includeHistory?countTurns(raw?.history):Infinity),
appraisals:cleanAppraisals(raw?.appraisals,includeHistory?countTurns(raw?.history):Infinity),
dialogueMoods:cleanDialogueMoods(raw?.dialogueMoods,includeHistory?countTurns(raw?.history):Infinity),
revisionNote:trimField(raw?.revisionNote,1600),lastActive:Number.isFinite(raw?.lastActive)?Math.max(0,raw.lastActive):0
};
if(includeHistory){state.history=str(raw?.history);state.draft=str(raw?.draft);}
return state;
}
function cleanUndo(raw,history){
return Array.isArray(raw)?raw.slice(-UNDO_LIMIT).filter(x=>x&&Number.isInteger(x.historyLength)&&x.historyLength>=0&&x.historyLength<=history.length&&str(x.action).trim()).map(x=>({
...cleanState(x,false,history.slice(0,x.historyLength)),historyLength:x.historyLength,action:str(x.action),setting:str(x.setting)
})): [];
}
function cleanSlots(raw){
return Array.from({length:SLOT_LIMIT},(_,i)=>{
const x=Array.isArray(raw)?raw[i]:null;
return x&&x.state&&typeof x.state.history==="string"?{savedAt:Number.isFinite(x.savedAt)?x.savedAt:0,state:cleanState(x.state,true),setting:str(x.setting)}:null;
});
}
function normalizeWork(w){
const info=w.info||{},npcArchive=cleanNpcArchive(w.npcArchive),normalizedInfo=normalizeInfo(info,str(w.history));
normalizedInfo.npcs=filterArchivedNpcs({npcArchive},normalizedInfo.npcs);

return {
id:str(w.id)||uid(),
title:str(w.title)||"無題の作品",
description:str(w.description),
setting:str(w.setting),
cover:str(w.cover).startsWith("data:image/")?w.cover:"",
history:str(w.history),
memory:str(w.memory),
draft:str(w.draft),
info:normalizedInfo,
npcArchive,
plannedNpcs:cleanPlannedNpcs(w.plannedNpcs),
scene:cleanScene(w.scene),
rpg:cleanRpg(w.rpg,w.scene),extras:cleanExtras(w.extras,countTurns(w.history)),
choices:cleanChoices(w.choices),
socialPosts:cleanSocialPosts(w.socialPosts,countTurns(w.history)),
phone:cleanPhone(w.phone,countTurns(w.history)),
appraisals:cleanAppraisals(w.appraisals,countTurns(w.history)),
dialogueMoods:cleanDialogueMoods(w.dialogueMoods,countTurns(w.history)),
undo:cleanUndo(w.undo,str(w.history)),
slots:cleanSlots(w.slots),
backgrounds:cleanBackgrounds(w.backgrounds),
manualImages:cleanManualImages(w.manualImages),
revisionNote:trimField(w.revisionNote,1600),
lastActive:Number.isFinite(w.lastActive)?Math.max(0,w.lastActive):0,
autonomous:w.autonomous===true
};
}

function normalizeDb(raw){
if(!raw||!Array.isArray(raw.works)){
throw new Error("保存形式が不正です。");
}

if(raw.works.some(w=>!w||typeof w!=="object"||Array.isArray(w))){
throw new Error("作品データが不正です。");
}

const works=raw.works.map(normalizeWork);
const ids=new Set();

works.forEach(w=>{
if(ids.has(w.id))w.id=uid();
ids.add(w.id);
});

return {
works,
limit:Number.isInteger(raw.limit)&&raw.limit>=1&&raw.limit<=1000?raw.limit:500,
usage:{
day:str(raw.usage?.day),
count:Number.isInteger(raw.usage?.count)?Math.max(0,raw.usage.count):0,
zone:str(raw.usage?.zone)
},
portraitUsage:{day:str(raw.portraitUsage?.day),count:Math.max(0,Number(raw.portraitUsage?.count)||0)},
audio:{enabled:raw.audio?.enabled===true,volume:Number.isFinite(Number(raw.audio?.volume))?Math.max(0,Math.min(1,Number(raw.audio.volume))):0.8},
autoPortrait:raw.autoPortrait!==false
};
}

function persist(){
if(storageBlocked){
status("保存を停止しています。バックアップから復元してください。");
return false;
}

try{
localStorage.setItem(KEY,JSON.stringify(db));
return true;
}catch(e){
status("保存に失敗しました。端末の保存容量を確認してください。");
return false;
}
}

function today(){
const parts=new Intl.DateTimeFormat("en-US",{
timeZone:"America/Los_Angeles",
year:"numeric",
month:"2-digit",
day:"2-digit"
}).formatToParts(new Date());

const get=t=>parts.find(p=>p.type===t)?.value;

return get("year")+"-"+get("month")+"-"+get("day");
}

function imageBlockReason(){
 if(storageBlocked)return "保存データの保護中です。";
 if(busy)return "通信・保存処理中です。";
 if(db.portraitUsage.count>=PORTRAIT_LIMIT)return "本日の画像通信の独自上限です。日本時間16時（夏時間）／17時（冬時間）に回復します。";
 return "";
}
function refreshImageControls(){
 const reason=imageBlockReason();
 const remaining=Math.max(0,PORTRAIT_LIMIT-db.portraitUsage.count);
 const text="画像通信：残り "+remaining+" / "+PORTRAIT_LIMIT+" 回（失敗した通信も試行に含む）"+(reason?"｜"+reason:"");
 for(const id of ["portraitUsage","npcImageUsage"]){const el=$(id);if(el.textContent!==text)el.textContent=text;}
 for(const el of document.querySelectorAll("[data-manual-image]"))el.disabled=busy||storageBlocked;
 for(const button of document.querySelectorAll("#npcList [data-image-generate]")){
  button.disabled=!!reason;button.title=reason;
 }
}
function refreshUsage(){
if(db.usage.zone!=="Pacific"){
db.usage.day=today();
db.usage.zone="Pacific";
}else if(db.usage.day!==today()){
db.usage={day:today(),count:0,zone:"Pacific"};
}

if(db.portraitUsage?.day!==today())db.portraitUsage={day:today(),count:0};
refreshImageControls();
const left=Math.max(0,db.limit-db.usage.count);

$("remaining").textContent=left;
$("gameRemaining").textContent="残り "+left;
$("limitText").textContent=" / "+db.limit+"回";
$("meter").style.width=Math.min(100,left/db.limit*100)+"%";
$("usageText").textContent="本日の送信回数："+db.usage.count+"回";
$("send").disabled=busy||left===0||storageBlocked;refreshStoryControls();
}

function saveLimit(){
if(busy||storageBlocked)return;

const n=Number($("dailyLimit").value);

if(!Number.isInteger(n)||n<1||n>1000){
status("1〜1000の整数を入力してください。");
return;
}

const old=db.limit;
db.limit=n;

if(persist()){
status("送信上限を保存しました。");
}else{
db.limit=old;
}

refreshUsage();
}

