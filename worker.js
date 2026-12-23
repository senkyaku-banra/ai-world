// GitHub automatic deployment test
// GLM model names are server-controlled: never accept an arbitrary model from the client.
const GLM_MODELS=Object.freeze({glm:"glm-4.7-flash",glm45:"glm-4.5-flash",vision:"glm-4.6v-flash"});
const inFlight=new Map();
function glmKey(env){return typeof env.ZAI_API_KEY==="string"?env.ZAI_API_KEY.trim():"";}
function glmKeyState(env){const key=glmKey(env);return !key?"missing":key==="ZAI_API_KEY"?"clipboard":"present";}
async function glmReply(body,env,cors){
 const headers={...cors,"Content-Type":"application/json","Cache-Control":"no-store"};
 const fail=(status,error,reason,upstreamStatus,providerCode)=>new Response(JSON.stringify({error,...(reason?{reason}:{}),...(upstreamStatus?{upstreamStatus}:{}),...(providerCode?{providerCode}:{})}),{status,headers});
 const provider=body.provider;
 if(!Object.hasOwn(GLM_MODELS,provider))return fail(400,"Unsupported provider");
 const keyState=glmKeyState(env);
 if(keyState!=="present")return fail(424,"GLM API key not configured",keyState);
 if(typeof body.message!=="string"||!body.message.trim()||body.message.length>500000)return fail(400,"Invalid message");
 const test=body.type==="glm-test"&&provider!=="vision";
 let content=test?"日本語で「接続成功」とだけ返してください。":body.message;
 if(provider==="vision"){
  if(typeof body.image!=="string"||body.image.length>1450000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.image))return fail(400,"Invalid image");
  content=[{type:"image_url",image_url:{url:body.image}},{type:"text",text:body.message}];
 }
 const active=inFlight.get(provider)||0, limit=provider==="glm45"?2:1;
 if(active>=limit)return fail(429,"Model busy");
 inFlight.set(provider,active+1);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),test?25000:65000);
 try{
  const payload={model:GLM_MODELS[provider],messages:[{role:"system",content:"必ず日本語で回答してください。ユーザーが指定した出力形式を厳守してください。"},{role:"user",content}],stream:false,max_tokens:test?256:provider==="vision"?1024:8192,temperature:0.7};
  if(provider==="glm"||provider==="glm45")payload.thinking={type:"disabled"};
  const upstream=await fetch("https://api.z.ai/api/paas/v4/chat/completions",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+glmKey(env)},body:JSON.stringify(payload),signal:controller.signal});
  if(!upstream.ok){
   const status=upstream.status;
   let providerCode;try{const err=await upstream.json();const c=String(err?.error?.code??err?.code??"");if(/^\d{3,6}$/.test(c))providerCode=c;}catch(e){}
   return fail([401,402,403].includes(status)?424:status===429?429:status>=500?502:status,"GLM request failed",({401:"auth",402:"balance",403:"permission",429:"rate"})[status]||"upstream",status,providerCode);
  }
  let data;try{data=await upstream.json();}catch(e){return fail(502,"Invalid GLM response","bad_json");}
  const choice=data?.choices?.[0],reply=choice?.message?.content;
  if(choice?.finish_reason==="length")return fail(502,"Incomplete GLM response","length");
  if(choice?.finish_reason==="content_filter")return fail(422,"GLM response filtered","filtered");
  if(typeof reply!=="string"||!reply.trim())return fail(502,"Empty GLM response",choice?.message?.reasoning_content?"reasoning_only":"empty");
  return new Response(JSON.stringify({reply,model:GLM_MODELS[provider]}),{headers});
 }catch(e){return fail(e?.name==="AbortError"?504:502,"GLM request unavailable",e?.name==="AbortError"?"timeout":"network");}
 finally{clearTimeout(timer);const next=(inFlight.get(provider)||1)-1;if(next>0)inFlight.set(provider,next);else inFlight.delete(provider);}
}
const CF_GLM_MODEL="@cf/zai-org/glm-4.7-flash";
function cfTokenUsage(raw){
 const input=raw?.prompt_tokens??raw?.input_tokens,output=raw?.completion_tokens??raw?.output_tokens;
 return Number.isSafeInteger(input)&&input>=0&&Number.isSafeInteger(output)&&output>=0?{input,output}:null;
}
async function cfGlmReply(body,env,cors){
 const headers={...cors,"Content-Type":"application/json","Cache-Control":"no-store"};
 let usage=null;
 const fail=(status,reason,providerCode)=>new Response(JSON.stringify({error:"Cloudflare GLM request failed",reason,...(providerCode?{providerCode}:{}),...(usage?{usage}:{})}),{status,headers});
 if(body.cfFreePlan!==true)return fail(422,"cf_plan");
 if(typeof env.AI?.run!=="function")return fail(503,"cf_unbound");
 if(typeof body.message!=="string"||!body.message.trim()||body.message.length>500000)return fail(400,"invalid_message");
 if(inFlight.get("cfglm"))return fail(429,"cf_busy");
 inFlight.set("cfglm",1);
 try{
  const test=body.type==="glm-test";
  const result=await env.AI.run(CF_GLM_MODEL,{messages:[{role:"system",content:"必ず日本語で回答してください。ユーザーが指定した出力形式を厳守してください。"},{role:"user",content:test?"日本語で「接続成功」とだけ返してください。":body.message}],stream:false,max_completion_tokens:test?1024:8192,temperature:0.7,...(test||body.cfSaving===true?{chat_template_kwargs:{enable_thinking:false}}:{})});
  usage=cfTokenUsage(result?.usage);
  const choice=result?.choices?.[0];
  if(choice?.finish_reason==="length")return fail(502,"length");
  if(choice?.finish_reason==="content_filter")return fail(422,"filtered");
  let reply=choice?.message?.content??result?.response;
  if(typeof reply!=="string")return fail(502,"empty");
  reply=reply.replace(/<think>[\s\S]*?<\/think>/gi,"").trim();
  if(!reply||/<think>/i.test(reply))return fail(502,"reasoning_only");
  return new Response(JSON.stringify({reply,model:CF_GLM_MODEL,...(usage?{usage}:{})}),{headers});
 }catch(e){
  const message=String(e?.message||"");
  const code=String(e?.code||"").match(/^(3036|3040|3007|3008)$/)?.[0]||message.match(/\b(3036|3040|3007|3008)\b/)?.[0];
  if(code==="3036"||/neuron|quota/i.test(message))return fail(429,"cf_quota",code);
  if(code==="3040"||/capacity|rate.limit/i.test(message))return fail(429,"cf_busy",code);
  if(["3007","3008"].includes(code)||/timeout|timed out/i.test(message))return fail(504,"cf_timeout",code);
  return fail(502,"cf_error",code);
 }finally{inFlight.delete("cfglm");}
}
export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "https://senkyaku-banra.github.io",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method === "GET") {
      if(new URL(request.url).searchParams.get("capabilities")==="1")return new Response(JSON.stringify({glmProtocol:1,glmDiagnostics:2,cfGlm:1,cfUsage:1}),{headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
      return new Response("AI WORLD API Ready", { headers: cors });
    }
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: cors });
    }
    try {
      const body = await request.json();
      if (!env.TEST_PASSWORD || body.password !== env.TEST_PASSWORD) {
        return new Response("Unauthorized", { status: 401, headers: cors });
      }
      if(body.type==="cfglm-check"&&body.provider==="cfglm-check")return new Response(JSON.stringify({state:typeof env.AI?.run==="function"?"present":"missing"}),{headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
      if(body.type==="glm-check"&&body.provider==="glm-check")return new Response(JSON.stringify({state:glmKeyState(env)}),{headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
      if (body.type === "portrait") {
        if (typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 2000) {
          return new Response("Invalid prompt", {status:400, headers:cors});
        }
        let image;
        try {
          if (!env.AI) return new Response(JSON.stringify({error:"AI接続設定がありません"}), {status:503,headers:{...cors,"Content-Type":"application/json"}});
          image = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {prompt:body.prompt, steps:4});
        } catch (err) {
          console.error("Portrait generation failed", err);
          const message = String(err?.message || "");
          const quota = /quota|limit|neurons|429/i.test(message);
          const unavailable = /model.*(not found|unavailable|deprecated)|404/i.test(message);
          const code = message.match(/\b[1-9]\d{3,4}\b/)?.[0];
          const error = quota ? "画像生成の利用上限または混雑" : unavailable ? "画像モデルが利用できません" : "画像生成AIの内部エラー";
          return new Response(JSON.stringify({error:error+(code?" (コード "+code+")":"")}), {status:quota?429:502,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
        }
        if (!image?.image) return new Response("Image unavailable", {status:502, headers:cors});
        return new Response(JSON.stringify({image:image.image}), {headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
      }
      if(body.provider==="cfglm")return cfGlmReply(body,env,cors);
      if(body.provider!==undefined&&body.provider!=="gemini")return glmReply(body,env,cors);
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "必ず日本語で回答してください。\n" + body.message }] }]
          })
        }
      );
      return new Response(await response.text(), {
        status: response.status,
        headers: { ...cors, "Content-Type": "application/json" }
      });
    } catch {
      return new Response("Error", { status: 500, headers: cors });
    }
  }
};
