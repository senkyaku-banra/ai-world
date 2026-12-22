// Per-work NPC memories and verified shop catalog. No independent AI requests.
const MEMORY_KINDS=["思い出","約束","秘密","対立","交流","その他"];
const SHOP_ACTION="店舗取引（確定）：";
function extraKey(s){return npcKey(str(s));}
function extraShopKey(name,place){return extraKey(place)+"|"+extraKey(name);}
function cleanExtras(raw,turnLimit=Infinity){
 const memories=[],seen=new Set();
 for(const row of (Array.isArray(raw?.memories)?raw.memories:[]).slice(-600)){
  const name=trimField(row?.name,100),summary=trimField(row?.summary,220),kind=MEMORY_KINDS.includes(row?.kind)?row.kind:"その他",turn=rpgNum(row?.turn,0,turnLimit);
  const k=extraKey(name)+"|"+extraKey(summary);if(!name||!summary||turn===null||seen.has(k))continue;seen.add(k);memories.push({name,summary,kind,turn});
 }
 const shops=[],shopSeen=new Set();for(const row of (Array.isArray(raw?.shops)?raw.shops:[]).slice(-30)){
  const name=trimField(row?.name,100),place=trimField(row?.place,100),key=extraShopKey(name,place),turn=rpgNum(row?.turn,0,turnLimit);if(!name||!place||turn===null||shopSeen.has(key))continue;shopSeen.add(key);
  const items=[],itemSeen=new Set();for(const x of (Array.isArray(row.items)?row.items:[]).slice(0,60)){
   const name=trimField(x?.name,100),currency=trimField(x?.currency,40),price=rpgNum(x?.price,0),buyback=rpgNum(x?.buyback,0),stock=rpgNum(x?.stock,0),itemTurn=rpgNum(x?.turn,0,turnLimit);
   const k=extraKey(name);if(!name||!currency||(price===null&&buyback===null)||itemTurn===null||itemSeen.has(k))continue;itemSeen.add(k);items.push({name,currency,price,buyback,stock,kind:trimField(x.kind,40),detail:trimField(x.detail,150),turn:itemTurn});
  }shops.push({name,place,turn,items});
 }
 return {memories,shops};
}
function extraContext(w,action){
 const x=cleanExtras(w.extras),active=str(action)+" "+str(w.history).slice(-1400),groups=new Map();
 for(const m of x.memories){const k=extraKey(m.name);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(m);}
 const memories=[...groups.values()].flatMap(list=>{
  const important=list.filter(m=>m.kind==="約束"||m.kind==="秘密").slice(-3),recent=list.slice(-3);
  return [...new Set([...important,...recent,...(active.includes(list[0].name)?list.slice(-8):[])])];
 }).filter(m=>(w.info?.npcs||[]).some(n=>extraKey(n.name)===extraKey(m.name))).slice(-45);
 return {memories,shops:x.shops.filter(s=>extraKey(s.place)===extraKey(w.scene?.place)).slice(-4)};
}
function applyExtras(base,next,result){
 const x=cleanExtras(base.extras),turn=countTurns(base.history)+1,body=str(result?.story),npcs=next.info?.npcs||[];
 for(const row of (Array.isArray(result?.npcMemoryUpdates)?result.npcMemoryUpdates:[]).slice(0,12)){
  if(!row)continue;const n=resolveDialogueNpc(npcs,str(row.name)),summary=trimField(row.summary,220),e=trimField(row.evidence,500);
  if(!n||n.socialOnly||!summary||!e||!body.includes(e)||e.length<3)continue;
  const names=planAliasNames(n.name).filter(a=>resolveDialogueNpc(npcs,a)===n);
  if(!names.some(a=>extraKey(e).includes(extraKey(a))&&namedExchangeInStory(body,a)))continue;
  if(x.memories.some(m=>extraKey(m.name)===extraKey(n.name)&&extraKey(m.summary)===extraKey(summary)))continue;
  x.memories.push({name:n.name,summary,kind:MEMORY_KINDS.includes(row.kind)?row.kind:"その他",turn});
 }
 // Retain recent entries and important promises/secrets within each character's budget.
 const group=new Map();for(const m of x.memories){const k=extraKey(m.name);if(!group.has(k))group.set(k,[]);group.get(k).push(m);}
 x.memories=[...group.values()].flatMap(list=>{const important=list.filter(m=>["約束","秘密"].includes(m.kind)).slice(-8);return [...new Set([...important,...list.slice(-12)])].sort((a,b)=>a.turn-b.turn).slice(-20);}).sort((a,b)=>a.turn-b.turn).slice(-600);
 const location=trimField(next.scene?.place,100);
 for(const row of (Array.isArray(result?.shopUpdates)?result.shopUpdates:[]).slice(0,4)){
  const name=trimField(row?.name,100),place=trimField(row?.place,100),e=trimField(row?.evidence,500);
  if(!name||!place||extraKey(place)!==extraKey(location)||!e||!body.includes(e)||!extraKey(e).includes(extraKey(name)))continue;
  if(/噂|回想|遠方|看板だけ|閉店中|未開店/.test(e))continue;
  let shop=x.shops.find(s=>extraShopKey(s.name,s.place)===extraShopKey(name,place));
  if(!shop){shop={name,place,turn,items:[]};x.shops.push(shop);}shop.turn=turn;
  for(const r of (Array.isArray(row.items)?row.items:[]).slice(0,30)){
   const item=trimField(r?.name,100),currency=trimField(r?.currency,40),proof=trimField(r?.evidence,500);
   if(!item||!currency||!proof||!body.includes(proof)||!extraKey(proof).includes(extraKey(item))||!extraKey(proof).includes(extraKey(currency)))continue;
   const numeric=proof.normalize("NFKC").replace(/,/g,"").match(/\d+/g)||[];
   const validPrice=n=>rpgNum(n,0)!==null&&numeric.includes(String(n));
   const price=validPrice(r.price)?r.price:null,buyback=validPrice(r.buyback)&&/買取|買い取|買い取り|売却|下取/.test(proof)?r.buyback:null;
   if(price===null&&buyback===null)continue;
   const prior=shop.items.find(i=>extraKey(i.name)===extraKey(item));
   if(prior&&extraKey(prior.currency)!==extraKey(currency))continue;
   const data={name:prior?.name||item,currency:prior?.currency||currency,price:price??prior?.price??null,buyback:buyback??prior?.buyback??null,stock:rpgNum(r.stock,0)!==null&&numeric.includes(String(r.stock))&&/(?:在庫|残り|個あります|本あります)/.test(proof)?r.stock:prior?.stock??null,kind:trimField(r.kind,40)||prior?.kind||"",detail:trimField(r.detail,150)||prior?.detail||"",turn};
   if(prior)Object.assign(prior,data);else if(shop.items.length<60)shop.items.push(data);
  }
 }
 if(Array.isArray(base.rpg?.items)&&Array.isArray(next.rpg?.items)&&Array.isArray(base.rpg?.wallet)&&Array.isArray(next.rpg?.wallet)&&/購入|売却|買い取|買った|売った|支払/.test(body)){
  const qty=(rows,name)=>rows.find(i=>extraKey(i.name)===extraKey(name))?.qty||0;
  for(const shop of x.shops.filter(s=>extraKey(s.place)===extraKey(location)))for(const item of shop.items){
   if(item.turn<turn&&qty(base.rpg.items,item.name)!==qty(next.rpg.items,item.name))item.stock=null;
  }
 }
 x.shops=x.shops.slice(-30);next.extras=cleanExtras(x);
}
function appendNpcMemory(card,w,n){
 const details=document.createElement("details"),rows=cleanExtras(w.extras).memories.filter(m=>extraKey(m.name)===extraKey(n.name));details.className="rpg-section";
 details.append(rpgText("summary","個別記憶（"+rows.length+"件）"));
 if(!rows.length)rpgEmpty(details,"まだ記録がありません。今後の交流で重要な出来事が保存されます。");
 for(const m of rows.slice().reverse()){const row=document.createElement("div");row.className="rpg-item";row.append(rpgText("strong",m.kind+" · "+m.turn+"ターン"),rpgText("p",m.summary));details.append(row);}
 card.append(details);
}
function computeShopTrade(w,shopKey,itemName,direction,qty){
 const extras=cleanExtras(w.extras),shop=extras.shops.find(s=>extraShopKey(s.name,s.place)===shopKey);
 if(!shop||extraKey(shop.place)!==extraKey(w.scene?.place))throw Error("現在地にある店舗だけ取引できます。");
 const item=shop.items.find(i=>extraKey(i.name)===extraKey(itemName)),rpg=cleanRpg(w.rpg,w.scene);
 if(!item||!["buy","sell"].includes(direction)||rpgNum(qty,1,99)===null)throw Error("商品・数量を確認してください。");
 if(rpg.wallet===null||rpg.items===null)throw Error("先に持ち物・お金から所持品と残高を確認してください。");
 const price=direction==="buy"?item.price:item.buyback;
 if(price===null)throw Error("価格が未確認です。店員に確認してください。");
 const total=price*qty;if(!Number.isSafeInteger(total)||total>RPG_MAX)throw Error("取引金額が大きすぎます。");
 const balance=rpg.wallet.find(x=>extraKey(x.currency)===extraKey(item.currency)),owned=rpg.items.find(x=>extraKey(x.name)===extraKey(item.name));
 if(direction==="buy"){
  if(item.stock!==null&&item.stock<qty)throw Error("在庫が足りません。");
  if(item.stock===null&&qty>1)throw Error("在庫数が不明のため1個ずつ購入してください。");
  if((balance?.amount||0)<total)throw Error("所持金が足りません。");
  if(!owned&&rpg.items.length>=100)throw Error("所持品の登録上限です。");
  if((owned?.qty||0)+qty>RPG_MAX)throw Error("所持数の上限です。");
  if(balance)balance.amount-=total;
  if(owned)owned.qty+=qty;else rpg.items.push({name:item.name,qty,kind:item.kind,detail:item.detail});
  if(item.stock!==null)item.stock-=qty;
 }else{
  const equipped=(rpg.equipment||[]).filter(e=>extraKey(e.item)===extraKey(item.name)).length;
  if(rpg.equipment===null)throw Error("先に装備状態を確認してください。");
  if(!owned||owned.qty-equipped<qty)throw Error("未装備の所持数が足りません。");
  if(!balance&&rpg.wallet.length>=20)throw Error("通貨の登録上限です。");
  if((balance?.amount||0)+total>RPG_MAX)throw Error("所持金の上限です。");
  if(balance)balance.amount+=total;else rpg.wallet.push({currency:item.currency,amount:total});
  owned.qty-=qty;rpg.items=rpg.items.filter(x=>x.qty>0);
  if(item.stock!==null)item.stock=Math.min(RPG_MAX,item.stock+qty);
 }
 return {extras,rpg,shop,item,total,qty,direction};
}
function shopAssetLines(rpg){return {wallet:rpg.wallet.map(x=>x.amount+" "+x.currency).join("、")||"なし",bag:rpg.items.map(x=>x.name+" × "+x.qty).join("、")||"なし"};}
function isShopLocalTurn(w){return str(storyParts(w?.history||"").at(-1)?.action).startsWith(SHOP_ACTION);}
function executeShopTrade(shopKey,itemName,direction){
 const w=current();if(!w||busy||storageBlocked)return;
 const answer=prompt("数量を入力（1～99）","1");if(answer===null)return;
 if(!/^\d{1,2}$/.test(answer.trim())){status("1～99の整数を入力してください。");return;}
 try{
  const trade=computeShopTrade(w,shopKey,itemName,direction,Number(answer)),{shop,item,total,qty,rpg,extras}=trade,verb=direction==="buy"?"購入":"売却";
  if(!confirm(shop.name+"で "+item.name+" × "+qty+" を "+total+" "+item.currency+" で"+verb+"しますか？"))return;
  const next=clone(w),action=SHOP_ACTION+shop.name+"で"+item.name+" × "+qty+"を"+verb,story=shop.name+"で"+item.name+"を"+qty+"個、合計"+total+" "+item.currency+"で"+verb+"した。";
  const safe=s=>s.replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
  next.rpg=rpg;next.extras=extras;next.history+="\n\n【あなた】\n"+safe(action)+"\n\n【物語】\n"+safe(story);
  const lines=shopAssetLines(rpg);next.scene.inventory=("所持金："+lines.wallet+"／所持品："+lines.bag).slice(0,1300);
  const oldPlayer=str(next.info.player).split("\n").filter(l=>!/^(?:所持金|所持品)[：:]/.test(l)).join("\n");next.info.player=[oldPlayer,"所持金："+lines.wallet,"所持品："+lines.bag].filter(Boolean).join("\n");
  next.undo=[...w.undo,{...snapshot(w),historyLength:w.history.length,action,setting:w.setting}].slice(-UNDO_LIMIT);next.choices=[];next.draft=$("action").value;next.lastActive=Date.now();
  if(!replaceCurrent(w,next))throw Error("保存容量不足。取引は成立していません。");
  syncGame(next);renderShops(next);status(verb+"完了！ "+total+" "+item.currency+"（AI通信なし）");
 }catch(err){status(err.message||"取引できませんでした。");}
}
function renderShops(w){
 const host=$("shopList");if(!host)return;host.replaceChildren();const extras=cleanExtras(w.extras),here=extraKey(w.scene?.place);
 host.append(rpgButton("現在の店舗・商品を確認","現在地で実際に利用できる店舗と商品の名前・価格・通貨・在庫を確認する。購入や売却はしない。"));
 if(!extras.shops.length)rpgEmpty(host,"店舗で商品と価格を確認すると記録されます。");
 for(const shop of extras.shops.slice().reverse()){
  const section=rpgSection(host,shop.name+" · "+shop.place),isHere=extraKey(shop.place)===here;section.append(rpgText("p",isHere?"現在地・取引可能":"別の場所・閲覧のみ","small"));
  if(!shop.items.length)rpgEmpty(section,"まだ価格が判明していません。");
  for(const item of shop.items){const row=document.createElement("div");row.className="rpg-item";const info=document.createElement("div");info.append(rpgText("strong",item.name),rpgText("p",[item.kind,item.detail].filter(Boolean).join(" / "),"small"),rpgText("p","販売："+(item.price===null?"未確認":item.price+" "+item.currency)+" ／ 買取："+(item.buyback===null?"未確認":item.buyback+" "+item.currency)+" ／ 在庫："+(item.stock??"不明"),"small"));row.append(info);
   const buttons=document.createElement("div");buttons.className="rpg-actions";for(const [direction,label,price] of [["buy","購入",item.price],["sell","売却",item.buyback]]){const button=makeButton(label,"secondary",()=>executeShopTrade(extraShopKey(shop.name,shop.place),item.name,direction));button.disabled=busy||storageBlocked||!isHere||price===null||(direction==="buy"&&item.stock===0);buttons.append(button);}row.append(buttons);section.append(row);
  }
 }
}
