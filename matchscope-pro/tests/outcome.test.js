const test=require('node:test'),assert=require('node:assert/strict');
const {model,verdict}=require('../model'),{unique}=require('../providers'),{compact}=require('../pipeline'),{build}=require('../insights');
const g={date:'2026-12-19T12:30:00Z',home:{id:'h',name:'Sevilla'},away:{id:'a',name:'Racing Santander'},status:'scheduled',sport:'soccer',league:'laliga',sourceType:'espn'};
test('Distinguish result, most likely margin and score probabilities',()=>{
 const dist=[[1,0,.15],[2,1,.11],[3,2,.04],[2,0,.18],[0,0,.25],[0,1,.27]].map(([h,a,p])=>({h,a,p}));
 const v=verdict(dist,[{id:'home',prob:.48},{id:'away',prob:.27}],[],'soccer',2.5);
 assert.equal(v.diff,1);assert(Math.abs(v.mass-.3)<1e-10);assert.equal(v.prob,.48);
 assert.deepEqual(v.scores.map(x=>x.h),[1,2,3]);
 for(const [side,diff] of [['away',-1],['draw',0]])assert.equal(verdict(dist,[{id:side,prob:.5},{id:'home',prob:.25}],[],'soccer',2.5).diff,diff);
});
test('Check coverage, cutoffs, thresholds and score order',()=>{
 const history=[1,2,3,4,5,6,7,8].map(i=>({...g,date:'2026-12-0'+i,status:'final',home:{...g.home,score:2},away:{...g.away,score:1}}));
 const prediction=model(g,history),insights=build(g,history,{}),r=compact({game:g,prediction,insights,extra:{},errors:[],history});
 assert.equal(r.audit.h2h,8);assert.equal(r.audit.foreign,null);
 assert.deepEqual(r.verdict.totals.map(t=>t.line),[2.5,3.5,4.5]);
 for(const t of r.verdict.totals){assert.equal(t.p,Math.max(t.over,t.under));assert.equal(t.over+t.under,1)}
 assert(r.verdict.mass<=r.verdict.prob);assert(r.verdict.scores.every(x=>x.h-x.a===r.verdict.diff));
 assert.equal(model(g,[]).verdict,undefined);
});
test('Merge known aliases only within fixture window',()=>{
 const other={...g,sourceType:'tsdb',away:{name:'Racing de Santander'}};
 assert.equal(unique([other,g]).length,1);assert.equal(unique([g,{...other,league:'epl'}]).length,2);
});