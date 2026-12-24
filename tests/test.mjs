import http from 'node:http'; import assert from 'node:assert/strict';
import { analyse, plan, toCsv, groupOf, applyPrior, tagsFor, suppressible, verifiedTag, HY, parseCsv, csvToSubscribers, inspectCsv, buildSubscribers, sanitizeTag } from '../public/logic.js';

// ---- logic
const subs = [
 ['u1','Maria@Example.gr'],['u2','maria@example.gr'],['u3','anna@gmial.com'],['u4','info@firm.gr'],['u5','x@mailinator.com'],['u6','not-an-email'],['u7','<eva@example.gr>'],['u8','bob@example.com'],['u9','tom@example.com'],['u10','ria@example.com']
].map(([uuid,email]) => ({ uuid: '00000000-0000-0000-0000-0000000000'+String(uuid.slice(1)).padStart(2,'0'), email, first_name:'', last_name:'', tags:[] }));
const items = analyse(subs);
assert.equal(items[1].hard, 'duplicate'); assert.equal(items[2].suggestion, 'anna@gmail.com'); assert.equal(items[3].role, true);
assert.equal(items[4].hard, 'disposable address'); assert.equal(items[5].hard, 'invalid format'); assert.equal(items[6].email_clean, 'eva@example.gr');
items[0].reach='safe'; items[6].reach='safe'; items[7].reach='invalid'; items[8].reach='unknown'; items[9].reach='risky'; items[3].reach='safe';
const o = { reacher:true, includeUnknown:true, includeRisky:false, includeRole:false, shuffle:false, batches:2 };
const p = plan(items, o);
assert.deepEqual(p.batches.map(b=>b.length), [2,1]);
assert.deepEqual(p.review.map(i=>i.email_clean).sort(), ['anna@gmial.com','info@firm.gr','ria@example.com']);
assert.equal(p.exclude.length, 4);
console.log('batches', p.batches.map(b=>b.map(i=>i.email_clean)), 'review', p.review.map(i=>i.email_clean), 'exclude', p.exclude.map(i=>i.email_clean));

// ---- functions against fake Mailcoach + fake Reacher
const hits = [];
const srv = http.createServer((req, res) => {
  let body=''; req.on('data',c=>body+=c); req.on('end',()=>{
    hits.push(`${req.method} ${req.url}`);
    const send=(code,obj,h={})=>{res.writeHead(code,{'content-type':'application/json',...h});res.end(obj?JSON.stringify(obj):'');};
    const origin=`http://127.0.0.1:${srv.address().port}`;
    if (req.headers.authorization!=='Bearer TOKEN' && !req.url.startsWith('/reacher')) return send(401,{});
    if (req.method==='POST' && req.url.match(/\/subscribers$/)) { const j=JSON.parse(body); hits.push('ADD '+body); return j.email==='exists@x.gr' ? send(422,{message:'exists'}) : send(201,{data:{email:j.email}}); }
    if (req.method==='GET' && req.url==='/api/suppressions') return send(200,{data:[{email:'Blocked@X.gr'}],links:{next:null}});
    if (req.url==='/api/email-lists') return send(200,{data:[{uuid:'11111111-1111-1111-1111-111111111111',name:'Friends',active_subscribers_count:3}],links:{next:null}});
    if (req.url.startsWith('/api/email-lists/11111111-1111-1111-1111-111111111111/subscribers')) {
      if (!req.url.includes('page=2')) return send(200,{data:[{uuid:'a',email:'one@x.gr',tags:['vip']},{uuid:'b',email:'two@x.gr',tags:[{name:'t'}]}],links:{next:`${origin}/api/email-lists/11111111-1111-1111-1111-111111111111/subscribers?filter[status]=subscribed&page=2`}});
      return send(200,{data:[{uuid:'c',email:'three@x.gr'}],links:{next:null}});
    }
    if (req.method==='POST' && req.url.match(/^\/api\/subscribers\/[0-9a-f-]{36}\/tags$/)) { hits.push('BODY '+body); return send(200,{data:{}}); }
    if (req.method==='DELETE' && req.url.match(/\/tags$/)) { hits.push('DELBODY '+body); return send(200,{}); }
    if (req.method==='POST' && req.url==='/api/suppressions') { const e=JSON.parse(body).email; hits.push('SUPP '+e); return e==='dup@x.gr' ? send(422,{message:'exists'}) : send(201,{data:{email:e,reason:'manual'}}); }
    if (req.url==='/reacher') { const e=JSON.parse(body).to_email; return send(200,{is_reachable:e.startsWith('bad')?'invalid':'safe',misc:{is_role_account:e.startsWith('info')},smtp:{is_catch_all:e.startsWith('catch')},mx:{accepts_mail:true}}); }
    send(404,{});
  });
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const port=srv.address().port;
process.env.APP_PASSWORD='pw'; process.env.MAILCOACH_API_URL=`http://127.0.0.1:${port}/api`; process.env.MAILCOACH_TOKEN='TOKEN'; process.env.REACHER_URL=`http://127.0.0.1:${port}/reacher`;
const addF=(await import('../netlify/functions/add.mjs')).default, supprListF=(await import('../netlify/functions/suppressions.mjs')).default;
const suppressF=(await import('../netlify/functions/suppress.mjs')).default;
const lists=(await import('../netlify/functions/lists.mjs')).default, subsF=(await import('../netlify/functions/subscribers.mjs')).default,
      verify=(await import('../netlify/functions/verify.mjs')).default, tag=(await import('../netlify/functions/tag.mjs')).default;
const R=(path,method='GET',body,pw='pw')=>new Request('http://site'+path,{method,headers:{'x-app-password':pw,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});

assert.equal((await lists(R('/api/lists','GET',null,'nope'))).status,401);
assert.deepEqual((await (await lists(R('/api/lists'))).json()).lists,[{uuid:'11111111-1111-1111-1111-111111111111',name:'Friends',count:3}]);
const sj=await (await subsF(R('/api/subscribers?list=11111111-1111-1111-1111-111111111111'))).json();
assert.deepEqual(sj.subscribers.map(s=>s.email),['one@x.gr','two@x.gr','three@x.gr']); assert.deepEqual(sj.subscribers[1].tags,['t']); assert.equal(sj.next,null);
assert.equal((await subsF(R('/api/subscribers?list=../../etc'))).status,400);
let v=await (await verify(R('/api/verify','POST',{email:'ok@x.gr'}))).json(); assert.equal(v.reach,'safe');
v=await (await verify(R('/api/verify','POST',{email:'bad@x.gr'}))).json(); assert.equal(v.reach,'invalid');
v=await (await verify(R('/api/verify','POST',{email:'info@x.gr'}))).json(); assert.match(v.why,/role/);
assert.equal((await verify(R('/api/verify','POST',{email:'nope'}))).status,400);
const ok=await tag(R('/api/tag','POST',{uuid:'22222222-2222-2222-2222-222222222222',tags:['clean-2026-12-batch-1']})); assert.equal(ok.status,200);
assert.ok(hits.some(h=>h.startsWith('BODY ')&&h.includes('clean-2026-12-batch-1')));
assert.equal((await tag(R('/api/tag','POST',{uuid:'bad',tags:['x']}))).status,400);
assert.equal((await tag(R('/api/tag','POST',{uuid:'22222222-2222-2222-2222-222222222222',tags:['<script>']}))).status,400);
// ---- repeat-run logic
const NOW = new Date('2026-12-21T10:00:00Z');
const mk = (email, tags, extra={}) => ({ uuid:'u', email, email_clean:email, first_name:'', last_name:'', tags, hard:'', suggestion:'', role:false, reach:'', why:'', ...extra });
const A = mk('a@x.gr',['verified-2026-11','hygiene-ok']), B = mk('b@x.gr',['verified-2026-06','hygiene-ok']), C = mk('c@x.gr',['hygiene-ok']), D = mk('d@x.gr',['verified-2026-12','hygiene-invalid']), E = mk('e@x.gr',['verified-2026-12']);
assert.equal(applyPrior([A,B,C,D,E],3,NOW),2);                      // A (1 month old) and D reused; B too old, C/E incomplete
assert.equal(A.reach,'safe'); assert.equal(A.prior,true); assert.equal(D.reach,'invalid'); assert.equal(B.reach,''); assert.equal(E.reach,'');
assert.equal(applyPrior([mk('z@x.gr',['verified-2026-11','hygiene-ok'])],0,NOW),0);   // "never skip"
assert.equal(verifiedTag(NOW),'verified-2026-12');
// new result: adds verified + outcome, removes the stale outcome
let t = tagsFor(mk('n@x.gr',['hygiene-risky','vip'],{reach:'safe'}),'send',NOW);
assert.deepEqual(t.add,['verified-2026-12','hygiene-ok']); assert.deepEqual(t.remove,['hygiene-risky']);
// reused result: no new verified tag, nothing to remove
t = tagsFor(A,'send',NOW); assert.deepEqual(t.add,['hygiene-ok']); assert.deepEqual(t.remove,[]);
// local checks only (no Reacher): ready contacts still get a tag
t = tagsFor(mk('l@x.gr',[],{}),'send',NOW); assert.deepEqual(t.add,['hygiene-ok']);
t = tagsFor(mk('r@x.gr',['hygiene-ok'],{}),'review',NOW); assert.deepEqual(t.add,['hygiene-review']); assert.deepEqual(t.remove,['hygiene-ok']);
t = tagsFor(mk('bad',[],{hard:'invalid format'}),'exclude',NOW); assert.deepEqual(t.add,['hygiene-exclude','hygiene-invalid']);
t = tagsFor(mk('g@x.gr',[],{reach:'invalid'}),'exclude',NOW); assert.deepEqual(t.add,['verified-2026-12','hygiene-exclude','hygiene-invalid']);
// hand decisions override the review group, but never hard problems or a missing mailbox
const oo={reacher:false,includeUnknown:true,includeRisky:false,includeRole:false};
let d=mk('info@x.gr',[],{role:true}); assert.equal(groupOf(d,oo),'review'); d.decision='include'; assert.equal(groupOf(d,oo),'send'); d.decision='exclude'; assert.equal(groupOf(d,oo),'exclude');
d=mk('a@x.gr',[],{hard:'duplicate',decision:'include'}); assert.equal(groupOf(d,oo),'exclude');
d=mk('a@x.gr',[],{reach:'invalid',decision:'include'}); assert.equal(groupOf(d,{...oo,reacher:true}),'exclude');
d=mk('a@gmial.com',[],{suggestion:'a@gmail.com'}); assert.equal(groupOf(d,oo),'review');
// suppression eligibility: only "mailbox not found", never typos, format problems, risky or unknown
assert.equal(suppressible(mk('a@b.gr',[],{reach:'invalid'})),true);
assert.equal(suppressible(mk('a@gmial.com',[],{reach:'invalid',suggestion:'a@gmail.com'})),false);
assert.equal(suppressible(mk('a@b.gr',[],{reach:'risky'})),false); assert.equal(suppressible(mk('a@b.gr',[],{reach:'unknown'})),false);
assert.equal(suppressible(mk('a@b.gr',[],{reach:'invalid',hard:'duplicate'})),false);

// ---- functions: tag + remove, suppress
hits.length=0;
let r=await tag(R('/api/tag','POST',{uuid:'22222222-2222-2222-2222-222222222222',tags:['b-1','verified-2026-12','hygiene-ok'],remove:['hygiene-risky']})); assert.equal(r.status,200);
assert.ok(hits.some(h=>h.startsWith('DELBODY')&&h.includes('hygiene-risky')));
assert.equal((await tag(R('/api/tag','POST',{uuid:'22222222-2222-2222-2222-222222222222',tags:['x'],remove:['vip']}))).status,400);   // only hygiene-* may be removed
hits.length=0;
r=await suppressF(R('/api/suppress','POST',{email:'gone@x.gr'})); assert.equal(r.status,200); assert.ok(hits.includes('SUPP gone@x.gr'));
r=await suppressF(R('/api/suppress','POST',{email:'dup@x.gr'})); assert.equal((await r.json()).already,true);
assert.equal((await suppressF(R('/api/suppress','POST',{email:'nope'}))).status,400);
assert.equal((await suppressF(R('/api/suppress','POST',{email:'a@b.gr'},'wrong'))).status,401);
const evil=await import('../netlify/functions/_lib.mjs');
await assert.rejects(()=>evil.mailcoach('',{url:'http://evil.example/api/x'}),/another host/);
process.env.REACHER_URL='';
console.log('all tests passed'); srv.close();
