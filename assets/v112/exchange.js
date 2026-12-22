
// Fictional, per-story currency exchanges. Only confirmed directional rates.
const EXCHANGE_QUERY="現在地で実際に利用できる換金・買取・両替サービスがあるか確認する。所持品の1個あたりの買取価格と、手数料込みの支払通貨・受取通貨の両方向の両替レートを、可能な範囲で明示して。換金・両替はまだ行わない。";
function exchangeKey(r){return [r.place,r.from,r.to].map(extraKey).join("|");}
function cleanExchangeRates(raw,limit=Infinity){
 const map=new Map();for(const x of (Array.isArray(raw)?raw:[]).slice(-100)){
  const place=trimField(x?.place,100),from=trimField(x?.from,40),to=trimField(x?.to,40),give=rpgNum(x?.give,1),receive=rpgNum(x?.receive,1),turn=rpgNum(x?.turn,1,limit);
  if(!place||!from||!to||extraKey(from)===extraKey(to)||give===null||receive===null||turn===null)continue;
  const rate={place,from,to,give,receive,turn},k=exchangeKey(rate),old=map.get(k);
  if(!old||old.turn<=turn)map.set(k,rate);
 }
 return [...map.values()].slice(-80);
}
function exchangeServiceName(place){
 const tail=str(place).replace(/[（(][^）)]*[）)]/g,"").split(/[・／/＞>]/).at(-1).trim().replace(/(?:の店内|の内部|の中|店内|の受付|受付|の窓口|窓口|内)$/,"");
 return /(?:両替所|換金所|銀行|ギルド|商会|商館|市場|売店|商店|屋|店|ショップ|ストア)$/.test(tail)?tail:"";
}
function exchangeCurrencyPattern(w,extra=[]){
 const values=["白金貨","金貨","銀貨","銅貨","ゴールド","エリス","円","ドル","G",...(w.rpg?.wallet||[]).map(x=>str(x.currency)),...extra];
 return [...new Set(values.filter(x=>x&&x.length<=40))].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[\\^$.*+?()[\]{}|]/g,"\\$&")).join("|");
}
function exchangeMoney(text,w,extra=[]){
 const cur=exchangeCurrencyPattern(w,extra),num="([0-9]+(?:,[0-9]{3})*)";
 const m=str(text).normalize("NFKC").trim().match(new RegExp("^(?:("+cur+")\\s*"+num+"\\s*(?:枚)?|"+num+"\\s*("+cur+")(?:\\s*枚)?)$","i"));
 if(!m)return null;const amount=Number((m[2]||m[3]).replace(/,/g,""));
 return rpgNum(amount,1)===null?null:{currency:m[1]||m[4],amount};
}
function exchangeCurrentService(w,body){
 return !!exchangeServiceName(w.scene?.place)&&/(?:両替|交換|換金|買取|買い取|買い取り)/.test(body)&&!/(?:閉店中|未開店|(?:両替|交換)(?:は|が)?(?:不可|できない|できません|していない)|換金(?:は|が)?(?:不可|できない|できません)|買取(?:は|が)?(?:不可|できない|できません)|手数料(?:は|が)?別途)/.test(body);
}
function exchangeRateQuotes(body,w,extra=[]){
 const place=trimField(w.scene?.place,100),text=str(body).normalize("NFKC");
 if(!place||!exchangeCurrentService(w,text))return [];
 const out=new Map(),conflicts=new Set();
 const remember=(a,b)=>{
  if(!a||!b||extraKey(a.currency)===extraKey(b.currency))return;
  const row={place,from:a.currency,to:b.currency,give:a.amount,receive:b.amount},k=exchangeKey(row),prior=out.get(k);
  if(prior&&(prior.give!==row.give||prior.receive!==row.receive))conflicts.add(k);else out.set(k,row);
 };
 // A displayed rate must be explicitly directional. No automatic inverse or implied fee.
 for(const m of text.matchAll(/(?:両替レート|両替条件)\s*[:：]\s*([^。\n「」『』；;!?、]{1,100})/g)){
  const source=m[1].trim();
  if(/(?:未確認|不明|予定|仮|見込み|できない|不可|手数料別|別途|追加手数料|条件付き|他店|遠方|噂)/.test(source))continue;
  const sides=source.split(/\s*(?:→|->)\s*/);if(sides.length!==2)continue;
  remember(exchangeMoney(sides[0],w,extra),exchangeMoney(sides[1],w,extra));
 }
 const unit=exchangeMoneyUnit(w,extra);
 const pair=new RegExp("("+unit+")\\s*(?:を|は|から)\\s*("+unit+")\\s*(?:に|へ)(?=[、,。\\s]|$|両替|交換|手数料|で|でき|なり)","g");
 for(const speech of exchangeSpeeches(text,w)){
  for(const sentence of speech.split(/[。！？\n]/)){
   // A shared verb may apply to two explicitly stated directions.
   if(!/(?:両替|交換)(?:は|が|を|も|で|できます|できますわ|できる|可能|いたします|します|しております|となります)/.test(sentence)&&!/(?:両替|交換)[^。]{0,12}(?:できます|できる|可能です|可能だ|いたします|します)/.test(sentence))continue;
   if(!/(?:両替|交換)(?:できます|できる|可能です|可能だ|いたします|します|しております)|(?:両替|交換)[^。]{0,12}(?:できます|できる|可能です|可能だ|いたします|します)/.test(sentence))continue;
   if(/手数料/.test(sentence)&&!/手数料(?:は|が)?(?:なし|無し|無料|不要|込み)/.test(sentence))continue;
   for(const m of sentence.matchAll(pair))remember(exchangeMoney(m[1],w,extra),exchangeMoney(m[2],w,extra));
  }
 }
 return [...out.entries()].filter(([k])=>!conflicts.has(k)).map(([,r])=>r);
}
function exchangeMoneyUnit(w,extra=[]){
 const c=exchangeCurrencyPattern(w,extra),n="[0-9]+(?:,[0-9]{3})*";
 return "(?:(?:"+c+")\\s*"+n+"\\s*(?:枚)?|"+n+"\\s*(?:"+c+")(?:\\s*枚)?)";
}
function exchangeSpeeches(text,w){
 const speeches=[];
 for(const q of text.matchAll(/[「『]([^」』]{1,1600})[」』]/g)){
  const speech=q[1],prefix=text.slice(Math.max(0,q.index-90),q.index).trim().replace(/[。！]+$/,"").split(/[。！？「」『』\n]/).at(-1);
  const role=/(?:受付係|受付嬢|店主|店員|窓口係|銀行員|商人|係員)/.test(prefix)||(w.info?.npcs||[]).some(n=>str(n.name)&&prefix.includes(n.name)&&/(?:受付|店主|店員|窓口|銀行員|商人|係員)/.test(str(n.role)));
  const local=/(?:当|この|こちらの|うちの)(?:ギルド|銀行|店|両替所|換金所|商会|店舗)(?:で|の|は)/.test(speech);
  // Named NPC speech can be identified by their explicit statement of local service.
  if(!role&&!local)continue;
  if(/(?:に向か|に聞|に尋ね|に質問|に告げ|に話しかけ|に対して)/.test(prefix)||/(?:あなた|主人公)(?:は|が)[^。]{0,60}$/.test(prefix))continue;
  if(/他(?:の|店)|別の(?:店|場所)|遠方|もし|仮に|だったら|手数料別|別途|かもしれ|噂|以前|昔|予定|見込み|できない|できません|不可|ではない|ですか|ますか|でしょうか|[？?]/.test(speech))continue;
  speeches.push(speech);
 }
 return speeches;
}
function buybackQuotes(body,w){
 const text=str(body).normalize("NFKC"),items=w.rpg?.items||[],out=new Map(),conflicts=new Set();
 if(!exchangeCurrentService(w,text))return [];
 const remember=(name,money,unit="")=>{
  name=str(name).trim();
  if(!name||name.length>80||!money||/[「」『』！？?（）()：:]/.test(name)||/あなた|私の|所持金|価格|レート|手数料|全部|合計|一式全部|もし|など|くらい|程度/.test(name))return;
  const item=items.find(i=>extraKey(i.name)===extraKey(name));
  const key=extraKey(item?.name||name),offer={name:item?.name||name,currency:money.currency,buyback:money.amount,price:null,stock:null,kind:item?.kind||"",detail:item?.detail||(unit?"買取単位："+unit:"")},old=out.get(key);
  if(old&&(old.buyback!==offer.buyback||extraKey(old.currency)!==extraKey(offer.currency)))conflicts.add(key);else out.set(key,offer);
 };
 for(const m of text.matchAll(/(?:買取価格|換金価格)\s*[:：]\s*([^。\n「」『』；;!?、]{1,110})/g)){
  const sides=m[1].trim().split(/\s*(?:→|->)\s*/);if(sides.length!==2)continue;
  const left=sides[0].match(/^(.{1,80}?)\s*(?:×|x|X)\s*1\s*(?:個|本|枚|点|つ)?$/);if(!left)continue;
  remember(left[1],exchangeMoney(sides[1],w));
 }
 const unit=exchangeMoneyUnit(w);
 const price=new RegExp("(?:^|[、,]|(?:買取|換金)価格(?:について)?は[、,]?\\s*)([^、,。\\n]{1,80}?)(?:なら|は|が)\\s*(?:1|一)(体|頭|個|本|枚|点|つ|匹|袋|組|セット)(?:につき|あたり|当たり|で)\\s*("+unit+")(?=\\s*(?:[、,。]|$|と(?:なります|なりますわ|なって)|です|になります|で(?:す|ござい)))","g");
 for(const speech of exchangeSpeeches(text,w)){
  for(const sentence of speech.split(/[。！？\n]/)){
   if(!/(?:買取|換金|買い取|買い取り)/.test(sentence)||/合計|セット価格|値引|割引|相場|くらい|程度|前後|最低|最大/.test(sentence))continue;
   for(const m of sentence.matchAll(price)){
    const name=m[1].replace(/^(?:買取|換金)価格(?:について)?は\s*/,"").trim();
    // A creature's material quote is a per-creature lot, not a price for arbitrary parts.
    if(/^(?:体|頭|匹)$/.test(m[2])&&!/の素材$/.test(name))continue;
    remember(name,exchangeMoney(m[3],w),"1"+m[2]+(/^(?:体|頭|匹)$/.test(m[2])?"分":""));
   }
  }
 }
 return [...out.entries()].filter(([k])=>!conflicts.has(k)).map(([,o])=>o);
}
function applyExchangeQuotes(extras,w,result,turn,onlyMissing=false){
 const body=str(result?.story),place=trimField(w.scene?.place,100);
 if(!exchangeCurrentService(w,body))return 0;
 const proofRows=(Array.isArray(result?.exchangeRateUpdates)?result.exchangeRateUpdates:[]).slice(0,12);
 const extra=proofRows.flatMap(r=>[str(r?.from),str(r?.to)]).filter(c=>c&&c.length<=40);
 const rates=exchangeRateQuotes(body,w,extra),map=new Map(cleanExchangeRates(extras.rates).map(r=>[exchangeKey(r),r]));let count=0;
 for(const x of rates){const k=exchangeKey(x),prior=map.get(k);if(prior&&(onlyMissing||prior.give===x.give&&prior.receive===x.receive))continue;map.set(k,{...x,turn});count++;}
 extras.rates=[...map.values()].slice(-80);
 const offers=buybackQuotes(body,w),shops=extras.shops.filter(s=>extraKey(s.place)===extraKey(place));
 if(offers.length&&shops.length<=1){
  const shop=shops[0]||{name:exchangeServiceName(place),place,turn,items:[]};
  for(const o of offers){const prior=shop.items.find(i=>extraKey(i.name)===extraKey(o.name));
   if(prior){if(extraKey(prior.currency)!==extraKey(o.currency)||prior.buyback===o.buyback||onlyMissing&&prior.buyback!==null)continue;prior.buyback=o.buyback;prior.turn=Math.max(turn,prior.turn);count++;}
   else if(shop.items.length<60){shop.items.push({...o,turn});count++;}
  }
  if(shop.items.length&&!extras.shops.includes(shop))extras.shops.push(shop);
  if(shop.items.length)shop.turn=Math.max(shop.turn,turn);
 }
 return count;
}
function computeCurrencyExchange(w,key,batches){
 const rpg=cleanRpg(w.rpg,w.scene),rate=cleanExchangeRates(w.extras?.rates).find(r=>exchangeKey(r)===key);
 if(!rate||extraKey(rate.place)!==extraKey(w.scene?.place))throw Error("現在地で確認した両替レートだけ利用できます。");
 if(rpg.wallet===null)throw Error("所持金を先に確認してください。");
 if(rpgNum(batches,1,99)===null)throw Error("1～99口の整数を指定してください。");
 const give=rate.give*batches,receive=rate.receive*batches;
 if(rpgNum(give,1)===null||rpgNum(receive,1)===null)throw Error("取引額が大きすぎます。");
 const from=rpg.wallet.find(x=>extraKey(x.currency)===extraKey(rate.from)),to=rpg.wallet.find(x=>extraKey(x.currency)===extraKey(rate.to));
 if(!from||from.amount<give)throw Error("両替する通貨が不足しています。");
 if((to?.amount||0)+receive>RPG_MAX||!to&&rpg.wallet.length>=20)throw Error("受取通貨の上限です。");
 from.amount-=give;if(to)to.amount+=receive;else rpg.wallet.push({currency:rate.to,amount:receive});
 return {rpg,rate,give,receive};
}
async function executeCurrencyExchange(key){
 const w=current();if(!w||busy||storageBlocked)return;
 const answer=prompt("両替する口数（1～99）","1");if(answer===null)return;
 if(!/^\d{1,2}$/.test(answer.trim())){status("1～99の整数を入力してください。");return;}
 try{
  const {rpg,rate,give,receive}=computeCurrencyExchange(w,key,Number(answer)),desc=give+" "+rate.from+" → "+receive+" "+rate.to;
  if(!confirm(rate.place+"で "+desc+" に両替しますか？"))return;
  const next=clone(w),action=SHOP_ACTION+"両替："+desc,story=rate.place+"で"+give+" "+rate.from+"を"+receive+" "+rate.to+"に両替した。";
  const safe=s=>s.replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
  next.rpg=rpg;next.history+="\n\n【あなた】\n"+safe(action)+"\n\n【物語】\n"+safe(story);localSyncAssetSummary(next);
  next.undo=[...w.undo,{...snapshot(w),historyLength:w.history.length,action,setting:w.setting}].slice(-UNDO_LIMIT);next.choices=[];next.draft=$("action").value;next.lastActive=Date.now();
  if(!await replaceCurrent(w,next))throw Error("保存に失敗したため両替は成立していません。");
  syncGame(next);status("両替完了！ "+desc+"（AI通信なし）");
 }catch(e){status(e.message||"両替できませんでした。");}
}
async function recoverExchangeQuotes(){
 const w=current();if(!w||busy||storageBlocked)return;
 const parts=storyParts(w.history).filter(p=>p.action!==undefined),latest=parts.at(-1);
 if(!latest||str(latest.action).startsWith(SHOP_ACTION)){status("直近の会話に確認済みのレート・買取価格がありません。");return;}
 const next=clone(w),extras=cleanExtras(w.extras);
 const count=applyExchangeQuotes(extras,w,{story:latest.story},parts.length,true);
 if(!count){status("直近の物語に明確な換金・両替情報がありません。（AI通信なし）");return;}
 const rates=extras.rates.filter(r=>extraKey(r.place)===extraKey(w.scene?.place)).map(r=>r.give+" "+r.from+" → "+r.receive+" "+r.to);
 const offers=extras.shops.filter(s=>extraKey(s.place)===extraKey(w.scene?.place)).flatMap(s=>s.items.filter(i=>i.buyback!==null).map(i=>i.name+"："+i.buyback+" "+i.currency));
 if(!confirm("会話から確認済みの換金・両替情報を登録しますか？\n"+[...rates,...offers].join("\n")))return;
 next.extras=cleanExtras(extras);next.draft=$("action").value;
 if(await replaceCurrent(w,next)){renderExchange(next);renderShops(next);status("情報 "+count+"件を復元しました。（AI通信なし）");}
}
function renderExchange(w){
 const host=$("exchangeList");if(!host)return;host.replaceChildren();const state=cleanRpg(w.rpg,w.scene),extras=cleanExtras(w.extras),here=extraKey(w.scene?.place);
 host.append(rpgText("p","現在地："+(w.scene?.place||"未確定"),"small"));
 const wallet=rpgSection(host,"所持金");if(state.wallet===null)rpgEmpty(wallet,"未確認");else if(!state.wallet.length)rpgEmpty(wallet,"通貨なし");else for(const row of state.wallet)wallet.append(rpgText("p",row.amount.toLocaleString("ja-JP")+" "+row.currency,"rpg-money"));
 const cash=rpgSection(host,"素材・アイテム換金");
 if(state.items===null)rpgEmpty(cash,"所持品を先に確認してください。");else if(!state.items.length)rpgEmpty(cash,"所持品なし");
 for(const item of state.items||[]){
  const row=document.createElement("div");row.className="rpg-item";const equipped=(state.equipment||[]).filter(e=>extraKey(e.item)===extraKey(item.name)).length;
  row.append(rpgText("strong",item.name+" × "+item.qty),rpgText("p",state.equipment===null?"装備未確認":"売却可能："+Math.max(0,item.qty-equipped),"small"));
  const matches=extras.shops.filter(s=>extraKey(s.place)===here).flatMap(s=>s.items.filter(i=>extraKey(i.name)===extraKey(item.name)&&i.buyback!==null).map(i=>({s,i})));
  if(!matches.length)row.append(rpgText("p","現在地の買取価格：未確認","small"));
  for(const {s,i} of matches){const button=makeButton("換金 · "+i.buyback+" "+i.currency+" / 個","secondary",()=>executeShopTrade(extraShopKey(s.name,s.place),i.name,"sell"));button.disabled=busy||storageBlocked||state.wallet===null||state.equipment===null||item.qty<=equipped;row.append(rpgText("p",s.name,"small"),button);}
  cash.append(row);
 }
 const unowned=extras.shops.filter(s=>extraKey(s.place)===here).flatMap(s=>s.items.filter(i=>i.buyback!==null&&!(state.items||[]).some(x=>extraKey(x.name)===extraKey(i.name))));
 if(unowned.length){const section=rpgSection(host,"確認済み買取価格（所持品未登録）");for(const i of unowned){section.append(rpgText("p",i.name+"："+i.buyback+" "+i.currency+(i.detail?"（"+i.detail+"）":""),"small"));}section.append(rpgText("p","所持品に登録されるまで換金できません。","small"));}
 const fx=rpgSection(host,"通貨両替"),rates=extras.rates.filter(r=>extraKey(r.place)===here);
 if(!rates.length)rpgEmpty(fx,"現在地で確認済みの両替レートはありません。");
 for(const rate of rates){const row=document.createElement("div");row.className="rpg-item";row.append(rpgText("strong",rate.give+" "+rate.from+" → "+rate.receive+" "+rate.to));const button=makeButton("両替する","secondary",()=>executeCurrencyExchange(exchangeKey(rate)));button.disabled=busy||storageBlocked||state.wallet===null||!(state.wallet||[]).some(x=>extraKey(x.currency)===extraKey(rate.from)&&x.amount>=rate.give);row.append(button);fx.append(row);}
 const recover=makeButton("買取価格・両替情報を更新（AI通信なし）","secondary",recoverExchangeQuotes);recover.disabled=busy||storageBlocked;host.append(recover);
 host.append(rpgButton("新しい買取価格・両替レートを聞く（AI通信あり）",EXCHANGE_QUERY));
}
