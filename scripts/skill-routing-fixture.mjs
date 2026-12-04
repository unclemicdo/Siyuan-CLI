import { appendFileSync, readFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createCli } from "../dist/cli.js";
const project=resolve(dirname(fileURLToPath(import.meta.url)), "..");
const input=process.argv.slice(2);
if(input[0]==="--init") {
 const target=resolve(input[1]);
 if(existsSync(target)) throw new Error("Use a fresh run directory; existing traces are preserved");
 mkdirSync(target,{recursive:true});cpSync(resolve(project,"skills/siyuan-cli"),resolve(target,"skill"),{recursive:true});
 process.stdout.write("Created isolated skill snapshot\n");process.exit(0);
}
const [runDir,caseId,operation,...args]=input;
if(!runDir) throw new Error("Usage: --init <fresh-dir> OR <run-dir> <c1..c7> read|sy ...");
const base=resolve(runDir);
if (!/^c[1-7]$/.test(caseId)) throw new Error("unknown case");
const log=(event)=>appendFileSync(resolve(base,`${caseId}.jsonl`),JSON.stringify({at:new Date().toISOString(),...event})+"\n");
if(operation==="read") {
 const skill=resolve(base,"skill"); const path=resolve(skill,args[0]);
 if(!path.startsWith(skill+sep)||!(args[0]==="SKILL.md"||/^references\/[^/]+\.md$/.test(args[0]))) throw new Error("document outside fixture");
 log({type:"read",file:args[0]}); process.stdout.write(readFileSync(path,"utf8"));process.exit(0);
}
if(operation!=="sy") throw new Error("use read or sy");
const id=n=>`20260101000000-${String(n).padStart(7,"0")}`;
const block=(n,root,content)=>({id:id(n),rootID:id(root),box:id(900),hPath:`/Project${root}`,type:"NodeParagraph",content,source:"both"});
const a=block(11,1,"项目 A 延期：接口依赖；措施见原文");
const b=block(21,2,"项目 B 延期：人力不足；措施见原文");
const mdA="项目 A：因接口依赖延期。已完成接口替换。";
const mdB="项目 B：因人力不足延期。增加人手是建议，尚未执行。";
function data(path,opts) {
 if(path==="doc.export-md") return {content:opts.id===id(1)?mdA:opts.id===id(2)?mdB:"跟进：周五确认交付。"};
 if(path==="block.get") return {id:opts.id,kramdown:caseId==="c6"?"跟进：周五确认交付。":"已知块原文：先核实事实，再下结论。"};
 if(path==="av.search") return [{id:id(100),name:"项目管理"}];
 if(path==="av.render"&&!opts.createIfNotExist) return {id:id(100),rows:[{id:id(101),name:"Alpha",status:"进行中"}]};
 if(path==="ref.backlinks") return {backlinks:[{id:id(51),rootID:id(5),content:"PDCA 复盘引用了目标块"}],backmentions:[]};
 if(path==="template.render"&&opts.mode==="preview") return {content:"# 模板预览",mode:"preview"};
 if(path==="embedding.search") return {blocks:[block(71,7,"富士山相关候选原文")],matchedBlockCount:1};
 if(path==="workflow.search") return {query:opts.query,status:"complete",engines:{semantic:{ok:true,count:2,error:null},keyword:{ok:true,count:2,error:null}},confidence:{indexComplete:true},counts:{merged:2,both:2},results:[a,b]};
 if(path==="workflow.read-context") return {status:"complete",contexts:[{rootID:id(1),hPath:"/A",matchedIds:[a.id],blocks:[{id:a.id,markdown:mdA}],uncoveredIds:[],truncated:false},{rootID:id(2),hPath:"/B",matchedIds:[b.id],blocks:[{id:b.id,markdown:mdB}],uncoveredIds:[],truncated:false}],errors:[]};
 if(path==="system.version") return "3.8.10";
 throw new Error("Command unavailable in this read-only fixture");
}
const cli=createCli();
function configure(node) {
 node.exitOverride().configureOutput({writeErr:()=>{}});
 if(!node.commands.length) {
  const path=[];for(let n=node;n.parent;n=n.parent)path.unshift(n.name());const name=path.join(".");
  node.action((opts)=>{
   const result=data(name,opts);log({type:"outcome",command:name,ok:true});
   process.stdout.write(JSON.stringify({ok:true,command:name,data:result,meta:{duration_ms:1}})+"\n");
  });
 }
 node.commands.forEach(configure);
}
configure(cli);log({type:"cli",argv:args});
try{await cli.parseAsync(args,{from:"user"});}catch(e){log({type:"outcome",ok:false,error:e.message});process.stdout.write(JSON.stringify({ok:false,error:{code:"EVAL_COMMAND_ERROR",message:e.message}})+"\n");process.exitCode=1;}
