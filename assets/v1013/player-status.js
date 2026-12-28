// 主人公ステータス：保存済み文字列の読み取り・更新・カード描画。
// 保存形式は従来の info.player (string) のまま。
const PLAYER_STATUS_LABELS={name:"名前",age:"年齢",rank:"ランク",level:"レベル",job:"職業・役割",title:"称号",hp:"体力・HP",mp:"MP",exp:"経験値",str:"筋力",vit:"耐久力",agi:"敏捷性",int:"知力",dex:"器用さ",luk:"幸運"};
function playerStatusKey(label){
 const key=label.toUpperCase().replace(/\.$/,"");
 if(/^(?:主人公(?:の)?名前|主人公名|主人公|名前|氏名)$/.test(key))return "name";
 if(key==="年齢")return "age";
 if(/^(?:冒険者ランク|所属ランク|現在のランク|ランク|等級|階級|RANK)$/.test(key))return "rank";
 if(/^(?:現在のレベル|レベル|LV|LEVEL)$/.test(key))return "level";
 if(/^(?:職業・役割|職業|役割|クラス|ジョブ)$/.test(key))return "job";
 if(key==="称号")return "title";
 if(/^(?:体力・HP|HP・体力|体力|HP)$/.test(key))return "hp";
 if(key==="MP")return "mp";
 if(/^(?:経験値|EXP|XP)$/.test(key))return "exp";
 for(const [k,re] of Object.entries({str:/^(?:筋力|STR)$/,vit:/^(?:耐久力|VIT)$/,agi:/^(?:敏捷性|AGI)$/,int:/^(?:知力|INT)$/,dex:/^(?:器用さ|DEX)$/,luk:/^(?:幸運|LUK)$/}))if(re.test(key))return k;
 return "";
}
function playerStatusUncertain(value){
 return !str(value).trim()||/^(?:不明|未設定|未確定|未判明|未確認|情報なし|記載なし|変更なし|変化なし|更新なし|同上|[―—ー-]+)[。.]?$/.test(str(value).trim());
}
function playerStatusParts(raw){
 const source=str(raw).replace(/\r\n?/g,"\n").trim();
 const labels="主人公(?:の)?名前|主人公名|主人公|名前|氏名|年齢|能力・スキル|スキル・能力|固有スキル|特殊能力|特殊技能|習得スキル|保有スキル|スキル一覧|能力一覧|スキル|能力|技能|特技|冒険者ランク|所属ランク|現在のランク|ランク|等級|階級|RANK|現在のレベル|レベル|LV\\.?|LEVEL|職業・役割|職業|役割|クラス|ジョブ|称号|体力・HP|HP・体力|体力|HP|MP|経験値|EXP|XP|筋力|STR|耐久力|VIT|敏捷性|AGI|知力|INT|器用さ|DEX|幸運|LUK|現在地|日時|日付|時刻|所持金|所持品|装備|種族|性別|状態|その他";
 const pattern=new RegExp("(?:^|[\\n、,，;；])[ \\t\\u3000]*(?:[-・*][ \\t\\u3000]*)?(?:\\*\\*)?("+labels+")(?:\\*\\*)?[ \\t\\u3000]*[:：][ \\t\\u3000]*(?:\\*\\*)?","gi");
 const matches=[...source.matchAll(pattern)];
 return {source,parts:matches.map((m,i)=>{
  const start=m.index+m[0].length,end=matches[i+1]?.index??source.length;
  return {label:m[1],key:playerStatusKey(m[1]),start,end,value:source.slice(start,end).trim().replace(/\*\*$/,"").trim()};
 })};
}
function playerCardData(raw){
 const {parts}=playerStatusParts(raw);
 const result={name:"",age:"",rank:"",level:"",job:"",title:"",hp:"",mp:"",exp:"",str:"",vit:"",agi:"",int:"",dex:"",luk:"",skills:[]};
 const seen=new Set();
 const unknown=/^(?:不明|未設定|未確定|未判明|なし|無し|未習得|該当なし|ない|特になし|[―—ー-]+)$/;
 for(const {label,key,value} of parts){
  if(!value)continue;
  if(key){
   const field=value.split("\n")[0].trim();
   if(!playerStatusUncertain(field)&&(!result[key]||playerStatusUncertain(result[key])))result[key]=field;
   continue;
  }
  if(!/能力|スキル|技能|特技/.test(label))continue;
  const entries=value.split(/\n+/).flatMap(line=>/[｜|：:]/.test(line)?[line]:line.split(/[／、,，]/)).map(v=>v.trim().replace(/^(?:[-・*]|\d+[.．、)])\s*/,"")).filter(Boolean);
  for(const item of entries){
   if(unknown.test(item)||playerStatusUncertain(item))continue;
   const [title,...detailParts]=item.split(/[｜|：:]/);
   const name=title.trim(),detail=detailParts.join("：").trim();
   if(!name||seen.has(name)||result.skills.length>=40)continue;
   seen.add(name);
   result.skills.push({name,detail,kind:/能力/.test(label)&&!/スキル/.test(label)?"能力":/技能|特技/.test(label)?label:"スキル"});
  }
 }
 return result;
}
// Keep established status fields if an AI response omits them or says they are unknown.
// The original text format remains compatible with all previous save slots.
function mergePlayerStatus(previous,incoming){
 const {source,parts}=playerStatusParts(incoming);
 if(!source||playerStatusUncertain(source))return str(previous);
 const old=playerCardData(previous),fresh=playerCardData(source),edits=[],append=[];
 for(const [key,label] of Object.entries(PLAYER_STATUS_LABELS)){
  if(playerStatusUncertain(old[key])||!playerStatusUncertain(fresh[key]))continue;
  const part=parts.find(p=>p.key===key&&playerStatusUncertain(p.value));
  if(part)edits.push({start:part.start,end:part.end,value:old[key]});
  else append.push(label+"："+old[key]);
 }
 // If the response omits all skills, preserve known skills unless it explicitly confirms none.
 const skillParts=parts.filter(p=>/能力|スキル|技能|特技/.test(p.label));
 if(!fresh.skills.length&&old.skills.length&&!skillParts.some(p=>/^(?:なし|無し|未習得|該当なし|ない|特になし)[。.]?$/.test(p.value))){
  for(const skill of old.skills)append.push(skill.kind+"："+skill.name+(skill.detail?"｜"+skill.detail:""));
 }
 let merged=source;
 for(const edit of edits.sort((a,b)=>b.start-a.start))merged=merged.slice(0,edit.start)+edit.value+merged.slice(edit.end);
 return [merged,...append].filter(Boolean).join("\n");
}
function renderPlayerCards(w){
 const panel=$("playerInfo"),raw=str(w.info?.player),data=playerCardData(raw);
 const gacha=cleanGacha(w.gacha);
 for(const s of [...gacha.skills].reverse()){data.skills=data.skills.filter(v=>gachaKey(v.name)!==gachaKey(s.name));data.skills.unshift({name:s.name,detail:s.detail,kind:s.rarity+" ・ ガチャ",rarity:s.rarity});}
 panel.replaceChildren();
 const refresh=makeButton("↻ 主人公を更新（通信なし）","secondary",refreshLocalPlayer);refresh.disabled=busy||storageBlocked;panel.appendChild(refresh);xpRender(w,panel);
 const el=(tag,cls,value)=>{const node=document.createElement(tag);node.className=cls;if(value!==undefined)node.textContent=value;return node;};
 const identity=el("div","player-card-identity"),bonuses=gearTotal(w);
 for(const [key,label] of Object.entries(PLAYER_STATUS_LABELS)){
  if(xpEnabled(w)&&["level","exp"].includes(key))continue;
  const value=data[key]||(["name","age","rank","level"].includes(key)?"未確定":"");
  if(!value)continue;
  const field=el("div","player-card-field");
  field.dataset.statusKey=key;
  field.append(el("span","player-card-label",label),el("strong","player-card-value",gearEffective(value,key,bonuses)||value));
  if(bonuses[key])field.append(el("small","gear-bonus","基礎 "+value+" ／ 装備 "+(bonuses[key]>0?"+":"")+bonuses[key]));
  identity.appendChild(field);
 }
 panel.appendChild(identity);
 const heading=el("h4","player-card-heading","能力・スキル");
 panel.appendChild(heading);
 const grid=el("div","player-skill-grid");
 for(const skill of data.skills){
  const card=el("article","player-skill-card"),icon=el("span","player-skill-icon","✦"),body=el("div","player-skill-body");
  if(skill.rarity){card.classList.add("gacha-skill");card.dataset.rarity=skill.rarity;}
  icon.setAttribute("aria-hidden","true");
  body.append(el("span","player-skill-kind",skill.kind),el("strong","player-skill-name",skill.name));
  if(skill.detail)body.appendChild(el("p","player-skill-detail",skill.detail));
  card.append(icon,body);grid.appendChild(card);
 }
 if(!data.skills.length)grid.appendChild(el("p","player-card-empty","まだ判明している能力・スキルはありません。物語で判明すると表示されます。"));
 panel.appendChild(grid);
 if(raw){const details=el("details","player-card-original"),summary=el("summary","","詳細ステータス・元の記録");details.append(summary,el("div","player-card-raw",raw));panel.appendChild(details);}
}



