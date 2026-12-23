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
function rpgItems(raw){return rpgRows(raw,100,"name",r=>{const name=rpgName(r?.name),qty=rpgNum(r?.qty,1);return name&&qty!==null?{name,qty,kind:trimField(r.kind,40),detail:trimField(r.detail,200)}:null;});}
function rpgWallet(raw){return rpgRows(raw,20,"currency",r=>{const currency=rpgName(r?.currency),amount=rpgNum(r?.amount);return currency&&amount!==null?{currency,amount}:null;});}
function rpgEquipment(raw){return rpgRows(raw,30,"slot",r=>{const slot=rpgName(r?.slot),item=rpgName(r?.item);return slot&&item?{slot,item}:null;});}
function rpgRelations(raw){return rpgRows(raw,150,"name",r=>{const name=rpgName(r?.name);if(!name)return null;const x={name,note:trimField(r.note,250)};for(const [k,,min,max] of RPG_METRICS)x[k]=rpgNum(r[k],min,max);return x;})||[];}
function cleanRpg(raw,scene){
 const visited=new Map();for(const name of [...(Array.isArray(raw?.visited)?raw.visited:[]),scene?.place])if(rpgName(name))visited.set(rpgKey(name),rpgName(name));
 return {items:rpgItems(raw?.items),wallet:rpgWallet(raw?.wallet),equipment:rpgEquipment(raw?.equipment),relations:rpgRelations(raw?.relations),visited:[...visited.values()].slice(-150)};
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
function applyRpg(base,next,result){
 const old=cleanRpg(base.rpg,base.scene),state=cleanRpg(old,next.scene),p=result?.rpg,body=str(result?.story);let skipped=false;
 if(!p||typeof p!=="object"||Array.isArray(p)){next.rpg=state;return false;}
 // Apply the inventory, wallet and equipment as one transaction. Invalid or missing
 // counterpart updates cannot partially spend money or remove an equipped item.
 try{
  const assets=clone(state);
  for(const [key,parser,limit] of [["items",rpgItems,100],["wallet",rpgWallet,20],["equipment",rpgEquipment,30]]){
   if(assets[key]===null&&p.initial?.[key]!=null)assets[key]=rpgSeed(p.initial[key],parser,limit);
  }
  const changes=(key,max)=>{const rows=p[key];if(rows==null)return [];rpgRequire(Array.isArray(rows)&&rows.length<=max);return rows;};
  const itemMoves=changes("itemChanges",30),moneyMoves=changes("moneyChanges",20),equipMoves=changes("equipmentChanges",20);
  // Initial snapshots describe the state AFTER this turn; never apply a delta twice.
  if(itemMoves.length){rpgRequire(old.items!==null);const map=new Map(assets.items.map(x=>[rpgKey(x.name),x])),seen=new Set();for(const row of itemMoves){
   const name=rpgName(row?.name),key=rpgKey(name),delta=rpgNum(row?.delta,-RPG_MAX,RPG_MAX);rpgRequire(name&&delta!==null&&delta!==0&&!seen.has(key)&&rpgProof(body,row,name));seen.add(key);
   const prior=map.get(key),qty=(prior?.qty||0)+delta;rpgRequire(Number.isSafeInteger(qty)&&qty>=0&&qty<=RPG_MAX);
   if(qty===0)map.delete(key);else map.set(key,{name:prior?.name||name,qty,kind:trimField(row.kind,40)||prior?.kind||"",detail:trimField(row.detail,200)||prior?.detail||""});
  }rpgRequire(map.size<=100);assets.items=[...map.values()];}
  if(moneyMoves.length){rpgRequire(old.wallet!==null);const map=new Map(assets.wallet.map(x=>[rpgKey(x.currency),x])),seen=new Set();for(const row of moneyMoves){
    const currency=rpgName(row?.currency),key=rpgKey(currency),delta=rpgNum(row?.delta,-RPG_MAX,RPG_MAX);rpgRequire(currency&&delta!==null&&delta!==0&&!seen.has(key)&&rpgProof(body,row,currency));seen.add(key);
    const prior=map.get(key),amount=(prior?.amount||0)+delta;rpgRequire(Number.isSafeInteger(amount)&&amount>=0&&amount<=RPG_MAX);map.set(key,{currency:prior?.currency||currency,amount});
  }rpgRequire(map.size<=20);assets.wallet=[...map.values()];}
  if(equipMoves.length){rpgRequire(old.equipment!==null);const map=new Map(assets.equipment.map(x=>[rpgKey(x.slot),x])),seen=new Set();for(const row of equipMoves){
    const slot=rpgName(row?.slot),key=rpgKey(slot),item=rpgName(row?.item),prior=map.get(key);rpgRequire(slot&&!seen.has(key)&&rpgProof(body,row,item||prior?.item||slot));seen.add(key);
    if(item)map.set(key,{slot:prior?.slot||slot,item});else map.delete(key);
  }rpgRequire(map.size<=30);assets.equipment=[...map.values()];}
  if(assets.items!==null&&assets.equipment!==null){const counts=new Map();for(const e of assets.equipment){const k=rpgKey(e.item);counts.set(k,(counts.get(k)||0)+1);}for(const [k,count] of counts)rpgRequire(assets.items.some(x=>rpgKey(x.name)===k&&x.qty>=count));}
  state.items=assets.items;state.wallet=assets.wallet;state.equipment=assets.equipment;
 }catch(e){skipped=true;}
 // Only named, registered characters with actual direct interactions can change.
 const byName=new Map(state.relations.map(x=>[rpgKey(x.name),x]));
 const npcs=next.info?.npcs||[],seenRelations=new Set();
 for(const row of (Array.isArray(p.relationships)?p.relationships:[]).slice(0,30)){
  const npc=npcs.find(n=>rpgKey(n.name)===rpgKey(row?.name));
  if(!npc||npc.socialOnly||!rpgProof(body,row,npc.name)||!namedExchangeInStory(body,npc.name))continue;
  const key=rpgKey(npc.name);if(seenRelations.has(key))continue;seenRelations.add(key);const prior=byName.get(key)||rpgRelation(base,(base.info?.npcs||[]).find(n=>rpgKey(n.name)===key)||{name:npc.name}),x={...prior,name:npc.name};
  for(const [k,,min,max] of RPG_METRICS){const v=rpgNum(row[k],min,max);if(v!==null){const last=x[k];x[k]=last===null?v:Math.max(last-20,Math.min(last+20,v));}}
  if(trimField(row.note,250))x.note=trimField(row.note,250);
  byName.set(key,x);
 }
 state.relations=[...byName.values()].slice(-150);next.rpg=state;
 for(const n of npcs){const x=state.relations.find(r=>rpgKey(r.name)===rpgKey(n.name));if(x&&x.affinity!==null)n.affinity=x.affinity;}
 return skipped;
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
 const equip=rpgSection(host,"装備");if(s.equipment===null)rpgEmpty(equip,"未確認");else if(!s.equipment.length)rpgEmpty(equip,"装備なし");else for(const e of s.equipment){const row=document.createElement("div");row.className="rpg-item";row.append(rpgText("strong",e.slot+"： "+e.item),rpgButton("外す",e.item+"の装備を外す"));equip.append(row);}
 const bag=rpgSection(host,"所持品");if(s.items===null)rpgEmpty(bag,"未確認");else if(!s.items.length)rpgEmpty(bag,"所持品なし");else for(const x of s.items){const row=document.createElement("div");row.className="rpg-item";const info=document.createElement("div");info.append(rpgText("strong",x.name+" × "+x.qty),rpgText("p",[x.kind,x.detail].filter(Boolean).join(" / "),"small"));row.append(info);const actions=document.createElement("div");actions.className="rpg-actions";actions.append(rpgButton("使う",x.name+"を使う"),rpgButton("装備",x.name+"を装備する"),manualAssetButton("編集","items",x.name));row.append(actions);bag.append(row);}bag.append(manualAssetButton("＋ 所持品を追加","items"));
 if((s.items===null||s.wallet===null||s.equipment===null)&&w.scene.inventory)host.append(rpgText("p","従来の記録："+w.scene.inventory,"info"));
 host.append(rpgButton("AIに所持品・装備・所持金を確認（通信あり）","現在の所持品と装備、所持金を確認する。新たな取得や消費はせず、確定している内容のみを整理してほしい。"));
}
function renderRpg(w){renderRpgRelations(w);renderRpgAssets(w);}
