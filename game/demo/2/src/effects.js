import * as THREE from 'three';
import { clamp, getGlowTexture } from './utils.js';

const BOLT_COLOR = 0xffd27a;
const ENEMY_BOLT_COLOR = 0xff3b5c;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.bolts = [];
    this.enemyBolts = [];
    this.bursts = [];
    this.waves = [];
    this.pillars = [];
    this.pickups = [];
    this.flashes = [];

    this.boltGeo = new THREE.SphereGeometry(0.13, 10, 8);
    this.enemyBoltGeo = new THREE.SphereGeometry(0.2, 8, 6);
    this.ringGeo = new THREE.RingGeometry(0.86, 1, 48);
    this.pillarGeo = new THREE.CylinderGeometry(0.55, 1.25, 7, 14, 1, true);
    this.pickupGeo = new THREE.IcosahedronGeometry(0.24, 0);
    this.glowTex = getGlowTexture();
    this._center = new THREE.Vector3();
  }

  createBoltMaterial(color, large = false) {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
  }

  makeProjectile(origin, velocity, color, damage, owner, large = false) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(large ? this.enemyBoltGeo : this.boltGeo, this.createBoltMaterial(color, large));
    group.add(core);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    glow.scale.setScalar(large ? 2.1 : 1.5);
    group.add(glow);
    group.position.copy(origin);
    this.scene.add(group);
    return {
      group,
      core,
      glow,
      velocity,
      damage,
      owner,
      life: 2.2,
      age: 0,
      trailTimer: 0,
      color,
      radius: large ? 0.45 : 0.35,
      dead: false,
    };
  }

  spawnPlayerBolt(origin, direction, damage = 28) {
    const velocity = direction.clone().normalize().multiplyScalar(42);
    const bolt = this.makeProjectile(origin, velocity, BOLT_COLOR, damage, 'player');
    this.bolts.push(bolt);
    this.spawnLightFlash(origin, BOLT_COLOR, 7, 0.18, 8);
  }

  spawnEnemyBolt(origin, target, damage = 9, speed = 11, color = ENEMY_BOLT_COLOR) {
    const direction = target.clone().sub(origin);
    if (direction.lengthSq() < 0.001) direction.set(0, 0, -1);
    direction.normalize();
    const velocity = direction.multiplyScalar(speed);
    const bolt = this.makeProjectile(origin, velocity, color, damage, 'enemy', true);
    this.enemyBolts.push(bolt);
    this.spawnBurst(origin, color, 6, 2.5, 0.12, 0.35, 0);
  }

  spawnBurst(position, color, count = 18, speed = 6, size = 0.16, life = 0.7, gravity = 7) {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = position.y;
      positions[i * 3 + 2] = position.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const magnitude = speed * (0.35 + Math.random() * 0.8);
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * magnitude;
      velocities[i * 3 + 1] = Math.cos(phi) * magnitude * 0.8 + speed * 0.15;
      velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * magnitude;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color,
      size,
      map: this.glowTex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.scene.add(points);
    this.bursts.push({
      points,
      geometry,
      material,
      velocities,
      life,
      maxLife: life,
      gravity,
      drag: 0.985,
    });
  }

  spawnRing(position, color, maxRadius = 7, duration = 0.6, vertical = false, thickness = 0.14) {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, material);
    mesh.position.copy(position);
    if (!vertical) mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(0.6);
    this.scene.add(mesh);
    this.waves.push({
      mesh,
      material,
      life: duration,
      maxLife: duration,
      maxRadius,
      startRadius: 0.6,
      vertical,
      thickness,
    });
  }

  spawnSpawnPillar(position, color = 0x9a5cff) {
    const group = new THREE.Group();
    group.position.copy(position);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beam = new THREE.Mesh(this.pillarGeo, material);
    beam.position.y = 3.4;
    group.add(beam);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    glow.scale.setScalar(5);
    glow.position.y = 0.9;
    group.add(glow);
    this.scene.add(group);
    this.pillars.push({ group, beam, glow, material, life: 0.95, maxLife: 0.95 });
    this.spawnRing(position.clone().add(new THREE.Vector3(0, 0.1, 0)), color, 4.2, 0.75, false, 0.2);
    this.spawnBurst(position.clone().add(new THREE.Vector3(0, 0.8, 0)), color, 20, 4.5, 0.18, 0.8, -1.5);
    this.spawnLightFlash(position.clone().add(new THREE.Vector3(0, 2, 0)), color, 20, 0.55, 16);
  }

  spawnPickup(position, type) {
    const isHealth = type === 'health';
    const color = isHealth ? 0x6dffb0 : 0x66b8ff;
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.1,
      flatShading: true,
    });
    const core = new THREE.Mesh(this.pickupGeo, material);
    group.add(core);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    glow.scale.setScalar(1.8);
    group.add(glow);
    const base = position.clone();
    base.y += 1.05;
    group.position.copy(base);
    this.scene.add(group);
    this.pickups.push({
      group,
      core,
      material,
      type,
      baseY: base.y,
      age: 0,
      life: 30,
      phase: Math.random() * Math.PI * 2,
    });
  }

  spawnLightFlash(position, color, intensity = 25, duration = 0.35, distance = 14) {
    if (this.flashes.length > 7) {
      const oldest = this.flashes.shift();
      this.scene.remove(oldest.light);
      oldest.light.dispose?.();
    }
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.copy(position);
    this.scene.add(light);
    this.flashes.push({ light, life: duration, maxLife: duration, intensity });
  }

  removeBolt(bolt, fromArray) {
    if (bolt.dead) return;
    bolt.dead = true;
    this.scene.remove(bolt.group);
    bolt.core.material.dispose();
    bolt.glow.material.dispose();
    const index = fromArray.indexOf(bolt);
    if (index !== -1) fromArray.splice(index, 1);
  }

  update(dt, game) {
    const player = game.player;
    const enemies = game.enemies;
    const world = game.world;

    // Player arcane bolts
    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      const bolt = this.bolts[i];
      bolt.age += dt;
      bolt.life -= dt;
      bolt.group.position.addScaledVector(bolt.velocity, dt);
      bolt.trailTimer -= dt;
      if (bolt.trailTimer <= 0) {
        bolt.trailTimer = 0.035;
        this.spawnBurst(bolt.group.position, bolt.color, 2, 0.4, 0.11, 0.28, 0);
      }
      const pos = bolt.group.position;
      let hit = false;

      for (const enemy of enemies.enemies) {
        if (enemy.dead) continue;
        const center = enemy.getCenter(this._center);
        const radius = enemy.hitRadius + bolt.radius;
        if (pos.distanceToSquared(center) < radius * radius) {
          enemy.takeDamage(bolt.damage, pos.clone(), game);
          this.spawnBurst(pos, bolt.color, 22, 7, 0.18, 0.55, 5);
          this.spawnRing(pos.clone(), bolt.color, 2.6, 0.32, false, 0.18);
          game.audio.hit();
          hit = true;
          break;
        }
      }

      if (!hit && pos.y < world.heightAt(pos.x, pos.z) + 0.25) {
        this.spawnBurst(pos, bolt.color, 14, 4.5, 0.15, 0.45, 4);
        hit = true;
      }

      if (hit || bolt.life <= 0) {
        this.removeBolt(bolt, this.bolts);
      }
    }

    // Enemy hex bolts
    for (let i = this.enemyBolts.length - 1; i >= 0; i -= 1) {
      const bolt = this.enemyBolts[i];
      bolt.age += dt;
      bolt.life -= dt;
      bolt.group.position.addScaledVector(bolt.velocity, dt);
      bolt.trailTimer -= dt;
      if (bolt.trailTimer <= 0) {
        bolt.trailTimer = 0.07;
        this.spawnBurst(bolt.group.position, bolt.color, 1, 0.2, 0.2, 0.4, 0);
      }
      const pos = bolt.group.position;
      let hit = false;
      if (!player.dead) {
        const center = player.getCenter(this._center);
        if (pos.distanceToSquared(center) < 1.25 * 1.25) {
          player.takeDamage(bolt.damage, pos.clone());
          this.spawnBurst(pos, bolt.color, 16, 5, 0.16, 0.45, 4);
          hit = true;
        }
      }
      if (!hit && pos.y < world.heightAt(pos.x, pos.z) + 0.3) {
        this.spawnBurst(pos, bolt.color, 10, 3.5, 0.14, 0.4, 3);
        hit = true;
      }
      if (hit || bolt.life <= 0) {
        this.removeBolt(bolt, this.enemyBolts);
      }
    }

    // Particle bursts
    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const burst = this.bursts[i];
      burst.life -= dt;
      if (burst.life <= 0) {
        this.scene.remove(burst.points);
        burst.geometry.dispose();
        burst.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const positions = burst.geometry.attributes.position.array;
      const velocities = burst.velocities;
      for (let p = 0; p < positions.length; p += 3) {
        velocities[p + 1] -= burst.gravity * dt;
        velocities[p] *= burst.drag;
        velocities[p + 2] *= burst.drag;
        positions[p] += velocities[p] * dt;
        positions[p + 1] += velocities[p + 1] * dt;
        positions[p + 2] += velocities[p + 2] * dt;
      }
      burst.geometry.attributes.position.needsUpdate = true;
      burst.material.opacity = clamp(burst.life / burst.maxLife, 0, 1);
    }

    // Expanding rings
    for (let i = this.waves.length - 1; i >= 0; i -= 1) {
      const wave = this.waves[i];
      wave.life -= dt;
      if (wave.life <= 0) {
        this.scene.remove(wave.mesh);
        wave.material.dispose();
        this.waves.splice(i, 1);
        continue;
      }
      const t = 1 - wave.life / wave.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = wave.startRadius + (wave.maxRadius - wave.startRadius) * eased;
      wave.mesh.scale.set(radius, radius, radius);
      wave.material.opacity = (1 - t) * 0.85;
    }

    // Spawn pillars
    for (let i = this.pillars.length - 1; i >= 0; i -= 1) {
      const pillar = this.pillars[i];
      pillar.life -= dt;
      if (pillar.life <= 0) {
        this.scene.remove(pillar.group);
        pillar.material.dispose();
        pillar.glow.material.dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      const t = 1 - pillar.life / pillar.maxLife;
      pillar.material.opacity = Math.sin(Math.min(1, t * 1.3) * Math.PI) * 0.65;
      pillar.beam.scale.x = 0.6 + t * 0.7;
      pillar.beam.scale.z = 0.6 + t * 0.7;
      pillar.glow.material.opacity = (1 - t) * 0.8;
      pillar.glow.scale.setScalar(3.5 + t * 5);
    }

    // Pickups
    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const pickup = this.pickups[i];
      pickup.age += dt;
      pickup.life -= dt;
      pickup.group.position.y = pickup.baseY + Math.sin(pickup.age * 3 + pickup.phase) * 0.18;
      pickup.core.rotation.y += dt * 2.2;
      pickup.core.rotation.x += dt * 1.1;
      const fade = pickup.life < 3 ? clamp(pickup.life / 3, 0, 1) : 1;
      pickup.material.opacity = fade;
      pickup.material.transparent = fade < 1;

      let collected = false;
      if (!player.dead) {
        const dx = player.position.x - pickup.group.position.x;
        const dz = player.position.z - pickup.group.position.z;
        if (dx * dx + dz * dz < 1.7 * 1.7) {
          if (pickup.type === 'health') {
            player.heal(22);
          } else {
            player.addMana(38);
          }
          game.audio.essence(pickup.type);
          this.spawnBurst(pickup.group.position, pickup.type === 'health' ? 0x6dffb0 : 0x66b8ff, 10, 3, 0.15, 0.45, 0);
          collected = true;
        }
      }

      if (collected || pickup.life <= 0) {
        this.scene.remove(pickup.group);
        pickup.material.dispose();
        const glowSprite = pickup.group.children[1];
        if (glowSprite?.material) glowSprite.material.dispose();
        this.pickups.splice(i, 1);
      }
    }

    // Point light flashes
    for (let i = this.flashes.length - 1; i >= 0; i -= 1) {
      const flash = this.flashes[i];
      flash.life -= dt;
      if (flash.life <= 0) {
        this.scene.remove(flash.light);
        flash.light.dispose?.();
        this.flashes.splice(i, 1);
        continue;
      }
      flash.light.intensity = flash.intensity * (flash.life / flash.maxLife);
    }
  }
}
