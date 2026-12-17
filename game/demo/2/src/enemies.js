import * as THREE from 'three';
import { clamp, damp, dampAngle, getGlowTexture, randomRange } from './utils.js';

const ENEMY_TYPES = {
  shade: {
    maxHealth: 42,
    speed: 2.05,
    damage: 5,
    aggroRange: 10.5,
    attackRange: 1.9,
    attackCooldown: 2.3,
    radius: 0.55,
    hitRadius: 0.72,
    height: 1.75,
    centerHeight: 1.0,
    hover: 0.22,
    bodyColor: 0x293c63,
    eyeColor: 0x7fe8ff,
    ranged: false,
    scale: 1,
    dropChance: 0.22,
  },
  wraith: {
    maxHealth: 74,
    speed: 3.05,
    damage: 9,
    aggroRange: 19,
    attackRange: 1.9,
    attackCooldown: 2.1,
    radius: 0.65,
    hitRadius: 0.88,
    height: 2.65,
    centerHeight: 1.35,
    hover: 0.48,
    bodyColor: 0x4c1f45,
    eyeColor: 0xff3f5c,
    ranged: true,
    rangedRange: 25,
    preferredDistance: 12.5,
    projectileSpeed: 11,
    scale: 1,
    dropChance: 0.38,
  },
  stalker: {
    maxHealth: 56,
    speed: 5.6,
    damage: 8,
    aggroRange: 20,
    attackRange: 2.1,
    attackCooldown: 1.35,
    radius: 0.65,
    hitRadius: 0.78,
    height: 1.45,
    centerHeight: 0.8,
    hover: 0,
    bodyColor: 0x2b1526,
    eyeColor: 0xff4038,
    ranged: false,
    scale: 1,
    dropChance: 0.3,
  },
  brute: {
    maxHealth: 178,
    speed: 2.55,
    damage: 19,
    aggroRange: 17,
    attackRange: 2.8,
    attackCooldown: 2.7,
    radius: 1.05,
    hitRadius: 1.28,
    height: 2.95,
    centerHeight: 1.55,
    hover: 0,
    bodyColor: 0x3d202f,
    eyeColor: 0xff5b32,
    ranged: false,
    scale: 1.2,
    dropChance: 0.55,
  },
};

let glowTexture = null;

function glow() {
  if (!glowTexture) glowTexture = getGlowTexture();
  return glowTexture;
}

export class Enemy {
  constructor(scene, world, effects, game, type, position, phase = 1, startAggro = false) {
    this.scene = scene;
    this.world = world;
    this.effects = effects;
    this.game = game;
    this.type = type;
    this.config = { ...ENEMY_TYPES[type] };
    this.phase = phase;
    this.maxHealth = this.config.maxHealth;
    this.health = this.maxHealth;
    this.speed = this.config.speed;
    this.damage = this.config.damage;
    this.aggroRange = this.config.aggroRange;
    this.attackRange = this.config.attackRange;
    this.radius = this.config.radius;
    this.hitRadius = this.config.hitRadius;
    this.centerHeight = this.config.centerHeight;
    this.attackCooldown = this.config.attackCooldown;
    this.attackTimer = Math.random() * 1.4;
    this.dead = false;
    this.removed = false;
    this.dying = 0;
    this.aggro = startAggro;
    this.hitFlash = 0;
    this.wasFlashing = false;
    this.attackAnim = 0;
    this.castAnim = 0;
    this.timeOffset = Math.random() * 10;
    this.strafeDirection = Math.random() > 0.5 ? 1 : -1;
    this.knockback = new THREE.Vector3();
    this.materials = [];
    this.bodyMaterials = [];
    this.eyeMaterial = null;
    this.seed = Math.random() * 10;

    this.root = new THREE.Group();
    this.root.position.copy(position);
    this.root.position.y = world.heightAt(position.x, position.z);
    this.home = position.clone();
    this.home.y = world.heightAt(position.x, position.z);
    this.scene.add(this.root);

    this.model = new THREE.Group();
    this.model.scale.setScalar(this.config.scale);
    this.root.add(this.model);

    this.buildModel();
    this.buildAura();
    this.buildHealthBar();

    this.aura.visible = phase === 2;
    if (startAggro) this.healthBar.visible = true;
    if (phase === 2) this.applyPhaseAppearance();
  }

  makeMaterial(color, options = {}) {
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: options.roughness ?? 0.9,
      metalness: options.metalness ?? 0.02,
      flatShading: true,
      emissive: options.emissive ?? 0x000000,
      emissiveIntensity: options.emissiveIntensity ?? 0,
      transparent: options.transparent ?? false,
      opacity: options.opacity ?? 1,
    });
    material.userData.baseEmissive = material.emissive.getHex();
    material.userData.baseEmissiveIntensity = material.emissiveIntensity;
    this.materials.push(material);
    return material;
  }

  addBodyMaterial(material) {
    this.bodyMaterials.push(material);
    return material;
  }

  buildModel() {
    if (this.type === 'shade') this.buildShade();
    if (this.type === 'wraith') this.buildWraith();
    if (this.type === 'stalker') this.buildStalker();
    if (this.type === 'brute') this.buildBrute();
  }

  buildShade() {
    const bodyMat = this.addBodyMaterial(this.makeMaterial(this.config.bodyColor, { roughness: 0.88 }));
    const darkMat = this.addBodyMaterial(this.makeMaterial(0x111827, { roughness: 1 }));
    this.eyeMaterial = this.makeMaterial(this.config.eyeColor, {
      emissive: this.config.eyeColor,
      emissiveIntensity: 2.8,
      roughness: 0.2,
    });

    const body = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.35, 7), bodyMat);
    body.position.y = 0.8;
    this.model.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 9, 7), darkMat);
    head.position.y = 1.5;
    this.model.add(head);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.58, 7), bodyMat);
    hood.position.y = 1.72;
    this.model.add(hood);

    const eyeGeo = new THREE.SphereGeometry(0.04, 6, 5);
    const eyeLeft = new THREE.Mesh(eyeGeo, this.eyeMaterial);
    eyeLeft.position.set(-0.09, 1.53, 0.245);
    const eyeRight = eyeLeft.clone();
    eyeRight.position.x = 0.09;
    this.model.add(eyeLeft, eyeRight);

    const armGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.55, 5);
    const leftArm = new THREE.Mesh(armGeo, bodyMat);
    leftArm.position.set(-0.42, 1.05, 0.08);
    leftArm.rotation.z = 0.6;
    const rightArm = leftArm.clone();
    rightArm.position.x = 0.42;
    rightArm.rotation.z = -0.6;
    this.model.add(leftArm, rightArm);

    const wisp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow(),
        color: this.config.eyeColor,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    wisp.position.y = 1.05;
    wisp.scale.setScalar(2.2);
    this.model.add(wisp);
  }

  buildWraith() {
    const bodyMat = this.addBodyMaterial(this.makeMaterial(this.config.bodyColor, { roughness: 0.82 }));
    const darkMat = this.addBodyMaterial(this.makeMaterial(0x160c1c, { roughness: 1 }));
    this.eyeMaterial = this.makeMaterial(this.config.eyeColor, {
      emissive: this.config.eyeColor,
      emissiveIntensity: 3.3,
      roughness: 0.2,
    });

    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.72, 2.15, 8), bodyMat);
    cloak.position.y = 1.1;
    this.model.add(cloak);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 9, 7), darkMat);
    head.position.y = 2.15;
    this.model.add(head);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.47, 0.85, 7), bodyMat);
    hood.position.y = 2.42;
    this.model.add(hood);

    const eyeGeo = new THREE.SphereGeometry(0.05, 6, 5);
    const eyeLeft = new THREE.Mesh(eyeGeo, this.eyeMaterial);
    eyeLeft.position.set(-0.1, 2.16, 0.27);
    const eyeRight = eyeLeft.clone();
    eyeRight.position.x = 0.1;
    this.model.add(eyeLeft, eyeRight);

    const armGeo = new THREE.CylinderGeometry(0.075, 0.12, 0.9, 5);
    this.leftArm = new THREE.Mesh(armGeo, bodyMat);
    this.leftArm.position.set(-0.6, 1.5, 0.06);
    this.leftArm.rotation.z = 0.48;
    this.rightArm = this.leftArm.clone();
    this.rightArm.position.x = 0.6;
    this.rightArm.rotation.z = -0.48;
    this.model.add(this.leftArm, this.rightArm);

    for (let i = 0; i < 4; i += 1) {
      const tatter = new THREE.Mesh(new THREE.ConeGeometry(0.12 + i * 0.025, 0.65 + (i % 2) * 0.2, 5), darkMat);
      tatter.position.set(-0.35 + i * 0.23, 0.2, (i % 2 === 0 ? 0.16 : -0.1));
      tatter.rotation.z = Math.PI + (i - 1.5) * 0.1;
      this.model.add(tatter);
    }

    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow(),
        color: this.config.eyeColor,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    aura.position.y = 1.4;
    aura.scale.setScalar(3.1);
    this.model.add(aura);
  }

  buildStalker() {
    const bodyMat = this.addBodyMaterial(this.makeMaterial(this.config.bodyColor, { roughness: 0.95 }));
    const darkMat = this.addBodyMaterial(this.makeMaterial(0x0f0a12, { roughness: 1 }));
    this.eyeMaterial = this.makeMaterial(this.config.eyeColor, {
      emissive: this.config.eyeColor,
      emissiveIntensity: 3.4,
      roughness: 0.2,
    });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.92, 4, 7), bodyMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.73, -0.05);
    this.model.add(body);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), bodyMat);
    chest.position.set(0, 0.8, 0.32);
    chest.scale.set(1, 0.9, 0.8);
    this.model.add(chest);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), darkMat);
    head.position.set(0, 0.93, 0.75);
    head.scale.set(1, 0.8, 1.1);
    this.model.add(head);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 5), darkMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.84, 1.08);
    this.model.add(snout);

    const earGeo = new THREE.ConeGeometry(0.12, 0.34, 5);
    const earLeft = new THREE.Mesh(earGeo, bodyMat);
    earLeft.position.set(-0.19, 1.14, 0.69);
    earLeft.rotation.z = -0.25;
    const earRight = earLeft.clone();
    earRight.position.x = 0.19;
    earRight.rotation.z = 0.25;
    this.model.add(earLeft, earRight);

    const eyeGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const eyeLeft = new THREE.Mesh(eyeGeo, this.eyeMaterial);
    eyeLeft.position.set(-0.12, 0.97, 0.99);
    const eyeRight = eyeLeft.clone();
    eyeRight.position.x = 0.12;
    this.model.add(eyeLeft, eyeRight);

    const legGeo = new THREE.CylinderGeometry(0.065, 0.1, 0.62, 5);
    this.legs = [];
    const legOffsets = [
      [-0.27, 0.35],
      [0.27, 0.35],
      [-0.27, -0.35],
      [0.27, -0.35],
    ];
    legOffsets.forEach(([x, z], index) => {
      const leg = new THREE.Mesh(legGeo, darkMat);
      leg.position.set(x, 0.33, z);
      leg.rotation.z = x < 0 ? 0.1 : -0.1;
      this.legs.push(leg);
      this.model.add(leg);
    });

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 1.1, 5), darkMat);
    tail.position.set(0, 0.76, -0.92);
    tail.rotation.x = -1.05;
    this.model.add(tail);

    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow(),
        color: this.config.eyeColor,
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    aura.position.y = 0.8;
    aura.scale.setScalar(2.3);
    this.model.add(aura);
  }

  buildBrute() {
    const bodyMat = this.addBodyMaterial(this.makeMaterial(this.config.bodyColor, { roughness: 0.93 }));
    const darkMat = this.addBodyMaterial(this.makeMaterial(0x1b1018, { roughness: 1 }));
    const armorMat = this.addBodyMaterial(this.makeMaterial(0x514051, { roughness: 0.8, metalness: 0.15 }));
    this.eyeMaterial = this.makeMaterial(this.config.eyeColor, {
      emissive: this.config.eyeColor,
      emissiveIntensity: 3.5,
      roughness: 0.2,
    });

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 1.55, 7), bodyMat);
    torso.position.y = 1.65;
    this.model.add(torso);
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.35), armorMat);
    chestPlate.position.set(0, 1.85, 0.42);
    chestPlate.rotation.x = -0.08;
    this.model.add(chestPlate);
    const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), this.eyeMaterial);
    rune.position.set(0, 1.8, 0.61);
    this.model.add(rune);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), darkMat);
    head.position.y = 2.66;
    head.scale.set(1, 0.88, 0.9);
    this.model.add(head);

    const hornGeo = new THREE.ConeGeometry(0.12, 0.72, 5);
    const hornLeft = new THREE.Mesh(hornGeo, armorMat);
    hornLeft.position.set(-0.38, 2.95, 0.02);
    hornLeft.rotation.z = 0.55;
    hornLeft.rotation.x = -0.2;
    const hornRight = hornLeft.clone();
    hornRight.position.x = 0.38;
    hornRight.rotation.z = -0.55;
    this.model.add(hornLeft, hornRight);

    const eyeGeo = new THREE.SphereGeometry(0.055, 6, 5);
    const eyeLeft = new THREE.Mesh(eyeGeo, this.eyeMaterial);
    eyeLeft.position.set(-0.14, 2.68, 0.33);
    const eyeRight = eyeLeft.clone();
    eyeRight.position.x = 0.14;
    this.model.add(eyeLeft, eyeRight);

    const shoulderGeo = new THREE.SphereGeometry(0.42, 8, 6);
    const shoulderLeft = new THREE.Mesh(shoulderGeo, armorMat);
    shoulderLeft.position.set(-0.78, 2.12, 0);
    shoulderLeft.scale.set(1, 0.8, 1);
    const shoulderRight = shoulderLeft.clone();
    shoulderRight.position.x = 0.78;
    this.model.add(shoulderLeft, shoulderRight);

    const armGeo = new THREE.CylinderGeometry(0.2, 0.28, 1.3, 6);
    this.leftArm = new THREE.Mesh(armGeo, bodyMat);
    this.leftArm.position.set(-0.88, 1.55, 0.06);
    this.leftArm.rotation.z = 0.15;
    this.rightArm = this.leftArm.clone();
    this.rightArm.position.x = 0.88;
    this.rightArm.rotation.z = -0.15;
    this.model.add(this.leftArm, this.rightArm);

    const legGeo = new THREE.CylinderGeometry(0.22, 0.3, 0.95, 6);
    const legLeft = new THREE.Mesh(legGeo, darkMat);
    legLeft.position.set(-0.34, 0.48, 0);
    const legRight = legLeft.clone();
    legRight.position.x = 0.34;
    this.model.add(legLeft, legRight);

    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow(),
        color: this.config.eyeColor,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    aura.position.y = 1.6;
    aura.scale.setScalar(3.6);
    this.model.add(aura);
  }

  buildAura() {
    this.aura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow(),
        color: this.phase === 2 ? 0xff274b : this.config.eyeColor,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    this.aura.position.y = this.config.centerHeight;
    this.aura.scale.setScalar(this.type === 'brute' ? 4.6 : 3.3);
    this.aura.visible = this.phase === 2;
    this.model.add(this.aura);
  }

  buildHealthBar() {
    this.healthBar = new THREE.Group();
    this.healthBar.position.y = this.config.height + 0.58;
    this.healthBar.visible = false;
    const bgMat = new THREE.SpriteMaterial({
      color: 0x0b0710,
      transparent: true,
      opacity: 0.76,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const bg = new THREE.Sprite(bgMat);
    bg.scale.set(1.5, 0.13, 1);
    bg.renderOrder = 20;
    this.healthBar.add(bg);

    this.healthFillMat = new THREE.SpriteMaterial({
      color: 0x9bf0a8,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.healthFill = new THREE.Sprite(this.healthFillMat);
    this.healthFill.scale.set(1.36, 0.075, 1);
    this.healthFill.position.z = 0.01;
    this.healthFill.renderOrder = 21;
    this.healthBar.add(this.healthFill);
    this.root.add(this.healthBar);
  }

  applyPhaseAppearance() {
    this.aura.visible = true;
    this.aura.material.color.setHex(0xff274b);
    this.eyeMaterial.emissive.setHex(0xff243f);
    this.eyeMaterial.emissiveIntensity = 4;
    this.bodyMaterials.forEach((material) => {
      material.color.lerp(new THREE.Color(0x6b1f3f), 0.35);
    });
  }

  enrage() {
    if (this.phase === 2) return;
    this.phase = 2;
    this.maxHealth = Math.round(this.maxHealth * 1.65);
    this.health = this.maxHealth;
    this.speed *= 1.24;
    this.damage = Math.round(this.damage * 1.8);
    this.aggroRange += 6;
    this.aggro = true;
    this.healthBar.visible = true;
    this.applyPhaseAppearance();
    this.effects.spawnBurst(this.getCenter(new THREE.Vector3()), 0xff3555, 18, 4, 0.16, 0.7, 2);
  }

  getCenter(target = new THREE.Vector3()) {
    return target.set(this.root.position.x, this.root.position.y + this.config.centerHeight, this.root.position.z);
  }

  takeDamage(amount, fromPosition, game) {
    if (this.dead) return;
    this.health -= amount;
    this.hitFlash = 0.16;
    this.aggro = true;
    this.healthBar.visible = true;
    if (fromPosition) {
      const dx = this.root.position.x - fromPosition.x;
      const dz = this.root.position.z - fromPosition.z;
      const length = Math.hypot(dx, dz) || 1;
      this.knockback.x += (dx / length) * 2.6;
      this.knockback.z += (dz / length) * 2.6;
    }
    this.effects.spawnBurst(
      this.getCenter(new THREE.Vector3()),
      this.phase === 2 ? 0xff4e67 : this.config.eyeColor,
      9,
      3.5,
      0.14,
      0.4,
      3,
    );
    if (this.health <= 0) this.die(game);
  }

  die(game) {
    if (this.dead) return;
    this.dead = true;
    this.dying = 1.05;
    this.healthBar.visible = false;
    this.aggro = false;
    const center = this.getCenter(new THREE.Vector3());
    this.effects.spawnBurst(center, this.phase === 2 ? 0xff4258 : this.config.eyeColor, 34, 6.5, 0.2, 1.0, 3);
    this.effects.spawnRing(center.clone().add(new THREE.Vector3(0, -this.config.centerHeight + 0.1, 0)), this.phase === 2 ? 0xff4258 : this.config.eyeColor, 4.4, 0.55, false, 0.22);
    this.game.audio.enemyDie();
    this.game.stats.kills += 1;

    const roll = Math.random();
    if (roll < 0.2) {
      this.effects.spawnPickup(center, 'health');
    } else if (roll < 0.55) {
      this.effects.spawnPickup(center, 'mana');
    }
  }

  update(dt, game) {
    if (this.dead) {
      this.dying -= dt;
      const scale = Math.max(0.02, this.dying / 1.05);
      this.root.scale.setScalar(scale);
      this.root.position.y -= dt * 0.85;
      if (this.dying <= 0) {
        this.scene.remove(this.root);
        this.removed = true;
      }
      return;
    }

    this.hitFlash = Math.max(0, this.hitFlash - dt);
    const flashing = this.hitFlash > 0;
    if (flashing !== this.wasFlashing) {
      this.wasFlashing = flashing;
      this.materials.forEach((material) => {
        if (flashing) {
          material.emissive.setHex(0xffffff);
          material.emissiveIntensity = 2.2;
        } else {
          material.emissive.setHex(material.userData.baseEmissive);
          material.emissiveIntensity = material.userData.baseEmissiveIntensity;
        }
      });
    }

    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.attackAnim = Math.max(0, this.attackAnim - dt);
    this.castAnim = Math.max(0, this.castAnim - dt);

    const player = game.player;
    if (player.dead) {
      this.updateVisuals(dt, game.time);
      return;
    }

    const dx = player.position.x - this.root.position.x;
    const dz = player.position.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.001 ? dx / dist : 0;
    const dirZ = dist > 0.001 ? dz / dist : 0;

    if (!this.aggro && dist < this.aggroRange) {
      this.aggro = true;
      this.healthBar.visible = true;
    }

    let moveX = 0;
    let moveZ = 0;
    let desiredSpeed = this.speed;

    if (this.aggro) {
      if (this.config.ranged) {
        const preferred = this.config.preferredDistance;
        if (dist > preferred + 4) {
          moveX = dirX;
          moveZ = dirZ;
        } else if (dist < preferred - 3.5) {
          moveX = -dirX;
          moveZ = -dirZ;
        } else {
          moveX = -dirZ * this.strafeDirection;
          moveZ = dirX * this.strafeDirection;
          desiredSpeed = this.speed * 0.6;
        }
        if (dist < this.config.rangedRange && this.attackTimer <= 0) {
          this.rangedAttack(game, player);
        }
      } else {
        if (dist > this.attackRange * 0.82) {
          moveX = dirX;
          moveZ = dirZ;
        }
        if (dist <= this.attackRange && this.attackTimer <= 0) {
          this.meleeAttack(game, player);
        }
      }
    } else {
      const homeDx = this.home.x - this.root.position.x;
      const homeDz = this.home.z - this.root.position.z;
      const homeDist = Math.hypot(homeDx, homeDz);
      if (homeDist > 2.5) {
        moveX = homeDx / homeDist;
        moveZ = homeDz / homeDist;
        desiredSpeed = this.speed * 0.25;
      } else {
        moveX = Math.sin(game.time * 0.35 + this.timeOffset) * 0.3;
        moveZ = Math.cos(game.time * 0.28 + this.timeOffset) * 0.3;
        desiredSpeed = this.speed * 0.18;
      }
    }

    // Keep enemies from stacking on top of each other.
    for (const other of game.enemies.enemies) {
      if (other === this || other.dead) continue;
      const ox = this.root.position.x - other.root.position.x;
      const oz = this.root.position.z - other.root.position.z;
      const d2 = ox * ox + oz * oz;
      const min = this.radius + other.radius + 0.2;
      if (d2 > 0.0001 && d2 < min * min) {
        const d = Math.sqrt(d2);
        moveX += (ox / d) * 0.65;
        moveZ += (oz / d) * 0.65;
      }
    }

    const moveLength = Math.hypot(moveX, moveZ);
    if (moveLength > 0.001) {
      moveX /= moveLength;
      moveZ /= moveLength;
    }

    this.root.position.x += (moveX * desiredSpeed + this.knockback.x) * dt;
    this.root.position.z += (moveZ * desiredSpeed + this.knockback.z) * dt;
    this.knockback.multiplyScalar(Math.exp(-6 * dt));
    this.world.resolveCollisions(this.root.position, this.radius * 0.72);

    const groundY = this.world.heightAt(this.root.position.x, this.root.position.z);
    const bob = Math.sin(game.time * 2.1 + this.timeOffset) * (this.config.hover > 0 ? 0.1 : 0.035);
    this.root.position.y = groundY + this.config.hover + bob;

    if (this.aggro) {
      const targetRotation = Math.atan2(dx, dz);
      this.root.rotation.y = dampAngle(this.root.rotation.y, targetRotation, 7.5, dt);
    } else {
      this.root.rotation.y += dt * 0.08;
    }

    this.updateVisuals(dt, game.time);

    if (this.aggro) {
      this.healthBar.visible = true;
      const ratio = clamp(this.health / this.maxHealth, 0, 1);
      this.healthFill.scale.x = 1.36 * ratio;
      this.healthFill.position.x = -(1.36 * (1 - ratio)) / 2;
      const hue = this.phase === 2 ? ratio * 0.07 : ratio * 0.33;
      this.healthFillMat.color.setHSL(hue, 0.85, 0.58);
    }
  }

  updateVisuals(dt, time) {
    const lunge = this.attackAnim > 0 ? Math.sin((1 - this.attackAnim / 0.35) * Math.PI) * 0.28 : 0;
    this.model.position.z = lunge;
    if (this.type === 'stalker') {
      const walk = Math.sin(time * 9 + this.seed) * 0.32;
      this.legs[0].rotation.x = walk;
      this.legs[3].rotation.x = walk;
      this.legs[1].rotation.x = -walk;
      this.legs[2].rotation.x = -walk;
      this.model.position.y = Math.sin(time * 4.5 + this.seed) * 0.02;
    } else if (this.type === 'wraith') {
      this.leftArm.rotation.x = Math.sin(time * 1.6 + this.seed) * 0.13 - this.castAnim * 0.7;
      this.rightArm.rotation.x = -Math.sin(time * 1.6 + this.seed) * 0.13 - this.castAnim * 0.7;
      this.model.position.y = Math.sin(time * 1.8 + this.seed) * 0.08;
    } else if (this.type === 'brute') {
      this.leftArm.rotation.x = Math.sin(time * 1.2 + this.seed) * 0.08 - this.attackAnim * 0.8;
      this.rightArm.rotation.x = -Math.sin(time * 1.2 + this.seed) * 0.08 - this.attackAnim * 0.8;
    } else {
      this.model.position.y = Math.sin(time * 2 + this.seed) * 0.035;
    }
    this.aura.material.opacity = 0.16 + Math.sin(time * 2.2 + this.seed) * 0.05;
  }

  meleeAttack(game, player) {
    this.attackTimer = this.attackCooldown;
    this.attackAnim = 0.35;
    player.takeDamage(this.damage, this.root.position.clone());
    this.effects.spawnBurst(player.getCenter(new THREE.Vector3()), this.phase === 2 ? 0xff3555 : this.config.eyeColor, 14, 4, 0.13, 0.4, 2);
    game.audio.hit();
  }

  rangedAttack(game, player) {
    this.attackTimer = this.attackCooldown;
    this.castAnim = 0.5;
    const origin = this.getCenter(new THREE.Vector3());
    origin.y += 0.35;
    origin.x += Math.sin(this.root.rotation.y) * 0.45;
    origin.z += Math.cos(this.root.rotation.y) * 0.45;
    const target = player.getCenter(new THREE.Vector3());
    target.y += 0.15;
    this.effects.spawnEnemyBolt(origin, target, this.damage, this.config.projectileSpeed, this.phase === 2 ? 0xff3052 : 0xbf5cff);
    game.audio.tone(240, 0.22, 'sawtooth', 0.025, 90);
  }
}

export class EnemyManager {
  constructor(scene, world, effects, game) {
    this.scene = scene;
    this.world = world;
    this.effects = effects;
    this.game = game;
    this.enemies = [];
    this.phase = 1;
    this.spawnTimer = 0;
    this.maxAlive = 24;
  }

  spawn(type, position, phase = this.phase, startAggro = false) {
    const enemy = new Enemy(this.scene, this.world, this.effects, this.game, type, position, phase, startAggro);
    this.enemies.push(enemy);
    return enemy;
  }

  spawnPhase1() {
    this.phase = 1;
    const placements = [
      { t: 0.18, side: 7.5 },
      { t: 0.31, side: -8.5 },
      { t: 0.46, side: 7 },
      { t: 0.61, side: -7.5 },
      { t: 0.74, side: 6.5 },
      { t: 0.88, side: -6.5 },
    ];
    placements.forEach(({ t, side }) => {
      const position = this.world.getSpawnPointAlongPath(t, side);
      this.spawn('shade', position, 1, false);
    });
  }

  startPhase2(player) {
    this.phase = 2;
    this.enemies.forEach((enemy) => {
      if (!enemy.dead) enemy.enrage();
    });

    const types = ['wraith', 'stalker', 'wraith', 'stalker', 'brute', 'wraith', 'stalker', 'brute'];
    types.forEach((type, index) => {
      const angle = (index / types.length) * Math.PI * 2 + Math.random() * 0.25;
      const distance = 19 + Math.random() * 7;
      const x = player.position.x + Math.cos(angle) * distance;
      const z = player.position.z + Math.sin(angle) * distance;
      const position = new THREE.Vector3(x, 0, z);
      this.world.resolveCollisions(position, 1.1);
      position.y = this.world.heightAt(position.x, position.z);
      const enemy = this.spawn(type, position, 2, true);
      enemy.attackTimer = 2.1 + Math.random() * 1.6;
      this.effects.spawnSpawnPillar(position.clone(), type === 'brute' ? 0xff3b35 : 0x9d4bff);
      enemy.healthBar.visible = true;
    });

    this.spawnTimer = 10.5;
    this.maxAlive = 24;
  }

  update(dt, game) {
    for (const enemy of this.enemies) {
      enemy.update(dt, game);
    }
    this.enemies = this.enemies.filter((enemy) => !enemy.removed);

    if (this.phase === 2 && !game.player.dead) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.getAliveCount() < this.maxAlive) {
        this.spawnWave(game.player);
        this.spawnTimer = 9.5 + Math.random() * 3;
      }
    }
  }

  spawnWave(player) {
    const count = 2 + Math.floor(Math.random() * 2);
    const types = ['wraith', 'stalker', 'stalker', 'wraith', 'brute'];
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 23 + Math.random() * 9;
      const position = new THREE.Vector3(
        player.position.x + Math.cos(angle) * distance,
        0,
        player.position.z + Math.sin(angle) * distance,
      );
      this.world.resolveCollisions(position, 1.2);
      position.y = this.world.heightAt(position.x, position.z);
      const type = types[Math.floor(Math.random() * types.length)];
      const enemy = this.spawn(type, position, 2, true);
      this.effects.spawnSpawnPillar(position.clone(), type === 'brute' ? 0xff3b35 : 0x8d3cff);
      enemy.healthBar.visible = true;
    }
  }

  getAliveCount() {
    return this.enemies.reduce((count, enemy) => count + (enemy.dead ? 0 : 1), 0);
  }
}
