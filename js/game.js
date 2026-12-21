/* 화면 그리기와 이야기 진행.
   카드 규칙은 round.js, 대사는 story.js에 있습니다. */
(function () {
  'use strict';

  var S = window.STORY;
  var UI = S.ui;
  var $ = function (id) { return document.getElementById(id); };

  var el = {
    app: $('app'), scene: $('scene'), table: $('table'), dialogue: $('dialogue'),
    station: $('st-station'), turns: $('st-turns'), meldCount: $('st-melds'),
    history: $('dlg-history'), speaker: $('dlg-speaker'), text: $('dlg-text'), line: $('dlg-line'),
    extra: $('dlg-extra'), actions: $('dlg-actions'),
    roundName: $('round-name'), prompt: $('prompt'),
    open: $('open-cards'), stock: $('stock'), discard: $('discard'), melds: $('melds'), hand: $('hand'),
    zoneOpen: document.querySelector('.zone-open'), zoneStock: document.querySelector('.zone-stock'),
    handWrap: document.querySelector('.hand-wrap'),
    btnRefresh: $('btn-refresh'), btnMeld: $('btn-meld'), btnSkip: $('btn-skip'), btnDiscard: $('btn-discard'),
    actionMsg: $('action-msg'),
    rulesModal: $('rules-modal'), rulesList: $('rules-list'), btnRules: $('btn-rules'), btnRulesOk: $('btn-rules-ok'),
    rulesTitle: $('rules-title'), guideBody: $('guide-body'), refreshNote: $('refresh-note')
  };

  var state = {
    mode: 'title',        // title | story | play | choice | ending
    r1: null,             // 'run' | 'set' | 'fail'
    r2: null,             // 0 | 1 | 2
    roundNo: 0,
    round: null,
    selected: [],         // 조합용으로 고른 카드 id
    discardId: null,      // 버리려고 고른 카드 id
    story: null,          // { lines, index, done }
    rulesSeen: false,
    busy: false,          // 카드 이동 모션 중이면 true: 모든 카드 입력을 무시
    fading: false         // 종점 엔딩에서 대사가 사라지는 중이면 true: '다음' 입력을 무시
  };

  /* ------------------------------------------------------------ 공통 */

  function setStation(key) {
    el.station.textContent = S.stations[key] || key;
  }

  function setMood(mood) {
    if (mood) el.scene.setAttribute('data-mood', mood);
  }

  function matches(when) {
    if (!when) return true;
    var ctx = { r1: state.r1, r2: state.r2 };
    return Object.keys(when).every(function (k) {
      var want = when[k];
      return Array.isArray(want) ? want.indexOf(ctx[k]) !== -1 : want === ctx[k];
    });
  }

  function button(label, cls, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (cls || '');
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  /* ------------------------------------------------------------ 대사창 */

  function clearDialogue() {
    el.history.innerHTML = '';
    el.speaker.textContent = '';
    el.text.textContent = '';
    el.line.className = 'dlg-line';
    el.extra.innerHTML = '';
    el.actions.innerHTML = '';
  }

  function pushHistory() {
    if (!el.text.textContent) return;
    var h = document.createElement('div');
    h.className = 'dlg-past ' + el.line.className.replace('dlg-line', '');
    h.textContent = (el.speaker.textContent ? el.speaker.textContent + ' · ' : '') + el.text.textContent;
    el.history.appendChild(h);
    while (el.history.children.length > 3) el.history.removeChild(el.history.firstChild);
  }

  function showLine(line) {
    if (window.Voice) window.Voice.stop();   // 이전 줄 음성은 멈추고 BGM 음량을 되돌림
    pushHistory();
    if (line.mood) setMood(line.mood);
    if (line.station) setStation(line.station);
    // solo: 카드 판·이전 대사를 부드럽게 숨기고 이 줄만 크게 (엔딩이 끝날 때까지 유지)
    if (line.solo) el.app.classList.add('is-solo');
    if (typeof line.bgm === 'number' && window.BGM && window.BGM.setLevel) window.BGM.setLevel(line.bgm);
    el.line.className = 'dlg-line' + (line.speaker ? ' is-speech' : ' is-narration') + (line.voice ? ' voice-' + line.voice : '') + (line.solo ? ' is-solo-line' : '');
    el.speaker.textContent = line.speaker || '';
    el.text.textContent = line.speaker && line.voice !== 'system' ? '“' + line.text + '”' : line.text;
    el.line.classList.remove('appear'); void el.line.offsetWidth; el.line.classList.add('appear');
    // 대사를 먼저 그린 뒤 음성 재생 (음원 문제와 상관없이 대사는 항상 표시)
    if (line.audio && window.Voice) window.Voice.play(line.audio);
  }

  /** 줄들을 하나씩 보여주고 끝나면 done() */
  function playLines(lines, done) {
    var list = (lines || []).filter(function (l) { return matches(l.when); });
    state.mode = 'story';
    state.story = { lines: list, index: 0, done: done };
    el.history.innerHTML = '';
    el.extra.innerHTML = '';
    renderTable();
    if (!list.length) { finishStory(); return; }
    showLine(list[0]);
    renderStoryButton();
  }

  function renderStoryButton() {
    el.actions.innerHTML = '';
    el.actions.appendChild(button(UI.next, 'btn-primary', advanceStory));
  }

  var SOLO_FADE_MS = 650;   // 종점 엔딩 마지막 구간: 지금 대사가 사라지는 시간 (css의 .dialogue.is-leaving과 맞춤)

  function advanceStory() {
    if (state.mode !== 'story' || !state.story || state.fading) return;
    if (window.BGM) window.BGM.start();   // 처음 '다음'에서 배경음악 시작 (이미 재생 중이면 그대로 이어짐)
    var st = state.story;
    var next = st.lines[st.index + 1];
    // 마지막 대사 구간에 들어갈 때·그 안에서 넘길 때·마지막 대사를 넘길 때는
    // 지금 대사를 먼저 부드럽게 지운 뒤 다음 장면을 띄움 (화면이 툭 바뀌지 않게)
    var smooth = el.app.classList.contains('is-solo') || (next && next.solo);
    if (smooth && !(reduceMotion && reduceMotion.matches)) {
      state.fading = true;
      el.dialogue.classList.add('is-leaving');
      setTimeout(function () {
        state.fading = false;
        el.dialogue.classList.remove('is-leaving');
        stepStory();
      }, SOLO_FADE_MS);
      return;
    }
    stepStory();
  }

  function stepStory() {
    var st = state.story;
    if (!st) return;
    st.index += 1;
    if (st.index < st.lines.length) {
      showLine(st.lines[st.index]);
      // 마지막 대사 구간: '다음' 버튼도 대사를 따라 조금 늦게 나타남
      if (st.lines[st.index].solo) { el.actions.classList.remove('appear'); void el.actions.offsetWidth; el.actions.classList.add('appear'); }
      return;
    }
    finishStory();
  }

  function finishStory() {
    if (window.Voice) window.Voice.stop();
    var done = state.story && state.story.done;
    state.story = null;
    el.actions.innerHTML = '';
    el.actions.classList.remove('appear');
    if (done) done();
  }

  /* ------------------------------------------------------------ 흐름 */

  function showTitle() {
    state.mode = 'title';
    state.round = null; state.roundNo = 0;
    setMood('night'); setStation('title');
    clearDialogue();
    el.line.className = 'dlg-line is-title';
    el.speaker.textContent = S.subtitle;
    el.text.textContent = S.title;
    el.actions.appendChild(button(UI.start, 'btn-primary', startGame));
    renderTable();
  }

  function startGame() {
    el.app.classList.remove('is-solo', 'is-finale');      // 종점 엔딩 연출 되돌리기
    if (window.BGM && window.BGM.setLevel) window.BGM.setLevel(1);
    state.r1 = null; state.r2 = null;
    state.round = null; state.roundNo = 0;
    clearDialogue();
    setStation('intro');
    playLines(S.intro, startRound1);
  }

  function startRound(no) {
    var cfg = no === 1 ? S.round1 : S.round2;
    state.roundNo = no;
    state.round = null;
    setStation(no === 1 ? 'round1' : 'round2');
    playLines(cfg.intro, function () {
      // 판마다 새로 섞고, 손패·공개 카드·더미·교체 횟수를 새로 설정
      state.round = new window.Round({ target: cfg.target, maxTurns: cfg.maxTurns });
      state.selected = []; state.discardId = null;
      enterPlay();
      if (no === 1 && !state.rulesSeen) openGuide();   // 첫 판 처음에는 짧은 시작 안내
    });
  }

  function startRound1() { startRound(1); }

  function enterPlay() {
    state.mode = 'play';
    var cfg = state.roundNo === 1 ? S.round1 : S.round2;
    clearDialogue();
    el.line.className = 'dlg-line is-narration voice-system';
    el.speaker.textContent = cfg.name;
    el.text.textContent = cfg.goal;
    renderTable();
  }

  function endRound1(result) {
    state.r1 = result; // 'run' | 'set' | 'fail'
    renderTable();
    if (result === 'fail') setStation('between');
    var lines = S.round1.results[result].concat(S.round1.toNext);
    playLines(lines, function () { startRound(2); });
  }

  function endRound2(count) {
    state.r2 = count;
    renderTable();
    var lines = (count === 2 ? S.round2.secondMeld : []).concat(S.round2.arrival[count]);
    playLines(lines, function () {
      setStation('eunha');
      playLines(S.final.lines, showFinalChoice);
    });
  }

  /* ------------------------------------------------------------ 단서 기록 (여러 번 플레이해서 모으기) */

  var CLUE_KEY = 'last-train.found-clues.v1';   // 브라우저(localStorage)에 저장하는 이름

  /** 지금까지 찾은 단서 { id: true }. 저장소를 쓸 수 없으면 빈 기록으로 진행 */
  function loadFoundClues() {
    try { return JSON.parse(window.localStorage.getItem(CLUE_KEY)) || {}; } catch (e) { return {}; }
  }

  /** 이번 판에서 찾은 단서를 기록에 더하고, 더해진 전체 기록을 돌려줌 */
  function recordClues() {
    var found = loadFoundClues();
    S.clues.forEach(function (c) { if (matches(c.when)) found[c.id] = true; });
    try { window.localStorage.setItem(CLUE_KEY, JSON.stringify(found)); } catch (e) { /* 저장 실패해도 진행 */ }
    return found;
  }

  function allCluesFound(found) {
    return S.clues.every(function (c) { return found[c.id]; });
  }

  function showFinalChoice() {
    state.mode = 'choice';
    renderTable();
    recordClues();
    renderClues();
    el.actions.innerHTML = '';
    S.final.choices.forEach(function (c) {
      el.actions.appendChild(button(c.label, 'btn-choice', function () { chooseEnding(c.id); }));
    });
  }

  function renderClues() {
    var box = document.createElement('div');
    box.className = 'clues';
    var found = loadFoundClues();
    var total = S.clues.length;
    var count = S.clues.filter(function (c) { return found[c.id]; }).length;
    var h = document.createElement('div');
    h.className = 'clues-title';
    h.innerHTML = '<span></span><span class="clues-count"></span>';
    h.firstChild.textContent = UI.cluesTitle;
    h.lastChild.textContent = UI.clueCount + ' ' + count + ' / ' + total;
    box.appendChild(h);
    S.clues.forEach(function (c) {
      // 이번 판에서 찾음 / 이전 플레이에서 찾음 / 아직 못 찾음(열리는 방법 안내)
      var now = matches(c.when);
      var kind = now ? 'is-got' : (found[c.id] ? 'is-past' : 'is-missed');
      var item = document.createElement('div');
      item.className = 'clue ' + kind;
      item.innerHTML = '<b></b><span></span>';
      item.querySelector('b').textContent = kind === 'is-missed' ? UI.clueMissing : c.title;
      item.querySelector('span').textContent = kind === 'is-missed' ? c.hint : c.text;
      if (kind === 'is-past') {
        var tag = document.createElement('em');
        tag.className = 'clue-tag';
        tag.textContent = UI.cluePastTag;
        item.querySelector('b').appendChild(tag);
      }
      box.appendChild(item);
    });
    el.extra.innerHTML = '';
    el.extra.appendChild(box);
  }

  function chooseEnding(id) {
    var ending = S.endings[id];
    el.extra.innerHTML = '';
    if (id === 'terminal') setStation('passed');
    playLines(ending.lines, function () {
      state.mode = 'ending';
      renderTable();
      if (ending.finale) el.app.classList.add('is-finale');   // 화면을 천천히 어둡게 하며 제목 표시
      else pushHistory();
      el.line.className = 'dlg-line is-title';
      el.speaker.textContent = UI.endingLabel;
      el.text.textContent = ending.title;
      var found = recordClues();
      renderClues();
      // 단서 네 개를 모두 모았으면 보상 문장을 단서 목록 위에 덧붙임
      if (allCluesFound(found) && S.cluesComplete) {
        var bonus = document.createElement('div');
        bonus.className = 'ending-bonus';
        bonus.innerHTML = '<b></b><p></p>';
        bonus.firstChild.textContent = S.cluesComplete.title;
        bonus.lastChild.textContent = S.cluesComplete.text;
        el.extra.insertBefore(bonus, el.extra.firstChild);
      }
      if (ending.epilogue) {
        var ep = document.createElement('p');
        ep.className = 'ending-epilogue';
        ep.textContent = ending.epilogue;
        el.extra.insertBefore(ep, el.extra.firstChild);
      }
      el.actions.innerHTML = '';
      el.actions.appendChild(button(UI.restart, 'btn-primary', startGame));
    });
  }

  /* ------------------------------------------------------------ 카드 조작 */

  /** 카드 입력을 받을 수 있는 상태인지 (이야기 진행 중·모션 중에는 받지 않음) */
  function canAct() {
    return state.mode === 'play' && !!state.round && !state.busy;
  }

  function act(fn) {
    if (!canAct()) return;
    try { fn(state.round); } catch (e) { el.actionMsg.textContent = e.message; return; }
    renderTable();
  }

  function onRefresh() {
    act(function (r) { r.refreshOpen(); });
  }

  /** 가져오기: 규칙 처리 → 다시 그리기 → 출발 위치에서 손패 자리로 이동 모션 */
  function drawCard(take, fromNode) {
    if (!canAct() || state.round.phase !== 'draw') return;
    var from = fromNode ? fromNode.getBoundingClientRect() : null;
    var card;
    try { card = take(state.round); } catch (e) { el.actionMsg.textContent = e.message; return; }
    state.selected = [];
    state.discardId = null;
    // 카드가 손패에 도착할 때까지는 다음 단계(조합 선택/버리기)를 보여주지 않음
    state.busy = true;
    renderTable();
    if (!animateDraw(card.id, from)) arrive();
  }

  /** 가져온 카드가 손패에 도착: 잠금을 풀고 다음 단계를 보여줌 */
  function arrive() {
    state.busy = false;
    el.table.classList.remove('is-moving');
    renderTable();
  }

  function onDrawOpen(i) {
    drawCard(function (r) { return r.drawOpen(i); }, el.open.children[i]);
  }

  function onDrawStock() {
    drawCard(function (r) { return r.drawStock(); }, el.stock.firstChild);
  }

  /* ------------------------------------------------------------ 카드 모션 */

  var MOVE_MS = 320;   // 가져온 카드가 손패로 가는 시간
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  /** 모션을 시작하면 true (끝나면 arrive 호출), 모션을 할 수 없으면 false */
  function animateDraw(cardId, from) {
    var target = el.hand.querySelector('[data-id="' + cardId + '"]');
    if (!target || !from || !target.animate || (reduceMotion && reduceMotion.matches)) return false;
    var to = target.getBoundingClientRect();
    var dx = from.left - to.left, dy = from.top - to.top;
    if (!dx && !dy) return false;
    el.table.classList.add('is-moving');
    target.classList.add('is-flying');
    var finished = false;
    function done() {
      if (finished) return;
      finished = true;
      target.classList.remove('is-flying');
      arrive();
    }
    var anim = target.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.04)', boxShadow: '0 14px 24px rgba(0,0,0,.55)' },
      { transform: 'translate(0,0) scale(1)', boxShadow: '0 2px 6px rgba(0,0,0,.45)' }
    ], { duration: MOVE_MS, easing: 'cubic-bezier(.2,.8,.25,1)' });
    anim.onfinish = done;
    anim.oncancel = done;
    setTimeout(done, MOVE_MS + 250); // 탭이 백그라운드여도 잠금이 풀리도록
    return true;
  }

  function onHandClick(id) {
    var r = state.round;
    if (!canAct()) return;
    if (r.phase === 'meld') {
      var i = state.selected.indexOf(id);
      if (i !== -1) state.selected.splice(i, 1);      // 다시 누르면 해제
      else if (state.selected.length < 3) state.selected.push(id);
    } else if (r.phase === 'discard') {
      state.discardId = state.discardId === id ? null : id;
    }
    renderTable();
  }

  function onSubmitMeld() {
    var r = state.round;
    if (!canAct() || r.phase !== 'meld') return;
    var res;
    try { res = r.meld(state.selected.slice()); } catch (e) { el.actionMsg.textContent = e.message; return; }
    state.selected = [];
    if (state.roundNo === 1) { endRound1(res.type); return; }
    if (res.done) { endRound2(res.count); return; }
    // 둘째 판 첫 조합: 안내방송 장면 → 버리기 단계로 이어서
    playLines(S.round2.firstMeld, enterPlay);
  }

  function onSkipMeld() {
    act(function (r) { r.skipMeld(); state.selected = []; });
  }

  function onDiscard() {
    var r = state.round;
    if (!canAct() || r.phase !== 'discard' || !state.discardId) return;
    r.discard(state.discardId);
    state.discardId = null;
    if (r.isDone()) {
      if (state.roundNo === 1) endRound1('fail');
      else endRound2(r.melds.length);
      return;
    }
    renderTable();
  }

  /* ------------------------------------------------------------ 카드 그리기 */

  function cardEl(card, opts) {
    opts = opts || {};
    var b = document.createElement(opts.onClick ? 'button' : 'div');
    if (opts.onClick) { b.type = 'button'; b.addEventListener('click', opts.onClick); }
    if (!card) { b.className = 'card is-empty'; return b; }
    if (opts.back) {
      b.className = 'card is-back';
      b.setAttribute('aria-label', UI.stock);
    } else {
      var suit = window.Cards.suitInfo(card.suit);
      var rank = window.Cards.rankLabel(card.rank);
      b.className = 'card suit-' + suit.color;
      b.setAttribute('data-id', card.id);   // 앞면 카드만 (더미 맨 위 카드는 노출하지 않음)
      b.setAttribute('aria-label', suit.name + ' ' + rank);
      b.innerHTML = window.Cards.faceHTML(card);
    }
    (opts.classes || []).forEach(function (c) { b.classList.add(c); });
    if (opts.onClick && !opts.disabled) b.classList.add('is-clickable');
    if (opts.disabled && opts.onClick) b.disabled = true;
    return b;
  }

  function setZone(node, active, playing) {
    node.classList.toggle('is-active', active);
    node.classList.toggle('is-idle', !!playing && !active);
  }

  function renderTable() {
    var r = state.round;
    var playing = state.mode === 'play' && r && !r.isDone();
    // 카드가 날아가는 중에는 'moving': 아무 영역도 강조하지 않고 입력도 받지 않음
    var phase = !r ? null : state.busy ? 'moving' : r.phase;
    var cfg = state.roundNo === 1 ? S.round1 : state.roundNo === 2 ? S.round2 : null;

    el.table.classList.toggle('is-locked', !playing);
    el.table.classList.toggle('is-intro', !r);   // 첫 카드 판 전에는 빈 영역 라벨 숨김
    el.table.setAttribute('data-phase', playing ? phase : 'none');

    // 단계별 강조: 가져오기 → 공개 카드·더미 / 조합·버리기 → 손패
    var drawOn = !!(playing && phase === 'draw');
    var handOn = !!(playing && (phase === 'meld' || phase === 'discard'));
    var dimIdle = playing && phase !== 'moving';
    setZone(el.zoneOpen, drawOn, dimIdle);
    setZone(el.zoneStock, drawOn, dimIdle);
    setZone(el.handWrap, handOn, dimIdle);
    el.roundName.textContent = cfg ? cfg.name : '';

    // 상태 표시
    el.turns.textContent = r ? r.turnsLeft() + ' / ' + r.maxTurns : '—';
    el.meldCount.textContent = r ? r.melds.length + ' / ' + r.target : '—';

    // 안내
    var prompt = !r ? '' : !playing ? (state.mode === 'story' ? UI.prompts.story : UI.prompts.done) : UI.prompts[phase];
    el.prompt.textContent = prompt;
    el.actionMsg.textContent = '';

    // 공개 카드
    el.open.innerHTML = '';
    if (r) {
      r.open.forEach(function (c, i) {
        el.open.appendChild(cardEl(c, {
          onClick: function () { onDrawOpen(i); },
          disabled: !(playing && phase === 'draw' && c)
        }));
      });
    }
    el.btnRefresh.hidden = !r;
    el.btnRefresh.disabled = !(playing && phase === 'draw' && r.canRefresh());
    el.btnRefresh.textContent = UI.refresh;
    el.refreshNote.hidden = !r;
    el.refreshNote.textContent = r && r.refreshUsed ? UI.refreshUsed : UI.refreshNote;
    el.refreshNote.classList.toggle('is-used', !!(r && r.refreshUsed));

    // 더미
    el.stock.innerHTML = '';
    if (r) {
      var stockCard = cardEl(r.stock.length ? r.stock[0] : null, {
        back: r.stock.length > 0,
        onClick: onDrawStock,
        disabled: !(playing && phase === 'draw' && r.stock.length)
      });
      var cnt = document.createElement('span');
      cnt.className = 'count';
      cnt.textContent = r.stock.length;
      stockCard.appendChild(cnt);
      el.stock.appendChild(stockCard);
    }

    // 버린 카드 (다시 가져올 수 없음)
    el.discard.innerHTML = '';
    if (r) {
      var top = r.discardPile[r.discardPile.length - 1] || null;
      var d = cardEl(top, { classes: ['is-dead'] });
      if (r.discardPile.length) {
        var dc = document.createElement('span');
        dc.className = 'count';
        dc.textContent = r.discardPile.length;
        d.appendChild(dc);
      }
      el.discard.appendChild(d);
    }

    // 낸 조합
    el.melds.innerHTML = '';
    if (r) {
      r.melds.forEach(function (m) {
        var g = document.createElement('div');
        g.className = 'meld meld-' + m.type;
        m.cards.slice().sort(function (a, b) { return a.rank - b.rank; }).forEach(function (c) {
          g.appendChild(cardEl(c, { classes: ['is-mini'] }));
        });
        var lb = document.createElement('div');
        lb.className = 'meld-label';
        lb.textContent = state.roundNo === 1 ? UI.meldLabels[1][m.type] : UI.meldTypeNames[m.type];
        g.appendChild(lb);
        el.melds.appendChild(g);
      });
    }

    // 손패 (가져온 순서대로, 방금 가져온 카드 표시)
    el.hand.innerHTML = '';
    if (r) {
      var handActive = playing && (phase === 'meld' || phase === 'discard');
      r.hand.forEach(function (c) {
        var classes = [];
        if (c.id === r.lastDrawnId) classes.push('is-fresh');
        if (phase === 'meld' && state.selected.indexOf(c.id) !== -1) classes.push('is-selected');
        if (phase === 'discard' && state.discardId === c.id) classes.push('is-discarding');
        el.hand.appendChild(cardEl(c, {
          classes: classes,
          onClick: function () { onHandClick(c.id); },
          disabled: !handActive
        }));
      });
    }

    // 버튼
    var inMeld = playing && phase === 'meld';
    var inDiscard = playing && phase === 'discard';
    el.btnMeld.hidden = !inMeld;
    el.btnSkip.hidden = !inMeld;
    el.btnDiscard.hidden = !inDiscard;

    if (inMeld) {
      var type = state.selected.length === 3 ? r.classify(state.selected) : null;
      el.btnMeld.disabled = !type;
      el.btnMeld.textContent = type ? ((UI.meldLabels[state.roundNo] || {})[type] || UI.meldButton) : UI.meldButton + ' (' + state.selected.length + '/3)';
      if (state.selected.length === 3 && !type) el.actionMsg.textContent = UI.meldInvalid;
    }
    el.btnSkip.textContent = UI.skipMeld;
    el.btnDiscard.textContent = UI.discardButton;
    el.btnDiscard.disabled = !(inDiscard && state.discardId);
  }

  /* ------------------------------------------------------------ 규칙 창 */

  function openRules() {
    el.rulesTitle.textContent = UI.rulesTitle;
    el.guideBody.hidden = true;
    el.rulesList.hidden = false;
    el.btnRulesOk.textContent = UI.rulesOk;
    el.rulesList.innerHTML = S.rules.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    el.rulesModal.hidden = false;
    el.btnRulesOk.focus();
  }

  // 첫 판 시작 안내: 짧은 설명 + 실제 카드 모양의 조합 예시
  function exampleCards(ids) {
    return ids.map(function (id) {
      var c = window.Cards.makeCard(id[0], Number(id.slice(1)));
      return '<span class="card suit-' + window.Cards.suitInfo(c.suit).color + '">' + window.Cards.faceHTML(c) + '</span>';
    }).join('');
  }

  function openGuide() {
    var G = S.guide;
    el.rulesTitle.textContent = G.title;
    el.rulesList.hidden = true;
    el.guideBody.hidden = false;
    el.guideBody.innerHTML =
      '<p class="guide-lead">' + G.lead + '</p>' +
      G.examples.map(function (ex) {
        return '<div class="guide-example"><div class="guide-cards">' + exampleCards(ex.cards) + '</div>' +
          '<div class="guide-text">' + ex.text + ' <span class="guide-arrow">→</span> <b>' + ex.result + '</b></div></div>';
      }).join('') +
      '<p class="guide-note">' + G.note + '</p>' +
      '<p class="guide-more">' + G.more + '</p>';
    el.btnRulesOk.textContent = G.ok;
    el.rulesModal.hidden = false;
    el.btnRulesOk.focus();
  }

  function closeRules() {
    el.rulesModal.hidden = true;
    state.rulesSeen = true;
  }

  /* ------------------------------------------------------------ 시작 */

  $('lbl-open').textContent = UI.open;
  $('lbl-stock').textContent = UI.stock;
  $('lbl-discard').textContent = UI.discardPile + ' · ' + UI.discardNote;
  $('lbl-melds').textContent = UI.melds;
  $('lbl-hand').textContent = UI.hand;
  $('rules-title').textContent = UI.rulesTitle;
  el.btnRules.textContent = UI.rulesButton;
  el.btnRulesOk.textContent = UI.rulesOk;

  el.btnRefresh.addEventListener('click', onRefresh);
  el.btnMeld.addEventListener('click', onSubmitMeld);
  el.btnSkip.addEventListener('click', onSkipMeld);
  el.btnDiscard.addEventListener('click', onDiscard);
  el.btnRules.addEventListener('click', openRules);
  el.btnRulesOk.addEventListener('click', closeRules);
  el.line.addEventListener('click', advanceStory);
  document.addEventListener('keydown', function (e) {
    if (!el.rulesModal.hidden) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); closeRules(); } return; }
    // 버튼에 포커스가 있으면 브라우저가 그 버튼을 눌러주므로 중복 진행하지 않음
    if (state.mode === 'story' && (e.key === ' ' || e.key === 'Enter') && !(e.target && e.target.tagName === 'BUTTON')) {
      e.preventDefault();
      advanceStory();
    }
  });

  // 테스트·디버깅용 (콘솔에서 상태 확인)
  window.LastTrain = { state: state, render: renderTable };

  showTitle();
})();
