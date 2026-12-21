/* =====================================================================
   배경음악
   - 처음 '다음'을 누를 때 한 번만 재생을 시작하고, 그 뒤로는 곡을 처음으로 되돌리지 않습니다
     (대사·카드 판 전환, '처음부터'를 눌러도 이어서 반복).
   - 반복: Web Audio로 곡을 한 번 풀어 두고 샘플 단위로 이어 붙여 반복합니다.
     (<audio loop>는 Chrome에서 반복될 때마다 7~13ms 정도 소리가 끊겨 '틱' 소리가 남)
   - 파일 경로는 모두 프로젝트 기준 상대 경로입니다.
       · 서버로 열 때:      assets/audio/곡.wav 를 바로 읽음
       · index.html을 바로 열 때(file://): 브라우저가 파일 읽기를 막으므로
                            같은 내용의 assets/audio/곡.wav.js 를 <script>로 불러옴
                            (곡을 바꾸면 tools/bgm_to_js.py 로 다시 만드세요)
   - Web Audio를 쓸 수 없으면 index.html의 <audio id="bgm" loop>로 재생합니다.
   ===================================================================== */
(function () {
  'use strict';

  var SRC = 'assets/audio/last-train-bgm-train-v2.wav';
  var VOLUME = 0.55;          // 최종 음량 (0~1)
  var FADE_IN_SEC = 1.5;      // 처음 시작할 때만 부드럽게 커짐
  var DUCK_LEVEL = 0.3;       // 목소리가 나오는 동안 BGM 음량 (원래 음량에 곱함)
  var DUCK_DOWN_SEC = 0.25;   // 낮출 때 걸리는 시간
  var DUCK_UP_SEC = 0.6;      // 되돌릴 때 걸리는 시간

  var AC = window.AudioContext || window.webkitAudioContext;
  var buffer = null;          // 풀어 둔 곡
  var loadFailed = !AC;
  var started = false;
  var ctx = null, gain = null, source = null, startedAt = 0;
  var waiting = false;        // 클릭했는데 곡을 아직 풀고 있는 중
  var mode = 'idle';          // idle | webaudio | element

  /* ---------- 곡 불러오기 (페이지를 열 때 미리) ---------- */
  function fileName() { return SRC.split('/').pop(); }

  function base64ToArrayBuffer(b64) {
    var bin = atob(b64), n = bin.length, bytes = new Uint8Array(n);
    for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function loadViaScript() {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = SRC + '.js';
      s.onload = function () {
        var data = window.LAST_TRAIN_BGM_DATA && window.LAST_TRAIN_BGM_DATA[fileName()];
        if (!data) { reject(new Error('bgm data missing')); return; }
        var ab = base64ToArrayBuffer(data);
        delete window.LAST_TRAIN_BGM_DATA[fileName()];   // 큰 문자열은 바로 놓아줌
        resolve(ab);
      };
      s.onerror = function () { reject(new Error('bgm data script failed')); };
      document.head.appendChild(s);
    });
  }

  function loadBytes() {
    if (location.protocol === 'file:' || !window.fetch) return loadViaScript();
    return fetch(SRC).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).catch(loadViaScript);
  }

  function decode(ab) {
    // 클릭 전에는 소리를 낼 수 없으므로, 소리 없는 오프라인 컨텍스트로 미리 풀어 둠
    var Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var dec = new Off(2, 1, 44100);
    return new Promise(function (resolve, reject) {
      var p = dec.decodeAudioData(ab, resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
  }

  if (AC) {
    loadBytes().then(decode).then(function (b) {
      buffer = b;
      if (waiting) playBuffer();
    }).catch(function () {
      loadFailed = true;
      if (waiting) playElement();
    });
  }

  /* ---------- 재생 ---------- */
  function playBuffer() {
    waiting = false;
    mode = 'webaudio';
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;                    // 샘플 단위로 끊김 없이 반복
    source.connect(gain);
    var t = ctx.currentTime + 0.05;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(base(), t + FADE_IN_SEC);
    source.start(t);
    startedAt = t;
  }

  function playElement() {
    waiting = false;
    var a = document.getElementById('bgm');
    if (!a) return;
    mode = 'element';
    a.loop = true;
    a.volume = VOLUME;
    var p = a.play();
    if (p && p.catch) p.catch(function () { started = false; mode = 'idle'; });
  }

  // 사용자 클릭(또는 키 입력) 안에서 불러야 브라우저가 소리를 허용합니다.
  function start() {
    if (started) {
      // 이미 시작한 곡은 처음으로 되돌리지 않음. 멈춰 있으면 그 자리에서 이어서
      if (ctx && ctx.state === 'suspended') ctx.resume();
      if (mode === 'element') { var a = document.getElementById('bgm'); if (a && a.paused) a.play(); }
      return;
    }
    started = true;
    if (loadFailed) { playElement(); return; }
    ctx = new AC();
    gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    if (ctx.state === 'suspended') ctx.resume();
    if (buffer) playBuffer(); else waiting = true;   // 아직 푸는 중이면 끝나는 대로 시작
  }

  /* ---------- 목소리가 나오는 동안 BGM 낮추기 ---------- */
  var ducked = false;
  var level = 1;              // 장면에 따라 바꾸는 기본 음량 배율 (1 = 원래 음량)
  var LEVEL_SEC = 1.5;        // 기본 음량을 바꿀 때 걸리는 시간
  function base() { return VOLUME * level; }

  function rampTo(level, sec) {
    if (mode === 'webaudio' && gain) {
      var now = ctx.currentTime, p = gain.gain;
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);               // 처음 커지는 중이었어도 지금 값에서 이어서
      p.linearRampToValueAtTime(level, now + sec);
    } else if (mode === 'element') {
      var a = document.getElementById('bgm');
      if (a) a.volume = level;
    }
  }

  function duck() {
    if (ducked) return;
    ducked = true;
    rampTo(base() * DUCK_LEVEL, DUCK_DOWN_SEC);
  }

  function unduck() {
    if (!ducked) return;
    ducked = false;
    rampTo(base(), DUCK_UP_SEC);
  }

  // 장면 분위기에 맞춰 기본 음량을 살짝 바꿈 (1 = 원래). 목소리 재생 중이면 끝난 뒤 이 음량으로 돌아감
  function setLevel(k) {
    level = k;
    if (started && !ducked) rampTo(base(), LEVEL_SEC);
  }

  // 확인용: 지금 곡의 몇 초 지점인지
  function position() {
    if (mode === 'webaudio' && buffer) return Math.max(0, ctx.currentTime - startedAt) % buffer.duration;
    var a = document.getElementById('bgm');
    return mode === 'element' && a ? a.currentTime : 0;
  }

  window.BGM = {
    start: start,
    duck: duck,       // 목소리 시작할 때
    unduck: unduck,   // 목소리가 끝나거나 다음 줄로 넘어갈 때
    setLevel: setLevel,
    status: function () {
      return { mode: mode, started: started, ready: !!buffer, contextState: ctx ? ctx.state : null,
               position: position(), duration: buffer ? buffer.duration : null };
    },
    _output: function () { return gain; }   // 확인용 (반복 이음새 측정)
  };
})();
