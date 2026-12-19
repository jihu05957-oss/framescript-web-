'use strict';
const {LEAGUES,leagueById,espnPath}=require('./leagues');
const {day:kblOfficialDay,recent:kblOfficialRecent}=require('./kbl');
const national=require('./national');
const ESPN='https://site.api.espn.com/apis/site/v2/sports';
const TSDB='https://www.thesportsdb.com/api/v1/json/123';
const CACHE=new Map(),SOURCE_HEALTH=new Map(),GAME_INDEX=new Map(),DAY_DATA=new Map();
let active=0;const queue=[];
function gate(){return new Promise(resolve=>{const run=()=>{active++;resolve(()=>{active--;if(queue.length)queue.shift()();})};if(active<6)run();else queue.push(run);});}
async function getJson(url,ttl=300000){
 const old=CACHE.get(url),now=Date.now();
 if(old?.data&&now-old.at<ttl)return old.data;
 if(old?.pending)return old.pending;
 const pending=(async()=>{const release=await gate();const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9500);
 try{const response=await fetch(url,{headers:{accept:'application/json','user-agent':'MatchScope-Pro/1.0'},signal:controller.signal});
 if(!response.ok)throw Error('HTTP '+response.status);
 const data=await response.json();CACHE.set(url,{at:Date.now(),data});return data;}
 finally{clearTimeout(timeout);release();}})();
 CACHE.set(url,{pending,at:now});
 try{return await pending}catch(e){if(old?.data){CACHE.set(url,old);return old.data;}CACHE.delete(url);throw e;}
}
async function deadline(promise,ms){
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('data source request exceeded '+ms+'ms')),ms)})]);}
 finally{if(timer)clearTimeout(timer);}
}
function kst(d){const v=new Date(d);return Number.isFinite(v.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(v):null;}
function iso(d){if(d==null||d==='')return null;const x=new Date(d);return Number.isFinite(x.getTime())?x.toISOString():null;}
function shift(day,offset){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
function scoreValue(v){
 if(v&&typeof v==='object')v=v.value??v.displayValue??v.score;
 if(v===null||v===undefined||String(v).trim()==='')return null;
 const n=Number(v);return Number.isFinite(n)&&n>=0?n:null;
}
function eventState(e,c){
 const t=[e.status?.type,c.status?.type,e.status,c.status].filter(v=>v&&typeof v==='object');
 const cancelled=t.some(v=>/postpon|cancel|abandon|suspend|forfeit/i.test([v.name,v.description,v.detail,v.shortDetail].join(' ')));
 if(cancelled)return 'cancelled';
 if(t.some(v=>v.completed===true||v.state==='post'||/^(STATUS_)?FINAL(?:_|$)|^full.time$|^final$/i.test(String(v.name||v.description||''))))return 'final';
 if(t.some(v=>v.state==='in'))return 'live';
 return 'scheduled';
}
function normalizeESPN(e,l){
 const c=e.competitions?.[0]||{},teams=c.competitors||[];
 const x=teams.find(t=>t.homeAway==='home'),y=teams.find(t=>t.homeAway==='away');
 if(!x||!y)return null;
 const date=iso(e.date||c.date),status=eventState(e,c);
 const team=t=>({id:String(t.team?.id||t.id||''),name:t.team?.displayName||t.team?.name||'미확인',short:t.team?.shortDisplayName||t.team?.abbreviation||'',logo:t.team?.logo||t.team?.logos?.[0]?.href||null,score:status==='final'||status==='live'?scoreValue(t.score):null,record:t.records?.[0]?.summary||null,rank:t.curatedRank?.current||null});
 if(!date||!e.id||!String(x.team?.id||x.id||'')||!String(y.team?.id||y.id||''))return null;
 const type=c.status?.type||e.status?.type||{};
 return {id:'espn:'+l.id+':'+e.id,source:'ESPN 공개 데이터',sourceType:'espn',externalId:String(e.id),league:l.id,leagueName:l.name,sport:l.sport,
 date,status,statusText:type.shortDetail||type.description||'',home:team(x),away:team(y),venue:c.venue?.fullName||null,detail:null,odds:null};
}
function normalizeTSDB(e,l){
 if(!e.idEvent||!e.strHomeTeam||!e.strAwayTeam)return null;
 const day=e.dateEvent,tm=e.strTime,ts=iso(e.strTimestamp||((day&&tm&&/^\d\d:\d\d/.test(tm))?day+'T'+tm.slice(0,8)+'Z':day?day+'T12:00:00Z':null));
 const v=x=>(x===null||x===undefined||x==='')?null:Number(x),hs=v(e.intHomeScore),as=v(e.intAwayScore);
 const st=String(e.strStatus||''),live=/live|progress|half|quarter|inning/i.test(st),cancelled=/postpon|cancel|abandon|suspend/i.test(st),scheduled=/not started|scheduled|tbd|NS/i.test(st),done=!live&&!cancelled&&!scheduled&&Number.isFinite(hs)&&Number.isFinite(as);
 return {id:'tsdb:'+l.id+':'+e.idEvent,source:'TheSportsDB 무료 API',sourceType:'tsdb',externalId:String(e.idEvent),league:l.id,leagueName:l.name,sport:l.sport,date:ts,
 status:cancelled?'cancelled':done?'final':live?'live':'scheduled',statusText:e.strStatus||'',home:{id:String(e.idHomeTeam||e.strHomeTeam),name:e.strHomeTeam,short:e.strHomeTeam,logo:e.strHomeTeamBadge||null,score:Number.isFinite(hs)?hs:null,record:null},
 away:{id:String(e.idAwayTeam||e.strAwayTeam),name:e.strAwayTeam,short:e.strAwayTeam,logo:e.strAwayTeamBadge||null,score:Number.isFinite(as)?as:null,record:null},
 venue:e.strVenue||null,detail:null,odds:null};
}
async function espnSchedule(l,date){
 if(!l.espn)return {games:[],ok:false};
 const ds=[date,shift(date,-1)];const results=await Promise.allSettled(ds.map(d=>getJson(ESPN+'/'+espnPath(l.sport)+'/'+l.espn+'/scoreboard?dates='+d.replace(/-/g,'')+'&limit=300',240000)));
 const games=results.flatMap(r=>r.status==='fulfilled'?(r.value.events||[]).map(e=>normalizeESPN(e,l)).filter(Boolean):[]);
 return {ok:results.some(r=>r.status==='fulfilled'),games:games.filter(g=>kst(g.date)===date)};
}
async function tsdbSchedule(l,date){
 if(!l.tsdb)return {games:[],ok:false};
 const dates=[date,shift(date,-1)];let ok=false;const games=[];
 for(const d of dates){try{const data=await getJson(TSDB+'/eventsday.php?d='+d+'&l='+l.tsdb,720000);ok=true;
 for(const e of data.events||[])if(String(e.idLeague)===String(l.tsdb)){
 const game=normalizeTSDB(e,l);if(game&&(kst(game.date)===date||(!e.strTimestamp&&e.dateEvent===date)))games.push(game);
 }}catch(e){}}
 return {ok,games};
}
function comparableName(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 .replace(/\b(football club|fc|cf|afc|sc|club|national team)\b/g,'').replace(/[^a-z0-9가-힣]+/g,'').trim();}
const variants={racingdesantander:'racingsantander',koln:'cologne',laclippers:'losangelesclippers',jefunitedichiharachiba:'jefunitedchiba'};
function canonicalTeam(s){const k=comparableName(s);return variants[k]||k;}
function namesEqual(a,b){const x=canonicalTeam(a),y=canonicalTeam(b);return !!x&&!!y&&(x===y||(x.length>=4&&y.length>=4&&(x.includes(y)||y.includes(x))));}
function unique(games){
 const out=[];
 for(const g of games){if(!g?.date||!g.home||!g.away)continue;
 const i=out.findIndex(v=>v.league===g.league&&kst(v.date)===kst(g.date)
  &&Math.abs(new Date(v.date)-new Date(g.date))<10800000
  &&namesEqual(v.home.name,g.home.name)&&namesEqual(v.away.name,g.away.name));
 if(i<0)out.push(g);
 else if(g.sourceType==='espn'||g.sourceType==='kbl')out[i]=g;
 }
 return out;
}
async function oneDay(l,date){
 if(l.id==='kbl'){
  let official={ok:false,games:[]},fallback={ok:false,games:[]},error=null;
  try{official=await kblOfficialDay(date)}catch(e){error=String(e.message||e).slice(0,120)}
  if(!official.games.length)try{fallback=await tsdbSchedule(l,date)}catch(e){}
  const games=unique([...official.games,...fallback.games]);
  const status={id:l.id,league:l.name,count:games.length,official:official.ok,tsdb:fallback.ok,status:official.ok||fallback.ok?'ok':'unavailable',coverage:'미보장',error};
  SOURCE_HEALTH.set(l.id,{...status,checkedAt:new Date().toISOString()});return {games,status};
 }

 let a={games:[],ok:false},b={games:[],ok:false};
 try{a=await espnSchedule(l,date);}catch(e){}
 try{b=await tsdbSchedule(l,date);}catch(e){}
 const games=unique([...a.games,...b.games]);
 const status={id:l.id,league:l.name,count:games.length,espn:a.ok,tsdb:b.ok,status:a.ok||b.ok?'ok':'unavailable',coverage:'미보장'};
 SOURCE_HEALTH.set(l.id,{...status,checkedAt:new Date().toISOString()});return {games,status};
}
async function rawDay(date){
 const results=await Promise.allSettled(LEAGUES.map(l=>oneDay(l,date)));
 const games=unique(results.flatMap(r=>r.status==='fulfilled'?r.value.games:[])).sort((a,b)=>(a.date||'').localeCompare(b.date||''));
 const statuses=LEAGUES.map((l,i)=>results[i].status==='fulfilled'?results[i].value.status:{id:l.id,league:l.name,count:0,status:'unavailable',coverage:'미보장'});
 const now=Date.now();
 for(const game of games)GAME_INDEX.set(date+'|'+game.id,{game,at:now});
 if(GAME_INDEX.size>6000){for(const [key,val] of GAME_INDEX)if(now-val.at>1800000)GAME_INDEX.delete(key);}
 return {date,timezone:'Asia/Seoul',games,statuses,generatedAt:new Date().toISOString(),complete:false,
 warning:'무료 제공처 데이터는 리그별 커버리지가 달라 전체 경기의 누락 여부를 보장할 수 없습니다.'};
}
async function listDay(date){
 const old=DAY_DATA.get(date),now=Date.now();
 if(old?.data&&now-old.at<240000)return old.data;
 if(old?.pending)return old.pending;
 const promise=rawDay(date);
 DAY_DATA.set(date,{pending:promise,at:now});
 try{
  const data=await promise;DAY_DATA.set(date,{data,at:Date.now()});
  if(DAY_DATA.size>20){for(const [key,v] of DAY_DATA)if(Date.now()-v.at>900000)DAY_DATA.delete(key);}
  return data;
 }catch(err){DAY_DATA.delete(date);throw err;}
}

async function findGame(date,id){
 const cache=GAME_INDEX.get(date+'|'+id);
 if(cache&&Date.now()-cache.at<1800000)return cache.game;
 const bits=String(id).split(':');
 if(bits.length<3||!['espn','tsdb','kbl'].includes(bits[0]))return null;
 const league=leagueById(bits[1]);
 if(!league)return null;
 const result=await oneDay(league,date);
 for(const game of result.games)GAME_INDEX.set(date+'|'+game.id,{game,at:Date.now()});
 return result.games.find(game=>game.id===id)||null;
}
async function espnRecent(g,l){
 const ids=[g.home.id,g.away.id].filter(Boolean),year=Number((g.date||'').slice(0,4))||new Date().getFullYear(),out=[];
 const month=Number((g.date||'').slice(5,7))||1;
 const season=l.sport==='basketball'?month>=7?year+1:year:l.sport==='soccer'?month>=7?year+1:year:year;
 const seasons=l.sport==='soccer'?[year,year-1]:[season,season-1];
 const urls=ids.flatMap(id=>seasons.map(y=>ESPN+'/'+espnPath(l.sport)+'/'+l.espn+'/teams/'+encodeURIComponent(id)+'/schedule?season='+y+'&limit=100'));
 const responses=await Promise.allSettled(urls.map(u=>getJson(u,1200000)));
 for(const r of responses)if(r.status==='fulfilled')for(const e of r.value.events||[]){const v=normalizeESPN(e,l);if(v)out.push(v);}
 return [...new Map(out.map(x=>[x.externalId,x])).values()];
}
async function tsdbRecent(g,l){
 const ids=[g.home.id,g.away.id],all=[];
 const responses=await Promise.allSettled(ids.map(id=>getJson(TSDB+'/eventslast.php?id='+encodeURIComponent(id),900000)));
 for(const r of responses)if(r.status==='fulfilled')for(const e of r.value.results||[]){const v=normalizeTSDB(e,l);if(v)all.push(v);}
 return [...new Map(all.map(x=>[x.externalId,x])).values()];
}
function readableStatus(s){
 if(typeof s==='string')return s;
 if(!s||typeof s!=='object')return '';
 return s.description||s.displayName||s.name||s.abbreviation||s.type?.description||'';
}
function parseInjuryRows(data,team,url){
 const rows=Array.isArray(data?.injuries)?data.injuries:Array.isArray(data?.items)?data.items:[];
 const output=[];
 for(const entry of rows){
  const athlete=entry.athlete||entry.player||entry;
  const name=athlete.displayName||athlete.fullName||entry.name;
  if(!name)continue;
  const sub=Array.isArray(entry.injuries)?entry.injuries:[entry];
  for(const item of sub.slice(0,3)){
   const text=[readableStatus(item.status),readableStatus(item.type),readableStatus(item.details?.type),readableStatus(item.details?.detail)].filter(Boolean).join(' / ');
   const status=text||'상태 미확인';
   output.push({team,name,status,source:'ESPN 선수 상태',sourceUrl:url,checkedAt:new Date().toISOString(),updatedAt:item.date||item.updated||null});
  }
 }
 return [...new Map(output.map(r=>[r.team+'|'+r.name+'|'+r.status,r])).values()];
}
function parseLeaderRows(data,team,url){
 const sections=[...(Array.isArray(data?.leaders)?data.leaders:[]),...(Array.isArray(data?.teamLeaders)?data.teamLeaders:[])];
 const rows=new Map();
 for(const group of sections){
  const name=String(group.displayName||group.name||group.category?.displayName||group.category||'주요 기록').slice(0,35);
  const athletes=Array.isArray(group.leaders)?group.leaders:Array.isArray(group.athletes)?group.athletes:[];
  for(const item of athletes.slice(0,3)){
   const nameValue=item.athlete?.displayName||item.athlete?.fullName||item.displayName||item.name;
   if(!nameValue)continue;
   const key=String(nameValue).toLowerCase(),prev=rows.get(key)||{team,name:nameValue,categories:[],sourceUrl:url};
   if(!prev.categories.includes(name))prev.categories.push(name);rows.set(key,prev);
  }
 }
 return [...rows.values()];
}
async function espnSupplement(g,l){
 const extra={injuries:[],lineups:[],odds:[],news:[],leaders:[],h2h:[],available:[]};
 const root=ESPN+'/'+espnPath(l.sport)+'/'+l.espn,ids=[g.home.id,g.away.id];
 const eventUrl=root+'/summary?event='+encodeURIComponent(g.externalId),newsUrl=root+'/news?limit=80';
 const injuryUrls=ids.map(id=>root+'/teams/'+encodeURIComponent(id)+'/injuries');
 const leaderUrls=ids.map(id=>root+'/teams/'+encodeURIComponent(id)+'/leaders');
 // Independent requests in one wave prevent optional news/leader fetches from delaying core injury data.
 const jobs=[eventUrl,...injuryUrls,...leaderUrls,newsUrl];
 const settled=await Promise.allSettled(jobs.map((u,i)=>deadline(getJson(u,i===0?900000:i<3?600000:1200000),7200)));
 if(settled[0].status==='fulfilled'){
  const d=settled[0].value;
  for(const p of d.pickcenter||[])if(p.details||p.overUnder)extra.odds.push({provider:p.provider?.name||'ESPN',spread:p.details||null,total:p.overUnder||null,sourceUrl:eventUrl});
  for(const t of d.header?.competitions?.[0]?.competitors||[])if(t.records?.length)extra.available.push((t.team?.displayName||'')+': '+t.records.map(r=>r.summary).join(', '));
  if(g.status==='live'||g.status==='final')for(const r of d.rosters||[]){
   const players=(r.roster||[]).filter(p=>p.starter===true).map(p=>p.athlete?.displayName).filter(Boolean);
   if(players.length)extra.lineups.push({team:r.team?.displayName||'',players,kind:'경기 종료/진행 중 확인된 라인업',sourceUrl:eventUrl});
  }
 }
 for(let i=0;i<2;i++){
  const team=i===0?g.home.name:g.away.name;
  if(settled[1+i].status==='fulfilled')extra.injuries.push(...parseInjuryRows(settled[1+i].value,team,injuryUrls[i]));
  if(settled[3+i].status==='fulfilled')extra.leaders.push(...parseLeaderRows(settled[3+i].value,team,leaderUrls[i]));
 }
 if(settled[5].status==='fulfilled')for(const a of (settled[5].value.articles||[]).slice(0,80)){
  const title=a.headline||a.title,url=a.links?.web?.href||a.links?.mobile?.href;
  if(title&&typeof url==='string'&&url.startsWith('https://'))extra.news.push({title:String(title).slice(0,180),url,source:'ESPN 기사',publishedAt:a.published||a.lastModified||null});
 }
 extra.sourceChecks=jobs.map((url,i)=>({label:['경기 요약','홈팀 부상','원정팀 부상','홈팀 주요 선수','원정팀 주요 선수','현지 뉴스'][i],ok:settled[i].status==='fulfilled',sourceUrl:url}));
 return extra;
}
async function detail(g){
 const l=leagueById(g.league);if(!l)throw Error('리그를 찾지 못했습니다.');
 const international=l.id.startsWith('intl-');
 const emptyExtra=()=>({injuries:[],lineups:[],odds:[],news:[],leaders:[],h2h:[],available:[]});
 const promises=[
  g.sourceType==='kbl'?kblOfficialRecent(g):g.sourceType==='espn'&&l.espn?espnRecent(g,l):tsdbRecent(g,l),
  g.sourceType==='espn'&&l.espn?espnSupplement(g,l):Promise.resolve(emptyExtra()),
  international?national.load().then(dataset=>national.matchFacts(g,dataset)):Promise.resolve(null)
 ];
 const results=await Promise.allSettled(promises.map(p=>deadline(p,8800)));
 const extra=results[1].status==='fulfilled'?results[1].value:emptyExtra();
 const match=results[2].status==='fulfilled'?results[2].value:null;
 const raw=results[0].status==='fulfilled'?results[0].value:[];
 // Preserve the CC0 history and append verified ESPN matches after that dataset's last date,
 // along with any upcoming matches; no double-counting old historical fixtures.
 const history=match&&match.history.length?[
  ...match.history,
  ...raw.filter(e=>e.date&&(!match.strength.sourceLastMatch||e.date.slice(0,10)>match.strength.sourceLastMatch))
 ]:raw;
 const errors=results.filter(r=>r.status==='rejected').map(r=>String(r.reason?.message||r.reason||'자료 수집 실패').slice(0,200));
 if(match?.strength){
  const s=match.strength;
  extra.available.push('국가대표 Elo(자체 계산) '+g.home.name+' '+(s.homeRating??'미확인')+', '+g.away.name+' '+(s.awayRating??'미확인'));
  extra.available.push('국가대표 완료 경기 기록 '+s.homeGames+' / '+s.awayGames+'경기 (최근 24개월)');
  extra.available.push('A매치 원본 자료 마지막 경기 '+s.sourceLastMatch);
 }
 return {history,extra,errors,strength:match?.strength||null};
}

module.exports={unique,LEAGUES,listDay,findGame,detail,getJson,SOURCE_HEALTH,normalizeESPN,normalizeTSDB,kst,parseInjuryRows,parseLeaderRows};