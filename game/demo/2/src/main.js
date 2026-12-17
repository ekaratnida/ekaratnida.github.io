import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world.js';
import { Player } from './player.js';
import { EnemyManager } from './enemies.js';
import { Effects } from './effects.js';
import { HUD } from './hud.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { clamp, damp } from './utils.js';

const TIME_LIMIT = 180;

class Game {
  constructor() {
    this.state = 'title';
    this.started = false;
    this.time = 0;
    this.titleTime = 0;
    this.phase = 1;
    this.timeLeft = TIME_LIMIT;
    this.stats = { kills: 0 };
    this.cameraYaw = 0;
    this.cameraPitch = 0.24;
    this.cameraDistance = 7.35;
    this.cameraShake = 0;
    this.titleAngle = Math.PI * 0.72;
    this.warned = { 60: false, 30: false, 10: false };
    this.tmpVec = new THREE.Vector3();
    this.tmpVec2 = new THREE.Vector3();
    this.tmpVec3 = new THREE.Vector3();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 650);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('app').appendChild(this.renderer.domElement);

    this.hud = new HUD();
    this.audio = new AudioEngine();
    this.input = new Input(this.renderer.domElement);
    this.world = new World(this.scene);
    this.effects = new Effects(this.scene);
    this.player = new Player(this.scene, this.world, this);
    this.enemies = new EnemyManager(this.scene, this.world, this.effects, this);

    this.setupComposer();
    this.setupEvents();
    this.updateTitleCamera(0, true);
    this.hud.setPhase(1);
    this.hud.setMute(false);
    this.hud.setState('title');

    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.animate());
  }

  setupComposer() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.48,
      0.42,
      0.9,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  setupEvents() {
    const startBtn = document.getElementById('startBtn');
    const resumeBtn = document.getElementById('resumeBtn');
    const restartButtons = ['endRestart', 'pauseRestart'];
    startBtn.addEventListener('click', () => this.startGame());
    resumeBtn.addEventListener('click', () => this.resumeGame());
    restartButtons.forEach((id) => {
      document.getElementById(id).addEventListener('click', () => window.location.reload());
    });

    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'playing' && this.started) {
        this.pauseGame();
      }
    };
    this.input.onCanvasClick = () => {
      if (this.state === 'playing' && !this.input.locked) this.input.requestLock();
    };

    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pauseGame();
    });
  }

  startGame() {
    if (this.state !== 'title') return;
    this.started = true;
    this.state = 'playing';
    this.timeLeft = TIME_LIMIT;
    this.phase = 1;
    this.stats.kills = 0;
    this.warned = { 60: false, 30: false, 10: false };
    this.cameraYaw = 0;
    this.cameraPitch = 0.24;
    this.cameraShake = 0;
    this.enemies.spawnPhase1();
    this.hud.setState('playing');
    this.hud.hideOverlay();
    this.hud.setPhase(1);
    this.hud.setTimer(this.timeLeft, 1);
    this.hud.lowTime(false);
    this.audio.start();
    this.audio.setPhase(1);
    this.input.requestLock();
    this.snapCamera();
    this.hud.toast('ตามหาคทาแห่งเงามืด', 'เหลือเวลา 3:00 ก่อนพิธีกรรมจะสมบูรณ์', 'intro', 4200);
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.hud.setState('paused');
    this.hud.showScreen('pause');
    this.input.exitLock();
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.hud.setState('playing');
    this.hud.hideOverlay();
    this.input.requestLock();
  }

  onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.composer.setSize(width, height);
  }

  snapCamera() {
    const target = this.tmpVec.set(this.player.position.x, this.player.position.y + 1.58, this.player.position.z);
    const cos = Math.cos(this.cameraPitch);
    this.camera.position.set(
      target.x + Math.sin(this.cameraYaw) * cos * this.cameraDistance,
      target.y + Math.sin(this.cameraPitch) * this.cameraDistance + 0.3,
      target.z + Math.cos(this.cameraYaw) * cos * this.cameraDistance,
    );
    this.camera.lookAt(target);
  }

  updateTitleCamera(dt, immediate = false) {
    this.titleTime += dt;
    this.titleAngle += dt * 0.075;
    const target = this.tmpVec.set(this.player.position.x, this.player.position.y + 1.45, this.player.position.z);
    const radius = 7.4;
    const desired = this.tmpVec2.set(
      target.x + Math.sin(this.titleAngle) * radius,
      target.y + 2.85 + Math.sin(this.titleTime * 0.35) * 0.25,
      target.z + Math.cos(this.titleAngle) * radius,
    );
    if (immediate) {
      this.camera.position.copy(desired);
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-2.4 * dt));
    }
    this.camera.lookAt(target);
  }

  updateCamera(dt) {
    const look = this.input.consumeLook();
    this.cameraYaw -= look.x * 0.00225;
    this.cameraPitch = clamp(this.cameraPitch + look.y * 0.0019, -0.12, 0.94);

    const target = this.tmpVec.set(this.player.position.x, this.player.position.y + 1.58, this.player.position.z);
    const cos = Math.cos(this.cameraPitch);
    const desired = this.tmpVec2.set(
      target.x + Math.sin(this.cameraYaw) * cos * this.cameraDistance,
      target.y + Math.sin(this.cameraPitch) * this.cameraDistance + 0.3,
      target.z + Math.cos(this.cameraYaw) * cos * this.cameraDistance,
    );

    const clipped = this.world.clipCamera(target, desired);
    const groundY = this.world.heightAt(clipped.x, clipped.z) + 0.62;
    if (clipped.y < groundY) clipped.y = groundY;

    this.camera.position.x = damp(this.camera.position.x, clipped.x, 16, dt);
    this.camera.position.y = damp(this.camera.position.y, clipped.y, 16, dt);
    this.camera.position.z = damp(this.camera.position.z, clipped.z, 16, dt);

    if (this.cameraShake > 0.001) {
      const strength = this.cameraShake * 0.22;
      this.camera.position.x += (Math.random() - 0.5) * strength;
      this.camera.position.y += (Math.random() - 0.5) * strength;
      this.camera.position.z += (Math.random() - 0.5) * strength;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8);
    }

    this.camera.lookAt(target);
  }

  shakeCamera(amount) {
    this.cameraShake = Math.min(1.3, this.cameraShake + amount);
  }

  getAimDirection(origin) {
    const forward = this.tmpVec3.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    let bestCenter = null;
    let bestScore = -Infinity;
    for (const enemy of this.enemies.enemies) {
      if (enemy.dead) continue;
      const center = enemy.getCenter(new THREE.Vector3());
      const to = center.clone().sub(origin);
      const distance = to.length();
      if (distance > 38 || distance < 0.1) continue;
      to.normalize();
      const dot = to.dot(forward);
      if (dot < 0.48) continue;
      const score = dot * 2.2 - distance / 60;
      if (score > bestScore) {
        bestScore = score;
        bestCenter = center;
      }
    }
    if (bestCenter) {
      return bestCenter.sub(origin).normalize();
    }
    return forward.clone();
  }

  castNova() {
    const position = this.player.position.clone();
    this.effects.spawnRing(position.clone().add(new THREE.Vector3(0, 0.12, 0)), 0xffd27a, 9.5, 0.72, false, 0.32);
    this.effects.spawnRing(position.clone().add(new THREE.Vector3(0, 0.15, 0)), 0x9b7cff, 7.4, 0.58, false, 0.25);
    this.effects.spawnBurst(
      position.clone().add(new THREE.Vector3(0, 1.2, 0)),
      0xffcf7a,
      48,
      10,
      0.22,
      0.9,
      2,
    );
    this.effects.spawnLightFlash(position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xffc45c, 48, 0.6, 24);
    this.audio.nova();
    this.shakeCamera(0.9);

    const radius = 8.6;
    for (const enemy of this.enemies.enemies) {
      if (enemy.dead) continue;
      const dx = enemy.root.position.x - position.x;
      const dz = enemy.root.position.z - position.z;
      if (dx * dx + dz * dz <= radius * radius) {
        enemy.takeDamage(58, position, this);
      }
    }
  }

  updateInteractions() {
    const player = this.player;
    const wandDx = player.position.x - this.world.wandPos.x;
    const wandDz = player.position.z - this.world.wandPos.z;
    const wandDistance = Math.hypot(wandDx, wandDz);
    const portalDx = player.position.x - this.world.portalPos.x;
    const portalDz = player.position.z - this.world.portalPos.z;
    const portalDistance = Math.hypot(portalDx, portalDz);

    let prompt = '';
    if (!player.hasWand && wandDistance < 3.9) {
      prompt = 'รับคทาแห่งเงามืด';
    } else if (portalDistance < 4.8) {
      prompt = player.hasWand ? 'ก้าวเข้าสู่ดินแดนถัดไป' : 'ประตูถูกผนึก — ต้องมีคทา';
    }
    this.hud.setPrompt(prompt);

    if (this.input.wasPressed('KeyE')) {
      if (!player.hasWand && wandDistance < 3.9) {
        this.onWandPickup();
      } else if (portalDistance < 4.8) {
        if (player.hasWand) {
          this.winGame();
        } else {
          this.audio.denied();
          this.hud.toast('ประตูไม่ยอมเปิด', 'เจ้ายังไม่มีคทาแห่งเงามืด', 'warning', 2200);
        }
      }
    }
  }

  onWandPickup() {
    if (this.player.hasWand) return;
    this.phase = 2;
    this.world.collectWand();
    this.world.setPhase(2);
    this.player.pickupWand();
    this.player.heal(18);
    this.player.mana = this.player.maxMana;
    this.enemies.startPhase2(this.player);
    this.hud.setPhase(2);
    this.hud.flash('phase');
    this.audio.setPhase(2);
    this.audio.portal();
    this.shakeCamera(1.2);
    this.effects.spawnBurst(
      this.world.wandPos.clone().add(new THREE.Vector3(0, 3.2, 0)),
      0xffd27a,
      65,
      10,
      0.25,
      1.2,
      2,
    );
    this.effects.spawnRing(
      this.world.wandPos.clone().add(new THREE.Vector3(0, 0.15, 0)),
      0xffc45c,
      11,
      1.1,
      false,
      0.32,
    );
    this.effects.spawnLightFlash(
      this.world.wandPos.clone().add(new THREE.Vector3(0, 3, 0)),
      0xffb02e,
      70,
      1.2,
      32,
    );
    this.hud.toast('คทาแห่งเงามืดตื่นขึ้น', 'ป่าเปลี่ยนร่าง... ฝ่าวงล้อมไปยังประตูมิติ!', 'danger', 5200);
  }

  winGame() {
    if (this.state !== 'playing') return;
    this.state = 'ended';
    this.input.exitLock();
    this.hud.flash('victory');
    this.audio.portal();
    setTimeout(() => this.audio.victory(), 500);
    this.effects.spawnBurst(
      this.world.portalPos.clone().add(new THREE.Vector3(0, 5.8, 0)),
      0xff6be0,
      70,
      12,
      0.28,
      1.4,
      1,
    );
    this.hud.showEnd({
      victory: true,
      reason: 'เจ้านำคทาแห่งเงามืดผ่านประตูไปได้สำเร็จ ดินแดนถัดไปรออยู่',
      stats: {
        timeLeft: this.timeLeft,
        kills: this.stats.kills,
        distance: this.player.distanceTravelled,
      },
    });
  }

  onPlayerDeath(reason) {
    if (this.state !== 'playing') return;
    this.state = 'ended';
    this.input.exitLock();
    this.hud.flash('defeat');
    this.audio.death();
    const hasWand = this.player.hasWand;
    let endReason;
    if (reason === 'time') {
      endReason = hasWand
        ? 'เจ้าสายเกินไป ประตูมิติปิดผนึกก่อนเจ้าจะก้าวผ่าน เงามืดจึงกลืนกินทั้งป่า'
        : 'พิธีกรรมสำเร็จก่อนเจ้าจะได้คทา เงามืดกลืนกินป่าทั้งผืน';
    } else {
      endReason = hasWand
        ? 'เจ้าล้มลงใต้เงามืดก่อนนำคทาแห่งเงามืดไปถึงประตูมิติ'
        : 'เจ้าล้มลงในเงามืดก่อนจะได้คทาแห่งเงามืด';
    }
    this.hud.showEnd({
      victory: false,
      reason: endReason,
      stats: {
        timeLeft: this.timeLeft,
        kills: this.stats.kills,
        distance: this.player.distanceTravelled,
      },
    });
  }

  timeOut() {
    if (this.state !== 'playing') return;
    this.player.collapse();
    this.onPlayerDeath('time');
  }

  updateHUD() {
    const player = this.player;
    this.hud.setTimer(this.timeLeft, this.phase);
    this.hud.setVitals(player.health, player.mana, player.stamina);
    this.hud.setSpells(
      player.hasWand,
      player.boltCooldown,
      player.boltMaxCooldown,
      player.novaCooldown,
      player.novaMaxCooldown,
    );
    this.hud.setReticle(player.hasWand);

    const target = player.hasWand ? this.world.portalPos : this.world.wandPos;
    const dx = target.x - player.position.x;
    const dz = target.z - player.position.z;
    const distance = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, -dz);
    let relative = bearing + this.cameraYaw;
    relative = Math.atan2(Math.sin(relative), Math.cos(relative));
    this.hud.setCompass(relative, distance);

    if (this.phase === 1) {
      this.hud.setObjective(
        'ตามหาคทาแห่งเงามืด',
        'ไปให้ถึงแท่นบูชาในป่าก่อนพิธีกรรมสำเร็จ',
        distance,
        'คทา',
      );
    } else {
      this.hud.setObjective(
        'นำคทาไปยังประตูมิติ',
        'ฝ่าวงล้อมศัตรูแล้วก้าวผ่านประตู',
        distance,
        'ประตูมิติ',
      );
    }
    this.hud.lowTime(this.timeLeft <= 30 && this.timeLeft > 0);
  }

  handleWarnings() {
    if (!this.warned[60] && this.timeLeft <= 60) {
      this.warned[60] = true;
      this.audio.tick();
      this.hud.toast('เหลือเวลา 1 นาที', 'พิธีกรรมใกล้สำเร็จมากขึ้น', 'warning', 2400);
    }
    if (!this.warned[30] && this.timeLeft <= 30) {
      this.warned[30] = true;
      this.audio.tick();
      this.hud.toast('เหลือเวลา 30 วินาที', this.phase === 1 ? 'เจ้าต้องรีบไปเอาไม้คทา!' : 'วิ่งไปที่ประตูมิติ!', 'danger', 2600);
    }
    if (!this.warned[10] && this.timeLeft <= 10) {
      this.warned[10] = true;
      this.audio.tick();
      this.hud.toast('10 วินาทีสุดท้าย', 'อย่าหยุด!', 'danger', 1800);
    }
  }

  animate() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;

    if (this.state === 'playing') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.timeOut();
      }

      if (this.state === 'playing') {
        this.player.update(dt, this.time);
        if (this.state === 'playing') {
          this.enemies.update(dt, this);
          this.effects.update(dt, this);
          this.world.update(dt, this.time, this.player);
          this.updateCamera(dt);
          this.updateHUD();
          this.updateInteractions();
          this.handleWarnings();
          this.audio.update(dt, this.timeLeft);

          if (this.input.wasPressed('KeyM')) {
            this.hud.setMute(this.audio.toggleMute());
          }
          if (this.input.wasPressed('Escape')) {
            this.pauseGame();
          }
        }
      }
    } else if (this.state === 'paused') {
      this.world.update(dt, this.time, this.player);
    } else if (this.state === 'title') {
      this.world.update(dt, this.time, this.player);
      this.updateTitleCamera(dt);
    } else if (this.state === 'ended') {
      if (this.player.dead) this.player.updateDeath(dt);
      this.effects.update(dt, this);
      this.world.update(dt, this.time, this.player);
    }

    this.composer.render();
    this.input.endFrame();
  }
}

const game = new Game();
window.__game = game;
