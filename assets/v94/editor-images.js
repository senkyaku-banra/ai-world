// Editor-local image staging. No writes until the main work save succeeds.
let editorManualDraft=cleanManualImages(),editorBatchDraft=null,pendingEditorBatch=null,editorImageSession=0,editorImageDirty=false;
function editorSourceWork(){return db.works.find(w=>w.id===editingId);}
function editorImageView(w=editorSourceWork()){return {...w,manualImages:editorManualDraft,plannedNpcs:editorPlanDraft,info:w?.info||emptyInfo()};}
function editorTargetExists(name){return editorPlanDraft.some(p=>npcKey(p.name)===npcKey(name))||(editorSourceWork()?.info?.npcs||[]).some(n=>npcKey(n.name)===npcKey(name));}
function resetEditorImages(w){editorImageSession++;editorManualDraft=cleanManualImages(w?.manualImages);editorBatchDraft=pendingEditorBatch=null;editorImageDirty=false;}
function refreshEditorImages(){renderPlanPanel("editor",editorSourceWork());}
function editorImageActive(session){return session===editorImageSession&&!$("editor").classList.contains("hidden");}
function pickEditorBatch(name,zip=false,forcedMood=""){
 if(busy||imageBusy||storageBlocked||!editorImageActive(editorImageSession)||!editorTargetExists(name))return;
 if($("editorPlans").querySelector(".plan-edit-form")){status("先に編集中のキャラクター設定を保存するかキャンセルしてください。");return;}
 if(!manualNpc(editorImageView(),name)&&editorManualDraft.npcs.length>=MANUAL_NPC_LIMIT){status("手動画像を登録できる人物は1作品100人までです。");return;}
 if(editorBatchDraft&&!confirm("未確定の画像選択を切り替えますか？"))return;
 pendingEditorBatch={editor:true,name,session:editorImageSession,forcedMood};
 const field=$(zip?"editorImageZipFile":forcedMood?"editorImageSingleFile":"editorImageBatchFile");field.value="";field.click();
}
async function handleEditorBatch(field,zip=false){
 let files=Array.from(field.files||[]);const target=pendingEditorBatch;pendingEditorBatch=null;field.value="";
 if(!files.length||!target||busy||imageBusy||storageBlocked||!editorImageActive(target.session)||!editorTargetExists(target.name))return;
 busy=true;$("editorSave").disabled=true;
 try{
  if(zip){status("ZIPを展開中…");files=await unpackImageZip(files[0]);}
  if(files.length>5||(target.forcedMood&&files.length!==1))throw Error("画像は一度に5枚まで選択してください。");
  if(files.some(f=>f.size>30*1024*1024||f.type&&!f.type.startsWith("image/")))throw Error("30MB以下の画像を選択してください。");
  const manifest=editorPlanDraft.find(p=>npcKey(p.name)===npcKey(target.name))?.expressions||{},moods=target.forcedMood?[target.forcedMood]:assignBatchMoods(files,manifest),items=[];
  for(const [i,file] of files.entries()){
   status("画像を圧縮中… "+(i+1)+"/"+files.length);const url=URL.createObjectURL(file);
   try{items.push({filename:file.name||"画像 "+(i+1),mood:moods[i],image:await compressedImage(url,320,.6,90000)});}finally{URL.revokeObjectURL(url);}
  }
  if(!editorImageActive(target.session)||!editorTargetExists(target.name))throw Error("編集対象が変わりました。画像は保存していません。");
  editorBatchDraft={...target,items};status("表情を確認して編集に追加してください。");
 }catch(err){status(err.message||"画像を読み込めませんでした。");}
 finally{busy=false;$("editorSave").disabled=imageBusy;if(editorImageActive(target.session)){refreshEditorImages();$("editor").querySelector("[data-batch-preview]")?.scrollIntoView({block:"nearest"});}}
}
function saveEditorBatch(draft){
 if(busy||storageBlocked||editorBatchDraft!==draft||!editorImageActive(draft.session)||!editorTargetExists(draft.name))return;
 if($("editorPlans").querySelector(".plan-edit-form")){status("先に編集中の設定を保存するかキャンセルしてください。");return;}
 const view=editorImageView(),replacements=draft.items.filter(x=>x.mood&&manualNpcImage(view,draft.name,x.mood));
 if(replacements.length&&!confirm("登録済みの "+replacements.map(x=>x.mood).join("・")+" の手動画像を変更しますか？ 作品を保存するまでは確定しません。"))return;
 try{const {next,count}=mergeNpcBatchData(editorManualDraft,draft.name,draft.items);editorManualDraft=next;editorImageDirty=true;editorBatchDraft=null;refreshEditorImages();status(count+"枚を編集に追加しました。最後に「作品を保存」で確定します。");}catch(err){status(err.message);}
}
function removeEditorNpcImage(name,mood){
 if(busy||storageBlocked||!editorTargetExists(name)||!MOODS.includes(mood))return;
 if(editorBatchDraft||$("editorPlans").querySelector(".plan-edit-form")){status("先に編集中の設定・画像を保存するかキャンセルしてください。");return;}
 if(!manualNpcImage(editorImageView(),name,mood)||!confirm(name+"の"+mood+"の手動画像を外しますか？ AI画像は残ります。作品保存までは未確定です。"))return;
 const next=cleanManualImages(editorManualDraft),n=next.npcs.find(x=>npcKey(x.name)===npcKey(name));if(!n)return;
 if(mood==="通常")n.portrait="";else delete n.expressions[mood];next.npcs=next.npcs.filter(x=>x.portrait||Object.keys(x.expressions).length);
 editorManualDraft=next;editorImageDirty=true;refreshEditorImages();status("画像を編集から外しました。作品を保存すると確定します。");
}
function renderEditorRegisteredImages(w){
 const host=$("editorRegisteredImages"),outer=$("editorRegisteredImageSection");if(!host||!outer)return;host.replaceChildren();
 const planned=new Set(editorPlanDraft.map(p=>npcKey(p.name))),list=(w?.info?.npcs||[]).filter(n=>!planned.has(npcKey(n.name)));outer.classList.toggle("hidden",!list.length);
 for(const n of list){const card=document.createElement("div");card.className="character";const t=document.createElement("h4");t.textContent=n.name;card.append(t,npcManualPanel(editorImageView(w),n,false,true));host.append(card);}
}
$("editorImageBatchFile").addEventListener("change",()=>handleEditorBatch($("editorImageBatchFile")));
$("editorImageZipFile").addEventListener("change",()=>handleEditorBatch($("editorImageZipFile"),true));
$("editorImageSingleFile").addEventListener("change",()=>handleEditorBatch($("editorImageSingleFile")));
