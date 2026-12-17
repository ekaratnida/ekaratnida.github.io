import { formatTime } from './utils.js';

export class HUD {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      timer: document.getElementById('timer'),
      timerLabel: document.getElementById('timerLabel'),
      objectiveTitle: document.getElementById('objectiveTitle'),
      objectiveDetail: document.getElementById('objectiveDetail'),
      objectiveDistance: document.getElementById('objectiveDistance'),
      phaseBadge: document.getElementById('phaseBadge'),
      compassNeedle: document.getElementById('compassNeedle'),
      compassDistance: document.getElementById('compassDistance'),
      compassLabel: document.getElementById('compassLabel'),
      healthFill: document.getElementById('healthFill'),
      healthText: document.getElementById('healthText'),
      manaFill: document.getElementById('manaFill'),
      manaText: document.getElementById('manaText'),
      staminaFill: document.getElementById('staminaFill'),
      staminaText: document.getElementById('staminaText'),
      spellBolt: document.getElementById('spellBolt'),
      spellNova: document.getElementById('spellNova'),
      boltCd: document.getElementById('boltCd'),
      novaCd: document.getElementById('novaCd'),
      interactPrompt: document.getElementById('interactPrompt'),
      promptText: document.getElementById('promptText'),
      toast: document.getElementById('toast'),
      toastTitle: document.getElementById('toastTitle'),
      toastSub: document.getElementById('toastSub'),
      vignette: document.getElementById('vignette'),
      flash: document.getElementById('flash'),
      reticle: document.getElementById('reticle'),
      overlay: document.getElementById('overlay'),
      screenTitle: document.getElementById('screen-title'),
      screenPause: document.getElementById('screen-pause'),
      screenEnd: document.getElementById('screen-end'),
      endKicker: document.getElementById('endKicker'),
      endTitle: document.getElementById('endTitle'),
      endReason: document.getElementById('endReason'),
      endStats: document.getElementById('endStats'),
      endRestart: document.getElementById('endRestart'),
      pauseRestart: document.getElementById('pauseRestart'),
      startBtn: document.getElementById('startBtn'),
      resumeBtn: document.getElementById('resumeBtn'),
      muteNote: document.getElementById('muteNote'),
    };

    this.last = {
      timer: '',
      health: -1,
      mana: -1,
      stamina: -1,
      objective: '',
      prompt: '',
      bolt: -1,
      nova: -1,
      compass: -999,
    };
    this.toastTimeout = null;
    this.flashTimeout = null;
    this.hitTimeout = null;
    this.overlayVisible = true;
    this.showScreen('title');
  }

  setState(state) {
    document.body.dataset.state = state;
  }

  showScreen(name) {
    this.overlayVisible = true;
    this.el.overlay.classList.add('visible');
    [this.el.screenTitle, this.el.screenPause, this.el.screenEnd].forEach((screen) => {
      screen.classList.remove('active');
    });
    if (name === 'title') this.el.screenTitle.classList.add('active');
    if (name === 'pause') this.el.screenPause.classList.add('active');
    if (name === 'end') this.el.screenEnd.classList.add('active');
  }

  hideOverlay() {
    this.overlayVisible = false;
    this.el.overlay.classList.remove('visible');
    [this.el.screenTitle, this.el.screenPause, this.el.screenEnd].forEach((screen) => {
      screen.classList.remove('active');
    });
  }

  setTimer(seconds, phase) {
    const text = formatTime(seconds);
    if (text !== this.last.timer) {
      this.el.timer.textContent = text;
      this.last.timer = text;
    }
    this.el.timer.classList.toggle('urgent', seconds <= 30 && seconds > 10);
    this.el.timer.classList.toggle('critical', seconds <= 10);
    this.el.timerLabel.textContent = phase === 2 ? 'หนีออกจากดินแดน' : 'เวลาก่อนพิธีกรรมสำเร็จ';
  }

  setObjective(title, detail, distance, label) {
    const key = `${title}|${detail}|${Math.round(distance)}`;
    if (key !== this.last.objective) {
      this.el.objectiveTitle.textContent = title;
      this.el.objectiveDetail.textContent = detail;
      this.el.objectiveDistance.textContent = `${Math.round(distance)} ม.`;
      this.el.compassLabel.textContent = label;
      this.last.objective = key;
    }
  }

  setPhase(phase) {
    if (phase === 2) {
      this.el.phaseBadge.textContent = 'PHASE II · THE HUNT';
      this.el.phaseBadge.classList.add('danger');
    } else {
      this.el.phaseBadge.textContent = 'PHASE I · THE SEARCH';
      this.el.phaseBadge.classList.remove('danger');
    }
  }

  setVitals(health, mana, stamina) {
    const healthRounded = Math.round(health);
    if (healthRounded !== this.last.health) {
      this.el.healthFill.style.width = `${Math.max(0, health)}%`;
      this.el.healthText.textContent = String(healthRounded);
      this.el.healthFill.classList.toggle('low', health <= 30);
      this.last.health = healthRounded;
    }
    const manaRounded = Math.round(mana);
    if (manaRounded !== this.last.mana) {
      this.el.manaFill.style.width = `${Math.max(0, mana)}%`;
      this.el.manaText.textContent = String(manaRounded);
      this.last.mana = manaRounded;
    }
    const staminaRounded = Math.round(stamina);
    if (staminaRounded !== this.last.stamina) {
      this.el.staminaFill.style.width = `${Math.max(0, stamina)}%`;
      this.el.staminaText.textContent = String(staminaRounded);
      this.last.stamina = staminaRounded;
    }
  }

  setSpells(hasWand, boltCooldown, boltMax, novaCooldown, novaMax) {
    this.el.spellBolt.classList.toggle('locked', !hasWand);
    this.el.spellNova.classList.toggle('locked', !hasWand);
    this.el.spellBolt.classList.toggle('unlocked', hasWand);
    this.el.spellNova.classList.toggle('unlocked', hasWand);

    const boltRatio = Math.max(0, Math.min(1, boltCooldown / boltMax));
    if (Math.abs(boltRatio - this.last.bolt) > 0.01) {
      this.el.boltCd.style.setProperty('--cd', `${boltRatio * 100}%`);
      this.last.bolt = boltRatio;
    }
    const novaRatio = Math.max(0, Math.min(1, novaCooldown / novaMax));
    if (Math.abs(novaRatio - this.last.nova) > 0.01) {
      this.el.novaCd.style.setProperty('--cd', `${novaRatio * 100}%`);
      this.last.nova = novaRatio;
    }
  }

  setCompass(angle, distance) {
    const degrees = (angle * 180) / Math.PI;
    if (Math.abs(degrees - this.last.compass) > 0.5) {
      this.el.compassNeedle.style.transform = `rotate(${degrees}deg)`;
      this.last.compass = degrees;
    }
    this.el.compassDistance.textContent = `${Math.round(distance)} ม.`;
  }

  setPrompt(text) {
    if (text === this.last.prompt) return;
    this.last.prompt = text;
    if (text) {
      this.el.promptText.textContent = text;
      this.el.interactPrompt.classList.add('visible');
    } else {
      this.el.interactPrompt.classList.remove('visible');
    }
  }

  setReticle(visible) {
    this.el.reticle.classList.toggle('visible', visible);
  }

  setMute(muted) {
    this.el.muteNote.textContent = muted ? 'เสียง: ปิด (M)' : 'เสียง: เปิด (M)';
  }

  toast(title, subtitle = '', type = '', duration = 3200) {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.el.toastTitle.textContent = title;
    this.el.toastSub.textContent = subtitle;
    this.el.toast.className = 'toast show';
    if (type) this.el.toast.classList.add(type);
    this.toastTimeout = setTimeout(() => {
      this.el.toast.classList.remove('show');
    }, duration);
  }

  damage() {
    if (this.hitTimeout) clearTimeout(this.hitTimeout);
    this.el.vignette.classList.remove('hit');
    // Force a reflow so repeated hits retrigger the animation.
    void this.el.vignette.offsetWidth;
    this.el.vignette.classList.add('hit');
    this.hitTimeout = setTimeout(() => {
      this.el.vignette.classList.remove('hit');
    }, 260);
  }

  lowTime(active) {
    this.el.vignette.classList.toggle('low-time', active);
  }

  flash(type = 'phase') {
    if (this.flashTimeout) clearTimeout(this.flashTimeout);
    this.el.flash.className = `flash ${type}`;
    void this.el.flash.offsetWidth;
    this.el.flash.classList.add('active');
    this.flashTimeout = setTimeout(() => {
      this.el.flash.classList.remove('active');
    }, 1200);
  }

  showEnd({ victory, reason, stats }) {
    this.el.screenEnd.classList.toggle('victory', victory);
    this.el.screenEnd.classList.toggle('defeat', !victory);
    this.el.endKicker.textContent = victory ? 'THE VEIL PARTS' : 'THE FOREST CLAIMS YOU';
    this.el.endTitle.textContent = victory ? 'ผ่านสู่ดินแดนถัดไป' : 'การเดินทางสิ้นสุดลง';
    this.el.endReason.textContent = reason;
    this.el.endRestart.textContent = victory ? 'เริ่มบทใหม่' : 'ลองอีกครั้ง';
    const items = [
      ['เวลาที่เหลือ', formatTime(stats.timeLeft)],
      ['ศัตรูที่สังหาร', String(stats.kills)],
      ['ระยะทางที่เดิน', `${Math.round(stats.distance)} ม.`],
    ];
    this.el.endStats.innerHTML = items
      .map(([label, value]) => `<div class="end-stat"><span>${label}</span><strong>${value}</strong></div>`)
      .join('');
    this.showScreen('end');
    this.setState('ended');
  }
}
