'use strict';
const slug=x=>String(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const alias={'newcastle-united':'newcastle','racing-de-santander':'racing-santander','tottenham-hotspur':'tottenham','manchester-united':'man-utd','manchester-city':'man-city','wolverhampton-wanderers':'wolves','leeds-united':'leeds','brighton-hove-albion':'brighton','brighton-and-hove-albion':'brighton','west-ham-united':'west-ham','afc-bournemouth':'bournemouth','nottingham-forest':'nottingham-forest','paris-saint-germain':'psg','bayern-munich':'bayern-munich','internazionale':'inter','ac-milan':'milan'};
const key=x=>alias[slug(x)]||slug(x);
const group={epl:'premierleague',laliga:'primeradivision',bundesliga:'bundesliga',seriea:'seriea',ligue1:'ligue1',eredivisie:'eredivisie'};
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
function previewKey(g){
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(g.date));
 return date+'/'+g.league+'/'+key(g.home.name)+'-vs-'+key(g.away.name);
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
 const id=previewKey(g),[date,league,pair]=id.split('/'),rows=[...(feature[id]||[])];
 if(!group[league])return rows;
 const urls=[['FootballPredictions','https://footballpredictions.com/footballpredictions/'+group[league]+'predictions/'+pair+'-prediction-'+date.split('-').reverse().join('-')+'/'],['LeagueLane','https://leaguelane.com/predictions/'+pair+'-'+date+'/']];
 if(league==='epl')urls.push(['FPL Dave','https://www.fpldave.com/premier-league/predictions/'+pair]);
 await Promise.allSettled(urls.map(async([site,url])=>{
  if(rows.some(x=>x[0]===site))return;
  const score=parse(site,await read(url,true),pair,date);
  if(score)rows.push([site,score,url]);
 }));
 return rows;
}
module.exports={news,previews,key,parse};