import * as THREE from 'three';
import { clamp, damp, dampAngle, getGlowTexture } from './utils.js';

export class Player {
  constructor(scene, world, game) {
    this.scene = scene;
    this.world = world;
    this.game = game;
    this.position = world.spawnPos.clone();
    this.velocity = new THREE.Vector3();
    this.radius = 0.55;
    this.rotation = Math.PI;
    this.targetRotation = Math.PI;
    this.health = 100;
    this.maxHealth = 100;
    this.mana = 100;
    this.maxMana = 100;
    this.stamina = 100;
    this.maxStamina = 100;
    this.hasWand = false;
    this.dead = false;
    this.deathTime = 0;
    this.grounded = true;
    this.jumpVelocity = 0;
    this.jumpOffset = 0;
    this.walkPhase = 0;
    this.castPose = 0;
    this.invulnerable = 0;
    this.boltCooldown = 0;
    this.boltMaxCooldown = 0.22;
    this.novaCooldown = 0;
    this.novaMaxCooldown = 6;
    this.boltCost = 8;
    this.novaCost = 34;
    this.staminaDelay = 0;
    this.exhausted = false;
    this.hintTimer = 0;
    this.manaHintTimer = 0;
    this.distanceTravelled = 0;
    this.sprinting = false;
    this.aimTimer = 0;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.rotation;
    this.model = new THREE.Group();
    this.group.add(this.model);
    this.scene.add(this.group);
    this.buildModel();
  }

  buildModel() {
    const robeMat = new THREE.MeshStandardMaterial({
      color: 0x2a1c4b,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: true,
    });
    const robeDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1b1232,
      roughness: 0.95,
      flatShading: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x9c7a45,
      roughness: 0.45,
      metalness: 0.45,
      flatShading: true,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc69872,
      roughness: 0.82,
      flatShading: true,
    });
    const beardMat = new THREE.MeshStandardMaterial({
      color: 0xd8d1c1,
      roughness: 1,
      flatShading: true,
    });
    const hatMat = new THREE.MeshStandardMaterial({
      color: 0x1d1338,
      roughness: 0.9,
      flatShading: true,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x161017,
      roughness: 0.95,
      flatShading: true,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xffd36a,
      emissive: 0xffb02e,
      emissiveIntensity: 2.5,
      roughness: 0.2,
    });

    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.83, 1.56, 8), robeMat);
    robe.position.y = 0.8;
    this.model.add(robe);

    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), robeDarkMat);
    shoulders.position.y = 1.48;
    shoulders.scale.set(1.15, 0.7, 0.8);
    this.model.add(shoulders);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.045, 6, 16), trimMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.05;
    this.model.add(belt);

    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), trimMat);
    clasp.position.set(0, 1.05, 0.43);
    this.model.add(clasp);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), skinMat);
    head.position.y = 1.85;
    this.model.add(head);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 6), skinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.82, 0.28);
    this.model.add(nose);

    const eyeLeft = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), eyeMat);
    eyeLeft.position.set(-0.1, 1.9, 0.25);
    const eyeRight = eyeLeft.clone();
    eyeRight.position.x = 0.1;
    this.model.add(eyeLeft, eyeRight);

    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.48, 7), beardMat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, 1.6, 0.18);
    this.model.add(beard);

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.055, 14), hatMat);
    brim.position.y = 2.13;
    brim.rotation.z = -0.025;
    this.model.add(brim);

    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.98, 12), hatMat);
    hat.position.set(0.02, 2.62, 0);
    hat.rotation.z = 0.07;
    this.model.add(hat);

    const hatTip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 6), hatMat);
    hatTip.position.set(-0.014, 3.105, 0);
    this.model.add(hatTip);

    // Arms are pivoted at the shoulders so they can swing and cast.
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.54, 1.5, 0);
    const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.68, 7), robeMat);
    leftSleeve.position.y = -0.33;
    this.leftArm.add(leftSleeve);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), skinMat);
    leftHand.position.y = -0.72;
    this.leftArm.add(leftHand);
    this.leftArm.rotation.z = -0.16;
    this.model.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.54, 1.5, 0);
    const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.68, 7), robeMat);
    rightSleeve.position.y = -0.33;
    this.rightArm.add(rightSleeve);
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), skinMat);
    rightHand.position.y = -0.72;
    this.rightArm.add(rightHand);
    this.rightArm.rotation.z = 0.16;
    this.model.add(this.rightArm);

    const bootLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.25, 6), bootMat);
    bootLeft.position.set(-0.23, 0.12, 0.08);
    const bootRight = bootLeft.clone();
    bootRight.position.x = 0.23;
    this.model.add(bootLeft, bootRight);

    // Wand, hidden until the player retrieves it.
    this.wandGroup = new THREE.Group();
    this.wandGroup.position.set(0, -0.76, 0.06);
    this.wandGroup.rotation.x = Math.PI / 2 - 0.34;
    this.wandGroup.rotation.z = -0.08;
    const handleMat = new THREE.MeshStandardMaterial({
      color: 0x33221b,
      roughness: 0.55,
      metalness: 0.2,
      flatShading: true,
    });
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0x8d6b3f,
      roughness: 0.4,
      metalness: 0.4,
      flatShading: true,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xffab2e,
      emissiveIntensity: 2.2,
      roughness: 0.22,
      metalness: 0.65,
    });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 0.78, 7), handleMat);
    handle.position.y = 0.4;
    this.wandGroup.add(handle);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.58, 7), shaftMat);
    shaft.position.y = 1.06;
    this.wandGroup.add(shaft);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 12), goldMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.32;
    this.wandGroup.add(collar);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), goldMat);
    orb.position.y = 1.47;
    this.wandGroup.add(orb);
    this.wandOrb = orb;
    this.wandOrbLight = new THREE.PointLight(0xffc45c, 6, 7, 2);
    this.wandOrbLight.position.y = 1.47;
    this.wandGroup.add(this.wandOrbLight);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0xffcf7a,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    glow.position.y = 1.47;
    glow.scale.setScalar(1.15);
    this.wandGroup.add(glow);
    this.wandGlow = glow;
    this.wandGroup.visible = false;
    this.rightArm.add(this.wandGroup);

    this.model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  update(dt, time) {
    if (this.dead) {
      this.updateDeath(dt);
      return;
    }

    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.boltCooldown = Math.max(0, this.boltCooldown - dt);
    this.novaCooldown = Math.max(0, this.novaCooldown - dt);
    this.hintTimer = Math.max(0, this.hintTimer - dt);
    this.manaHintTimer = Math.max(0, this.manaHintTimer - dt);
    this.castPose = Math.max(0, this.castPose - dt * 4.2);

    this.mana = Math.min(this.maxMana, this.mana + 10.5 * dt);

    const input = this.game.input;
    const yaw = this.game.cameraYaw;
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const forwardInput = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
    const sideInput = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);
    const wish = new THREE.Vector3();
    wish.addScaledVector(forward, forwardInput);
    wish.addScaledVector(right, sideInput);
    const moving = wish.lengthSq() > 0.01;
    if (moving) wish.normalize();

    const wantsSprint = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && moving && !this.exhausted;
    this.sprinting = wantsSprint && this.stamina > 0;

    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - 23 * dt);
      this.staminaDelay = 0.55;
      if (this.stamina <= 0) this.exhausted = true;
    } else {
      this.staminaDelay = Math.max(0, this.staminaDelay - dt);
      if (this.staminaDelay <= 0) {
        this.stamina = Math.min(this.maxStamina, this.stamina + 17 * dt);
        if (this.exhausted && this.stamina > 24) this.exhausted = false;
      }
    }

    const speed = this.sprinting ? 9.7 : 5.3;
    const accel = moving ? 15 : 20;
    this.velocity.x = damp(this.velocity.x, wish.x * speed, accel, dt);
    this.velocity.z = damp(this.velocity.z, wish.z * speed, accel, dt);

    if (input.wasPressed('Space') && this.grounded) {
      this.jumpVelocity = 6.4;
      this.grounded = false;
    }
    if (!this.grounded) {
      this.jumpVelocity -= 20 * dt;
      this.jumpOffset += this.jumpVelocity * dt;
      if (this.jumpOffset <= 0) {
        this.jumpOffset = 0;
        this.jumpVelocity = 0;
        this.grounded = true;
      }
    }

    const oldX = this.position.x;
    const oldZ = this.position.z;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.world.resolveCollisions(this.position, this.radius);
    this.position.y = this.world.heightAt(this.position.x, this.position.z) + this.jumpOffset;
    this.distanceTravelled += Math.hypot(this.position.x - oldX, this.position.z - oldZ);

    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontalSpeed > 0.55) {
      this.targetRotation = Math.atan2(this.velocity.x, this.velocity.z);
    } else if (this.hasWand && (input.isMouseDown(0) || this.castPose > 0.2)) {
      this.targetRotation = Math.atan2(forward.x, forward.z);
    }
    this.rotation = dampAngle(this.rotation, this.targetRotation, 13, dt);
    this.group.rotation.y = this.rotation;
    this.group.position.copy(this.position);

    // Movement and spell animation.
    this.walkPhase += dt * (4 + horizontalSpeed * 1.8);
    const moveAmount = clamp(horizontalSpeed / 7, 0, 1);
    const bob = Math.abs(Math.sin(this.walkPhase)) * 0.045 * moveAmount;
    const breathe = Math.sin(time * 1.7) * 0.008;
    this.model.position.y = bob + breathe;
    this.model.rotation.x = damp(this.model.rotation.x, this.sprinting ? 0.09 : 0, 8, dt);

    const swing = Math.sin(this.walkPhase) * 0.48 * moveAmount;
    const rightBase = this.hasWand ? -0.58 : 0;
    this.leftArm.rotation.x = damp(this.leftArm.rotation.x, -swing, 14, dt);
    this.rightArm.rotation.x = damp(
      this.rightArm.rotation.x,
      rightBase + swing + this.castPose * -1.05,
      15,
      dt,
    );
    this.leftArm.rotation.z = -0.16 - Math.abs(swing) * 0.05;
    this.rightArm.rotation.z = 0.16 + (this.hasWand ? 0.12 : 0);

    if (this.hasWand) {
      const pulse = 0.85 + Math.sin(time * 5.5) * 0.15;
      this.wandGlow.scale.setScalar(0.95 + pulse * 0.28);
      this.wandOrb.material.emissiveIntensity = 1.9 + pulse * 1.2;
      this.wandOrbLight.intensity = 4.5 + pulse * 3.2;
    }

    if (this.invulnerable > 0) {
      this.model.visible = Math.floor(this.invulnerable * 22) % 2 === 0;
    } else {
      this.model.visible = true;
    }

    // Spell input.
    if (this.hasWand && input.isMouseDown(0)) {
      this.tryCastBolt();
    }
    if (input.wasMousePressed(2)) {
      this.tryCastNova();
    }
    if (!this.hasWand && (input.wasMousePressed(0) || input.wasMousePressed(2))) {
      this.showNoWandHint();
    }

    this.aimTimer = Math.max(0, this.aimTimer - dt);
  }

  updateDeath(dt) {
    this.deathTime += dt;
    this.model.rotation.z = damp(this.model.rotation.z, -Math.PI / 2.2, 4.5, dt);
    this.model.position.y = -Math.min(0.5, this.deathTime * 0.2);
    this.model.visible = true;
  }

  showNoWandHint() {
    if (this.hintTimer > 0) return;
    this.hintTimer = 4;
    this.game.audio.denied();
    this.game.hud.toast('ยังร่ายเวทไม่ได้', 'เจ้าต้องไปเอาไม้คทาที่แท่นบูชาก่อน', 'warning', 2400);
  }

  tryCastBolt() {
    if (!this.hasWand) {
      this.showNoWandHint();
      return;
    }
    if (this.boltCooldown > 0) return;
    if (this.mana < this.boltCost) {
      if (this.manaHintTimer <= 0) {
        this.manaHintTimer = 2.5;
        this.game.audio.denied();
        this.game.hud.toast('พลังเวทไม่พอ', 'รอให้มานาฟื้นตัวหรือเก็บเศษมานา', 'warning', 1600);
      }
      return;
    }
    this.mana -= this.boltCost;
    this.boltCooldown = this.boltMaxCooldown;
    this.castPose = 1;
    this.aimTimer = 0.25;
    const origin = this.getWandTip(new THREE.Vector3());
    const direction = this.game.getAimDirection(origin);
    this.game.effects.spawnPlayerBolt(origin, direction, 27);
    this.game.audio.cast();
    this.game.shakeCamera(0.1);
  }

  tryCastNova() {
    if (!this.hasWand) {
      this.showNoWandHint();
      return;
    }
    if (this.novaCooldown > 0) return;
    if (this.mana < this.novaCost) {
      if (this.manaHintTimer <= 0) {
        this.manaHintTimer = 2.5;
        this.game.audio.denied();
        this.game.hud.toast('พลังเวทไม่พอ', 'ต้องใช้ 34 มานาเพื่อปล่อยคลื่นเวท', 'warning', 1600);
      }
      return;
    }
    this.mana -= this.novaCost;
    this.novaCooldown = this.novaMaxCooldown;
    this.castPose = 1;
    this.game.castNova();
  }

  getCenter(target = new THREE.Vector3()) {
    return target.set(this.position.x, this.position.y + 1.12, this.position.z);
  }

  getWandTip(target = new THREE.Vector3()) {
    if (!this.hasWand) return this.getCenter(target);
    this.wandOrb.getWorldPosition(target);
    return target;
  }

  pickupWand() {
    if (this.hasWand) return;
    this.hasWand = true;
    this.wandGroup.visible = true;
    this.wandOrbLight.visible = true;
    this.castPose = 1;
    this.game.audio.pickup();
  }

  takeDamage(amount, sourcePosition = null) {
    if (this.dead || this.invulnerable > 0) return;
    this.health = Math.max(0, this.health - amount);
    this.invulnerable = 0.72;
    this.game.hud.damage();
    this.game.audio.hurt();
    this.game.shakeCamera(0.55);
    if (sourcePosition) {
      const dx = this.position.x - sourcePosition.x;
      const dz = this.position.z - sourcePosition.z;
      const length = Math.hypot(dx, dz) || 1;
      this.velocity.x += (dx / length) * 3.2;
      this.velocity.z += (dz / length) * 3.2;
    }
    if (this.health <= 0) {
      this.die();
    }
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  addMana(amount) {
    this.mana = Math.min(this.maxMana, this.mana + amount);
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.deathTime = 0;
    this.velocity.set(0, 0, 0);
    this.game.onPlayerDeath('slain');
  }

  collapse() {
    if (this.dead) return;
    this.dead = true;
    this.deathTime = 0;
    this.velocity.set(0, 0, 0);
  }
}
