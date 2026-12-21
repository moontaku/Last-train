/* =====================================================================
   대사 음성
   - story.js의 한 줄에 audio: '경로'가 있으면, 그 줄이 화면에 뜨는 순간 한 번 재생합니다.
   - 재생하는 동안 BGM을 낮추고(BGM.duck), 음성이 끝나거나 다음 줄로 넘어가면 되돌립니다.
   - 음원을 불러오지 못하거나 재생이 막혀도 아무 일도 일어나지 않은 것처럼 지나갑니다
     (대사 표시와 게임 진행은 이 파일과 상관없이 계속됨).
   - 경로는 프로젝트 기준 상대 경로라 index.html을 바로 열어도(file://) 재생됩니다.
   ===================================================================== */
(function () {
  'use strict';

  var VOLUME = 1.0;     // 목소리 음량 (0~1)
  var current = null;   // 지금 재생 중인 음성

  function restoreBgm() { if (window.BGM && window.BGM.unduck) window.BGM.unduck(); }

  // 지금 음성을 멈추고 BGM 음량을 되돌림 (다음 줄로 넘어갈 때)
  function stop() {
    var a = current;
    current = null;
    if (a) {
      a.onended = a.onerror = null;
      try { a.pause(); } catch (e) { /* 무시 */ }
      a.removeAttribute('src');
    }
    restoreBgm();
  }

  function play(src) {
    stop();
    if (!src) return;
    var a;
    // 파일 이름의 빈칸·괄호 등이 있어도 열리도록 경로를 주소 형식으로 바꿈
    try { a = new Audio(encodeURI(src)); } catch (e) { return; }
    current = a;
    a.volume = VOLUME;
    var finish = function () { if (current === a) { current = null; restoreBgm(); } };
    a.onended = finish;
    a.onerror = finish;                       // 불러오지 못하면 BGM만 되돌리고 끝
    if (window.BGM && window.BGM.duck) window.BGM.duck();
    try {
      var p = a.play();
      if (p && p.catch) p.catch(finish);      // 재생이 막혀도 게임은 그대로
    } catch (e) { finish(); }
  }

  window.Voice = {
    play: play,
    stop: stop,
    isPlaying: function () { return !!current && !current.paused; }
  };
})();
