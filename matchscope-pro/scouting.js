'use strict';
const {leagueById}=require('./leagues');
const {previews,key,news,fpURL,injuryTables}=require('./previews');
const {statusRank}=require('./insights');
const {parseInjuryRows}=require('./providers');
const memo=new Map(),waiting=[];
let busy=0;
async function read(url,html=false){
 const old=memo.get(url);
 if(old&&old.until>Date.now())return old.task;
 if(busy>=12&&waiting.length>=36)throw Error('busy');
 const task=(async()=>{
 if(busy>=12)await new Promise(resolve=>waiting.push(resolve));else busy++;
 try{
 const r=await fetch(url,{signal:AbortSignal.timeout(5200),headers:{'user-agent':'MatchScope-Pro/2.0',accept:html?'text/html':'application/json'}});
 if(!r.ok||html&&new URL(r.url).pathname!==new URL(url).pathname)throw Error('unavailable');
 if(html)return (await r.text()).slice(0,1600000);
 return await r.json();
 }finally{if(waiting.length)waiting.shift()();else busy--}
 })();
 if(memo.size>=100)memo.delete(memo.keys().next().value);
 memo.set(url,{task,until:Date.now()+180000});
 try{return await task}catch(e){memo.delete(url);throw e}
}
const arr=x=>Array.isArray(x)?x.filter(Boolean):[];
const same=(a,b)=>a!=null&&b!=null&&String(a)===String(b);
function players(d,id,sport){
 const rows=[];
 function add(name,pos,starter){
 if(!name||rows.some(p=>p.name===name))return;
 const raw=String(pos?.abbreviation||pos?.name||(typeof pos==="string"?pos:"")||'').toUpperCase();
 const role=sport==='soccer'?(/^G|KEEP/.test(raw)?'GK':/BACK|DEF|^D|^[LRC]B|^CD|^[LR]CD|^C[LR]D|^D[LR]?C|^CD[LR]|^[LR]-CD/.test(raw)?'DF':/MID|M/.test(raw)?'MF':/FORWARD|^F|^[LR]F|WING|STRIKER|^ST/.test(raw)?'FW':''):sport==='basketball'?raw.split('-')[0]:raw;
 rows.push({name,role,starter:starter===true||starter===1||starter==='true'});
 }
 for(const t of arr(d.rosters))if(same(t.team?.id,id))for(const p of arr(t.roster))add(p.athlete?.displayName,p.position||p.athlete?.position,p.starter);
 for(const t of arr(d.boxscore?.players))if(same(t.team?.id,id))for(const s of arr(t.statistics)){
 if(sport==='baseball'&&!/batting|hitting/i.test(s.name||s.type))continue;
 for(const p of arr(s.athletes))if(!p.didNotPlay)add(p.athlete?.displayName,p.position||p.athlete?.position,p.starter);
 }
 for(const p of arr(d.lineup))if(same(p.idTeam,id)&&p.strSubstitutes!=null)add(p.strPlayer,p.strPosition,/^(no|0|false)$/i.test(p.strSubstitutes));
 return rows;
}
function fplRows(data,team,url){
 const club=arr(data.teams).find(t=>key(t.name)===key(team.name)||t.short_name&&t.short_name===team.short);
 if(!club)return [];
 return arr(data.elements).filter(p=>p.team===club.id&&['i','s','d'].includes(p.status)).map(p=>({name:p.first_name+' '+p.second_name,alias:p.web_name,
 status:p.status==='s'?'Suspended':p.status==='i'&&p.chance_of_playing_next_round===0?'Out':'Doubtful',note:p.news?.slice(0,100),source:'FPL',url}));
}
const norm=x=>key(x).replace(/yehor|yegor/,'yegor').replace(/valentino-livramento/,'tino-livramento');
function project(frames,availability,n){
 const ref=frames.find(f=>f.rows.some(p=>p.starter));
 if(!ref)return {list:[],changes:[]};
 const base=ref.rows.filter(p=>p.starter).slice(0,n),pool=new Map(),changes=[];
 frames.forEach((f,i)=>f.rows.forEach(p=>{
 const k=norm(p.name),v=pool.get(k)||{...p,weight:0,starts:0};
 v.weight+=(p.starter?4:1)*(3-i);v.starts+=Number(p.starter);pool.set(k,v);
 }));
 const flags=p=>availability.filter(a=>norm(a.name)===norm(p.name)||a.alias&&norm(a.alias)===norm(p.name));
 const out=p=>flags(p).some(a=>statusRank(a.status)==='결장');
 const risk=p=>flags(p).some(a=>statusRank(a.status)==='출전 불확실');
 const used=new Set(base.map(p=>norm(p.name)));
 const list=[];
 for(const p of base){
 let pick=pool.get(norm(p.name));
 if(out(p)){
 pick=[...pool.values()].filter(q=>p.role&&p.role===q.role&&!used.has(norm(q.name))&&!out(q)).sort((a,b)=>Number(risk(a))-Number(risk(b))||b.weight-a.weight)[0];
 changes.push(p.name+' 결장 분류 → '+(pick?pick.name:'동일 포지션 대체 미정'));
 if(!pick)continue;
 used.add(norm(pick.name));
 }
 list.push({name:pick.name,role:pick.role,starts:pick.starts,uncertain:risk(pick)});
 }
 return {list,changes,reference:ref.date};
}
async function scout(d,fetcher=read){
 const g=d.game,l=leagueById(g.league),sport=g.sport,n=sport==='soccer'?11:sport==='basketball'?5:9;
 const root='https://site.api.espn.com/apis/site/v2/sports/'+sport+'/'+l.espn;
 const espn=g.sourceType==='espn'&&l.espn;
 const urlFor=e=>e.sourceType==='espn'&&espn&&/^\d+$/.test(e.externalId)?root+'/summary?event='+e.externalId:e.sourceType==='tsdb'&&/^\d+$/.test(e.externalId)?'https://www.thesportsdb.com/api/v1/json/123/lookuplineup.php?id='+e.externalId:null;
 const get=url=>url?fetcher(url).catch(()=>null):Promise.resolve(null);
 const current=get(urlFor(g)),upcoming=g.status==='scheduled'&&Date.parse(g.date)>Date.now();
 const fplUrl='https://fantasy.premierleague.com/api/bootstrap-static/';
 const fpl=get(upcoming&&g.league==='epl'?fplUrl:null);
 const foreign=previews(g,fetcher);
 const fpLink=upcoming&&fpURL(g);
 const injuries=fpLink?fetcher(fpLink,true).then(html=>injuryTables(g,html)).catch(()=>[[],[]]):Promise.resolve([[],[]]);
 const teams=await Promise.all(['home','away'].map(async side=>{
 const team=g[side],injUrl=upcoming&&espn?root+'/teams/'+encodeURIComponent(team.id)+'/injuries':null;
 const injury=get(injUrl);
 const prior=arr(d.history).filter(e=>e.status==='final'&&e.id!==g.id&&Date.parse(e.date)<Date.parse(g.date)&&Date.parse(e.date)<Date.now()&&(same(e.home.id,team.id)||same(e.away.id,team.id))).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,3);
 const frames=await Promise.all(prior.map(async e=>{
 const url=urlFor(e),data=await get(url);
 return {url,date:e.date,opponent:same(e.home.id,team.id)?e.away.name:e.home.name,rows:data?players(data,team.id,sport):[]};
 }));
 const [event,inj,fp]=await Promise.all([current,injury,fpl]);
 const actual=event?players(event,team.id,sport).filter(p=>p.starter):[];
 const availability=upcoming?news(g,side):[];
 if(fp)availability.push(...fplRows(fp,team,fplUrl));
 if(inj)for(const p of parseInjuryRows(inj,team.name,injUrl)){
 if(p.updatedAt&&Date.parse(p.updatedAt)<Date.now()-30*86400000)continue;
 availability.push({name:p.name,status:p.status,source:'ESPN',url:injUrl});
 }
 if(upcoming)for(const t of arr(event?.injuries))if(same(t.team?.id,team.id))for(const p of arr(t.injuries)){
 if(p.athlete?.displayName&&typeof p.status==='string')availability.push({name:p.athlete.displayName,status:p.status,source:'ESPN 경기 정보',url:urlFor(g)});
 }
 const poolNames=[...new Set(frames.flatMap(f=>f.rows.map(p=>p.name)))];
 for(const a of (await injuries)[side==='home'?0:1]){
  const candidates=poolNames.filter(full=>norm(full)===norm(a.name)||norm(full[0]+' '+full.split(' ').slice(1).join(' '))===norm(a.name));
  if(candidates.length===1)a.alias=candidates[0];
  availability.push(a);
 }
 const unique=[...new Map(availability.map(a=>[norm(a.name)+'|'+a.status+'|'+a.source,a])).values()];
 const full=actual.length===n;
 const expected=!full&&upcoming?project(frames,unique,n):null;
 return {team:team.name,actual,expected,n,full,availability:unique.map(a=>({...a,label:statusRank(a.status)})),frames:frames.map(f=>({...f,rows:f.rows.filter(p=>p.starter).map(p=>p.name)}))};
 }));
 const rows=await foreign,event=await current,p=event?.predictor;
 if(upcoming&&same(p?.homeTeam?.id,g.home.id)&&same(p?.awayTeam?.id,g.away.id)){
 const h=Number(p.homeTeam.gameProjection),a=Number(p.awayTeam.gameProjection);
 if(h>0&&a>0&&Math.abs(h+a-100)<0.2&&sport!=='soccer')rows.push(['ESPN',null,urlFor(g),'홈 '+h+'% · 원정 '+a+'%']);
 }
 return {teams,rows,upcoming,currentUrl:urlFor(g),at:new Date().toISOString()};
}
module.exports={scout,players,project,fplRows};