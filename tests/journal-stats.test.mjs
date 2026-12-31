import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const stats = require('../journal-stats.js');
const row = (opponent, date, result, type='스폰', extras={}) => ({opponent,date,result,type,race:'P',map:'투혼',build:'더블', ...extras});
const sample = [row('하나','2026-12-31','W'),row('둘','2026-12-31','L','래더'),row('하나','2026-12-30','W','CK'),row('셋','2026-12-28','W','연습'),row('넷','2026-12-27','L','기타'),row('다섯','2026-11-30','L')];
test('all locally saved types count once, including ladder and CK',()=>{
  const before=JSON.stringify(sample), result=stats.overview(sample,'2026-12-31');
  assert.deepEqual(result.overall,{games:6,wins:3,losses:3,winRate:50});
  assert.equal(result.today.games,2); assert.equal(result.week.games,4); assert.equal(result.month.games,5);
  for(const key of ['race','map','build','type','month','opponent']) assert.equal(stats.groups(sample,key).reduce((n,r)=>n+r.games,0),6);
  assert.equal(JSON.stringify(sample),before);
});
test('opponents show at most 20, most recent first; older opponents remain searchable',()=>{
  const rows=Array.from({length:25},(_,i)=>row('선수'+i,'2026-12-'+String(i+1).padStart(2,'0'),'W'));
  rows.push(row('선수24','2026-12-26','L'));
  const result=stats.groups(rows,'opponent');
  assert.equal(result.length,20); assert.equal(result[0].label,'선수24'); assert.equal(result[0].games,2);
  assert.equal(stats.groups(rows,'opponent','선수0')[0].games,1);
});
test('Korean date boundary, empty and streak',()=>{
  assert.equal(stats.day(Date.parse('2026-12-30T15:00:00Z')),'2026-12-31');
  assert.deepEqual(stats.overview([],'2026-12-31').streak,{count:0,result:null});
  assert.deepEqual(stats.overview([row('하나','2026-12-31','W','스폰',{created:2}),row('둘','2026-12-31','L','스폰',{created:1})],'2026-12-31').streak,{count:1,result:'W'});
});
test('live HTML loads local statistics only and preserves storage namespace',()=>{
  const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const html=read('index.html'), app=read('app.js'), logic=read('journal-stats.js'), version=JSON.parse(read('version.json')).version;
  assert.match(html,new RegExp('journal-stats.js\\?v='+version));
  assert.match(app,new RegExp("APP_VERSION='"+version+"'"));
  assert.doesNotMatch(html,/elo-public|tier-board|tier-theme|player-autofill/);
  assert.doesNotMatch(app,/StarlogElo|starlogPlayerTier|#tiers/);
  assert.doesNotMatch(logic,/\bfetch\s*\(|localStorage|setInterval|https?:\/\//);
  assert.match(app,/KEY='my-starlog(?:-spwn-note)?-v1'/);
  assert.doesNotMatch(app,/localStorage\.clear\(/);
});
