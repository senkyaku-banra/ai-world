/* Run from repository root: node tests/v119-dialogue-lite.cjs */
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("index.html","utf8");
const scripts=[...html.matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]);
const contents=scripts.map(p=>fs.readFileSync(p,"utf8"));
new vm.Script(contents.join("\n;\n"));
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.attrs={};}
 appendChild(n){this.children.push(n);return n;}
 append(...nodes){nodes.forEach(n=>this.appendChild(n));}
 setAttribute(k,v){this.attrs[k]=v;}
}
const ctx=vm.createContext({document:{getElementById:()=>({addEventListener(){}}),createElement:tag=>new Element(tag)},console});
for(let i=0;i<scripts.length;i++)if(!/\/(startup|storage-health)\.js$/.test(scripts[i]))vm.runInContext(contents[i],ctx,{filename:scripts[i]});
const run=s=>vm.runInContext(s,ctx);
run(`globalThis.testNpcs=[
{name:"ルナ",portrait:"normal-luna",expressions:{"怒り":"angry-luna"},mood:"怒り"},
{name:"クリス",portrait:"normal-chris",expressions:{"笑顔":"smile-chris"}},
{name:"ミナ",portrait:"normal-mina"},{name:"ノア",expressions:{"笑顔":"smile-noa"}}];
globalThis.testWorld={manualImages:{npcs:[{name:"ルナ",portrait:"manual-normal",expressions:{"怒り":"manual-angry"}}]}};
current=()=>testWorld;
globalThis.body='街は静かだった。\\nルナ「許さない！」\\nクリス「ありがとう！」\\nミナ「こんにちは」\\nノア「はい」\\nルナ「またね」';
globalThis.meta=[{line:1,name:"ルナ",speakerId:speakerIdFor("ルナ"),quote:"「許さない！」",occurrence:1}];
globalThis.block=document.createElement("div");
globalThis.colors=new Map(),portraits=new Map();
renderNarrative(block,body,testNpcs,{format:3,lines:matchDialogueMoods(body,meta,testNpcs)},colors,portraits);
globalThis.bubbles=block.children.filter(x=>x.className==="speaker");`);
assert.equal(run("cleanDeclaredDialogue(meta)[0].name"),"ルナ");
assert.equal(run("cleanDeclaredDialogue(meta)[0].mood"),"通常");
assert.equal(run("bubbles.length"),5);
assert.equal(run("bubbles.map(x=>x.attrs['data-dialogue-color']).join(',')"),"0,1,2,3,0");
assert.equal(run("bubbles[0].children[0].src"),"manual-normal");
assert.equal(run("bubbles[1].children[0].src"),"normal-chris");
assert.equal(run("bubbles[3].children[0].className"),"speaker-icon");
assert.equal(run("bubbles[4].children[0].src"),"manual-normal");
assert.equal(run("bubbles[0].children[0].loading"),"lazy");
assert.equal(run("bubbles[0].children[1].children[0].children.length"),1);
assert.equal(run("block.children[0].className"),"story-turn");
assert.equal(run("testNpcs[0].expressions['怒り']"),"angry-luna");
assert.equal(run("testWorld.manualImages.npcs[0].expressions['怒り']"),"manual-angry");
assert.equal(run("avatarFor(testNpcs[0])"),"manual-normal");
assert.equal(run("promptPlanContext({name:'ルナ',expressions:{怒り:{description:'test',when:'test'}}}).expressions"),undefined);
const css=fs.readFileSync("assets/v9/style.css","utf8");
for(const i of Array.from({length:12},(_,i)=>i))assert(css.includes('data-dialogue-color="'+i+'"'));
assert(css.includes(".speaker[data-dialogue-color] p{color:var(--speaker-accent)}"));
const prompt=fs.readFileSync("assets/v112/story-prompt.js","utf8");
assert(prompt.includes('表情の分類やmoodは出力不要'));
assert(!prompt.includes('"occurrence":1,"mood"'));
console.log("PASS: twelve colors, repeated speakers, fixed portrait priority, missing normal image, lazy decode, old assets, speech metadata without mood, narration, prompt and CSS");
