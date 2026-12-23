// Gemini-only text generation. GLM experimental code retained in the Ver.11.6 commit.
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
      if(new URL(request.url).searchParams.get("capabilities")==="1")return new Response(JSON.stringify({geminiOnly:1,glmProtocol:0}),{headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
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
      if((body.provider!==undefined&&body.provider!=="gemini")||["glm-test","glm-check","cfglm-check"].includes(body.type))return new Response(JSON.stringify({error:"GLM integration is paused. Gemini only."}),{status:400,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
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
