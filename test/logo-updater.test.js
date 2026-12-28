import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const updater=fileURLToPath(new URL('../tools/copy-release-files.mjs',import.meta.url));
const required=['src/worker.js','public/app.js','public/index.html','public/style.css','public/manifest.webmanifest','public/icon-192.png','public/icon-512.png','public/release.json','package.json','test/federation.test.js'];
const brand=['public/brand-logo-v2.svg','public/brand-mark-v2.svg','public/brand-mask-v2.svg','public/icon-maskable-512.png'];
function fixture(f){
 const d=mkdtempSync(join(tmpdir(),'logo-update-test-'));try{
 const g=(...args)=>execFileSync('git',args,{cwd:d,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const put=(p,s)=>{mkdirSync(dirname(join(d,p)),{recursive:true});writeFileSync(join(d,p),s)};
 const get=p=>readFileSync(join(d,p),'utf8');
 const commit=()=>{g('add','-A');g('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','test');return g('rev-parse','HEAD')};
 const invoke=(ref,v)=>spawnSync(process.execPath,[updater,ref,v],{cwd:d,encoding:'utf8'});
 g('init','-q');for(const p of required)put(p,p);put('public/release.json','{"version":"1.9.207"}');put('wrangler.jsonc','owner config');put('.dev.vars','synthetic placeholder');put('migrations/0001.sql','original');put('public/custom.png','owner custom');put('public/ui-assets.js','owner optional');const owner=commit();
 f({g,put,get,commit,invoke,owner,d});
 }finally{rmSync(d,{recursive:true,force:true})}
}
test('new exact release includes all four logo assets, old dependencies, tests and migrations only; retains owner config/custom assets',()=>fixture(x=>{
 const {g,put,get,commit,invoke,owner}=x;
 put('public/release.json','{"version":"1.9.208"}');for(const p of brand)put(p,'approved '+p);
 put('public/ui-assets.js','new registry');put('test/ui-locale-fixture.js','fixture');put('src/group-media.js','module');put('migrations/0047.sql','additive');
 put('wrangler.jsonc','untrusted different config');put('.dev.vars','untrusted placeholder');put('public/custom.png','untrusted replacement');put('public/unapproved.js','untrusted new');const upstream=commit();g('checkout','-q','--detach',owner);
 assert.equal(invoke(upstream,'1.9.208').status,0);
 for(const p of brand)assert.equal(get(p),'approved '+p);
 assert.equal(get('public/ui-assets.js'),'new registry');assert.equal(get('test/ui-locale-fixture.js'),'fixture');assert.equal(get('src/group-media.js'),'module');assert.equal(get('migrations/0047.sql'),'additive');
 assert.equal(get('wrangler.jsonc'),'owner config');assert.equal(get('.dev.vars'),'synthetic placeholder');assert.equal(get('public/custom.png'),'owner custom');assert.doesNotMatch(g('diff','--cached','--name-only'),/custom|unapproved|wrangler|dev.vars/);
}));
test('older source rollback, wrong version and unchanged selected version cannot stage changes',()=>fixture(({g,put,commit,invoke,owner})=>{
 put('public/release.json','{"version":"1.9.193"}');const old=commit();g('checkout','-q','--detach',owner);
 assert.notEqual(invoke(old,'1.9.193').status,0);assert.notEqual(invoke(old,'1.9.208').status,0);assert.equal(invoke(owner,'1.9.207').status,0);assert.equal(g('status','--short'),'');
}));
test('new version without branding preserves existing optional file; partial branding and changed migration fail before writing',()=>fixture(({g,put,get,commit,invoke,owner,d})=>{
 put('public/release.json','{"version":"1.9.208"}');put('public/app.js','next');rmSync(join(d,'public/ui-assets.js'));const next=commit();
 put(brand[0],'partial');const partial=commit();g('checkout','-q','--detach',next);put('migrations/0001.sql','changed');const changed=commit();g('checkout','-q','--detach',owner);
 assert.notEqual(invoke(partial,'1.9.208').status,0);assert.notEqual(invoke(changed,'1.9.208').status,0);assert.equal(g('status','--short'),'');
 assert.equal(invoke(next,'1.9.208').status,0);assert.equal(get('public/ui-assets.js'),'owner optional');
}));
test('malicious source symlink is rejected before replacing any file',()=>fixture(({g,put,commit,invoke,owner,d})=>{
 put('public/release.json','{"version":"1.9.208"}');for(const p of brand.slice(1))put(p,'test');symlinkSync('../wrangler.jsonc',join(d,brand[0]));const bad=commit();g('checkout','-q','--detach',owner);assert.notEqual(invoke(bad,'1.9.208').status,0);assert.equal(g('status','--short'),'');
}));
