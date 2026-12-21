/* 카드 기본 규칙: 덱 생성, 섞기, 조합 판정.
   브라우저(window.Cards)와 Node(require) 양쪽에서 쓸 수 있게 작성했습니다. */
(function (root) {
  'use strict';

  var SUITS = [
    { key: 'S', symbol: '♠', name: '스페이드', color: 'black' },
    { key: 'H', symbol: '♥', name: '하트', color: 'red' },
    { key: 'D', symbol: '♦', name: '다이아', color: 'red' },
    { key: 'C', symbol: '♣', name: '클로버', color: 'black' }
  ];
  var RANK_LABELS = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

  function suitInfo(key) {
    for (var i = 0; i < SUITS.length; i++) if (SUITS[i].key === key) return SUITS[i];
    return null;
  }

  function rankLabel(rank) {
    return RANK_LABELS[rank] || String(rank);
  }

  function makeCard(suit, rank) {
    return { id: suit + rank, suit: suit, rank: rank };
  }

  /** 조커 없는 52장 */
  function createDeck() {
    var deck = [];
    SUITS.forEach(function (s) {
      for (var r = 1; r <= 13; r++) deck.push(makeCard(s.key, r));
    });
    return deck;
  }

  /** Fisher–Yates. 원본은 건드리지 않고 새 배열을 돌려줍니다. */
  function shuffle(cards, rng) {
    rng = rng || Math.random;
    var a = cards.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /**
   * 세 장이 조합이면 'set'(같은 숫자 3장) 또는 'run'(같은 무늬 연속 3장), 아니면 null.
   * A는 1로만 쓰므로 A·2·3은 되고 Q·K·A는 안 됩니다.
   */
  function classifyMeld(cards) {
    if (!cards || cards.length !== 3) return null;
    var a = cards[0], b = cards[1], c = cards[2];
    if (a.rank === b.rank && b.rank === c.rank) return 'set';
    if (a.suit === b.suit && b.suit === c.suit) {
      var r = [a.rank, b.rank, c.rank].sort(function (x, y) { return x - y; });
      if (r[1] === r[0] + 1 && r[2] === r[1] + 1) return 'run';
    }
    return null;
  }

  /** 카드 묶음 안에서 classifyMeld로 유효한 3장 조합을 하나라도 만들 수 있는지 */
  function hasAnyMeld(cards) {
    var n = cards.length;
    for (var i = 0; i < n - 2; i++)
      for (var j = i + 1; j < n - 1; j++)
        for (var k = j + 1; k < n; k++)
          if (classifyMeld([cards[i], cards[j], cards[k]])) return true;
    return false;
  }

  /** 카드 앞면 안쪽 HTML (게임 화면과 시안 미리보기가 함께 씀) */
  function faceHTML(card) {
    var suit = suitInfo(card.suit);
    var rank = rankLabel(card.rank);
    var idx = '<span class="rank">' + rank + '</span><span class="suit">' + suit.symbol + '</span>';
    return '<span class="corner tl">' + idx + '</span>' +
      '<span class="pip">' + suit.symbol + '</span>' +
      '<span class="corner br">' + idx + '</span>';
  }

  var api = {
    SUITS: SUITS,
    suitInfo: suitInfo,
    rankLabel: rankLabel,
    makeCard: makeCard,
    createDeck: createDeck,
    shuffle: shuffle,
    classifyMeld: classifyMeld,
    hasAnyMeld: hasAnyMeld,
    faceHTML: faceHTML
  };

  root.Cards = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
