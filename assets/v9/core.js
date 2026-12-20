const api="https://ai-world-api.gauko0814.workers.dev";
const KEY="aiworld_v2";
const $=id=>document.getElementById(id);

let db={
works:[],
limit:500,
usage:{day:"",count:0,zone:"Pacific"}
};

let currentId=null;
let editingId=null;
let cover="";
let busy=false;
let imageBusy=false;
let imageVersion=0;
let storageBlocked=false;
const PORTRAIT_LIMIT=10;
const PORTRAIT_MANUAL_RESERVE=2;
const PORTRAIT_RETRY_MS=10*60*1000;
const UNDO_LIMIT=5;
const SLOT_LIMIT=3;
const MOODS=["通常","笑顔","怒り","悲しみ","驚き"];
const MAX_SCENE_IMAGE=150000;
const MANUAL_EVENT_LIMIT=30;
const MANUAL_NPC_LIMIT=100;
let pendingManualImage=null, pendingManualBatch=null, manualBatchDraft=null;
let draftTimer;
let storyEditSession=null;


function status(text){
$("status").textContent=text;
}

function uid(){
return Date.now().toString(36)+Math.random().toString(36).slice(2);
}

function str(v){
return typeof v==="string"?v:"";
}

function clone(v){
return JSON.parse(JSON.stringify(v));
}

function sleep(ms){
return new Promise(resolve=>setTimeout(resolve,ms));
}

function emptyInfo(){
return {
player:"",
npcs:[],
party:"",
quests:"",
world:""
};
}

function cleanNpc(n){
if(!n||typeof n!=="object")return null;
const name=str(n.name).trim();
if(!name)return null;

return {
name:name.slice(0,100),
role:str(n.role).slice(0,300),
personality:str(n.personality).slice(0,500),
affiliation:str(n.affiliation).slice(0,300),
relationship:str(n.relationship).slice(0,500),
appearance:str(n.appearance).slice(0,1000),
portraitPrompt:str(n.portraitPrompt).slice(0,1000),
portraitAttemptAt:Math.max(0,Math.min(Date.now(),Number(n.portraitAttemptAt)||0)),
portraitError:str(n.portraitError).slice(0,200),
appearanceLocked:n.appearanceLocked===true,
state:str(n.state).slice(0,500),
portrait:/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(str(n.portrait))&&n.portrait.length<=90000?n.portrait:"",
voiceGender:["female","male","neutral"].includes(n.voiceGender)?n.voiceGender:"neutral",
voiceName:str(n.voiceName).slice(0,120),
goal:str(n.goal).slice(0,500),
mood:MOODS.includes(n.mood)?n.mood:"通常",
affinity:typeof n.affinity==="number"&&Number.isFinite(n.affinity)?Math.max(-100,Math.min(100,Math.round(n.affinity))):null,
growth:str(n.growth).slice(0,500),
socialOnly:n.socialOnly===true,
socialContact:n.socialContact===true,
expressions:cleanExpressions(n.expressions)
};
}

function cleanNpcArchive(raw){
 const out=[],seen=new Set();
 for(const entry of Array.isArray(raw)?raw:[]){
  const npc=cleanNpc(entry?.npc),id=trimField(entry?.id,100);
  if(!npc||!id||seen.has(id))continue;
  seen.add(id);out.push({id,npc,block:entry.block===true,removedAt:Number.isFinite(entry.removedAt)?entry.removedAt:0});
 }
 return out;
}
function blockedNpcKeys(w){return new Set((w?.npcArchive||[]).filter(e=>e.block).map(e=>npcKey(e.npc.name)));}
function filterArchivedNpcs(w,list){
 const blocked=blockedNpcKeys(w);
 return list.filter(n=>!blocked.has(npcKey(n.name)));
}
function storyNpcList(w){
 const entries=[...(w?.info?.npcs||[])],seen=new Set(entries.map(n=>npcKey(n.name)));
 for(const e of w?.npcArchive||[]){const k=npcKey(e.npc.name);if(!seen.has(k)){entries.push(e.npc);seen.add(k);}}
 return entries;
}
function imageData(v,max=MAX_SCENE_IMAGE){
return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(str(v))&&v.length<=max?v:"";
}
function cleanManualImages(raw){
 const data={player:imageData(raw?.player,90000),npcs:[],events:[]};
 const seen=new Set();
 for(const n of Array.isArray(raw?.npcs)?raw.npcs:[]){
  const name=trimField(n?.name,100),key=npcKey(name);
  if(!name||seen.has(key))continue;
  const portrait=imageData(n.portrait,90000),expressions=cleanExpressions(n.expressions);
  if(portrait||Object.keys(expressions).length){seen.add(key);data.npcs.push({name,portrait,expressions});}
  if(data.npcs.length>=MANUAL_NPC_LIMIT)break;
 }
 const ids=new Set();
 for(const e of Array.isArray(raw?.events)?raw.events:[]){
  const id=trimField(e?.id,100),image=imageData(e?.image,MAX_SCENE_IMAGE),anchor=trimField(e?.anchor,100);
  if(!id||!image||!anchor||ids.has(id)||!Number.isInteger(e.turn)||e.turn<0)continue;
  ids.add(id);data.events.push({id,title:trimField(e.title,100)||"イベント画像",image,anchor,turn:e.turn});
  if(data.events.length>=MANUAL_EVENT_LIMIT)break;
 }
 return data;
}
function manualNpc(w,name){return w?.manualImages?.npcs?.find(n=>npcKey(n.name)===npcKey(name));}
function manualNpcImage(w,name,mood="通常"){const n=manualNpc(w,name);return (mood==="通常"?n?.portrait:n?.expressions?.[mood])||"";}
function npcImageFor(n,mood="通常",w=current()){
 if(!n)return "";
 return manualNpcImage(w,n.name,mood)||manualNpcImage(w,n.name,"通常")||n.expressions?.[mood]||n.portrait||"";
}
function cleanExpressions(raw){
const result={};
for(const mood of MOODS.slice(1)){const v=imageData(raw?.[mood],90000);if(v)result[mood]=v;}
return result;
}
function trimField(v,n=300){return str(v).trim().slice(0,n);}
function cleanScene(raw={}){
raw=raw&&typeof raw==="object"?raw:{};
const locations=Array.isArray(raw.locations)?raw.locations.slice(0,60).map(x=>({
name:trimField(x?.name,100),detail:trimField(x?.detail,250),connection:trimField(x?.connection,150)
})).filter(x=>x.name):[];
const relations=Array.isArray(raw.relations)?raw.relations.slice(0,60).map(x=>({
from:trimField(x?.from,100),to:trimField(x?.to,100),state:trimField(x?.state,250)
})).filter(x=>x.from&&x.to&&x.state):[];
return {place:trimField(raw.place,100),date:trimField(raw.date,100),time:trimField(raw.time,100),season:trimField(raw.season,100),inventory:trimField(raw.inventory,1300),locations,relations,events:Array.isArray(raw.events)?raw.events.map(x=>trimField(x,350)).filter(Boolean).slice(-30):[]};
}
function cleanChoices(raw){return Array.isArray(raw)?[...new Set(raw.map(x=>trimField(x,120)).filter(Boolean))].slice(0,4):[];}
function cleanBackgrounds(raw){
const out=Object.create(null);
if(raw&&typeof raw==="object")for(const [k,v] of Object.entries(raw).slice(0,20)){const img=imageData(v);if(img)out[k.slice(0,100)]=img;}
return out;
}
function normalizeInfo(info={},history=""){return {
player:str(info?.player),npcs:Array.isArray(info?.npcs)?info.npcs.map(raw=>{const n=cleanNpc(raw);if(n){if(n.socialOnly)n.socialContact=false;else if(typeof raw.socialContact!=="boolean")n.socialContact=legacySocialContact(n,history);}return n;}).filter(Boolean):[],
party:str(info?.party),quests:str(info?.quests),world:str(info?.world)
};}
