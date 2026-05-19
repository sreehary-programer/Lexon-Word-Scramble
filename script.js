/**
 * LEXON — Word Scramble & Typing Speed Test
 * Fully modular, production-grade Vanilla JS
 */

'use strict';

/* ============================================================
   1. WORD BANK
   ============================================================ */
const WORD_BANK = {
  easy: [
    'cat','dog','sun','map','cup','hat','run','big','sit','fly',
    'net','box','art','bus','car','day','ear','fan','gap','hot',
    'ice','joy','key','lip','mud','nap','oak','pen','red','sea',
    'tap','use','van','war','yam','zip','ace','bat','cob','dig',
    'elf','fog','gum','hop','ink','jar','kit','log','men','nod',
    'oar','pop','rag','sip','tin','urn','vow','web','yak','zoo'
  ],
  medium: [
    'planet','rocket','bridge','frozen','cactus','orange','jungle','magnet','silver','winter',
    'puzzle','market','garden','turtle','castle','falcon','sunset','dragon','wizard','mirror',
    'timber','pirate','saturn','helmet','button','coffee','marble','pencil','bottle','candle',
    'donkey','falcon','goblin','hunter','insect','jigsaw','kitten','lantern','muscle','napkin',
    'oyster','parrot','quartz','rabbit','salmon','tangle','urchin','velvet','walnut','yellow',
    'anchor','blaze','chorus','damage','empire','fender','gravel','harbor','impact','jockey',
    'kennel','locket','muffin','needle','osprey','pillar','quiver','radius','socket','trophy'
  ],
  hard: [
    'algorithm','architect','blueprint','chocolate','chemistry','dimension','elephant','frequency',
    'geography','happiness','illusion','jalapeño','knowledge','labyrinth','machinery','narrative',
    'obsidian','paragraph','quicksand','rebellion','sculpture','telescope','umbrella','vancouver',
    'waterfall','xenolith','yesterday','zeppelin','adrenaline','bandwidth','challenge','dashboard',
    'eloquence','framework','guarantee','hurricane','influence','judgement','kidnapper','latitude',
    'mechanism','nocturnal','orchestra','perception','quarantine','remorseful','secondary','threshold',
    'universal','vibration','wolverine','xylophone','yearning','zigzagger','abundance','brilliant',
    'captivate','deception','ephemeral','frontline','glamorous','handcraft','invisible','jealousy',
    'kryptonite','longitude','moonlight','nightmare','overhaul','prejudice','quickstep','reverberate'
  ]
};

const DIFFICULTY_CONFIG = {
  easy:   { timer: 40, points: 10, wpmMultiplier: 1.0, label: 'EASY' },
  medium: { timer: 30, points: 20, wpmMultiplier: 1.5, label: 'MEDIUM' },
  hard:   { timer: 20, points: 35, wpmMultiplier: 2.0, label: 'HARD' }
};

const WORDS_PER_ROUND = 10;
const MAX_HIGH_SCORES = 7;
const HINT_PENALTY     = 5;

const GRADE_TABLE = [
  { min: 90, grade: 'S+', msg: 'LEGENDARY. You are the machine.' },
  { min: 80, grade: 'A',  msg: 'Outstanding! Pure word domination.' },
  { min: 65, grade: 'B+', msg: 'Great run. A little more focus.' },
  { min: 50, grade: 'B',  msg: 'Solid effort. Keep grinding.' },
  { min: 35, grade: 'C',  msg: 'Not bad. You can do better.' },
  { min: 0,  grade: 'D',  msg: 'Keep practising. You\'ll get there.' }
];

/* ============================================================
   2. UTILITY HELPERS
   ============================================================ */
function $(id) { return document.getElementById(id); }

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function scrambleWord(word) {
  if (word.length <= 2) return word.split('').reverse().join('');
  const letters = word.split('');
  let scrambled;
  let attempts = 0;
  do {
    scrambled = shuffle(letters).join('');
    attempts++;
  } while (scrambled === word && attempts < 20);
  return scrambled;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function addBump(el) {
  el.classList.remove('stat-bump');
  void el.offsetWidth; // reflow
  el.classList.add('stat-bump');
}

function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }

/* ============================================================
   3. SOUND ENGINE  (Web Audio API — no external files)
   ============================================================ */
const SoundEngine = (() => {
  let ctx = null;
  let enabled = true;

  function getCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    return ctx;
  }

  function beep({ freq = 440, type = 'sine', duration = 0.12, gain = 0.18, fade = true }) {
    if (!enabled) return;
    try {
      const c = getCtx();
      const osc = c.createOscillator();
      const g   = c.createGain();
      osc.connect(g);
      g.connect(c.destination);
      osc.type = type;
      osc.frequency.setValueAtTime(freq, c.currentTime);
      g.gain.setValueAtTime(gain, c.currentTime);
      if (fade) g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
      osc.start(c.currentTime);
      osc.stop(c.currentTime + duration);
    } catch {}
  }

  return {
    toggle()  { enabled = !enabled; return enabled; },
    isOn()    { return enabled; },
    correct() {
      beep({ freq: 523, type: 'triangle', duration: .1, gain: .18 });
      setTimeout(() => beep({ freq: 659, type: 'triangle', duration: .12, gain: .15 }), 80);
      setTimeout(() => beep({ freq: 784, type: 'triangle', duration: .18, gain: .12 }), 160);
    },
    wrong()   { beep({ freq: 180, type: 'sawtooth', duration: .22, gain: .15 }); },
    tick()    { beep({ freq: 900, type: 'square', duration: .05, gain: .06 }); },
    gameover(){ beep({ freq: 220, type: 'sawtooth', duration: .4, gain: .2 }); },
    submit()  { beep({ freq: 440, type: 'sine', duration: .08, gain: .1 }); }
  };
})();

/* ============================================================
   4. PARTICLE CANVAS
   ============================================================ */
const ParticleEngine = (() => {
  const canvas = $('particle-canvas');
  const ctx    = canvas.getContext('2d');
  let W, H, particles = [], raf;
  const LIGHT = document.body.dataset.theme === 'light';

  class Particle {
    constructor() { this.reset(); }
    reset() {
      this.x  = Math.random() * W;
      this.y  = Math.random() * H;
      this.vx = (Math.random() - .5) * .4;
      this.vy = (Math.random() - .5) * .4;
      this.r  = Math.random() * 1.5 + .3;
      this.a  = Math.random() * .6 + .1;
      this.hue = Math.random() > .5 ? '180,245,255' : '191,90,242';
    }
    update() {
      this.x += this.vx; this.y += this.vy;
      if (this.x < 0 || this.x > W || this.y < 0 || this.y > H) this.reset();
    }
    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.hue},${this.a})`;
      ctx.fill();
    }
  }

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function init(count = 90) {
    resize();
    particles = Array.from({ length: count }, () => new Particle());
    window.addEventListener('resize', resize);
    loop();
  }

  function loop() {
    ctx.clearRect(0, 0, W, H);
    for (const p of particles) { p.update(); p.draw(); }

    // Draw connections
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 90) {
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(0,245,255,${(1 - dist / 90) * .08})`;
          ctx.lineWidth = .5;
          ctx.stroke();
        }
      }
    }
    raf = requestAnimationFrame(loop);
  }

  return { init };
})();

/* ============================================================
   5. HIGH SCORE STORAGE
   ============================================================ */
const ScoreStore = (() => {
  const KEY = 'lexon_highscores_v2';

  function getAll() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; }
    catch { return []; }
  }

  function save(scores) {
    try { localStorage.setItem(KEY, JSON.stringify(scores)); } catch {}
  }

  function add(entry) {
    const all = getAll();
    all.push(entry);
    all.sort((a, b) => b.score - a.score);
    const trimmed = all.slice(0, MAX_HIGH_SCORES);
    save(trimmed);
    return trimmed;
  }

  function isHighScore(score) {
    const all = getAll();
    if (all.length < MAX_HIGH_SCORES) return true;
    return score > (all[all.length - 1]?.score ?? 0);
  }

  return { getAll, add, isHighScore };
})();

/* ============================================================
   6. DAILY CHALLENGE
   ============================================================ */
const DailyChallenge = (() => {
  const KEY = 'lexon_daily_v1';
  function todayKey() { return new Date().toISOString().slice(0, 10); }
  function isPlayed() {
    try { return JSON.parse(localStorage.getItem(KEY))?.date === todayKey(); }
    catch { return false; }
  }
  function markPlayed(score) {
    try { localStorage.setItem(KEY, JSON.stringify({ date: todayKey(), score })); }
    catch {}
  }
  // Deterministic daily seed word selection
  function getDailyWords(count = WORDS_PER_ROUND) {
    const all  = [...WORD_BANK.medium, ...WORD_BANK.hard];
    const seed = todayKey().replace(/-/g, '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const out  = [];
    for (let i = 0; i < count; i++) {
      out.push(all[(seed * (i + 7) * 13) % all.length]);
    }
    return out;
  }
  return { isPlayed, markPlayed, getDailyWords };
})();

/* ============================================================
   7. GAME STATE
   ============================================================ */
const GameState = {
  difficulty:   'easy',
  score:        0,
  correctCount: 0,
  wrongCount:   0,
  streak:       0,
  bestStreak:   0,
  combo:        1,
  totalChars:   0,
  correctChars: 0,
  wpmSum:       0,
  wpmCount:     0,
  wordIndex:    0,
  roundNum:     1,
  wordList:     [],
  currentWord:  '',
  scrambled:    '',
  timerSecs:    30,
  timerLeft:    30,
  timerInterval:null,
  wordStartTime:0,
  isRunning:    false,
  isDailyMode:  false,
  hintsUsed:    0,

  reset(difficulty, daily = false, dailyWords = null) {
    this.difficulty   = difficulty;
    this.score        = 0;
    this.correctCount = 0;
    this.wrongCount   = 0;
    this.streak       = 0;
    this.bestStreak   = 0;
    this.combo        = 1;
    this.totalChars   = 0;
    this.correctChars = 0;
    this.wpmSum       = 0;
    this.wpmCount     = 0;
    this.wordIndex    = 0;
    this.roundNum     = 1;
    this.isRunning    = true;
    this.isDailyMode  = daily;
    this.hintsUsed    = 0;
    this.timerSecs    = DIFFICULTY_CONFIG[difficulty].timer;
    this.timerLeft    = this.timerSecs;

    const pool = dailyWords || shuffle(WORD_BANK[difficulty]);
    this.wordList = pool.slice(0, WORDS_PER_ROUND);
  },

  get avgWpm() {
    return this.wpmCount > 0 ? Math.round(this.wpmSum / this.wpmCount) : 0;
  },
  get accuracy() {
    const total = this.correctCount + this.wrongCount;
    return total === 0 ? 100 : Math.round((this.correctCount / total) * 100);
  }
};

/* ============================================================
   8. UI CONTROLLER
   ============================================================ */
const UI = {
  updateStats() {
    $('statScore').textContent    = GameState.score;
    $('statWpm').textContent      = GameState.avgWpm;
    $('statAccuracy').textContent = GameState.accuracy + '%';
    $('statStreak').textContent   = GameState.streak;
    $('statBestStreak').textContent = 'BEST: ' + GameState.bestStreak;
    $('statCombo').textContent    = '×' + GameState.combo;
  },

  bumpStat(id) { addBump($(id)); },

  setScramble(word, scrambled) {
    $('scrambleWord').textContent = scrambled.toUpperCase();
    // Letter tiles
    const tiles = $('letterTiles');
    tiles.innerHTML = '';
    scrambled.toUpperCase().split('').forEach((ch, i) => {
      const div = document.createElement('div');
      div.className = 'letter-tile';
      div.textContent = ch;
      div.style.animationDelay = `${i * 0.04}s`;
      tiles.appendChild(div);
    });
  },

  setRound() {
    $('roundLabel').textContent = `ROUND ${GameState.roundNum}`;
    $('wordCount').textContent  = `WORD ${GameState.wordIndex + 1}/${WORDS_PER_ROUND}`;
  },

  setTimer(left, total) {
    const pct    = left / total;
    const circ   = 326.73;
    $('timerNum').textContent       = left;
    $('ringProgress').style.strokeDashoffset = circ * (1 - pct);
    $('timerBar').style.width       = (pct * 100) + '%';

    // Color transitions
    let color;
    if (pct > .5)       color = 'var(--neon-cyan)';
    else if (pct > .25) color = 'var(--neon-yellow)';
    else                color = 'var(--neon-pink)';

    document.documentElement.style.setProperty('--timer-color', color);
    $('ringProgress').style.stroke = color;
    $('timerBar').style.background =
      pct > .5
        ? 'linear-gradient(90deg,var(--neon-cyan),var(--neon-purple))'
        : pct > .25
          ? 'linear-gradient(90deg,var(--neon-yellow),var(--neon-cyan))'
          : 'linear-gradient(90deg,var(--neon-pink),var(--neon-yellow))';
  },

  showFeedback(msg, type = '') {
    const el = $('feedbackMsg');
    el.textContent = msg;
    el.className   = 'feedback-msg ' + type;
  },

  clearFeedback() { $('feedbackMsg').textContent = ''; $('feedbackMsg').className = 'feedback-msg'; },

  shakeInput() {
    const w = $('inputWrap');
    w.classList.remove('shake');
    void w.offsetWidth;
    w.classList.add('shake');
    w.addEventListener('animationend', () => w.classList.remove('shake'), { once: true });
  },

  correctFlash() {
    const w = $('inputWrap');
    w.classList.add('correct-flash');
    w.addEventListener('animationend', () => w.classList.remove('correct-flash'), { once: true });
  },

  cardState(state) {
    const card = $('gameCard');
    card.classList.remove('correct-state', 'wrong-state');
    if (state) {
      card.classList.add(state + '-state');
      setTimeout(() => card.classList.remove(state + '-state'), 600);
    }
  },

  clearInput() {
    $('answerInput').value = '';
    $('answerInput').focus();
  },

  showModal(data) {
    const pct = (data.correct / (data.correct + data.wrong + 0.0001)) * 100;
    const { grade, msg } = GRADE_TABLE.find(g => pct >= g.min) || GRADE_TABLE[GRADE_TABLE.length - 1];

    $('modalTitle').textContent    = data.daily ? 'DAILY COMPLETE' : 'GAME OVER';
    $('modalGrade').textContent    = grade;
    $('modalSubtitle').textContent = msg;
    $('mScore').textContent        = data.score;
    $('mWpm').textContent          = data.wpm;
    $('mAccuracy').textContent     = data.accuracy + '%';
    $('mStreak').textContent       = data.bestStreak;
    $('mCorrect').textContent      = data.correct;
    $('mWrong').textContent        = data.wrong;

    const isNew = ScoreStore.isHighScore(data.score);
    $('newHighScoreBadge').hidden = !isNew;

    $('gameOverModal').hidden = false;
  },

  hideModal() { $('gameOverModal').hidden = true; },

  renderLeaderboard() {
    const list   = $('hsList');
    const scores = ScoreStore.getAll();
    list.innerHTML = '';
    if (scores.length === 0) {
      list.innerHTML = '<li style="font-family:var(--font-mono);color:var(--text-muted);font-size:.75rem;padding:8px 12px">No scores yet — play a game!</li>';
      return;
    }
    scores.forEach((s, i) => {
      const li = document.createElement('li');
      li.className = 'hs-item';
      li.innerHTML = `
        <span class="hs-rank">${i + 1}</span>
        <span class="hs-name">${escapeHtml(s.name || 'Anonymous')}</span>
        <span class="hs-score">${s.score}</span>
        <span class="hs-diff">${s.difficulty || ''}</span>
      `;
      list.appendChild(li);
    });
  }
};

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, ch =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
}

/* ============================================================
   9. TIMER MODULE
   ============================================================ */
const Timer = {
  _tick: null,
  _lastSec: 0,

  start() {
    this.stop();
    GameState.timerLeft  = GameState.timerSecs;
    this._lastSec = Date.now();
    UI.setTimer(GameState.timerLeft, GameState.timerSecs);

    this._tick = setInterval(() => {
      const now  = Date.now();
      const diff = (now - this._lastSec) / 1000;
      if (diff >= 1) {
        this._lastSec = now;
        GameState.timerLeft = Math.max(0, GameState.timerLeft - 1);
        UI.setTimer(GameState.timerLeft, GameState.timerSecs);

        if (GameState.timerLeft <= 5 && GameState.timerLeft > 0) SoundEngine.tick();
        if (GameState.timerLeft <= 0) {
          this.stop();
          Game.onTimerExpire();
        }
      }
    }, 250);
  },

  stop() { clearInterval(this._tick); this._tick = null; }
};

/* ============================================================
   10. CORE GAME LOGIC
   ============================================================ */
const Game = {
  /* ── Start / Restart ── */
  start(difficulty, daily = false, dailyWords = null) {
    GameState.reset(difficulty, daily, dailyWords);
    UI.hideModal();
    UI.clearFeedback();
    UI.updateStats();

    // Enable/disable difficulty buttons for daily
    document.querySelectorAll('.diff-btn').forEach(b => {
      b.disabled = daily;
      b.style.opacity = daily ? '.4' : '';
    });

    this.loadWord();
  },

  /* ── Load Next Word ── */
  loadWord() {
    if (GameState.wordIndex >= WORDS_PER_ROUND) {
      this.endGame(); return;
    }

    const word = GameState.wordList[GameState.wordIndex];
    GameState.currentWord    = word;
    GameState.scrambled      = scrambleWord(word);
    GameState.wordStartTime  = Date.now();

    UI.setScramble(word, GameState.scrambled);
    UI.setRound();
    UI.clearInput();
    UI.clearFeedback();

    Timer.start();
  },

  /* ── Submit Answer ── */
  async submit() {
    if (!GameState.isRunning) return;
    const raw    = $('answerInput').value.trim().toLowerCase();
    const answer = GameState.currentWord.toLowerCase();

    if (!raw) {
      UI.showFeedback('Type something first!', 'hint');
      return;
    }

    SoundEngine.submit();
    const elapsed  = (Date.now() - GameState.wordStartTime) / 1000;
    const wpm      = Math.round((answer.length / 5) / (elapsed / 60));

    GameState.totalChars   += raw.length;
    GameState.correctChars += answer.split('').filter((c, i) => c === raw[i]).length;

    if (raw === answer) {
      await this.onCorrect(wpm, answer);
    } else {
      await this.onWrong(answer);
    }
  },

  /* ── Correct ── */
  async onCorrect(wpm, answer) {
    Timer.stop();
    const cfg     = DIFFICULTY_CONFIG[GameState.difficulty];
    const timeBonus = Math.floor(GameState.timerLeft * 1.5);
    const earned   = (cfg.points + timeBonus) * GameState.combo;

    GameState.score        += earned;
    GameState.correctCount++;
    GameState.streak++;
    if (GameState.streak > GameState.bestStreak) GameState.bestStreak = GameState.streak;

    // Combo: every 3 streak
    if (GameState.streak % 3 === 0) GameState.combo = Math.min(GameState.combo + 1, 5);

    // WPM tracking
    GameState.wpmSum   += Math.round(wpm * cfg.wpmMultiplier);
    GameState.wpmCount++;

    SoundEngine.correct();
    UI.correctFlash();
    UI.cardState('correct');
    UI.showFeedback(`✓ CORRECT! +${earned} pts | ${Math.round(wpm * cfg.wpmMultiplier)} WPM`, 'success');
    UI.updateStats();
    UI.bumpStat('statScore');
    UI.bumpStat('statStreak');

    GameState.wordIndex++;
    await sleep(900);
    this.loadWord();
  },

  /* ── Wrong ── */
  async onWrong(answer) {
    Timer.stop();
    GameState.wrongCount++;
    GameState.streak = 0;
    GameState.combo  = Math.max(1, GameState.combo - 1);

    SoundEngine.wrong();
    UI.shakeInput();
    UI.cardState('wrong');
    UI.showFeedback(`✗ WRONG — the word was "${answer.toUpperCase()}"`, 'error');
    UI.updateStats();

    GameState.wordIndex++;
    await sleep(1200);
    this.loadWord();
  },

  /* ── Timer Expire ── */
  async onTimerExpire() {
    if (!GameState.isRunning) return;
    GameState.wrongCount++;
    GameState.streak = 0;
    GameState.combo  = Math.max(1, GameState.combo - 1);

    SoundEngine.wrong();
    UI.shakeInput();
    UI.cardState('wrong');
    UI.showFeedback(`⏱ TIME'S UP — "${GameState.currentWord.toUpperCase()}"`, 'error');
    UI.updateStats();

    GameState.wordIndex++;
    await sleep(1200);
    this.loadWord();
  },

  /* ── Skip ── */
  async skip() {
    if (!GameState.isRunning) return;
    Timer.stop();
    GameState.wrongCount++;
    GameState.streak = 0;
    GameState.combo  = Math.max(1, GameState.combo - 1);

    UI.showFeedback(`⏭ SKIPPED — "${GameState.currentWord.toUpperCase()}"`, 'error');
    UI.updateStats();

    GameState.wordIndex++;
    await sleep(900);
    this.loadWord();
  },

  /* ── Hint ── */
  hint() {
    if (!GameState.isRunning) return;
    const w     = GameState.currentWord;
    const hint  = w[0].toUpperCase() + ' _ '.repeat(w.length - 2) + w[w.length - 1].toUpperCase();
    GameState.score = Math.max(0, GameState.score - HINT_PENALTY);
    GameState.hintsUsed++;
    UI.showFeedback(`💡 HINT: ${hint}  (-${HINT_PENALTY} pts)`, 'hint');
    UI.updateStats();
  },

  /* ── End Game ── */
  endGame() {
    GameState.isRunning = false;
    Timer.stop();
    SoundEngine.gameover();

    const entry = {
      score:      GameState.score,
      name:       'Player',
      difficulty: DIFFICULTY_CONFIG[GameState.difficulty].label,
      wpm:        GameState.avgWpm,
      accuracy:   GameState.accuracy,
      date:       new Date().toLocaleDateString()
    };

    ScoreStore.add(entry);
    if (GameState.isDailyMode) DailyChallenge.markPlayed(GameState.score);
    UI.renderLeaderboard();

    UI.showModal({
      score:      GameState.score,
      wpm:        GameState.avgWpm,
      accuracy:   GameState.accuracy,
      bestStreak: GameState.bestStreak,
      correct:    GameState.correctCount,
      wrong:      GameState.wrongCount,
      daily:      GameState.isDailyMode
    });
  },

  /* ── Share ── */
  share() {
    const text = `🎮 LEXON Score: ${GameState.score} pts | ${GameState.avgWpm} WPM | ${GameState.accuracy}% accuracy | ${DIFFICULTY_CONFIG[GameState.difficulty].label} mode`;
    if (navigator.share) {
      navigator.share({ title: 'LEXON Score', text }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        UI.showFeedback('📋 Score copied to clipboard!', 'hint');
      });
    }
  }
};

/* ============================================================
   11. EVENT BINDING
   ============================================================ */
function bindEvents() {
  // Difficulty buttons
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.diff-btn').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      const diff = btn.dataset.difficulty;
      Game.start(diff);
    });
  });

  // Submit on button
  $('submitBtn').addEventListener('click', () => Game.submit());

  // Submit on Enter
  $('answerInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') Game.submit();
  });

  // Skip
  $('skipBtn').addEventListener('click', () => Game.skip());

  // Hint
  $('hintBtn').addEventListener('click', () => Game.hint());

  // Restart (in-game)
  $('restartBtn').addEventListener('click', () => {
    Timer.stop();
    const active = document.querySelector('.diff-btn.active');
    const diff   = active ? active.dataset.difficulty : 'easy';
    Game.start(diff);
  });

  // Modal restart
  $('modalRestartBtn').addEventListener('click', () => {
    const active = document.querySelector('.diff-btn.active');
    const diff   = active ? active.dataset.difficulty : 'easy';
    Game.start(diff);
  });

  // Modal share
  $('modalShareBtn').addEventListener('click', () => Game.share());

  // Theme toggle
  $('themeToggle').addEventListener('click', () => {
    const body = document.body;
    const isLight = body.dataset.theme === 'light';
    body.dataset.theme = isLight ? 'dark' : 'light';
    $('themeToggle').querySelector('.theme-icon').textContent = isLight ? '☀' : '☾';
  });

  // Sound toggle
  $('soundToggle').addEventListener('click', () => {
    const on = SoundEngine.toggle();
    $('soundToggle').querySelector('.sound-icon').textContent = on ? '♪' : '♪̶';
    $('soundToggle').style.opacity = on ? '1' : '.45';
  });

  // Daily challenge
  $('dailyChallengeBtn').addEventListener('click', () => {
    if (DailyChallenge.isPlayed()) {
      UI.showFeedback('📅 You\'ve already completed today\'s challenge!', 'hint');
      return;
    }
    const dailyWords = DailyChallenge.getDailyWords(WORDS_PER_ROUND);
    Game.start('medium', true, dailyWords);
    $('dailyBanner').style.background = 'linear-gradient(90deg,rgba(57,255,20,.12),rgba(57,255,20,.05))';
    $('dailyBanner').style.borderColor = 'rgba(57,255,20,.4)';
    $('dailyBanner').style.color       = 'var(--neon-green)';
  });

  // Keyboard shortcut: Esc to skip
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && GameState.isRunning) Game.skip();
  });

  // Close modal on overlay click
  $('gameOverModal').addEventListener('click', e => {
    if (e.target === $('gameOverModal')) {
      const active = document.querySelector('.diff-btn.active');
      const diff   = active ? active.dataset.difficulty : 'easy';
      Game.start(diff);
    }
  });
}

/* ============================================================
   12. INIT
   ============================================================ */
function init() {
  ParticleEngine.init();
  bindEvents();
  UI.renderLeaderboard();
  Game.start('easy');

  // Mark daily banner if already played
  if (DailyChallenge.isPlayed()) {
    $('dailyChallengeBtn').textContent = 'DONE ✓';
    $('dailyChallengeBtn').disabled    = true;
    $('dailyChallengeBtn').style.opacity = '.5';
  }
}

document.addEventListener('DOMContentLoaded', init);
