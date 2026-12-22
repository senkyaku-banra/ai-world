// AI WORLD dedicated engine: local action policy, no extra AI request.
// Ambiguous or compound actions keep the existing free-form behavior.
function worldActionPolicy(action){
 const input=String(action||"").normalize("NFKC").trim().replace(/^[「『"]|[」』"]$/g,"").trim();
 const q=input.replace(/[?？。！!]+$/g,"").trim();
 const compound=/[、。!?？！\n]|(?:買う|買います|買って|購入|支払|払う|払って|売る|売って|交換|注文|受け取|渡す|装備|捨て|盗む|交渉|値切|なら|だったら)/;
 const price=/^(?:(?:[^\n]{1,40})(?:は|の|で|が|を|、|の値段[はを]?))?(?:お?いくら(?:ですか|でしょうか|なの|なのか|だ|か|する|になりますか|です)?|何円(?:ですか|なの|か)?|(?:お?値段|価格|金額|報酬|料金|代金)(?:は|を)?(?:教えて(?:ください)?|聞きたい|確認したい|いくら(?:ですか)?|何円(?:ですか)?)?)$/;
 return {priceInquiry:(typeof EXCHANGE_QUERY!=="undefined"&&input===EXCHANGE_QUERY.normalize("NFKC"))||!!q&&!compound.test(q)&&price.test(q)};
}
function worldActionDirective(action){
 return worldActionPolicy(action).priceInquiry
  ?"【ゲーム側の判定：価格確認のみ】今回のstoryは質問への具体的な金額・通貨の返答を最優先。価格の提示だけで取引を成立させない。所持金・所持品・装備・主人公ステータスを変更せず、rpgの資産差分は空、初期値もnull。価格と対象をmemoryへ保存する。"
  :"";
}
function prepareWorldTurn(action,result){
 const policy=worldActionPolicy(action);
 if(!policy.priceInquiry)return {policy,result,protectedAssets:false};
 const rpg=result.rpg;
 const keys=["items","wallet","equipment"];
 const moves=["itemChanges","moneyChanges","equipmentChanges"];
 const validRpg=rpg&&typeof rpg==="object"&&!Array.isArray(rpg);
 const protectedAssets=!!validRpg&&(keys.some(k=>rpg.initial?.[k]!=null)||moves.some(k=>rpg[k]!=null&&(!Array.isArray(rpg[k])||rpg[k].length>0)));
 // Do not mutate AI response. Keep NPC relationship changes and the story.
 const safe={...result};
 if(validRpg)safe.rpg={...rpg,initial:{items:null,wallet:null,equipment:null},itemChanges:[],moneyChanges:[],equipmentChanges:[]};
 return {policy,result:safe,protectedAssets};
}
