const SOCIAL_LIMIT=80, SOCIAL_REPLY_LIMIT=24, SOCIAL_REPLY_WINDOW=3;
const socialReplyDrafts=new Map();
let socialReplyTarget=null,socialScrollTimer;
const NEW_SOCIAL_KEY="__new_post__";
function socialPostKey(p){return p.kind==="player"?"player|"+p.id:p.turn+"|"+npcKey(p.author);}
function legacySocialContact(n,history){
 if(n.socialOnly||!history||/^(?:謎の|通りすがりの)?(?:男|女|男性|女性|店員|客|門番|村人|冒険者|兵士|商人|受付嬢|受付|通行人|衛兵|老人|少女|少年|店主|子供|子ども)(?:[A-ZＡ-Ｚ0-9０-９])?$/.test(n.name))return false;
 const k=npcKey(n.name);
 return storyParts(history).some(p=>tokenizeNarrative(p.story,[n]).some(t=>t.type==="dialogue"&&npcKey(t.name)===k));
}
function updateSocialContacts(next,result){
 const rawByName=new Map((Array.isArray(result.npcs)?result.npcs:[]).filter(x=>x&&typeof x.name==="string").map(x=>[npcKey(x.name),x]));
 const story=str(result.story).normalize("NFKC").toLowerCase();
 for(const n of next.info.npcs){
  const raw=rawByName.get(npcKey(n.name));
  if(n.socialOnly){n.socialContact=false;continue;}
  if(n.socialContact)continue;
  if(raw?.socialContact===true&&raw.socialOnly!==true&&story.includes(npcKey(n.name)))n.socialContact=true;
 }
}
function socialNpcCanReply(w,author){
 const n=w.info.npcs.find(x=>npcKey(x.name)===npcKey(author));
 return !!n&&n.socialContact===true&&!n.socialOnly&&!/^(死亡|故人|死去|亡くなった)(済み)?[。.!！]?$/.test((n.state||"").trim());
}
function socialContactProfiles(w){
 return w.info.npcs.filter(n=>socialNpcCanReply(w,n.name)).map(n=>({name:n.name,role:trimField(n.role,120),personality:trimField(n.personality,250),affiliation:trimField(n.affiliation,120),relationship:trimField(n.relationship,180),state:trimField(n.state,180),goal:trimField(n.goal,180),mood:n.mood,affinity:n.affinity}));
}
function cleanSocialReplies(raw,author,postTurn,maxTurn=Infinity,playerPostId=""){
 if(!Array.isArray(raw))return [];
 const result=[],ids=new Set(),playerIds=new Set(playerPostId?[playerPostId]:[]),answered=new Set(),answerCount=new Map();
 if(playerPostId)ids.add(playerPostId);
 for(const r of raw.slice(0,SOCIAL_REPLY_LIMIT*2)){
  if(!r||typeof r!=="object"||result.length>=SOCIAL_REPLY_LIMIT)continue;
  const id=trimField(r.id,80),text=trimField(r.text,240),turn=Number(r.turn);
  if(!id||ids.has(id)||!text||!Number.isInteger(turn)||turn<postTurn||turn>maxTurn)continue;
  if(r.kind==="player"){
   result.push({id,kind:"player",author:"あなた",text,turn});playerIds.add(id);ids.add(id);
  }else if(r.kind==="npc"&&playerIds.has(r.replyTo)){
   const npc=playerPostId?trimField(r.author,100):author;
   const key=r.replyTo+"|"+npcKey(npc),count=answerCount.get(r.replyTo)||0;
   if(!npc||npc==="あなた"||answered.has(key)||count>=(playerPostId?2:1))continue;
   result.push({id,kind:"npc",author:npc,text,turn,replyTo:r.replyTo});answered.add(key);answerCount.set(r.replyTo,count+1);ids.add(id);
  }
 }
 return result;
}
function cleanSocialPosts(raw,maxTurn=Infinity){
 if(!Array.isArray(raw))return [];
 const result=[],seen=new Set(),npcCount=new Map();
 for(const p of raw.slice(-SOCIAL_LIMIT*2)){
  if(!p||typeof p!=="object")continue;
  const player=p.kind==="player",id=player?trimField(p.id,80):"",author=player?"あなた":trimField(p.author,100),text=trimField(p.text,240),turn=Number(p.turn);
  if(!author||!text||!Number.isInteger(turn)||turn<(player?0:1)||turn>maxTurn||(player&&!id))continue;
  const key=player?"player|"+id:turn+"|"+npcKey(author);
  if(seen.has(key)||(!player&&(npcCount.get(turn)||0)>=2))continue;
  seen.add(key);if(!player)npcCount.set(turn,(npcCount.get(turn)||0)+1);
  result.push({kind:player?"player":"npc",...(player?{id}:{}),author,text,turn,place:trimField(p.place,100),date:trimField(p.date,100),time:trimField(p.time,100),replies:cleanSocialReplies(p.replies,author,turn,maxTurn,id)});
 }
 return result.sort((a,b)=>a.turn-b.turn).slice(-SOCIAL_LIMIT);
}
function socialThreadContext(post){return {kind:post.kind||"npc",author:post.author,text:post.text,turn:post.turn,replies:(post.replies||[]).slice(-5).map(r=>({author:r.author,text:r.text,turn:r.turn}))};}
function socialReplyCandidates(w,post,replyTo){
 const replies=post.replies||[],answered=replies.filter(r=>r.kind==="npc"&&r.replyTo===replyTo);
 if(replies.length>=SOCIAL_REPLY_LIMIT||answered.length>=(post.kind==="player"?2:1))return [];
 const seen=new Set(answered.map(r=>npcKey(r.author)));
 const eligible=post.kind==="player"?socialContactProfiles(w):socialContactProfiles(w).filter(n=>npcKey(n.name)===npcKey(post.author));
 return eligible.filter(n=>!seen.has(npcKey(n.name)));
}
function pendingSocialReplies(w){
 const turn=countTurns(w.history),list=[];
 for(const post of (w.socialPosts||[]).slice().reverse()){
  const last=(post.replies||[]).filter(r=>r.kind==="player").at(-1);
  const root=post.kind==="player"?{id:post.id,turn:post.turn,text:post.text}:null;
  const target=last||root;
  if(!target||turn-target.turn>=SOCIAL_REPLY_WINDOW)continue;
  const candidates=socialReplyCandidates(w,post,target.id);
  if(!candidates.length)continue;
  list.push({replyTo:target.id,kind:post.kind||"npc",author:post.author,eligibleAuthors:candidates.map(n=>n.name),post:socialThreadContext(post),message:target.text});
  if(list.length===3)break;
 }
 return list;
}
function addSocialResponse(w,post,replyTo,author,text,turn){
 const candidate=socialReplyCandidates(w,post,replyTo).find(n=>npcKey(n.name)===npcKey(trimField(author,100)));
 const message=trimField(text,240);
 if(!candidate||!message||!/[ぁ-んァ-ヶ一-龯]/.test(message))return false;
 if(!(post.kind==="player"&&post.id===replyTo)&&!post.replies?.some(r=>r.kind==="player"&&r.id===replyTo))return false;
 post.replies=post.replies||[];
 post.replies.push({id:uid(),kind:"npc",author:candidate.name,text:message,turn,replyTo});
 return true;
}
function applySocialReplies(base,next,raw){
 const pending=new Map(pendingSocialReplies(base).map(p=>[p.replyTo,p]));
 const turn=countTurns(base.history)+1;let count=0;
 for(const item of Array.isArray(raw)?raw:[]){
  if(count>=2||!item||typeof item.replyTo!=="string")continue;
  const p=pending.get(item.replyTo);if(!p)continue;
  const author=p.kind==="player"?trimField(item.author,100):p.author;
  if(!p.eligibleAuthors.some(n=>npcKey(n)===npcKey(author)))continue;
  const post=next.socialPosts.find(x=>(x.kind==="player"&&x.id===p.replyTo)||x.replies?.some(r=>r.id===p.replyTo&&r.kind==="player"));
  if(post&&addSocialResponse(next,post,p.replyTo,author,item.text,turn))count++;
 }
 return count;
}
