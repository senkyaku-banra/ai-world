// Editor-local image staging. No writes until the main work save succeeds.
let editorManualDraft=cleanManualImages(),editorPortraitDraft=null,pendingEditorPortrait=null,editorImageSession=0,editorImageDirty=false;
function editorSourceWork(){return db.works.find(w=>w.id===editingId);}
function editorImageView(w=editorSourceWork()){return {...w,manualImages:editorManualDraft,plannedNpcs:editorPlanDraft,info:w?.info||emptyInfo()};}
function editorTargetExists(name){return editorPlanDraft.some(p=>npcKey(p.name)===npcKey(name))||(editorSourceWork()?.info?.npcs||[]).some(n=>npcKey(n.name)===npcKey(name));}
function resetEditorImages(w){editorImageSession++;editorManualDraft=cleanManualImages(w?.manualImages);editorPortraitDraft=pendingEditorPortrait=null;editorImageDirty=false;}
function refreshEditorImages(){renderPlanPanel("editor",editorSourceWork());}
function editorImageActive(session){return session===editorImageSession&&!$("editor").classList.contains("hidden");}
function pickEditorPortrait(name){
 if(busy||imageBusy||storageBlocked||!editorImageActive(editorImageSession)||!editorTargetExists(name))return;
 if($("editorPlans").querySelector(".plan-edit-form")){status("先に編集中のキャラクター設定を保存するかキャンセルしてください。");return;}
 if(!manualNpc(editorImageView(),name)&&editorManualDraft.npcs.length>=MANUAL_NPC_LIMIT){status("手動画像を登録できる人物は1作品100人までです。");return;}
 if(editorPortraitDraft&&!confirm("未確定の画像選択を切り替えますか？"))return;
 pendingEditorPortrait={name,session:editorImageSession};const field=$("editorImageSingleFile");field.value="";field.click();
}
async function handleEditorPortrait(field){
 const file=field.files?.[0],target=pendingEditorPortrait;pendingEditorPortrait=null;field.value="";
 if(!file||!target||busy||imageBusy||storageBlocked||!editorImageActive(target.session)||!editorTargetExists(target.name))return;
 busy=true;$("editorSave").disabled=true;
 try{
 if(file.size>30*1024*1024||file.type&&!file.type.startsWith("image/"))throw Error("30MB以下の画像を選択してください。");
 const url=URL.createObjectURL(file);let image;
 try{image=await compressedImage(url,320,.6,90000);}finally{URL.revokeObjectURL(url);}
 if(!editorImageActive(target.session)||!editorTargetExists(target.name))throw Error("編集対象が変わりました。画像は保存していません。");
 editorPortraitDraft={...target,image};status("立ち絵を確認して編集に追加してください。");
 }catch(err){status(err.message||"画像を読み込めませんでした。");}
 finally{busy=false;$("editorSave").disabled=imageBusy;if(editorImageActive(target.session))refreshEditorImages();}
}
function renderEditorPortraitDraft(draft){
 const panel=document.createElement("div");panel.className="manual-image-panel";
 const img=document.createElement("img");img.src=draft.image;img.alt=draft.name+"の立ち絵";
 const row=document.createElement("div");row.className="row";
 row.append(manualControl("この立ち絵を編集に追加",()=>saveEditorPortrait(draft)),manualControl("キャンセル",()=>{if(editorPortraitDraft===draft){editorPortraitDraft=null;refreshEditorImages();}}));panel.append(img,row);return panel;
}
function saveEditorPortrait(draft){
 if(busy||storageBlocked||editorPortraitDraft!==draft||!editorImageActive(draft.session)||!editorTargetExists(draft.name))return;
 if($("editorPlans").querySelector(".plan-edit-form")){status("先に編集中の設定を保存するかキャンセルしてください。");return;}
 if(manualNpcImage(editorImageView(),draft.name)&&!confirm("登録済みの立ち絵を変更しますか？ 作品を保存するまでは確定しません。"))return;
 try{editorManualDraft=mergeNpcPortraitData(editorManualDraft,draft.name,draft.image);editorImageDirty=true;editorPortraitDraft=null;refreshEditorImages();status("立ち絵を編集に追加しました。最後に「作品を保存」で確定します。");}catch(err){status(err.message);}
}
function removeEditorNpcImage(name){
 if(busy||storageBlocked||!editorTargetExists(name))return;
 if(editorPortraitDraft||$("editorPlans").querySelector(".plan-edit-form")){status("先に編集中の設定・画像を保存するかキャンセルしてください。");return;}
 if(!manualNpcImage(editorImageView(),name)||!confirm(name+"の手動画像を外しますか？ AI画像は残ります。作品保存までは未確定です。"))return;
 editorManualDraft=mergeNpcPortraitData(editorManualDraft,name,"");editorImageDirty=true;refreshEditorImages();status("立ち絵を編集から外しました。作品を保存すると確定します。");
}
function renderEditorRegisteredImages(w){
 const host=$("editorRegisteredImages"),outer=$("editorRegisteredImageSection");if(!host||!outer)return;host.replaceChildren();
 const planned=new Set(editorPlanDraft.map(p=>npcKey(p.name))),list=(w?.info?.npcs||[]).filter(n=>!planned.has(npcKey(n.name)));outer.classList.toggle("hidden",!list.length);
 for(const n of list){const card=document.createElement("div");card.className="character";const t=document.createElement("h4");t.textContent=n.name;card.append(t,npcManualPanel(editorImageView(w),n,false,true));host.append(card);}
}
$("editorImageSingleFile").addEventListener("change",()=>handleEditorPortrait($("editorImageSingleFile")));
