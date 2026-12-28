// Local trusted updater, never fetched from the release being installed.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,lstatSync,mkdirSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';
const git=(args,opts={})=>execFileSync('git',args,{maxBuffer:32*1024*1024,...opts});
const fail=m=>{throw Error(m)};
const [ref,wanted]=process.argv.slice(2);
if(!ref||!wanted)fail('Exact fetched release ref and version required');
const version=x=>{if(typeof x!=='string'||!/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(x))fail('Invalid release version');return x.split('.').map(Number)};
const compare=(a,b)=>{a=version(a);b=version(b);for(let i=0;i<3;i++)if(a[i]!==b[i])return Math.sign(a[i]-b[i]);return 0};
const commit=git(['rev-parse','--verify',ref+'^{commit}'],{encoding:'utf8'}).trim();
const tree=new Map(git(['ls-tree','-rz',commit],{encoding:'utf8'}).split('\0').filter(Boolean).map(line=>{const i=line.indexOf('\t');return [line.slice(i+1),line.slice(0,i).split(' ')]}));
const required=['src/worker.js','public/app.js','public/index.html','public/style.css','public/manifest.webmanifest','public/icon-192.png','public/icon-512.png','public/release.json','package.json','test/federation.test.js'];
const optional=['src/group-ai.js','src/group-media.js','src/image-generation.js','src/receiver.js','src/telegram-receiver.js','public/ai-clay-sprite-v1.jpeg','public/ai-image-output.js','public/brand-logo-v2.svg','public/brand-mark-v2.svg','public/brand-mask-v2.svg','public/composer-clay-blue-v4.png','public/composer-clay-defined-v2.png','public/composer-clay-gray-v5.png','public/composer-clay-unified-v3.png','public/composer-clay-user-v1.png','public/composer-clay-white-v7.png','public/composer-record-white-v1.png','public/grok-clay-black-v1.png','public/i18n.js','public/icon-maskable-512.png','public/image-native-smoke.html','public/image-native-smoke.js','public/image-native-smoke.webp','public/office-artifacts.js','public/settings-clay-sprite-v1.png','public/ui-assets.css','public/ui-assets.js','public/ui-avatar-glyphs-v1.svg','test/ui-locale-fixture.js'];
const data=p=>{const e=tree.get(p);if(!e||e[0]!=='100644'||e[1]!=='blob')fail('Expected regular source file: '+p);return git(['cat-file','blob',e[2]])};
const safeDestination=p=>{for(const part of p.split('/').map((_,i,a)=>a.slice(0,i+1).join('/'))){let st;try{st=lstatSync(part)}catch(e){if(e.code==='ENOENT')continue;throw e;}if(st.isSymbolicLink()||(part!==p&&!st.isDirectory())||(part===p&&!st.isFile()))fail('Unsafe local destination: '+part);}};
const incoming=JSON.parse(data('public/release.json')).version;version(wanted);if(incoming!==wanted)fail('Selected upstream version changed');
safeDestination('public/release.json');
const current=JSON.parse(readFileSync('public/release.json','utf8')).version;
if(compare(incoming,current)<0)fail('Refusing rollback from '+current+' to '+incoming);
if(compare(incoming,current)===0){console.log('Already at selected release; no changes');process.exit(0);}
const planned=new Map();
for(const p of [...required,...optional.filter(x=>tree.has(x))]){safeDestination(p);planned.set(p,data(p));}
// New brand is an indivisible bundle; older sources omit all four and retain owner files.
const brand=optional.filter(p=>p.startsWith('public/brand-')||p==='public/icon-maskable-512.png');
if(brand.some(p=>tree.has(p))&&!brand.every(p=>tree.has(p)))fail('Incomplete brand assets');
for(const p of tree.keys()){
 if(!/^migrations\/[0-9A-Za-z_-]+\.sql$/.test(p))continue;
 safeDestination(p);const bytes=data(p);
 if(existsSync(p)){if(!readFileSync(p).equals(bytes))fail('Existing migration differs: '+p);}
 else planned.set(p,bytes);
}
for(const [p,bytes] of planned){mkdirSync(dirname(p),{recursive:true});writeFileSync(p,bytes);}
git(['add','--',...planned.keys()]);
console.log('Staged approved files from exact release '+incoming);
