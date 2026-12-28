// Manual corrections operate on the canonical RPG data; no AI call or story turn.
function manualAssetNumber(raw,min){
 const s=String(raw??"").normalize("NFKC").trim();
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s))return null;
 return rpgNum(Number(s.replace(/,/g,"")),min);
}
function manualAssetEdit(w,key,original,fields,remove=false){
 if(!["wallet","items"].includes(key))throw Error("編集対象が不正です。");
 const state=cleanRpg(w.rpg,w.scene),isWallet=key==="wallet",nameKey=isWallet?"currency":"name",numberKey=isWallet?"amount":"qty";
 let rows=(state[key]||[]).map(x=>({...x}));
 // When the bag was unconfirmed, known equipped objects are confirmed holdings.
 if(!isWallet&&state.items===null){
  for(const e of state.equipment||[]){const old=rows.find(x=>rpgKey(x.name)===rpgKey(e.item));if(old)old.qty++;else rows.push({name:e.item,qty:1,kind:"",detail:""});}
 }
 const oldIndex=original==null?-1:rows.findIndex(x=>rpgKey(x[nameKey])===rpgKey(original));
 if(original!=null&&oldIndex<0)throw Error("記録が変更されました。もう一度開いてください。");
 if(remove&&oldIndex<0)throw Error("削除対象がありません。");
 const old=rows[oldIndex],name=String(fields.name??"").trim(),n=manualAssetNumber(fields.number,isWallet?0:1);
 if(!remove){
  if(!name||name.length>100||/[\r\n]/.test(name)||!rpgKey(name))throw Error("名前は1〜100文字で入力してください。");
  if(n===null)throw Error(isWallet?"所持金は0以上の整数を入力してください。":"数量は1以上の整数を入力してください。");
  if(rows.some((x,j)=>j!==oldIndex&&rpgKey(x[nameKey])===rpgKey(name)))throw Error("同じ名前の記録があります。既存の行を編集してください。");
 }
 const changedRow=isWallet?{currency:name,amount:n}:{name,qty:n,kind:trimField(fields.kind,40),detail:trimField(fields.detail,200),bonus:gearBonuses(old?.bonus)};
 if(remove)rows.splice(oldIndex,1);else if(oldIndex>=0)rows[oldIndex]=changedRow;else rows.push(changedRow);
 if(rows.length>(isWallet?20:100))throw Error("登録上限に達しています。");
 let unequipped=[];
 if(!isWallet&&old){
  const equipped=(state.equipment||[]).filter(e=>gearFindItem(state.items||rows,e.item)?.name===old.name||rpgKey(e.item)===rpgKey(old.name));
  if(equipped.length){
   if(remove||n<equipped.length){unequipped=equipped.map(e=>e.slot+"："+e.item);state.equipment=state.equipment.filter(e=>!equipped.includes(e));}
   else if(name!==old.name)state.equipment=state.equipment.map(e=>equipped.includes(e)?{...e,item:name}:e);
  }
 }
 state[key]=rows;
 if(!isWallet)state.gearManualAt=countTurns(w.history);
 return {state,unequipped};
}
function manualAssetSync(w){
 const old=str(w.scene.inventory),legacy=old.includes("従来の記録：")?old.split("従来の記録：").slice(1).join("従来の記録："):old;
 localSyncAssetSummary(w);
 const s=cleanRpg(w.rpg,w.scene),keys=[["wallet","所持金"],["items","所持品"],["equipment","装備"]];
 const lines=keys.filter(([k])=>s[k]!==null).map(([k,label])=>label+"："+localAssetDisplay(k,s[k]));
 if(keys.some(([k])=>s[k]===null)&&legacy)lines.push("従来の記録："+legacy);
 w.scene.inventory=lines.join("／").slice(0,1300);
}
function openManualAssetEditor(key,original=null){
 const w=current();if(!w||busy||saving||storageBlocked)return;
 const existing=document.getElementById("manualAssetDialog");if(existing)return;
 const wallet=key==="wallet",state=cleanRpg(w.rpg,w.scene),row=(state[key]||[]).find(x=>rpgKey(x[wallet?"currency":"name"])===rpgKey(original));
 if(original!==null&&!row)return;
 const dlg=document.createElement("dialog");dlg.id="manualAssetDialog";dlg.className="asset-editor";dlg.setAttribute("aria-labelledby","manualAssetTitle");
 const form=document.createElement("form");form.className="asset-editor-form";
 const heading=rpgText("h3",(wallet?"所持金":"所持品")+(row?"を編集":"を追加"));heading.id="manualAssetTitle";form.append(heading);
 function field(label,value,max,numeric=false){
  const wrap=document.createElement("label");wrap.append(rpgText("span",label));const input=document.createElement("input");
  input.type="text";input.value=value??"";input.maxLength=max;input.autocomplete="off";
  if(numeric)input.inputMode="numeric";wrap.append(input);form.append(wrap);return input;
 }
 const name=field(wallet?"通貨名":"アイテム名",row?.[wallet?"currency":"name"],100);
 name.required=true;
 const number=field(wallet?"所持金の合計":"数量",row?.[wallet?"amount":"qty"]??(wallet?0:1),20,true);number.required=true;
 const kind=wallet?null:field("種類（任意）",row?.kind,40),detail=wallet?null:field("詳細（任意）",row?.detail,200);
 const error=rpgText("p","","asset-editor-error");error.setAttribute("role","alert");form.append(error);
 const actions=document.createElement("div");actions.className="asset-editor-actions";
 const cancel=makeButton("キャンセル","secondary",()=>dlg.close());cancel.type="button";
 const save=document.createElement("button");save.type="submit";save.textContent="保存する";
 let del=null,working=false;
 async function finish(remove){
  if(working||busy||saving||storageBlocked)return;
  if(current()!==w){error.textContent="記録が変更されました。閉じて開き直してください。";return;}
  let edit;try{edit=manualAssetEdit(w,key,original,{name:name.value,number:number.value,kind:kind?.value,detail:detail?.value},remove);}catch(e){error.textContent=e.message;return;}
  if(remove&&!confirm((row?.[wallet?"currency":"name"]||"この記録")+"を削除しますか？"))return;
  if(edit.unequipped.length&&!confirm("所持数が不足するため、次の装備も外します。\n"+edit.unequipped.join("\n")+"\nよろしいですか？"))return;
  working=true;cancel.disabled=save.disabled=true;if(del)del.disabled=true;
  clearTimeout(draftTimer);
  try{
   const next=clone(w);next.rpg=edit.state;next.draft=$("action").value;next.setting=$("gameSetting").value;next.memory=$("memory").value;
   manualAssetSync(next);next.revisionNote=("ユーザーが端末で所持金・所持品を手動修正した。現在のrpg確定値を過去の物語より優先し、実際の新規増減がない限り元に戻さない。 "+str(next.revisionNote)).slice(0,1600);
   if(await replaceCurrent(w,next)){dlg.close();syncGame(next);status("手動修正を保存しました。（AI通信なし）");}
   else error.textContent="保存できませんでした。以前の記録は保持されています。";
  }catch(e){error.textContent=e.message||"保存できませんでした。";}finally{working=false;cancel.disabled=save.disabled=false;if(del)del.disabled=false;}
 }
 if(row){del=makeButton("削除","secondary asset-editor-delete",()=>finish(true));del.type="button";actions.append(del);}
 actions.append(cancel,save);form.append(actions);form.addEventListener("submit",e=>{e.preventDefault();finish(false);});
 dlg.addEventListener("cancel",e=>{if(working)e.preventDefault();});dlg.addEventListener("close",()=>dlg.remove());
 dlg.append(form);document.body.append(dlg);dlg.showModal();
}
function manualAssetButton(label,key,original=null){
 const b=makeButton(label,"secondary",()=>openManualAssetEditor(key,original));b.type="button";b.disabled=busy||saving||storageBlocked;return b;
}

