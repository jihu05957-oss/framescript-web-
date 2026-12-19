'use strict';
const slug=x=>String(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const alias={'newcastle-united':'newcastle','racing-de-santander':'racing-santander','tottenham-hotspur':'tottenham','manchester-united':'man-utd','manchester-city':'man-city','wolverhampton-wanderers':'wolves','leeds-united':'leeds','brighton-hove-albion':'brighton','brighton-and-hove-albion':'brighton','west-ham-united':'west-ham','afc-bournemouth':'bournemouth','nottingham-forest':'nottingham-forest','paris-saint-germain':'psg','bayern-munich':'bayern-munich','internazionale':'inter','ac-milan':'milan'};
const key=x=>alias[slug(x)]||slug(x);
const group={championship:'championship',epl:'premierleague',laliga:'primeradivision',bundesliga:'bundesliga',seriea:'seriea',ligue1:'ligue1',eredivisie:'eredivisie'};
const sm='https://www.sportsmole.co.uk/football/liverpool/title-race/feature/can-spurs-win-at-anfield-saturdays-premier-league-predictions_611434.html';
const teamNews='https://www.sportsmole.co.uk/football/brentford/injury-news/team-news/brentford-vs-newcastle-injury-suspension-list-predicted-xis_611339.html';
const feature={
 '2026-12-19/epl/brentford-vs-newcastle':[
 ['Sports Mole','2–1',sm],['Goal','3–2','https://www.goal.com/en-in/betting/tips/brentford-vs-newcastle-united-predictions-19-12-2026/A%3Ablta8583f2a1c6d2f23'],
 ['Forebet','2–3','https://www.forebet.com/en/football-match-previews/33225-brentford-aim-to-extend-home-streak-against-resilient-newcastle-united','홈 32% · 무 31% · 원정 37%'],
 ['Dimers',null,'https://www.dimers.com/epl/news/brentford-vs-newcastle-prediction-12-19-2026-ac','홈 승 47.7% · 무 23.8% · 원정 28.5% · 2.5 오버 57%'],
 ['FootballPredictions','2–2','https://footballpredictions.com/footballpredictions/premierleaguepredictions/brentford-vs-newcastle-prediction-19-12-2026/'],
 ['FPL Dave','1–0','https://www.fpldave.com/premier-league/predictions/brentford-vs-newcastle'],
 ['LeagueLane','1–2','https://leaguelane.com/predictions/brentford-vs-newcastle-2026-12-19/','승패 추천은 홈 승으로 스코어와 상충']],
 '2026-12-19/laliga/sevilla-vs-racing-santander':[
 ['FootballPredictions','2–1','https://footballpredictions.com/footballpredictions/primeradivisionpredictions/sevilla-vs-racing-santander-prediction-19-12-2026/'],
 ['LeagueLane','3–1','https://leaguelane.com/predictions/sevilla-vs-racing-santander-2026-12-19/']]
};
for(const [pair,score] of Object.entries({'bournemouth-vs-coventry-city':'3–0','leeds-vs-fulham':'2–0','man-city-vs-hull-city':'2–1','liverpool-vs-tottenham':'3–1'}))feature['2026-12-19/epl/'+pair]=[['Sports Mole',score,sm]];
for(const [league,article,scores] of [
 ['bundesliga','borussia-dortmund/predictions-bundesliga/feature/dortmund-to-maintain-title-advantage-saturdays-bundesliga-predictions_611507',{'bayer-leverkusen-vs-eintracht-frankfurt':'3–1','fc-augsburg-vs-sc-paderborn-07':'3–1','mainz-vs-fc-cologne':'2–2','mainz-vs-koln':'2–2','sv-elversberg-vs-hamburg-sv':'2–1','rb-leipzig-vs-borussia-dortmund':'1–2'}],
 ['seriea','sassuolo/serie-a-predictions/feature/milan-to-conquer-como-saturdays-serie-a-predictions_611484',{'sassuolo-vs-parma':'2–1','milan-vs-como':'2–1','as-roma-vs-juventus':'2–2'}],
 ['laliga','barcelona/race-for-the-la-liga-title/feature/barcelona-to-continue-winning-run-saturdays-la-liga-predictions_611436',{'sevilla-vs-racing-santander':'2–1','valencia-vs-espanyol':'1–1','osasuna-vs-villarreal':'1–1','barcelona-vs-real-sociedad':'3–1'}]
])for(const [pair,score] of Object.entries(scores)){
 const id='2026-12-19/'+league+'/'+pair;
 (feature[id]??=[]).push(['Sports Mole',score,'https://www.sportsmole.co.uk/football/'+article+'.html']);
}
function fpURL(g){
 const [date,league,pair]=previewKey(g).split('/');
 if(!group[league])return null;
 return 'https://footballpredictions.com/footballpredictions/'+group[league]+'predictions/'+pair+'-prediction-'+date.split('-').reverse().join('-')+'/';
}
const clean=s=>s.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;|\s+/gi,' ').trim();
function injuryTables(g,html){
 const [date,,pair]=previewKey(g).split('/');
 if(!html||!parse('FootballPredictions',html,pair,date))return [[],[]];
 const tables=[...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(x=>x[1]).filter(x=>/Player\s+Reason\s+Status/i.test(clean(x)));
 if(tables.length!==2)return [[],[]];
 return tables.map(t=>[...t.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(x=>{
  const [name,note,status]=[...x[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>clean(c[1]));
  if(!name||name.length>55||!/^(Out|Doubtful|Suspended|Questionable)$/i.test(status))return [];
  return [{name,note:note.slice(0,70),status,source:'FootballPredictions',url:fpURL(g)}];
 }));
}

const eflAliases={'west-bromwich-albion':'west-brom','bolton-wanderers':'bolton','cardiff-city':'cardiff','charlton-athletic':'charlton','swansea-city':'swansea','preston-north-end':'preston','derby-county':'derby','lincoln-city':'lincoln','norwich-city':'norwich','queens-park-rangers':'qpr'};
for(const [day,pairs] of Object.entries({
 '18':{'west-brom-vs-sheffield-united':'2–1'},
 '19':{'watford-vs-bolton':'1–2','birmingham-city-vs-west-ham':'2–2','bristol-city-vs-cardiff':'1–2','millwall-vs-charlton':'2–0','swansea-vs-preston':'2–1','southampton-vs-blackburn-rovers':'2–1','burnley-vs-stoke-city':'0–1','derby-vs-lincoln':'2–1','middlesbrough-vs-portsmouth':'2–0','norwich-vs-wolves':'1–1','wrexham-vs-qpr':'1–0'}
}))for(const [pair,score] of Object.entries(pairs))feature['2026-12-'+day+'/championship/'+pair]=[['FootballPredictions',score,'https://footballpredictions.com/footballpredictions/championshippredictions/?matchday=22-2026']];
function previewKey(g){
 const teamKey=name=>g.league==='championship'?(eflAliases[key(name)]||key(name)):key(name);
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(g.date));
 return date+'/'+g.league+'/'+teamKey(g.home.name)+'-vs-'+teamKey(g.away.name);
}
function news(g,side){
 if(previewKey(g)!=='2026-12-19/epl/brentford-vs-newcastle')return [];
 const names=side==='home'?['Callum Wilson','Rico Henry','Aaron Hickey','Nathan Collins','Jannik Schuster','Kristoffer Ajer','Yegor Yarmoliuk','Kaye Furo']:['Tino Livramento','Ewen Jaouen'];
 return names.map((name,i)=>({name,status:i<5?'Out':'Doubtful',source:'Sports Mole · 12/18',url:teamNews}));
}
function parse(site,html,pair,date){
 const [home,away]=pair.split('-vs-');
 const plain=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&ndash;|&#8211;|–/g,'-').replace(/\s+/g,' ');
 const [y,m,d]=date.split('-'),day=Number(d),month=new Date(date).toLocaleString('en-GB',{month:'long',timeZone:'UTC'});
 const when=new RegExp('\\b0?'+day+' '+month.slice(0,3)+'(?:'+month.slice(3)+')? '+y+'\\b','i');
 if(!slug(plain).includes(pair))return;
 if(site==='FPL Dave'){
  if(!plain.includes(' '+day+' '+month+' ·')||!plain.includes(month+' '+y))return;
 }else if(!when.test(plain))return;
 const match=site==='FootballPredictions'?plain.match(/Our prediction for this match is (.{1,65}?) (\d)\s*-\s*(\d) (.{1,65}?),/i):site==='LeagueLane'?plain.match(/correct score pick is (.{1,55}?) (\d)\s*-\s*(\d)\b/i):plain.match(/Our prediction: (.{1,55}?) (\d)\s*-\s*(\d)\b/i);
 if(!match)return;
 const who=key(match[1]);
 if(match[4]&&(who!==home||key(match[4])!==away))return;
 if(![home,away,'draw','a-draw'].includes(who))return;
 if(site==='FPL Dave'&&who===away)return; const reverse=!match[4]&&who===away;
 return reverse?match[3]+'–'+match[2]:match[2]+'–'+match[3];
}
async function previews(g,read){
 const id=previewKey(g),[date,league,pair]=id.split('/'),rows=(feature[id]||[]).map(([site,score,url,note])=>[site,score,url,note||"",true]);
 if(!group[league])return rows;
 const urls=[['FootballPredictions',fpURL(g)],['LeagueLane','https://leaguelane.com/predictions/'+pair+'-'+date+'/']];
 if(league==='epl')urls.push(['FPL Dave','https://www.fpldave.com/premier-league/predictions/'+pair]);
 await Promise.allSettled(urls.map(async([site,url])=>{
  if(rows.some(x=>x[0]===site))return;
  const score=parse(site,await read(url,true),pair,date);
  if(score)rows.push([site,score,url]);
 }));
 return rows;
}
module.exports={fpURL,injuryTables,news,previews,key,parse};