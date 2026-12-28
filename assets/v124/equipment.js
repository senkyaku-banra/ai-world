// Equipment is authoritative local state; manual operations never consume AI turns.
const GEAR_STATS={hp:"HP",mp:"MP",str:"筋力",vit:"耐久力",agi:"敏捷性",int:"知力",dex:"器用さ",luk:"幸運"};
const GEAR_SUGGESTIONS=["武器","盾","頭","胴","手","足","装飾品"];
function gearKey(v){return str(v).normalize("NFKC").trim().toLowerCase().replace(/\s+/g,"");}
function gearSlotKey(v){
 const k=gearKey(v);
 const aliases={"weapon":"武器","主武器":"武器","メイン武器":"武器","helmet":"頭","頭部":"頭","兜":"頭","body":"胴","胴体":"胴","armor":"胴","防具":"胴","胴防具":"胴","shield":"盾","gloves":"手","手袋":"手","boots":"足","靴":"足","足装備":"足","accessory":"装飾品","アクセサリー":"装飾品"};
 return Object.hasOwn(aliases,k)?aliases[k]:k;
}
function gearProof(body,row,name){const e=trimField(row?.evidence,500);return !!e&&e.length>=3&&rpgKey(body).includes(rpgKey(e))&&!!gearKey(name)&&gearKey(e).includes(gearKey(name));}
function gearFindItem(items,name){
 const list=Array.isArray(items)?items:[],exact=list.find(x=>rpgKey(x.name)===rpgKey(name));
 if(exact)return exact;
 const k=gearKey(name),matches=list.filter(x=>gearKey(x.name)===k);
 return k&&matches.length===1?matches[0]:null;
}
function gearBonuses(raw){
 const out={};for(const k of Object.keys(GEAR_STATS)){const n=raw?.[k];if(typeof n==="number"&&Number.isSafeInteger(n)&&n!==0&&Math.abs(n)<=1000000)out[k]=n;}return out;
}
function gearSlots(raw,equipment){
 const out=[],seen=new Set();
 // Preserve existing distinct legacy slots rather than merging aliases on load.
 for(const s of [...(equipment||[]).map(e=>e.slot),...(Array.isArray(raw)?raw:[])]){
  const name=rpgName(s),k=rpgKey(name);if(!name||seen.has(k)||out.length>=30)continue;seen.add(k);out.push(name);
 }
 return out;
}
function gearResolveSlot(slots,name){
 const exact=slots.find(s=>rpgKey(s)===rpgKey(name));if(exact)return exact;
 const matching=slots.filter(s=>gearSlotKey(s)===gearSlotKey(name));
 return matching.length===1?matching[0]:name;
}
function gearConsistent(items,equip){
 if(items===null||equip===null)return true;
 const counts=new Map();
 for(const e of equip){const i=gearFindItem(items,e.item);if(!i)return false;const k=rpgKey(i.name),n=(counts.get(k)||0)+1;if(n>i.qty)return false;counts.set(k,n);}
 return true;
}
function gearCanonical(items,equip){
 return equip===null?null:equip.map(e=>({...e,item:gearFindItem(items,e.item)?.name||e.item}));
}
function gearKnownItems(state){
 if(state.items!==null)return state.items.map(x=>({...x}));
 const out=[];
 for(const e of state.equipment||[]){const i=gearFindItem(out,e.item);if(i)i.qty++;else out.push({name:e.item,qty:1,kind:"",detail:"",bonus:{}});}
 return out;
}
function gearTotal(w){
 const s=cleanRpg(w.rpg,w.scene),out={};
 for(const e of s.equipment||[]){const i=gearFindItem(s.items,e.item);if(!i)continue;for(const [k,n] of Object.entries(gearBonuses(i.bonus)))out[k]=(out[k]||0)+n;}return out;
}
function gearBonusText(raw){return Object.entries(raw||{}).filter(([k,n])=>Object.hasOwn(GEAR_STATS,k)&&Number.isSafeInteger(n)&&n!==0).map(([k,n])=>GEAR_STATS[k]+" "+(n>0?"+":"")+n).join(" / ");}
function gearEffective(base,k,total){
 const n=total[k]||0;if(!n)return "";
 const p=xpNumber(base);if(!p)return "";
 const max=Math.max(0,(p.max??p.value)+n);
 return p.max===null?String(max):Math.min(p.value,max)+" / "+max;
}
function gearEdit(w,{original=null,slot,item="",bonus={},allowNew=false,removeSlot=false}){
 const s=cleanRpg(w.rpg,w.scene),slots=gearSlots(s.gearSlots,s.equipment),equip=(s.equipment||[]).map(e=>({...e}));
 const name=str(slot).trim(),itemName=str(item).trim();
 if(!name||name.length>100||/[\r\n]/.test(name)||itemName.length>100||/[\r\n]/.test(itemName))throw Error("部位名・装備品名は100文字以内で入力してください。");
 const old=original===null?null:slots.find(x=>rpgKey(x)===rpgKey(original));
 if(original!==null&&!old)throw Error("装備部位が変更されました。開き直してください。");
 const target=old&&rpgKey(old)===rpgKey(name)?name:gearResolveSlot(slots,name);
 if(old&&rpgKey(old)!==rpgKey(target)&&slots.some(x=>rpgKey(x)===rpgKey(target)))throw Error("同じ装備部位があります。");
 let next=equip.filter(e=>rpgKey(e.slot)!==rpgKey(old||target));
 let registered=slots.filter(x=>!old||rpgKey(x)!==rpgKey(old));
 if(removeSlot){if(equip.some(e=>rpgKey(e.slot)===rpgKey(old||target)))throw Error("先に装備を外してください。");if(!old)throw Error("部位が見つかりません。");}
 else{
  if(!registered.some(x=>rpgKey(x)===rpgKey(target)))registered.push(target);
  if(itemName){
   const bag=gearKnownItems(s);let owned=gearFindItem(bag,itemName);
   if(!owned){
    if(!allowNew)throw Error("所持品にありません。手動登録を許可するか、所持品を追加してください。");
    if(bag.length>=100)throw Error("所持品の登録上限です。");
    owned={name:itemName,qty:1,kind:"装備品",detail:"",bonus:{}};bag.push(owned);
   }
   next.push({slot:target,item:owned.name});
   if(!gearConsistent(bag,next))throw Error("所持数が不足しているか、他の部位に装備中です。先に外してください。");
   owned.bonus=gearBonuses(bonus);s.items=bag;
  }
 }
 if(registered.length>30||next.length>30)throw Error("装備部位は最大30件です。");
 s.equipment=next;s.gearSlots=gearSlots(registered,next);s.gearManualAt=countTurns(w.history);
 return s;
}
async function gearSave(w,state,label){
 if(current()!==w||busy||saving||storageBlocked)return false;
 const next=clone(w);next.rpg=state;next.draft=$("action").value;next.setting=$("gameSetting").value;next.memory=$("memory").value;
 clearTimeout(draftTimer);manualAssetSync(next);
 next.revisionNote=("ユーザーが端末で装備を確定。現在のrpg装備と所持品を正本にし、本人が新たに装備変更を行うまで過去の描写に戻さない。 "+str(next.revisionNote)).slice(0,1600);
 if(await replaceCurrent(w,next)){syncGame(next);status(label+"（AI通信・時間経過なし）");return true;}return false;
}
function gearButton(label,fn){const b=makeButton(label,"secondary",fn);b.type="button";b.disabled=busy||saving||storageBlocked;return b;}
async function gearClear(slot,removeSlot=false){
 const w=current();if(!w||busy||saving||storageBlocked)return;
 try{const state=gearEdit(w,{original:slot,slot,removeSlot});await gearSave(w,state,removeSlot?"装備部位を削除しました。":"装備を外しました。");}catch(e){status(e.message);}
}
function openGearEditor(original=null,preferredItem=""){
 const w=current();if(!w||busy||saving||storageBlocked||$("gearDialog")||$("manualAssetDialog"))return;
 const s=cleanRpg(w.rpg,w.scene),slots=gearSlots(s.gearSlots,s.equipment),bag=gearKnownItems(s),old=s.equipment?.find(e=>rpgKey(e.slot)===rpgKey(original));
 const dlg=document.createElement("dialog");dlg.id="gearDialog";dlg.className="asset-editor";dlg.setAttribute("aria-labelledby","gearTitle");
 const form=document.createElement("form");form.className="asset-editor-form";
 const heading=rpgText("h3",original?"装備部位を編集":preferredItem?"装備する":"装備・部位を追加");heading.id="gearTitle";form.append(heading);
 function field(label,node){const wrap=document.createElement("label");wrap.append(rpgText("span",label),node);form.append(wrap);return node;}
 const slot=document.createElement("input");slot.type="text";slot.maxLength=100;slot.required=true;slot.value=original||"";slot.placeholder="例：武器、頭、右手";
 const choices=document.createElement("datalist");choices.id="gearSlotChoices";for(const x of [...new Set([...slots,...GEAR_SUGGESTIONS])]){const opt=document.createElement("option");opt.value=x;choices.append(opt);}slot.setAttribute("list",choices.id);form.append(choices);field("装備部位（自由入力）",slot);
 const shortcut=document.createElement("select");for(const x of ["",...new Set([...slots,...GEAR_SUGGESTIONS])]){const opt=document.createElement("option");opt.value=x;opt.textContent=x||"既存・候補部位を選ぶ";shortcut.append(opt);}shortcut.addEventListener("change",()=>{if(shortcut.value)slot.value=shortcut.value;});field("部位の候補",shortcut);
 const item=document.createElement("select");for(const row of [{name:"",qty:0},...bag,{name:"__manual__",qty:0}]){const opt=document.createElement("option");opt.value=row.name;opt.textContent=row.name==="__manual__"?"＋ 所持品にない装備を登録":row.name?row.name+" × "+row.qty:"未装備（部位のみ）";item.append(opt);}
 const desired=preferredItem||old?.item||"";item.value=gearFindItem(bag,desired)?.name||(desired?"__manual__":"");field("装備する所持品",item);
 const newItem=document.createElement("input");newItem.type="text";newItem.maxLength=100;newItem.value=desired&&!gearFindItem(bag,desired)?desired:"";const newWrap=field("新規装備品名（所持品に1個登録）",newItem).parentElement;
 const mods=document.createElement("details"),sum=rpgText("summary","能力補正（任意）");mods.append(sum);const grid=document.createElement("div");grid.className="gear-stat-grid";const inputs={};
 for(const [k,label] of Object.entries(GEAR_STATS)){const wrap=document.createElement("label");const inp=document.createElement("input");inp.type="number";inp.min="-1000000";inp.max="1000000";inp.step="1";inp.value="0";wrap.append(rpgText("span",label),inp);grid.append(wrap);inputs[k]=inp;}
 mods.append(rpgText("p","装備中だけ加算します。主人公の基礎能力値は変更しません。","small"),grid);form.append(mods);
 const error=rpgText("p","","asset-editor-error");error.setAttribute("role","alert");form.append(error);
 function sync(){newWrap.hidden=item.value!=="__manual__";newItem.required=!newWrap.hidden;const b=gearBonuses(gearFindItem(bag,item.value)?.bonus);for(const [k,inp] of Object.entries(inputs))inp.value=String(b[k]||0);mods.hidden=!item.value;if(Object.keys(b).length)mods.open=true;}
 item.addEventListener("change",sync);sync();
 const actions=document.createElement("div");actions.className="asset-editor-actions";let working=false;
 const cancel=gearButton("キャンセル",()=>dlg.close());const save=document.createElement("button");save.type="submit";save.textContent="保存する";actions.append(cancel,save);form.append(actions);
 form.addEventListener("submit",async e=>{e.preventDefault();if(working||current()!==w)return;
  const name=item.value==="__manual__"?newItem.value:item.value,allowNew=item.value==="__manual__",bonus={};for(const [k,inp] of Object.entries(inputs)){const n=Number(inp.value);if(!Number.isSafeInteger(n)||Math.abs(n)>1e6){error.textContent="補正は±100万以内の整数で入力してください。";return;}bonus[k]=n;}
  let state;try{state=gearEdit(w,{original,slot:slot.value,item:name,bonus,allowNew});}catch(err){error.textContent=err.message;return;}
  if(allowNew&&!gearFindItem(bag,name)&&!confirm("「"+name+"」を所持品に1個追加して装備しますか？"))return;
  working=true;save.disabled=cancel.disabled=true;try{if(await gearSave(w,state,"装備を保存しました。"))dlg.close();else error.textContent="保存できませんでした。以前の記録を維持します。";}finally{working=false;save.disabled=cancel.disabled=false;}
 });
 dlg.addEventListener("cancel",e=>{if(working)e.preventDefault();});dlg.addEventListener("close",()=>dlg.remove());dlg.append(form);document.body.append(dlg);dlg.showModal();
}
function renderGear(w,host){
 const s=cleanRpg(w.rpg,w.scene),section=rpgSection(host,"装備"),slots=gearSlots(s.gearSlots,s.equipment);
 section.append(rpgText("p","装備・解除は即時保存。AI通信なし。","small"));
 if(!slots.length)rpgEmpty(section,s.equipment===null?"未確認":"装備なし");
 for(const slot of slots){const e=s.equipment?.find(x=>rpgKey(x.slot)===rpgKey(slot)),row=document.createElement("div"),info=document.createElement("div"),actions=document.createElement("div");row.className="rpg-item";actions.className="rpg-actions";
  info.append(rpgText("strong",slot+"： "+(e?.item||"未装備")));const bonus=gearBonusText(gearFindItem(s.items,e?.item||"")?.bonus);if(bonus)info.append(rpgText("p",bonus,"small gear-bonus"));
  actions.append(gearButton(e?"変更":"装備",()=>openGearEditor(slot)));if(e)actions.append(gearButton("外す",()=>gearClear(slot)));else actions.append(gearButton("部位削除",()=>{if(confirm("部位「"+slot+"」を削除しますか？"))gearClear(slot,true);}));
  row.append(info,actions);section.append(row);
 }
 section.append(gearButton("＋ 装備・部位を追加",()=>openGearEditor()));const total=gearTotal(w);const text=gearBonusText(total);if(text)section.append(rpgText("p","装備補正 合計："+text,"gear-bonus"));
}
