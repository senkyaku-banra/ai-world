// GitHub automatic deployment test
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
      if (body.type === "portrait") {
        if (typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 2000) {
          return new Response("Invalid prompt", {status:400, headers:cors});
        }
        const image = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {prompt:body.prompt, steps:4});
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
