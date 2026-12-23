/* Run from repo root: node tests/v120-single-portrait.cjs */
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("index.html","utf8");
const scripts=[...html.matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]);
const contents=scripts.map(p=>fs.readFileSync(p,"utf8"));
class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.classList={contains:()=>false,toggle(){},add(){}};}
 appendChild(n){this.children.push(n);return n;} append(...ns){ns.forEach(n=>this.appendChild(n));}
 replaceChildren(){this.children=[];} setAttribute(k,v){this.attrs[k]=v;} addEventListener(){} 
}
const ids=new Map();
const document={getElementById(id){if(!ids.has(id))ids.set(id,new Element("div"));return ids.get(id);},createElement:tag=>new Element(tag)};
const ctx=vm.createContext({document,console});
for(let i=0;i<scripts.length;i++)if(!/\/(startup|storage-health)\.js$/.test(scripts[i]))vm.runInContext(contents[i],ctx,{filename:scripts[i]});
const run=s=>vm.runInContext(s,ctx);
run(`globalThis.normal="data:image/jpeg;base64,AAAA",globalThis.oldExp="data:image/jpeg;base64,BBBB",globalThis.newPic="data:image/jpeg;base64,CCCC";
globalThis.old={player:normal,npcs:[{name:"ルナ",portrait:normal,expressions:{"怒り":oldExp}}],events:[{id:"e",title:"場面",turn:0,anchor:"x",image:normal}]};
globalThis.w={id:"x",history:"",manualImages:old,info:{npcs:[{name:"ルナ",portrait:newPic,expressions:{"笑顔":oldExp}}]},npcArchive:[],plannedNpcs:[],backgrounds:{}};
current=()=>w;globalThis.next=mergeNpcPortraitData(old,"ルナ",newPic);
globalThis.removed=mergeNpcPortraitData(next,"ルナ","");
globalThis.panel=npcManualPanel(w,w.info.npcs[0]);
globalThis.opts=new ElementStub();`.replace("globalThis.opts=new ElementStub();",""));
assert.equal(run('next.npcs[0].portrait'),run('newPic'));
assert.equal(run('next.npcs[0].expressions["怒り"]'),run('oldExp'));
assert.equal(run('old.npcs[0].portrait'),run('normal'));
assert.equal(run('next.player'),run('normal'));
assert.equal(run('next.events.length'),1);
assert.equal(run('removed.npcs[0].portrait'),"");
assert.equal(run('npcImageFor(w.info.npcs[0],"笑顔",w)'),run('normal'));
assert.equal(run('npcImageFor(w.info.npcs[0],"怒り",{manualImages:removed})'),run('newPic'));
assert.equal(run('typeof manualExpression'),"undefined");
assert.equal(run('typeof pickManualBatch'),"undefined");
assert.equal(run('typeof pickEditorBatch'),"undefined");
assert.equal(run('panel.children[0].children.length'),2);
assert.equal(run('panel.children.filter(e=>e.tagName==="IMG").length'),1);
assert.equal(run('JSON.parse(characterImportTemplate()).expressions'),undefined);
assert.equal(run('parseCharacterCode(JSON.stringify({name:"ルナ",role:"商人",expressions:{怒り:{description:"旧"}}}))[0].name'),"ルナ");
assert.equal(run('parseCharacterCode(JSON.stringify({name:"ルナ",expressions:{怒り:{description:"旧"}}}))[0].expressions'),undefined);
// Album includes manual OR AI once, never variants.
run('renderEventOptions=()=>{};renderAlbum(w)');
const album=ids.get("albumGrid");
assert.equal(album.children.filter(c=>c.children[1]?.textContent==="ルナ ・ 立ち絵").length,1);
assert.equal(album.children.some(c=>c.children[0]?.src==="data:image/jpeg;base64,BBBB"),false);
assert(!/id="(?:manualImageBatchFile|manualImageZipFile|editorImageBatchFile|editorImageZipFile)"/.test(html));
console.log("PASS: single active portrait, old image data preserved, image editing, old character codes, album deduplication and removal of expression/batch features");
