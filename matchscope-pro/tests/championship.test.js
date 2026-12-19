const test=require('node:test'),assert=require('node:assert/strict');
const {LEAGUES,leagueById}=require('../leagues');
const {normalizeESPN,kst}=require('../providers');
const {previews,fpURL}=require('../previews');
test('Championship directly follows EPL and uses distinct providers',()=>{
 const c=leagueById('championship');
 assert.equal(LEAGUES[LEAGUES.findIndex(l=>l.id==='epl')+1],c);
 assert.equal(c.espn,'eng.2');assert.equal(c.tsdb,4329);
});
test('Championship matches retain UK preview dates across Korean midnight',async()=>{
 const g=normalizeESPN({date:'2026-12-19T15:00:00Z',id:22,competitions:[{competitors:[{homeAway:'home',team:{id:1,displayName:'Wrexham'}},{homeAway:'away',team:{id:2,displayName:'Queens Park Rangers'}}]}]},leagueById('championship'));
 assert.equal(kst(g.date),'2026-12-20');
 assert.match(fpURL(g),/championshippredictions\/wrexham-vs-qpr-prediction-19-12-2026/);
 assert.equal((await previews(g,async()=>''))[0][1],'1–0');
});