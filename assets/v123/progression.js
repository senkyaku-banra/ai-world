// Ver.12.3: local, deterministic protagonist progression. No extra AI calls.
const XP_BASE={weak:20,normal:75,strong:350,boss:1000,capture:60,training:30,quest:150,skill:75};
const XP_LABEL={weak:"格下討伐",normal:"同格討伐",strong:"格上討伐",boss:"ボス討伐",capture:"捕食",training:"修行",quest:"依頼達成",skill:"技能習得"};
const XP_GROWTH={hp:30,mp:15,str:8,vit:5,agi:5,int:5,dex:3,luk:2};
const XP_MAX_LEVEL=1000000;
function xpInt(v,max=1e12){return typeof v==="number"&&Number.isFinite(v)?Math.max(0,Math.min(max,Math.floor(v))):0;}
function xpNumber(s){const m=String(s??"").normalize("NFKC").trim().match(/^(?:Lv\.?\s*)?(\d+)(?:\s*\/\s*(\d+))?$/i);return m?{value:xpInt(Number(m[1])),max:m[2]===undefined?null:xpInt(Number(m[2]))}:null;}
function xpNeed(level){return 100*Math.max(1,level);}
function cleanXpConfig(raw){
 const n=Number(raw?.multiplier);
 const evolutions=[];const seen=new Set();
 for(const item of Array.isArray(raw?.evolutions)?raw.evolutions:[]){
  const level=xpInt(item?.level,XP_MAX_LEVEL),name=str(item?.name).trim().slice(0,80),skill=str(item?.skill).trim().slice(0,80);
  if(!level||!name||seen.has(name)||evolutions.length>=50)continue;
  seen.add(name);evolutions.push({level,name,skill});
 }
 return {enabled:raw?.enabled!==false,multiplier:Number.isFinite(n)&&n>=0.1&&n<=100?n:1,evolutions};
}
function cleanProgression(raw,player=""){
 const data=playerCardData(player),oldLevel=xpNumber(data.level),oldXp=xpNumber(data.exp);
 const level=xpInt(raw?.level??oldLevel?.value,XP_MAX_LEVEL)||0;
 const xp=xpInt(raw?.xp??oldXp?.value);
 const needed=Math.max(xpNeed(level),xpInt(raw?.needed??oldXp?.max),xp+1);
 return {level,xp,needed,last:str(raw?.last).slice(0,400)};
}
function xpEnabled(w){
 return cleanXpConfig(w.xpConfig).enabled&&!/制度なし/.test(playerCardData(w.info?.player).level);
}
function xpState(w){return cleanProgression(w.progression,w.info?.player);}
function xpAvailable(w,p=xpState(w)){
 if(!p.level)return [];
 const skills=playerCardData(w.info?.player).skills.map(s=>npcKey(s.name));
 return cleanXpConfig(w.xpConfig).evolutions.filter(e=>p.level>=e.level&&(!e.skill||skills.includes(npcKey(e.skill))));
}
function xpReplaceFields(raw,values){
 const parsed=playerStatusParts(raw),edits=[],append=[];
 for(const [key,value] of Object.entries(values)){
  const parts=parsed.parts.filter(p=>p.key===key);
  if(!parts.length){append.push(PLAYER_STATUS_LABELS[key]+"："+value);continue;}
  // Change only the value's first line, retaining unrelated continuation text.
  for(const p of parts){
   const original=parsed.source.slice(p.start,p.end),first=original.split("\n")[0],tail=original.slice(first.length);
   const suffix=first.match(/\s*$/)?.[0]||"";
   const markdown=/\*\*\s*$/.test(first)?"**":"";
   edits.push({start:p.start,end:p.end,value:String(value)+markdown+suffix+tail});
  }
 }
 let result=parsed.source;
 for(const e of edits.sort((a,b)=>b.start-a.start))result=result.slice(0,e.start)+e.value+result.slice(e.end);
 return [result,...append].filter(Boolean).join("\n");
}
function xpApplyStats(next,p,count){
 const fields={level:String(p.level),exp:p.xp+" / "+p.needed};
 const data=playerCardData(next.info.player);
 if(count>0){
  for(const [key,inc] of Object.entries(XP_GROWTH)){
   const num=xpNumber(data[key]);
   // Existing non-numeric or unknown stats are never replaced with invented values.
   if(!num)continue;
   const delta=count*inc;
   fields[key]=num.max===null?String(num.value+delta):(num.value+delta)+" / "+(num.max+delta);
  }
 }
 next.info.player=xpReplaceFields(next.info.player,fields);
}
function xpAdvance(p,amount){
 const state={...p,level:p.level||1};
 state.xp+=amount;
 let count=0;
 while(state.xp>=state.needed&&state.level<XP_MAX_LEVEL){
  state.xp-=state.needed;state.level++;count++;
  state.needed=xpNeed(state.level);
 }
 if(state.level===XP_MAX_LEVEL&&state.xp>=state.needed)state.xp=state.needed-1;
 return {state,count};
}
function xpAward(base,next,result,allow=true){
 if(!xpEnabled(base))return null;
 let p=xpState(base);
 const incoming=playerCardData(next.info.player);
 if(!p.level){
  const initial=xpNumber(incoming.level);
  if(initial?.value){p={...p,level:Math.min(initial.value,XP_MAX_LEVEL),needed:Math.max(p.needed,xpNeed(initial.value))};}
  else if(incoming.level==="制度なし")return null;
 }
 const story=str(result.story),events=[],seen=new Set();
 if(allow&&Array.isArray(result.xpEvents)){
  for(const item of result.xpEvents.slice(0,16)){
   const kind=item?.kind,evidence=str(item?.evidence).trim();
   if(!Object.hasOwn(XP_BASE,kind)||!evidence||evidence.length>200||!story.includes(evidence)||seen.has(kind))continue;
   // At most one event per category; all defeating tiers are mutually exclusive.
   if(["weak","normal","strong","boss"].includes(kind)&&events.some(e=>["weak","normal","strong","boss"].includes(e.kind)))continue;
   seen.add(kind);events.push({kind,evidence});
  }
 }
 const cfg=cleanXpConfig(base.xpConfig);
 const amount=Math.round(events.reduce((s,e)=>s+XP_BASE[e.kind],0)*cfg.multiplier);
 if(!p.level&&!amount)return null;
 const oldLevel=p.level||1,prior=new Set(xpAvailable(base,p).map(x=>x.name));
 const {state,count}=xpAdvance(p,amount);
 if(amount)state.last=events.map(e=>XP_LABEL[e.kind]).join("・")+" +"+amount+" EXP";
 next.progression=state;
 xpApplyStats(next,state,count);
 const unlocked=xpAvailable(next,state).filter(e=>!prior.has(e.name));
 return {amount,count,oldLevel,level:state.level,unlocked,reason:state.last};
}
function xpStoryContext(w){
 if(!xpEnabled(w))return "【経験値システム】無効。xpEventsは空配列。";
 const p=xpState(w),cfg=cleanXpConfig(w.xpConfig);
 return "【端末の経験値システム】"+(p.level?"確定Lv."+p.level+"、EXP "+p.xp+"/"+p.needed:"レベル未確定。世界設定の確定初期値のみplayerに記録。")+"。倍率"+cfg.multiplier+"倍。今回対象の実際に完了した成果のみxpEventsに記録。kindはweak（格下討伐）,normal（同格討伐）,strong（格上討伐）,boss（ボス討伐）,capture（魔物捕食）,training（修行完了）,quest（依頼達成）,skill（新規技能習得）。evidenceは今回storyの成果を明示する連続原文。分類ごと1件、討伐は最も該当する1分類のみ。単なる会話・質問・鑑定・移動・失敗・予定・回想・過去の報酬は空配列。経験値とレベルアップは端末が計算するため、AIは既存レベル/EXPを変更せず、今回の確定結果としてレベルアップを描写しない。数値のHP/MP/筋力/耐久力/敏捷性/知力/器用さ/幸運は既存値を保ち実際の負傷等だけ変更する。進化は本人が選択して条件を満たす場合だけ実行。進化条件："+JSON.stringify(cfg.evolutions)+"。";
}
function xpEditorLoad(w){
 const c=defaultXpConfig(w);
 $("editorXpEnabled").checked=c.enabled;$("editorXpMultiplier").value=c.multiplier;
 $("editorXpEvolution").value=c.evolutions.map(e=>[e.level,e.name,e.skill].filter(Boolean).join("｜")).join("\n");
}
function xpEditorRead(){
 const multiplier=Number($("editorXpMultiplier").value);
 if(!Number.isFinite(multiplier)||multiplier<.1||multiplier>100)throw Error("経験値倍率は0.1〜100で入力してください。");
 const evolutions=[];
 for(const line of $("editorXpEvolution").value.trim().split("\n").filter(x=>x.trim())){
  const [lv,name,skill,...extra]=line.split(/[|｜]/).map(s=>s.trim());
  if(!/^\d+$/.test(lv)||Number(lv)<1||Number(lv)>XP_MAX_LEVEL||!name||name.length>80||extra.length||str(skill).length>80)throw Error("進化条件は「10｜ホブゴブリン｜必要スキル（任意）」の形式で入力してください。");
  if(evolutions.some(e=>e.name===name)||evolutions.length>=50)throw Error("進化先の重複または50件超過を確認してください。");
  evolutions.push({level:Number(lv),name,skill:skill||""});
 }
 return cleanXpConfig({enabled:$("editorXpEnabled").checked,multiplier,evolutions});
}
function xpRender(w,panel){
 if(!xpEnabled(w))return;
 const p=xpState(w),c=cleanXpConfig(w.xpConfig);
 const el=(tag,cls,txt)=>{const n=document.createElement(tag);n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
 const box=el("section","xp-panel"),top=el("div","xp-top");
 top.append(el("strong","","Lv. "+(p.level||"未確定")),el("span","","EXP ×"+c.multiplier));box.append(top);
 const meter=el("progress","xp-meter");meter.max=p.needed;meter.value=p.xp;meter.setAttribute("aria-label","次のレベルまでの経験値");box.append(meter,el("div","xp-caption",p.xp+" / "+p.needed+" EXP"));
 if(p.last)box.append(el("p","small",p.last));
 const avail=xpAvailable(w,p);if(avail.length)box.append(el("p","xp-evolution","進化候補："+avail.map(e=>e.name).join("・")+"（物語で選択）"));
 const details=el("details",""),summary=el("summary","","経験値・レベルを手動編集");
 const form=el("div","xp-form"),field=(label,value,min,max)=>{const l=el("label","",label),i=el("input","");i.type="number";i.min=min;i.max=max;i.step="1";i.value=value;l.append(i);form.append(l);return i;};
 const lv=field("レベル",p.level||1,1,XP_MAX_LEVEL),xp=field("現在EXP",p.xp,0,1e12);
 const save=makeButton("変更を保存（通信なし）","secondary",()=>xpManual(lv.value,xp.value));save.disabled=busy||storageBlocked;form.append(save,el("p","small","手動編集は能力値を変えません。設定した経験値が必要EXPに達する場合は自動繰り上げせず警告します。"));
 details.append(summary,form);box.append(details);panel.append(box);
}
async function xpManual(levelValue,xpValue){
 const w=current();if(!w||busy||saving||storageBlocked||!xpEnabled(w))return;
 const level=Number(levelValue),xp=Number(xpValue),old=xpState(w);
 const needed=level===old.level?old.needed:xpNeed(level);
 if(!Number.isInteger(level)||level<1||level>XP_MAX_LEVEL||!Number.isInteger(xp)||xp<0||xp>=needed){status("レベルは1〜"+XP_MAX_LEVEL+"、経験値は0〜"+(needed-1)+"で入力してください。");return;}
 const next=clone(w);next.progression={level,xp,needed,last:"手動編集"};xpApplyStats(next,next.progression,0);next.draft=$("action").value;
 if(await replaceCurrent(w,next)){syncGame(next);status("経験値とレベルを保存しました。（AI通信なし）");}
}
let xpAudio=null,xpNoticeTimer;
function xpUnlockSound(){
 if(!db.audio?.enabled)return;
 try{const C=window.AudioContext||window.webkitAudioContext;if(C){xpAudio ||= new C();if(xpAudio.state==="suspended")xpAudio.resume().catch(()=>{});}}catch(e){}
}
function xpNotify(out){
 if(!out||(!out.amount&&!out.unlocked.length))return;
 const n=$("xpNotice");clearTimeout(xpNoticeTimer);n.textContent=(out.count?"LEVEL UP!! Lv."+out.oldLevel+" → "+out.level+" ／ ":"")+(out.amount?"+"+out.amount+" EXP":"")+(out.unlocked.length?" ／ 進化解放："+out.unlocked.map(e=>e.name).join("・"):"");n.hidden=false;n.classList.toggle("xp-up",!!out.count);
 xpNoticeTimer=setTimeout(()=>{n.hidden=true;},5000);
 if(out.count&&db.audio?.enabled&&xpAudio?.state==="running"){
  try{const now=xpAudio.currentTime,o=xpAudio.createOscillator(),g=xpAudio.createGain();o.type="sine";o.frequency.setValueAtTime(640,now);o.frequency.exponentialRampToValueAtTime(1250,now+.16);g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(.08*(db.audio.volume??.8),now+.035);g.gain.exponentialRampToValueAtTime(.001,now+.3);o.connect(g);g.connect(xpAudio.destination);o.start(now);o.stop(now+.31);}catch(e){}
 }
}
function defaultXpConfig(w){
 if(w?.xpConfig)return cleanXpConfig(w.xpConfig);
 return /^魔物転生(?:\s|～|$)/.test(str(w?.title))?xpMonsterConfig():cleanXpConfig();
}
function xpMonsterConfig(){
 return cleanXpConfig({enabled:true,multiplier:3,evolutions:[[10,"ホブゴブリン"],[25,"ゴブリンロード"],[40,"オーガ"],[60,"鬼人"],[80,"魔神鬼"],[100,"魔王"],[150,"魔神"]].map(([level,name])=>({level,name}))});
}
function xpPreset(){xpEditorLoad({xpConfig:xpMonsterConfig()});}
