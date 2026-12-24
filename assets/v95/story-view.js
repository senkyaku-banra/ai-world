function storyParts(history){
const parts=[];
const re=/\n{2}【あなた】\n([\s\S]*?)\n{2}【物語】\n([\s\S]*?)(?=\n{2}【あなた】\n|$)/g;
let m,last=0;
while((m=re.exec(history))){if(m.index>last)parts.push({story:history.slice(last,m.index)});parts.push({action:m[1],story:m[2],start:m.index});last=re.lastIndex;}
if(last<history.length)parts.push({story:history.slice(last)});
return parts;
}
function avatarFor(n){return npcImageFor(n,"通常");}
// Twelve readable dialogue colors, assigned in first-speaking order per story.
function dialogueColor(name,colors){const key=npcKey(name);if(!colors.has(key))colors.set(key,colors.size%12);return colors.get(key);}
function speakerTone(name){
let hash=2166136261;
for(const c of npcKey(name)){hash=Math.imul(hash^c.codePointAt(0),16777619);}
return (hash>>>0)%12;
}
function speakerIdFor(name){return "npc:"+npcKey(str(name));}
function resolveDialogueNpc(npcs,name){
 const key=npcKey(str(name)),exact=npcs.filter(n=>npcKey(n.name)===key);
 if(exact.length===1)return exact[0];if(exact.length)return null;
 const stripped=key.replace(/(?:さん|ちゃん|くん|君|様|殿|氏)$/,"");
 const found=npcs.filter(n=>npcKey(n.name)===stripped);if(found.length===1)return found[0];if(found.length)return null;
 const normalized=planNameKey(name);if(!normalized)return null;
 const aliases=npcs.filter(n=>planAliasNames(n.name).some(x=>planNameKey(x)===normalized));
 return aliases.length===1?aliases[0]:null;
}
function dialogueMatch(line){return line.trim().match(/^([^「『：:]{1,60})[：:]?\s*[「『](.+)[」』]\s*$/);}
function inferDialogueMood(text){
if(/許さない|ふざけ|怒り|怒鳴|いい加減|腹が立|馬鹿野郎|黙れ|この野郎/.test(text))return "怒り";
if(/悲し|寂し|つらい|涙|泣き|ごめんなさい|もう会えない|残念/.test(text))return "悲しみ";
if(/驚|まさか|信じられない|えっ|ええっ|うそ[！!?？]|嘘[！!?？]|なんだって/.test(text))return "驚き";
if(/嬉し|うれし|笑顔|ありがとう|やった[！!]|よかった|楽しい|おめでとう|ふふ[っ！!、。]|あはは/.test(text))return "笑顔";
return "通常";
}
// Find actual speaker labels before a quotation, including labels within narration.
// Keep the original source positions and quotation punctuation for replay and old saves.
function dialogueClosingQuote(body,start){
 const stack=[body[start]==="「"?"」":"』"];
 for(let i=start+1;i<body.length;i++){
  const c=body[i];
  if(c==="「"||c==="『")stack.push(c==="「"?"」":"』");
  else if(c===stack.at(-1)){stack.pop();if(!stack.length)return i;}
 }
 return -1;
}
function speakerLabel(raw){
 const t=raw.trim();
 if(t.startsWith("【")&&t.endsWith("】"))return {name:t.slice(1,-1).trim(),wrapped:true};
 if(t.startsWith("**")&&t.endsWith("**"))return {name:t.slice(2,-2).trim(),wrapped:true};
 return {name:t,wrapped:false};
}
function explicitUnknownSpeaker(name,strong,marked){
 if(!name||name.length>30||/^(?:あなた|主人公|プレイヤー|ナレーション|地の文|システム|選択肢|タイトル|メニュー|アイテム|スキル|クエスト|イベント|依頼|説明|名前|セリフ|物語|彼|彼女|彼ら|それ|これ|ここ|そこ)$/.test(name))return false;
 if(marked&&/^[\p{L}\p{N}ー・\-・'’ .]{1,30}$/u.test(name))return true;
 // Unregistered names are rendered only when the label is unambiguous.
 // Plain prose (e.g. 彼女は「…」) must remain narration.
 return strong&&/^[ァ-ヺー・]{2,30}$/u.test(name.normalize("NFKC"));
}
function findDialogueSpeaker(body,floor,open,names){
 let end=open;
 while(end>floor&&/\s/.test(body[end-1]))end--;
 let colon=false;
 if(end>floor&&/[：:]/.test(body[end-1])){
  colon=true;end--;while(end>floor&&/\s/.test(body[end-1]))end--;
 }
 if(end<=floor)return null;
 let fallback=null,declaredMatch=null;
 for(let i=Math.max(floor,end-120);i<end;i++){
  if(i>floor&&!/[\s。！？!?…、,.：:;；」』）)\]】]/.test(body[i-1]))continue;
  const raw=body.slice(i,end);
  if(raw!==raw.trim()||/[\r\n]/.test(raw))continue;
  const label=speakerLabel(raw),name=label.name;
  if(!name||name.length>100)continue;
  const recognized=names.get(npcKey(name));
  if(recognized?.npc)return {start:i,name:recognized.name,npc:recognized.npc};
  if(recognized&&!declaredMatch)declaredMatch={start:i,name:recognized.name,npc:null};
  const preceding=body.slice(Math.max(floor,i-120),i).trimEnd();
  const strong=i===floor||!preceding||/[。！？!?…」』]$/.test(preceding)||/[\r\n]\s*$/.test(body.slice(Math.max(floor,i-120),i));
  if(!fallback&&explicitUnknownSpeaker(name,strong,colon||label.wrapped)&&strong)fallback={start:i,name,npc:null};
 }
 return declaredMatch||fallback;
}
function tokenizeNarrative(body,npcs=[],declared=[]){
 const source=str(body),names=new Map(),tokens=[];
 for(const row of Array.isArray(declared)?declared:[]){
  const name=trimField(row?.name,100);if(name&&!/[。！？!?「」『』\r\n]/.test(name))names.set(npcKey(name),{name,npc:null});
 }
 for(const npc of Array.isArray(npcs)?npcs:[]){if(npc?.name)names.set(npcKey(npc.name),{name:npc.name,npc});}
 for(const npc of Array.isArray(npcs)?npcs:[]){if(!npc?.name)continue;for(const suffix of ["さん","ちゃん","くん","君","様","殿","氏"]){const alias=npc.name+suffix,key=npcKey(alias),resolved=resolveDialogueNpc(npcs,alias);if(resolved===npc&&!names.get(key)?.npc)names.set(key,{name:npc.name,npc});}}
 for(const npc of Array.isArray(npcs)?npcs:[]){for(const alias of planAliasNames(npc.name).slice(1)){if(resolveDialogueNpc(npcs,alias)!==npc)continue;for(const suffix of ["","さん","ちゃん","くん","君","様","殿","氏"]){const key=npcKey(alias+suffix);if(!names.get(key)?.npc)names.set(key,{name:npc.name,npc});}}}
 let cursor=0,scan=0;
 while(scan<source.length){
  const j=source.slice(scan).search(/[「『]/);if(j<0)break;
  const open=scan+j,close=dialogueClosingQuote(source,open);
  if(close<0){scan=open+1;continue;}
  const speaker=findDialogueSpeaker(source,cursor,open,names);
  if(speaker&&source.slice(open+1,close).trim()){
   if(speaker.start>cursor)tokens.push({type:"narration",text:source.slice(cursor,speaker.start),start:cursor,end:speaker.start});
   tokens.push({type:"dialogue",...speaker,text:source.slice(open+1,close),quote:source.slice(open,close+1),quoteStart:open,end:close+1});
   cursor=close+1;
  }
  scan=close+1;
 }
 if(cursor<source.length)tokens.push({type:"narration",text:source.slice(cursor),start:cursor,end:source.length});
 return tokens;
}
function cleanDeclaredDialogue(raw){return cleanDialogueMoods([{turn:1,lines:raw}])[0]?.lines||[];}
// Format 3: bind a declared speaker and mood to an exact quotation, never just
// an ordinal. Stored offsets are checked against the unchanged story on replay.
function storyQuoteSpans(body){
 const spans=[];let cursor=0;
 while(cursor<body.length){const offset=body.slice(cursor).search(/[「『]/);if(offset<0)break;const start=cursor+offset,end=dialogueClosingQuote(body,start);if(end<0){cursor=start+1;continue;}spans.push({quoteStart:start,end:end+1,quote:body.slice(start,end+1),text:body.slice(start+1,end)});cursor=end+1;}
 return spans;
}
function compileDialogueTokens(body,raw,npcs=[],replay=false){
 const source=str(body),declared=cleanDeclaredDialogue(raw),base=tokenizeNarrative(source,npcs,declared);
 const baseDialogue=base.filter(t=>t.type==="dialogue"),spans=storyQuoteSpans(source),used=new Set(),knownNames=new Set(npcs.map(n=>npcKey(n.name)));
 // Recover the common Japanese prose form 名前は「…」 without stripping the
 // narrative subject or assuming the identity of pronouns/anonymous people.
 for(const span of spans){
  if(baseDialogue.some(t=>t.quoteStart===span.quoteStart))continue;
  const prefix=source.slice(Math.max(0,span.quoteStart-130),span.quoteStart).trimEnd();
  const subject=prefix.match(/(?:^|[\s。、！？!?…」』])([^\s。、！？!?…「」『』]{1,100})[はがも]$/u);
  const n=subject?resolveDialogueNpc(npcs,subject[1]):null;
  if(n)baseDialogue.push({type:"dialogue",start:span.quoteStart,...span,name:n.name,npc:n});
 }
 baseDialogue.sort((a,b)=>a.quoteStart-b.quoteStart);
 const byQuote=new Map(baseDialogue.map(t=>[t.quoteStart,t]));
 for(const d of declared){
  if(!d.quote)continue;
  const matches=spans.filter(t=>t.quote===d.quote);
  const span=replay?matches.find(t=>t.quoteStart===d.quoteStart):d.occurrence?matches[d.occurrence-1]:matches.length===1?matches[0]:null;
  if(!span||used.has(span.quoteStart))continue;
  if(selfIntroductionByPlayer(source,span)&&explicitSelfIntroductionName(span.text,knownNames))continue;
  const n=resolveDialogueNpc(npcs,d.name),id=n?speakerIdFor(n.name):"";
  if(d.speakerId&&d.speakerId!==id)continue;
  const existing=byQuote.get(span.quoteStart),name=n?.name||d.name;
  // A recognized label in the actual story overrides conflicting AI metadata.
  if(existing&&npcKey(existing.name)!==npcKey(name))continue;
  // Unknown speakers require an explicit label. For unlabeled speech accept only
  // a registered character with their exact ID; do not expose a planned character.
  if(!existing&&(!n||d.speakerId!==id))continue;
  byQuote.set(span.quoteStart,{type:"dialogue",start:existing?.start??span.quoteStart,...span,name,npc:n||existing?.npc||null,mood:d.mood});
  used.add(span.quoteStart);
 }
 for(const [index,t] of baseDialogue.entries()){
  if(used.has(t.quoteStart))continue;
  // Legacy models may omit quote text. Only use their ordinal if speaker agrees.
  const d=declared.find(x=>!x.quote&&x.line===index+1&&npcKey(resolveDialogueNpc(npcs,x.name)?.name||x.name)===npcKey(t.name)&&(!x.speakerId||x.speakerId===speakerIdFor(t.name)));
  t.mood=d?.mood||inferDialogueMood(t.text);
 }
 // An unambiguous first-person self-introduction is stronger than conflicting AI
 // speaker metadata. Re-evaluate on replay so old saved bubbles are corrected too.
 for(const span of spans){
  if(selfIntroductionByPlayer(source,span))continue;
  const selfName=explicitSelfIntroductionName(span.text,knownNames);
  if(!selfName)continue;
  const n=resolveDialogueNpc(npcs,selfName),existing=byQuote.get(span.quoteStart);
  const name=n?.name||selfName;
  const same=existing&&npcKey(existing.name)===npcKey(name);
  byQuote.set(span.quoteStart,{type:"dialogue",start:existing?.start??span.quoteStart,...span,name,npc:n||null,mood:same?existing.mood||inferDialogueMood(span.text):inferDialogueMood(span.text)});
 }
 const tokens=[];let cursor=0;
 for(const t of [...byQuote.values()].sort((a,b)=>a.start-b.start)){
  if(t.start<cursor)continue;if(t.start>cursor)tokens.push({type:"narration",text:source.slice(cursor,t.start),start:cursor,end:t.start});
  tokens.push(t);cursor=t.end;
 }
 if(cursor<source.length)tokens.push({type:"narration",text:source.slice(cursor),start:cursor,end:source.length});
 return tokens;
}
function matchDialogueMoods(body,raw,npcs=[]){
 return compileDialogueTokens(body,raw,npcs).filter(t=>t.type==="dialogue").slice(0,50).map((t,i)=>({line:i+1,name:t.name,mood:t.mood||inferDialogueMood(t.text),start:t.start,quoteStart:t.quoteStart,quote:t.quote,speakerId:t.npc?speakerIdFor(t.npc.name):""}));
}
// Version 6.9–7.1 indexed only whole-line quotes. Don't apply those indexes
// to newly discovered inline dialogue, which could belong to another speaker.
function legacyDialogueMoodMap(body,tokens,declared){
 const byStart=new Map(tokens.filter(t=>t.type==="dialogue").map(t=>[t.start,t]));
 const result=new Map();let offset=0,ordinal=0;
 for(const line of str(body).split("\n")){
  const m=dialogueMatch(line);
  if(m){
   ordinal++;
   const start=offset+line.search(/\S/),end=offset+line.trimEnd().length;
   const token=byStart.get(start);
   const mood=declared.find(x=>x.line===ordinal&&npcKey(x.name)===npcKey(m[1].trim()))?.mood;
   if(token&&token.end===end&&npcKey(token.name)===npcKey(m[1].trim())&&mood)result.set(start,mood);
  }
  offset+=line.length+1;
 }
 return result;
}
function storyDialogueTokens(body,npcs,record){
 if(record?.format===3)return compileDialogueTokens(body,record.lines,npcs,true);
 const declared=cleanDeclaredDialogue(Array.isArray(record)?record:record?.lines);
 const tokens=tokenizeNarrative(body,npcs,record?.format===2?declared:[]);
 const legacy=record?.format!==2?legacyDialogueMoodMap(body,tokens,declared):null;
 const offsets=new Map(declared.filter(x=>Number.isInteger(x.start)).map(x=>[x.start,x]));
 for(const t of tokens){
  if(t.type!=="dialogue")continue;
  const d=offsets.get(t.start);
  const stored=legacy?legacy.get(t.start):d&&npcKey(d.name)===npcKey(t.name)?d.mood:undefined;
  t.mood=stored||inferDialogueMood(t.text);
 }
 return tokens;
}
function renderNarrative(block,body,npcs,record,colors=new Map(),portraits=new Map()){
 const tokens=storyDialogueTokens(body,npcs,record);
 for(const t of tokens){
  if(t.type==="narration"){
   if(!t.text.trim())continue;
   const narrator=document.createElement("div");narrator.className="story-turn";
   narrator.textContent=t.text.trim();block.appendChild(narrator);continue;
  }
  const n=t.npc,name=t.name,key=npcKey(name);
  const bubble=document.createElement("div");bubble.className="speaker";
  bubble.setAttribute("data-speaker-tone",String(speakerTone(name)));
  bubble.setAttribute("data-dialogue-color",String(dialogueColor(name,colors)));
  if(!portraits.has(key))portraits.set(key,npcImageFor(n,"通常"));
  const pic=portraits.get(key);
  const avatar=document.createElement(pic?"img":"div");
  if(pic){avatar.loading="lazy";avatar.decoding="async";avatar.src=pic;avatar.alt=name;}
  else{avatar.className="speaker-icon";avatar.textContent=Array.from(name)[0]||"?";}
  const detail=document.createElement("div");
  const head=document.createElement("div");head.className="speaker-heading";
  const speaker=document.createElement("strong");speaker.textContent=name;head.appendChild(speaker);
  const p=document.createElement("p");p.textContent=t.quote;
  detail.append(head,p);bubble.append(avatar,detail);block.appendChild(bubble);
 }
}
function eventAnchor(p){
 const text=JSON.stringify([p?.action??null,p?.story||""]);let a=2166136261,b=5381;
 for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=(Math.imul(b,33)^text.charCodeAt(i))>>>0;}
 return (a>>>0).toString(36)+"-"+b.toString(36)+"-"+text.length;
}
function eventScenes(w){
 const scenes=[];let turn=0;
 const parts=storyParts(w?.history||"");
 scenes.push({turn:0,anchor:eventAnchor(null),label:"物語の開始前"});
 if(!parts.length)return scenes;
 for(const p of parts){if(p.action!==undefined)turn++;scenes.push({turn,anchor:eventAnchor(p),label:(turn?"ターン "+turn:"導入")+"："+str(p.action??p.story).replace(/\s+/g," ").slice(0,50)});}
 return scenes;
}
function appendEventImages(parent,w,turn,anchor){
 for(const e of w?.manualImages?.events||[]){if(e.turn!==turn||e.anchor!==anchor)continue;
 const f=document.createElement("figure");f.className="event-art";
 const img=document.createElement("img");img.src=e.image;img.alt=e.title;img.loading="lazy";
 const caption=document.createElement("figcaption");caption.textContent=e.title;f.append(img,caption);parent.appendChild(f);}
}
function showStory(){
cancelStoryEdit();
const w=current(), box=$("story");box.replaceChildren();
const parts=storyParts(w?.history||"");
const moodTurns=new Map((w?.dialogueMoods||[]).map(x=>[x.turn,x]));
const colors=new Map(),portraits=new Map(),npcs=storyNpcList(w);
const appraisalTurns=new Map();for(const a of (w?.appraisals||[])){if(!appraisalTurns.has(a.turn))appraisalTurns.set(a.turn,[]);appraisalTurns.get(a.turn).push(a);}
if(!parts.length)box.textContent="ここから物語が始まります。";
 appendEventImages(box,w,0,eventAnchor(null));
let turn=0;
for(const p of parts){
const block=document.createElement("div");block.className="turn";
if(p.action!==undefined){turn++;const user=document.createElement("div");user.className="user-turn";user.textContent=p.action;if(w.manualImages?.player){const img=document.createElement("img");img.className="player-avatar";img.src=w.manualImages.player;img.alt="主人公";user.prepend(img);}block.appendChild(user);}
renderNarrative(block,p.story,npcs,p.action!==undefined?moodTurns.get(turn):undefined,colors,portraits);
if(p.action!==undefined)for(const a of appraisalTurns.get(turn)||[])block.appendChild(appraisalCard(a));
 appendEventImages(block,w,turn,eventAnchor(p));
box.appendChild(block);
}
box.scrollTop=box.scrollHeight;resizeComposer();
renderChoices();refreshStoryControls();
}
function refreshStoryControls(){
const w=current(),checkpoint=w?.undo?.at(-1),blocked=busy||storageBlocked;
$("reroll").disabled=blocked||!checkpoint||checkpoint.historyLength>=w.history.length||db.usage.count>=db.limit;
$("undo").disabled=blocked||!checkpoint||checkpoint.historyLength>=w.history.length;
$("applyStoryEdit").disabled=blocked;
$("editStoryBtn").disabled=blocked||!storyParts(w?.history||"").some(x=>x.action!==undefined);
$("advance").disabled=blocked||db.usage.count>=db.limit;
$("autonomous").disabled=blocked;
$("genBackground").disabled=blocked||!w?.scene?.place||db.portraitUsage.count>=PORTRAIT_LIMIT;
$("removeBackground").disabled=blocked||!w?.backgrounds?.[w?.scene?.place];
$("backgroundFile").disabled=blocked||!w?.scene?.place;
}
function renderChoices(){
const box=$("choices");box.replaceChildren();
const w=current();if(!w)return;
for(const choice of w.choices||[]){
const btn=makeButton(choice,"secondary",()=>{if(busy)return;$("action").value=choice;resizeComposer();persistDraft();});
btn.disabled=busy;box.appendChild(btn);
}
}
