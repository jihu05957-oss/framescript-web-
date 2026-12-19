'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {LEAGUES}=require('./leagues'),{listDay,findGame,detail,SOURCE_HEALTH,getJson,normalizeESPN,kst}=require('./providers'),{model}=require('./model');
const national=require('./national');
const pipeline=require('./pipeline');
const PORT=process.env.PORT||3000,ROOT=path.resolve(__dirname,'public');
function send(res,status,payload){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','access-control-allow-origin':'same-origin'});res.end(JSON.stringify(payload));}
function validDate(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return false;const d=new Date(day+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===day&&Number(day.slice(0,4))>=2020&&Number(day.slice(0,4))<=2035;}
function demoGames(day){const t=new Date(day+'T08:00:00Z').getTime(),sports={soccer:1,baseball:1,basketball:1};
 const pairs={kleague1:['서울','전북'],kleague2:['부산','수원'],epl:['아스널','리버풀'],championship:['왓퍼드','볼턴'],laliga:['레알 마드리드','바르셀로나'],bundesliga:['바이에른 뮌헨','도르트문트'],seriea:['인터 밀란','유벤투스'],ligue1:['파리 생제르맹','마르세유'],eredivisie:['아약스','PSV'],j1:['가시마','우라와'],kbo:['LG','두산'],mlb:['LA 다저스','뉴욕 양키스'],npb:['요미우리','한신'],kbl:['서울 SK','창원 LG'],nba:['LA 레이커스','보스턴']};
 return LEAGUES.map((l,i)=>{
 const [home,away]=pairs[l.id]||['홈 대표팀','원정 대표팀'];
 const date=new Date(t+(i%7)*3600000).toISOString();
 return {id:'demo:'+l.id+':0',source:'가상 샘플 데이터',sourceType:'demo',externalId:'demo-'+i,league:l.id,leagueName:l.name,sport:l.sport,date,status:'scheduled',statusText:'DEMO',
 home:{id:'demo-home-'+l.id,name:home,short:home,score:null,logo:null,record:null},
 away:{id:'demo-away-'+l.id,name:away,short:away,score:null,logo:null,record:null},venue:null,detail:null,odds:null,demo:true};});}
function demoHistory(game){
 const out=[],date=new Date(game.date).getTime();
 for(const side of ['home','away'])for(let i=0;i<8;i++){
 const team=game[side],opponent={id:'demo-opponent-'+side+'-'+i,name:'샘플 상대 '+(i+1)},isHome=i%2===0;
 const v=game.sport==='soccer'?1:game.sport==='baseball'?4:90;
 const points=(i*17+game.league.length)%3-1;
 const gs=v+points*(game.sport==='basketball'?6:1),as=v-points*(game.sport==='basketball'?4:1);
 out.push({date:new Date(date-(i+1)*86400000*3).toISOString(),status:'final',
 home:{...isHome?team:opponent,score:isHome?gs:as},away:{...isHome?opponent:team,score:isHome?as:gs}});
 }return out;
}
async function handler(req,res){
 const url=new URL(req.url,'http://localhost'),route=url.pathname;
 if(req.method!=='GET')return send(res,405,{error:'GET만 허용됩니다.'});
 if(route==='/api/health')return send(res,200,{ok:true,app:'MatchScope Pro',time:new Date().toISOString(),providers:[...SOURCE_HEALTH.values()],national:national.health()});
 if(route==='/api/leagues')return send(res,200,{leagues:LEAGUES});
 if(route==='/api/batch/status'){
  const date=url.searchParams.get('date');
  if(!validDate(date))return send(res,400,{error:'날짜 형식 오류'});
  return send(res,200,pipeline.status(date));
 }
 if(route==='/api/batch/start'){
  const date=url.searchParams.get('date');
  if(!validDate(date))return send(res,400,{error:'날짜 형식 오류'});
  try{return send(res,200,await pipeline.start(date));}
  catch(error){return send(res,429,{error:String(error.message||error).slice(0,240)})}
 }
 if(route==='/api/games'||route==='/api/analysis'||route==='/api/scouting'){
 const date=url.searchParams.get('date');
 if(!validDate(date))return send(res,400,{error:'YYYY-MM-DD 형식의 유효한 날짜를 입력하세요.'});
 const demo=url.searchParams.get('demo')==='1';
 try{
 if(route==='/api/games'){
 if(demo){const games=demoGames(date);return send(res,200,{date,timezone:'Asia/Seoul',games,statuses:LEAGUES.map(l=>({id:l.id,league:l.name,count:games.filter(g=>g.league===l.id).length,status:'demo',coverage:'가상'})),demo:true,complete:false,generatedAt:new Date().toISOString(),warning:'가상 경기이며 실제 경기나 예측 결과가 아닙니다.'});}
 return send(res,200,await listDay(date));
 }
 const id=url.searchParams.get('id');
 if(!id||id.length>120)return send(res,400,{error:'경기 ID를 확인하세요.'});
 if(route==='/api/scouting'){
  if(demo)return send(res,400,{error:'실제 경기만 지원합니다.'});
  const data=await pipeline.researchOne(date,id);
  return send(res,200,await require('./scouting').scout(data));
 }
 if(!demo)return send(res,200,await pipeline.researchOne(date,id));
 const started=Date.now();
 const game=demo?demoGames(date).find(g=>g.id===id):await findGame(date,id);
 if(!game)return send(res,404,{error:'선택한 날짜에서 해당 경기를 찾지 못했습니다. 다시 검색해 주세요.'});
 const emptyExtra=()=>({injuries:[],lineups:[],odds:[],news:[],h2h:[],available:[]});
 let facts;
 if(demo){facts={history:demoHistory(game),extra:emptyExtra(),errors:[]};}
 else{
  let timer;
  try{
   facts=await Promise.race([
    detail(game),
    new Promise(resolve=>{timer=setTimeout(()=>resolve({history:[],extra:emptyExtra(),errors:['상세 데이터 조회 제한시간 9초 초과: 확인된 경기 정보와 리그 기본 통계로 제한 분석합니다.']}),9000);})
   ]);
  }finally{if(timer)clearTimeout(timer);}
 }
 const prediction=model(game,facts.history,{strength:facts.strength||null});
 console.info('Match analysis',JSON.stringify({league:game.league,source:game.sourceType,ms:Date.now()-started,history:facts.history.length,issues:facts.errors.length}));
 return send(res,200,{game,history:facts.history,extra:facts.extra,errors:facts.errors,prediction,generatedAt:new Date().toISOString(),strength:facts.strength||null,analysisMode:facts.errors.length?'limited':'standard',
 limitations:['공개 자료로 확인되지 않은 부상·선발·배당 등은 제공되지 않습니다.','통계 예측은 경기 결과나 수익을 보장하지 않습니다.','리그별 무료 소스 데이터가 누락될 수 있습니다.']});
 }catch(e){console.error(route,e?.message);return send(res,502,{error:'공개 경기 데이터를 가져오지 못했습니다.',detail:String(e?.message||e).slice(0,250)});}
 }
 if(route.startsWith('/api/'))return send(res,404,{error:'지원하지 않는 API'});
 let filename=route==='/'?'/index.html':route;try{filename=decodeURIComponent(filename);}catch{return send(res,400,{error:'잘못된 경로'});}
 const full=path.resolve(ROOT,'.'+filename);
 if(!full.startsWith(ROOT+path.sep))return send(res,403,{error:'접근 불가'});
 fs.readFile(full,(e,data)=>{if(e){res.writeHead(404);return res.end('Not found');}
 const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
 res.writeHead(200,{'content-type':mime[path.extname(full)]||'application/octet-stream','x-content-type-options':'nosniff','cache-control':path.extname(full)==='.html'?'no-cache':'public,max-age=3600'});res.end(data);});
}
const server=http.createServer((req,res)=>Promise.resolve(handler(req,res)).catch(e=>{if(!res.headersSent)send(res,500,{error:'예상하지 못한 서버 오류'});}));
if(require.main===module)server.listen(PORT,'0.0.0.0',()=>{
 console.log('MatchScope Pro listening on '+PORT);
 national.load().then(x=>{
  console.log('National history dataset ready',JSON.stringify({rows:x.rows.length,latest:x.latest}));
  for(const [home,away] of [['Japan','Brazil'],['Saudi Arabia','South Korea']]){
   try{
    const fixture={id:'startup-check',date:'2026-11-14T11:00:00Z',sport:'soccer',league:'intl-friendly',status:'scheduled',home:{id:'home-'+home,name:home},away:{id:'away-'+away,name:away}};
    const facts=national.matchFacts(fixture,x),result=model(fixture,facts.history,{strength:facts.strength});
    console.info('National historical strength self-check',JSON.stringify({home,away,homeElo:facts.strength.homeRating,awayElo:facts.strength.awayRating,homeRecords:result.home.count,awayRecords:result.away.count,modelAvailable:result.available,homeWin:result.probabilities.home,awayWin:result.probabilities.away,referenceDate:'2026-11-14',hypothetical:true}));
   }catch(e){console.warn('National sample strength check failed',home,away,String(e.message||e))}
  }
 }).catch(e=>console.warn('National history dataset unavailable',String(e.message||e)));

 // Live end-to-end smoke checks use actual provider fixtures and exact team results, not synthetic data.
 (async()=>{
  const day=kst(new Date()),d=new Date(day+'T12:00:00Z');
  for(const league of LEAGUES.filter(l=>['nba','epl','kleague1','j1'].includes(l.id))){
   try{
    const root='https://site.api.espn.com/apis/site/v2/sports/'+league.sport+'/'+league.espn;
    const days=[-1,0,1,2].map(offset=>new Date(+d+offset*86400000).toISOString().slice(0,10));
    const responses=await Promise.allSettled(days.map(date=>getJson(root+'/scoreboard?dates='+date.replace(/-/g,'')+'&limit=300',240000)));
    const fixtures=responses.flatMap(r=>r.status==='fulfilled'?(r.value.events||[]).map(e=>normalizeESPN(e,league)):[]).filter(g=>g&&g.status==='scheduled'&&Date.parse(g.date)>Date.now());
    const game=fixtures[0];if(!game){console.info('Live analysis check',JSON.stringify({league:league.id,fixture:'none found'}));continue;}
    const facts=await detail(game),m=model(game,facts.history,{strength:facts.strength||null});
    console.info('Live analysis check',JSON.stringify({league:league.id,home:game.home.name,away:game.away.name,date:game.date,history:facts.history.length,finished:facts.history.filter(x=>x.status==='final'&&Number.isFinite(x.home.score)&&Number.isFinite(x.away.score)).length,homeRecords:m.home.count,awayRecords:m.away.count,available:m.available,injuries:facts.extra.injuries?.length||0,errors:facts.errors}));
   }catch(e){console.warn('Live analysis check error',league.id,String(e.message||e));}
  }
 })().catch(e=>console.warn('Live analysis checks failed',String(e.message||e)));

});
module.exports={server,handler,validDate};