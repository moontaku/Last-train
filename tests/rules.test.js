// 카드 규칙 테스트: node tests/rules.test.js
// 카드 id는 무늬+숫자 (A=1, J=11, Q=12, K=13). 예) H1 = 하트 A, S12 = 스페이드 Q
const assert = require('assert');
const Cards = require('../js/cards.js');
const Round = require('../js/round.js');

const c = (id) => Cards.makeCard(id[0], ({ A: 1, J: 11, Q: 12, K: 13 })[id.slice(1)] || Number(id.slice(1)));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('  ✓ ' + name); }
/** 조합 선택 단계면 건너뛰고, 이미 버리기 단계면 그대로 */
const toDiscard = (r) => { if (r.phase === 'meld') r.skipMeld(); };

/** 손패 7 + 공개 2 + 나머지 더미 순서로 덱을 짜서 판을 만든다 */
function rigged(hand, open, stockTop, opts) {
  const used = new Set([...hand, ...open, ...stockTop]);
  const rest = Cards.createDeck().filter((x) => !used.has(x.id));
  const deck = [...hand, ...open, ...stockTop].map(c).concat(rest);
  return new Round(Object.assign({ target: 1, maxTurns: 4, deck }, opts));
}

console.log('조합 판정');
test('52장, 중복 없음', () => {
  const d = Cards.createDeck();
  assert.strictEqual(d.length, 52);
  assert.strictEqual(new Set(d.map((x) => x.id)).size, 52);
});
test('같은 무늬 A·2·3 = run', () => assert.strictEqual(Cards.classifyMeld([c('H1'), c('H2'), c('H3')]), 'run'));
test('같은 무늬 Q·K·A = 불가', () => assert.strictEqual(Cards.classifyMeld([c('H12'), c('H13'), c('H1')]), null));
test('같은 무늬 K·A·2 = 불가', () => assert.strictEqual(Cards.classifyMeld([c('S13'), c('S1'), c('S2')]), null));
test('같은 무늬 10·J·Q, J·Q·K = run', () => {
  assert.strictEqual(Cards.classifyMeld([c('D10'), c('D11'), c('D12')]), 'run');
  assert.strictEqual(Cards.classifyMeld([c('C12'), c('C11'), c('C13')]), 'run');
});
test('다른 무늬 연속 = 불가', () => assert.strictEqual(Cards.classifyMeld([c('H4'), c('S5'), c('H6')]), null));
test('같은 숫자 3장 = set', () => assert.strictEqual(Cards.classifyMeld([c('H7'), c('S7'), c('D7')]), 'set'));
test('두 장·네 장 = 불가', () => {
  assert.strictEqual(Cards.classifyMeld([c('H7'), c('S7')]), null);
  assert.strictEqual(Cards.classifyMeld([c('H7'), c('S7'), c('D7'), c('C7')]), null);
});
test('섞기는 원본을 바꾸지 않고 52장 유지', () => {
  const d = Cards.createDeck(); const s = Cards.shuffle(d);
  assert.strictEqual(s.length, 52); assert.strictEqual(d[0].id, 'S1');
});

console.log('판 진행');
test('시작: 손패 7, 공개 2, 더미 43', () => {
  const r = new Round({ target: 1, maxTurns: 4 });
  assert.strictEqual(r.hand.length, 7); assert.strictEqual(r.open.length, 2); assert.strictEqual(r.stock.length, 43);
});
test('공개 카드 가져오면 더미 맨 위로 채움, 더미에서 뽑으면 공개 카드 그대로', () => {
  const r = rigged(['S2', 'S3', 'S5', 'S7', 'S9', 'H2', 'H4'], ['D5', 'D6'], ['C8', 'C9']);
  r.drawOpen(0);
  assert.deepStrictEqual(r.open.map((x) => x.id), ['C8', 'D6']);
  assert.ok(r.findInHand('D5'));
  toDiscard(r); r.discard('D5');
  r.drawStock();
  assert.ok(r.findInHand('C9'));
  assert.deepStrictEqual(r.open.map((x) => x.id), ['C8', 'D6']);
});
test('같은 무늬 A·2·3 제출 가능 → 첫 판 목표 달성', () => {
  const r = rigged(['H1', 'H2', 'S5', 'S7', 'S9', 'D2', 'D4'], ['H3', 'D6'], []);
  r.drawOpen(0);
  const res = r.meld(['H1', 'H2', 'H3']);
  assert.strictEqual(res.type, 'run'); assert.ok(r.isDone()); assert.strictEqual(r.result, 'success');
});
test('같은 무늬 Q·K·A 제출 불가', () => {
  const r = rigged(['H12', 'H13', 'S5', 'S7', 'S9', 'D2', 'D4'], ['H1', 'D6'], []);
  r.drawOpen(0);
  assert.strictEqual(r.classify(['H12', 'H13', 'H1']), null);
  assert.throws(() => r.meld(['H12', 'H13', 'H1']));
  assert.strictEqual(r.phase, 'discard', 'Q·K·A만 있으면 조합 없음 → 바로 버리기'); assert.strictEqual(r.hand.length, 8);
});
test('공개 카드 교체: 판마다 1번, 턴 줄지 않음, 교체 후 1장 가져오기', () => {
  const r = rigged(['S2', 'S3', 'S5', 'S7', 'S9', 'H2', 'H4'], ['D5', 'D6'], ['C8', 'C9', 'C10']);
  assert.ok(r.canRefresh());
  r.refreshOpen();
  assert.deepStrictEqual(r.open.map((x) => x.id), ['C8', 'C9']);
  assert.strictEqual(r.turnsLeft(), 4); assert.strictEqual(r.turn, 1); assert.strictEqual(r.phase, 'draw');
  assert.strictEqual(r.discardPile.length, 2);
  assert.ok(!r.canRefresh()); assert.throws(() => r.refreshOpen());
  r.drawStock(); assert.strictEqual(r.phase, 'discard', '조합 없는 손패 → 바로 버리기');
  assert.throws(() => r.refreshOpen());
  toDiscard(r); r.discard('S2');
  assert.strictEqual(r.turnsLeft(), 3);
  assert.ok(!r.canRefresh(), '다음 턴에도 다시 쓸 수 없음');
  const r2 = new Round({ target: 2, maxTurns: 6 });
  assert.ok(r2.canRefresh(), '새 판에서는 다시 가능');
});
test('가져오기 전에는 조합/버리기 불가, 가져온 뒤에는 교체 불가', () => {
  const r = new Round({ target: 1, maxTurns: 4 });
  assert.throws(() => r.meld(r.hand.slice(0, 3).map((x) => x.id)));
  assert.throws(() => r.discard(r.hand[0].id));
  r.drawStock();
  assert.ok(!r.canRefresh());
});
test('방금 가져온 카드도 버릴 수 있음', () => {
  const r = new Round({ target: 1, maxTurns: 4 });
  const got = r.drawStock(); toDiscard(r); r.discard(got.id);
  assert.ok(!r.findInHand(got.id)); assert.strictEqual(r.discardPile.slice(-1)[0], got);
});
test('한 턴에 조합 1묶음: 제출 후 곧바로 버리기 단계', () => {
  const r = rigged(['H7', 'S7', 'D7', 'C4', 'C5', 'S9', 'D2'], ['C6', 'D6'], [], { target: 2, maxTurns: 6 });
  r.drawOpen(0);
  r.meld(['H7', 'S7', 'D7']);
  assert.strictEqual(r.phase, 'discard');
  assert.throws(() => r.meld(['C4', 'C5', 'C6']));
  r.discard('D2');
  r.drawStock();
  const res = r.meld(['C4', 'C5', 'C6']);
  assert.strictEqual(res.count, 2); assert.ok(res.done);
});
test('같은 카드가 두 조합에 걸칠 때 플레이어가 고른 쪽만 제출', () => {
  // H5가 5-5-5(set)와 H4·H5·H6(run) 양쪽에 필요
  const r = rigged(['H5', 'S5', 'D5', 'H4', 'H6', 'S9', 'D2'], ['C2', 'D6'], []);
  r.drawStock();
  assert.strictEqual(r.classify(['H4', 'H5', 'H6']), 'run');
  assert.strictEqual(r.classify(['H5', 'S5', 'D5']), 'set');
  const res = r.meld(['H4', 'H5', 'H6']);
  assert.strictEqual(res.type, 'run');
  assert.ok(r.findInHand('S5') && r.findInHand('D5') && !r.findInHand('H5'));
});
test('마지막 턴까지 못 채우면 마지막 버리기 후 fail', () => {
  const r = new Round({ target: 1, maxTurns: 4 });
  for (let t = 0; t < 4; t++) {
    assert.strictEqual(r.phase, 'draw');
    r.drawStock(); toDiscard(r); r.discard(r.hand[0].id);
  }
  assert.ok(r.isDone()); assert.strictEqual(r.result, 'fail'); assert.strictEqual(r.turnsLeft(), 0);
  assert.strictEqual(r.hand.length, 7);
});
test('버린 카드는 가져올 수 없음 (공개·더미 어디에도 다시 나오지 않음)', () => {
  const r = new Round({ target: 1, maxTurns: 4 });
  r.drawStock(); toDiscard(r); const gone = r.discard(r.hand[0].id);
  assert.ok(!r.open.includes(gone) && !r.stock.includes(gone));
});

console.log('조합 없는 턴 건너뛰기');
const NOMELD = ['S2', 'S5', 'S9', 'H4', 'H7', 'D11', 'C13'];   // 어떤 3장도 조합이 안 되는 손패
test('hasAnyMeld: A·2·3 있음 / Q·K·A만 있음 / 조합 없음', () => {
  assert.strictEqual(Cards.hasAnyMeld(['D1', 'S5', 'D2', 'C9', 'D3'].map(c)), true);
  assert.strictEqual(Cards.hasAnyMeld(['D12', 'S5', 'D13', 'C9', 'D1'].map(c)), false);
  assert.strictEqual(Cards.hasAnyMeld(NOMELD.map(c)), false);
});
test('공개 카드 가져오기: 조합 없음 → 바로 버리기, 남은 턴은 버리기 확정 때만 감소', () => {
  const r = rigged(NOMELD, ['C3', 'D6'], ['H10']);
  r.drawOpen(0);
  assert.strictEqual(r.phase, 'discard'); assert.strictEqual(r.turnsLeft(), 4);
  assert.throws(() => r.meld(['S2', 'S5', 'S9']));
  r.discard('C3'); assert.strictEqual(r.turnsLeft(), 3); assert.strictEqual(r.phase, 'draw');
});
test('더미에서 뽑기: 조합 없음 → 바로 버리기, 남은 턴은 버리기 확정 때만 감소', () => {
  const r = rigged(NOMELD, ['C3', 'D6'], ['H10']);
  r.drawStock();
  assert.strictEqual(r.phase, 'discard'); assert.strictEqual(r.turnsLeft(), 4);
  r.discard('H10'); assert.strictEqual(r.turnsLeft(), 3);
});
test('공개 카드 가져오기: 새 카드로 조합 생김 → 조합 선택 단계', () => {
  const r = rigged(['S5', 'S6', 'S9', 'H4', 'H7', 'D11', 'C13'], ['S7', 'D6'], ['H10']);
  r.drawOpen(0);                                         // S7 → S5·S6·S7
  assert.strictEqual(r.phase, 'meld'); assert.strictEqual(r.turnsLeft(), 4);
});
test('더미에서 뽑기: 새 카드로 A·2·3 생김 → 조합 선택 단계 (내지 않고 넘어갈 수도 있음)', () => {
  const r = rigged(['D1', 'D2', 'S9', 'H4', 'H7', 'D11', 'C13'], ['C3', 'D6'], ['D3']);
  r.drawStock();
  assert.strictEqual(r.phase, 'meld');
  r.skipMeld(); assert.strictEqual(r.phase, 'discard');
});
test('더미에서 뽑기: Q·K·A만 생김 → 조합 없음, 바로 버리기', () => {
  const r = rigged(['D12', 'D13', 'S9', 'H4', 'H7', 'S2', 'C5'], ['C3', 'D6'], ['D1']);
  r.drawStock();
  assert.strictEqual(r.phase, 'discard');
});
test('공개 카드 가져오기: Q·K·A만 생김 → 조합 없음, 바로 버리기', () => {
  const r = rigged(['D12', 'D13', 'S9', 'H4', 'H7', 'S2', 'C5'], ['D1', 'C3'], ['C8']);
  r.drawOpen(0);
  assert.strictEqual(r.phase, 'discard');
});
test('새 카드와 무관하게 손패에 이미 조합이 있으면 조합 선택 단계', () => {
  const r = rigged(['H8', 'S8', 'C8', 'H4', 'H7', 'D11', 'C13'], ['C3', 'D6'], ['S2']);
  r.drawStock();
  assert.strictEqual(r.phase, 'meld');
});
console.log(`\n${passed}개 통과`);
