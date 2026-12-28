const GAME_TABS=["Story","Terminal","Social"];
const DEVICE_APPS=["Phone","Appraisal","People","Plans","Relations","Assets","Shops","Exchange","Time","Gacha","Player","Party","World","Quest","Memory","Records","Album","Settings"];
let activeGameTab="Story";
let phoneScale=1;
let viewportHoldUntil=0,restingHeight=0,restingWidth=0,restingLayoutWidth=0,restingScale=1;
function isTouchDevice(){
const screenSize=Math.min(window.screen?.width||9999,window.screen?.height||9999);
return !!window.matchMedia?.("(pointer:coarse)")?.matches||!!(window.navigator?.maxTouchPoints&&screenSize<=1024);
}
function isTextEditing(){
const a=document.activeElement,tag=String(a?.tagName||"").toUpperCase();
return tag==="TEXTAREA"||(tag==="INPUT"&&!/^(checkbox|radio|range|file|button|submit|reset|color|hidden)$/i.test(a?.type||"text"));
}
function syncViewport(){
const v=window.visualViewport,root=document.documentElement,body=document.body;
const touch=isTouchDevice(),composing=body.classList.contains("composing")||(touch&&(body.classList.contains("sns-composing")||body.classList.contains("phone-composing")));
body.classList.toggle("touch-composer",touch||composing);
// iOS adjusts visualViewport, scroll offset, scale and sometimes innerWidth
// during the keyboard animation. Never feed those transient values back into
// the page layout or change the focused field's font size.
if(composing||Date.now()<viewportHoldUntil){body.classList.toggle("keyboard-open",composing);return;}
const editing=isTextEditing(),layoutWidth=Number(root?.clientWidth||window.innerWidth)||0;
const layoutHeight=Number(window.innerHeight||root?.clientHeight)||0;
const visualWidth=Number(v?.width)||layoutWidth;
const scale=Number(v?.scale)||1;
const height=v?.height>0?Math.round(v.height*(visualWidth&&layoutWidth?layoutWidth/visualWidth:1)):layoutHeight;
if(height<=0)return;
if(touch&&editing){
 const keyboard=restingHeight-height>110;
 body.classList.toggle("keyboard-open",keyboard);
 if(keyboard&&Math.abs(visualWidth-restingWidth)<8&&Math.abs(scale-restingScale)<.05)
 root?.style?.setProperty("--app-height",height+"px");
 return;
}
body.classList.toggle("keyboard-open",false);
// During a normal user pinch keep the layout dimensions stable, not scaled.
if(restingWidth&&Math.abs(scale-restingScale)>.05&&Math.abs(layoutWidth-restingLayoutWidth)<8)return;
const screenWidth=window.matchMedia?.("(orientation:landscape)")?.matches?Math.max(window.screen?.width||0,window.screen?.height||0):Number(window.screen?.width)||0;
const fontScale=touch&&screenWidth&&layoutWidth?Math.max(1,Math.min(3,layoutWidth/screenWidth)):1;
phoneScale=fontScale;
root?.style?.setProperty("--phone-scale",String(phoneScale));
root?.setAttribute("data-compact-phone",String(touch&&screenWidth>0&&screenWidth<=360));
root?.style?.setProperty("--focus-font-min",Math.ceil(18*fontScale)+"px");
root?.style?.setProperty("--app-height",height+"px");
restingHeight=height;restingWidth=visualWidth;restingScale=scale;restingLayoutWidth=layoutWidth;
}
function syncComposePreview(){
const a=$("action"),b=$("composeTrigger");
if(!a||!b)return;
const draft=String(a.value||"");
b.textContent=draft||"行動やセリフを自由に入力";
b.setAttribute("data-empty",String(!draft));
b.disabled=!!a.disabled;
}
let composeBlurTimer;
function beginCompose(){
const a=$("action");
if(busy||storageBlocked||!a||a.disabled)return;
clearTimeout(composeBlurTimer);
if(isTouchDevice()){
 cancelStoryEdit();
 document.body.classList.toggle("composing",true);
 document.body.classList.toggle("keyboard-open",true);
 resizeComposer();
 const story=$("story");story.scrollTop=story.scrollHeight;
 // The visual input is now in the upper part of the game; focus only AFTER
 // computing its new layout, in the same trusted tap handler.
 void a.offsetHeight;
}
a.focus({preventScroll:true});
}
function endCompose(save=true){
if(!document.body.classList.contains("composing"))return;
clearTimeout(composeBlurTimer);
viewportHoldUntil=Date.now()+650;
const a=$("action");
if(document.activeElement===a)a.blur?.();
document.body.classList.toggle("composing",false);
document.body.classList.toggle("keyboard-open",false);
syncComposePreview();
if(save)persistDraft();
const story=$("story");story.scrollTop=story.scrollHeight;
setTimeout(syncViewport,700);
}
let uiSize="large";
function applyUiSize(value,save=true){
uiSize=["standard","large","extra"].includes(value)?value:"large";
document.documentElement?.setAttribute("data-ui-size",uiSize);
$("uiSize").value=uiSize;
if(save){try{localStorage.setItem("aiworld_ui_size_v1",uiSize);}catch(e){status("表示サイズは変更されましたが保存できませんでした。");}}
resizeComposer();
}
function resizeComposer(){
const a=$("action");syncComposePreview();if(!a||a.classList.contains("hidden"))return;
const heights=(uiSize==="extra"?[78,158]:uiSize==="standard"?[56,122]:[70,148]).map(x=>Math.round(x*phoneScale));
a.style.height="auto";if(a.scrollHeight>0)a.style.height=Math.max(heights[0],Math.min(heights[1],a.scrollHeight+2))+"px";
}
async function selectGameTab(name){
if(!GAME_TABS.includes(name)&&!DEVICE_APPS.includes(name))return;
if(name!=="Story")endCompose();
if(name!=="Social")closeSocialReply();
if(name!=="Phone"&&phoneSession&&!await closePhoneSession(true,false))return;
activeGameTab=name;
const root=DEVICE_APPS.includes(name)?"Terminal":name;
for(const t of GAME_TABS){
$("pane"+t).classList.toggle("hidden",t!==root);
$("tab"+t).setAttribute("aria-selected",String(t===root));
}
$("terminalHome").classList.toggle("hidden",name!=="Terminal");
for(const app of DEVICE_APPS){
const pane=$("pane"+app);pane.classList.toggle("hidden",app!==name);
if(app===name)pane.scrollTop=0;
}
if(name==="Story"){
const story=$("story");story.scrollTop=story.scrollHeight;resizeComposer();
}else if(name==="Social"){const feed=$("paneSocial");feed.scrollTop=0;if(current())renderSocial(current(),true);}
if(name==="Time"&&current())renderTimeFlow(current());
if(name==="Gacha"&&current()){if(!current().gacha?.enabled)return selectGameTab("Terminal");renderGacha(current());}
if(name==="Phone"&&current())renderPhone(current());
if(name==="Appraisal"&&current())renderAppraisals(current());
if(name==="Plans"&&current())renderPlanPanel("game",current());
if(name==="Relations"&&current())renderRpgRelations(current());
if(name==="Assets"&&current())renderRpgAssets(current());
if(name==="Shops"&&current())renderShops(current());
if(name==="Exchange"&&current())renderExchange(current());
if(name==="Album"){if(current())renderAlbum(current());}else $("albumGrid").replaceChildren();
if(name!=="Social")$("socialFeed").replaceChildren();
syncViewport();
}
async function showPage(id){
if(phoneSession&&!await closePhoneSession(true,false))return;
endCompose();
closeSocialReply();
cancelStoryEdit();
const inGame=id==="game";
$(inGame?"gameStatusAnchor":"globalStatusAnchor").appendChild($("status"));
const anchor=$(inGame?"gameSettingsAnchor":"homeSettingsAnchor");
anchor.appendChild($("appUsage"));anchor.appendChild($("appConnection"));
$("homeSettingsAnchor").classList.toggle("hidden",id!=="home");
document.body.classList.toggle("playing",inGame);
["home","editor","game"].forEach(name=>{
$(name).classList.toggle("hidden",name!==id);
});
if(inGame){selectGameTab("Story");}else{document.body.classList.toggle("keyboard-open",false);window.scrollTo?.(0,0);}
syncViewport();
}

async function goHome(){
if(busy)return;
if(!$("editor").classList.contains("hidden")&&(editorImageDirty||editorPortraitDraft)&&!confirm("まだ保存していない画像の変更を破棄して戻りますか？"))return;
if(!$("editor").classList.contains("hidden"))resetEditorImages();

if(!$("game").classList.contains("hidden")){
if(phoneSession&&!await closePhoneSession(true,false))return;
if(!storageBlocked&&!await saveCurrent(true))return;
}

imageVersion++;
imageBusy=false;
$("editorSave").disabled=false;
currentId=null;

showPage("home");
renderWorks();
status("");
}

function makeButton(text,cls,fn){
const b=document.createElement("button");
b.textContent=text;
b.className=cls;
b.onclick=fn;
return b;
}

function renderWorks(){
const list=$("works");
list.replaceChildren();

if(!db.works.length){
const p=document.createElement("p");
p.textContent="まだ作品がありません。";
list.appendChild(p);
return;
}

db.works.forEach(w=>{
const card=document.createElement("div");
card.className="work";

const image=document.createElement(w.cover?"img":"div");
image.className="cover";

if(w.cover){image.src=w.cover;image.alt=w.title+"の表紙";}

image.onclick=()=>openGame(w.id);
card.appendChild(image);

const body=document.createElement("div");
body.className="workbody";

const title=document.createElement("h3");
title.textContent=w.title;
title.onclick=()=>openGame(w.id);
body.appendChild(title);

const desc=document.createElement("p");
desc.className="small";
desc.textContent=w.description||"自由な物語";
body.appendChild(desc);

body.appendChild(makeButton(
w.history?"続きから遊ぶ":"遊ぶ",
"play-work",
()=>openGame(w.id)
));

const menu=document.createElement("div");menu.className="work-menu";
menu.append(
makeButton("編集","secondary",()=>openEditor(w.id)),
makeButton("複製","secondary",()=>duplicateWork(w.id)),
makeButton("削除","danger",()=>deleteWork(w.id)));
body.appendChild(menu);

card.appendChild(body);
list.appendChild(card);
});
}

function openEditor(id=null){
if(busy||storageBlocked)return;

imageVersion++;
imageBusy=false;
$("editorSave").disabled=false;
editingId=id;

const w=db.works.find(x=>x.id===id);
editorPlanDraft=cleanPlannedNpcs(w?.plannedNpcs);resetEditorImages(w);renderPlanPanel("editor",w);

$("editorTitle").textContent=w?"作品を編集":"新しい作品";
$("titleInput").value=w?.title||"";
$("description").value=w?.description||"";
$("settingInput").value=w?.setting||"";
xpEditorLoad(w);
$("editorGachaEnabled").checked=!!w?.gacha?.enabled;
$("editorGachaUr").checked=!!w?.gacha?.urOnly;
$("imageInput").value="";

cover=w?.cover||"";

updatePreview();
showPage("editor");
status("");
}

function updatePreview(){
$("preview").classList.toggle("hidden",!cover);

if(cover){
$("preview").src=cover;
}else{
$("preview").removeAttribute("src");
}
}

function clearCover(){
imageVersion++;
imageBusy=false;
$("editorSave").disabled=false;
cover="";
$("imageInput").value="";
updatePreview();
}

$("imageInput").addEventListener("change",async()=>{
const file=$("imageInput").files[0];
if(!file)return;

const version=++imageVersion;
imageBusy=true;
$("editorSave").disabled=true;

const url=URL.createObjectURL(file);

try{
const img=new Image();

await new Promise((resolve,reject)=>{
img.onload=resolve;
img.onerror=reject;
img.src=url;
});

if(version!==imageVersion)return;

const scale=Math.min(1,600/Math.max(img.width,img.height));
const canvas=document.createElement("canvas");

canvas.width=Math.max(1,Math.round(img.width*scale));
canvas.height=Math.max(1,Math.round(img.height*scale));

const ctx=canvas.getContext("2d");
ctx.fillStyle="#201a2c";
ctx.fillRect(0,0,canvas.width,canvas.height);
ctx.drawImage(img,0,0,canvas.width,canvas.height);

cover=canvas.toDataURL("image/jpeg",0.65);

updatePreview();
status("画像を圧縮しました。");

}catch(e){
if(version===imageVersion){
status("画像を読み込めませんでした。");
}
}finally{
URL.revokeObjectURL(url);

if(version===imageVersion){
imageBusy=false;
$("editorSave").disabled=false;
}
}
});

async function saveWork(){
if(busy||imageBusy||storageBlocked)return;
if(editorPortraitDraft){status("選択中の画像を編集に追加するかキャンセルしてください。");return;}
if($("editorPlans").querySelector(".plan-edit-form")){status("登場予定キャラクターの入力を保存するか、キャンセルしてください。");return;}

const title=$("titleInput").value.trim();

if(!title){
status("作品タイトルを入力してください。");
return;
}

const old=db.works.find(w=>w.id===editingId);

let xpConfig;try{xpConfig=xpEditorRead();}catch(e){status(e.message);return;}
const work=normalizeWork({
...old,
id:old?.id||uid(),
title,
description:$("description").value,
setting:$("settingInput").value,
xpConfig,
gacha:configureGacha(old?.gacha,$("editorGachaEnabled").checked,$("editorGachaUr").checked,old?.history,old?.timeFlow),
plannedNpcs:editorPlanDraft,
manualImages:editorManualDraft,
cover
});

applyGachaClock(work);
const backup=db.works.slice();

if(old){
db.works=db.works.map(w=>w.id===old.id?work:w);
}else{
db.works.push(work);
}

if(await persist()){
editorImageDirty=false;editorPortraitDraft=null;
await goHome();
}else{
db.works=backup;
}
}

async function duplicateWork(id){
if(busy||storageBlocked)return;

const w=db.works.find(x=>x.id===id);
if(!w)return;

db.works.push({
...clone(w),
id:uid(),
title:w.title+"（コピー）",
history:"",
progression:cleanProgression(null,""),
gacha:resetGacha(w.gacha),
timeFlow:resetTimeFlow(w.timeFlow),
memory:"",
draft:"",
info:emptyInfo(),
scene:cleanScene(),rpg:cleanRpg(),extras:cleanExtras(),choices:[],socialPosts:[],phone:cleanPhone(),appraisals:[],dialogueMoods:[],undo:[],slots:cleanSlots(),backgrounds:cleanBackgrounds(),manualImages:cleanManualImages({npcs:(w.manualImages?.npcs||[]).filter(n=>plannedNpc(w,n.name))}),npcArchive:[],revisionNote:"",lastActive:0
});

if(await persist()){
renderWorks();
}else{
db.works.pop();
}
}

async function deleteWork(id){
if(busy||storageBlocked)return;

if(!confirm("この作品を一覧から削除しますか？作品・図鑑・セーブデータも削除されます。この操作は元に戻せません。"))return;

const backup=db.works.slice();

db.works=db.works.filter(w=>w.id!==id);

if(await persist()){
renderWorks();
}else{
db.works=backup;
}
}

function current(){
return db.works.find(w=>w.id===currentId);
}

function openGame(id){
if(busy)return;

currentId=id;

const w=current();
if(!w)return;

$("gameTitle").textContent=w.title;
syncVoiceControls();
$("gameSetting").value=w.setting;
$("memory").value=w.memory;
$("action").value=w.draft||"";
$("autonomous").checked=w.autonomous===true;

showPage("game");
showStory();
renderInfo();
refreshUsage();
status("");
}


