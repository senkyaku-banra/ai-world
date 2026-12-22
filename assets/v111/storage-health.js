// Local storage health: passive estimates only. Never deletes data, calls AI, or requests permissions.
const STORAGE_HEALTH_INTERVAL=300000, STORAGE_HEALTH_MIN=30000;
const STORAGE_WARN_FREE=50*1024*1024,STORAGE_CRITICAL_FREE=10*1024*1024;
let storageHealthLast=0,storageHealthPending=false,storageHealthTimer=null,storageHealthEstimate=null,storageHealthQuotaFault=false;
function storageHealthLevel(estimate,quotaFault=false){
 if(quotaFault)return "critical";
 const usage=estimate?.usage,quota=estimate?.quota;
 if(typeof usage!=="number"||typeof quota!=="number"||!Number.isFinite(usage)||!Number.isFinite(quota)||usage<0||quota<=0)return "unknown";
 const ratio=usage/quota,free=Math.max(0,quota-usage);
 if(ratio>=0.95||free<=STORAGE_CRITICAL_FREE)return "critical";
 if(ratio>=0.80||free<=STORAGE_WARN_FREE)return "warning";
 return "normal";
}
function renderStorageHealth(){
 const level=storageHealthLevel(storageHealthEstimate,storageHealthQuotaFault);
 const message=level==="critical"?(storageHealthQuotaFault?"保存容量が不足しました。以前のセーブは保持されています。バックアップを取り、端末の空き容量を確認してください。":"保存容量が危険域に近づいています（推定）。バックアップを取り、端末の空き容量を確認してください。"):level==="warning"?"保存容量が少なくなっています（推定）。念のため全作品のバックアップをお願いします。":"";
 for(const id of ["storageHealthHome","storageHealthGame"]){const el=$(id);if(el){el.hidden=!message;if(el.textContent!==message)el.textContent=message;}}
}
async function checkStorageHealth(){
 storageHealthTimer=null;
 if(storageHealthPending||document.hidden)return;
 storageHealthPending=true;storageHealthLast=Date.now();
 try{
  if(typeof navigator.storage?.estimate==="function"){const value=await navigator.storage.estimate();storageHealthEstimate=value??null;}else storageHealthEstimate=null;
 }catch(e){storageHealthEstimate=null;}
 finally{storageHealthPending=false;renderStorageHealth();}
}
function scheduleStorageHealthCheck(force=false){
 if(document.hidden||storageHealthPending||storageHealthTimer!==null)return;
 const delay=force?0:Math.max(0,STORAGE_HEALTH_MIN-(Date.now()-storageHealthLast));
 storageHealthTimer=setTimeout(checkStorageHealth,delay);
}
function storageHealthSaved(){
 if(storageHealthQuotaFault){storageHealthQuotaFault=false;renderStorageHealth();}
 scheduleStorageHealthCheck();
}
function storageHealthFailed(error){
 if(error?.name==="QuotaExceededError"||error?.name==="NS_ERROR_DOM_QUOTA_REACHED"){storageHealthQuotaFault=true;renderStorageHealth();}
 scheduleStorageHealthCheck(true);
}
window.addEventListener("focus",()=>scheduleStorageHealthCheck());
document.addEventListener("visibilitychange",()=>{if(!document.hidden)scheduleStorageHealthCheck();});
setInterval(()=>scheduleStorageHealthCheck(),STORAGE_HEALTH_INTERVAL);
scheduleStorageHealthCheck(true);
