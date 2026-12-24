// Serves public/ and the Netlify functions locally against a fake Mailcoach + fake Reacher.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
export const log = [];
const PORT_MC = 4501, PORT_SITE = 4500;
const people = [['a1','anna@example.gr',['verified-2026-12','hygiene-ok']],['a2','bob@example.gr',[]],['a3','info@firm.gr',[]],['a4','gone@example.gr',[]],['a5','cat@gmial.com',[]],['a6','Dora@Example.gr',[]],['a7','dora@example.gr',[]],['a8','junk',[]],['a9','eve@catchall.gr',[]],['b1','tom@example.gr',[]]]
  .map(([k,email,tags])=>({uuid:`00000000-0000-0000-0000-0000000000${k.replace(/\D/g,'').padStart(2,'0')}${k[0]==='b'?'1':'0'}`.slice(0,36),email,tags}));
http.createServer((req,res)=>{ let b=''; req.on('data',c=>b+=c); req.on('end',()=>{
  const send=(c,o)=>{res.writeHead(c,{'content-type':'application/json'});res.end(o?JSON.stringify(o):'');};
  log.push(`${req.method} ${req.url} ${b}`);
  if(req.headers.authorization!=='Bearer T')return send(401,{});
  if(req.url==='/api/email-lists')return send(200,{data:[{uuid:'11111111-1111-1111-1111-111111111111',name:'Test list',active_subscribers_count:10}],links:{next:null}});
  if(req.url.includes('filter[status]=unconfirmed'))return send(200,{data:[{uuid:'22222222-2222-2222-2222-222222222221',email:'u1@example.gr'},{uuid:'22222222-2222-2222-2222-222222222222',email:'u2@example.gr'}],links:{next:null}});
  if(req.method==='POST'&&req.url.endsWith('/unsubscribe')){res.writeHead(204);return res.end();}
  if(req.method==='POST'&&req.url.endsWith('/confirm')){res.writeHead(200);return res.end('');}
  if(req.method==='GET'&&req.url.startsWith('/api/subscribers/22222222-2222-2222-2222-222222222222'))return send(200,{data:{status:'subscribed'}});
  if(req.method==='GET'&&req.url.startsWith('/api/subscribers/2222'))return send(200,{data:{status:'unconfirmed'}});
  if(req.method==='POST'&&req.url.endsWith('/subscribers'))return send(201,{data:{}});
  if(req.method==='GET'&&req.url==='/api/suppressions')return send(200,{data:[{email:'blocked@example.gr'}].concat(process.env.UNS_TEST?[{email:'Bob@Example.gr'}]:[]),links:{next:null}});
  const base='http://127.0.0.1:'+PORT_MC+'/api/email-lists/11111111-1111-1111-1111-111111111111/subscribers';
  if(req.method==='GET'&&req.url.includes('/subscribers')&&!req.url.includes('page=2'))return send(200,{data:people.slice(0,6),links:{next:base+'?page=2'+(req.url.includes('filter[status]')?'':'&all=1')}});
  if(req.url.includes('page=2'))return send(200,{data:people.slice(6).concat(req.url.includes('all=1')?[{uuid:'x',email:'old@example.gr',tags:[]}]:[]),links:{next:null}});
  send(200,{});
});}).listen(PORT_MC,'127.0.0.1');
process.env.APP_PASSWORD='pw';process.env.MAILCOACH_API_URL=`http://127.0.0.1:${PORT_MC}/api`;process.env.MAILCOACH_TOKEN='T';
if(!process.env.NO_REACHER)process.env.REACHER_URL=`http://127.0.0.1:${PORT_SITE}/fake-reacher`;
const fns={};for(const n of['lists','subscribers','verify','tag','suppress','suppressions','add','config','confirm','unsub'])fns['/api/'+n]=(await import(`../netlify/functions/${n}.mjs`)).default;
const types={'.html':'text/html','.js':'text/javascript'};
http.createServer((req,res)=>{ let b=''; req.on('data',c=>b+=c); req.on('end',async()=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/__last'){res.writeHead(200);return res.end(global.__last||'');}
  if(u.pathname==='/__fix'){global.__fixed=true;res.writeHead(200);return res.end('ok');}
  if(u.pathname==='/__count'){res.writeHead(200);return res.end(String(global.__rc||0));}
  if(u.pathname==='/fake-reacher'){const e=JSON.parse(b).to_email;global.__rc=(global.__rc||0)+1;global.__last=b;if(e.startsWith('slow')&&!global.__fixed)return;res.writeHead(200,{'content-type':'application/json'});if(e.endsWith('@catchall.test'))return res.end(JSON.stringify({is_reachable:'risky',misc:{},smtp:{is_catch_all:true},mx:{accepts_mail:true}}));if(e.endsWith('@deadco.test'))return res.end(JSON.stringify({is_reachable:'invalid',misc:{},smtp:{},mx:{accepts_mail:false}}));return res.end(JSON.stringify({is_reachable:e.startsWith('gone')?'invalid':e.startsWith('eve')?'risky':'safe',misc:{},smtp:{is_catch_all:e.startsWith('eve')},mx:{accepts_mail:true}}));}
  if(u.pathname==='/__log'){res.writeHead(200);return res.end(JSON.stringify(log));}
  if(fns[u.pathname]){const r=await fns[u.pathname](new Request('http://x'+req.url,{method:req.method,headers:req.headers,body:b||undefined}));res.writeHead(r.status,{'content-type':'application/json'});return res.end(await r.text());}
  const f=path.join('public',u.pathname==='/'?'index.html':u.pathname);
  if(fs.existsSync(f)){res.writeHead(200,{'content-type':types[path.extname(f)]||'text/plain'});return res.end(fs.readFileSync(f));}
  res.writeHead(404);res.end();
});}).listen(PORT_SITE,'127.0.0.1');
