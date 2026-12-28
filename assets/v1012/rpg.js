// AI WORLD: per-story structured RPG state. Null means not yet known, never zero.
const RPG_METRICS=[["affinity","好感度",-100,100],["trust","信頼度",0,100],["closeness","親密度",0,100],["wariness","警戒度",0,100]];
const RPG_MAX=999999999999;
function rpgNum(v,min=0,max=RPG_MAX){return typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;}
function rpgName(v){return trimField(v,100);}
function rpgKey(v){return npcKey(str(v));}
function rpgRows(raw,limit,key,parse){
 if(!Array.isArray(raw))return null;
 const seen=new Set(),out=[];
 for(const row of raw.slice(0,limit)){const x=parse(row);if(!x)continue;const k=rpgKey(x[key]);if(seen.has(k))continue;seen.add(k);out.push(x);}
 return out;
}
function rpgItems(raw){return rpgRows(raw,100,"name",r=>{const name=rpgName(r?.name),qty=rpgNum(r?.qty,1);return name&&qty!==null?{name,qty,kind:trimField(r.kind,40),detail:trimField(r.detail,200),bonus:gearBonuses(r.bonus)}:null;});}
function rpgWallet(raw){return rpgRows(raw,20,"currency",r=>{const currency=rpgName(r?.currency),amount=rpgNum(r?.amount);return currency&&amount!==null?{currency,amount}:null;});}
function rpgEquipment(raw){return rpgRows(raw,30,"slot",r=>{const slot=rpgName(r?.slot),item=rpgName(r?.item);return slot&&item?{slot,item}:null;});}
function rpgRelations(raw){return rpgRows(raw,150,"name",r=>{const name=rpgName(r?.name);if(!name)return null;const x={name,note:trimField(r.note,250)};for(const [k,,min,max] of RPG_METRICS)x[k]=rpgNum(r[k],min,max);return x;})||[];}
function cleanRpg(raw,scene){
 const visited=new Map();for(const name of [...(Array.isArray(raw?.visited)?raw.visited:[]),scene?.place])if(rpgName(name))visited.set(rpgKey(name),rpgName(name));
 return {items:rpgItems(raw?.items),wallet:rpgWallet(raw?.wallet),equipment:rpgEquipment(raw?.equipment),gearSlots:gearSlots(raw?.gearSlots,rpgEquipment(raw?.equipment)),gearManualAt:Number.isInteger(raw?.gearManualAt)&&raw.gearManualAt>=0?raw.gearManualAt:null,relations:rpgRelations(raw?.relations),visited:[...visited.values()].slice(-150)};
}
function rpgRelation(w,n){return cleanRpg(w.rpg,w.scene).relations.find(x=>rpgKey(x.name)===rpgKey(n.name))||{name:n.name,affinity:rpgNum(n.affinity,-100,100),trust:null,closeness:null,wariness:null,note:""};}
function rpgProof(body,row,name){
 const e=trimField(row?.evidence,500);return !!e&&e.length>=3&&rpgKey(body).includes(rpgKey(e))&&rpgKey(e).includes(rpgKey(name));
}
function rpgRequire(ok){if(!ok)throw Error("記録の数値または根拠が不正です");}
function rpgSeed(raw,parser,limit){
 rpgRequire(Array.isArray(raw)&&raw.length<=limit);
 const parsed=parser(raw);rpgRequire(parsed.length===raw.length);return parsed;
}
function applyRpg(base,next,result,allowGearFallback=false){
 const old=cleanRpg(base.rpg,base.scene),state=cleanRpg(old,next.scene),p=result?.rpg,body=str(result?.story),issues=[];
 const payload=p&&typeof p==="object"&&!Array.isArray(p)?p:{};
 const assetError=(msg)=>{throw Error(msg);},require=(ok,msg)=>{if(!ok)assetError(msg);};
 const changes=(key,max)=>{const rows=payload[key];if(rows==null)return [];require(Array.isArray(rows)&&rows.length<=max,key+" の形式が不正");return rows;};
 let items=old.items,wallet=old.wallet;
 // Purchases and sales still commit the bag and wallet together, or neither.
 try{
  if(items===null&&payload.initial?.items!=null)items=rpgSeed(payload.initial.items,rpgItems,100);
  if(wallet===null&&payload.initial?.wallet!=null)wallet=rpgSeed(payload.initial.wallet,rpgWallet,20);
  const itemMoves=changes("itemChanges",30),moneyMoves=changes("moneyChanges",20);
  if(itemMoves.length){require(old.items!==null,"所持品の初期記録と差分が重複、または初期記録なし");const map=new Map(items.map(x=>[rpgKey(x.name),x])),seen=new Set();for(const row of itemMoves){
   const name=rpgName(row?.name),matched=gearFindItem([...map.values()],name),key=rpgKey(matched?.name||name),delta=rpgNum(row?.delta,-RPG_MAX,RPG_MAX);
   require(name&&delta!==null&&delta!==0&&!seen.has(key)&&gearProof(body,row,name),"所持品の数量・重複・根拠不正："+name);seen.add(key);
   const prior=map.get(key),qty=(prior?.qty||0)+delta;require(Number.isSafeInteger(qty)&&qty>=0&&qty<=RPG_MAX,"所持数不足："+name);
   if(qty===0)map.delete(key);else map.set(key,{name:prior?.name||name,qty,kind:trimField(row.kind,40)||prior?.kind||"",detail:trimField(row.detail,200)||prior?.detail||"",bonus:gearBonuses(prior?.bonus)});
  }require(map.size<=100,"所持品の上限超過");items=[...map.values()];}
  if(moneyMoves.length){require(old.wallet!==null,"所持金の初期記録と差分が重複、または初期記録なし");const map=new Map(wallet.map(x=>[rpgKey(x.currency),x])),seen=new Set();for(const row of moneyMoves){
   const currency=rpgName(row?.currency),key=rpgKey(currency),delta=rpgNum(row?.delta,-RPG_MAX,RPG_MAX);require(currency&&delta!==null&&delta!==0&&!seen.has(key)&&rpgProof(body,row,currency),"所持金の数量・重複・根拠不正："+currency);seen.add(key);
   const prior=map.get(key),amount=(prior?.amount||0)+delta;require(Number.isSafeInteger(amount)&&amount>=0&&amount<=RPG_MAX,"所持金不足："+currency);map.set(key,{currency:prior?.currency||currency,amount});
  }require(map.size<=20,"通貨登録の上限超過");wallet=[...map.values()];}
 }catch(e){items=old.items;wallet=old.wallet;issues.push("所持品・所持金："+e.message);}
 function proposeEquipment(bag){
  let equipment=old.equipment===null?null:clone(old.equipment);
  if(equipment===null&&payload.initial?.equipment!=null)equipment=rpgSeed(payload.initial.equipment,rpgEquipment,30);
  const moves=changes("equipmentChanges",20),slots=gearSlots(old.gearSlots,equipment);
  if(moves.length){
   const map=new Map((equipment||[]).map(e=>[rpgKey(e.slot),e])),seen=new Set();
   for(const row of moves){const rawSlot=rpgName(row?.slot),slot=gearResolveSlot([...new Set([...slots,...[...map.values()].map(e=>e.slot)])],rawSlot),key=rpgKey(slot),rawItem=rpgName(row?.item),prior=map.get(key),owned=gearFindItem(bag,rawItem);
    require(rawSlot&&!seen.has(key)&&typeof row?.item==="string"&&gearProof(body,row,rawItem||prior?.item||rawSlot),"装備の部位・重複・根拠不正："+rawSlot);seen.add(key);
    if(old.equipment===null&&payload.initial?.equipment!=null){require(rawItem?rpgKey(prior?.item)===rpgKey(owned?.name||rawItem):!prior,"装備の初期記録と差分が矛盾："+slot);continue;}
    if(rawItem){require(bag===null||owned,"所持品にない装備："+rawItem);map.set(key,{slot:prior?.slot||slot,item:owned?.name||rawItem});}else map.delete(key);
   }
   require(map.size<=30,"装備部位の上限超過");equipment=[...map.values()];
  }
  // Strict fallback: only explicit player equipment action and a complete labelled statement;
  // never infer from dialogue or a mere status inquiry.
  if(!moves.length&&payload.initial?.equipment==null&&allowGearFallback&&typeof localEquipmentStatement==="function"){
   const statement=localEquipmentStatement(body.normalize("NFKC"));
   if(statement!==null){const map=new Map((equipment||[]).map(e=>[rpgKey(e.slot),e]));if(!statement.length)map.clear();
    for(const row of statement){const slot=gearResolveSlot(gearSlots(old.gearSlots,[...map.values()]),row.slot),key=rpgKey(slot),owned=gearFindItem(bag,row.item);
     if(row.item){require(bag!==null&&owned,"所持品にない装備："+row.item);map.set(key,{slot,item:owned.name});}else map.delete(key);
    }equipment=[...map.values()];
   }
  }
  equipment=gearCanonical(bag,equipment);require(gearConsistent(bag,equipment),"装備数が所持数を超過、または装備品が所持品にない");
  return equipment;
 }
 let equip=old.equipment;
 try{equip=proposeEquipment(items);}
 catch(e){
  issues.push("装備："+e.message);
  // If the old equipment is still compatible, retain it and commit the valid bag/wallet.
  // Otherwise the transaction would lose an equipped object: keep the old bag/wallet.
  if(!gearConsistent(items,old.equipment)){items=old.items;wallet=old.wallet;issues.push("装備中の品を保護するため所持品・所持金を保持");try{equip=proposeEquipment(items);}catch(_){equip=old.equipment;}}
 }
 state.items=items;state.wallet=wallet;state.equipment=equip;state.gearSlots=gearSlots(old.gearSlots,equip);
 // Only named, registered characters with actual direct interactions can change.
 const byName=new Map(state.relations.map(x=>[rpgKey(x.name),x]));
 const npcs=next.info?.npcs||[],seenRelations=new Set();
 for(const row of (Array.isArray(payload.relationships)?payload.relationships:[]).slice(0,30)){
  const npc=npcs.find(n=>rpgKey(n.name)===rpgKey(row?.name));
  if(!npc||npc.socialOnly||!rpgProof(body,row,npc.name)||!namedExchangeInStory(body,npc.name))continue;
  const key=rpgKey(npc.name);if(seenRelations.has(key))continue;seenRelations.add(key);const prior=byName.get(key)||rpgRelation(base,(base.info?.npcs||[]).find(n=>rpgKey(n.name)===key)||{name:npc.name}),x={...prior,name:npc.name};
  for(const [k,,min,max] of RPG_METRICS){const v=rpgNum(row[k],min,max);if(v!==null){const last=x[k];x[k]=last===null?v:Math.max(last-20,Math.min(last+20,v));}}
  if(trimField(row.note,250))x.note=trimField(row.note,250);
  byName.set(key,x);
 }
 state.relations=[...byName.values()].slice(-150);next.rpg=state;
 for(const n of npcs){const x=state.relations.find(r=>rpgKey(r.name)===rpgKey(n.name));if(x&&x.affinity!==null)n.affinity=x.affinity;}
 return issues.join("／");
}
function rpgContext(w){const s=cleanRpg(w.rpg,w.scene);return {...s,relations:(w.info?.npcs||[]).filter(n=>!n.socialOnly).map(n=>rpgRelation(w,n))};}
function rpgText(tag,text,cls){const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;}
function rpgAction(text){
 if(busy||storageBlocked||!current())return;
 const input=$("action");
 if(input.value.trim()&&input.value.trim()!==text&&!confirm("現在の行動入力を置き換えますか？"))return;
 selectGameTab("Story");input.value=text;resizeComposer();persistDraft();
 status("行動を入力しました。「行動する」で物語を進めます。");
}
function rpgButton(text,action){const b=makeButton(text,"secondary",()=>rpgAction(action));b.disabled=busy||storageBlocked;return b;}
function rpgSection(host,title){const section=document.createElement("section");section.className="rpg-section";section.append(rpgText("h4",title));host.append(section);return section;}
function rpgEmpty(host,text){host.append(rpgText("p",text,"small"));}
function renderRpgRelations(w){
 const host=$("rpgRelations");if(!host)return;host.replaceChildren();
 const npcs=(w.info?.npcs||[]).filter(n=>!n.socialOnly);
 if(!npcs.length)rpgEmpty(host,"実際に出会った人物との関係がここに記録されます。");
 for(const n of npcs){
  const rec=rpgRelation(w,n),card=document.createElement("article");card.className="rpg-card";
  const top=document.createElement("div");top.className="rpg-person";const image=npcImageFor(n,"通常",w);if(image){const img=document.createElement("img");img.src=image;img.alt="";top.append(img);}const title=document.createElement("div");title.append(rpgText("strong",n.name),rpgText("p",n.relationship||"関係未判明","small"));top.append(title);card.append(top);
  for(const [k,label,min,max] of RPG_METRICS){const line=document.createElement("div");line.className="rpg-metric";line.append(rpgText("span",label),rpgText("span",rec[k]===null?"未記録":rec[k]+" / 100"));card.append(line);if(rec[k]!==null){const bar=document.createElement("progress");bar.max=max-min;bar.value=rec[k]-min;bar.setAttribute("aria-label",label);card.append(bar);}}
  if(rec.note)card.append(rpgText("p",rec.note,"small"));host.append(card);
 }
 if(w.scene.relations.length){const section=rpgSection(host,"NPC同士の関係");for(const r of w.scene.relations)section.append(rpgText("p",r.from+" → "+r.to+"："+r.state));}
}
function renderRpgAssets(w){
 const host=$("rpgAssets");if(!host)return;host.replaceChildren();const s=cleanRpg(w.rpg,w.scene);
 const refresh=makeButton("↻ 情報を更新（通信なし）","secondary",refreshLocalAssets);refresh.disabled=busy||storageBlocked;host.append(refresh);
 const wallet=rpgSection(host,"所持金");if(s.wallet===null)rpgEmpty(wallet,"未確認");else if(!s.wallet.length)rpgEmpty(wallet,"記録された通貨なし");else for(const x of s.wallet){const row=document.createElement("div");row.className="rpg-item";row.append(rpgText("p",x.amount.toLocaleString("ja-JP")+" "+x.currency,"rpg-money"),manualAssetButton("編集","wallet",x.currency));wallet.append(row);}wallet.append(manualAssetButton("＋ 通貨を追加","wallet"));
 renderGear(w,host);
 const bag=rpgSection(host,"所持品");if(s.items===null)rpgEmpty(bag,"未確認");else if(!s.items.length)rpgEmpty(bag,"所持品なし");else for(const x of s.items){const row=document.createElement("div");row.className="rpg-item";const info=document.createElement("div");info.append(rpgText("strong",x.name+" × "+x.qty),rpgText("p",[x.kind,x.detail,gearBonusText(x.bonus)].filter(Boolean).join(" / "),"small"));row.append(info);const actions=document.createElement("div");actions.className="rpg-actions";actions.append(rpgButton("使う",x.name+"を使う"),gearButton("装備",()=>openGearEditor(null,x.name)),manualAssetButton("編集","items",x.name));row.append(actions);bag.append(row);}bag.append(manualAssetButton("＋ 所持品を追加","items"));
 if((s.items===null||s.wallet===null||s.equipment===null)&&w.scene.inventory)host.append(rpgText("p","従来の記録："+w.scene.inventory,"info"));
 host.append(rpgButton("AIに所持品・装備・所持金を確認（通信あり）","現在の所持品と装備、所持金を確認する。新たな取得や消費はせず、確定している内容のみを整理してほしい。"));
}
function renderRpg(w){renderRpgRelations(w);renderRpgAssets(w);}

