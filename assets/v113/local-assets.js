
// Read-only parsing of the latest saved story; only explicit totals are proposed.
function localAssetCurrency(w){
 const values=["白金貨","金貨","銀貨","銅貨","硬貨","ゴールド","エリス","円","ドル","G",...(w.rpg?.wallet||[]).map(x=>str(x.currency))];
 return [...new Set(values.filter(Boolean))].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[\\^$.*+?()[\]{}|]/g,"\\$&")).join("|");
}
function localAssetSections(body,labels){
 const out=[],re=new RegExp("(?:^|[\\n。！？、,：:「『]|そして|さらに|また|現在の|現在|あなたの|主人公の|、\\s*)\\s*(?:"+labels+")\\s*(?:は|が|：|:)\\s*([^\\n。！？!?」』]{1,500})","gm");
 // A statement can also follow a clause ending in 、; only exact labels qualify.
 for(const m of body.matchAll(re)){if(/[?？]/.test(body[m.index+m[0].length]||""))continue;const section=m[1].split(/(?:[、,／/]\s*)(?:全所持金|所持金|現在の残高|残高|全所持品|所持品|持ち物|現在の装備|装備品|装備)\s*(?:は|が|[:：])/)[0].trim();out.push(section);}
 return out;
}
function localAssetTail(s){
 // The only permitted endings are explicit current-state assertions.
 return s.replace(/(?:となっている|である|になっている|だけとなっている|でございます|です|だね|だよ|だ|となる|あります|がある|を所持している|を持っている|を装備している|を装備中|を装備している状態|が揃っている|のみ|だけ)\s*$/,"").trim();
}
// For an explicit current balance in ordinary Japanese narration, accept a
// confirmation ending, not prices, estimates, future income or quoted offers.
function localWalletTail(raw){
 const s=raw.trim();
 const assertion=/(?:である|となっている|になっている|残っている)(?:ことを|と)(?:再)?確認(?:した|している|し終えた)$/;
 if(assertion.test(s))return s.replace(assertion,"").trim();
 // A neutral continuation after a confirmed total, e.g. planning the next action.
 const continued=/(?:である|となっている|になっている|残っている)(?:ことを|と)(?:再)?確認(?:しつつ|しながら|し)[、,]\s*(?:次の(?:行動|予定|冒険|目的|展開)(?:に思いを馳せている|を考えている|について考えている|を検討している|を考えた|を考える|を考えたのだった)|今後の(?:行動|予定|冒険|計画)(?:を考えている|を考えた|を検討している))$/;
 if(continued.test(s))return s.replace(continued,"").trim();
 return localAssetTail(s);
}
function localWalletStatement(body,w){
 const cur=localAssetCurrency(w),num="([0-9]+(?:,[0-9]{3})*)",pattern=new RegExp("^(?:("+cur+")\\s*(?:が|は|:|：)?\\s*"+num+"\\s*(?:枚|個)?|"+num+"\\s*(?:枚|個)\\s*の\\s*("+cur+")|"+num+"\\s*("+cur+")(?:\\s*枚)?)","i");
 const found=[];
 for(const raw of localAssetSections(body,"全所持金|所持金|現在の残高|残高")){
  let remaining=localWalletTail(raw),rows=[],seen=new Set();
  if(/^(?:なし|無一文|0)$/.test(remaining)){found.push([]);continue;}
  for(let i=0;i<20;i++){
   const m=remaining.match(pattern);if(!m)break;
   const currency=m[1]||m[4]||m[6],amount=Number((m[2]||m[3]||m[5]).replace(/,/g,"")),key=rpgKey(currency);
   if(rpgNum(amount,0)===null||seen.has(key)){rows=[];break;}
   rows.push({currency,amount});seen.add(key);remaining=remaining.slice(m[0].length).trim();
   if(!remaining)break;
   const separator=remaining.match(/^(?:と|および|及び|、|,|／|\/|・|\+|\s+)\s*/);
   if(!separator){rows=[];break;}remaining=remaining.slice(separator[0].length);
  }
  if(rows.length&&!remaining)found.push(rows);
 }
 if(!found.length)return null;
 const signature=rows=>JSON.stringify(rows.map(r=>[rpgKey(r.currency),r.amount]).sort());
 return found.every(x=>signature(x)===signature(found[0]))?found[0]:null;
}
// Detect a discrepancy after a generated turn without silently rewriting assets.
function localWalletMismatch(w,body){
 const reported=localWalletStatement(str(body).normalize("NFKC"),w);
 if(reported===null)return false;
 const current=cleanRpg(w.rpg,w.scene).wallet;
 if(current===null)return true;
 if(!reported.length)return current.length>0;
 const amounts=new Map(current.map(x=>[rpgKey(x.currency),x.amount]));
 return reported.some(x=>amounts.get(rpgKey(x.currency))!==x.amount);
}
function localItemStatement(body){
 const found=[];
 for(const raw of localAssetSections(body,"全所持品|所持品|持ち物")){
  const s=localAssetTail(raw);
  if(/^(?:なし|空|0)$/.test(s)){found.push([]);continue;}
  const rows=[],seen=new Set();
  for(const seg of s.split(/[、,／/・；;]/)){
   const m=seg.trim().match(/^([^×xX＊*：:()（）0-9]{1,80}?)\s*(?:×|[xX]|[＊*]|[:：])\s*([0-9]+)\s*(?:個|本|枚|つ|着|点)?$/);
   const name=m?.[1]?.trim(),qty=m?Number(m[2]):null,key=rpgKey(name);
   if(!m||!name||rpgNum(qty,0)===null||seen.has(key)||/[「」『』]|(?:不明|不確定|予定|欲しい|必要|など)/.test(name)){rows.length=0;break;}
   rows.push({name,qty});seen.add(key);
  }
  if(rows.length)found.push(rows);
 }
 if(!found.length)return null;
 const sig=rows=>JSON.stringify(rows.map(x=>[rpgKey(x.name),x.qty]).sort());
 return found.every(x=>sig(x)===sig(found[0]))?found[0]:null;
}
function localEquipmentStatement(body){
 const found=[];
 for(const raw of localAssetSections(body,"現在の装備|装備品|装備")){
  const s=localAssetTail(raw);if(/^(?:なし|未装備)$/.test(s)){found.push([]);continue;}
  const rows=[],seen=new Set();
  for(const seg of s.split(/[、,／/・；;]/)){
   const m=seg.trim().match(/^([^：:]{1,25})\s*[:：]\s*([^：:]{1,80})$/),slot=m?.[1]?.trim(),item=m?.[2]?.trim();
   if(!m||!slot||!item||seen.has(rpgKey(slot))||/[「」『』?？]|(?:不明|未確定|予定|候補|おすすめ|など)/.test(slot+item)){rows.length=0;break;}
   rows.push({slot,item:/^(?:なし|未装備|外した)$/.test(item)?"":item});seen.add(rpgKey(slot));
  }
  if(rows.length)found.push(rows);
 }
 if(!found.length)return null;
 const sig=rows=>JSON.stringify(rows.map(x=>[rpgKey(x.slot),rpgKey(x.item)]).sort());
 return found.every(x=>sig(x)===sig(found[0]))?found[0]:null;
}
function localAssetProposal(w){
 const rpg=cleanRpg(w.rpg,w.scene),parts=storyParts(str(w.history)).filter(p=>p.action!==undefined),latest=parts.at(-1),changes=[];
 if(!latest||str(latest.action).startsWith("店舗取引（確定）："))return {rpg,changes};
 const body=str(latest.story).normalize("NFKC");
 // Only the latest completed turn. No replay of past changes or speculative transactions.
 const wallet=localWalletStatement(body,w),manualCurrent=rpg.gearManualAt===countTurns(w.history),items=manualCurrent?null:localItemStatement(body),equipment=manualCurrent?null:localEquipmentStatement(body);
 if(wallet!==null){
  const map=new Map((rpg.wallet||[]).map(x=>[rpgKey(x.currency),{...x}]));
  const before=rpg.wallet;
  if(!wallet.length)map.clear();
  for(const x of wallet){const key=rpgKey(x.currency),prior=map.get(key);map.set(key,{currency:prior?.currency||x.currency,amount:x.amount});}
  const after=[...map.values()];
  if(after.length<=20&&JSON.stringify(before)!==JSON.stringify(after)){rpg.wallet=after;changes.push({label:"所持金",before:localAssetDisplay("wallet",before),after:localAssetDisplay("wallet",after)});}
 }
 // Explicit quantities are absolute, not deltas. Unlisted holdings remain unchanged.
 const priorItems=rpg.items,priorEquip=rpg.equipment;
 let nextItems=priorItems,nextEquip=priorEquip;
 if(items!==null){
  const map=new Map((priorItems||[]).map(x=>[rpgKey(x.name),{...x}]));
  if(!items.length)map.clear();
  for(const x of items){const matched=gearFindItem([...map.values()],x.name),k=rpgKey(matched?.name||x.name),old=map.get(k);if(x.qty===0)map.delete(k);else map.set(k,{name:old?.name||x.name,qty:x.qty,kind:old?.kind||"",detail:old?.detail||"",bonus:gearBonuses(old?.bonus)});}
  if(map.size<=100)nextItems=[...map.values()];
 }
 if(equipment!==null){
  const map=new Map((priorEquip||[]).map(x=>[rpgKey(x.slot),{...x}]));
  if(!equipment.length)map.clear();
  for(const x of equipment){const slot=gearResolveSlot(gearSlots(rpg.gearSlots,[...map.values()]),x.slot),k=rpgKey(slot);if(!x.item)map.delete(k);else map.set(k,{slot:map.get(k)?.slot||slot,item:gearFindItem(nextItems,x.item)?.name||x.item});}
  if(map.size<=30)nextEquip=[...map.values()];
 }
 // Never correct the bag or gear into a contradictory state.
 const counts=new Map();
 for(const x of nextEquip||[]){const k=rpgKey(x.item);counts.set(k,(counts.get(k)||0)+1);}
 const consistent=counts.size===0||nextItems!==null&&gearConsistent(nextItems,nextEquip);
 if(consistent){
  for(const [key,label,before,after] of [["items","所持品",priorItems,nextItems],["equipment","装備",priorEquip,nextEquip]])if(JSON.stringify(before)!==JSON.stringify(after)){rpg[key]=after;changes.push({label,before:localAssetDisplay(key,before),after:localAssetDisplay(key,after)});}
 }
 rpg.gearSlots=gearSlots(rpg.gearSlots,rpg.equipment);
 return {rpg,changes};
}
function localAssetDisplay(key,rows){
 if(rows===null)return "未確認";if(!rows.length)return "なし";
 return rows.map(x=>key==="wallet"?x.amount+" "+x.currency:key==="items"?x.name+" × "+x.qty:x.slot+"："+x.item).join("、");
}
function localSyncAssetSummary(w){
 const state=cleanRpg(w.rpg,w.scene),keys=[["wallet","所持金"],["items","所持品"],["equipment","装備"]];
 const lines=keys.filter(([key])=>state[key]!==null).map(([key,label])=>label+"："+localAssetDisplay(key,state[key]));
 const labels=keys.filter(([key])=>state[key]!==null).map(([,label])=>label);
 const player=str(w.info.player).split("\n").filter(l=>!labels.some(label=>l.trim().startsWith(label+"：")||l.trim().startsWith(label+":")));
 w.info.player=[...player.filter(Boolean),...lines].join("\n");
 if(lines.length===3)w.scene.inventory=lines.join("／").slice(0,1300);
 else if(lines.length)w.scene.inventory=[...lines,"従来の記録："+str(w.scene.inventory)].join("／").slice(0,1300);
}
async function refreshLocalAssets(){
 const w=current();if(!w||busy||storageBlocked)return;
 const {rpg,changes}=localAssetProposal(w);
 if(!changes.length){status("情報を照合しました。明確な更新候補がないため現在の記録を維持しました。（AI通信なし）");return;}
 const preview=changes.map(c=>c.label+"\n"+c.before+"\n→ "+c.after).join("\n\n");
 if(!confirm("最新の物語から以下の記録を更新します。正しい内容か確認してください。\n\n"+preview+"\n\n未記載の品物・通貨は保持します。AI通信なし。"))return;
 const next=clone(w);next.rpg=rpg;localSyncAssetSummary(next);next.draft=$("action").value;
 next.revisionNote=("端末でユーザーが所持品・装備・所持金の照合結果を確認して更新。現在のrpg確定値を過去の物語より優先する。 "+ str(next.revisionNote)).slice(0,1600);
 if(await replaceCurrent(w,next)){syncGame(next);status("所持品・装備・所持金の記録を更新しました！（AI通信なし）");}
}

