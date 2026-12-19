const test=require('node:test'),assert=require('node:assert/strict');
const {project,players,scout}=require('../scouting');
const {parse,previews}=require('../previews');
const {model}=require('../model');
const g={id:'e',league:'epl',sport:'soccer',date:'2026-12-19T12:30Z',home:{name:'Brentford',id:'1'},away:{name:'Newcastle United',id:'2'},sourceType:'espn',externalId:'10',status:'scheduled'};
test('Replace unavailable starters only within role',()=>{
 const frames=[{date:'x',rows:[{name:'A',role:'DF',starter:true},{name:'B',role:'GK',starter:true},{name:'D',role:'FW',starter:true},{name:'C',role:'DF',starter:false}]}];
 const v=project(frames,[{name:'A',status:'Out'},{name:'B',status:'Suspended'},{name:'D',status:'Questionable'}],11);
 assert.deepEqual(v.list.map(x=>x.name),['C','D']);assert(v.list[1].uncertain);
});
test('Read only matching fixtures and explicit score fields',async()=>{
 const html='Brentford vs Newcastle 19 Dec 2026 Our prediction for this match is Brentford 2 - 2 Newcastle, a Draw.';
 assert.equal(parse('FootballPredictions',html,'brentford-vs-newcastle','2026-12-19'),'2–2');
 assert(!parse('FootballPredictions',html,'brentford-vs-newcastle','2025-12-19'));
 assert(!parse('FootballPredictions',html,'brentford-vs-chelsea','2026-12-19'));
 assert.equal((await previews(g,async()=>'' )).length,7);
});
test('Keep reported starters separate from projection',async()=>{
 const data={rosters:[{team:{id:1},roster:Array.from({length:11},(_,i)=>({starter:true,athlete:{displayName:'Player'+i}}))}]};
 assert.equal(players(data,'2','soccer').length,0);
 const s=await scout({game:g,history:[]},async()=>data);
 assert(s.teams[0].full);assert.equal(s.teams[0].expected,null);
});
test('KBL uses its own reference and normalized probabilities',()=>{
 const m=model({...g,sport:'basketball',league:'kbl'},[1,2,3].map(i=>({...g,status:'final',date:'2026-11-0'+i,home:{id:'1',score:81},away:{id:'2',score:70}})));
 assert.equal(m.defaultLine,154.5);assert(Math.abs(m.probabilities.home+m.probabilities.away-1)<1e-8);
 assert.equal(m.trace.hw,1/3);
});
test('Pair availability tables with matching dated forecasts',()=>{
 const {injuryTables}=require('../previews');
 const html='Brentford vs Newcastle 19 Dec 2026 Our prediction for this match is Brentford 2 - 2 Newcastle, a Draw.'+
 ['A. Test','B. Test'].map(x=>'<table><tr><th>Player</th><th>Reason</th><th>Status</th></tr><tr><td>'+x+'</td><td>Knock</td><td>Out</td></tr></table>').join('');
 assert.equal(injuryTables(g,html)[1][0].name,'B. Test');
 assert.equal(injuryTables(g,html.replace('2026','2025'))[0].length,0);
});