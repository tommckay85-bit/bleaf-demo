const vm = require('vm');
const fs = require('fs');
const assert = require('assert');

// the app's main inline <script>, pulled straight out of predictions.html
const html = fs.readFileSync(__dirname + '/../predictions.html', 'utf8');
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a,b) => b.length - a.length)[0];
const feed = JSON.parse(fs.readFileSync(__dirname + '/fixtures-sample.json', 'utf8'));

// --- stubs ---
const fakeEl = () => ({
  classList: { toggle(){}, add(){}, remove(){} },
  addEventListener(){},
  dataset: {}, style: {},
  set innerHTML(v){}, get innerHTML(){ return ''; },
  set textContent(v){}, get textContent(){ return ''; },
  value: '', querySelectorAll: () => [],
});
const sandbox = {
  console,
  crypto: require('crypto').webcrypto,
  Uint32Array,
  document: { getElementById: fakeEl, querySelector: fakeEl, querySelectorAll: () => [],
              createElement: fakeEl, head: { appendChild(){} },
              body: { insertAdjacentHTML(){}, appendChild(){} }, addEventListener(){}, hidden: true },
  window: { addEventListener(){}, scrollY: 0 },
  fetch: async () => ({ ok: false, status: 0 }),
  firebase: { apps: [], initializeApp(){ return { auth(){ return {}; } }; }, auth(){ return { onAuthStateChanged(){}} }, firestore(){ return {}; } },
  location: { origin: 'https://x', pathname: '/predictions.html', hostname: 'x' },
  navigator: {}, alert(){}, confirm(){ return true; }, prompt(){ return null; },
  setTimeout, setInterval: ()=>0, clearInterval(){}, Promise, Date, Math, JSON, Object, Array, Set, Number, String,
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

function run(expr){ return vm.runInContext(expr, sandbox); }
function runJ(expr){ return JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, sandbox)); }

// inject state
run(`FEED = ${JSON.stringify(feed)}`);
run(`PLAYERS = {
  tom:  { name:'Tom',  admin:true,  active:true },
  dave: { name:'Dave', admin:false, active:true },
  sam:  { name:'Sam',  admin:false, active:true },
  ret:  { name:'Retired', admin:false, active:false },
}`);
run(`CONFIG = { result:6, exact:10, monkey:false }`); // the Monkey has its own suite
run(`GAMEWEEKS = {}`);

// --- basic fixture helpers ---
assert.deepStrictEqual(runJ('allGws()'), [1,2,3], 'allGws');
assert.strictEqual(run('gwFixtures(2).length'), 5, 'gw2 fixtures');
assert.strictEqual(run('currentGw()'), 3, 'currentGw should be 3 (unfinished)');
assert.strictEqual(run('monthKeyOf(1)'), '2026-08', 'monthKey gw1');
assert.strictEqual(run('teamName(5)'), 'Liverpool');

// --- scoring: GW2 real results:
// 201 CHE 0-2 LIV, 202 TOT 1-3 MCI, 203 WHU 0-0 NEW, 204 MUN 1-2 ARS, 205 AVL 3-1 EVE
run(`PREDS[2] = {
  tom:  { pid:'tom', picks:{ 201:{h:0,a:2}, 202:{h:0,a:2}, 203:{h:1,a:1}, 204:{h:1,a:2}, 205:{h:2,a:0} } },
  dave: { pid:'dave', picks:{ 201:{h:1,a:1}, 202:{h:2,a:0} } },
  ret:  { pid:'ret', picks:{ 201:{h:0,a:2} } },
}`);
// tom: 201 exact(10), 202 result(6), 203 result draw(6), 204 exact(10), 205 result(6) = 38, exact 2, correct 5
// dave: both wrong = 0; sam: no picks = 0
let rows = runJ('scoreWeek(2)');
assert.strictEqual(rows.length, 3, 'retired player excluded, 3 rows');
assert.strictEqual(rows[0].pid, 'tom');
assert.deepStrictEqual([rows[0].pts, rows[0].exact, rows[0].correct, rows[0].predicted], [38,2,5,5], 'tom score');
assert.strictEqual(rows[0].rank, 1);
assert.strictEqual(rows[1].rank, 2, 'dave/sam tie on 0 pts but dave predicted... rank check');
assert.strictEqual(rows[2].rank, 2, 'tie at rank 2');

// --- out-list excludes a player ---
run(`GAMEWEEKS = { gw2: { out:['dave'] } }`);
rows = runJ('scoreWeek(2)');
assert.deepStrictEqual(rows.map(r=>r.pid).sort(), ['sam','tom'], 'dave out');
assert.strictEqual(run(`isOut(2,'dave')`), true);

// --- override beats feed ---
run(`GAMEWEEKS = { gw2: { overrides: { 201: {h:5,a:5} } } }`);
let res = runJ(`fixtureResult(2, gwFixtures(2).find(f=>f.id===201))`);
assert.deepStrictEqual([res.h,res.a,!!res.override],[5,5,true],'override wins');
// override provides a result for an unfinished fixture too
run(`GAMEWEEKS = { gw3: { overrides: { 301: {h:2,a:1} } } }`);
res = run(`fixtureResult(3, gwFixtures(3).find(f=>f.id===301))`);
assert.strictEqual(res.h, 2, 'override on unfinished fixture');

// --- finalized week uses stored points, not CONFIG ---
run(`GAMEWEEKS = { gw2: { finalized:true, pointsUsed:{result:1, exact:3} } }`);
rows = runJ('scoreWeek(2)');
assert.strictEqual(rows[0].pts, 3+1+1+3+1, 'pointsUsed honoured (tom = 9)');

// --- season aggregation ---
run(`GAMEWEEKS = {
  gw1: { finalized:true, monthKey:'2026-08', table:[
      {pid:'tom',name:'Tom',pts:20,exact:1,correct:3},
      {pid:'dave',name:'Dave',pts:12,exact:0,correct:2},
      {pid:'sam',name:'Sam',pts:6,exact:0,correct:1}],
    winners:[{pid:'tom',name:'Tom',pts:20}], runnersUp:[{pid:'dave',name:'Dave',pts:12}] },
  gw2: { finalized:true, monthKey:'2026-09', table:[
      {pid:'dave',name:'Dave',pts:30,exact:2,correct:4},
      {pid:'tom',name:'Tom',pts:10,exact:0,correct:2}],
    winners:[{pid:'dave',name:'Dave',pts:30}], runnersUp:[{pid:'tom',name:'Tom',pts:10}] },
  gw3: { finalized:false, table:[{pid:'sam',name:'Sam',pts:99}] },
}`);
let agg = runJ('seasonAgg(null)');
assert.strictEqual(agg.length, 3);
const tom = agg.find(a=>a.pid==='tom'), dave = agg.find(a=>a.pid==='dave'), sam = agg.find(a=>a.pid==='sam');
assert.deepStrictEqual([tom.wins,tom.runs,tom.pts,tom.exact,tom.correct,tom.weeks],[1,1,30,1,5,2],'tom agg');
assert.deepStrictEqual([dave.wins,dave.runs,dave.pts],[1,1,42],'dave agg');
assert.deepStrictEqual([sam.wins,sam.pts,sam.weeks],[0,6,1],'unfinalized gw3 ignored');
// ranked by wins then points: dave (1 win, 42) above tom (1 win, 30)
assert.deepStrictEqual(agg.map(a=>a.pid), ['dave','tom','sam'], 'ordering');
// month filter
agg = runJ('seasonAgg("2026-08")');
assert.strictEqual(agg.length, 3, 'aug only has gw1 (3 players)');
assert.strictEqual(agg[0].pid, 'tom');
assert.strictEqual(agg[0].weeks, 1);

// --- codes / ids ---
assert.strictEqual(run('randomCode().length'), 8);
assert.strictEqual(run('fmtCode("ABCD2345")'), 'ABCD-2345');
assert.strictEqual(run('normCode(" abcd-23 45 ")'), 'ABCD2345');
assert.match(run('loginEmail("k3x9v2ab", 3)'), /^k3x9v2ab\.v3@predleague\.app$/);
assert.strictEqual(run('new Set(Array.from({length:50},()=>randomCode())).size'), 50, 'codes unique-ish');
assert.strictEqual(run(`/[01OIL]/.test(Array.from({length:200},()=>randomCode()).join(""))`), false, 'no confusable chars');

// --- monthLabel ---
assert.strictEqual(run('monthLabel("2026-09")'), 'September 2026');

console.log('ALL LOGIC TESTS PASSED');

// --- gameweek deadline lock ---
run(`GAMEWEEKS = {}`);
assert.strictEqual(run('gwDeadline(1).toISOString()'), '2026-08-15T14:00:00.000Z', 'deadline = first kickoff');
assert.strictEqual(run('gwLocked(1)'), true, 'past gw locked');
assert.strictEqual(run('gwLocked(3)'), true, 'gw3 sample first ko 29 Aug 14:00 has passed');
run(`FEED.fixtures.push({id:900, gw:9, kickoff:'2027-01-01T15:00:00Z', h:1, a:2, hs:null, as:null, finished:false})`);
assert.strictEqual(run('gwLocked(9)'), false, 'future gw unlocked');
console.log('LOCK TESTS PASSED');

// --- no admin unlock any more: games lock one by one at kick-off ---
run(`GAMEWEEKS = { gw1: { unlocked:true } }`);
assert.strictEqual(run('gwLocked(1)'), true, 'an old unlocked flag is ignored');
run(`GAMEWEEKS = {}`);
console.log('UNLOCK TESTS PASSED');

// --- money ---
run(`GAMEWEEKS = {}; SETTLEMENTS = []; CONFIG = { result:6, exact:10, stake:5 }`);
assert.strictEqual(run('gwStake(3)'), 5, 'default stake');
run(`GAMEWEEKS = { gw3: { stake: 10 } }`);

run(`GAMEWEEKS = { gw3: { finalized:true, stake:10, stakeUsed:7 } }`);
assert.strictEqual(run('gwStake(3)'), 7, 'finalised week keeps the stake it was scored with');
// winner takes the pot; joint first splits it evenly
run(`GAMEWEEKS = {}; CONFIG = { result:6, exact:10, stake:5 }`);
let money = runJ(`gwMoney(3, [{pid:'a',rank:1},{pid:'b',rank:2},{pid:'c',rank:3}])`);
assert.deepStrictEqual([money.pot, money.winShare, money.payouts], [15, 15, {a:15}], 'winner takes the whole pot');
money = runJ(`gwMoney(3, [{pid:'a',rank:1},{pid:'b',rank:1},{pid:'c',rank:3}])`);
assert.deepStrictEqual(money.payouts, {a:7.5, b:7.5}, 'joint first splits the pot evenly');
// running balances since the last settle-up
run(`GAMEWEEKS = {
  gw1: { finalized:true, stakeUsed:5, pot:15, payouts:{tom:15}, table:[{pid:'tom',name:'Tom'},{pid:'dave',name:'Dave'},{pid:'sam',name:'Sam'}] },
  gw2: { finalized:true, stakeUsed:5, pot:15, payouts:{dave:7.5, sam:7.5}, table:[{pid:'tom',name:'Tom'},{pid:'dave',name:'Dave'},{pid:'sam',name:'Sam'}] },
}; SETTLEMENTS = []`);
let bal = runJ('moneyAgg()');
assert.deepStrictEqual(bal.map(r => [r.pid, r.staked, r.won, r.net]),
  [['tom',10,15,5], ['dave',10,7.5,-2.5], ['sam',10,7.5,-2.5]], 'staked / won / net per player');
run(`SETTLEMENTS = [{ gws:[1] }]`);
bal = runJ('moneyAgg()');
assert.deepStrictEqual(bal.find(r => r.pid === 'tom').net, -5, 'settled weeks drop out of the running balance');
console.log('MONEY TESTS PASSED');

// --- still in it? (best-case elimination maths) ---
// 4 of 5 GW3 games done; 305 still to play.
run(`MYPID = 'tom'; SETTLEMENTS = []; CONFIG = { result:6, exact:10, stake:5 };
GAMEWEEKS = { gw3: { overrides: { 301:{h:1,a:0}, 302:{h:1,a:0}, 303:{h:1,a:0}, 304:{h:1,a:0} } } };
PREDS[3] = {
  tom:  { pid:'tom',  picks:{ 301:{h:1,a:0}, 302:{h:1,a:0}, 303:{h:1,a:0}, 304:{h:0,a:1}, 305:{h:2,a:0} } },
  dave: { pid:'dave', picks:{ 301:{h:2,a:0}, 302:{h:2,a:0}, 303:{h:2,a:0}, 304:{h:2,a:0}, 305:{h:0,a:2} } },
  sam:  { pid:'sam',  picks:{ 301:{h:0,a:1}, 302:{h:0,a:1}, 303:{h:0,a:1}, 304:{h:0,a:1}, 305:{h:1,a:1} } },
}`);
// tom 30 (three exacts), dave 24 (four results), sam 0
let st = runJ('stillInStatus(3)');
assert.deepStrictEqual([st.stillIn, st.leading, st.myPts, st.myBest, st.done, st.left], [true, true, 30, 40, 4, 1], 'leader still in, best case 40');
// dave's best case (his 0-2 lands): 34 vs tom 30 -> alive; sam's best (1-1): 10 vs 30 -> dead
let es = runJ('[...eliminatedSet(3)].sort()');
assert.deepStrictEqual(es, ['sam'], 'eliminatedSet flags only the mathematically dead');
run(`MYPID = 'sam'`);
st = runJ('stillInStatus(3)');
assert.strictEqual(st.stillIn, false, 'dead player told they cannot win');
run(`MYPID = 'tom'`);
console.log('STILL-IN TESTS PASSED');

// --- banter pools ---
run(`MSGS = { winner:['league {name}'], loser:[], stillin:[], out:[], perPlayer:{ dave:{ winner:['dave special {name}'], loser:[] } } }`);
assert.strictEqual(run(`pickMsg('winner', ['builtin one'], 0, {name:'X'}, 'dave')`), 'dave special X', 'personal lines replace rotation');
assert.strictEqual(run(`pickMsg('winner', ['builtin {name}'], 0, {name:'X'}, 'tom')`), 'builtin X', 'no personal -> builtins+league pool (seed 0 = builtin)');
assert.strictEqual(run(`pickMsg('winner', ['builtin {name}'], 1, {name:'X'}, 'tom')`), 'league X', 'league custom joins rotation');
assert.strictEqual(run(`pickMsg('loser', ['fallback {name}'], 5, {name:'X'}, 'dave')`), 'fallback X', 'empty personal category falls back');
console.log('BANTER TESTS PASSED');

// --- Tuesday advance ---
// weekend GW ending Sunday afternoon -> hold until Tuesday 04:00 UTC
assert.strictEqual(run(`gwHoldUntil('2026-08-30T15:30:00Z').toISOString()`), '2026-09-01T04:00:00.000Z', 'Sunday finish advances Tuesday');
// Monday night game -> still Tuesday morning
assert.strictEqual(run(`gwHoldUntil('2026-08-31T19:00:00Z').toISOString()`), '2026-09-01T04:00:00.000Z', 'Monday finish advances Tuesday');
// midweek round ending Wednesday -> 60h cap (Saturday morning), not next Tuesday
assert.strictEqual(run(`gwHoldUntil('2026-09-02T19:00:00Z').toISOString()`), '2026-09-05T07:00:00.000Z', 'midweek finish capped at 60h');
console.log('TUESDAY-ADVANCE TESTS PASSED');

// --- live in-play scoring ---
run(`GAMEWEEKS = {}; PREDS[3] = { tom: { pid:'tom', picks:{ 303:{h:0,a:2}, 304:{h:1,a:1} } } }`);
run(`FEED.fixtures.find(f=>f.id===303).hs = 0; FEED.fixtures.find(f=>f.id===303).as = 2;`);
assert.strictEqual(run(`fixtureResult(3, FEED.fixtures.find(f=>f.id===303))`), null, 'unfinished game has no final result');
assert.deepStrictEqual(runJ(`liveScore(FEED.fixtures.find(f=>f.id===303))`), {h:0,a:2,live:true}, 'liveScore for in-play game');
assert.strictEqual(run(`liveScore(FEED.fixtures.find(f=>f.id===304))`), null, 'no live score before goals data arrives');
assert.strictEqual(runJ(`scoreWeek(3).find(r=>r.pid==='tom').pts`), 0, 'default scoreWeek waits for full time');
assert.strictEqual(runJ(`scoreWeek(3,{live:true}).find(r=>r.pid==='tom').pts`), 10, 'live scoreWeek counts in-play exact');
run(`FEED.fixtures.find(f=>f.id===304).hs = 1; FEED.fixtures.find(f=>f.id===304).as = 1; FEED.fixtures.find(f=>f.id===304).kickoff = '2099-01-01T15:00:00Z'`);
assert.strictEqual(run(`liveScore(FEED.fixtures.find(f=>f.id===304))`), null, 'future kickoff is never live');
console.log('LIVE TESTS PASSED');

// --- live minutes / half-time label ---
assert.strictEqual(run(`liveLabel({})`), 'live', 'no minutes -> plain live');
assert.strictEqual(run(`liveLabel({min:0})`), 'live', 'kickoff minute -> plain live');
assert.strictEqual(run(`liveLabel({min:37})`), '37′', 'minutes played shown');
assert.strictEqual(run(`liveLabel({min:45})`), 'HT', '45 minutes reads as half time');
assert.strictEqual(run(`liveLabel({min:67})`), '67′', 'second half minutes shown');
assert.strictEqual(run(`liveLabel({min:90})`), '90′+', 'added time capped at 90+');
console.log('LIVE-LABEL TESTS PASSED');

// --- match facts (scorers / cards / own goals / pens) ---
run(`FEED.players = { '233':'Isak', '401':'Semenyo', '5':'Gordon' }`);
run(`var tf = { stats:[
  { k:'goals_scored', h:[{value:2,element:233}], a:[{value:1,element:401}] },
  { k:'red_cards', h:[{value:1,element:5}], a:[] },
  { k:'own_goals', h:[{value:1,element:5}], a:[] },
] }`);
assert.deepStrictEqual(runJ('fixtureFacts(tf)'), {
  h: ['⚽ Isak ×2', '🟥 Gordon'],
  a: ['⚽ Semenyo', '⚽ Gordon (og)'],
}, 'facts: counts, reds, own goal credited to the other side');
assert.deepStrictEqual(runJ('fixtureFacts({})'), { h:[], a:[] }, 'no stats -> no facts');
assert.strictEqual(run(`playerName(999)`), 'Player 999', 'unknown player fallback');
console.log('FACTS TESTS PASSED');

// --- wall-clock live minutes (FPL minutes lag the real clock) ---
run(`var koAgo = (mins, fm) => ({ min: fm, kickoff: new Date(Date.now() - mins*60000).toISOString() })`);
assert.strictEqual(run(`liveLabel(koAgo(30, 22))`), '30′', 'first half follows the wall clock');
assert.strictEqual(run(`liveLabel(koAgo(20, 33))`), '33′', 'feed minutes act as a floor');
assert.strictEqual(run(`liveLabel(koAgo(47, 44))`), '45′+', 'first-half stoppage');
assert.strictEqual(run(`liveLabel(koAgo(55, 45))`), 'HT', 'interval detected from clock + feed');
assert.strictEqual(run(`liveLabel(koAgo(106, 81))`), '88′', 'second half offset by the break');
assert.strictEqual(run(`liveLabel(koAgo(112, 85))`), '90′+', 'added time');
console.log('WALL-CLOCK TESTS PASSED');

// --- weekend race timeline ---
run(`GAMEWEEKS = {}; CONFIG = { result:6, exact:10 }; PREDS[3] = {
  tom: { pid:'tom', picks:{ 301:{h:1,a:0}, 302:{h:0,a:2} } },
  dave:{ pid:'dave', picks:{ 301:{h:2,a:0} } },
}`);
run(`var hist = { gw:3, events:[
  { t:1000, changes:[{id:301,hs:0,as:0,finished:false}] },
  { t:2000, changes:[{id:301,hs:1,as:0,finished:false}] },
  { t:3000, changes:[{id:301,hs:1,as:0,finished:true},{id:302,hs:0,as:2,finished:true}] },
] }`);
const tl = runJ('pointsTimeline(3, hist)');
assert.strictEqual(tl.times.length, 4, 'timeline: zero start + one point per event');
const tlTom = tl.series.find(s=>s.pid==='tom'), tlDave = tl.series.find(s=>s.pid==='dave');
assert.deepStrictEqual(tlTom.pts, [0,0,10,20], 'tom: exact appears when the goal goes in, doubles at FT sweep');
assert.deepStrictEqual(tlDave.pts, [0,0,6,6], 'dave: correct result from the 1-0 moment');
assert.strictEqual(run('pointsTimeline(3, null)'), null, 'no history -> no timeline');
// the bot missed the games: one batched full-time update -> rebuilt game by game from kick-offs
run(`GAMEWEEKS = { gw2: {} }; HISTORY[2] = { gw:2, events:[ { t: 2000000000, changes: gwFixtures(2).map(f => ({ id:f.id, hs:f.hs, as:f.as, finished:true })) } ] }`);
const rh = runJ('raceHistory(2)');
assert.strictEqual(rh.events.length, run('gwFixtures(2).length'), 'one step per game, not one lump');
assert.ok(rh.events.every((e, i) => i === 0 || e.t > rh.events[i - 1].t), 'in kick-off order');
// games the bot did watch live keep their goal-by-goal steps
run(`HISTORY[2] = { gw:2, events:[ { t: 100, changes:[{ id:201, hs:0, as:1, finished:false }] }, { t: 200, changes:[{ id:201, hs:0, as:2, finished:true }, { id:202, hs:1, as:3, finished:true }] } ] }`);
const rh2 = runJ('raceHistory(2)');
assert.ok(rh2.events.some(e => e.t === 100 && e.changes[0].id === 201 && !e.changes[0].finished), 'live steps for 201 kept');
assert.ok(!rh2.events.some(e => e.t === 200 && e.changes.some(c => c.id === 202)), "202 (never seen live) is moved to its own full-time step");
run(`HISTORY[2] = undefined; GAMEWEEKS = {}`);
console.log('RACE TESTS PASSED');

// --- kickoff presumption: live at 0-0 before FPL flips the fixture ---
run(`var justKo = { kickoff: new Date(Date.now() - 3*60000).toISOString(), hs:null, as:null, min:0, finished:false }`);
assert.deepStrictEqual(runJ('liveScore(justKo)'), {h:0,a:0,live:true,presumed:true}, 'kicked off, no FPL score yet -> live 0-0');
run(`var staleKo = { kickoff: new Date(Date.now() - 4*3600000).toISOString(), hs:null, as:null, finished:false }`);
assert.strictEqual(run('liveScore(staleKo)'), null, 'stale kickoff (postponed) never presumed live');
run(`var futureKo = { kickoff: new Date(Date.now() + 3600000).toISOString(), hs:null, as:null, finished:false }`);
assert.strictEqual(run('liveScore(futureKo)'), null, 'future kickoff not live');
console.log('KICKOFF-PRESUMPTION TESTS PASSED');

// --- endgame win paths ---
run(`GAMEWEEKS = { gw3: { overrides: { 301:{h:1,a:0}, 302:{h:1,a:0}, 303:{h:1,a:0}, 304:{h:1,a:0} } } };
CONFIG = { result:6, exact:10 };
PREDS[3] = {
  tom:  { pid:'tom',  picks:{ 301:{h:1,a:0} } },
  dave: { pid:'dave', picks:{ 301:{h:2,a:1}, 305:{h:1,a:0} } },
  sam:  { pid:'sam',  picks:{ 305:{h:2,a:0} } },
}`);
const wp = runJ('winPaths(3)');
assert.strictEqual(wp.remaining.length, 1, 'one game left');
assert.deepStrictEqual(wp.players.map(p=>p.pid), ['tom','dave'], 'sam cannot win, others listed by points');
const wpTom = wp.players[0], wpDave = wp.players[1];
assert.deepStrictEqual(wpTom.paths, ['a draw', 'AVL to win'], 'tom needs neither WHU pick to land');
assert.strictEqual(wpTom.guaranteed, false);
assert.strictEqual(wpDave.paths[0], 'WHU to win exactly 1–0', 'dave path names the exact score');
assert.strictEqual(wpDave.more, 1, 'dave has a third way');
// finalized or early weeks return nothing
run(`GAMEWEEKS = { gw3: { finalized:true } }`);
assert.strictEqual(run('winPaths(3)'), null, 'no panel on a finalised week');
console.log('WIN-PATH TESTS PASSED');

// --- proxy URL scheme tolerance ---
run(`CONFIG.liveProxy = 'lefuck-live.example.workers.dev'`);
assert.strictEqual(run('liveProxyUrl()'), 'https://lefuck-live.example.workers.dev', 'scheme-less proxy URL gets https://');
run(`CONFIG.liveProxy = 'https://x.dev/'`);
assert.strictEqual(run('liveProxyUrl()'), 'https://x.dev/', 'schemed URL untouched');
run(`CONFIG.liveProxy = ''`);
assert.strictEqual(run('liveProxyUrl()'), '', 'empty stays empty');
console.log('PROXY-URL TESTS PASSED');

// --- player heads ---
run(`AVATARS = { reeves: 'data:image/jpeg;base64,AAAA' }`);
assert.ok(run(`avatarImg('reeves', 'ava-th')`).includes('src="data:image/jpeg;base64,AAAA"'), 'avatar img rendered for a player with a head');
assert.strictEqual(run(`avatarImg('nobody', 'ava-th')`), '', 'no head -> nothing rendered (names stay as before)');
assert.strictEqual(run(`matchHeadToPlayer('Dave.png')`), 'dave', 'filename matches a player name');
assert.strictEqual(run(`matchHeadToPlayer('SAM head.webp')`), 'sam', 'case and extras ignored');
assert.strictEqual(run(`matchHeadToPlayer('IMG_4021.jpg')`), '', 'unnamed photo left for manual pick');
assert.strictEqual(run(`matchHeadToPlayer('Retired.png')`), '', 'inactive players never matched');
console.log('AVATAR TESTS PASSED');

// --- stragglers nudge ---
run(`GAMEWEEKS = {}; PLAYERS.gaz = { name:'Gaz', active:true };
const _k = Date.now() + 5 * 3600 * 1000;
FEED.fixtures.filter(f => f.gw === 3).forEach((f,i) => { f._ko = f.kickoff; f.kickoff = new Date(_k + i * 3600 * 1000).toISOString(); });
PREDS[3] = {
  tom:  { pid:'tom',  picks:{ 301:{h:1,a:0}, 302:{h:1,a:0}, 303:{h:1,a:0}, 304:{h:1,a:0}, 305:{h:1,a:0} } },
  dave: { pid:'dave', picks:{ 301:{h:2,a:1} } },
}`);
let sg = runJ('stragglers(3)');
assert.deepStrictEqual(sg.list.map(r => r.pid), ['dave','gaz','sam'], 'stragglers by name; tom (all in) and retired excluded');
assert.strictEqual(sg.total, 5);
assert.ok(sg.left > 4.9 * 3600e3 && sg.left <= 5 * 3600e3, 'time left to deadline');
const nag = run('nagText(3, stragglers(3))');
assert.ok(nag.includes('GW 3') && nag.includes('Still to predict: Dave, Gaz, Sam.'), 'nag names the stragglers: ' + nag);
assert.ok(!/\((nothing|\d+\/\d+)\)/.test(nag) && /locks in [45]h/.test(nag), 'no (nothing)/(1/5) counts in the nag: ' + nag);
assert.ok(run('nagBannerHtml(3)').includes('Copy nag'), 'banner renders with copy button');
assert.ok(run('nagBannerHtml(3)').includes('Wanted poster'), 'banner offers the WANTED poster');
const ics = run('deadlinesIcs()');
assert.ok(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('UID:lefuck-gw3@lefuck') && ics.includes('TRIGGER:-PT2H') && ics.includes('\r\n'), 'calendar file has the upcoming deadline with reminders');
assert.ok(!ics.includes('UID:lefuck-gw1@lefuck'), 'past deadlines left out of the calendar');
assert.ok(!/\d\/5/.test(run('nagBannerHtml(3)')), 'banner shows names only, no pick counts');
// Last Man survivors without a pick for this gameweek are on the nag too
run(`LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rNag', no:1, startGw:3, entrants:['tom','sam'], paid:{} } };
LMS_PICKS = { rNag_gw3_tom:{ round:'rNag', gw:3, pid:'tom', team:5 } };`);
const sgL = runJ('stragglers(3)');
assert.deepStrictEqual(sgL.lms.map(r => r.pid), ['sam'], 'sam still needs a Last Man pick');
const nagL = run('nagText(3, stragglers(3))');
assert.ok(nagL.includes('Last Man pick needed: Sam'), 'nag text lists Last Man picks: ' + nagL);
assert.ok(run('nagBannerHtml(3)').includes('Last Man pick'), 'banner has a Last Man section');
// kitty on: anyone who can't cover this week's stake gets a top-up line
run(`LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {};
CONFIG.stake = 5;
KITTY = { enabled:true, startGw:3, topup:20, payLink:'', bank:{}, entries:[
  { id:'k1', pid:'tom', amt:20, kind:'topup', at:1 }, { id:'k2', pid:'dave', amt:-3, kind:'adjust', at:2 } ] };`);
const sgK = runJ('stragglers(3)');
assert.deepStrictEqual(sgK.topup.map(r => r.pid), ['dave','gaz','sam'], 'top-up needed: everyone without £5 in (tom has £20)');
assert.ok(run('nagText(3, stragglers(3))').includes('Top up the kitty: Dave, Gaz, Sam.'), 'nag text has the top-up line');
assert.ok(run('nagBannerHtml(3)').includes('Top up the kitty'), 'banner has a top-up section');
run(`KITTY = { enabled:false, startGw:null, topup:20, payLink:'', bank:{}, entries:[] }`);
assert.deepStrictEqual(runJ('stragglers(3)').topup, [], 'no top-up line with the kitty off');
run(`LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {}`);
assert.strictEqual(run('stragglers(3, Date.now() - 20 * 3600e3)'), null, 'no nag more than 24h out');
run(`GAMEWEEKS.gw3 = { out:['gaz','sam','dave'] }`);
assert.deepStrictEqual(runJ('stragglers(3).list'), [], 'out players are not nagged');
run(`GAMEWEEKS = {}; FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._ko; delete f._ko; })`);
assert.strictEqual(run('stragglers(3)'), null, 'no nag once locked');
assert.strictEqual(run('fmtLeft(26*3600e3)'), '1d 2h');
assert.strictEqual(run('fmtLeft(61*60e3)'), '1h 1m');
assert.strictEqual(run('fmtLeft(59e3)'), '1m');
console.log('STRAGGLER TESTS PASSED');

// --- goal flashes ---
// GW3 kicked off (sample deadline is in the past); 301 is LIV v ARS, 302 is ...
run(`MYPID = 'tom'; GAMEWEEKS = {}; SCORE_SEEN = null;
FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f._ko = f.kickoff; f.kickoff = new Date(Date.now() - 30*60e3).toISOString(); f.hs = 0; f.as = 0; });
PREDS[3] = {
  tom:  { pid:'tom',  picks:{ 301:{h:1,a:0}, 302:{h:2,a:2} } },
  dave: { pid:'dave', picks:{ 301:{h:0,a:0}, 302:{h:1,a:1} } },
  sam:  { pid:'sam',  picks:{ 301:{h:2,a:1}, 302:{h:0,a:1} } },
  gaz:  { pid:'gaz',  picks:{ 301:{h:0,a:2} } },
}`);
assert.deepStrictEqual(runJ('goalFlashes()'), [], 'first look only seeds');
run(`FEED.fixtures.find(f => f.id === 301).hs = 1`);
let fl = runJ('goalFlashes()');
assert.strictEqual(fl.length, 1, 'one goal, one flash');
const t1 = fl[0];
assert.ok(t1.title.includes(run('teamShort(5)') + ' score!') && t1.title.includes('1–0'), 'headline names the scorer and score: ' + t1.title);
// before 0-0: dave (0-0 exact) and gaz (0-2) were alive; after 1-0 dave & gaz are dead; tom's 1-0 lands
assert.ok(t1.lines.some(l => /Dave & Gaz's exacts are dead/.test(l)), 'dead exacts listed: ' + t1.lines);
assert.ok(t1.lines.includes("★ You're on for the exact"), 'my exact landing is called out');
assert.ok(t1.lines.some(l => /You take the lead/.test(l)), 'leader change: ' + t1.lines);
assert.strictEqual(t1.good, true, 'good news for me');
assert.deepStrictEqual(runJ('goalFlashes()'), [], 'same score again: no repeat');
// the slower feed briefly lags (back to 0-0) then catches up: never re-fires
run(`FEED.fixtures.find(f => f.id === 301).hs = 0`);
assert.deepStrictEqual(runJ('goalFlashes()'), [], 'a lagging feed does not un-fire');
run(`FEED.fixtures.find(f => f.id === 301).hs = 1`);
assert.deepStrictEqual(runJ('goalFlashes()'), [], 'nor re-fire when it catches up');
// sam's 2-1 still alive at 1-0; a second home goal kills it and tom's lead
run(`FEED.fixtures.find(f => f.id === 301).hs = 2`);
fl = runJ('goalFlashes()');
assert.ok(fl[0].lines.includes("💀 Your exact's dead") && fl[0].bad, 'my exact dying is bad news: ' + fl[0].lines);
// away goal elsewhere
run(`FEED.fixtures.find(f => f.id === 302).as = 1`);
fl = runJ('goalFlashes()');
assert.strictEqual(fl.length, 1);
assert.ok(fl[0].lines.some(l => /Sam is on for the exact/.test(l)), 'others landing an exact: ' + fl[0].lines);
// an admin-entered result for a fixture means no flash from its feed score
run(`GAMEWEEKS = { gw3: { overrides: { 303: {h:0,a:0} } } }; FEED.fixtures.find(f => f.id === 303).hs = 1`);
assert.deepStrictEqual(runJ('goalFlashes()'), [], 'overridden fixture never flashes');
run(`GAMEWEEKS = {}`);
// a new gameweek reseeds silently
run(`SCORE_SEEN.gw = 99`);
assert.deepStrictEqual(runJ('goalFlashes()'), [], 'reseed on gameweek change');
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._ko; delete f._ko; f.hs = null; f.as = null; })`);
console.log('GOAL-FLASH TESTS PASSED');

// --- badges, superlatives, nemesis ---
run(`PLAYERS = {
  tom:  { name:'Tom',  active:true }, dave: { name:'Dave', active:true },
  sam:  { name:'Sam',  active:true }, gaz:  { name:'Gaz',  active:true },
};
GAMEWEEKS = {
  gw1: { finalized:true, payouts:{ dave:20 }, winners:[{pid:'dave',name:'Dave',pts:34}],
    table:[ {pid:'dave',name:'Dave',pts:34,exact:3,correct:4,predicted:5,rank:1},
            {pid:'tom',name:'Tom',pts:24,exact:1,correct:3,predicted:5,rank:2},
            {pid:'sam',name:'Sam',pts:12,exact:0,correct:2,predicted:5,rank:3},
            {pid:'gaz',name:'Gaz',pts:0,exact:0,correct:0,predicted:5,rank:4} ] },
  gw2: { finalized:true, payouts:{ dave:20 }, winners:[{pid:'dave',name:'Dave',pts:38}],
    table:[ {pid:'dave',name:'Dave',pts:38,exact:2,correct:5,predicted:5,rank:1},
            {pid:'sam',name:'Sam',pts:22,exact:1,correct:2,predicted:5,rank:2},
            {pid:'tom',name:'Tom',pts:18,exact:1,correct:3,predicted:5,rank:3},
            {pid:'gaz',name:'Gaz',pts:6,exact:0,correct:1,predicted:5,rank:4} ] },
};`);
const bd = runJ('seasonBadges()');
const keys = pid => (bd[pid] || []).map(b => b.key).sort();
assert.deepStrictEqual(keys('dave'), ['b2b','banker','hattrick','sniper'], 'dave: sniper, banker, hat-trick, back-to-back');
assert.deepStrictEqual(keys('gaz'), ['deluded','duck','spoon'], 'gaz: spoon x2, most blanks, a duck');
assert.strictEqual(bd.gaz.find(b => b.key === 'spoon').n, 2, 'spoon count');
assert.strictEqual(bd.dave.find(b => b.key === 'banker').n, 40, 'banker total');
assert.ok(run(`badgeChips(seasonBadges().dave)`).includes('🎯'), 'chips render');
let sup = runJ('weekSuperlatives(1)');
assert.ok(sup.some(x => x.t === 'Sniper' && x.txt.startsWith('Dave — 3 exact')), 'weekly sniper');
assert.ok(sup.some(x => x.t === 'Duck' && x.txt.startsWith('Gaz')), 'weekly duck');
assert.ok(sup.some(x => x.t === 'Daylight'), 'won by 10+ is daylight');
// with predictions loaded: deluded pick and lone genius (GW1: 101 ARS 3-0 WOL? sample results)
run(`PREDS[1] = {
  dave: { picks:{ 101:{h:3,a:0} } }, tom: { picks:{ 101:{h:1,a:0} } },
  sam:  { picks:{ 101:{h:0,a:4} } }, gaz: { picks:{ 101:{h:2,a:0} } } }`);
sup = runJ('weekSuperlatives(1)');
const lg = sup.find(x => x.t === 'Lone genius'), dl = sup.find(x => x.t === 'Deluded');
assert.ok(lg && lg.txt.startsWith('only Dave called') && lg.txt.includes('3–0'), 'lone genius: ' + JSON.stringify(lg));
assert.ok(dl && dl.txt.startsWith('Sam went') && dl.txt.includes('0–4') && dl.txt.includes('finished 3–0'), 'deluded: ' + JSON.stringify(dl));
// head to head + nemesis
run(`MYPID = 'tom'`);
const h = runJ(`headToHead('tom','sam')`);
assert.deepStrictEqual([h.weeks, h.aAbove, h.bAbove, h.aPts, h.bPts], [2,1,1,42,34], 'h2h tom v sam');
const nb = runJ(`nemesisOf('tom')`);
assert.strictEqual(nb.nemesis.pid, 'dave', 'nemesis: dave finished above tom every week');
assert.strictEqual(nb.bunny.pid, 'gaz', 'bunny: tom finished above gaz every week');
assert.ok(run(`playerCardHtml('tom')`).includes('Your nemesis: Dave'), 'your card names the nemesis');
assert.ok(run(`playerCardHtml('gaz')`).includes('You v Gaz'), "a mate's card has the head-to-head");
// share card data
const cd = runJ('resultCardData(2)');
assert.strictEqual(cd.winners[0].name, 'Dave');
assert.strictEqual(cd.share, 20);
assert.deepStrictEqual(cd.losers, ['gaz'], 'card carries the spoon');
assert.ok(cd.roast.length > 10 && cd.roast.includes('Gaz'), 'card roast names the loser');
assert.strictEqual(run('resultCardData(3)'), null, 'no card for an unfinished week');
console.log('BADGE / SUPERLATIVE / NEMESIS / CARD TESTS PASSED');

// --- last man standing ---
// GW1: 101 T1 3-0 T10, 102 T4 1-1 T3, 103 T5 2-1 T9, 104 T6 2-2 T2, 105 T8 1-0 T7
// GW2: 201 T3 0-2 T5, 202 T9 1-3 T6, 203 T10 0-0 T8, 204 T7 1-2 T1, 205 T2 3-1 T4
run(`GAMEWEEKS = {}; MYPID = 'tom';
LMS = { enabled:true, buyIn:10, history:[], round:{ id:'rA', no:1, startGw:1, entrants:['tom','dave','sam','gaz'], paid:{ tom:true } } };
const P = (gw, pid, team) => LMS_PICKS['rA_gw'+gw+'_'+pid] = { round:'rA', gw, pid, team };
LMS_PICKS = {};
P(1,'tom',1); P(1,'dave',4); P(1,'sam',5);          // gaz: no pick
P(2,'tom',5); P(2,'sam',9);`);
let ls = runJ('lmsState()');
assert.deepStrictEqual(ls.out.dave, { gw:1, team:4, outcome:'draw', monkey:false }, 'a draw knocks you out');
assert.strictEqual(ls.out.gaz.outcome, 'nopick', 'no pick knocks you out');
assert.deepStrictEqual([ls.out.sam.gw, ls.out.sam.outcome], [2,'lose'], 'a defeat knocks you out');
assert.deepStrictEqual(ls.winners, ['tom'], 'last one standing wins');
assert.strictEqual(ls.endGw, 2);
assert.strictEqual(ls.pot, 40, 'pot = buy-in x entrants');
assert.strictEqual(ls.pickGw, null, 'no more picks once won');
assert.strictEqual(run('lmsOutcome(2, 5)'), 'win', 'away win counts');
assert.deepStrictEqual(runJ('lmsUsedTeams("tom", 3)'), { 1:1, 5:2 }, 'used teams tracked per round');
// share video: the Last Man scene for each settled week
const lc1 = runJ('lmsCardData(1)');
assert.deepStrictEqual(lc1.players.filter(p => p.fell).map(p => p.pid).sort(), ['dave','gaz'], 'video scene: dave and gaz drop in GW1');
assert.strictEqual(lc1.left, 2, 'two left standing after GW1');
assert.strictEqual(lc1.players.find(p => p.pid === 'gaz').team, null, 'no pick shows as no pick');
const lc2 = runJ('lmsCardData(2)');
assert.deepStrictEqual([lc2.players.length, lc2.champ, lc2.pot], [2, 'tom', 40], 'video scene: GW2 crowns tom, £40 pot');
assert.strictEqual(run('cardSecs({ lms: lc })'.replace('lc', 'lmsCardData(2)')) > run('CARD_VIDEO_SECS'), true, 'video runs longer with the Last Man scene');
assert.strictEqual(run('lmsCardData(5)'), null, 'no scene for a week not played');
// everyone out in the same week -> everyone survives it
run(`LMS.round = { id:'rB', no:2, startGw:1, entrants:['tom','sam'], paid:{} }; LMS_PICKS = {};
const Q = (gw, pid, team) => LMS_PICKS['rB_gw'+gw+'_'+pid] = { round:'rB', gw, pid, team };
Q(1,'tom',4); Q(1,'sam',6); Q(2,'tom',2); Q(2,'sam',10);`);
ls = runJ('lmsState()');
assert.strictEqual(ls.wipeout, true, 'all out together = everyone out (no reprieve)');
assert.deepStrictEqual(ls.winners, [], 'nobody wins');
assert.strictEqual(ls.endGw, 1, 'round ends in the wipeout week');
assert.deepStrictEqual(Object.keys(ls.out).sort(), ['sam','tom'], 'both knocked out');
assert.strictEqual(ls.pickGw, null, 'no more picks in a dead round');
// rollover: the wiped-out pot carries into the next round and rebuys are tracked
run(`LMS.buyIn = 10; LMS.history = [{ no:2, rolled:true, pot:20, buyIn:10, pids:['tom','sam'], winners:[] }];
LMS.round = { id:'rB2', no:3, startGw:2, entrants:['tom','sam','dave'], paid:{}, rollover:20, chainStart:2 }; LMS_PICKS = {}`);
assert.strictEqual(run('lmsPot()'), 50, 'pot = £20 rolled over + 3 x £10 buy-ins');
assert.deepStrictEqual(runJ(`lmsPutIn('tom')`), { n:2, amt:20 }, 'tom bought back in: 2 buy-ins, £20 into this pot');
assert.deepStrictEqual(runJ(`lmsPutIn('dave')`), { n:1, amt:10 }, 'dave is new this round');
assert.strictEqual(runJ('lmsState()').rollover, 20);
// a round started fresh after a win isn't part of the chain
run(`LMS.round.chainStart = 3`);
assert.strictEqual(run('lmsChainRounds().length'), 0, 'chain starts again after a fresh round');
run(`LMS.buyIn = 10; LMS.history = []`);
// a gameweek still in play holds everything after it
run(`LMS.round = { id:'rC', no:3, startGw:3, entrants:['tom','sam'], paid:{} }; LMS_PICKS = {
  rC_gw3_tom: { round:'rC', gw:3, pid:'tom', team:5 }, rC_gw3_sam: { round:'rC', gw:3, pid:'sam', team:3 } }`);
ls = runJ('lmsState()');
assert.strictEqual(ls.weeks[0].done, false, 'pending week not resolved');
assert.deepStrictEqual(ls.alive.sort(), ['sam','tom'], 'nobody out while games are pending');
assert.strictEqual(ls.winners, null);
// a team whose game moved out of the week survives (void)
assert.strictEqual(run('lmsOutcome(1, 99)'), 'void', 'no fixture = void');
// fewer than two players: nothing happens
run(`LMS.round.entrants = ['tom']`);
assert.strictEqual(runJ('lmsState()').winners, null, 'a one-man round never resolves');
run(`LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {}`);
assert.strictEqual(run('lmsState()'), null);
assert.strictEqual(run('lmsNudgeHtml()'), '', 'no nudge when switched off');
assert.strictEqual(run('lmsCardData(1)'), null, 'no Last Man scene in the video when switched off');
console.log('LAST-MAN-STANDING TESTS PASSED');

// --- the kitty ---
run(`PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true }, gaz:{ name:'Gaz', active:true } }; CONFIG.stake = 5;
GAMEWEEKS = {
  gw1: { finalized:true, stakeUsed:5, pot:15, payouts:{ tom:15 }, table:[{pid:'tom'},{pid:'sam'},{pid:'gaz'}] },
  gw2: { finalized:true, stakeUsed:5, pot:10, payouts:{ sam:10 }, table:[{pid:'tom'},{pid:'sam'}] },
  gw3: { finalized:true, stakeUsed:5, pot:15, payouts:{ gaz:15 }, table:[{pid:'tom'},{pid:'sam'},{pid:'gaz'}] },
  gw4: { out:['gaz'] } };
LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {};
KITTY = { enabled:true, startGw:2, topup:20, payLink:'', bank:{}, entries:[
  { id:'a', pid:'tom', amt:20, kind:'topup', at:1 }, { id:'b', pid:'sam', amt:10, kind:'adjust', at:2 }, { id:'c', pid:'tom', amt:-5, kind:'payout', at:3 } ] };`);
let kb = runJ('kittyBalances()');
assert.strictEqual(kb.tom, 20, 'tom: £20 in, GW2 & GW3 stakes, £5 cashed out, plus his GW1 win (the week before the kitty: winnings only)');
assert.strictEqual(kb.sam, 10, 'sam: £10 opening, two stakes, won GW2 (£10)');
assert.strictEqual(kb.gaz, 10, 'gaz: sat out GW2 (no stake), staked and won GW3');
const tomEv = runJ(`kittyEvents().tom.map(e => e.amt)`);
assert.deepStrictEqual(tomEv.slice().sort((a,b) => a-b), [-5,-5,-5,15,20], 'tom history: top-up, two stakes, cash-out, GW1 winnings');
// Last Man: buy-ins come off, a won round's pot goes to the winner; rolled rounds pay nobody
run(`LMS.history = [
  { no:1, startGw:2, endGw:3, buyIn:5, pids:['tom','sam','gaz'], pot:15, rolled:false, settled:false, winners:[{pid:'sam'}] },
  { no:0, startGw:1, endGw:1, buyIn:5, pids:['tom','sam'], pot:10, rolled:false, settled:false, winners:[{pid:'tom'}] },
  { no:2, startGw:3, endGw:3, buyIn:5, pids:['tom','gaz'], pot:10, rolled:true, settled:false, winners:[] } ]`);
kb = runJ('kittyBalances()');
assert.deepStrictEqual([kb.tom, kb.sam, kb.gaz], [10, 20, 0], 'LMS: round 1 buy-ins + sam wins £15; pre-kitty round ignored; rolled round charges but pays nobody');
// in the red: IOU stamp on their head
run(`KITTY.entries.push({ id:'d', pid:'tom', amt:-15, kind:'payout', at:4 }); AVATARS = { tom:'data:image/png;base64,AAAA', sam:'data:image/png;base64,AAAA' }; KITTY_BAL = kittyBalances();`);
assert.ok(run(`avatarImg('tom','ava-sm')`).includes('class="iou"'), 'tom (−£5 after cashing out £15 more) gets the IOU stamp');
assert.ok(!run(`avatarImg('sam','ava-sm')`).includes('iou'), 'sam (in credit) does not');
assert.ok(run(`avatarImg('tom','ava-th')`).includes('iouwrap blk'), 'block-level heads keep their layout');
assert.strictEqual(runJ('kittyHeld()').bal, 15, 'held = sum of balances');
assert.strictEqual(run('kittyStatus(-5).cls'), 'red');
assert.strictEqual(run('kittyStatus(3).cls'), 'low', 'under one stake = running low');
assert.ok(run('kittyStatus(20).sub').includes('4 weeks'), '£20 covers 4 weeks');
assert.strictEqual(run(`payRef('sam')`), 'LEFUCK SAM', 'bank reference');
run(`KITTY.enabled = false; KITTY_BAL = null`);
assert.deepStrictEqual(runJ('kittyBalances()'), {}, 'kitty off: no balances');
assert.ok(!run(`avatarImg('tom','ava-sm')`).includes('iou'), 'kitty off: no stamps');
run(`AVATARS = {}; LMS = { enabled:false, buyIn:5, round:null, history:[] }; GAMEWEEKS = {}`);
// Last Man rounds already paid in cash don't come out of the kitty
run(`KITTY = { enabled:true, startGw:2, topup:20, payLink:'', bank:{}, entries:[], lmsPaid:[1] };
LMS = { enabled:true, buyIn:5, round:null, history:[{ no:1, startGw:2, endGw:3, buyIn:5, pids:['tom','sam','gaz'], pot:15, rolled:false, settled:false, winners:[{pid:'sam'}] }] };
GAMEWEEKS = {};`);
kb = runJ('kittyBalances()');
assert.deepStrictEqual([kb.tom, kb.sam, kb.gaz], [-10, 5, -10], 'prepaid round: no buy-ins taken, winnings still paid in (GW2 & GW3 have kicked off: £5 each already gone)');
run(`LMS = { enabled:false, buyIn:5, round:null, history:[] }; KITTY = { enabled:false, startGw:null, topup:20, payLink:'', bank:{}, entries:[], lmsPaid:[] }`);
// the stake comes off at the first kick-off, not when the week's finalised
run(`PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true } }; CONFIG.stake = 5; GAMEWEEKS = { gw3: { out:['sam'] } };
KITTY = { enabled:true, startGw:3, topup:20, payLink:'', bank:{}, entries:[ { id:'s1', pid:'tom', amt:15, kind:'start', at:1 }, { id:'s2', pid:'sam', amt:15, kind:'start', at:1 } ], lmsPaid:[] };
FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f._koK = f.kickoff; f.kickoff = new Date(Date.now() + 86400e3).toISOString(); });`);
assert.deepStrictEqual(runJ(`[kittyBal('tom'), kittyBal('sam')]`), [15, 15], 'before kick-off: nothing taken');
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = new Date(Date.now() - 3600e3).toISOString(); })`);
assert.deepStrictEqual(runJ(`[kittyBal('tom'), kittyBal('sam')]`), [10, 15], 'kicked off: £5 off everyone playing (sam is out)');
assert.strictEqual(runJ('kittyHeld()').week, 5, "the week's pot counts towards what you're holding");
run(`GAMEWEEKS.gw3 = { finalized:true, stakeUsed:5, pot:5, payouts:{ tom:5 }, table:[{ pid:'tom', name:'Tom', pts:10, rank:1 }] }`);
assert.deepStrictEqual(runJ(`[kittyBal('tom'), kittyBal('sam')]`), [15, 15], 'finalised: stake taken once, winnings added');
assert.strictEqual(runJ('kittyHeld()').week, 0);
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._koK; delete f._koK; }); GAMEWEEKS = {}; KITTY = { enabled:false, startGw:null, topup:20, payLink:'', bank:{}, entries:[], lmsPaid:[] }`);
// a pot split three ways adds up to the penny
const gm = runJ(`gwMoney(1, [{pid:'a',rank:1},{pid:'b',rank:1},{pid:'c',rank:1},{pid:'d',rank:2},{pid:'e',rank:3},{pid:'f',rank:4},{pid:'g',rank:5},{pid:'h',rank:6},{pid:'i',rank:7},{pid:'j',rank:8},{pid:'k',rank:9}])`);
assert.strictEqual(Math.round(Object.values(gm.payouts).reduce((a, b) => a + b, 0) * 100), Math.round(gm.pot * 100), 'split pot shares add up exactly (' + JSON.stringify(gm.payouts) + ')');
console.log('KITTY TESTS PASSED');

// --- costumes, nicknames and the Monkey as a ghost player ---
run(`PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true }, gaz:{ name:'Gaz', active:true } }; MYPID = 'tom'; ME = PLAYERS.tom;
GAMEWEEKS = {
  gw1: { finalized:true, table:[{pid:'gaz',name:'Gaz',pts:30,rank:1},{pid:'tom',name:'Tom',pts:20,rank:2},{pid:'sam',name:'Sam',pts:0,rank:3}], winners:[{pid:'gaz'}] },
  gw2: { finalized:true, table:[{pid:'tom',name:'Tom',pts:30,rank:1},{pid:'sam',name:'Sam',pts:20,rank:2},{pid:'gaz',name:'Gaz',pts:6,rank:3}], winners:[{pid:'tom'}] } };
AVATARS = { tom:'data:image/png;base64,AAAA', gaz:'data:image/png;base64,AAAA', sam:'data:image/png;base64,AAAA' }; KITTY_BAL = null;`);
assert.ok(run(`avatarImg('tom','ava-sm')`).includes('class="hat"'), 'last week\'s winner wears the crown');
assert.ok(run(`avatarImg('gaz','ava-sm')`).includes('class="mstamp"'), "last week's wooden spoon gets the MUG stamp");
assert.ok(!/hat|mstamp/.test(run(`avatarImg('sam','ava-sm')`)), 'everyone else is unadorned (GW1 costumes are gone)');
run(`TOMS = {}`);
assert.strictEqual(run(`canNickname('gaz')`), true, 'the winner can rename the spoon');
assert.strictEqual(run(`canNickname('sam')`), false, '...nobody else');
run(`NICKS = { gw2: { gw:2, by:'tom', names:{ gaz:'Gazza Two-Points' } }, gw1: { gw:1, by:'gaz', names:{ sam:'Samwise the Useless' } } }; applyNicknames();`);
assert.strictEqual(run(`PLAYERS.gaz.name`), 'Gazza Two-Points', 'the nickname shows wherever the name does');
assert.strictEqual(run(`realName('gaz')`), 'Gaz', 'real name kept');
assert.strictEqual(run(`PLAYERS.sam.name`), 'Sam', 'an old week\'s nickname has expired');
run(`MYPID = 'sam'; ME = PLAYERS.sam`);
assert.strictEqual(run(`canNickname('gaz')`), false, 'not the winner: no renaming');
run(`MYPID = 'tom'; ME = PLAYERS.tom; NICKS = {}; applyNicknames();`);
assert.strictEqual(run(`PLAYERS.gaz.name`), 'Gaz', 'nickname removed: real name back');
// the Monkey plays every week
// no made-up history: by default the Monkey starts from the first week that kicked off after it arrived
run(`CONFIG = { result:6, exact:10, monkey:true }`);
assert.strictEqual(run('monkeySlide(2)'), null, 'GW2 was before the Monkey existed: no Monkey slide');
assert.deepStrictEqual(runJ('beatenByMonkey(2)'), [], '...and nobody "beaten by a Monkey" back then');
assert.ok(!Object.values(runJ('seasonBadges()')).flat().some(b => b.key === 'monkeyed'), 'no Monkey badges for old weeks');
run(`CONFIG = { result:6, exact:10, monkey:true, monkeyFrom:1 }`); // (admin can set the start week)
const mks = runJ('monkeyScore(2)');
assert.ok(mks && Number.isInteger(mks.pts), 'the Monkey scores a week (' + JSON.stringify(mks) + ')');
const below = runJ(`beatenByMonkey(2).map(r => r.pid)`);
assert.deepStrictEqual(below, runJ(`GAMEWEEKS.gw2.table.filter(r => r.pts < monkeyScore(2).pts).map(r => r.pid)`), 'beaten-by-a-monkey = finished below its score');
if (below.length) assert.ok(runJ('seasonBadges()')[below[0]].some(b => b.key === 'monkeyed'), 'and they get the badge');
assert.ok(run('monkeySlide(2).html').includes('The Monkey'), 'recap has a Monkey slide');
run(`CONFIG = { result:6, exact:10, monkey:false }; AVATARS = {}; GAMEWEEKS = {}; NICKS = {}`);
assert.strictEqual(run('monkeySlide(2)'), null, 'Monkey off: no Monkey slide');
console.log('COSTUME / NICKNAME / MONKEY-GHOST TESTS PASSED');

// --- tomatoes ---
run(`MYPID = 'tom'; TOMS = { gw3_tom:{ gw:3, pid:'tom', hits:{ sam_301:true, sam_302:true } }, gw3_gaz:{ gw:3, pid:'gaz', hits:{ sam_301:true } }, gw2_gaz:{ gw:2, pid:'gaz', hits:{ sam_201:true } } }`);
assert.strictEqual(run(`tomCount(3, 'sam', 301)`), 2, 'two throwers hit the same pick');
assert.strictEqual(run(`tomTotal(3, 'sam')`), 3, 'three tomatoes on sam this week (other weeks not counted)');
assert.strictEqual(run(`tomThrown(3, 'sam', 302)`), true, 'remembers what you have thrown');
assert.strictEqual(run(`tomThrown(3, 'sam', 303)`), false);
// backfire: tom called sam's 301 pick shit, but it came in
run(`GAMEWEEKS = { gw3: { overrides: { 301:{h:2,a:1} } } }; PREDS[3] = { sam:{ pid:'sam', picks:{ 301:{h:1,a:0}, 302:{h:0,a:0} } } }`);
assert.strictEqual(run(`pooBackfired(3, 'sam', 301)`), true, "sam's 1-0 home win came in (2-1): the 💩 backfires");
assert.strictEqual(run(`tomBackfires(3, 'tom')`), 1, 'it lands on tom');
assert.strictEqual(run(`tomTotal(3, 'sam')`), 1, "sam only wears the one on 302 (both 💩 on 301 backfired)");
run(`TOMS = {}; GAMEWEEKS = {}; PREDS[3] = {}`);
console.log('TOMATO TESTS PASSED');

// --- race chart: when does each player get knocked out (explosion timing) ---
// GW3: 301 LIV v ARS, 302 NEW v CHE, 303 MCI v MUN, 304 EVE v TOT, 305 WHU v AVL
run(`GAMEWEEKS = {}; MYPID = 'tom';
PLAYERS = { tom:{ name:'Tom', active:true }, dave:{ name:'Dave', active:true }, sam:{ name:'Sam', active:true } };
PREDS[3] = {
  tom:  { pid:'tom',  picks:{ 301:{h:1,a:0}, 302:{h:1,a:0}, 303:{h:1,a:0}, 304:{h:1,a:0}, 305:{h:1,a:0} } },
  dave: { pid:'dave', picks:{ 301:{h:0,a:2}, 302:{h:2,a:2}, 303:{h:2,a:2}, 304:{h:0,a:1}, 305:{h:0,a:3} } },
  sam:  { pid:'sam',  picks:{ 301:{h:1,a:0} } },
};
window_hist = { gw:3, events:[
  { t:1, changes:[{ id:301, hs:1, as:0, finished:true }] },
  { t:2, changes:[{ id:302, hs:1, as:0, finished:true }] },
  { t:3, changes:[{ id:303, hs:1, as:0, finished:true }] },
  { t:4, changes:[{ id:304, hs:1, as:0, finished:true }, { id:305, hs:1, as:0, finished:true }] },
]};`);
const el = runJ('raceEliminations(3, pointsTimeline(3, window_hist))');
// after 301 & 302 tom has 20, sam 10 with nothing else picked: sam is dead at step 2;
// dave (all wrong so far) dies at step 3 when 303 goes against him too
assert.strictEqual(el.sam, 2, 'sam knocked out once he cannot catch up (' + JSON.stringify(el) + ')');
assert.strictEqual(el.dave, 3, 'dave knocked out a step later');
assert.strictEqual(el.tom, undefined, 'the winner never explodes');
assert.ok(run(`FEED.fixtures.filter(f => f.gw === 3).every(f => f.hs === null && f.finished === false)`), 'feed restored after the replay maths');
console.log('RACE-ELIMINATION TESTS PASSED');

// --- last man standing: pick any team until its own kick-off ---
run(`GAMEWEEKS = {}; MYPID = 'sam';
PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true }, dave:{ name:'Dave', active:true } };
FEED.fixtures.filter(f => f.gw === 3).forEach((f, i) => { f._ko = f.kickoff; f.kickoff = new Date(Date.now() + (i === 0 ? -3600e3 : (i + 1) * 3600e3)).toISOString(); });
LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rL', no:1, startGw:3, entrants:['tom','sam','dave'], paid:{} } };
LMS_PICKS = { rL_gw3_tom: { round:'rL', gw:3, pid:'tom', team: FEED.fixtures.filter(f => f.gw === 3)[2].h } };`);
assert.strictEqual(run('lmsLateGw()'), 3, 'GW3 under way with games still to kick off');
assert.strictEqual(run(`lmsLateOpen(3, 'sam')`), true, 'every entrant can still pick');
let lst = runJ('lmsState()');
assert.strictEqual(lst.brink.sam, undefined, 'no pick yet but games left: sam is waited for, not knocked out');
assert.strictEqual(lst.brink.dave, undefined, 'same for dave — no admin pass needed');
const panel = run('lmsPickPanel(3, true)');
assert.ok(panel.includes('under way') && panel.includes('kicked off'), 'panel offers only games not yet kicked off');
assert.ok(run('lmsNudgeHtml()').includes('no pick for GW 3'), 'predictions tab nudges a survivor with no pick');
const lf = run('lmsFieldHtml(lmsState())'), tomTeam = run(`teamShort(FEED.fixtures.filter(f => f.gw === 3)[2].h)`);
assert.ok(lf.includes('>' + tomTeam + '<'), "once the week's started, everyone's Last Man pick shows");
// a pick made before the deadline is locked once the week's started
run(`MYPID = 'tom'`);
assert.ok(run('lmsPickPanel(3, true)').includes('locked in'), "tom's pre-deadline pick is locked in");
run(`MYPID = 'sam'`);
// once every game has started a missing pick counts as out
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = new Date(Date.now() - 3600e3).toISOString(); })`);
assert.strictEqual(run(`lmsLateOpen(3, 'sam')`), false, 'closed when all games have kicked off');
assert.strictEqual(run('lmsLateGw()'), null);
lst = runJ('lmsState()');
assert.ok(lst.brink.sam && lst.brink.sam.outcome === 'nopick', 'no pick by the last kick-off = going out');
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._ko; delete f._ko; }); LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {}`);
// from GW16: no pick at the first kick-off = the Monkey picks a team for you (locked, unused, fixed)
run(`GAMEWEEKS = {}; MYPID = 'sam'; CONFIG.monkey = true; CONFIG.monkeyFrom = 1; LMS_MONKEY_LAUNCH = 0;
PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true }, dave:{ name:'Dave', active:true } };
FEED.fixtures.filter(f => f.gw === 3).forEach((f, i) => { f._koX = f.kickoff; f.kickoff = new Date(Date.now() + (i === 0 ? -3600e3 : (i + 1) * 3600e3)).toISOString(); });
LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rM', no:1, startGw:2, entrants:['tom','sam','dave'], paid:{} } };
LMS_PICKS = { rM_gw2_sam:{ round:'rM', gw:2, pid:'sam', team:5 }, rM_gw2_tom:{ round:'rM', gw:2, pid:'tom', team:5 }, rM_gw2_dave:{ round:'rM', gw:2, pid:'dave', team:5 }, rM_gw3_tom:{ round:'rM', gw:3, pid:'tom', team:1 } };`);
const lmk = runJ(`lmsEffPick('sam', 3)`);
assert.ok(lmk.monkey && lmk.team !== null, 'sam forgot GW3: the Monkey picked (' + JSON.stringify(lmk) + ')');
assert.notStrictEqual(lmk.team, 5, "the Monkey never picks a team sam's already used");
assert.deepStrictEqual(runJ(`lmsEffPick('sam', 3)`), lmk, 'same pick every time');
assert.strictEqual(runJ(`lmsEffPick('tom', 3)`).monkey, false, "tom's own pick stands");
assert.strictEqual(run(`lmsLateOpen(3, 'sam')`), false, 'no late picking — the Monkey has it');
assert.ok(run('lmsFieldHtml(lmsState())').includes('🐒'), 'field marks the Monkey pick');
run(`LMS_MONKEY_LAUNCH = Date.parse("2099-01-01T00:00:00Z")`);
assert.strictEqual(runJ(`lmsEffPick('sam', 3)`).monkey, false, 'weeks before the Last Man Monkey arrived are untouched');
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._koX; delete f._koX; }); LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {}; CONFIG.monkey = false; delete CONFIG.monkeyFrom; LMS_MONKEY_LAUNCH = Date.parse("2026-12-13T12:00:00Z")`);
console.log('LMS PER-GAME LOCK TESTS PASSED');

// --- LMS nudge waits until the current week is over ---
// round from GW2 (all finished) -> GW3 is the pick week: nudge. Round from GW3 with
// GW3 unfinished and GW4 the open pick week: no nudge until GW3 is done.
run(`GAMEWEEKS = {}; MYPID = 'tom';
PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true } };
FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f._ko3 = f.kickoff; f.kickoff = new Date(Date.now() + 86400e3).toISOString(); });
LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rN', no:1, startGw:2, entrants:['tom','sam'], paid:{} } };
LMS_PICKS = { rN_gw2_tom:{ round:'rN', gw:2, pid:'tom', team:5 }, rN_gw2_sam:{ round:'rN', gw:2, pid:'sam', team:6 } };`);
assert.strictEqual(run('lmsState().pickGw'), 3);
assert.ok(run('lmsNudgeHtml()').includes('GW 3'), 'previous week finished: nudge to pick');
run(`FEED.fixtures.push({ id:401, gw:4, kickoff:new Date(Date.now() + 5*86400e3).toISOString(), h:1, a:2, hs:null, as:null, finished:false });
FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = new Date(Date.now() - 3600e3).toISOString(); });
LMS.round.startGw = 3; LMS_PICKS = { rN_gw3_tom:{ round:'rN', gw:3, pid:'tom', team:5 }, rN_gw3_sam:{ round:'rN', gw:3, pid:'sam', team:6 } };`);
assert.strictEqual(run('lmsState().pickGw'), 4, 'GW4 open for picks while GW3 is in play');
assert.strictEqual(run('lmsNudgeHtml()'), '', 'no nag about GW4 while GW3 is still being played');
run(`FEED.fixtures = FEED.fixtures.filter(f => f.id !== 401); FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._ko3; delete f._ko3; });
LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {}`);
console.log('LMS NUDGE-TIMING TESTS PASSED');

// --- sticky sitting out ---
run(`GAMEWEEKS = { gw2: { out:['dave'] } }; PLAYERS = { tom:{ name:'Tom', active:true }, dave:{ name:'Dave', active:true }, sam:{ name:'Sam', active:true, outFrom:2 } }`);
assert.strictEqual(run(`isOut(1, 'sam')`), false, 'sitting out starts from its week');
assert.strictEqual(run(`isOut(2, 'sam') && isOut(3, 'sam')`), true, 'and sticks for every later week');
assert.strictEqual(run(`isOut(2, 'dave') && !isOut(3, 'dave')`), true, 'a one-week out list still works');
assert.deepStrictEqual(runJ('scoreWeek(3).map(r => r.pid).sort()'), ['dave','tom'], 'sticky-out player left out of the week');
// added after a week kicked off: not in that week (no picks, no Monkey, not in the pot)
run(`GAMEWEEKS = {}; PLAYERS = { tom:{ name:'Tom', active:true }, ydc:{ name:'YDC', active:true, createdAt:{ seconds: Math.floor(Date.parse(gwFixtures(3)[0].kickoff) / 1000) + 3600 } } }`);
assert.strictEqual(run(`isOut(3, 'ydc')`), true, 'joined an hour after GW3 kicked off: out of GW3');
assert.strictEqual(run(`isOut(2, 'ydc')`), true, '...and earlier weeks');
assert.deepStrictEqual(runJ('scoreWeek(3).map(r => r.pid)'), ['tom'], 'not in the table or the pot');
run(`FEED.fixtures.push({ id:950, gw:9, kickoff:new Date(Date.now() + 9e9).toISOString(), h:1, a:2, hs:null, as:null, finished:false })`);
assert.strictEqual(run(`isOut(9, 'ydc')`), false, 'in from the next week');
run(`GAMEWEEKS.gw3 = { in:['ydc'] }`);
assert.strictEqual(run(`isOut(3, 'ydc')`), false, 'admin can let them in anyway');
run(`GAMEWEEKS = {}; FEED.fixtures = FEED.fixtures.filter(f => f.id !== 950)`);
console.log('STICKY-OUT TESTS PASSED');

// --- the Monkey: no pick by kick-off and it picks for you ---
// GW3: first game kicked off an hour ago with a 1-0 result entered, the rest still to come
run(`GAMEWEEKS = { gw3: { overrides: { 301:{h:1,a:0} } } }; MYPID = 'sam'; CONFIG.monkey = true;
PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true } };
FEED.fixtures.filter(f => f.gw === 3).forEach((f, i) => { f._koM = f.kickoff; f.kickoff = new Date(Date.now() + (i === 0 ? -3600e3 : (i + 1) * 3600e3)).toISOString(); });
PREDS[3] = { tom:{ pid:'tom', picks:{ 301:{h:1,a:0} } } };`);
const mk = runJ(`monkeyPick('sam', 301)`);
assert.deepStrictEqual(runJ(`monkeyPick('sam', 301)`), mk, 'the Monkey is consistent: same player + game = same pick');
assert.ok(mk.monkey && Number.isInteger(mk.h) && Number.isInteger(mk.a), 'monkey pick is a scoreline, flagged');
const f301 = run(`JSON.stringify(gwFixtures(3)[0])`), f302 = run(`JSON.stringify(gwFixtures(3)[1])`);
assert.deepStrictEqual(runJ(`effPick(3, 'sam', gwFixtures(3)[0])`), mk, 'kicked off without a pick: the Monkey picks');
// default: the whole week locks at the first kick-off, so the Monkey covers every missing pick
assert.ok(runJ(`effPick(3, 'sam', gwFixtures(3)[1])`).monkey, 'week mode: locked at the first kick-off, Monkey picks the later games too');
assert.strictEqual(run(`picksShown(3, gwFixtures(3)[4], 'tom')`), true, "week mode: everyone's picks revealed at the first kick-off");
// the admin lets sam in late: the games still to come open up again, picks hidden from sam until saved
run(`GAMEWEEKS.gw3.latePids = ['sam']`);
assert.strictEqual(run(`pickLocked(3, gwFixtures(3)[1], 'sam')`), false, 'late pass: games not yet kicked off are open');
assert.strictEqual(run(`pickLocked(3, gwFixtures(3)[0], 'sam')`), true, '...the started one stays locked');
assert.ok(runJ(`effPick(3, 'sam', gwFixtures(3)[0])`).monkey && run(`effPick(3, 'sam', gwFixtures(3)[1])`) === null, 'Monkey keeps the started game; the rest are sam\'s to pick');
assert.strictEqual(run(`picksShown(3, gwFixtures(3)[0], 'sam')`), false, "late entrant can't see others' picks before saving");
assert.strictEqual(run(`pickLocked(3, gwFixtures(3)[1], 'tom')`), true, 'everyone else is still locked');
run(`PREDS[3].sam = { pid:'sam', picks:{ 302:{h:1,a:1} } }`);
assert.strictEqual(run(`picksShown(3, gwFixtures(3)[0], 'sam')`), true, 'once saved, the late entrant sees everything');
run(`delete PREDS[3].sam; delete GAMEWEEKS.gw3.latePids; CONFIG.lockMode = 'game'`);
// per-game mode (Admin → Settings)
assert.strictEqual(run(`effPick(3, 'sam', gwFixtures(3)[1])`), null, 'game mode: not kicked off yet: no Monkey, still open');
assert.strictEqual(run(`picksShown(3, gwFixtures(3)[4], 'tom')`), false, 'game mode: picks show at each kick-off');
assert.deepStrictEqual(runJ(`effPick(3, 'tom', gwFixtures(3)[0])`), { h:1, a:0 }, "your own pick always wins");
const sw = runJ('scoreWeek(3)'), samRow = sw.find(r => r.pid === 'sam');
assert.strictEqual(samRow.monkey, 1, 'scoreWeek counts the monkey picks');
const mkPts = mk.h === 1 && mk.a === 0 ? 10 : Math.sign(mk.h - mk.a) === 1 ? 6 : 0;
assert.strictEqual(samRow.pts, mkPts, 'monkey picks score like any other');
run(`CONFIG.monkey = false`);
assert.strictEqual(run(`effPick(3, 'sam', gwFixtures(3)[0])`), null, 'Monkey switched off: a missing pick is just missing');
run(`CONFIG.monkey = true; GAMEWEEKS.gw3.out = ['sam']`);
assert.ok(!runJ('scoreWeek(3)').some(r => r.pid === 'sam'), 'out for the week: no Monkey either');
run(`FEED.fixtures.filter(f => f.gw === 3).forEach(f => { f.kickoff = f._koM; delete f._koM; }); PREDS[3] = {}; GAMEWEEKS = {}; CONFIG.monkey = false; delete CONFIG.lockMode`);
console.log('MONKEY TESTS PASSED');

console.log('\nALL LOGIC SUITES PASSED');

// --- LMS: starting the next round after a wipeout rolls the pot over ---
(async () => {
  run(`GAMEWEEKS = {}; PLAYERS = { tom:{ name:'Tom', active:true }, sam:{ name:'Sam', active:true } };
  LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rW', no:4, startGw:1, entrants:['tom','sam'], paid:{ tom:true } } };
  LMS_PICKS = { rW_gw1_tom:{ round:'rW', gw:1, pid:'tom', team:4 }, rW_gw1_sam:{ round:'rW', gw:1, pid:'sam', team:6 } };
  lmsAdminStartGw = 3; saveLms = async p => { saved = p; };`);
  await run('lmsNewRound()');
  const sv = runJ('saved');
  assert.strictEqual(sv.round.no, 5);
  assert.strictEqual(sv.round.rollover, 10, 'wiped-out £10 pot rolls into round 5');
  assert.strictEqual(sv.round.chainStart, 4, 'chain tracked from round 4');
  assert.deepStrictEqual(sv.round.entrants, ['tom','sam'], 'everyone stays ticked in for the rebuy');
  assert.deepStrictEqual(sv.round.paid, {}, 'paid cleared');
  assert.ok(sv.history[0].rolled && sv.history[0].pids.length === 2, 'history records the rollover and who was in');
  // a mid-round reset (nobody out yet) does not roll over
  run(`LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rX2', no:6, startGw:1, entrants:['tom','sam'], paid:{} } }; LMS_PICKS = {
    rX2_gw1_tom:{ round:'rX2', gw:1, pid:'tom', team:1 }, rX2_gw1_sam:{ round:'rX2', gw:1, pid:'sam', team:5 } }`);
  await run('lmsNewRound()');
  assert.strictEqual(runJ('saved').round.rollover, 0, 'a reset with survivors does not roll the pot over');
  // start clean after a wipeout: £0 pot, recorded as settled
  // (the app's own boot finishes in the background by now and blanks the feed — put it back)
  run(`FEED = ${JSON.stringify(feed)}`);
  run(`LMS = { enabled:true, buyIn:5, history:[], round:{ id:'rW2', no:7, startGw:1, entrants:['tom','sam'], paid:{}, rollover:55, chainStart:5 } };
  LMS_PICKS = { rW2_gw1_tom:{ round:'rW2', gw:1, pid:'tom', team:4 }, rW2_gw1_sam:{ round:'rW2', gw:1, pid:'sam', team:6 } };`);
  assert.strictEqual(runJ('lmsState()').wipeout, true, 'wiped-out round');
  await run('lmsNewRound(true)');
  const sc = runJ('saved');
  assert.strictEqual(sc.round.rollover, 0, 'start clean: nothing rolls over');
  assert.strictEqual(sc.round.chainStart, 8, 'rollover chain ends');
  assert.ok(sc.history[0].settled && !sc.history[0].rolled, 'old round recorded as settled, not rolled');
  run(`LMS = { enabled:false, buyIn:5, round:null, history:[] }; LMS_PICKS = {}`);
  console.log('LMS ROLLOVER TESTS PASSED');
  console.log('\nALL LOGIC SUITES PASSED (incl. async)');
})().catch(e => { console.error(e); process.exit(1); });
