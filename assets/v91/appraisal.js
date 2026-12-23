function cleanDialogueMoods(raw,maxTurn=Infinity){
const turns=new Map();
for(const row of Array.isArray(raw)?raw.slice(-1000):[]){
 if(!row||!Number.isInteger(row.turn)||row.turn<1||row.turn>maxTurn||!Array.isArray(row.lines))continue;
 const seen=new Set(),lines=[];
 for(const item of row.lines.slice(0,50)){
  const name=trimField(item?.name,100);
  if(!name||!Number.isInteger(item.line)||item.line<1||item.line>100||(item.mood!==undefined&&!MOODS.includes(item.mood))||seen.has(item.line))continue;
  seen.add(item.line);const entry={line:item.line,name,mood:item.mood||"通常"};
  for(const k of ["start","quoteStart"]){if(Number.isInteger(item[k])&&item[k]>=0&&item[k]<=1000000)entry[k]=item[k];}
  if(typeof item.quote==="string"&&item.quote.length<=2000)entry.quote=item.quote;
  if(Number.isInteger(item.occurrence)&&item.occurrence>=1&&item.occurrence<=100)entry.occurrence=item.occurrence;
  if(typeof item.speakerId==="string"&&item.speakerId.length<=110)entry.speakerId=item.speakerId;
  lines.push(entry);
 }
 if(lines.length)turns.set(row.turn,{turn:row.turn,lines,...([2,3].includes(row.format)?{format:row.format}:{})});
}
return [...turns.values()].sort((a,b)=>a.turn-b.turn);
}
function countTurns(history){return storyParts(str(history)).filter(p=>p.action!==undefined).length;}
const APPRAISAL_LIMIT=100,APPRAISAL_PER_TURN=3;
const APPRAISAL_KINDS=["人物","主人公","武器・装備","道具","魔物・生物","スキル・能力","場所・その他"];
const APPRAISAL_STATUS={success:"鑑定成功",partial:"一部判明",failed:"鑑定不可",unavailable:"情報未取得"};
function appraisalIntent(action){
 const a=str(action).normalize("NFKC").trim();
 if(!a||/^(?:鑑定|解析|スキャン)(?:は|を)?(?:しない|やめる|中止|不要|しません)[。！!\s]*$/.test(a))return false;
 return /鑑定|ステータス\s*(?:オープン|表示|確認|を?見|を?調べ|を?開)|ステータス[?？]|能力値\s*(?:を?表示|を?確認|を?見る|を?調べ)|(?:スキル|技能|能力|特技|得意な?武器|武器適性|装備|所持品)(?:の?一覧|を?確認|を?調べ|を?表示|を?見(?:る|たい|せ)|を?教え|は[?？]|は何|って何|を?知り)|(?:解析|スキャン)(?:する|して|を発動|を行|結果|開始|[!！])|(?:能力|武器|道具)の詳細/.test(a);
}
function appraisalLabelKey(s){return str(s).normalize("NFKC").replace(/\s+/g,"").toLowerCase();}
function cleanAppraisals(raw,maxTurn=Infinity){
 if(!Array.isArray(raw))return [];
 const out=[],seen=new Set(),perTurn=new Map();
 for(const a of raw.slice(-APPRAISAL_LIMIT*2)){
  if(!a||typeof a!=="object"||!Number.isInteger(a.turn)||a.turn<1||a.turn>maxTurn)continue;
  const target=trimField(a.target,100),kind=APPRAISAL_KINDS.includes(a.kind)?a.kind:"場所・その他";
  if(!target||!Object.prototype.hasOwnProperty.call(APPRAISAL_STATUS,a.status))continue;
  const status=a.status,note=trimField(a.note,240);
  const fields=[],labels=new Set();
  if(status==="success"||status==="partial"){
   for(const f of (Array.isArray(a.fields)?a.fields:[]).slice(0,24)){
    const label=trimField(f?.label,45),key=appraisalLabelKey(label);
    const value=typeof f?.value==="number"&&Number.isFinite(f.value)?String(f.value):trimField(f?.value,200);
    if(!label||!value||labels.has(key))continue;
    labels.add(key);fields.push({label,value});if(fields.length>=12)break;
   }
  }
  const resultStatus=status==="success"&&(!fields.length||fields.some(f=>/^(?:不明|未確認|未判明|非公開|\?+|？+)$/.test(f.value)))?"partial":status;
  const k=a.turn+"|"+kind+"|"+npcKey(target);
  if(seen.has(k)||(perTurn.get(a.turn)||0)>=APPRAISAL_PER_TURN)continue;
  seen.add(k);perTurn.set(a.turn,(perTurn.get(a.turn)||0)+1);
  out.push({turn:a.turn,target,kind,status:resultStatus,fields,note});
 }
 return out.sort((a,b)=>a.turn-b.turn).slice(-APPRAISAL_LIMIT);
}
function appendAppraisals(base,next,result,action){
 const turn=countTurns(next.history),intent=appraisalIntent(action);
 // Only show model-generated inspection data for an actual inspection request,
 // or an explicitly described inspection in the narrative itself.
 const described=/鑑定(?:が|を|結果|スキル)|解析結果|スキャン結果|ステータス(?:画面|が表示)|能力(?:を測定|の測定結果)/.test(str(result?.story));
 if(!intent&&!described){next.appraisals=cleanAppraisals(base.appraisals,turn);return 0;}
 let rows=cleanAppraisals((Array.isArray(result?.appraisals)?result.appraisals:[]).slice(0,APPRAISAL_PER_TURN*2).map(a=>({...a,turn})),turn);
 if(!rows.length&&intent){
  // Preserve the narrative even when a legacy/malformed AI response omits data.
  // The missing result is visible, not silently replaced with invented stats.
  rows=[{turn,target:"指定した対象",kind:"場所・その他",status:"unavailable",fields:[],note:"AIから鑑定データを取得できませんでした。対象を指定して再度鑑定してください。"}];
 }
 next.appraisals=cleanAppraisals([...(base.appraisals||[]),...rows],turn);return rows.length;
}
function recentAppraisalContext(w,action=""){
 const map=new Map();
 for(const a of cleanAppraisals(w.appraisals,countTurns(w.history))){
  if(!["success","partial"].includes(a.status)||!a.fields.length)continue;
  const k=a.kind+"|"+npcKey(a.target),prev=map.get(k);
  const byLabel=new Map((prev?.fields||[]).map(x=>[appraisalLabelKey(x.label),x]));
  for(const f of a.fields){
   const key=appraisalLabelKey(f.label);
   if(/^(?:不明|未確認|未判明|非公開|\?+|？+)$/.test(f.value)&&byLabel.has(key))continue;
   byLabel.set(key,f);
  }
  map.delete(k);map.set(k,{target:a.target,kind:a.kind,turn:a.turn,fields:[...byLabel.values()].slice(-12)});
 }
 const entries=[...map.values()],query=npcKey(action);
 const chosen=entries.slice(-8);
 for(const a of entries)if(query.includes(npcKey(a.target))&&!chosen.includes(a))chosen.push(a);
 const out=[];let size=0;
 for(const a of chosen.reverse()){
  const row={...a,fields:a.fields.map(f=>({label:f.label,value:f.value.slice(0,130)}))};
  const len=JSON.stringify(row).length;
  if(size+len>4800)continue;
  size+=len;out.unshift(row);
 }
 return out;
}
function appraisalCard(a,{archive=false,profile=false}={}){
 const card=document.createElement("section");card.className="appraisal-card";card.setAttribute("data-appraisal-status",a.status);
 const top=document.createElement("div");top.className="appraisal-head";
 const title=document.createElement("strong");title.textContent=profile?"鑑定で判明した情報":"鑑定結果";
 const badge=document.createElement("span");badge.className="appraisal-status";badge.textContent=profile?"記録時点":APPRAISAL_STATUS[a.status]||"不明";
 top.append(title,badge);card.appendChild(top);
 const subject=document.createElement("div");subject.className="appraisal-subject";
 const name=document.createElement("h4");name.textContent=a.target;
 const kind=document.createElement("span");kind.textContent=a.kind+(archive||profile?" ・ ターン "+a.turn:"");subject.append(name,kind);card.appendChild(subject);
 if(a.fields.length){
  const grid=document.createElement("dl");grid.className="appraisal-fields";
  for(const f of a.fields){
   const row=document.createElement("div");row.className="appraisal-field";
   const key=document.createElement("dt"),value=document.createElement("dd");
   key.textContent=f.label;value.textContent=f.value;row.append(key,value);grid.appendChild(row);
  }
  card.appendChild(grid);
 }
 if(a.note){const note=document.createElement("p");note.className="appraisal-note";note.textContent=a.note;card.appendChild(note);}
 return card;
}
function renderAppraisals(w){
 const list=$("appraisalList");list.replaceChildren();
 const records=cleanAppraisals(w.appraisals,countTurns(w.history));
 $("appraisalCount").textContent=records.length+"件";
 if(!records.length){const empty=document.createElement("p");empty.className="empty-feed";empty.textContent="まだ鑑定記録がありません。物語で対象を鑑定するとここに保存されます。";list.appendChild(empty);return;}
 for(const a of records.slice().reverse())list.appendChild(appraisalCard(a,{archive:true}));
}
function appendNpcAppraisal(card,w,n){
 const matches=cleanAppraisals(w.appraisals,countTurns(w.history)).filter(a=>a.kind==="人物"&&npcKey(a.target)===npcKey(n.name)&&["success","partial"].includes(a.status)&&a.fields.length);
 if(!matches.length)return;
 const byLabel=new Map();for(const a of matches)for(const f of a.fields){
  const key=appraisalLabelKey(f.label);if(/^(?:不明|未確認|未判明|非公開|\?+|？+)$/.test(f.value)&&byLabel.has(key))continue;
  byLabel.set(key,f);
 }
 card.appendChild(appraisalCard({...matches.at(-1),fields:[...byLabel.values()].slice(-12),note:"鑑定時の記録。現在の状態は再鑑定で確認できます。"},{profile:true}));
}

