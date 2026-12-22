(function (NW) {
  'use strict';

  const MUTE_KEY = 'nightwatch_muted_v1';

  function loadMutedPref() {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch (_e) {
      return false;
    }
  }

  function saveMutedPref(m) {
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch (_e) {
      // Ignore storage errors.
    }
  }

  function createSoundEngine() {
    let ctx = null;
    let masterGain = null;
    let muted = loadMutedPref();
    let ambienceInit = false;
    let fireGain = null;
    let forestGain = null;
    let rainGain = null;
    let windFilter = null;
    let crackleTimer = 0;
    let cricketTimer = 2.0;

    function createNoiseBuffer(ac, seconds, mode) {
      const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        if (mode === 'brown') {
          data[i] = (lastOut + 0.04 * white) / 1.04;
          lastOut = data[i];
          data[i] *= 2.8;
        } else {
          data[i] = white;
        }
      }
      return buf;
    }

    function initAmbience(ac) {
      if (ambienceInit || !ac || !masterGain) return;
      ambienceInit = true;

      // 1. Campfire warm low rumble loop
      const fireSrc = ac.createBufferSource();
      fireSrc.buffer = createNoiseBuffer(ac, 3, 'brown');
      fireSrc.loop = true;
      const fireFilter = ac.createBiquadFilter();
      fireFilter.type = 'lowpass';
      fireFilter.frequency.value = 190;
      fireGain = ac.createGain();
      fireGain.gain.value = 0.0001;
      fireSrc.connect(fireFilter);
      fireFilter.connect(fireGain);
      fireGain.connect(masterGain);
      fireSrc.start();

      // 2. Night forest breeze loop
      const forestSrc = ac.createBufferSource();
      forestSrc.buffer = createNoiseBuffer(ac, 4, 'brown');
      forestSrc.loop = true;
      windFilter = ac.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 390;
      windFilter.Q.value = 0.9;
      forestGain = ac.createGain();
      forestGain.gain.value = 0.0001;
      forestSrc.connect(windFilter);
      windFilter.connect(forestGain);
      forestGain.connect(masterGain);
      forestSrc.start();

      // 3. Heavy rain hiss loop (fades in smoothly during stormy nights!)
      const rainSrc = ac.createBufferSource();
      rainSrc.buffer = createNoiseBuffer(ac, 2.5, 'white');
      rainSrc.loop = true;
      const rainFilter = ac.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1450;
      rainFilter.Q.value = 0.45;
      rainGain = ac.createGain();
      rainGain.gain.value = 0.0001;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(masterGain);
      rainSrc.start();
    }

    function ensureContext() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        try {
          ctx = new AudioCtx();
          masterGain = ctx.createGain();
          masterGain.gain.value = muted ? 0.0001 : 0.9;
          masterGain.connect(ctx.destination);
        } catch (_e) {
          return null;
        }
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      initAmbience(ctx);
      if (masterGain) {
        const target = muted ? 0.0001 : 0.9;
        masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
      }
      return muted ? null : ctx;
    }

    function playTone(freq, endFreq, duration, type, volume, delay) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime + (delay || 0);
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume || 0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(masterGain || ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    function playNoise(duration, filterFreq, volume) {
      const ac = ensureContext();
      if (!ac) return;
      const bufferSize = Math.max(1, Math.floor(ac.sampleRate * duration));
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ac.createBufferSource();
      noise.buffer = buffer;

      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, ac.currentTime);
      filter.Q.setValueAtTime(1.2, ac.currentTime);

      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, ac.currentTime);
      gain.gain.linearRampToValueAtTime(volume || 0.12, ac.currentTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain || ac.destination);
      noise.start();
    }

    function playCrackle() {
      playNoise(0.03 + Math.random() * 0.035, 1600 + Math.random() * 1400, 0.045 + Math.random() * 0.035);
    }

    function playCricket() {
      const ac = ensureContext();
      if (!ac) return;
      const base = 3700 + Math.random() * 550;
      playTone(base, base + 80, 0.045, 'sine', 0.012, 0);
      playTone(base, base + 80, 0.045, 'sine', 0.012, 0.075);
      playTone(base, base + 60, 0.045, 'sine', 0.009, 0.15);
    }

    return {
      unlock: ensureContext,
      isMuted: () => muted,
      toggleMute() {
        muted = !muted;
        saveMutedPref(muted);
        if (ctx && masterGain) {
          masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.9, ctx.currentTime, 0.04);
        }
        return muted;
      },
      updateAmbience(dt, opts) {
        if (!ctx || !ambienceInit || ctx.state !== 'running') return;
        const active = !muted && opts.active;
        const now = ctx.currentTime;

        const targetFire = active ? (0.045 + 0.075 * opts.fireRatio * opts.fireProximity) : 0.0001;
        const targetForest = active ? (0.04 + 0.055 * Math.abs(opts.wind || 0.2)) : 0.0001;
        const targetRain = active && opts.raining ? (0.085 + 0.04 * Math.abs(opts.wind || 0.3)) : 0.0001;

        if (fireGain) fireGain.gain.setTargetAtTime(targetFire, now, 0.18);
        if (forestGain) forestGain.gain.setTargetAtTime(targetForest, now, 0.24);
        if (rainGain) rainGain.gain.setTargetAtTime(targetRain, now, 0.3);
        if (windFilter) {
          windFilter.frequency.setTargetAtTime(320 + Math.abs(opts.wind || 0.2) * 320, now, 0.35);
        }

        if (!active) return;

        if (opts.fireRatio > 0.05) {
          crackleTimer -= dt;
          if (crackleTimer <= 0) {
            crackleTimer = 0.22 + Math.random() * (0.95 - Math.min(0.45, opts.fireProximity * 0.45));
            playCrackle();
          }
        }
        if (!opts.raining) {
          cricketTimer -= dt;
          if (cricketTimer <= 0) {
            cricketTimer = 2.8 + Math.random() * 4.5;
            playCricket();
          }
        }
      },
      playFootstep(onDirt, sprinting) {
        if (muted) return;
        const vol = sprinting ? 0.07 : 0.045;
        const freq = onDirt ? 340 + Math.random() * 140 : 210 + Math.random() * 90;
        playNoise(0.055, freq, vol);
        playTone(onDirt ? 95 : 74, 48, 0.05, 'triangle', vol * 0.7);
      },
      play(kind) {
        if (muted) return;
        switch (kind) {
          case 'oil':
            playTone(360, 620, 0.16, 'triangle', 0.1);
            playTone(540, 740, 0.14, 'sine', 0.07, 0.05);
            break;
          case 'key':
            playTone(587.33, 587.33, 0.18, 'triangle', 0.12, 0);
            playTone(880, 880, 0.28, 'sine', 0.1, 0.08);
            break;
          case 'flarePickup':
            playTone(440, 660, 0.18, 'sawtooth', 0.05);
            playTone(660, 880, 0.2, 'triangle', 0.08, 0.06);
            break;
          case 'elixir':
            playTone(392, 523.25, 0.18, 'sine', 0.11, 0);
            playTone(523.25, 659.25, 0.24, 'sine', 0.1, 0.08);
            break;
          case 'ignite':
            playNoise(0.38, 650, 0.16);
            playTone(220, 440, 0.34, 'triangle', 0.1);
            playTone(330, 554.37, 0.4, 'sine', 0.07, 0.08);
            break;
          case 'flare':
            playNoise(0.45, 1400, 0.2);
            playTone(520, 120, 0.42, 'triangle', 0.13);
            break;
          case 'gateOpen':
            playTone(293.66, 293.66, 1.1, 'sine', 0.14, 0);
            playTone(440, 440, 1.0, 'triangle', 0.08, 0.04);
            playTone(587.33, 587.33, 0.9, 'sine', 0.06, 0.18);
            break;
          case 'block':
            playNoise(0.14, 1800, 0.14);
            playTone(620, 940, 0.12, 'triangle', 0.13);
            playTone(880, 1180, 0.16, 'sine', 0.08, 0.04);
            break;
          case 'campHit':
            playNoise(0.28, 220, 0.25);
            playTone(125, 48, 0.34, 'sawtooth', 0.14);
            break;
          case 'banish':
            playNoise(0.22, 1600, 0.14);
            playTone(440, 880, 0.2, 'triangle', 0.11);
            playTone(660, 1046, 0.25, 'sine', 0.08, 0.06);
            break;
          case 'spot':
            playTone(720, 980, 0.09, 'triangle', 0.08);
            playTone(1080, 1280, 0.11, 'sine', 0.06, 0.04);
            break;
          case 'click':
            playTone(320, 220, 0.05, 'square', 0.05);
            break;
          case 'repair':
            playTone(392, 523.25, 0.14, 'triangle', 0.1);
            playTone(587.33, 783.99, 0.2, 'sine', 0.09, 0.07);
            break;
          case 'wood':
            playTone(190, 290, 0.11, 'square', 0.06);
            playTone(310, 420, 0.1, 'triangle', 0.07, 0.04);
            break;
          case 'stoke':
            playNoise(0.26, 780, 0.15);
            playTone(260, 480, 0.22, 'triangle', 0.1);
            break;
          case 'damage':
            playNoise(0.22, 300, 0.22);
            playTone(150, 58, 0.28, 'sawtooth', 0.12);
            break;
          case 'victory':
            playTone(392, 392, 0.55, 'triangle', 0.12, 0);
            playTone(493.88, 493.88, 0.55, 'triangle', 0.12, 0.14);
            playTone(587.33, 587.33, 0.72, 'sine', 0.14, 0.28);
            playTone(783.99, 783.99, 1.05, 'sine', 0.12, 0.42);
            playTone(987.77, 987.77, 1.1, 'sine', 0.07, 0.56);
            break;
          case 'thunder':
            playNoise(0.9, 140, 0.22);
            playTone(72, 34, 0.85, 'sawtooth', 0.06);
            break;
          case 'gameOver':
            playTone(293.66, 261.63, 0.58, 'triangle', 0.13, 0);
            playTone(220, 196, 0.85, 'sine', 0.13, 0.26);
            playTone(146.83, 130.81, 1.1, 'triangle', 0.09, 0.5);
            break;
          default:
            break;
        }
      }
    };
  }

  function createUI(callbacks) {
    const els = {
      nightDisplay: document.getElementById('nightDisplay'),
      healthPips: document.getElementById('healthPips'),
      oilBar: document.getElementById('oilBar'),
      oilPct: document.getElementById('oilPct'),
      lightLabel: document.getElementById('lightLabel'),
      campHpBar: document.getElementById('campHpBar'),
      campHpPct: document.getElementById('campHpPct'),
      campFuelBar: document.getElementById('campFuelBar'),
      campFuelPct: document.getElementById('campFuelPct'),
      inventoryDock: document.getElementById('inventoryDock'),
      slotWood: document.getElementById('slotWood'),
      slotFuel: document.getElementById('slotFuel'),
      slotRepair: document.getElementById('slotRepair'),
      woodCount: document.getElementById('woodCount'),
      fuelCount: document.getElementById('fuelCount'),
      repairCount: document.getElementById('repairCount'),
      brazierMiniCount: document.getElementById('brazierMiniCount'),
      tutorialCard: document.getElementById('tutorialCard'),
      tutKicker: document.getElementById('tutKicker'),
      tutText: document.getElementById('tutText'),
      tutChecks: document.getElementById('tutChecks'),
      brazierCount: document.getElementById('brazierCount'),
      keyCount: document.getElementById('keyCount'),
      clockDisplay: document.getElementById('clockDisplay'),
      flarePips: document.getElementById('flarePips'),
      scoreDisplay: document.getElementById('scoreDisplay'),
      muteBtn: document.getElementById('muteBtn'),
      muteIcon: document.getElementById('muteIcon'),
      pauseBtn: document.getElementById('pauseBtn'),
      toastBanner: document.getElementById('toastBanner'),
      bestScoreLine: document.getElementById('bestScoreLine'),
      menuMetaSep: document.getElementById('menuMetaSep'),
      progressSummaryLine: document.getElementById('progressSummaryLine'),
      pauseNightKicker: document.getElementById('pauseNightKicker'),

      titleOverlay: document.getElementById('titleOverlay'),
      instructionsOverlay: document.getElementById('instructionsOverlay'),
      settingsOverlay: document.getElementById('settingsOverlay'),
      levelSelectOverlay: document.getElementById('levelSelectOverlay'),
      levelGrid: document.getElementById('levelGrid'),
      pauseOverlay: document.getElementById('pauseOverlay'),
      settingSoundBtn: document.getElementById('settingSoundBtn'),
      settingShakeBtn: document.getElementById('settingShakeBtn'),
      settingHintsBtn: document.getElementById('settingHintsBtn'),
      levelCompleteOverlay: document.getElementById('levelCompleteOverlay'),
      victoryOverlay: document.getElementById('victoryOverlay'),
      gameOverOverlay: document.getElementById('gameOverOverlay'),

      completeKicker: document.getElementById('completeKicker'),
      completeHeading: document.getElementById('completeHeading'),
      completeSummary: document.getElementById('completeSummary'),
      victorySummary: document.getElementById('victorySummary'),
      gameOverReason: document.getElementById('gameOverReason'),
      gameOverSummary: document.getElementById('gameOverSummary'),

      touchControls: document.getElementById('touchControls'),
      touchDpad: document.getElementById('touchDpad'),
      touchSprintBtn: document.getElementById('touchSprintBtn'),
      touchDefendBtn: document.getElementById('touchDefendBtn'),
      touchFlareBtn: document.getElementById('touchFlareBtn')
    };

    const sound = createSoundEngine();
    let toastTimer = null;

    // Button listeners
    document.getElementById('startBtn').addEventListener('click', () => {
      sound.unlock();
      callbacks.onStart();
    });
    document.getElementById('openLevelSelectBtn').addEventListener('click', () => {
      sound.unlock();
      callbacks.onOpenLevelSelect();
    });
    document.getElementById('openInstructionsBtn').addEventListener('click', () => {
      sound.unlock();
      callbacks.onOpenInstructions();
    });
    document.getElementById('openSettingsBtn').addEventListener('click', () => {
      sound.unlock();
      callbacks.onOpenSettings();
    });
    document.getElementById('pauseInstructionsBtn').addEventListener('click', callbacks.onOpenInstructions);
    document.getElementById('pauseSettingsBtn').addEventListener('click', callbacks.onOpenSettings);
    document.getElementById('instructionsBackBtn').addEventListener('click', callbacks.onCloseSubMenu);
    document.getElementById('settingsBackBtn').addEventListener('click', callbacks.onCloseSubMenu);
    document.getElementById('settingsResetBtn').addEventListener('click', callbacks.onResetProgress);
    document.getElementById('levelSelectBackBtn').addEventListener('click', callbacks.onCloseLevelSelect);
    document.getElementById('resetProgressBtn').addEventListener('click', callbacks.onResetProgress);
    document.getElementById('pauseSelectLevelBtn').addEventListener('click', callbacks.onOpenLevelSelect);
    document.getElementById('completeSelectLevelBtn').addEventListener('click', callbacks.onOpenLevelSelect);
    document.getElementById('victorySelectLevelBtn').addEventListener('click', callbacks.onOpenLevelSelect);
    document.getElementById('gameOverSelectLevelBtn').addEventListener('click', callbacks.onOpenLevelSelect);
    document.getElementById('resumeBtn').addEventListener('click', callbacks.onResume);
    document.getElementById('restartLevelBtn').addEventListener('click', callbacks.onRestartLevel);
    document.getElementById('titleBtn').addEventListener('click', callbacks.onReturnTitle);
    document.getElementById('nextNightBtn').addEventListener('click', callbacks.onNextNight);
    document.getElementById('completeRestartBtn').addEventListener('click', callbacks.onRestartLevel);
    document.getElementById('completeTitleBtn').addEventListener('click', callbacks.onReturnTitle);
    document.getElementById('playAgainBtn').addEventListener('click', callbacks.onStart);
    document.getElementById('victoryRestartBtn').addEventListener('click', callbacks.onRestartLevel);
    document.getElementById('victoryTitleBtn').addEventListener('click', callbacks.onReturnTitle);
    document.getElementById('endlessBtn').addEventListener('click', callbacks.onNextNight);
    document.getElementById('retryBtn').addEventListener('click', callbacks.onRestartLevel);
    document.getElementById('gameOverTitleBtn').addEventListener('click', callbacks.onReturnTitle);

    if (els.slotWood) els.slotWood.addEventListener('click', () => callbacks.onUseResource('wood'));
    if (els.slotFuel) els.slotFuel.addEventListener('click', () => callbacks.onUseResource('fuel'));
    if (els.slotRepair) els.slotRepair.addEventListener('click', () => callbacks.onUseResource('repair'));

    function syncSettingPill(btn, enabled) {
      if (!btn) return;
      btn.textContent = enabled ? 'ON' : 'OFF';
      btn.classList.toggle('off', !enabled);
      btn.setAttribute('aria-pressed', String(enabled));
    }

    function syncMuteButtons() {
      const m = sound.isMuted();
      els.muteIcon.textContent = m ? 'OFF' : 'ON';
      els.muteBtn.classList.toggle('muted', m);
      els.muteBtn.setAttribute('aria-pressed', String(!m));
      syncSettingPill(els.settingSoundBtn, !m);
    }

    function syncSettings(settings) {
      syncMuteButtons();
      syncSettingPill(els.settingShakeBtn, settings.screenShake);
      syncSettingPill(els.settingHintsBtn, settings.showHints);
    }

    els.muteBtn.addEventListener('click', () => {
      sound.toggleMute();
      syncMuteButtons();
    });
    if (els.settingSoundBtn) {
      els.settingSoundBtn.addEventListener('click', () => {
        sound.toggleMute();
        syncMuteButtons();
      });
    }
    if (els.settingShakeBtn) {
      els.settingShakeBtn.addEventListener('click', () => {
        sound.play('click');
        callbacks.onToggleSetting('screenShake');
      });
    }
    if (els.settingHintsBtn) {
      els.settingHintsBtn.addEventListener('click', () => {
        sound.play('click');
        callbacks.onToggleSetting('showHints');
      });
    }
    syncMuteButtons();

    els.pauseBtn.addEventListener('click', callbacks.onTogglePause);

    // Touch controls binding
    function bindHoldButton(btn, onChange) {
      if (!btn) return;
      const start = (e) => {
        e.preventDefault();
        sound.unlock();
        btn.classList.add('pressed');
        onChange(true);
      };
      const end = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        onChange(false);
      };
      btn.addEventListener('touchstart', start, { passive: false });
      btn.addEventListener('touchend', end, { passive: false });
      btn.addEventListener('touchcancel', end, { passive: false });
    }

    if (els.touchDpad) {
      const dirs = els.touchDpad.querySelectorAll('[data-dir]');
      dirs.forEach((btn) => {
        const dir = btn.getAttribute('data-dir');
        bindHoldButton(btn, (active) => callbacks.onTouchInput(dir, active));
      });
    }
    bindHoldButton(els.touchSprintBtn, (active) => callbacks.onTouchInput('sprint', active));
    bindHoldButton(els.touchDefendBtn, (active) => callbacks.onTouchInput('defend', active));
    if (els.touchFlareBtn) {
      els.touchFlareBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        sound.unlock();
        els.touchFlareBtn.classList.add('pressed');
        callbacks.onFlare();
      }, { passive: false });
      els.touchFlareBtn.addEventListener('touchend', (e) => {
        e.preventDefault();
        els.touchFlareBtn.classList.remove('pressed');
      }, { passive: false });
    }

    function renderPips(container, count, max, cls) {
      let html = '';
      for (let i = 0; i < max; i++) {
        html += `<span class="pip ${cls}${i >= count ? ' empty' : ''}"></span>`;
      }
      if (container.dataset.sig !== `${count}/${max}`) {
        container.innerHTML = html;
        container.dataset.sig = `${count}/${max}`;
      }
    }

    function formatClock(dawnProgress) {
      // 12:00 AM -> 6:00 AM (360 minutes)
      const totalMins = Math.min(360, Math.floor(dawnProgress * 360));
      const h24 = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      const h12 = h24 === 0 ? 12 : h24;
      return `${h12}:${String(mins).padStart(2, '0')} AM`;
    }

    function setMode(mode) {
      const map = {
        title: els.titleOverlay,
        instructions: els.instructionsOverlay,
        settings: els.settingsOverlay,
        levelSelect: els.levelSelectOverlay,
        paused: els.pauseOverlay,
        levelComplete: els.levelCompleteOverlay,
        victory: els.victoryOverlay,
        gameOver: els.gameOverOverlay
      };
      Object.values(map).forEach((el) => el.classList.remove('visible'));
      if (map[mode]) map[mode].classList.add('visible');
      els.touchControls.classList.toggle('active', mode === 'playing');
      if (els.inventoryDock) els.inventoryDock.classList.toggle('active', mode === 'playing');
      if (els.tutorialCard && mode !== 'playing') els.tutorialCard.classList.remove('active');
    }

    const LEVEL_META = [
      { night: 1, roman: 'I',   name: 'The First Watch',    desc: 'Two-step tutorial · 1 shadow · 1:05' },
      { night: 2, roman: 'II',  name: 'Double Trouble',     desc: '2 flanks at once · Moving orbs · 1:25' },
      { night: 3, roman: 'III', name: 'The Fogbound Watch', desc: 'Thick fog · 3 targets · Lanterns · 1:40' },
      { night: 4, roman: 'IV',  name: 'The Stormbound Watch', desc: 'Rain & wind · Logs · Barricades · 1:55' },
      { night: 5, roman: 'V',   name: 'Until Sunrise',      desc: 'All threats · 3 phases · 6:00 AM' }
    ];

    function renderLevelSelect(progress) {
      if (!els.levelGrid) return;
      const unlockedUpTo = progress.unlockedUpTo || 1;
      const completedSet = new Set(progress.completed || []);
      const levelBests = progress.levelBest || {};
      const levelRatings = progress.levelRatings || {};

      els.levelGrid.innerHTML = LEVEL_META.map((info) => {
        const isCompleted = completedSet.has(info.night);
        const isUnlocked = info.night <= unlockedUpTo;
        const statusCls = isCompleted ? 'completed' : (isUnlocked ? 'unlocked' : 'locked');
        const badgeCls = isCompleted ? 'status-completed' : (isUnlocked ? 'status-unlocked' : 'status-locked');
        const badgeLabel = isCompleted ? '✓ COMPLETED' : (isUnlocked ? 'PLAY' : '🔒 LOCKED');
        const rank = levelRatings[info.night];
        const rankHtml = isCompleted && rank
          ? `<span class="lc-rank rank-${rank}" title="Best Rating: ${rank}">${rank}</span>`
          : '';
        const footerLeft = levelBests[info.night] ? `BEST ${levelBests[info.night]}` : (isUnlocked ? 'READY' : `CLEAR NIGHT ${info.night - 1}`);
        const footerRight = isCompleted ? `REPLAY →${rankHtml}` : (isUnlocked ? 'ENTER →' : '');

        return `<button class="level-card ${statusCls}" type="button" data-night="${info.night}" ${isUnlocked ? '' : 'disabled'} aria-label="Night ${info.roman}: ${info.name} (${badgeLabel})">
          <div class="lc-top">
            <span class="lc-num">NIGHT ${info.roman}</span>
            <span class="lc-status ${badgeCls}">${badgeLabel}</span>
          </div>
          <div class="lc-name">${info.name}</div>
          <div class="lc-desc">${info.desc}</div>
          <div class="lc-footer"><span>${footerLeft}</span><span>${footerRight}</span></div>
        </button>`;
      }).join('');

      els.levelGrid.querySelectorAll('.level-card:not([disabled])').forEach((btn) => {
        btn.addEventListener('click', () => {
          sound.unlock();
          sound.play('click');
          const nightNum = parseInt(btn.getAttribute('data-night'), 10);
          if (nightNum >= 1) callbacks.onSelectLevel(nightNum);
        });
      });
    }

    function updateTutorial(tut) {
      if (!els.tutorialCard) return;
      if (!tut || !tut.active) {
        els.tutorialCard.classList.remove('active');
        return;
      }
      els.tutorialCard.classList.add('active');
      els.tutKicker.textContent = tut.kicker;
      els.tutText.textContent = tut.text;
      els.tutChecks.innerHTML = tut.checks.map((ch) => (
        `<span class="tut-check${ch.done ? ' done' : ''}">${ch.label}</span>`
      )).join('');
    }

    function showToast(text, durationMs) {
      if (!els.toastBanner) return;
      els.toastBanner.textContent = text;
      els.toastBanner.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        els.toastBanner.classList.remove('show');
      }, durationMs || 2200);
    }

    function renderSummary(container, items) {
      container.innerHTML = items.map((item) => (
        `<div class="summary-cell"><span class="s-label">${item.label}</span><span class="s-val">${item.value}</span></div>`
      )).join('');
    }

    function updateHUD(snapshot) {
      els.nightDisplay.textContent = `NIGHT ${snapshot.roman}`;
      if (els.pauseNightKicker && snapshot.levelName) {
        els.pauseNightKicker.textContent = `NIGHT ${snapshot.roman} · ${snapshot.levelName.toUpperCase()}`;
      }
      renderPips(els.healthPips, snapshot.hp, snapshot.maxHp, 'health-pip');
      renderPips(els.flarePips, snapshot.flares, snapshot.maxFlares, 'flare-pip');

      const oilPct = Math.max(0, Math.min(100, Math.round((snapshot.oil / snapshot.maxOil) * 100)));
      const isRegen = Boolean(snapshot.flashlightRecharging || !snapshot.flashlightOn);
      els.oilBar.style.width = `${oilPct}%`;
      els.oilBar.classList.toggle('low', !isRegen && oilPct <= 25);
      els.oilBar.classList.toggle('regen', isRegen);
      if (els.oilPct) {
        els.oilPct.textContent = `${oilPct}%`;
        els.oilPct.classList.toggle('regen', isRegen);
        els.oilPct.classList.toggle('low', !isRegen && oilPct <= 25);
      }
      if (els.lightLabel) {
        els.lightLabel.textContent = isRegen ? 'REGEN' : 'LIGHT';
      }

      if (els.campHpBar && snapshot.campMaxHp > 0) {
        const chpPct = Math.max(0, Math.min(100, Math.round((snapshot.campHp / snapshot.campMaxHp) * 100)));
        els.campHpBar.style.width = `${chpPct}%`;
        els.campHpBar.classList.toggle('low', chpPct <= 30);
        if (els.campHpPct) {
          els.campHpPct.textContent = `${chpPct}%`;
          els.campHpPct.classList.toggle('low', chpPct <= 30);
        }
      }
      if (els.campFuelBar && snapshot.campMaxFuel > 0) {
        const cfPct = Math.max(0, Math.min(100, Math.round((snapshot.campFuel / snapshot.campMaxFuel) * 100)));
        els.campFuelBar.style.width = `${cfPct}%`;
        els.campFuelBar.classList.toggle('low', cfPct <= 28);
        if (els.campFuelPct) {
          els.campFuelPct.textContent = `${cfPct}%`;
          els.campFuelPct.classList.toggle('low', cfPct <= 28);
        }
      }

      if (snapshot.inventory) {
        const inv = snapshot.inventory;
        if (els.woodCount) els.woodCount.textContent = String(inv.wood);
        if (els.fuelCount) els.fuelCount.textContent = String(inv.fuel);
        if (els.repairCount) els.repairCount.textContent = String(inv.repair);
        if (els.slotWood) {
          els.slotWood.classList.toggle('empty', inv.wood <= 0);
          els.slotWood.classList.toggle('ready', Boolean(snapshot.nearCamp && inv.wood > 0));
        }
        if (els.slotFuel) {
          els.slotFuel.classList.toggle('empty', inv.fuel <= 0);
          els.slotFuel.classList.toggle('ready', Boolean(snapshot.nearCamp && inv.fuel > 0));
        }
        if (els.slotRepair) {
          els.slotRepair.classList.toggle('empty', inv.repair <= 0);
          els.slotRepair.classList.toggle('ready', Boolean(snapshot.nearCamp && inv.repair > 0));
        }
      }

      if (els.brazierMiniCount) {
        els.brazierMiniCount.textContent = `${snapshot.litBraziers}/${snapshot.totalBraziers}`;
      }
      els.brazierCount.textContent = `${snapshot.litBraziers} / ${snapshot.totalBraziers}`;
      els.keyCount.textContent = `${snapshot.keysCollected} / ${snapshot.totalKeys}`;
      if (snapshot.useClockDisplay) {
        els.clockDisplay.textContent = formatClock(snapshot.dawnProgress);
        els.clockDisplay.classList.toggle('urgent', snapshot.survivalRemaining !== null && snapshot.survivalRemaining <= 20);
      } else if (snapshot.survivalRemaining !== null && snapshot.survivalRemaining !== undefined) {
        const secs = Math.max(0, Math.ceil(snapshot.survivalRemaining));
        const mm = Math.floor(secs / 60);
        const ss = String(secs % 60).padStart(2, '0');
        els.clockDisplay.textContent = `${mm}:${ss}`;
        els.clockDisplay.classList.toggle('urgent', secs <= 15);
      } else {
        els.clockDisplay.textContent = formatClock(snapshot.dawnProgress);
        els.clockDisplay.classList.remove('urgent');
      }
      els.scoreDisplay.textContent = String(snapshot.score);

      if (snapshot.bestScore > 0) {
        els.bestScoreLine.textContent = `BEST WATCH: ${snapshot.bestScore} PTS`;
      } else {
        els.bestScoreLine.textContent = '';
      }
      if (els.progressSummaryLine && snapshot.clearedCount !== undefined) {
        els.progressSummaryLine.textContent = `NIGHTS CLEARED: ${snapshot.clearedCount} / 5`;
        if (els.menuMetaSep) els.menuMetaSep.hidden = !(snapshot.bestScore > 0);
      }
    }

    function buildRatingBreakdownHTML(stats) {
      const r = stats.rating || { grade: 'B', label: 'STEADY WATCH' };
      const rows = [
        { label: 'Survival Points', val: `+${stats.survivalPts}` },
        { label: 'Resource Gathering', val: `+${stats.resourcePts}` },
        { label: 'Camp Defence Actions', val: `+${stats.defencePts}` },
        { label: 'Camp Health & Fuel Bonus', val: `+${stats.campBonus}`, bonus: true }
      ];
      if (stats.flawlessBonus > 0) {
        rows.push({ label: 'Flawless Camp Defence', val: `+${stats.flawlessBonus}`, bonus: true });
      }
      if (stats.vitBonus > 0) {
        rows.push({ label: 'Vitality & Light Bonus', val: `+${stats.vitBonus}`, bonus: true });
      }
      const listHtml = rows.map((row) => (
        `<div class="bd-row${row.bonus ? ' bonus' : ''}"><span>${row.label}</span><strong>${row.val}</strong></div>`
      )).join('') +
        `<div class="bd-row total"><span>Night Final Score</span><strong>${stats.nightFinalScore}</strong></div>` +
        `<div class="bd-row"><span>Campaign Total</span><strong>${stats.score}</strong></div>`;

      return `<div class="rating-banner">
          <div class="rating-grade grade-${r.grade}">${r.grade}</div>
          <div class="rating-meta">
            <div class="rating-kicker">Performance Rating</div>
            <div class="rating-title">${r.label}</div>
          </div>
        </div>
        <div class="breakdown-list">${listHtml}</div>`;
    }

    function showLevelComplete(level, stats) {
      els.completeKicker.textContent = `VICTORY · ${level.name.toUpperCase()}`;
      els.completeHeading.textContent = `NIGHT ${level.roman} COMPLETE`;
      els.completeSummary.innerHTML = buildRatingBreakdownHTML(stats);
      setMode('levelComplete');
    }

    function showVictory(stats) {
      const heading = els.victoryOverlay.querySelector('.overlay-heading');
      if (heading) heading.textContent = 'SUNRISE REACHED';
      els.victorySummary.innerHTML = buildRatingBreakdownHTML(stats);
      setMode('victory');
    }

    function formatMMSS(sec) {
      const s = Math.max(0, Math.floor(sec));
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    function showGameOver(reason, stats) {
      els.gameOverReason.textContent = reason;
      const survivedText = stats.survivalTarget > 0
        ? `${formatMMSS(stats.elapsed)} / ${formatMMSS(stats.survivalTarget)}`
        : formatMMSS(stats.elapsed || 0);
      renderSummary(els.gameOverSummary, [
        { label: 'Survived', value: survivedText },
        { label: 'Camp HP', value: `${Math.round(stats.campHp)}%` },
        { label: 'Fire Fuel', value: `${Math.round(stats.campFuel)}%` },
        { label: 'Score', value: String(stats.score) }
      ]);
      setMode('gameOver');
    }

    return {
      sound,
      setMode,
      renderLevelSelect,
      syncSettings,
      showToast,
      updateHUD,
      updateTutorial,
      showLevelComplete,
      showVictory,
      showGameOver,
      setMuteIcon: () => syncMuteButtons()
    };
  }

  NW.UI = {
    createUI
  };
})(window.NightWatch = window.NightWatch || {});
