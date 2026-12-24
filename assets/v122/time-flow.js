// Six integer ticks per world day. The ledger records the duration of each committed story turn.
const TIME_MODES={normal:{label:"通常（従来通り）",ticks:0},half:{label:"半日",ticks:3},day:{label:"1日",ticks:6},week:{label:"1週間",ticks:42},month:{label:"1ヶ月（30日）",ticks:180}};
function cleanTimeFlow(raw={}){
 raw=raw||{};return {mode:Object.hasOwn(TIME_MODES,raw.mode)?raw.mode:"normal",started:raw.started===true,anchor:Number.isSafeInteger(raw.anchor)&&raw.anchor>=0?raw.anchor:0,originTicks:Number.isSafeInteger(raw.originTicks)&&raw.originTicks>=0?raw.originTicks:0,relativeCalendar:raw.relativeCalendar!==false,steps:Array.isArray(raw.steps)?raw.steps.map(n=>[0,2,3,6,42,180].includes(n)?n:2):[]};
}
function timeTicksAt(w,turn=countTurns(w.history)){
 const t=Math.max(0,turn),flow=cleanTimeFlow(w.timeFlow);
 if(!flow.started||t<=flow.anchor)return t*2;
 const n=t-flow.anchor;
 return flow.anchor*2+flow.steps.slice(0,n).reduce((a,b)=>a+b,0)+Math.max(0,n-flow.steps.length)*2;
}
function timeStep(w,regenerate=false){
 const flow=cleanTimeFlow(w.timeFlow),i=countTurns(w.history)-flow.anchor;
 if(regenerate&&flow.started&&i>=0&&i<flow.steps.length)return flow.steps[i];
 return flow.mode==="normal"?(w.gacha?.enabled?2:0):TIME_MODES[flow.mode].ticks;
}
function recordTimeFlow(base,next,regenerate=false){
 const flow=cleanTimeFlow(base.timeFlow);
 if(!flow.started)return;
 if(countTurns(base.history)<flow.anchor){flow.anchor=countTurns(base.history);flow.steps=[];}
 const pos=countTurns(base.history)-flow.anchor;
 flow.steps=flow.steps.slice(0,pos);
 while(flow.steps.length<pos)flow.steps.push(2);
 flow.steps.push(timeStep(base,regenerate));next.timeFlow=flow;
}
function timePhase(ticks){
 const n=((ticks%6)+6)%6;
 return n<2?"朝":n===2?"昼":n===3?"夕方":"夜";
}
function clockForTicks(ticks){
 ticks=Math.max(0,ticks);return {day:Math.floor(ticks/6)+1,phase:timePhase(ticks),ticks};
}
function worldTimeClock(w,offset=0,regenerate=false){
 const flow=cleanTimeFlow(w.timeFlow);
 return clockForTicks(flow.originTicks+timeTicksAt(w)-timeTicksAt(w,flow.anchor)+(offset?timeStep(w,regenerate):0));
}
function fixedTimeActive(w){return cleanTimeFlow(w.timeFlow).mode!=="normal";}
function applyFixedTime(w){
 if(fixedTimeActive(w)&&!w.gacha?.enabled){
  const c=worldTimeClock(w);if(cleanTimeFlow(w.timeFlow).relativeCalendar)w.scene.date=c.day+"日目";w.scene.time=c.phase;
 }
}
function timeFlowContext(w,regenerate=false){
 if(!fixedTimeActive(w)||w.gacha?.enabled)return "";
 const c=worldTimeClock(w),next=worldTimeClock(w,1,regenerate),step=timeStep(w,regenerate);
 return "\n【端末の時間設定（確定）】\n現在："+c.day+"日目・"+c.phase+"。今回の行動後："+next.day+"日目・"+next.phase+"。経過時間："+(step/6)+"日。"+(cleanTimeFlow(w.timeFlow).relativeCalendar?"scene.date/timeをこの進行に合わせる。":"上記は設定開始からのゲーム内経過時間。既存の暦の日付は維持し、今回の経過時間に応じて進める。scene.timeは終了時刻に合わせる。")+"長期間経過する場合はNPCや世界の変化を自然に要約するが、主人公の行動・意思を勝手に確定しない。\n";
}
function resetTimeFlow(raw){
 const flow=cleanTimeFlow(raw);return {mode:flow.mode,started:flow.mode!=="normal",anchor:0,originTicks:0,relativeCalendar:true,steps:[]};
}
function renderTimeFlow(w){
 const flow=cleanTimeFlow(w.timeFlow),select=$("timeMode");
 if(!select)return;
 select.value=flow.mode;select.disabled=busy||storageBlocked;
 const c=w.gacha?.enabled?gachaClock(w):worldTimeClock(w),managed=flow.mode!=="normal"||w.gacha?.enabled;
 $("timeCurrent").textContent=managed?c.day+"日目 ・ "+c.phase:"通常の物語時間";
 $("timeSummary").textContent=flow.mode==="normal"?(w.gacha?.enabled?"朝→昼→夜→翌朝":"AIが自然に時間を進めます"):"行動1回につき "+TIME_MODES[flow.mode].label;
}
async function saveTimeMode(value){
 const w=current();if(!w||busy||storageBlocked||!Object.hasOwn(TIME_MODES,value))return;
 const next=clone(w),flow=cleanTimeFlow(w.timeFlow);
 if(value!=="normal"&&!flow.started){
  flow.started=true;flow.anchor=countTurns(w.history);flow.steps=[];
  const date=str(w.scene?.date).trim(),match=date.match(/^(\d+)日目$/),day=match?Math.max(1,Math.min(1000000,Number(match[1]))):1;
  const phase={"朝":0,"昼":2,"夕方":3,"夜":4}[w.scene?.time]??0;
  flow.originTicks=(day-1)*6+phase;flow.relativeCalendar=!date||!!match;
 }
 flow.mode=value;next.timeFlow=flow;
 applyGachaClock(next);
 busy=true;renderTimeFlow(w);let ok=false;
 try{ok=await replaceCurrent(w,next);}finally{busy=false;}
 if(ok){renderInfo();status("時間設定を保存しました（AI通信なし）。");}else renderTimeFlow(w);
}
