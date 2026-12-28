
// Local refreshes: no requestAI, no usage increment, no story advancement.
function localRefreshPlayerField(label,value){
 const key=playerStatusKey(str(label).normalize("NFKC").trim()),v=str(value).normalize("NFKC").trim().replace(/[。.]$/,"");
 if(!key||!v||playerStatusUncertain(v)||/[?？「」『』\n]|(?:かもしれ|と思われ|推測|予定|候補|不明|未確定|未確認|おそらく|仮|予想)/.test(v))return null;
 if(key==="level"&&!/^(?:Lv\.?\s*)?\d{1,9}$|^(?:制度なし)$/.test(v))return null;
 if(key==="age"&&!/^\d{1,5}(?:歳)?$/.test(v))return null;
 if(["hp","mp","exp"].includes(key)&&!/^\d{1,12}(?:\s*\/\s*\d{1,12})?$/.test(v))return null;
 if(key==="rank"&&!/^[\p{L}\p{N}・\-]{1,25}$/u.test(v))return null;
 if(["name","job","title"].includes(key)&&v.length>60)return null;
 if(key==="name"&&!isPersonalNpcName(v))return null;
 return {key,label:PLAYER_STATUS_LABELS[key],value:v};
}
function localRefreshSkill(label,value){
 if(!/^(?:能力|スキル|技能|特技|固有スキル|特殊能力)$/.test(str(label).trim()))return null;
 const pieces=str(value).split(/[｜|]/),name=pieces.shift().trim(),detail=pieces.join("｜").trim();
 if(!name||name.length>45||/^(?:なし|無し|未習得|該当なし|ない|特になし)$/.test(name)||playerStatusUncertain(name)||/[「」『』?？\n、,／]|(?:かもしれ|未確認|不明|候補|予定|推測|習得可能)/.test(name))return null;
 if(detail.length>160)return null;
 return {name,detail,kind:/能力/.test(label)?"能力":/技能|特技/.test(label)?label:"スキル"};
}
function localPlayerProposal(w){
 const old=str(w.info?.player),data=playerCardData(old),parts=storyParts(str(w.history)).filter(p=>p.action!==undefined),latest=parts.at(-1),turn=parts.length;
 if(!latest)return {player:old,changes:[]};
 const fields=new Map(),conflicts=new Set(),skills=new Map(),skillConflicts=new Set();
 function add(label,value){
  const f=localRefreshPlayerField(label,value);
  if(f){const before=fields.get(f.key);if(before&&before.value!==f.value)conflicts.add(f.key);else fields.set(f.key,f);return;}
  const s=localRefreshSkill(label,value);if(s){const k=npcKey(s.name),prior=skills.get(k);if(prior&&prior.detail&&s.detail&&prior.detail!==s.detail)skillConflicts.add(k);else skills.set(k,prior?.detail?prior:s);}
 }
 // Only explicit protagonist status blocks in the latest narrative, not another character's dialogue.
 const body=str(latest.story).normalize("NFKC");
 let inBlock=false;
 for(const line of body.split("\n")){
  const l=line.trim();
  if(/^(?:【|\[)?(?:主人公|あなた)(?:の)?(?:ステータス|鑑定結果)(?:】|\])?[:：]?$/.test(l)){inBlock=true;continue;}
  if(!l){if(inBlock)inBlock=false;continue;}
  if(!inBlock)continue;
  const m=l.match(/^(?:[-・*]\s*)?(?:\*\*)?([^:：]{1,22})(?:\*\*)?[:：]\s*(.{1,200})$/);
  if(!m){inBlock=false;continue;}
  const label=m[1].replace(/\*\*/g,"").trim();
  if(!playerStatusKey(label)&&!/^(?:能力|スキル|技能|特技|固有スキル|特殊能力)$/.test(label)){inBlock=false;continue;}
  add(label,m[2].replace(/\*\*$/,"").trim());
 }
 // Explicit protagonist-only prose. Never use a third-person character's number.
 for(const m of body.matchAll(/(?:^|[。\n、])\s*(?:あなた|主人公)の(レベル|年齢|冒険者ランク|ランク|HP|MP|経験値)(?:は|が|[:：])\s*([A-Za-z0-9一-龯ぁ-んァ-ヶー・\/ .]{1,25}?)(?:(?:となった|に上がった|に下がった|になった|となっている|である|です|だ)(?=[。！\n、]|$)|[。\n]|$)/g))add(m[1],m[2]);
 // Structured appraisal from this same turn, with a verified player target.
 for(const a of cleanAppraisals(w.appraisals,turn)){
  if(a.turn!==turn||a.kind!=="主人公"||!["success","partial"].includes(a.status))continue;
  const target=npcKey(a.target),player=npcKey(data.name);
  if(!["主人公","あなた","自分","プレイヤー","自分自身","主人公本人"].includes(target)&&(!player||target!==player))continue;
  for(const f of a.fields)add(f.label,f.value);
 }
 const changes=[],edits=[],append=[],parsed=playerStatusParts(old);
 for(const [key,f] of fields){
  if(xpEnabled(w)&&xpState(w).level&&["level","exp"].includes(key))continue;
  if(conflicts.has(key)||data[key]===f.value)continue;
  if(key==="name"&&data.name&&!playerStatusUncertain(data.name))continue;
  // Preserve unparsed multi-line content rather than deleting it.
  const existing=parsed.parts.filter(p=>p.key===key);
  if(existing.some(p=>p.value.includes("\n")))continue;
  if(existing.length){for(const p of existing){const raw=parsed.source.slice(p.start,p.end),trailing=raw.match(/\s*$/)?.[0]||"";edits.push({start:p.start,end:p.end,value:f.value+trailing});}}
  else append.push(f.label+"："+f.value);
  changes.push(f.label+"："+(data[key]||"未確認")+" → "+f.value);
 }
 const existingSkills=new Set(data.skills.map(s=>npcKey(s.name)));
 for(const [key,s] of skills){if(skillConflicts.has(key)||existingSkills.has(key)||existingSkills.size>=40)continue;existingSkills.add(key);append.push(s.kind+"："+s.name+(s.detail?"｜"+s.detail:""));changes.push("能力・スキル追加："+s.name);}
 if(!changes.length)return {player:old,changes};
 let player=parsed.source;for(const x of edits.sort((a,b)=>b.start-a.start))player=player.slice(0,x.start)+x.value+player.slice(x.end);
 return {player:[player,...append].filter(Boolean).join("\n"),changes};
}
async function refreshLocalPlayer(){
 const w=current();if(!w||busy||storageBlocked)return;
 const {player,changes}=localPlayerProposal(w);
 if(!changes.length){status("主人公を照合しました。明確な更新候補はありません。（AI通信なし）");return;}
 if(!confirm("主人公の最新記録を更新しますか？\n\n"+changes.join("\n")))return;
 const next=clone(w);next.info.player=player;next.draft=$("action").value;
 next.revisionNote=("ユーザーが主人公の確定ステータスを端末で照合・更新。今回の主人公情報を古い記録より優先する。 "+str(next.revisionNote)).slice(0,1600);
 if(await replaceCurrent(w,next)){syncGame(next);status("主人公の情報を更新しました。（AI通信なし）");}
}
function localNpcProposal(w){
 const existing=w.info?.npcs||[],npcs=clone(existing),changes=[],blocked=blockedNpcKeys(w),player=npcKey(playerCardData(w.info?.player).name);
 const parts=storyParts(str(w.history)),known=new Set([...existing,...(w.plannedNpcs||[])].map(n=>npcKey(n.name))),seen=new Set(),turn=countTurns(w.history);
 const excluded=name=>{const k=npcKey(name);return !k||k===player||blocked.has(k)||[...blocked].some(b=>planNameKey(b)===planNameKey(name))||!isPersonalNpcName(name);};
 function register(name,evidence,plan){
  if(changes.length>=20||excluded(name))return;
  const canonical=plan?.name||name,key=npcKey(canonical);if(excluded(canonical)||seen.has(key))return;
  const old=resolveDialogueNpc(npcs,canonical);if(!old&&npcs.some(n=>planNameKey(n.name)===planNameKey(canonical)||planAliasNames(n.name).some(a=>planNameKey(a)===planNameKey(canonical))))return;if(old&&!old.socialOnly)return;
  if(old&&excluded(old.name))return;
  if(!old&&npcs.length>=150)return;
  seen.add(key);
  if(old){old.socialOnly=false;old.socialContact=true;if(!old.relationship)old.relationship="遭遇済み";changes.push(old.name+"：直接遭遇を反映");return;}
  const record=cleanNpc(plan?plannedNpcRecord(plan,{relationship:"遭遇済み",state:"名前が判明",socialContact:true}):{name:canonical,relationship:"遭遇済み",state:"名前が判明",socialContact:true});
  if(record){assignNpcVoice(record);npcs.push(record);changes.push(record.name+"：図鑑登録"+(plan?"（事前設定を使用）":"")+"\n根拠："+str(evidence).slice(0,100));}
 }
 // Planned characters need the same verified encounter rule as ordinary story play.
 for(const p of pendingPlans(w)){const evidence=priorPlanEvidence(w,p,true);if(evidence)register(p.name,evidence,p);}
 // Named self-introductions already in saved story. No merely mentioned names.
 for(const part of parts.slice(-160).reverse()){
  for(const [,intro] of extractNamedIntroductions(part.story,known)){
   if(excluded(intro.name))continue;
   const plan=matchPlanName(w,intro.name);
   if(plan&&!planEncounterEvidence(w,part.story,plan,true))continue;
   register(plan?.name||intro.name,intro.evidence,plan);
  }
 }
 // Existing profiles: only latest verified appraisal, exact target, fill previously unknown
 // objective fields. Never overwrite hand-edited personality, appearance, images, affinity.
 const updates=new Map(),conflicts=new Set();
 for(const a of cleanAppraisals(w.appraisals,turn)){
  if(a.turn!==turn||a.kind!=="人物"||!["success","partial"].includes(a.status))continue;
  const n=npcs.find(x=>npcKey(x.name)===npcKey(a.target));if(!n||n.socialOnly||excluded(n.name))continue;
  for(const f of a.fields){
   const label=str(f.label).trim(),value=str(f.value).trim(),field=/^(?:職業|役割|職業・役割)$/.test(label)?"role":/^(?:所属|所属組織)$/.test(label)?"affiliation":"";
   if(!field||value.length>150||playerStatusUncertain(value)||/[?？\n]|(?:推測|かもしれ|未確認|不明|予定)/.test(value)||!playerStatusUncertain(n[field]))continue;
   const k=npcKey(n.name)+"|"+field,prior=updates.get(k);if(prior&&prior.value!==value)conflicts.add(k);else updates.set(k,{n,field,value,label});
  }
 }
 for(const [k,u] of updates){if(conflicts.has(k)||changes.length>=20)continue;u.n[u.field]=u.value;changes.push(u.n.name+"："+u.label+" → "+u.value);}
 return {npcs,changes};
}
async function refreshLocalNpcs(){
 const w=current();if(!w||busy||storageBlocked)return;
 const {npcs,changes}=localNpcProposal(w);
 if(!changes.length){status("キャラクター図鑑を照合しました。明確な更新候補はありません。（AI通信なし）");return;}
 if(!confirm("過去の遭遇・最新の鑑定記録を図鑑に反映しますか？\n\n"+changes.join("\n\n")+"\n\n立ち絵・手動設定は維持します。"))return;
 const next=clone(w);next.info.npcs=npcs;next.draft=$("action").value;
 if(await replaceCurrent(w,next)){syncGame(next);status("キャラクター図鑑を更新しました。（AI通信なし）");}
}

