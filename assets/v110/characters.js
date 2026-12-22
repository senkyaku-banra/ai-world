function npcKey(name){
return name.normalize("NFKC").trim().toLowerCase();
}

// New registrations require a personal name actually known in the story.
// Existing records are intentionally not migrated or removed.
function isPersonalNpcName(value){
 const name=npcKey(str(value)).replace(/\s+/g,"");
 // Reject whole self-introduction clauses, not just nameless roles.
 if(/(?:名前|本名|氏名|姓名|名)(?:は|が|[:：])|^(?:私|わたし|あたし|俺|おれ|僕|ぼく|我|わし|拙者)(?:は|が|の)/.test(name))return false;
 if(!name||/[?？「」『』。！？\r\n]/.test(name)||/(?:名前|氏名|本名)(?:が|は)?(?:不明|未判明|未確認|未定|未公開|なし)|(?:仮名|匿名|名無し|未命名)[(（:：]/.test(name))return false;
 const simple=name.replace(/^(?:謎の|正体不明の|通りすがりの|近くの|見知らぬ|名無しの|無名の|名前のない|名前不明の|年老いた|若い|年配の|不明な|無口な|怪しい|美しい|背の高い|黒髪の|金髪の|白髪の|赤髪の|青髪の|一人の|二人目の|ギルドの|村の|街の|町の|酒場の|店の|受付の|宿の|城の|門の)+/,"").replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])(?:[a-z0-9]+|[一二三四五六七八九十]+号?|[甲乙丙])$/u,"").replace(/(?:さん|ちゃん|くん|君|様|殿|氏|その[一二三四五六七八九十0-9]+)$/,"");
 if(/^(?:名無し|無名|名前不明|名前未判明|未命名|不明|未確認|未判明|未公開|匿名|仮名|モブ|npc|unknown|unnamed|none|未設定|未登録|人物|誰か|相手|彼|彼女|主人公|プレイヤー|男|女|男性|女性|青年|少年|少女|老人|老女|子供|子ども|おじさん|おばさん|店員|客|客人|門番|村人|町人|街の人|住民|市民|冒険者|旅人|兵士|騎士|商人|受付嬢|受付係|受付|通行人|衛兵|店主|マスター|女将|従業員|職員|使用人|執事|メイド|侍女|給仕|男の人|女の人|魔法使い|魔術師|戦士|盗賊|山賊|傭兵|僧侶|神官|女神|神|王|王様|国王|王女|王子|領主|村長|町長|隊長|団長|ギルドマスター|医者|医師|看護師|教師|先生|学生|生徒|警官|警察官|刑事|運転手|案内人|配達員|記者|研究者|怪物|魔物|敵|仲間|友人|父|母|兄|姉|弟|妹|お父さん|お母さん)$/.test(simple))return false;
 if(/^(?:名無し|無名|名前不明|名前未判明|未命名|正体不明|謎の人物|不明な人物|モブ)(?:の.*)?$/.test(name))return false;
 if(/^(?:[a-z]|\d+|(?:npc|mob|unknown|unnamed)[_\-]?\d+)$/.test(name))return false;
 return true;
}
function filterNamedNpcUpdatesStrict(w,result,action=""){
 const existing=new Set((w.info?.npcs||[]).map(n=>npcKey(n.name)));
 const story=npcKey(str(result?.story)),prior=npcKey(str(w.history)),setting=npcKey(str(w.setting)),playerAction=npcKey(str(action));
 return (Array.isArray(result?.npcs)?result.npcs:[]).filter(raw=>{
  if(!raw||typeof raw.name!=="string")return false;
  const name=npcKey(raw.name);
  if(!isPersonalNpcName(raw.name))return false;
  if(raw.nameSource==="self"){
   const known=new Set([name,...(w.plannedNpcs||[]).map(p=>npcKey(p.name)),...existing]);
   const intros=storyQuoteSpans(str(raw.nameEvidence)).map(q=>explicitSelfIntroductionName(q.text,known)).filter(Boolean);
   if(intros.length&&!intros.some(n=>sameIntroductionIdentity(w,n,raw.name)))return false;
  }
  if(existing.has(name))return true; // retain previously recorded people and their images
  const source=raw.nameSource,evidence=npcKey(str(raw.nameEvidence));
  if(source==="appraisal"){
   if(!appraisalIntent(action)&&!/鑑定(?:が|を|結果|スキル)|解析結果|スキャン結果|ステータス(?:画面|が表示)/.test(str(result.story)))return false;
   return (Array.isArray(result.appraisals)?result.appraisals:[]).some(a=>a?.kind==="人物"&&["success","partial"].includes(a.status)&&Array.isArray(a.fields)&&a.fields.some(f=>/^(?:名前|氏名|姓名|本名|通称|名|人物名)$/.test(str(f?.label).trim())&&npcKey(str(f?.value))===name));
  }
  if(!evidence||evidence.length>600||!evidence.includes(name))return false;
  if(source==="self"||source==="introduced"){
   if(!story.includes(evidence))return false;
   // A dialogue speaker label alone is not proof that the player learned the name.
   // Accept words inside a spoken quote, or explicit narration of the revelation.
   const spoken=[...evidence.matchAll(/[「『]([^」』]+)[」』]/g)].some(m=>m[1].includes(name));
   return spoken||/(?:名乗|名前|本名|氏名|名は|名を|という名|と名づけ|と名付け|と呼ばれ|と紹介|と判明|と明か|と名告)/.test(evidence);
  }
  if(source==="known")return story.includes(name)&&(prior.includes(evidence)||setting.includes(evidence)||playerAction.includes(evidence));
  return false;
 });
}

// Local recovery of explicit introductions. Do not infer a personal name from
// an arbitrary mention, role, remote monologue, or a player speaking for an NPC.
function usableIntroductionName(value,known=new Set(),explicit=false){
 const name=trimField(value,100).replace(/(?:さん|ちゃん|くん|君|様|殿|氏)$/,""),key=npcKey(name);
 if(!name||name.length>30||!isPersonalNpcName(name)||! /^[\p{L}\p{N}ー・=＝'’\- ]+$/u.test(name))return "";
 if(/(?:です|ます|でした|だった|じゃない|ではない|という|のこと|ということ|こと|ため|みたい|じゃ|から|けど|なら|ここ|そこ|どこ|ただの|普通の|あなた|主人公|冒険者|受付嬢|魔法使い|戦士|女神|騎士|友達|仲間|名前|不明|今日|明日|今|一人|人間)$/.test(name))return "";
 // Bare "I am X" is ambiguous without a known candidate or a name-like form.
 return explicit||known.has(key)||/^[ァ-ヺー・]{2,30}$/u.test(name)||/^[A-Za-z][A-Za-z'’\- ]{1,29}$/.test(name)?name:"";
}

// Strong first-person identification, shared by the registry and dialogue renderer.
// Third-person identifications ("彼女の名前は…") and ordinary role statements do not qualify.
function explicitSelfIntroductionName(text,known=new Set()){
 const source=str(text).trim();
 const nameChars="([\\p{L}\\p{N}ー・=＝'’\\- ]{1,30}?)";
 const ending="(?:と(?:申します|いいます|言います|名乗ります|申し上げます)|です|だ|でございます|と呼んでください)(?=[。！？!?、，\\s]|$)";
 const first="(?:私|わたし|あたし|俺|おれ|僕|ぼく|我|わし|拙者|自分)";
 const formal=new RegExp("(?:^|[。！？!?、，\\s])"+first+"の(?:名前|本名|氏名|姓名|名)(?:は|が)\\s*"+nameChars+ending,"u");
 const direct=new RegExp("(?:^|[。！？!?、，\\s])"+first+"(?:は|が)\\s*"+nameChars+ending,"u");
 const a=source.match(formal);if(a){return usableIntroductionName(a[1],known,true);}
 const b=source.match(direct);return b?usableIntroductionName(b[1],known,false):"";
}
function selfIntroductionByPlayer(body,span){
 const prefix=str(body).slice(Math.max(0,span.quoteStart-115),span.quoteStart).trimEnd();
 return /(?:^|[。！？\n])\s*(?:あなた|主人公|プレイヤー)(?:\s*[：:]?\s*$|(?:は|が)[^。！？\n]{0,65}$)/.test(prefix);
}
function sameIntroductionIdentity(w,a,b){
 if(planNameKey(a)===planNameKey(b))return true;
 const pa=matchPlanName(w,a),pb=matchPlanName(w,b);
 return !!pa&&!!pb&&npcKey(pa.name)===npcKey(pb.name);
}

function namedExchangeInStory(body,name){
 const text=str(body),k=npcKey(name),lower=npcKey(text);if(!k||!lower.includes(k))return false;
 const remote=/(?:遠方|遠くから|天界から|別の場所|独り言|ひとりごと|回想|夢の中|sns|投稿|噂|新聞|看板|手紙に書)/i;
 let from=0;
 while(true){const pos=lower.indexOf(k,from);if(pos<0)return false;from=pos+k.length;const nearby=lower.slice(Math.max(0,pos-95),pos+k.length+110);
  if(remote.test(nearby))continue;
  if(/(?:あなた|主人公|目の前|対面|握手|肩を叩|こちらに|声をかけ|向かって|自己紹介|名乗|挨拶|会話|話しかけ)/.test(nearby))return true;
  if(/^[\s:：]*[「『]/.test(lower.slice(pos+k.length))&&/(?:[」』]|会話)/.test(nearby))return true;
 }
}
function extractNamedIntroductions(body,known=new Set()){
 const text=str(body),found=new Map(),remote=/(?:遠方|遠くから|天界から|別の場所|独り言|ひとりごと|回想|夢の中|sns|投稿|噂|新聞|看板|手紙に書)/i;
 const nameChars="([\\p{L}\\p{N}ー・=＝'’\\- ]{1,30}?)";
 const patterns=[
  [new RegExp("(?:名前|本名|氏名|名)は\\s*"+nameChars+"(?:です|だ|と申します|といいます|と呼んで|じゃ|[。！!、]|$)","u"),true],
  [new RegExp("(?:^|[。！!？?、\\s])"+nameChars+"(?:と申します|といいます|と申す|と名乗ります|と呼んでください|っていいます)(?:[。！!、]|$)","u"),true],
  [new RegExp("(?:^|[。！!？?、\\s])(?:私|わたし|あたし|俺|おれ|僕|ぼく|我|わし|拙者)(?:は|が)\\s*"+nameChars+"(?:です|だ|じゃ|よ)(?:[。！!、]|$)","u"),false]
 ];
 for(const span of storyQuoteSpans(text)){
  const nearby=text.slice(Math.max(0,span.quoteStart-120),Math.min(text.length,span.end+90));
  if(remote.test(nearby)||selfIntroductionByPlayer(text,span))continue;
  const explicitName=explicitSelfIntroductionName(span.text,known);
  if(explicitName){
   if(namedExchangeInStory(nearby,explicitName)||/(?:名乗|自己紹介|あなたに|こちらに|声をかけ|目の前|対面)/.test(nearby))found.set(npcKey(explicitName),{name:explicitName,evidence:span.quote});
   continue; // One explicit self-introduction must never generate an additional clause-shaped NPC.
  }
  // A short "レイモンドだ。よろしく" is also a natural introduction.
  const bare=span.text.match(/^\s*([ァ-ヺー・]{2,30})(?:です|だ|と申します)[。！!、\s]+(?:よろしく|初めまして|はじめまして|覚えて|気軽に|呼んで)/u);
  if(bare&&usableIntroductionName(bare[1],known,false)&&(namedExchangeInStory(nearby,bare[1])||/(?:名乗|自己紹介|あなたに|こちらに|声をかけ|目の前|対面)/.test(nearby)))found.set(npcKey(bare[1]),{name:bare[1],evidence:span.quote});
  for(const [re,explicit] of patterns){const m=span.text.match(re);if(!m)continue;const name=usableIntroductionName(m[1],known,explicit);if(!name)continue;
   if(namedExchangeInStory(nearby,name)||/(?:名乗|自己紹介|あなたに|こちらに|声をかけ|目の前|対面)/.test(nearby))found.set(npcKey(name),{name,evidence:span.quote});
  }
 }
 const narrative=new RegExp("(?:^|[。！？、\\s]|(?:は|が)\\s*)([ァ-ヺー・]{2,30}|[A-Za-z][A-Za-z'’\\- ]{1,29})(?:と名乗った|と名乗る|と自己紹介した)(?:[。！？、]|$)","gu");
 for(const m of text.matchAll(narrative)){const name=usableIntroductionName(m[1],known,true),nearby=text.slice(Math.max(0,m.index-90),m.index+m[0].length+70);if(name&&!remote.test(nearby)&&namedExchangeInStory(nearby,name)&&!/(?:あなた|主人公)(?:は|が)[^。！？]{0,30}と名乗/.test(nearby))found.set(npcKey(name),{name,evidence:m[0]});}
 return found;
}
function recoverNamedIntroductions(w,result){
 const raw=Array.isArray(result?.npcs)?result.npcs:[],known=new Set([...raw,...(w.plannedNpcs||[]),...(w.info?.npcs||[])].filter(n=>typeof n?.name==="string").map(n=>npcKey(n.name)));
 const body=str(result?.story),current=extractNamedIntroductions(body,known),past=new Map();
 for(const p of storyParts(str(w.history)).slice(-160)){for(const [k,v] of extractNamedIntroductions(p.story,known))past.set(k,v);}
 for(const [k,v] of past)if(!current.has(k)&&namedExchangeInStory(body,v.name))current.set(k,v);
 const blocked=blockedNpcKeys(w),existing=new Set((w.info?.npcs||[]).map(n=>npcKey(n.name)));
 for(const [k] of current)if(blocked.has(k)||existing.has(k)||raw.some(n=>typeof n?.name==="string"&&npcKey(n.name)===k&&n.socialOnly===true))current.delete(k);
 return current;
}
function filterNamedNpcUpdates(w,result,action="",recovered=recoverNamedIntroductions(w,result)){
 const raw=Array.isArray(result?.npcs)?result.npcs:[],accepted=filterNamedNpcUpdatesStrict(w,result,action),out=new Map(),existing=w.info?.npcs||[];
 for(const r of accepted){const old=resolveDialogueNpc(existing,r.name),name=old?.name||r.name;out.set(npcKey(name),{...r,name});}
 for(const [key,v] of recovered){if(out.has(key))continue;const candidate=raw.find(x=>typeof x?.name==="string"&&npcKey(x.name)===key);
  const plan=plannedNpc(w,v.name);
  out.set(key,{...candidate,name:plan?.name||v.name,socialOnly:false,relationship:candidate?.relationship||"遭遇済み",state:candidate?.state||"名前が判明"});
 }
 return [...out.values()];
}
async function registerKnownNpcManually(){
 const w=current();if(!w||busy||storageBlocked)return;
 const input=prompt("既に物語で出会い、名前が判明した人物の固有名を入力してください。","");
 if(input===null)return;
 const name=trimField(input,100),key=npcKey(name),existing=resolveDialogueNpc(w.info.npcs,name);
 if(!name||!isPersonalNpcName(name)){status("役職ではなく固有の名前を入力してください。");return;}
 if(existing){status(existing.name+"は既に図鑑に登録されています。");return;}
 if(blockedNpcKeys(w).has(key)){status("削除済み一覧から復元してください。");return;}
 if(!npcKey(str(w.history)).includes(key)){status("物語に名前が見つかりません。出会ってから登録してください。");return;}
 const p=plannedNpc(w,name);
 if(!confirm("「"+name+"」を遭遇済みとして図鑑に登録しますか？"))return;
 const next=clone(w),n=cleanNpc(p?plannedNpcRecord(p,{relationship:"遭遇済み",state:"名前が判明"}):{name,relationship:"遭遇済み",state:"名前が判明"});
 if(!n)return;assignNpcVoice(n);next.info.npcs.push(n);
 if(!await replaceCurrent(w,next)){status("保存できませんでした。以前のデータは保持されています。");return;}
 syncGame(next);status(n.name+"を図鑑に登録しました。AI通信は使用していません。");
}

// Per-work author-side casting list; it is independent of story checkpoints.
const PLAN_LIMIT=20;
let editorPlanDraft=[];
const PLAN_FIELDS=[
 ["name","名前（必須）",100,"例：ルミナ"],
 ["role","職業・立場・所属",200,"例：旅の商人"],
 ["profile","プロフィール",400,"年齢、種族、性別など"],
 ["personality","性格",350,"例：明るいが秘密主義"],
 ["speech","口調・話し方",300,"例：丁寧な口調"],
 ["appearance","外見",500,"髪型、服装、年齢など"],
 ["background","経歴・秘密",600,"人物の過去や秘密"],
 ["abilities","能力・スキル・得意武器",500,"技能や武器"],
 ["goal","目的・行動原理",350,"目標や価値観"],
 ["meetingPlace","出会う場所（任意）",200,"例：王都の酒場"],
 ["meetingCondition","出会う条件・きっかけ（任意）",350,"例：主人公が依頼を受けた後"]
];
const PLAN_FIELD_ALIASES={
 name:["name","名前","キャラクター名","氏名"],role:["role","職業","職業・立場","職業・立場・所属","立場","所属"],
 profile:["profile","プロフィール","基本情報"],personality:["personality","性格","性格・口調"],
 speech:["speech","口調","話し方","口調・話し方"],appearance:["appearance","外見","容姿"],
 background:["background","経歴","背景","経歴・秘密","過去","秘密","背景・能力・目的"],
 abilities:["abilities","能力","スキル","得意武器","能力・スキル・得意武器","武器"],
 goal:["goal","目的","行動原理","目的・行動原理"],meetingPlace:["meetingPlace","出会う場所","登場場所","初遭遇場所"],
 meetingCondition:["meetingCondition","出会う条件","登場条件","初遭遇条件","きっかけ","出会う条件・きっかけ"]
};
const PLAN_MOOD_ALIASES={"通常":["通常","基本","normal","neutral","base"],"笑顔":["笑顔","smile","happy"],"怒り":["怒り","anger","angry"],"悲しみ":["悲しみ","sadness","sad"],"驚き":["驚き","surprise","surprised"]};
function planText(v){if(typeof v==="string")return v.trim();if(typeof v==="number"&&Number.isFinite(v))return String(v);if(Array.isArray(v))return v.map(planText).filter(Boolean).join("、");if(v&&typeof v==="object")return Object.entries(v).map(([k,x])=>k+"："+planText(x)).join("／");return "";}
function planFilename(v){return trimField(str(v).split(/[\\/]/).pop(),180);}
function cleanPlanExpressions(raw,images){
 const out={};
 for(const mood of MOODS){
  const aliases=PLAN_MOOD_ALIASES[mood],entry=aliases.map(k=>raw?.[k]).find(v=>v!==undefined),image=aliases.map(k=>images?.[k]).find(v=>v!==undefined);
  const val=entry&&typeof entry==="object"?entry:{description:typeof entry==="string"?entry:""};
  const file=planFilename(val.file||val.filename||val["画像"]||val["ファイル名"]||(typeof image==="string"?image:image?.file)||"");
  const description=trimField(planText(val.description||val["描写"]||val["表情"]||val["表情描写"]),180),when=trimField(planText(val.when||val.condition||val["条件"]||val["切替条件"]||val["使用条件"]),180);
  if(file||description||when)out[mood]={file,description,when};
 }
 return out;
}
function planImportObject(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("キャラクターの設定はオブジェクト形式で入力してください。");
 const p={};
 for(const [key,,max] of PLAN_FIELDS){
  const vals=PLAN_FIELD_ALIASES[key].filter(k=>Object.prototype.hasOwnProperty.call(raw,k)).map(k=>planText(raw[k])).filter(Boolean);
  const value=[...new Set(vals)].join("／");
  if(value.length>max)throw Error((raw.name||raw["名前"]||"人物")+"の「"+PLAN_FIELDS.find(x=>x[0]===key)[1]+"」が長すぎます（"+max+"文字まで）。");
  p[key]=value;
 }
 p.expressions=cleanPlanExpressions(raw.expressions||raw["表情差分"]||raw["表情"],raw.images||raw["画像"]);
 if(!isPersonalNpcName(p.name))throw Error("固有の名前が必要です。名前・職業を確認してください。");
 return p;
}
function parseCharacterCode(text){
 const source=str(text).trim().replace(/^\uFEFF/,"");if(!source)throw Error("登録コードを貼り付けてください。");if(source.length>70000)throw Error("登録コードが長すぎます。");
 const fenced=source.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);let raw;
 try{raw=JSON.parse(fenced?fenced[1]:source);}catch(e){throw Error("JSON形式の登録コードを貼り付けてください。ひな形を使うと簡単です。");}
 const rows=Array.isArray(raw)?raw:Array.isArray(raw?.characters)?raw.characters:raw?.character?[raw.character]:[raw];
 if(!rows.length||rows.length>PLAN_LIMIT)throw Error("1〜"+PLAN_LIMIT+"人の登録コードを入力してください。");
 const plans=rows.map(planImportObject),seen=new Set();
 for(const p of plans){const k=npcKey(p.name);if(seen.has(k))throw Error(p.name+" がコード内で重複しています。");seen.add(k);}
 return plans;
}
function characterImportTemplate(){
 return JSON.stringify({format:"AI-WORLD-CHARACTER-1",name:"ルミナ",role:"旅の商人",profile:"",personality:"",speech:"",appearance:"",background:"",abilities:"",goal:"",meetingPlace:"",meetingCondition:"",expressions:{"通常":{file:"lumina_normal.png",description:"",when:"通常時"},"笑顔":{file:"lumina_smile.png",description:"",when:"嬉しい時"},"怒り":{file:"lumina_anger.png",description:"",when:"怒った時"},"悲しみ":{file:"lumina_sadness.png",description:"",when:"悲しんだ時"},"驚き":{file:"lumina_surprise.png",description:"",when:"驚いた時"}}},null,2);
}
function importablePlanList(w,list,plans){
 const occupied=new Set([...list,...(w?.info?.npcs||[]),...(w?.npcArchive||[]).map(e=>e.npc)].filter(n=>n?.name).map(n=>npcKey(n.name)));
 const conflicts=plans.filter(p=>occupied.has(npcKey(p.name)));
 if(conflicts.length)throw Error("既存の人物・登場予定と名前が重複しています："+conflicts.map(p=>p.name).join("、")+"。既存設定を上書きしません。");
 if(list.length+plans.length>PLAN_LIMIT)throw Error("登場予定は"+PLAN_LIMIT+"人までです。");
 return [...list,...plans];
}
function showCharacterImport(mode,w){
 if(mode==="editor"&&editorBatchDraft){status("先に画像を編集に追加するかキャンセルしてください。");return;}
 if(busy||storageBlocked)return;
 const host=$(mode==="editor"?"editorPlans":"gamePlans"),prior=host.querySelector(".plan-edit-form");if(prior){if(!confirm("編集中の入力を破棄しますか？"))return;prior.remove();}
 const panel=document.createElement("div");panel.className="character plan-edit-form";
 const label=document.createElement("label");label.htmlFor="characterImport-"+mode;label.textContent="キャラクター登録コード（JSON）";
 const input=document.createElement("textarea");input.id=label.htmlFor;input.rows=7;input.maxLength=70000;input.placeholder="キャラクター作成部屋で作成した登録コードを貼り付ける";
 const row=document.createElement("div");row.className="row";
 const template=makeButton("ひな形を入れる","secondary",()=>{if(input.value.trim()&&!confirm("現在の入力をひな形に置き換えますか？"))return;input.value=characterImportTemplate();reset();});
 const check=makeButton("内容を確認","secondary",()=>{reset();try{const plans=parseCharacterCode(input.value);const latest=mode==="editor"?editorPlanDraft:cleanPlannedNpcs(current()?.plannedNpcs);importablePlanList(w,latest,plans);parsed=plans;for(const p of plans){const box=document.createElement("div");box.className="info";box.textContent=[p.name,p.role,p.profile,p.personality,p.speech,p.appearance,p.background,p.abilities,p.goal,p.meetingPlace&&"初遭遇場所："+p.meetingPlace,p.meetingCondition&&"条件："+p.meetingCondition,...MOODS.map(m=>p.expressions[m]&&m+"："+[p.expressions[m].file,p.expressions[m].description,p.expressions[m].when].filter(Boolean).join(" ／ "))].filter(Boolean).join("\n");preview.appendChild(box);}feedback.textContent=plans.length+"人の設定を確認しました。画像そのものは登録後に5枚まとめて選べます。";save.disabled=false;}catch(e){feedback.textContent=e.message;}});
 row.append(template,check);
 const feedback=document.createElement("p");feedback.className="small";feedback.setAttribute("role","status");
 const preview=document.createElement("div");let parsed=null;
 const save=makeButton("確認したキャラクターを登録","",async()=>{if(!parsed||busy||storageBlocked)return;try{const live=mode==="editor"?w:current();if(mode==="game"&&live?.id!==w.id)throw Error("作品が切り替わりました。");const currentList=mode==="editor"?editorPlanDraft:cleanPlannedNpcs(live?.plannedNpcs);const next=importablePlanList(live,currentList,parsed);if(!await savePlanList(mode,live,next))feedback.textContent="保存できませんでした。";}catch(e){feedback.textContent=e.message;}});save.disabled=true;
 const cancel=makeButton("キャンセル","secondary",()=>panel.remove());
 function reset(){parsed=null;preview.replaceChildren();feedback.textContent="";save.disabled=true;}
 input.addEventListener("input",reset);
 panel.append(label,input,row,feedback,preview,save,cancel);host.insertBefore(panel,host.children[3]||null);panel.scrollIntoView({block:"nearest"});
}

function cleanPlannedNpcs(raw){
 const out=[],seen=new Set();
 for(const p of Array.isArray(raw)?raw:[]){
  const name=trimField(p?.name,100),key=npcKey(name);
  if(!isPersonalNpcName(name)||seen.has(key))continue;
  seen.add(key);const plan={name};for(const [field,,max] of PLAN_FIELDS)if(field!=="name")plan[field]=trimField(p[field],max);plan.expressions=cleanPlanExpressions(p.expressions);out.push(plan);
  if(out.length>=PLAN_LIMIT)break;
 }
 return out;
}
function plannedNpc(w,name){return (w?.plannedNpcs||[]).find(p=>npcKey(p.name)===npcKey(name));}
function planState(w,p){
 if((w?.info?.npcs||[]).some(n=>npcKey(n.name)===npcKey(p.name)&&!n.socialOnly))return "図鑑登録済み";
 if(blockedNpcKeys(w).has(npcKey(p.name)))return "図鑑から削除済み";
 return "未遭遇・登場待ち";
}
function pendingPlans(w){return cleanPlannedNpcs(w.plannedNpcs).filter(p=>planState(w,p)==="未遭遇・登場待ち");}
async function savePlanList(mode,w,list){
 const clean=cleanPlannedNpcs(list);
 if(mode==="editor"){editorPlanDraft=clean;if(editorBatchDraft&&!editorTargetExists(editorBatchDraft.name))editorBatchDraft=null;renderPlanPanel(mode,w);status("登場予定を編集しました。作品を保存すると確定します。");return true;}
 const live=current();if(!live||live.id!==w.id||busy||storageBlocked)return false;
 const old=live.plannedNpcs;live.plannedNpcs=clean;
 if(!await persist()){live.plannedNpcs=old;status("保存容量不足。登場予定は更新されませんでした。");return false;}
 renderPlanPanel(mode,live);status("登場予定を保存しました。AI通信は使用していません。");return true;
}
function renderPlanPanel(mode,w){
 const host=$(mode==="editor"?"editorPlans":"gamePlans");if(!host)return;
 const list=mode==="editor"?editorPlanDraft:cleanPlannedNpcs(w?.plannedNpcs);
 const blocked=busy||storageBlocked;
 host.replaceChildren();
 const note=document.createElement("p");note.className="small";note.textContent="制作者用の設定です。名前を明かして出会うまでは図鑑に入りません。出会う場所・条件が空なら、自然な機会をAIが判断します。";host.appendChild(note);
 const add=makeButton("＋ 登場予定を追加（"+list.length+"/"+PLAN_LIMIT+"）","secondary",()=>showPlanForm(mode,w,null));add.disabled=blocked||list.length>=PLAN_LIMIT;host.appendChild(add);
 const importButton=makeButton("登録コードを一括貼り付け","secondary",()=>showCharacterImport(mode,w));importButton.disabled=blocked||list.length>=PLAN_LIMIT;host.appendChild(importButton);
 if(mode==="game"){const repair=makeButton("過去の遭遇を照合して図鑑に登録","secondary",reconcilePlannedHistory);repair.disabled=blocked||!list.length;host.appendChild(repair);}
 if(!list.length){const empty=document.createElement("p");empty.className="small";empty.textContent="まだ登場予定の人物はいません。";host.appendChild(empty);}
 for(const p of list){
  const card=document.createElement("div");card.className="character";
  const title=document.createElement("h4");title.textContent=p.name;card.appendChild(title);
  const label=document.createElement("p");label.className="small";label.textContent=planState(w,p)+(p.role?" ・ "+p.role:"");card.appendChild(label);
  const where=document.createElement("p");where.textContent=[p.meetingPlace&&"場所："+p.meetingPlace,p.meetingCondition&&"条件："+p.meetingCondition].filter(Boolean).join(" ／ ")||"自然な出会い";card.appendChild(where);
  const pic=mode==="editor"?manualNpcImage(editorImageView(w),p.name):w&&manualNpcImage(w,p.name);if(pic){const img=document.createElement("img");img.src=pic;img.alt=p.name;img.style.maxWidth="96px";img.style.borderRadius="8px";card.appendChild(img);}
  const row=document.createElement("div");row.className="row";
  const edit=makeButton("設定を編集","secondary",()=>showPlanForm(mode,w,p)),del=makeButton("予定から外す","danger",async()=>{if(busy||storageBlocked||!confirm(p.name+"の登場予定だけを外しますか？図鑑・物語・画像は保持します。"))return;await savePlanList(mode,w,list.filter(x=>npcKey(x.name)!==npcKey(p.name)));});edit.disabled=del.disabled=blocked;row.append(edit,del);card.appendChild(row);
  if(mode==="game"){
   if(planState(w,p)==="未遭遇・登場待ち"){const register=makeButton("遭遇済みとして図鑑に登録","secondary",()=>registerMetPlan(p.name));register.disabled=blocked;card.appendChild(register);}
   else if(planState(w,p)==="図鑑登録済み"){const open=makeButton("キャラクター図鑑を開く","secondary",()=>selectGameTab("People"));open.disabled=blocked;card.appendChild(open);const apply=makeButton("事前設定を図鑑に再反映","secondary",()=>reapplyPlanSettings(p.name));apply.disabled=blocked;card.appendChild(apply);}
   card.appendChild(npcManualPanel(w,p));
  }else if(mode==="editor")card.appendChild(npcManualPanel(editorImageView(w),p,false,true));
  host.appendChild(card);
 }
 if(mode==="editor")renderEditorRegisteredImages(w);
}
function showPlanForm(mode,w,existing){
 if(mode==="editor"&&editorBatchDraft){status("先に画像を編集に追加するかキャンセルしてください。");return;}
 if(busy||storageBlocked)return;
 const host=$(mode==="editor"?"editorPlans":"gamePlans"),list=mode==="editor"?editorPlanDraft:cleanPlannedNpcs(current()?.plannedNpcs);
 const prior=host.querySelector(".plan-edit-form");if(prior){if(!confirm("編集中の入力を破棄しますか？"))return;prior.remove();}
 const form=document.createElement("div");form.className="character plan-edit-form";
 const fields=PLAN_FIELDS;
 const inputs={};
 for(const [key,label,max,placeholder] of fields){
  const id="plan-"+mode+"-"+key,lab=document.createElement("label");lab.htmlFor=id;lab.textContent=label;const input=document.createElement(key==="name"||key==="role"||key==="meetingPlace"?"input":"textarea");input.id=id;input.maxLength=max;input.placeholder=placeholder;input.value=existing?.[key]||"";if(input.tagName==="TEXTAREA")input.rows=2;if(key==="name"&&existing)input.readOnly=true;inputs[key]=input;form.append(lab,input);
 }
 const expr=document.createElement("details");const summary=document.createElement("summary");summary.textContent="表情の描写・切替条件・画像ファイル名";expr.appendChild(summary);const expressionInputs={};
 for(const mood of MOODS){const heading=document.createElement("h4");heading.textContent=mood;expr.appendChild(heading);expressionInputs[mood]={};for(const [key,label,max] of [["file","画像ファイル名",180],["description","表情描写",180],["when","切替条件",180]]){const id="plan-"+mode+"-"+mood+"-"+key,lab=document.createElement("label");lab.htmlFor=id;lab.textContent=label;const input=document.createElement("input");input.id=id;input.maxLength=max;input.value=existing?.expressions?.[mood]?.[key]||"";expressionInputs[mood][key]=input;expr.append(lab,input);}}form.appendChild(expr);
 const feedback=document.createElement("p");feedback.className="small";feedback.setAttribute("role","status");form.appendChild(feedback);
 const row=document.createElement("div");row.className="row";
 const save=makeButton(existing?"変更を保存":"登場予定に追加","",async()=>{
  if(busy||storageBlocked)return;
  const raw={...existing,...Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value])),expressions:Object.fromEntries(Object.entries(expressionInputs).map(([m,fields])=>[m,Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]))]))};
  const plan=cleanPlannedNpcs([raw])[0];if(!plan){feedback.textContent="肩書や仮名ではなく、固有の名前を入力してください。";return;}
  if(!existing&&(list.length>=PLAN_LIMIT||list.some(p=>npcKey(p.name)===npcKey(plan.name)))){feedback.textContent="同じ名前が登録済み、または上限に達しています。";return;}
  const next=existing?list.map(p=>npcKey(p.name)===npcKey(existing.name)?plan:p):[...list,plan];
  if(!await savePlanList(mode,w,next))feedback.textContent="保存できませんでした。";
 });
 row.append(save,makeButton("キャンセル","secondary",()=>form.remove()));form.appendChild(row);
 host.insertBefore(form,host.children[2]||null);form.scrollIntoView({block:"nearest"});
}
function plannedNpcRecord(p,raw={}){
 const next={...raw,name:p.name,socialOnly:false};
 for(const k of ["role","personality","appearance","goal"])if(p[k])next[k]=p[k];
 if(p.speech)next.personality=[p.personality||next.personality,p.speech].filter(Boolean).join("／").slice(0,500);
 if(p.profile)next.appearance=[p.appearance||next.appearance,p.profile].filter(Boolean).join("／").slice(0,1000);
 if(p.appearance){next.portraitPrompt="";next.appearanceLocked=true;}
 return next;
}
// Match only explicit spellings and unique first-name aliases, not fuzzy similarity.
function planNameKey(v){return npcKey(str(v)).replace(/(?:さん|ちゃん|くん|君|様|殿|氏)$/,"").replace(/[\s・･=＝]/g,"");}
function planAliasNames(name){const full=str(name).normalize("NFKC").trim(),parts=full.split(/[\s・･=＝]+/).filter(Boolean);return [...new Set([full,...(parts.length>1&&parts[0].length>=2?[parts[0]]:[])])];}
function matchPlanName(w,name,short=true){
 const key=planNameKey(name);if(!key)return null;
 const plans=w.plannedNpcs||[],exact=plans.filter(p=>planNameKey(p.name)===key);if(exact.length===1)return exact[0];if(exact.length||!short)return null;
 if((w.info?.npcs||[]).some(n=>planNameKey(n.name)===key))return null;
 const found=plans.filter(p=>planAliasNames(p.name).slice(1).some(x=>planNameKey(x)===key));return found.length===1?found[0]:null;
}
const PLAN_REMOTE=/(?:遠方|遠くから|天界から|別の場所|独り言|ひとりごと|回想|夢の中|sns|投稿|噂|伝聞|新聞|看板|手紙に書|会いたい|会う予定|会えるだろう|ようと思った|予定だった|探しに行く|名前を聞いたこと)/i;
const PLAN_INTERACT=/(?:声をかけ|話しかけ|話し掛け|握手|挨拶|会話|自己紹介|紹介した|紹介する|名乗|対面|向かい合|返事|答え|応え|微笑みかけ|手を差し出|肩を叩|手を振|一緒に|乾杯|同行|出迎え|出会[っい]|会った|隣に|目の前|こちらに|あなたを見|あなたに微笑|あなたに笑|話し始め|話をした|語りかけ|呼びかけ)/;
function planEncounterEvidence(w,body,p,short=true){
 const source=str(body).normalize("NFKC"),lower=source.toLowerCase(),aliases=planAliasNames(p.name).filter((n,i)=>i===0||(short&&matchPlanName(w,n)?.name===p.name));
 // Also accept formatting variants of the complete name (spaces, middle dots).
 const full=planAliasNames(p.name)[0],pieces=full.split(/[\s・･=＝]+/).filter(Boolean);
 const esc=v=>v.replace(/[.*+?^\${}()|[\]\\]/g,"\\$&");
 const forms=[...aliases.map(n=>esc(n.toLowerCase())),...(pieces.length>1?[pieces.map(n=>esc(n.toLowerCase())).join("[\\s・･=＝]*")]:[])];
 const aliasRe=new RegExp("(?:^|[^ァ-ヺーA-Za-z0-9])("+forms.join("|")+")(?=$|[^ァ-ヺーA-Za-z0-9])","giu");
 const spans=storyQuoteSpans(source);
 for(const hit of lower.matchAll(aliasRe)){
  const pos=hit.index+hit[0].length-hit[1].length,end=pos+hit[1].length;
  const prev=lower.slice(Math.max(0,pos-110),pos),after=lower.slice(end,end+120),nearby=prev+hit[1]+after;
  if(PLAN_REMOTE.test(nearby))continue;
  const span=spans.find(q=>pos>=q.quoteStart&&end<=q.end);
  if(span){
   // The name is actually spoken; distinguish self-introductions from the player naming themselves.
   const prefix=lower.slice(Math.max(0,span.quoteStart-100),span.quoteStart);
   if(/(?:^|[。！？\n])\s*(?:あなた|主人公)(?:は|が)?[^。！？\n]{0,45}$/.test(prefix))continue;
   const spoken=span.text.toLowerCase(),name=esc(hit[1]),intro=new RegExp("(?:名前|本名|名|私|わたし|俺|僕|あたし|我|拙者)(?:は|が)\\s*"+name+"(?=$|[^ァ-ヺー])|(?:^|[、。！？\\s])"+name+"(?:です|だ|と申|といい|と呼んで|よ)[。！？、\\s]|"+name+"(?:と申します|といいます|と名乗)");
   if(intro.test(spoken)&&(/(?:あなた|主人公|こちら|目の前|対面|名乗|自己紹介|声をかけ|挨拶)/.test(nearby)||/よろしく|初めまして|はじめまして/.test(spoken)))return span.quote;
   continue;
  }
  const label=/^(?:[はがも]\s*|[\s:：]*)[「『]/.test(after);
  if(label){
   const adjacent=spans.find(q=>q.quoteStart>=end&&/^(?:[はがも]\s*|[\s:：]*)$/.test(source.slice(end,q.quoteStart)));
   const named=adjacent&&explicitSelfIntroductionName(adjacent.text,new Set([npcKey(p.name),...aliases.map(n=>npcKey(n))]));
   if(named&&!sameIntroductionIdentity(w,named,p.name))continue;
  }
  const direct=/(?:あなた|主人公|こちら|目の前|対面)/.test(nearby)&&PLAN_INTERACT.test(nearby);
  if(label&&(direct||/^[\s:：]*[「『](?:こんにちは|はじめまして|初めまして|よろしく|おはよう|こんばんは|ようこそ)/.test(after)))return source.slice(Math.max(0,pos-60),Math.min(source.length,end+110));
  if(direct&&/(?:あなた|主人公)[はがとにへ][^。！？\n]{0,45}$/.test(prev)||direct&&/^(?:さん|ちゃん|くん|君|様|殿)?[はがとにへ][^。！？\n]{0,65}(?:あなた|主人公|こちら|目の前|対面)/.test(after))return source.slice(Math.max(0,pos-60),Math.min(source.length,end+110));
  if(direct&&/^(?:と名乗[っり]|と自己紹介)/.test(after))return source.slice(Math.max(0,pos-60),Math.min(source.length,end+110));
 }
 return "";
}
function priorPlanEvidence(w,p,short=false){for(const part of storyParts(str(w.history)).slice(-160).reverse()){const evidence=planEncounterEvidence(w,part.story,p,short);if(evidence)return evidence;}return "";}
function filterPlannedEncounters(w,result,updates,action="",recovered=new Map()){
 const pending=pendingPlans(w),pendingKeys=new Set(pending.map(p=>npcKey(p.name))),accepted=[],raws=Array.isArray(result?.npcs)?result.npcs:[],body=str(result?.story);
 const byPlan=new Map(),approved=new Map();
 for(const r of raws){if(!r||typeof r.name!=="string")continue;const p=matchPlanName(w,r.name);if(p&&pendingKeys.has(npcKey(p.name)))byPlan.set(npcKey(p.name),r);}
 for(const r of updates){const p=matchPlanName(w,r.name);if(p&&pendingKeys.has(npcKey(p.name))){approved.set(npcKey(p.name),r);continue;}
  // Canonicalize spelling variants of an already registered planned character.
  if(p&&planState(w,p)==="図鑑登録済み"&&!w.info.npcs.some(n=>npcKey(n.name)===npcKey(r.name)))accepted.push({...r,name:p.name});else accepted.push(r);
 }
 for(const p of pending){
  const k=npcKey(p.name),candidate=approved.get(k)||byPlan.get(k)||{};
  const explicit=planEncounterEvidence(w,body,p,true),past=priorPlanEvidence(w,p,false);
  const strict=approved.has(k)&&candidate.encountered===true&&candidate.socialOnly!==true&&str(candidate.encounterEvidence).length<=600&&npcKey(body).includes(npcKey(str(candidate.encounterEvidence)))&&!!str(candidate.encounterEvidence)&&!!planEncounterEvidence(w,candidate.encounterEvidence,p,true);
  const recoveredMatch=[...recovered.values()].some(v=>matchPlanName(w,v.name)?.name===p.name&&!!explicit);
  if(!explicit&&!strict&&!recoveredMatch&&!past)continue;
  accepted.push(plannedNpcRecord(p,{...candidate,planEncounter:true,socialOnly:false,socialContact:!!(explicit||strict)||candidate.socialContact===true,relationship:candidate.relationship||"遭遇済み",state:candidate.state||"名前が判明"}));
 }
 return accepted;
}
// Scan history at the player's request, without another AI call or changing the story.
async function reconcilePlannedHistory(){
 const w=current();if(!w||busy||storageBlocked)return;
 const matches=pendingPlans(w).filter(p=>priorPlanEvidence(w,p,true));
 if(!matches.length){status("過去の物語に名前と直接交流がそろった未登録人物が見つかりません。個別の「遭遇済みとして図鑑に登録」も使えます。");return;}
 if(!confirm(matches.map(p=>p.name).join("・")+" を過去の遭遇記録から図鑑へ登録しますか？"))return;
 const next=clone(w);for(const p of matches){const n=cleanNpc(plannedNpcRecord(p,{relationship:"遭遇済み",state:"名前が判明",socialContact:true}));if(n){assignNpcVoice(n);next.info.npcs=mergeNpcs(next.info.npcs,[{...n,planEncounter:true}]);}}
 if(!await replaceCurrent(w,next)){status("保存できませんでした。以前のデータは保持されています。");return;}
 syncGame(next);status(matches.length+"人を図鑑へ登録しました。画像・設定は引き継がれます。AI通信なし。");
}
async function reapplyPlanSettings(name){
 const w=current(),p=plannedNpc(w,name),n=w?.info?.npcs.find(x=>npcKey(x.name)===npcKey(name));if(!w||!p||!n||busy||storageBlocked)return;
 if(!confirm(name+"の事前登録した職業・性格・外見・目標を図鑑に反映しますか？ 現在の関係、好感度、画像、物語は残ります。"))return;
 const next=clone(w),idx=next.info.npcs.findIndex(x=>npcKey(x.name)===npcKey(name)),updated=cleanNpc(plannedNpcRecord(p,next.info.npcs[idx]));if(!updated)return;
 next.info.npcs[idx]=updated;if(!await replaceCurrent(w,next)){status("保存できませんでした。以前のデータは保持されています。");return;}syncGame(next);status(name+"の事前設定を図鑑へ反映しました。");
}
async function registerMetPlan(name){
 const w=current(),p=plannedNpc(w,name);if(!w||!p||busy||storageBlocked||planState(w,p)!=="未遭遇・登場待ち")return;
 if(!confirm("「"+p.name+"」とは物語内で既に出会い、名前が判明していますか？\n登場予定の設定・画像を引き継いで図鑑に登録します。"))return;
 const next=clone(w),n=cleanNpc(plannedNpcRecord(p,{relationship:"遭遇済み",state:"名前が判明"}));
 if(!n)return;assignNpcVoice(n);next.info.npcs=mergeNpcs(next.info.npcs,[{...n,planEncounter:true}]);
 if(!await replaceCurrent(w,next)){status("保存できませんでした。以前のデータは保持されています。");return;}
 syncGame(next);status(p.name+"を図鑑に登録しました。画像・登場予定の設定は保持されています。");
}

function mergeNpcs(oldList,newList){
const map=new Map();

oldList.forEach(n=>{
map.set(npcKey(n.name),n);
});

if(Array.isArray(newList)){
newList.forEach(raw=>{
const n=cleanNpc(raw);
if(!n)return;

const key=npcKey(n.name);
const old=map.get(key)||{};
const merged={...n,...old,socialContact:old.socialContact===true,portrait:old.portrait||"",expressions:old.expressions||{},portraitAttemptAt:old.portraitAttemptAt||0,portraitError:old.portraitError||""};

Object.keys(n).forEach(k=>{
if(["portrait","appearanceLocked","expressions","portraitAttemptAt","portraitError","socialContact"].includes(k))return;
if(k==="portraitPrompt"&&old.appearanceLocked)return;
if(k==="voiceGender"&&!["female","male","neutral"].includes(raw.voiceGender))return;
if(k==="affinity"){if(n.affinity!==null)merged.affinity=n.affinity;return;}
if(k==="mood"&&!MOODS.includes(raw.mood))return;
if(k==="socialOnly"){merged.socialOnly=old.name?old.socialOnly===true&&raw.socialOnly!==false:raw.socialOnly===true;return;}
if(["role","personality","appearance","portraitPrompt"].includes(k)&&usableText(merged[k])&&!(old.socialOnly&&raw.planEncounter&&usableText(n[k])))return;
if(n[k]&&n[k]!=="不明"&&n[k]!=="変更なし"){
merged[k]=n[k];
}else if(!merged[k]){
merged[k]=n[k];
}
});

if(old.name)merged.name=old.name;
if(old.socialOnly&&raw.planEncounter&&n.appearanceLocked){merged.appearanceLocked=true;merged.portraitPrompt=n.portraitPrompt;}

map.set(key,merged);
});
}

return Array.from(map.values());
}

