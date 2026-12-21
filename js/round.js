/* 카드 한 판의 상태와 규칙. 화면과 분리되어 있어 단독으로 테스트할 수 있습니다.
   턴 순서: draw(가져오기) → meld(조합 내기, 선택) → discard(버리기)
   가져온 뒤 손패로 만들 수 있는 조합이 하나도 없으면 meld를 건너뛰고 곧장 discard로 갑니다.
   판이 끝나면 phase === 'done', result는 'success' 또는 'fail'. */
(function (root) {
  'use strict';
  var Cards = root.Cards || (typeof require !== 'undefined' ? require('./cards.js') : null);

  var HAND_SIZE = 7;
  var OPEN_SIZE = 2;

  function Round(opts) {
    this.target = opts.target;       // 목표 조합 수
    this.maxTurns = opts.maxTurns;   // 최대 턴
    var deck = opts.deck ? opts.deck.slice() : Cards.shuffle(Cards.createDeck());
    this.hand = deck.splice(0, HAND_SIZE);
    this.open = deck.splice(0, OPEN_SIZE);
    this.stock = deck;               // stock[0]이 더미 맨 위
    this.discardPile = [];
    this.melds = [];
    this.turn = 1;
    this.phase = 'draw';
    this.refreshUsed = false;
    this.lastDrawnId = null;
    this.result = null;
  }

  Round.prototype.turnsLeft = function () {
    // 진행 중인 턴도 남은 턴에 포함. 판이 끝나면 그 턴까지 쓴 것으로 셉니다.
    var used = this.phase === 'done' ? this.turn : this.turn - 1;
    return Math.max(0, this.maxTurns - used);
  };

  Round.prototype.isDone = function () {
    return this.phase === 'done';
  };

  Round.prototype._need = function (phase) {
    if (this.phase !== phase) throw new Error('지금은 ' + this.phase + ' 단계입니다 (필요: ' + phase + ')');
  };

  /** 공개 카드 교체: 판마다 한 번, 카드를 가져오기 전에만. 턴을 쓰지 않습니다. */
  Round.prototype.canRefresh = function () {
    return this.phase === 'draw' && !this.refreshUsed && this.stock.length >= OPEN_SIZE;
  };

  Round.prototype.refreshOpen = function () {
    if (!this.canRefresh()) throw new Error('공개 카드 교체를 쓸 수 없습니다');
    var self = this;
    this.open.forEach(function (c) { if (c) self.discardPile.push(c); });
    this.open = this.stock.splice(0, OPEN_SIZE);
    this.refreshUsed = true;
  };

  /** 공개 카드를 가져오면 빈자리를 더미 맨 위 카드로 바로 채웁니다. */
  Round.prototype.drawOpen = function (index) {
    this._need('draw');
    var card = this.open[index];
    if (!card) throw new Error('빈 자리입니다');
    this.open[index] = this.stock.length ? this.stock.shift() : null;
    this._take(card);
    return card;
  };

  Round.prototype.drawStock = function () {
    this._need('draw');
    if (!this.stock.length) throw new Error('더미가 비었습니다');
    var card = this.stock.shift();
    this._take(card);
    return card;
  };

  Round.prototype._take = function (card) {
    this.hand.push(card);
    this.lastDrawnId = card.id;
    this.phase = this.canMeld() ? 'meld' : 'discard';
  };

  /** 현재 손패로 유효한 조합을 하나라도 만들 수 있는지 */
  Round.prototype.canMeld = function () {
    return Cards.hasAnyMeld(this.hand);
  };

  Round.prototype.findInHand = function (id) {
    for (var i = 0; i < this.hand.length; i++) if (this.hand[i].id === id) return this.hand[i];
    return null;
  };

  /** 손패의 카드 id 세 개로 판정만 합니다. */
  Round.prototype.classify = function (ids) {
    if (!ids || ids.length !== 3) return null;
    var cards = [];
    for (var i = 0; i < ids.length; i++) {
      var c = this.findInHand(ids[i]);
      if (!c || cards.indexOf(c) !== -1) return null;
      cards.push(c);
    }
    return Cards.classifyMeld(cards);
  };

  /** 조합 1묶음 제출 (한 턴에 최대 1묶음: 제출하면 곧바로 버리기 단계나 판 종료로 넘어갑니다). */
  Round.prototype.meld = function (ids) {
    this._need('meld');
    var type = this.classify(ids);
    if (!type) throw new Error('유효한 조합이 아닙니다');
    var self = this;
    var cards = ids.map(function (id) { return self.findInHand(id); });
    this.hand = this.hand.filter(function (c) { return cards.indexOf(c) === -1; });
    this.melds.push({ type: type, cards: cards });
    if (this.melds.length >= this.target) {
      this.phase = 'done';
      this.result = 'success';
    } else {
      this.phase = 'discard';
    }
    return { type: type, count: this.melds.length, done: this.isDone() };
  };

  /** 조합을 손에 남겨둔 채 버리기 단계로 */
  Round.prototype.skipMeld = function () {
    this._need('meld');
    this.phase = 'discard';
  };

  /** 손패 1장 버리기. 마지막 턴이면 결과(fail)를 확정합니다. */
  Round.prototype.discard = function (id) {
    this._need('discard');
    var card = this.findInHand(id);
    if (!card) throw new Error('손패에 없는 카드입니다');
    this.hand = this.hand.filter(function (c) { return c !== card; });
    this.discardPile.push(card);
    this.lastDrawnId = null;
    if (this.turn >= this.maxTurns) {
      this.phase = 'done';
      this.result = 'fail';
    } else {
      this.turn += 1;
      this.phase = 'draw';
    }
    return card;
  };

  root.Round = Round;
  if (typeof module !== 'undefined' && module.exports) module.exports = Round;
})(typeof window !== 'undefined' ? window : globalThis);
