// Lossless local save packing. Backups remain ordinary JSON.
const SAVE_PACK_HEADER="AWC1:";
const SAVE_POOL_HEADER="AWD1:";
const SAVE_REF="\u0001AW:";
function savePoolJson(value){
 const strings=[],ids=new Map();
 const encoded=JSON.stringify(value,(_k,v)=>{
  if(typeof v!=="string")return v;
  if(v.length<128)return v.startsWith(SAVE_REF)?SAVE_REF+"s"+v:v;
  let i=ids.get(v);if(i===undefined){i=strings.length;ids.set(v,i);strings.push(v);}
  return SAVE_REF+"r"+i;
 });
 return JSON.stringify({strings,data:JSON.parse(encoded)});
}
function saveUnpoolJson(json){
 const envelope=JSON.parse(json);
 if(!Array.isArray(envelope?.strings)||envelope.strings.some(s=>typeof s!=="string")||!envelope.data||!Array.isArray(envelope.data.works))throw Error("保存辞書が不正です。");
 return JSON.parse(JSON.stringify(envelope.data),(_k,v)=>{
  if(typeof v!=="string"||!v.startsWith(SAVE_REF))return v;
  const ref=v.slice(SAVE_REF.length);
  if(ref.startsWith("s"))return ref.slice(1);
  if(!/^r(?:0|[1-9]\d*)$/.test(ref))throw Error("保存参照が不正です。");
  const i=Number(ref.slice(1));
  if(i>=envelope.strings.length)throw Error("保存参照が見つかりません。");
  return envelope.strings[i];
 });
}
function saveHash(bytes){let h=2166136261;for(const b of bytes)h=Math.imul(h^b,16777619);return (h>>>0).toString(16);}
function saveLzEncode(input){
 const table=new Int32Array(65536);table.fill(-1);const out=new Uint8Array(input.length+Math.ceil(input.length/128)+16);
 let p=0,j=0,lit=0;
 const hash=i=>((input[i]*251+input[i+1])*251+input[i+2])&65535;
 const flush=end=>{while(lit<end){const len=Math.min(128,end-lit);out[j++]=len-1;out.set(input.subarray(lit,lit+len),j);j+=len;lit+=len;}};
 while(p+2<input.length){
  const h=hash(p),previous=table[h];table[h]=p;
  let len=0,dist=p-previous;
  if(previous>=0&&dist<=65535&&input[previous]===input[p]&&input[previous+1]===input[p+1]&&input[previous+2]===input[p+2]){
   len=3;while(len<130&&p+len<input.length&&input[previous+len]===input[p+len])len++;
  }
  // Four-byte minimum prevents expansion, including literal-block overhead.
  if(len>=5){
   flush(p);out[j++]=128+(len-3);out[j++]=dist&255;out[j++]=dist>>>8;
   for(let q=p+1;q<p+len&&q+2<input.length;q++)table[hash(q)]=q;
   p+=len;lit=p;
  }else{p++;if(p-lit===128)flush(p);}
 }
 flush(input.length);return out.slice(0,j);
}
function saveLzDecode(input,size){
 if(!Number.isSafeInteger(size)||size<0||size>128*1024*1024)throw Error("保存サイズが不正です。");
 const out=new Uint8Array(size);let p=0,j=0;
 while(p<input.length){
  const t=input[p++];
  if(t<128){const len=t+1;if(p+len>input.length||j+len>size)throw Error("保存圧縮データが不正です。");out.set(input.subarray(p,p+len),j);p+=len;j+=len;}
  else{if(p+2>input.length)throw Error("保存圧縮データが不正です。");const len=(t&127)+3,dist=input[p++]|(input[p++]<<8);if(!dist||dist>j||j+len>size)throw Error("保存圧縮参照が不正です。");for(let k=0;k<len;k++){out[j]=out[j-dist];j++;}}
 }
 if(j!==size)throw Error("保存サイズが一致しません。");return out;
}
function savePack15(bytes){
 let bits=0,acc=0,chunk=[],parts=[];
 for(const b of bytes){acc|=b<<bits;bits+=8;if(bits>=15){chunk.push(0x1000+(acc&32767));acc>>>=15;bits-=15;if(chunk.length===8192){parts.push(String.fromCharCode(...chunk));chunk=[];}}}
 if(bits)chunk.push(0x1000+acc);parts.push(String.fromCharCode(...chunk));return parts.join("");
}
function saveUnpack15(str,size){
 if(!Number.isSafeInteger(size)||size<0||size>128*1024*1024||str.length!==Math.ceil(size*8/15))throw Error("保存圧縮サイズが不正です。");
 let bits=0,acc=0,j=0;const out=new Uint8Array(size);
 for(let i=0;i<str.length;i++){const n=str.charCodeAt(i)-0x1000;if(n<0||n>32767)throw Error("保存文字が不正です。");acc|=n<<bits;bits+=15;while(bits>=8&&j<size){out[j++]=acc&255;acc>>>=8;bits-=8;}}
 if(j!==size||acc!==0)throw Error("保存圧縮末尾が不正です。");return out;
}
function encodeCompactSave(value,pooled=savePoolJson(value)){
 const plain=new TextEncoder().encode(pooled),packed=saveLzEncode(plain);
 return SAVE_PACK_HEADER+packed.length+":"+plain.length+":"+saveHash(plain)+":"+savePack15(packed);
}
function decodeSavedDb(raw){
 if(typeof raw!=="string"||!raw)throw Error("保存データがありません。");
 if(raw.startsWith(SAVE_POOL_HEADER))return saveUnpoolJson(raw.slice(SAVE_POOL_HEADER.length));
 if(!raw.startsWith(SAVE_PACK_HEADER))return JSON.parse(raw);
 const m=/^AWC1:(\d+):(\d+):([0-9a-f]{1,8}):/.exec(raw);if(!m)throw Error("保存ヘッダーが不正です。");
 const plain=saveLzDecode(saveUnpack15(raw.slice(m[0].length),Number(m[1])),Number(m[2]));
 if(saveHash(plain)!==m[3])throw Error("保存の整合性確認に失敗しました。");
 return saveUnpoolJson(new TextDecoder("utf-8",{fatal:true}).decode(plain));
}

// One committed per-device record; no external service or AI calls.
const IDB_NAME="AIWorld-local-v1", IDB_STORE="saves", IDB_RECORD="main";
const IDB_MARKER="AWIDB1", DRAFT_KEY="aiworld_v2_draft_v1";
let idbConnection=null, saveRevision=0, saving=false, storageLoading=true, loadedSafeDb=false;
function connectSaveDb(){
 if(idbConnection)return Promise.resolve(idbConnection);
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB){reject(Error("IndexedDBを利用できません。"));return;}
  let done=false;
  const request=indexedDB.open(IDB_NAME,1),timer=setTimeout(()=>{done=true;reject(Error("保存領域の接続がタイムアウトしました。"));},12000);
  const fail=e=>{if(done)return;done=true;clearTimeout(timer);reject(e);};
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(IDB_STORE))request.result.createObjectStore(IDB_STORE);};
  request.onerror=()=>fail(request.error||Error("保存領域を開けません。"));
  request.onblocked=()=>fail(Error("別のタブを閉じて再読み込みしてください。"));
  request.onsuccess=()=>{if(done){request.result.close();return;}done=true;clearTimeout(timer);idbConnection=request.result;idbConnection.onversionchange=()=>{idbConnection?.close();idbConnection=null;storageBlocked=true;status("別のタブで保存領域が更新されました。再読み込みしてください。");};resolve(idbConnection);};
 });
}
function idbReadRecord(connection){
 return new Promise((resolve,reject)=>{
  const tx=connection.transaction(IDB_STORE,"readonly"),req=tx.objectStore(IDB_STORE).get(IDB_RECORD);
  tx.oncomplete=()=>resolve(req.result??null);
  tx.onabort=tx.onerror=()=>reject(tx.error||req.error||Error("保存データを読み込めません。"));
 });
}
function validateSaveRecord(record){
 if(!record||!Number.isSafeInteger(record.revision)||record.revision<1||!record.data||!Array.isArray(record.data.works))throw Error("保存データの形式が不正です。");
 return record;
}
function idbCommit(connection,value,expected){
 // Structured clone is synchronous at put; the Promise only resolves on transaction completion.
 return new Promise((resolve,reject)=>{
  let tx;try{tx=connection.transaction(IDB_STORE,"readwrite",{durability:"strict"});}catch(e){tx=connection.transaction(IDB_STORE,"readwrite");}
  const store=tx.objectStore(IDB_STORE),read=store.get(IDB_RECORD);let failure,revision;
  read.onsuccess=()=>{
   try{const old=read.result;if(old)validateSaveRecord(old);
    if((old?.revision||0)!==expected){failure=Error("別のタブで保存が更新されました。再読み込みしてください。");failure.name="SaveConflict";tx.abort();return;}
    revision=expected+1;store.put({revision,data:value},IDB_RECORD);
   }catch(e){failure=e;tx.abort();}
  };
  tx.oncomplete=()=>resolve(revision);
  tx.onabort=()=>reject(failure||tx.error||Error("保存が中断されました。"));
  tx.onerror=()=>{}; // transaction abort reports the original failure
 });
}
function markIdbMigration(){
 try{if(localStorage.getItem(KEY)!==IDB_MARKER)localStorage.setItem(KEY,IDB_MARKER);}catch(e){/* IDB data remains authoritative; old source is not deleted on failure. */}
}
function readDraftJournal(){
 try{const j=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null");return j&&typeof j.id==="string"&&typeof j.draft==="string"&&Number.isSafeInteger(j.revision)?j:null;}catch(e){return null;}
}
function storeDraftJournal(w){
 try{localStorage.setItem(DRAFT_KEY,JSON.stringify({id:w.id,revision:saveRevision,draft:w.draft}));}catch(e){/* current input stays in memory; next committed save includes it */}
}
function restoreDraftJournal(value){
 const j=readDraftJournal();if(j?.revision===saveRevision){const w=value.works.find(w=>w.id===j.id);if(w)w.draft=j.draft;}
}
function clearCommittedDraft(expected){
 try{if(readDraftJournal()?.revision===expected)localStorage.removeItem(DRAFT_KEY);}catch(e){}
}
function showIdbSize(value){
 try{if(typeof storageHealthSaved==="function")storageHealthSaved();}catch(e){}
 try{const el=$("savedStorageSize");if(el)el.textContent="保存方式：IndexedDB（端末内・無料）｜データ容量（概算）："+(JSON.stringify(value).length*2/1048576).toFixed(2)+" MB";}catch(e){}
}
async function initializeSavedDb(){
 const conn=await connectSaveDb(),existing=await idbReadRecord(conn);
 if(existing){
 const r=validateSaveRecord(existing);normalizeDb(r.data);
 let legacy=null;try{legacy=localStorage.getItem(KEY);}catch(e){}
 // A revision-1 record plus an unchanged legacy source may be an interrupted migration.
 if(r.revision===1&&legacy&&legacy!==IDB_MARKER&&JSON.stringify(decodeSavedDb(legacy))!==JSON.stringify(r.data))throw Error("旧保存と移行先が一致しません。旧保存を保持しています。");
 saveRevision=r.revision;loadedSafeDb=true;markIdbMigration();showIdbSize(r.data);return r.data;
}
 const raw=localStorage.getItem(KEY);
 if(raw===IDB_MARKER)throw Error("IndexedDBの保存データが見つかりません。バックアップを確認してください。");
 if(!raw)return null;
 const source=decodeSavedDb(raw);if(!source||!Array.isArray(source.works))throw Error("旧セーブの形式が不正です。");
 // Validate the app data before migration; write the original object, not a reduced copy.
 normalizeDb(source);
 const revision=await idbCommit(conn,source,0),verified=validateSaveRecord(await idbReadRecord(conn));
 if(verified.revision!==revision||JSON.stringify(verified.data)!==JSON.stringify(source))throw Error("移行後のデータ確認に失敗しました。旧保存は残しています。");
 saveRevision=revision;loadedSafeDb=true;markIdbMigration();showIdbSize(source);return source;
}
async function writeSavedDb(value){
 const expected=saveRevision;
 // Capture before async handlers can change the live objects.
 const data=clone(value),conn=await connectSaveDb();
 const revision=await idbCommit(conn,data,expected);
 saveRevision=revision;loadedSafeDb=true;markIdbMigration();clearCommittedDraft(expected);showIdbSize(data);
}
async function readSavedDb(){
 const record=validateSaveRecord(await idbReadRecord(await connectSaveDb()));
 if(record.revision!==saveRevision){storageBlocked=true;throw Error("別のタブでセーブが変更されました。再読み込みしてください。");}
 return record.data;
}

function cleanState(raw={},includeHistory=false,legacyHistory=str(raw?.history)){
const state={
progression:cleanProgression(raw?.progression,raw?.info?.player),
memory:str(raw?.memory),info:normalizeInfo(raw?.info,legacyHistory),scene:cleanScene(raw?.scene),rpg:cleanRpg(raw?.rpg,raw?.scene),extras:cleanExtras(raw?.extras,includeHistory?countTurns(raw?.history):Infinity),choices:cleanChoices(raw?.choices),
socialPosts:cleanSocialPosts(raw?.socialPosts,includeHistory?countTurns(raw?.history):Infinity),
phone:cleanPhone(raw?.phone,includeHistory?countTurns(raw?.history):Infinity),
appraisals:cleanAppraisals(raw?.appraisals,includeHistory?countTurns(raw?.history):Infinity),
dialogueMoods:cleanDialogueMoods(raw?.dialogueMoods,includeHistory?countTurns(raw?.history):Infinity),
revisionNote:trimField(raw?.revisionNote,1600),lastActive:Number.isFinite(raw?.lastActive)?Math.max(0,raw.lastActive):0
};
if(includeHistory){state.history=str(raw?.history);state.draft=str(raw?.draft);if(raw?.gacha)state.gacha=cleanGacha(raw.gacha);if(raw?.timeFlow)state.timeFlow=cleanTimeFlow(raw.timeFlow);}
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
progression:cleanProgression(w.progression,w.info?.player),
xpConfig:defaultXpConfig(w),
gacha:cleanGacha(w.gacha),
timeFlow:cleanTimeFlow(w.timeFlow),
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

async function persist(){
if(storageBlocked){
status("保存を停止しています。バックアップから復元してください。");
return false;
}

if(saving)return false;
saving=true;
try{
await writeSavedDb(db);
return true;
}catch(e){
if(e.name==="SaveConflict")storageBlocked=true;
try{if(typeof storageHealthFailed==="function")storageHealthFailed(e);}catch(_){}
status(e.name==="SaveConflict"?e.message:"保存に失敗しました。以前の保存は維持されています。端末容量を確認してください。");
return false;
}finally{saving=false;}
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

async function saveLimit(){
if(busy||storageBlocked)return;

const n=Number($("dailyLimit").value);

if(!Number.isInteger(n)||n<1||n>1000){
status("1〜1000の整数を入力してください。");
return;
}

const old=db.limit;
db.limit=n;

if(await persist()){
status("送信上限を保存しました。");
}else{
db.limit=old;
}

refreshUsage();
}


