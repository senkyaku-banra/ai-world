function validResult(obj){
return obj&&typeof obj==="object"&&!Array.isArray(obj)&&typeof obj.story==="string"&&obj.story.trim()&&/[ぁ-んァ-ヶ一-龯]/.test(obj.story);
}
function partialResult(obj){
return !["memory","player","party","quests","world"].every(k=>typeof obj[k]==="string")||!Array.isArray(obj.npcs);
}
function repairJson(text){
let output="";
let inside=false;
let escaped=false;

for(const ch of text){
if(inside){
if(escaped){
output+=ch;
escaped=false;
}else if(ch==="\\"){
output+=ch;
escaped=true;
}else if(ch==='"'){
output+=ch;
inside=false;
}else if(ch.charCodeAt(0)<32){
output+=JSON.stringify(ch).slice(1,-1);
}else{
output+=ch;
}
}else{
if(ch==='"')inside=true;
output+=ch;
}
}

let fixed="";
inside=false;
escaped=false;

for(let i=0;i<output.length;i++){
const ch=output[i];

if(inside){
fixed+=ch;

if(escaped){
escaped=false;
}else if(ch==="\\"){
escaped=true;
}else if(ch==='"'){
inside=false;
}
}else{
if(ch==='"'){
inside=true;
fixed+=ch;
}else if(ch===","){
let j=i+1;

while(j<output.length&&/\s/.test(output[j]))j++;

if(output[j]!=="}"&&output[j]!=="]"){
fixed+=ch;
}
}else{
fixed+=ch;
}
}
}

return fixed;
}

function parseReply(reply){
const cleaned=reply.trim()
.replace(/^\uFEFF/,"")
.replace(/^```(?:json)?\s*/i,"")
.replace(/\s*```$/,"");

const candidates=[cleaned];

const start=cleaned.indexOf("{");
const end=cleaned.lastIndexOf("}");

if(start>=0&&end>start){
candidates.push(cleaned.slice(start,end+1));
}

for(const candidate of candidates){
for(const text of [candidate,repairJson(candidate)]){
try{
const obj=JSON.parse(text);

if(validResult(obj)){
return obj;
}
}catch(e){}
}
}

throw new Error(
"AIの出力形式が崩れました。\n物語・記憶・図鑑は変更していません。\n入力内容は保持されています。もう一度お試しください。"
);
}

async function requestAI(password,message){
const retryable=[502,503,504];

for(let attempt=0;attempt<3;attempt++){

refreshUsage();

if(db.usage.count>=db.limit){
throw new Error("本日の送信上限に達しました。");
}

db.usage.count++;

if(!persist()){
db.usage.count--;
throw new Error("保存できないため通信を停止しました。");
}

refreshUsage();

const controller=new AbortController();

const timer=setTimeout(()=>{
controller.abort();
},60000);

let response;

try{
response=await fetch(api,{
method:"POST",
headers:{"Content-Type":"application/json"},
body:JSON.stringify({password,message}),
signal:controller.signal
});

}catch(e){
if(e.name==="AbortError"){
throw new Error(
"通信がタイムアウトしました。\n入力内容は保持されています。"
);
}

throw new Error(
"通信に失敗しました。\nインターネット接続を確認してください。"
);

}finally{
clearTimeout(timer);
}

if(response.status===429){
throw new Error(
"AI側の利用制限に達しました。\n時間を置いて再開してください。"
);
}

if(response.status===401||response.status===403){
throw new Error("通信設定のパスワードを確認してください。");
}

if(retryable.includes(response.status)&&attempt<2){

const seconds=attempt===0?3:6;

status(
"AIサーバーが混雑しています。\n"+
seconds+"秒後に自動再通信します。"+
"（"+(attempt+1)+"/2）"
);

await sleep(seconds*1000);
status("AIに再接続しています…");
continue;
}

if(!response.ok){
throw new Error(
"通信エラー："+response.status+
"\n入力内容は保持されています。"
);
}

let data;

try{
data=await response.json();
}catch(e){
throw new Error("AIの応答を読み込めませんでした。");
}

if(data.error){
const code=Number(data.error.code);

if(code===429){
throw new Error("AI側の利用制限に達しました。時間を置いてください。");
}

if(retryable.includes(code)&&attempt<2){
const seconds=attempt===0?3:6;

status(
"AIサーバーが混雑しています。\n"+
seconds+"秒後に自動再通信します。"
);

await sleep(seconds*1000);
continue;
}

throw new Error("AI側でエラーが発生しました。入力内容は保持されています。");
}

const reply=data.candidates?.[0]?.content?.parts
?.filter(p=>!p.thought)
.map(p=>p.text||"").join("\n")
||data.reply||data.text;

if(typeof reply!=="string"||!reply.trim()){
throw new Error(
"AIの返答を取得できませんでした。\n入力内容は保持されています。"
);
}

return reply;
}

throw new Error("再通信の上限に達しました。時間を置いてください。");
}

function buildMessage(w,action,regenerate=false){
const away=w.autonomous&&w.lastActive?Math.min(1440,Math.floor((Date.now()-w.lastActive)/60000)):0;
const npcContext=w.info.npcs.map(({portrait,expressions,portraitError,portraitAttemptAt,...n})=>({...n,speakerId:speakerIdFor(n.name)}));


return `
あなたは自由度の高いAI RPGのゲームマスターです。

【絶対ルール】
・物語、会話、記録は必ず日本語。
・英語の文章を使用しない。
・説明は簡潔に。単純な質問なら直接の答え1文だけでもよい。物語の進展が必要な場合は原則3文程度、必要な結果を伝えるために増やしてよい。
・プレイヤーの行動や意思を勝手に決めない。
・NPCは性格、目的、意思を持ち自律的に行動する。ただし自律性とは主人公への常時反応ではない。主人公と無関係な仕事、生活、仲間、目的も持ち、必要な時だけ関わる。
・人物名、人数、所属、関係性を混同しない。
・過去の重要な出来事を維持する。
・登録済みNPCの死亡や離脱も図鑑に記録し、人物自体は消さない。
・初対面のNPCは、自然な自己紹介ができる場面なら本人から自分の固有名を名乗らせる。主人公に名前を尋ねる行動を強制しない。店員・通行人など一時的な人物や、名乗りを拒む人物に無理に名前を与えない。
・一度名乗った人物に毎回自己紹介をさせない。名乗りが不自然な状況では次の自然な機会まで待つ。
・名前が判明するまでは地の文・セリフの話者名を「受付嬢」「兵士」等の役割で統一し、npcsには出さない。AIだけが知る名前を先に地の文、話者ラベル、記憶、SNS等に出さない。明かされない限り匿名のまま。肩書、役割、番号、仮の識別名は人物名として登録しない。
・新規図鑑登録は本人の自己紹介を優先し、他者の紹介・明示的な名前の判明・正当な鑑定結果・プレイヤーがすでに知る設定上の名前でも可。名乗りや判明の発言・描写をstory本文に実際に書き、nameSourceとnameEvidenceを付ける。名前を話者ラベルに書くだけでは判明扱いにしない。登録は固有名のみ、役割や敬称を付けない。
・再会したNPCには以前の名前を使用する。同一人物を敬称・愛称・別表記・肩書だけの違いで新規登録しない。別人である根拠がある場合のみ新規登録する。
・不明な情報は不明とする。
・確定済みの人物設定を理由なく変更しない。
・仲間の加入、離脱、死亡を正確に管理する。
・所持金や所持品は実際の出来事に合わせて更新する。
・世界情勢は時間経過と出来事に応じて自然に変化する。
・世界設定を無視した展開を勝手に作らない。
・既存の重要な記憶を省略しない。
・NPC同士にも目的、関係、恋愛、対立、成長、所属の変化がある。プレイヤーの見ていない場所でも自然な範囲で進展する。
・物語の主視点は主人公の現在地と実際に交わる出来事。遠方・別世界・別の階層にいる人物は、今回の行動に具体的な影響を及ぼす重要な出来事、本人との実際の通信・接触、またはプレイヤーがその人物の様子を明示的に求めた場合以外、本文へ割り込ませない。遠方の独り言・実況・感想は描写しない。
・監視、観察、見守る能力や設定があっても、それだけで主人公の全行動を知る権限や、毎回コメント・介入・叱責する理由にはならない。世界設定上実際に知覚できる範囲のみ知る。見守っている人物の設定は維持するが、主人公の日常行動への反応は省略する。
・過去に同じ人物が何度も登場・発言・投稿したことは、その人物を今回も登場させる理由ではない。既存の記憶やSNSの反復パターンを引き継がず、状況に変化がなければ発言・感情・関係の進展を強制しない。
・主人公の自由な選択や寄り道を尊重する。必要のない説教、妨害、行動への評価、監視者の反応を挿入しない。同席している人物も発言する必然性がなければ沈黙してよい。重要な介入、自然な出会い、仲間との会話、約束、電話等は引き続き許可する。
・NPCの会話行は「人物名「セリフ」」の形式（名前＋かぎ括弧）で、地の文と改行して区別する。
・dialogueMoodsには実際の発言を出現順に1、2、3…と記録する。nameは登録済み人物の正式名、speakerIdは登録済み人物の指定IDをそのまま使用する（新規・未登録・匿名人物は空文字）。quoteはstoryにあるセリフのかぎ括弧「」を含む完全な原文を一字も変えずにコピーする。同一のquoteが複数回出る場合はoccurrenceにその引用の出現順（1から）を指定する。moodは通常・笑顔・怒り・悲しみ・驚きから、その発言時の感情を選ぶ。発言者不明の引用や地の文は含めない。会話がなければ空配列。
・鑑定・解析・ステータス表示・能力確認などは物語内の情報取得行動として処理し、会話や「要求した」という描写だけで終わらせない。明示的な情報取得の要求では必ずappraisalsに1〜3件の結果を出す。対象が直前の文脈から特定できるならその正確な名前を使う。
・鑑定は作品ジャンルに合わせる。人物なら職業・役割、能力・技能・スキル、得意武器・武器適性、特徴・所属など、判明していてその世界に実在する項目を選ぶ。戦国なら武勇・兵法・適性、現代なら職業・資格・得意分野など。数値や魔法、レベルや希少度が存在しない世界に強制追加しない。武器・防具・道具は名称・種類・性能・用途・条件・効果、スキル単体なら名称・効果・発動条件・習熟度など適切な項目にする。
・appraisalsの各 fields は見出しlabelと実際の結果valueの配列で、質問された項目（得意武器やスキルなど）を必ず優先して含める。鑑定能力や設定により判断できない情報は「不明」とする。鑑定の成否が設定に合うように判定し、成功時は判明した値、部分成功は判明分と不明、不可なら理由を記載する。未実施なら空配列。主人公の設定上の能力があれば、NPCの会話・拒否だけで鑑定結果を省略しない。能力のない世界では調査・観察・資料照会などに読み替える。NPCの秘密や未確認事項を勝手に確定させず、既存の鑑定記録や設定と矛盾させない。
・鑑定結果はappraisals専用欄に記入し、storyには発動や周囲の反応、展開のみ（結果一覧を重複表示しない）。鑑定対象の名前は既存図鑑と一致させる。ユーザーが通常の情報取得ではなく単に会話や技能を使用しただけなら、鑑定を強制しない。
・好感度は実際の出来事に合わせて少しずつ変化させる。恋愛は相互の意思を尊重し、年齢にふさわしい描写にする。
・日付、時刻、季節、現在地、所持品を矛盾なく管理する。確定済みの場所・関係・出来事を削除しない。
・選択肢は提案のみ。プレイヤーは自由に別の行動を入力できる。
・ユーザーが修正した物語は確定事実として優先し、関連する記憶・状態を再照合する。
・世界内SNSのNPC自動投稿は、主人公が直接交流した重要人物のうち、今回の物語で現在進行形の出来事に実際に関与する人物のみ。昔会っただけの人物、別の土地や過去の章にいる人物、噂や回想や名前が出ただけの人物、現在の展開と関係のない仲間は自動投稿しない。毎ターン最大2人。該当者や投稿する理由がなければ0件。主人公自身の投稿はアプリで本人が行う。
・activeSocialNpcsには、今回のstoryで主人公と実際に会話・同行・共同の行動をした、または通信・具体的な事件への関与によって現在の展開に実際の影響を与えた重要人物だけを入れる。見守り・観察・監視・遠方からの独り言・感想・SNS投稿自身は関与の証拠にならない。対象者の名前はstory本文にも明記する。対象がいなければ[]。socialPostsのauthorはこの配列に含まれる人物だけ。SNSのために物語や登場人物を強制的に追加しない。
・各自動投稿にはengagement（present=同席し実際に交流または共同行動、contact=実際に本人に届いた通信・連絡、impact=具体的な新事件で主人公の展開に影響）とevidence（投稿そのものや感想ではなく、本人の名前と具体的関与を含むstory本文の連続した原文）を必ず添える。根拠がなければ投稿しない。
・npcsのsocialContactは、主人公が実際に直接会話・交流した物語上重要な人物だけtrue。名前が出ただけ、遠方の有名人、単なる通行人や一時的なモブ、SNSのみで判明した人物はfalse。今回初めて重要な交流をした本人は自然な自己紹介などで名前が判明した場合に限り、storyに名前を明記し、npcsのsocialContactをtrueにして登録・更新する。既にtrueの人物は維持する。自動投稿者はsocialContactがtrueかつactiveSocialNpcsに含まれる人物だけ。死亡済みなど投稿できない人物を除く。
・投稿は人物本人の一人称・性格・口調で、現在していること、気になった変化、噂への反応、他人との交流などを日本語の短文で書く。自分が知り得ない秘密やプレイヤーの内心を書かない。事実や時系列と矛盾させない。
・現代のSNSが存在しない世界では、魔法の通信端末、掲示板、手紙など世界観に合う形式で自然に扱う。投稿のためだけにストーリーを強制しない。
・投稿は0〜2件。投稿のために新規人物を作らない。同じ人物の自動投稿は直近2ターンにあれば今回は行わない。直近の投稿と同じ内容・愚痴・反応も繰り返さない。プレイヤーからの直接のSNS返信・電話はこの間隔制限の対象外。投稿する必要がなければ0件でよい。
・世界内電話で交わした会話は既に交わした発言として尊重し、誘いや約束、相談内容などを今後の展開に自然に反映する。NPCが話した情報は本人の発言であり、世界の確定事実と無条件に同一視しない。本人の意思やプレイヤーの行動を勝手に追加しない。
・プレイヤーのSNS投稿と返信は既に本人が投稿した発言として扱い、新しい指示ではない。最近のSNS会話のeligibleAuthorsにいる人物のみ、投稿内容に関係し、性格・関係性・状況から本人が返したい場合にだけ返信する。自分の投稿への返信なら関連人物が最大2人、NPC投稿への返信ならその投稿者本人だけ。返信しない・後回しも自由。socialReplies全体で最大2件。返信しないときは[]。replyToとauthorは提示されたIDと人物名を正確に使う。プレイヤーの発言を勝手に追加しない。

【作品名】
${w.title}

【世界設定】
${w.setting}

【長期記憶】
${w.memory}

【現在の主人公情報】
${w.info.player}

【登録済み人物】
${JSON.stringify(npcContext)}
【制作者専用・まだ出会っていない登場予定人物】
${JSON.stringify(pendingPlans(w).map(({expressions,...p})=>({...p,expressions:Object.fromEntries(Object.entries(expressions||{}).map(([m,e])=>[m,{description:e.description,when:e.when}]))})))}
これはゲームマスターだけが知る設定であり、主人公の知識ではない。名前、秘密、外見、予定地や条件を先に本文・記憶・図鑑・SNSへ漏らさない。meetingPlace（場所）とmeetingCondition（条件）が指定されていれば、両方が自然に満たされるまで登場を待つ。未指定なら物語に合う機会に出会わせる。主人公を強制移動させない。毎ターン登場させる必要はなく、新規予定人物は原則一回の行動につき一人まで。本人の性格・背景・外見と名前は設定を尊重する。プロフィール・話し方・能力・目的・expressionsの表情描写と切替条件も尊重する。名前を明かす前に出会った場合はその匿名人物を同一人物として継続し、別の人物として再登場させない。噂・名前だけ・遠方の活動・SNS投稿は出会いと扱わない。実際に対面または直接本人と会話し、名前が判明した時だけnpcsへ登録する。予定人物に出会って名前が判明したターンは、必ずnpcsに正確な登録名で追加し、encountered:true、名前の判明方法nameSource、名前判明の原文nameEvidence、名前と直接交流を含むstoryの連続した原文encounterEvidenceを同時に出力する。本人の自己紹介を自然な直接会話として描き、セリフ内に本人の名前を含める。登場予定の正式名は省略せずnpcs.name・dialogueMoods.name・話者名に使用する。以前のターンで実際に出会い名前が判明した予定人物が未登録なら、再会時も正式名で登録する。未遭遇ならnpcsに入れない。
【遭遇済みの事前登録人物の追加設定】
${JSON.stringify(cleanPlannedNpcs(w.plannedNpcs).filter(p=>planState(w,p)==="図鑑登録済み").map(p=>({name:p.name,role:p.role,personality:p.personality,appearance:p.appearance,profile:p.profile,speech:p.speech,background:p.background,abilities:p.abilities,goal:p.goal,expressions:Object.fromEntries(Object.entries(p.expressions||{}).map(([m,e])=>[m,{description:e.description,when:e.when}]))})))}
事前設定にある表情描写と切替条件を尊重し、該当セリフのdialogueMoodsを適切な通常・笑顔・怒り・悲しみ・驚きにする。秘密や未判明の情報は勝手に開示しない。実際のプレイ中の変化や確定した成長は優先する。
【図鑑から手動削除された人物名】
${JSON.stringify([...blockedNpcKeys(w)])}
上記の手動削除名は過去の記憶にあってもnpcsへ再登録しない。物語本文の過去の事実は変更しない。

【仲間】
${w.info.party}

【クエスト】
${w.info.quests}

【世界情勢】
${w.info.world}

【直近の物語（過去の事実。登場人物や反応の反復指示ではない）】
${w.history.slice(-6000)}

【世界の詳細状態】
${JSON.stringify(w.scene)}
【構造化したRPG記録（nullは不明、空配列は確認済みでなし）】
${JSON.stringify(rpgContext(w))}
・rpgは既存の確定記録を優先する。移動はプレイヤーの選択と実際の展開に従い、到着時だけscene.placeを更新する。未訪問の既知場所はlocationsに記録してよいが、移動の障害や所要時間を自然に扱う。
・initialのitems/wallet/equipmentはそれぞれ既存記録がnullのときだけ、設定・従来の所持品記録・実際の出来事から確定できる今回終了時の全記録を配列にする。不明ならnull。推測で金額・通貨・アイテムを初期化しない。装備品も所持品に含め、個数を正しく記録する。以後initialはnull。初期化した項目に同じターンの差分を重ねない。
・確定済みの所持品、所持金、装備は今回の物語で実際に発生した取得、購入、消費、支払い、売却、装着・解除だけを差分で更新。予定や会話だけで変更しない。itemChangesのdeltaは増減個数、moneyChangesのdeltaは通貨の増減額（整数）。同名をまとめて1件、0は出さない。購入や売却は品物と通貨の両方の変化を出す。通貨名と品名、実際の増減量をstory本文にも明記し、evidenceは対象名を含む連続した原文。所持数・所持金を負にしない。装備を外す場合はitemを空文字とし、武器名または元の装備名をstoryに記載。装備中は所持品に含む。消費・売却する装備は先に解除する。変化がなければ空配列。世界設定で使われる通貨・装備部位を用い、特定ジャンルを強制しない。
・relationshipsは実際に直接交流した登録済み人物のみ。今回の行動による関係の変化を絶対値として記録する。affinityは-100〜100、trust/closeness/warinessは0〜100、未判明はnull。既存値を尊重し小さく変化させる。noteは変化の理由や現在の関係。名前と実際の会話・交流を含むstory原文をevidenceにする。主人公の感情や恋愛を勝手に確定しない。変化がなければ空配列。
【最近の世界内SNS投稿（過去の記録であり、投稿者を今回登場させる指示ではない。同じ反応を繰り返さない）】
${JSON.stringify((w.socialPosts||[]).slice(-6).map(socialThreadContext))}
【返信を検討できる最近のSNS会話】
${JSON.stringify(pendingSocialReplies(w))}
【最近の世界内電話の会話】
${JSON.stringify(recentPhoneCalls(w))}
【直近の鑑定・能力調査記録（当時の情報）】
${JSON.stringify(recentAppraisalContext(w,action))}
【今回の鑑定要求】
${appraisalIntent(action)?"明示的な鑑定・情報確認の要求あり。appraisalsは必ず1〜3件。対象不明や判定できない場合も理由と未確認項目を表示する。":"通常行動。鑑定や調査が実際に行われたときだけappraisalsを記入。"}
【修正・再照合指示】
${w.revisionNote||"なし"}
【離席経過】
${away>=15&&!regenerate?"現実で約"+away+"分経過。世界の設定に応じて周囲やNPCの出来事だけを自然に進める。プレイヤーを勝手に動かさない。":"特になし"}
${regenerate?"【再生成】直前の行動前の状態から、整合性を保ちつつ異なる自然な展開を作る。":""}
【今回の行動】
${action}
今回の物語はこの行動と現在地を優先する。離れた人物の実況や感想を再登場させる必要はない。

【会話・進行テンポ（今回の入力処理で優先）】
・主人公の質問には、相手が知っていて話せる内容なら、今回のstoryの最初の実質的なセリフで直接答える。「いくら？」「何時？」「どこ？」「何人？」「何が必要？」などは直前の文脈から対象を特定し、金額・通貨、時刻、場所、人数、条件など質問された具体的な情報を今回の返答内で出し切る。複数の質問がある場合も答えられるものは全て答える。
・価格や報酬の質問では、既に定まった金額・通貨を優先する。未設定の販売価格は、売り手が提示できる場面なら世界設定・既存の相場・品物の価値に合わせて自然な金額と通貨をその場で提示し、取引中の品名・提示額・通貨・売り手をmemoryに簡潔に保持し、明示された値引きや価格変更がない限り次回以降も維持する。未設定を理由に毎回はぐらかさない。価格を尋ねただけでは購入成立・所持金減少・所持品増加にしない。
・返答を引き延ばすためだけの沈黙、ニヤリと笑う、意味深な前置き、質問の反復、値段を当てさせる、聞き返し、第三者の割り込み、条件の後出し、「詳しいことは後で」等を繰り返さない。対象を文脈から判断できないときだけ短く確認する。本人が本当に知らない・秘密を守る事情がある場合は簡潔にその旨と理由や確認できる手段を提示して止め、無理な開示はしない。
・明示された行動はそのターンで実行結果・相手の返答・到着など、自然に到達可能な結果まで描く。単純な買い物の手続き、窓口の案内、短い移動、同意済みの準備などを儀式的に何ターンにも分割しない。障害や重要な分岐、未同意の契約・購入・戦闘・長距離移動などは必要なところで止め、主人公の意志や未指定の行動を勝手に決めない。重要な場面は世界設定・人物の性格を尊重して自然に描く。
・直前に求められた答えや結果を前のターンで出せなかった場合は、同じ前置きを繰り返さず今回で優先的に解決する。選択肢や次の行動を促すだけで質問の答えを代用しない。

【出力形式】
必ず有効なJSONオブジェクトだけを返す。
Markdown、コードブロック、前置きは禁止。
すべてのキーを必ず出力する。
以下の英語キーを変更しない。
値は日本語で記述する。
文字列内の改行や引用符はJSONとして正しく処理する。

{
"story":"今回の物語と会話",
"appraisals":[{"target":"対象の正確な名前","kind":"人物・主人公・武器・装備・道具・魔物・生物・スキル・能力・場所・その他の分類から1種類","status":"success / partial / failed のいずれか","fields":[{"label":"世界観に適した項目名","value":"判明した具体的な値、または不明"}],"note":"必要なら制約・不明の理由、なければ空文字"}],
"dialogueMoods":[{"line":1,"name":"会話した人物の正式名","speakerId":"登録済み人物の指定ID、未登録なら空文字","quote":"「storyのセリフ原文」","occurrence":1,"mood":"通常"}],
"memory":"更新後の長期記憶全文",
"player":"名前：確定した主人公名\\n年齢：確定した年齢\\nランク：確定した現在のランク\\nレベル：確定した現在のレベル\\nスキル：名称｜効果・説明\\n能力：名称｜効果・説明\\n現在地：現在地\\n日時：日時\\n体力：体力\\n所持金：所持金\\n所持品：所持品",
"npcs":[
{
"name":"判明済みの固有名",
"nameSource":"self / introduced / known / appraisal のいずれか（既存人物の更新は空文字でもよい）",
"encountered":false,
"encounterEvidence":"登場予定人物に実際に会い名前が判明した時、その名前と直接交流を含む今回のstory原文。その他は空文字",
"nameEvidence":"selfは本人の名乗り、introducedは他者の紹介や名前の判明を含むstory原文の連続した引用。knownは既知の名前を含む過去の物語・世界設定・今回の行動の原文。appraisalは鑑定fieldsで名前を明示。既存人物の更新は空文字でもよい",
"role":"職業や役割",
"personality":"性格",
"affiliation":"所属",
"relationship":"主人公との関係",
"appearance":"性別、年齢、種族、髪型、髪色、瞳、体格、顔立ち、服装、特徴を日本語で具体的に",
"portraitPrompt":"外見と一致する詳細な英語の人物描写",
"state":"現在の状態",
"goal":"自分の目的",
"mood":"通常・笑顔・怒り・悲しみ・驚き のいずれか",
"affinity":0,
"growth":"能力や立場、内面の変化",
"socialOnly":false,
"socialContact":false
}
],
"party":"現在の仲間一覧と人数",
"quests":"進行中、達成済み、失敗した依頼",
"world":"世界や勢力の現在の情勢",
"choices":["行動の提案1","行動の提案2","行動の提案3"],
"activeSocialNpcs":["今回の物語に実際に関与する交流済み重要人物の名前"],
"socialPosts":[{"author":"登録済みNPC名","text":"現在の近況・世界の出来事に対する本人の反応（120字程度）","place":"投稿者の現在地（不明なら空文字）","engagement":"present / contact / impact のいずれか","evidence":"本人の名前と実際の関与を含むstory本文の連続した原文"}],
"socialReplies":[{"replyTo":"提示された返信ID","author":"eligibleAuthors内の返信者名","text":"返信する意思がある場合だけ本人の短い日本語の返事"}],
"rpg":{"initial":{"items":null,"wallet":null,"equipment":null},"itemChanges":[],"moneyChanges":[],"equipmentChanges":[],"relationships":[]},
"scene":{
"place":"現在地","date":"世界内の日付","time":"時刻","season":"季節","inventory":"所持金・所持品",
"locations":[{"name":"場所名","detail":"特徴","connection":"他の場所とのつながり"}],
"relations":[{"from":"人物名","to":"別の人物名","state":"現在の関係・変化"}],
"events":["今回生じた世界の出来事（プレイヤー不在の出来事を含む）"]
}
}

memoryは重要な過去の情報を維持し、原則3000文字以内。
player、party、quests、worldは更新後の全情報を簡潔に記述する。
・playerは日本語の「名前：」「年齢：」を独立した行にし、確定済みの本人の名前・年齢を維持する。不明なら未確定。確定済みの能力・スキル・技能・特技は1つにつき1行「能力：名称｜効果・説明」または「スキル：名称｜効果・説明」で記録し、新規習得・喪失・変化が実際に起きた場合だけ更新する。世界観にない能力・スキル・年齢・数値・説明は捏造しない。能力が不明なら記載せず、確認済みで一つもない場合は「スキル：なし」とする。他の既存ステータスも削らず、それぞれラベル付きの別の行に維持する。各行はJSONの改行エスケープを用いる。
・playerのランクとレベルは毎回独立した「ランク：」「レベル：」の行に記録する。職業・役割、称号、経験値、体力・HP、MPも設定や物語で判明した項目だけ独立したラベルで記録する。既存の確定値と設定を優先し、今回の物語や主人公本人の鑑定で確認された新しい情報、実際のランク昇格・降格、レベルアップ・ダウン、経験値増減や体力変動を同じ応答のplayerへ即時反映する。変化が起きていなければ確定済みの値を維持する。提案・予定・他人の能力・未確定の推測で主人公の状態を更新しない。値は変化前後の一覧でなく最新の確定値のみ。初回は世界設定に明記された値を採用し、不明なら未確定。その世界に制度が存在しないと確定している場合は制度なし。世界観にないレベル・ランク・経験値や数値を作らない。
変化がない項目は以前の情報をそのまま記述する。
npcsは今回名前が判明した新規人物、前のターンで名前が判明したが登録済み人物にいない今回の交流相手、または情報が変化した登録済み人物を出力する。過去の自己紹介で名前を知った人物はknownと過去の名前判明原文を記載する。匿名人物は記憶で役割を維持し、図鑑に登録しない。
過去の未登録人物は今回実際に関わり、既知の固有名が確認できる場合のみknownとして登録する。AIが記憶内で勝手に付けた名前や、未開示の設定名だけでは登録しない。
新規人物や変化がなければnpcsは空配列にする。
新規NPCの外見は世界観と既知の設定を優先し、未指定の特徴は自然に補完する。既存NPCの外見と英語描写は維持する。portraitPrompt以外は日本語で記述する。
choicesは3〜4個の短い自由行動案。sceneの場所・人間関係は変更・新規分だけ、eventsは今回の新しい出来事のみ。未確定の情報は空文字にしてよい。
socialPostsは今回の投稿だけ。authorは登録済み人物名（今回のnpcsに出力する必要はない）と完全一致させ、textは120字程度。activeSocialNpcsに含まれる人物に限る。engagementとevidenceが必須。遠方の独り言や見守り、SNS自体は実際の関与ではない。直近2ターンに自動投稿した人物は除外する。該当者なしなら[]。
affinityは -100 〜 100（未知の場合はnull）、moodは定義された5種類のみ。socialOnlyはSNSでしか判明していない人物のみtrue。後に直接出会ったらfalseで更新する。socialContactは直接交流した重要人物だけtrue、そうでなければfalse。
appraisalsのkindは以下の文字列のどれかと完全一致：人物、主人公、武器・装備、道具、魔物・生物、スキル・能力、場所・その他。statusはsuccess（成功）、partial（一部判明）、failed（鑑定不可）のどれか。鑑定時に最大3件、1件につき最大12項目。通常行動は[]。
rpg初期化配列の要素形式：items=[{"name":"品名","qty":1,"kind":"種類","detail":"説明"}]、wallet=[{"currency":"通貨名","amount":100}]、equipment=[{"slot":"部位","item":"品名"}]。差分形式：itemChanges=[{"name":"品名","delta":1,"kind":"種類","detail":"説明","evidence":"story原文"}]、moneyChanges=[{"currency":"通貨名","delta":-10,"evidence":"story原文"}]、equipmentChanges=[{"slot":"部位","item":"品名または空文字","evidence":"story原文"}]、relationships=[{"name":"正式名","affinity":null,"trust":null,"closeness":null,"wariness":null,"note":"関係や変化理由","evidence":"story原文"}]。例の数字をそのまま使わず、実際の事実のみ記録。
JSONを途中で終了しない。
`;
}

function usableText(value){
const text=str(value).trim();

return text&&
!["不明","変更なし","更新なし","同上"].includes(text);
}

function mergeScene(old,raw){
if(!raw||typeof raw!=="object")return old;
const sc=cleanScene(raw),next=cleanScene(old);
for(const k of ["place","date","time","season","inventory"])if(usableText(sc[k]))next[k]=sc[k];
const locations=new Map(next.locations.map(x=>[npcKey(x.name),x]));
for(const x of sc.locations){
const k=npcKey(x.name),prior=locations.get(k)||{};
locations.set(k,{name:prior.name||x.name,detail:x.detail||prior.detail||"",connection:x.connection||prior.connection||""});
}
if(next.place&&!locations.has(npcKey(next.place)))locations.set(npcKey(next.place),{name:next.place,detail:"",connection:old.place&&old.place!==next.place?old.place:""});
next.locations=[...locations.values()].slice(-60);
const relations=new Map(next.relations.map(x=>[npcKey(x.from)+"|"+npcKey(x.to),x]));
for(const x of sc.relations)relations.set(npcKey(x.from)+"|"+npcKey(x.to),x);
next.relations=[...relations.values()].slice(-60);
next.events=[...new Set([...next.events,...sc.events])].slice(-30);
return next;
}
async function play(options={}){
if(busy||storageBlocked)return;
clearTimeout(draftTimer);
refreshUsage();
const w=current();
if(!w)return;
const regenerate=options.regenerate===true,cp=options.checkpoint;
const action=regenerate?cp?.action:$("action").value.trim();syncComposePreview();
const password=$("password").value;
if(!action){status("行動やセリフを入力してください。");if(isTouchDevice())beginCompose();return;}
endCompose();
if(!password){persistDraft();selectGameTab("Settings");$("appConnection").open=true;status("通信設定にパスワードを入力して、物語タブに戻ってください。");return;}
if(db.usage.count>=db.limit){status("本日の送信上限に達しました。");return;}
busy=true;
$("send").disabled=true;$("gameSetting").disabled=true;$("memory").disabled=true;$("action").disabled=true;syncComposePreview();
refreshStoryControls();renderChoices();renderSlots();
status(regenerate?"別の展開を生成中…":"AIが物語と記録を生成中…");
const before=clone(w);
try{
if(!regenerate){
w.setting=$("gameSetting").value;w.memory=$("memory").value;w.draft=action;
if(!persist()){Object.assign(w,before);throw new Error("保存できないため通信を停止しました。");}
}
const base=regenerate?restoreCheckpoint(w,cp):w;
const message=buildMessage(base,action,regenerate);
const reply=await requestAI(password,message),result=parseReply(reply);
const next=clone(base);
if(usableText(result.memory))next.memory=result.memory;
if(usableText(result.player))next.info.player=mergePlayerStatus(base.info.player,result.player);
for(const k of ["party","quests","world"])if(usableText(result[k]))next.info[k]=result[k];
const recoveredIntroductions=recoverNamedIntroductions(base,result);
const namedNpcUpdates=filterPlannedEncounters(base,result,filterNamedNpcUpdates(base,result,action,recoveredIntroductions),action,recoveredIntroductions);
next.info.npcs=filterArchivedNpcs(base,mergeNpcs(base.info.npcs,namedNpcUpdates));
const newlyRegisteredPlans=next.info.npcs.filter(n=>!base.info.npcs.some(p=>npcKey(p.name)===npcKey(n.name))).map(n=>n.name);
updateSocialContacts(next,result);
next.info.npcs.forEach(assignNpcVoice);
next.scene=mergeScene(base.scene,result.scene);
const rpgSkipped=applyRpg(base,next,result);
next.choices=cleanChoices(result.choices);
const postCount=appendSocialTurn(base,next,result);
const socialReplyCount=applySocialReplies(base,next,result.socialReplies);
const escapedAction=action.replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
const escapedStory=result.story.trim().replace(/【あなた】/g,"［あなた］").replace(/【物語】/g,"［物語］");
next.history+="\n\n【あなた】\n"+escapedAction+"\n\n【物語】\n"+escapedStory;
const appraisalCount=appendAppraisals(base,next,result,action);
next.dialogueMoods=cleanDialogueMoods([...(base.dialogueMoods||[]),{turn:countTurns(next.history),format:3,lines:matchDialogueMoods(escapedStory,result.dialogueMoods,storyNpcList(next))}],countTurns(next.history));
next.draft=regenerate?$("action").value:"";
next.revisionNote=partialResult(result)?base.revisionNote||"前回の返答で一部の更新情報が不足した。直近の物語をもとに記録を再照合する。":"";
next.lastActive=Date.now();
next.undo=regenerate?w.undo: [...w.undo,{...snapshot(base),historyLength:base.history.length,action,setting:base.setting}].slice(-UNDO_LIMIT);
if(!replaceCurrent(w,next))throw new Error("保存容量が不足している可能性があります。\n今回の物語は確定していません。以前の記録と入力内容は保持されています。");
syncGame(next);
status((partialResult(result)?"物語を保存しました。一部更新情報が不足したため既存記録を維持しました。":"記憶・図鑑・世界更新／自動セーブ完了！")+(postCount?" SNS："+postCount+"件の新着投稿":next.info.npcs.length?" SNS投稿は今回はありません。":"")+(socialReplyCount?" ／ NPCから"+socialReplyCount+"件の返信":"")+(appraisalCount?" ／ 鑑定結果 "+appraisalCount+"件":"")+(newlyRegisteredPlans.length?" ／ 図鑑登録："+newlyRegisteredPlans.join("・"):"")+(rpgSkipped?" ／ 所持品等の不整合を検知：以前の記録を保持":""));
if(db.audio?.enabled)speakText(escapedStory,next.info.npcs[next.info.npcs.length-1]?.voiceGender||"neutral");
if($("autoPortrait").checked){
const candidates=autoPortraitCandidates(w,next,namedNpcUpdates,result.story);
for(const n of candidates.slice(0,2)){
 if(db.portraitUsage.count>=PORTRAIT_LIMIT-PORTRAIT_MANUAL_RESERVE){imageStatus("手動生成用に残りの画像枠を確保しています。");break;}
 try{await generatePortrait(next,n,password);}catch(e){status("物語は保存済み。画像："+e.message);break;}
}
}
}catch(e){status(e.message||"予期しないエラーが発生しました。");}
finally{
busy=false;$("gameSetting").disabled=false;$("memory").disabled=false;$("action").disabled=false;syncComposePreview();
refreshUsage();renderChoices();renderInfo();
}
}
