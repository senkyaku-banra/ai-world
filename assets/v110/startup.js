function exportData(){
if(busy||saving||storageLoading||!loadedSafeDb)return;

const blob=new Blob(
[JSON.stringify(db,null,2)],
{type:"application/json"}
);

const url=URL.createObjectURL(blob);
const a=document.createElement("a");

a.href=url;
a.download="AI-WORLD-backup-"+today()+".json";

document.body.appendChild(a);
a.click();
a.remove();

setTimeout(()=>URL.revokeObjectURL(url),30000);

status("バックアップファイルを作成しました。");
}

async function importData(){
if(busy||saving||storageLoading)return;

const file=$("importFile").files[0];

if(!file){
status("バックアップファイルを選択してください。");
return;
}

busy=true;

try{
const restored=normalizeDb(
JSON.parse(await file.text())
);

if(!confirm("現在の全作品をバックアップの内容に置き換えますか？")){
return;
}

refreshUsage();

const currentCount=db.usage.count;

restored.portraitUsage={day:today(),count:Math.max(db.portraitUsage?.count||0,restored.portraitUsage?.day===today()?restored.portraitUsage.count:0)};
restored.usage={
day:today(),
zone:"Pacific",
count:Math.max(
currentCount,
restored.usage.day===today()||
restored.usage.zone!=="Pacific"
?restored.usage.count:0
)
};

await writeSavedDb(restored);

db=restored;
storageBlocked=false;
currentId=null;

$("dailyLimit").value=db.limit;
$("autoPortrait").checked=db.autoPortrait!==false;
$("importFile").value="";

showPage("home");
renderWorks();

status("バックアップを復元しました！");

}catch(e){
status("復元できませんでした。ファイル形式や保存容量を確認してください。");
}finally{
busy=false;
refreshUsage();
}
}

async function init(){
try{
 const saved=await initializeSavedDb();
 if(saved){db=normalizeDb(saved);restoreDraftJournal(db);}
 else{
  const old=localStorage.getItem("aiworld");
  if(old){const data=JSON.parse(old);db.works.push(normalizeWork({id:uid(),title:"以前の冒険",description:"旧バージョンから引き継いだ作品",setting:data.setting,memory:data.memory,history:data.history}));}
  db=normalizeDb(db);
  await writeSavedDb(db);
 }
}catch(e){
 storageBlocked=true;
 // Preserve a readable legacy backup if migration could not complete.
 try{const old=localStorage.getItem(KEY);if(old&&old!==IDB_MARKER){db=normalizeDb(decodeSavedDb(old));loadedSafeDb=true;}}catch(_){}
 $("savedStorageSize").textContent="保存システムの移行を停止しました。";
 status("保存データの読み込み・移行に失敗しました。上書きを停止しています。"+(e.message||""));
}
storageLoading=false;
$("dailyLimit").value=db.limit;
$("autoPortrait").checked=db.autoPortrait!==false;
refreshUsage();
renderWorks();
if(!storageBlocked)status("");
}
for(const event of ["click","beforeinput","input","change","submit","keydown"]){
 document.addEventListener(event,e=>{if(storageLoading||saving){e.preventDefault();e.stopImmediatePropagation();}},true);
}
status("保存データを確認しています…");
init();
let storedUiSize="large";try{storedUiSize=localStorage.getItem("aiworld_ui_size_v1")||"large";}catch(e){}
applyUiSize(storedUiSize,false);
syncViewport();
$("uiSize").addEventListener("change",()=>applyUiSize($("uiSize").value));
if(window.visualViewport){window.visualViewport.addEventListener("resize",syncViewport);}
window.addEventListener("resize",syncViewport);
for(const t of GAME_TABS){$("tab"+t).addEventListener("keydown",e=>{const i=GAME_TABS.indexOf(t);let target=null;if(e.key==="ArrowRight")target=GAME_TABS[(i+1)%GAME_TABS.length];if(e.key==="ArrowLeft")target=GAME_TABS[(i-1+GAME_TABS.length)%GAME_TABS.length];if(e.key==="Home")target=GAME_TABS[0];if(e.key==="End")target=GAME_TABS.at(-1);if(target){e.preventDefault();selectGameTab(target);$("tab"+target).focus();}});}
window.addEventListener("focusin",syncViewport);
window.addEventListener("focusout",()=>{
 if(document.body.classList.contains("composing")){
 clearTimeout(composeBlurTimer);
 composeBlurTimer=setTimeout(()=>{if(document.activeElement!==$("action"))endCompose();},400);
 }else{
 viewportHoldUntil=Date.now()+500;
 setTimeout(syncViewport,550);
 }
});
$("autoPortrait").addEventListener("change",async()=>{const old=db.autoPortrait;db.autoPortrait=$("autoPortrait").checked;if(!await persist()){db.autoPortrait=old;$("autoPortrait").checked=old!==false;}});
$("phoneContactSelect").addEventListener("change",()=>{$("phoneContactAdd").disabled=busy||storageBlocked||!$("phoneContactSelect").value;});
$("phoneInput").addEventListener("input",()=>{$("phoneSend").disabled=busy||storageBlocked||!$("phoneInput").value.trim();});
$("phoneInput").addEventListener("focus",()=>{if(isTouchDevice()){document.body.classList.toggle("phone-composing",true);syncViewport();}});
$("phoneInput").addEventListener("blur",()=>{document.body.classList.toggle("phone-composing",false);if(isTouchDevice()){viewportHoldUntil=Date.now()+650;setTimeout(syncViewport,700);}});
$("socialReplyInput").addEventListener("input",()=>{$("socialReplyLength").textContent=$("socialReplyInput").value.length+" / 240";});
$("action").addEventListener("input",()=>{resizeComposer();clearTimeout(draftTimer);draftTimer=setTimeout(persistDraft,300);});
$("action").addEventListener("change",persistDraft);
window.addEventListener("pagehide",()=>{clearTimeout(draftTimer);persistDraft();});
$("autonomous").addEventListener("change",async()=>{
const w=current();if(!w||busy||storageBlocked)return;
const old=w.autonomous,prior=w.lastActive;w.autonomous=$("autonomous").checked;w.lastActive=Date.now();
if(!await persist()){w.autonomous=old;w.lastActive=prior;$("autonomous").checked=old;return;}
status(w.autonomous?"次回の行動で離席時間を反映します。":"離席時間の反映を停止しました。");
});
if("speechSynthesis" in window)speechSynthesis.getVoices();
$("voiceEnabled").addEventListener("change",saveAudioSettings);
$("voiceVolume").addEventListener("input",saveAudioSettings);
(()=>{
const key="aiworld_saved_password_v1", field=$("password"), note=$("passwordStatus");
try{const saved=localStorage.getItem(key);if(saved){field.value=saved;note.textContent="保存済み：次回から入力不要です。";}}catch(e){note.textContent="このブラウザでは自動保存できません。";}
$("rememberPassword").onclick=()=>{if(!field.value){note.textContent="パスワードを入力してください。";return;}try{localStorage.setItem(key,field.value);note.textContent="保存済み：次回から入力不要です。";}catch(e){note.textContent="保存できませんでした。";}};
$("forgetPassword").onclick=()=>{try{localStorage.removeItem(key);field.value="";note.textContent="保存を解除しました。";}catch(e){note.textContent="解除できませんでした。";}};
})();
setInterval(refreshUsage,30000);
window.addEventListener("focus",refreshUsage);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshUsage();});
