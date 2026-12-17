import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  mulberry32,
  randomRange,
  pick,
  getGlowTexture,
  segmentCircleHit,
} from './utils.js';

const WORLD_RADIUS = 138;
const TERRAIN_SIZE = 320;
const TWO_PI = Math.PI * 2;

function makeMoonTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const halo = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size / 2);
  halo.addColorStop(0, 'rgba(255,255,255,0.29)');
  halo.addColorStop(0.45, 'rgba(255,255,255,0.08)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  const radius = 72;
  const disc = ctx.createRadialGradient(size / 2 - 22, size / 2 - 24, 6, size / 2, size / 2, radius);
  disc.addColorStop(0, 'rgba(255,255,255,1)');
  disc.addColorStop(0.7, 'rgba(225,236,255,0.97)');
  disc.addColorStop(1, 'rgba(185,204,240,0.92)');
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, radius, 0, TWO_PI);
  ctx.fillStyle = disc;
  ctx.fill();

  const craters = [
    [-24, -18, 14],
    [20, 8, 19],
    [-10, 30, 10],
    [32, -26, 8],
    [-38, 12, 7],
    [4, -32, 6],
    [10, 38, 7],
  ];
  craters.forEach(([cx, cy, r]) => {
    const grad = ctx.createRadialGradient(size / 2 + cx - r * 0.3, size / 2 + cy - r * 0.3, 1, size / 2 + cx, size / 2 + cy, r);
    grad.addColorStop(0, 'rgba(130,150,195,0.32)');
    grad.addColorStop(0.75, 'rgba(150,170,210,0.2)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(size / 2 + cx, size / 2 + cy, r, 0, TWO_PI);
    ctx.fillStyle = grad;
    ctx.fill();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.phase = 1;
    this.phaseT = 0;
    this.portalActive = false;
    this.wandCollected = false;
    this.colliders = [];

    this.rawHeight = (x, z) =>
      Math.sin(x * 0.045) * 1.1 +
      Math.cos(z * 0.052) * 0.9 +
      Math.sin((x + z) * 0.021) * 0.8 +
      Math.sin(x * 0.11 + z * 0.07) * 0.22 +
      Math.cos(x * 0.013 - z * 0.017) * 0.5;

    this.flatSpots = [
      { x: 0, z: 58, r: 8, h: this.rawHeight(0, 58) },
      { x: -50, z: -82, r: 10.5, h: this.rawHeight(-50, -82) },
      { x: -56, z: -110, r: 11.5, h: this.rawHeight(-56, -110) },
    ];

    this.heightAt = (x, z) => {
      let h = this.rawHeight(x, z);
      for (const spot of this.flatSpots) {
        const d = Math.hypot(x - spot.x, z - spot.z);
        if (d < spot.r * 1.9) {
          const t = 1 - smoothstep(spot.r, spot.r * 1.9, d);
          h = lerp(h, spot.h, t);
        }
      }
      return h;
    };

    this.spawnPos = new THREE.Vector3(0, this.heightAt(0, 58), 58);
    this.wandPos = new THREE.Vector3(-50, this.heightAt(-50, -82), -82);
    this.portalPos = new THREE.Vector3(-56, this.heightAt(-56, -110), -110);

    this.pathCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 58),
        new THREE.Vector3(4, 0, 42),
        new THREE.Vector3(0, 0, 26),
        new THREE.Vector3(-8, 0, 8),
        new THREE.Vector3(-10, 0, -10),
        new THREE.Vector3(-22, 0, -28),
        new THREE.Vector3(-38, 0, -44),
        new THREE.Vector3(-48, 0, -62),
        new THREE.Vector3(-50, 0, -82),
        new THREE.Vector3(-52, 0, -96),
        new THREE.Vector3(-56, 0, -110),
      ],
      false,
      'catmullrom',
      0.5,
    );
    this.pathSamples = this.pathCurve.getSpacedPoints(360).map((p) => new THREE.Vector2(p.x, p.z));
    this.flameSprites = [];
    this.runeRing = null;

    this.pre = {
      fogColor: new THREE.Color(0x0b1628),
      fogDensity: 0.0105,
      skyTop: new THREE.Color(0x061225),
      skyBottom: new THREE.Color(0x1b3b53),
      skyGlow: new THREE.Color(0x6f9bd0),
      glowStrength: 0.75,
      hemiSky: new THREE.Color(0x90b7ff),
      hemiGround: new THREE.Color(0x101720),
      hemiIntensity: 1.05,
      dirColor: new THREE.Color(0xb8d0ff),
      dirIntensity: 2.3,
      ambientColor: new THREE.Color(0x2b3b60),
      ambientIntensity: 0.65,
      moon: new THREE.Color(0xdce8ff),
      stars: new THREE.Color(0xc4dcff),
      terrainTint: new THREE.Color(0xffffff),
      firefly: new THREE.Color(0x7ff5e6),
      portalRune: new THREE.Color(0x6f69d8),
      altarRune: new THREE.Color(0x8d7bff),
      altarLight: new THREE.Color(0x8b76ff),
      flame: new THREE.Color(0xffb04a),
    };
    this.post = {
      fogColor: new THREE.Color(0x17070e),
      fogDensity: 0.0195,
      skyTop: new THREE.Color(0x090207),
      skyBottom: new THREE.Color(0x3d0b15),
      skyGlow: new THREE.Color(0xff392f),
      glowStrength: 1.45,
      hemiSky: new THREE.Color(0xff6c60),
      hemiGround: new THREE.Color(0x120508),
      hemiIntensity: 0.72,
      dirColor: new THREE.Color(0xff6c5a),
      dirIntensity: 2.45,
      ambientColor: new THREE.Color(0x451024),
      ambientIntensity: 0.6,
      moon: new THREE.Color(0xff4a3d),
      stars: new THREE.Color(0xff8a7a),
      terrainTint: new THREE.Color(0x8e6270),
      firefly: new THREE.Color(0xff4b3a),
      portalRune: new THREE.Color(0xff5fe0),
      altarRune: new THREE.Color(0xff3b5c),
      altarLight: new THREE.Color(0xff3b56),
      flame: new THREE.Color(0xff3d2e),
    };

    scene.fog = new THREE.FogExp2(this.pre.fogColor.getHex(), this.pre.fogDensity);
    scene.background = new THREE.Color(0x050912);

    this.createSky();
    this.createLights();
    this.createTerrain();
    this.createMountains();
    this.createTrees();
    this.createDeadTrees();
    this.createGroundCover();
    this.createMushrooms();
    this.createRocks();
    this.createAltar();
    this.createPortal();
    this.createParticles();

    this.applyAtmosphere(0);
  }

  distanceToPath(x, z) {
    let min = Infinity;
    const samples = this.pathSamples;
    for (let i = 0; i < samples.length; i += 2) {
      const dx = x - samples[i].x;
      const dz = z - samples[i].y;
      const d = dx * dx + dz * dz;
      if (d < min) min = d;
    }
    return Math.sqrt(min);
  }

  distanceToFlats(x, z) {
    let min = Infinity;
    for (const spot of this.flatSpots) {
      const d = Math.hypot(x - spot.x, z - spot.z) - spot.r;
      if (d < min) min = d;
    }
    return min;
  }

  getSpawnPointAlongPath(t, sideOffset = 0) {
    const point = this.pathCurve.getPointAt(clamp(t, 0, 1));
    const tangent = this.pathCurve.getTangentAt(clamp(t, 0, 1));
    const nx = -tangent.z;
    const nz = tangent.x;
    const len = Math.hypot(nx, nz) || 1;
    const x = point.x + (nx / len) * sideOffset;
    const z = point.z + (nz / len) * sideOffset;
    return new THREE.Vector3(x, this.heightAt(x, z), z);
  }

  createSky() {
    this.skyUniforms = {
      uTop: { value: this.pre.skyTop.clone() },
      uBottom: { value: this.pre.skyBottom.clone() },
      uGlow: { value: this.pre.skyGlow.clone() },
      uGlowStrength: { value: this.pre.glowStrength },
    };
    const skyMaterial = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uBottom;
        uniform vec3 uGlow;
        uniform float uGlowStrength;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          vec3 col = mix(uBottom, uTop, smoothstep(-0.12, 0.72, h));
          float horizon = pow(max(0.0, 1.0 - abs(h - 0.015)), 7.0);
          col += uGlow * horizon * 0.55 * uGlowStrength;
          float band = sin(dir.x * 11.0 + dir.z * 7.0) * sin(dir.z * 13.0 - dir.x * 5.0);
          col += uTop * band * 0.22;
          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(430, 32, 18), skyMaterial);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);

    // Stars
    const random = mulberry32(4242);
    const starCount = 850;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const theta = random() * TWO_PI;
      const y = 0.04 + random() * 0.96;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const dist = 390;
      starPositions[i * 3] = Math.cos(theta) * r * dist;
      starPositions[i * 3 + 1] = y * dist;
      starPositions[i * 3 + 2] = Math.sin(theta) * r * dist;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMaterial = new THREE.PointsMaterial({
      color: this.pre.stars.getHex(),
      size: 2.4,
      map: getGlowTexture(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      sizeAttenuation: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMaterial);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    this.scene.add(this.stars);

    // Moon
    const moonTexture = makeMoonTexture();
    this.moonGlowMaterial = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: this.pre.moon.getHex(),
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const moonGlow = new THREE.Sprite(this.moonGlowMaterial);
    moonGlow.position.set(-118, 98, -305);
    moonGlow.scale.setScalar(105);
    moonGlow.renderOrder = -8;
    this.scene.add(moonGlow);

    this.moonMaterial = new THREE.SpriteMaterial({
      map: moonTexture,
      color: this.pre.moon.getHex(),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      fog: false,
    });
    const moon = new THREE.Sprite(this.moonMaterial);
    moon.position.copy(moonGlow.position);
    moon.scale.setScalar(34);
    moon.renderOrder = -7;
    this.scene.add(moon);
  }

  createLights() {
    this.hemi = new THREE.HemisphereLight(this.pre.hemiSky.getHex(), this.pre.hemiGround.getHex(), this.pre.hemiIntensity);
    this.scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(this.pre.ambientColor.getHex(), this.pre.ambientIntensity);
    this.scene.add(this.ambient);

    this.moonLight = new THREE.DirectionalLight(this.pre.dirColor.getHex(), this.pre.dirIntensity);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(1024, 1024);
    this.moonLight.shadow.camera.left = -46;
    this.moonLight.shadow.camera.right = 46;
    this.moonLight.shadow.camera.top = 46;
    this.moonLight.shadow.camera.bottom = -46;
    this.moonLight.shadow.camera.near = 1;
    this.moonLight.shadow.camera.far = 150;
    this.moonLight.shadow.bias = -0.0006;
    this.moonLight.shadow.normalBias = 0.045;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);
    this.moonLight.position.set(34, 52, 24);

    this.spawnLight = new THREE.PointLight(0x7e9ee8, 8, 20, 2);
    this.spawnLight.position.copy(this.spawnPos).add(new THREE.Vector3(0, 4.2, 0));
    this.scene.add(this.spawnLight);
  }

  createTerrain() {
    const segments = 160;
    const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.attributes.position;
    const count = position.count;
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();
    const dirt = new THREE.Color();
    const moss = new THREE.Color(0x365038);

    for (let i = 0; i < count; i += 1) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const y = this.heightAt(x, z);
      position.setY(i, y);

      const n1 = Math.sin(x * 0.31 + z * 0.17) * 0.5 + 0.5;
      const n2 = Math.cos(x * 0.11 - z * 0.23 + 1.3) * 0.5 + 0.5;
      const n3 = Math.sin(x * 0.87 - z * 0.61) * 0.5 + 0.5;

      color.setHSL(0.30 + (n2 - 0.5) * 0.035, 0.24 + n1 * 0.1, 0.095 + n2 * 0.045 + n3 * 0.018);
      color.lerp(moss, Math.max(0, n2 - 0.58) * 0.4);

      const pathDistance = this.distanceToPath(x, z);
      const pathT = 1 - smoothstep(2.2, 6.8, pathDistance);
      dirt.setHSL(0.09 + n3 * 0.015, 0.25, 0.155 + n1 * 0.035);
      color.lerp(dirt, pathT * 0.93);

      // Darken the forest floor away from the path for contrast.
      const edgeFade = smoothstep(7, 40, pathDistance);
      color.multiplyScalar(1 - edgeFade * 0.13);

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.97,
      metalness: 0,
    });
    const terrain = new THREE.Mesh(geometry, this.terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
  }

  createMountains() {
    const random = mulberry32(991);
    const count = 26;
    const geo = new THREE.ConeGeometry(1, 1, 7, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x151b2b, roughness: 1, flatShading: true });
    const mountains = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TWO_PI + (random() - 0.5) * 0.25;
      const radius = 151 + random() * 13;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const height = 22 + random() * 28;
      const width = 13 + random() * 12;
      dummy.position.set(x, this.rawHeight(x, z) - 1.5, z);
      dummy.rotation.set(0, random() * TWO_PI, 0);
      dummy.scale.set(width, height, width);
      dummy.updateMatrix();
      mountains.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.6, 0.2, 0.07 + random() * 0.035);
      mountains.setColorAt(i, color);
    }
    mountains.instanceMatrix.needsUpdate = true;
    if (mountains.instanceColor) mountains.instanceColor.needsUpdate = true;
    mountains.frustumCulled = false;
    this.mountainMat = mat;
    this.scene.add(mountains);
  }

  createTrees() {
    const random = mulberry32(1337);
    const trees = [];
    let attempts = 0;
    while (trees.length < 168 && attempts < 6000) {
      attempts += 1;
      const angle = random() * TWO_PI;
      const radius = Math.sqrt(random()) * 127;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (Math.hypot(x - this.spawnPos.x, z - this.spawnPos.z) < 9) continue;
      if (this.distanceToPath(x, z) < 6.2) continue;
      if (this.distanceToFlats(x, z) < 2.5) continue;
      const scale = 0.72 + random() * 0.9;
      trees.push({
        x,
        z,
        y: this.heightAt(x, z),
        scale,
        rotation: random() * TWO_PI,
        tint: random(),
        leafSeed: random(),
      });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.19, 0.34, 2.5, 6);
    trunkGeo.translate(0, 1.25, 0);
    const foliageGeo = new THREE.ConeGeometry(1.55, 4.0, 7);
    foliageGeo.translate(0, 3.8, 0);
    const topGeo = new THREE.ConeGeometry(1.02, 2.7, 7);
    topGeo.translate(0, 5.55, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });

    this.trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    this.foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, trees.length);
    this.treeTops = new THREE.InstancedMesh(topGeo, topMat, trees.length);
    [this.trunks, this.foliage, this.treeTops].forEach((mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    });

    this.trees = trees;
    this.preLeafPalette = [0x183a2a, 0x1d4632, 0x143126, 0x254f38, 0x1a3f3b, 0x214633];
    this.postLeafPalette = [0x2c0c13, 0x3a1019, 0x220910, 0x47131b, 0x310b16, 0x3f0e14];
    this.preTopPalette = [0x25523a, 0x2b5c40, 0x1f4936, 0x326646];
    this.postTopPalette = [0x48111b, 0x54151e, 0x390c14, 0x5d1620];

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    trees.forEach((tree, index) => {
      dummy.position.set(tree.x, tree.y, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      this.trunks.setMatrixAt(index, dummy.matrix);
      this.foliage.setMatrixAt(index, dummy.matrix);
      this.treeTops.setMatrixAt(index, dummy.matrix);

      color.setHex(0x3a2a24).offsetHSL(0, 0, (tree.tint - 0.5) * 0.08);
      this.trunks.setColorAt(index, color);

      const leafIndex = Math.floor(tree.leafSeed * this.preLeafPalette.length) % this.preLeafPalette.length;
      color.setHex(this.preLeafPalette[leafIndex]).offsetHSL((tree.tint - 0.5) * 0.025, 0, (tree.tint - 0.5) * 0.05);
      this.foliage.setColorAt(index, color);

      const topIndex = Math.floor(tree.leafSeed * 1.7 * this.preTopPalette.length) % this.preTopPalette.length;
      color.setHex(this.preTopPalette[topIndex]).offsetHSL((tree.tint - 0.5) * 0.02, 0, (tree.tint - 0.5) * 0.05);
      this.treeTops.setColorAt(index, color);

      this.colliders.push({ x: tree.x, z: tree.z, r: 0.48 * tree.scale, kind: 'tree' });
    });
    this.trunks.instanceMatrix.needsUpdate = true;
    this.foliage.instanceMatrix.needsUpdate = true;
    this.treeTops.instanceMatrix.needsUpdate = true;
    if (this.trunks.instanceColor) this.trunks.instanceColor.needsUpdate = true;
    if (this.foliage.instanceColor) this.foliage.instanceColor.needsUpdate = true;
    if (this.treeTops.instanceColor) this.treeTops.instanceColor.needsUpdate = true;
  }

  applyTreePhaseColors() {
    const color = new THREE.Color();
    this.trees.forEach((tree, index) => {
      const leafIndex = Math.floor(tree.leafSeed * this.postLeafPalette.length) % this.postLeafPalette.length;
      color.setHex(this.postLeafPalette[leafIndex]).offsetHSL((tree.tint - 0.5) * 0.02, 0, (tree.tint - 0.5) * 0.045);
      this.foliage.setColorAt(index, color);
      const topIndex = Math.floor(tree.leafSeed * 1.7 * this.postTopPalette.length) % this.postTopPalette.length;
      color.setHex(this.postTopPalette[topIndex]).offsetHSL((tree.tint - 0.5) * 0.02, 0, (tree.tint - 0.5) * 0.045);
      this.treeTops.setColorAt(index, color);
    });
    if (this.foliage.instanceColor) this.foliage.instanceColor.needsUpdate = true;
    if (this.treeTops.instanceColor) this.treeTops.instanceColor.needsUpdate = true;
  }

  createDeadTrees() {
    this.deadTreeGroup = new THREE.Group();
    this.deadTreeGroup.visible = false;
    const random = mulberry32(771);
    const mat = new THREE.MeshStandardMaterial({ color: 0x1c1117, roughness: 1, flatShading: true });
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.42, 5.4, 5);
    trunkGeo.translate(0, 2.7, 0);
    const branchGeo = new THREE.CylinderGeometry(0.05, 0.15, 2.5, 5);
    branchGeo.translate(0, 1.25, 0);

    let count = 0;
    let attempts = 0;
    while (count < 14 && attempts < 600) {
      attempts += 1;
      const angle = random() * TWO_PI;
      const radius = 14 + Math.sqrt(random()) * 112;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (Math.hypot(x - this.spawnPos.x, z - this.spawnPos.z) < 12) continue;
      if (this.distanceToPath(x, z) < 4.6) continue;
      if (this.distanceToFlats(x, z) < 1.8) continue;

      const tree = new THREE.Group();
      tree.position.set(x, this.heightAt(x, z) - 0.2, z);
      const scale = 0.8 + random() * 0.75;
      tree.scale.setScalar(scale);
      tree.rotation.y = random() * TWO_PI;
      const trunk = new THREE.Mesh(trunkGeo, mat);
      trunk.rotation.z = (random() - 0.5) * 0.16;
      trunk.castShadow = true;
      tree.add(trunk);

      const branchCount = 2 + Math.floor(random() * 2);
      for (let b = 0; b < branchCount; b += 1) {
        const branch = new THREE.Mesh(branchGeo, mat);
        branch.position.set(0, 2.35 + b * 0.95, 0);
        branch.rotation.z = (random() > 0.5 ? 1 : -1) * (0.65 + random() * 0.55);
        branch.rotation.y = random() * TWO_PI;
        branch.scale.setScalar(0.7 + random() * 0.45);
        branch.castShadow = true;
        tree.add(branch);
      }
      this.deadTreeGroup.add(tree);
      count += 1;
    }
    this.scene.add(this.deadTreeGroup);
  }

  createGroundCover() {
    const random = mulberry32(2468);
    const count = 850;
    const geo = new THREE.ConeGeometry(0.075, 0.6, 3);
    geo.translate(0, 0.3, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const grass = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < 6000) {
      attempts += 1;
      const angle = random() * TWO_PI;
      const radius = Math.sqrt(random()) * 126;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const pathDistance = this.distanceToPath(x, z);
      if (pathDistance < 3.4) continue;
      dummy.position.set(x, this.heightAt(x, z), z);
      dummy.rotation.set((random() - 0.5) * 0.3, random() * TWO_PI, (random() - 0.5) * 0.25);
      const s = 0.65 + random() * 1.1;
      dummy.scale.set(s, s * (0.8 + random() * 0.7), s);
      dummy.updateMatrix();
      grass.setMatrixAt(placed, dummy.matrix);
      color.setHSL(0.3 + random() * 0.05, 0.32, 0.15 + random() * 0.09);
      grass.setColorAt(placed, color);
      placed += 1;
    }
    grass.count = placed;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    grass.frustumCulled = false;
    this.grass = grass;
    this.scene.add(grass);
  }

  createMushrooms() {
    const random = mulberry32(5150);
    const positions = [];
    let attempts = 0;
    while (positions.length < 82 && attempts < 2000) {
      attempts += 1;
      const t = 0.04 + random() * 0.92;
      const side = (random() > 0.5 ? 1 : -1) * (3.1 + random() * 4.8);
      const point = this.getSpawnPointAlongPath(t, side);
      if (this.distanceToFlats(point.x, point.z) < -3) continue;
      if (random() < 0.35) {
        positions.push({ x: point.x + (random() - 0.5) * 0.7, z: point.z + (random() - 0.5) * 0.7, s: 0.6 + random() * 0.7 });
      } else {
        positions.push({ x: point.x, z: point.z, s: 0.65 + random() * 0.9 });
      }
    }

    const stemGeo = new THREE.CylinderGeometry(0.045, 0.07, 0.34, 5);
    stemGeo.translate(0, 0.17, 0);
    const capGeo = new THREE.SphereGeometry(0.2, 8, 5, 0, TWO_PI, 0, Math.PI / 2);
    capGeo.scale(1, 0.62, 1);
    capGeo.translate(0, 0.33, 0);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x28383b, roughness: 1 });
    this.mushroomCapMat = new THREE.MeshStandardMaterial({
      color: 0x5cd9d2,
      emissive: 0x2fb8c6,
      emissiveIntensity: 1.25,
      roughness: 0.6,
    });

    this.mushroomStems = new THREE.InstancedMesh(stemGeo, stemMat, positions.length);
    this.mushroomCaps = new THREE.InstancedMesh(capGeo, this.mushroomCapMat, positions.length);
    const dummy = new THREE.Object3D();
    positions.forEach((item, index) => {
      dummy.position.set(item.x, this.heightAt(item.x, item.z), item.z);
      dummy.rotation.set(0, random() * TWO_PI, 0);
      dummy.scale.setScalar(item.s);
      dummy.updateMatrix();
      this.mushroomStems.setMatrixAt(index, dummy.matrix);
      this.mushroomCaps.setMatrixAt(index, dummy.matrix);
    });
    this.mushroomStems.instanceMatrix.needsUpdate = true;
    this.mushroomCaps.instanceMatrix.needsUpdate = true;
    this.mushroomStems.frustumCulled = false;
    this.mushroomCaps.frustumCulled = false;
    this.scene.add(this.mushroomStems, this.mushroomCaps);
  }

  createRocks() {
    const random = mulberry32(808);
    const rocks = [];
    let attempts = 0;
    while (rocks.length < 74 && attempts < 2000) {
      attempts += 1;
      const angle = random() * TWO_PI;
      const radius = 7 + Math.sqrt(random()) * 120;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (this.distanceToPath(x, z) < 4.8) continue;
      if (this.distanceToFlats(x, z) < 1.6) continue;
      rocks.push({
        x,
        z,
        scale: 0.45 + random() * 1.45,
        rotX: random() * TWO_PI,
        rotY: random() * TWO_PI,
        rotZ: random() * TWO_PI,
      });
    }
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    this.rocks = new THREE.InstancedMesh(geo, mat, rocks.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    rocks.forEach((rock, index) => {
      dummy.position.set(rock.x, this.heightAt(rock.x, rock.z) + rock.scale * 0.28, rock.z);
      dummy.rotation.set(rock.rotX, rock.rotY, rock.rotZ);
      dummy.scale.set(rock.scale, rock.scale * (0.65 + (index % 5) * 0.06), rock.scale * 0.9);
      dummy.updateMatrix();
      this.rocks.setMatrixAt(index, dummy.matrix);
      color.setHSL(0.61 + (index % 3) * 0.015, 0.14, 0.2 + (index % 4) * 0.03);
      this.rocks.setColorAt(index, color);
      if (rock.scale > 0.92) {
        this.colliders.push({ x: rock.x, z: rock.z, r: rock.scale * 0.82, kind: 'rock' });
      }
    });
    this.rocks.instanceMatrix.needsUpdate = true;
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
    this.rocks.castShadow = true;
    this.rocks.receiveShadow = true;
    this.rocks.frustumCulled = false;
    this.scene.add(this.rocks);
  }

  createColumn(x, z, y, height, rotationZ = 0) {
    const stoneMat = this.stoneMat;
    const col = new THREE.Group();
    col.position.set(x, y, z);
    col.rotation.z = rotationZ;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.95, 0.45, 8), stoneMat);
    base.position.y = 0.22;
    base.castShadow = true;
    base.receiveShadow = true;
    col.add(base);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.68, height, 8), stoneMat);
    shaft.position.y = 0.45 + height / 2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    col.add(shaft);
    if (height > 3.2) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.68, 0.38, 8), stoneMat);
      cap.position.y = 0.45 + height + 0.19;
      cap.castShadow = true;
      col.add(cap);
    } else {
      const broken = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), stoneMat);
      broken.position.y = 0.45 + height + 0.1;
      broken.rotation.set(0.4, 0.2, 0.3);
      broken.scale.y = 0.55;
      broken.castShadow = true;
      col.add(broken);
    }
    this.scene.add(col);
    return col;
  }

  createAltar() {
    const y0 = this.wandPos.y;
    this.stoneMat = new THREE.MeshStandardMaterial({
      color: 0x555064,
      roughness: 0.88,
      metalness: 0.05,
      flatShading: true,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x373342,
      roughness: 0.95,
      metalness: 0.05,
      flatShading: true,
    });

    const dais = new THREE.Group();
    dais.position.copy(this.wandPos);
    const outerStep = new THREE.Mesh(new THREE.CylinderGeometry(8.7, 9.2, 0.55, 20), darkStoneMat);
    outerStep.position.y = -0.24;
    outerStep.receiveShadow = true;
    dais.add(outerStep);
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(7.35, 7.9, 0.85, 20), this.stoneMat);
    platform.position.y = -0.36;
    platform.receiveShadow = true;
    platform.castShadow = true;
    dais.add(platform);

    this.runeRing = new THREE.Mesh(
      new THREE.RingGeometry(3.25, 5.5, 72),
      new THREE.MeshBasicMaterial({
        color: 0x8d7bff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.runeRing.rotation.x = -Math.PI / 2;
    this.runeRing.position.y = 0.085;
    dais.add(this.runeRing);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.85, 2.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x8d7bff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.09;
    dais.add(innerRing);
    this.innerRuneRing = innerRing;

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.4, 1.45, 8), this.stoneMat);
    pedestal.position.y = 0.58;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    dais.add(pedestal);
    const pedestalTop = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.15, 0.24, 8), darkStoneMat);
    pedestalTop.position.y = 1.42;
    pedestalTop.castShadow = true;
    dais.add(pedestalTop);

    const runeColor = new THREE.Color(0x9b8cff);
    const runeBoxGeo = new THREE.BoxGeometry(0.16, 0.03, 0.65);
    const runeMat = new THREE.MeshBasicMaterial({ color: 0x9b8cff, transparent: true, opacity: 0.65, fog: false });
    for (let i = 0; i < 18; i += 1) {
      const angle = (i / 18) * TWO_PI;
      const rune = new THREE.Mesh(runeBoxGeo, runeMat);
      rune.position.set(Math.cos(angle) * 2.62, 0.1, Math.sin(angle) * 2.62);
      rune.rotation.y = -angle + (i % 2 === 0 ? 0.45 : -0.45);
      dais.add(rune);
      runeColor.setHSL(0.65, 0.8, 0.65);
    }
    this.altarRuneMat = runeMat;
    this.scene.add(dais);

    // Ruined columns around the altar dais.
    const columnAngles = [0.25, 1.05, 1.95, 2.75, 3.65, 4.45, 5.35, 6.05];
    columnAngles.forEach((angle, index) => {
      const radius = 7.15;
      const x = this.wandPos.x + Math.cos(angle) * radius;
      const z = this.wandPos.z + Math.sin(angle) * radius;
      const height = [3.9, 2.1, 4.6, 2.7, 4.2, 1.8, 5.0, 3.0][index];
      const tilt = index === 2 ? 0.08 : index === 6 ? -0.06 : 0;
      this.createColumn(x, z, this.heightAt(x, z), height, tilt);
      this.colliders.push({ x, z, r: 0.88, kind: 'ruin' });
    });

    // Pedestal collider.
    this.colliders.push({ x: this.wandPos.x, z: this.wandPos.z, r: 1.5, kind: 'pedestal' });

    // Braziers with animated flame.
    const brazierPositions = [
      [4.8, 2.2],
      [-4.8, 2.2],
      [0, 4.2],
    ];
    brazierPositions.forEach(([ox, oz]) => {
      const bx = this.wandPos.x + ox;
      const bz = this.wandPos.z + oz;
      const by = this.heightAt(bx, bz) + 0.08;
      const brazier = new THREE.Group();
      brazier.position.set(bx, by, bz);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 1.35, 6), this.stoneMat);
      stem.position.y = 0.68;
      stem.castShadow = true;
      brazier.add(stem);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 0.36, 8), darkStoneMat);
      bowl.position.y = 1.45;
      bowl.castShadow = true;
      brazier.add(bowl);
      const flameMat = new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: this.pre.flame.getHex(),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const flame = new THREE.Sprite(flameMat);
      flame.position.y = 2.05;
      flame.scale.set(1.1, 1.9, 1);
      brazier.add(flame);
      this.flameSprites.push({ sprite: flame, material: flameMat, seed: Math.random() * 10 });
      this.scene.add(brazier);
      this.colliders.push({ x: bx, z: bz, r: 0.45, kind: 'brazier' });
    });

    // Floating wand.
    const wand = new THREE.Group();
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x31201b, roughness: 0.6, metalness: 0.15 });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x8d6b3f, roughness: 0.45, metalness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd88a,
      emissive: 0xffb02e,
      emissiveIntensity: 2.4,
      roughness: 0.25,
      metalness: 0.6,
    });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.15, 8), handleMat);
    handle.position.y = -0.5;
    handle.castShadow = true;
    wand.add(handle);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.85, 8), shaftMat);
    shaft.position.y = 0.36;
    shaft.castShadow = true;
    wand.add(shaft);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 8, 14), goldMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.78;
    wand.add(collar);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), goldMat);
    orb.position.y = 1.02;
    wand.add(orb);
    const prongGeo = new THREE.ConeGeometry(0.05, 0.42, 6);
    const prongLeft = new THREE.Mesh(prongGeo, goldMat);
    prongLeft.position.set(-0.19, 0.86, 0);
    prongLeft.rotation.z = 0.65;
    wand.add(prongLeft);
    const prongRight = new THREE.Mesh(prongGeo, goldMat);
    prongRight.position.set(0.19, 0.86, 0);
    prongRight.rotation.z = -0.65;
    wand.add(prongRight);
    const wandGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0xffd27a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    wandGlow.position.y = 1.02;
    wandGlow.scale.setScalar(2.4);
    wand.add(wandGlow);
    wand.position.copy(this.wandPos).add(new THREE.Vector3(0, 3.15, 0));
    wand.rotation.z = 0.18;
    this.wandGroup = wand;
    this.wandOrb = orb;
    this.wandGlow = wandGlow;
    this.scene.add(wand);

    this.wandLight = new THREE.PointLight(0xffc15a, 16, 20, 2);
    this.wandLight.position.copy(this.wandGroup.position);
    this.scene.add(this.wandLight);

    this.altarLight = new THREE.PointLight(this.pre.altarLight.getHex(), 18, 22, 2);
    this.altarLight.position.copy(this.wandPos).add(new THREE.Vector3(0, 5.2, 1.2));
    this.scene.add(this.altarLight);

    // Beacon beam that marks the wand from afar.
    this.wandBeamMat = new THREE.MeshBasicMaterial({
      color: 0x9d86ff,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.2, 30, 14, 1, true), this.wandBeamMat);
    beam.position.copy(this.wandPos).add(new THREE.Vector3(0, 16.2, 0));
    this.wandBeam = beam;
    this.scene.add(beam);

    const beaconGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0xffd27a,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    beaconGlow.position.copy(this.wandPos).add(new THREE.Vector3(0, 3.5, 0));
    beaconGlow.scale.setScalar(5.5);
    this.beaconGlow = beaconGlow;
    this.scene.add(beaconGlow);
  }

  createPortal() {
    const y0 = this.portalPos.y;
    const group = new THREE.Group();
    group.position.copy(this.portalPos);
    this.portalGroup = group;
    const centerY = 6.05;

    const platform = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.7, 0.85, 24), this.stoneMat);
    platform.position.y = -0.36;
    platform.receiveShadow = true;
    platform.castShadow = true;
    group.add(platform);

    const outerPlatform = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 7.8, 0.5, 24), new THREE.MeshStandardMaterial({ color: 0x393442, roughness: 0.95, flatShading: true }));
    outerPlatform.position.y = -0.2;
    outerPlatform.receiveShadow = true;
    group.add(outerPlatform);

    this.portalRuneRing = new THREE.Mesh(
      new THREE.RingGeometry(2.7, 5.1, 72),
      new THREE.MeshBasicMaterial({
        color: 0x6f69d8,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.portalRuneRing.rotation.x = -Math.PI / 2;
    this.portalRuneRing.position.y = 0.085;
    group.add(this.portalRuneRing);

    // The stone ring of the gate.
    this.portalRingMat = new THREE.MeshStandardMaterial({
      color: 0x3c3548,
      emissive: 0x1d1640,
      emissiveIntensity: 0.55,
      roughness: 0.62,
      metalness: 0.25,
      flatShading: true,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.58, 12, 56), this.portalRingMat);
    ring.position.y = centerY;
    ring.castShadow = true;
    ring.receiveShadow = true;
    group.add(ring);
    this.portalStoneRing = ring;

    // Floating rune ring.
    this.portalRuneMat = new THREE.MeshBasicMaterial({
      color: 0x6f69d8,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.portalFloatRing = new THREE.Mesh(new THREE.TorusGeometry(3.72, 0.075, 6, 64), this.portalRuneMat);
    this.portalFloatRing.position.y = centerY;
    group.add(this.portalFloatRing);

    // Swirling portal surface.
    this.portalUniforms = {
      uTime: { value: 0 },
      uActive: { value: 0 },
      uColorA: { value: new THREE.Color(0x4a2dff) },
      uColorB: { value: new THREE.Color(0xff5cd6) },
    };
    const discMat = new THREE.ShaderMaterial({
      uniforms: this.portalUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uActive;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float edge = 1.0 - smoothstep(0.94, 1.0, r);
          float swirlA = sin(a * 5.0 + r * 9.0 - uTime * (1.2 + uActive * 2.0)) * 0.5 + 0.5;
          float swirlB = sin(a * 3.0 - r * 5.5 + uTime * 0.9) * 0.5 + 0.5;
          float mixValue = smoothstep(0.2, 0.85, swirlA * 0.62 + swirlB * 0.38);
          vec3 activeColor = mix(uColorA, uColorB, mixValue);
          activeColor += vec3(1.0, 0.88, 1.0) * pow(max(0.0, 1.0 - r), 3.5) * 0.5;
          vec3 inactiveColor = vec3(0.035, 0.026, 0.075) + vec3(0.03, 0.02, 0.08) * swirlA;
          vec3 col = mix(inactiveColor, activeColor, uActive);
          float alpha = edge * mix(0.62, 0.96, uActive);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.portalDisc = new THREE.Mesh(new THREE.CircleGeometry(3.82, 64), discMat);
    this.portalDisc.position.set(0, centerY, -0.32);
    this.portalDisc.renderOrder = 2;
    group.add(this.portalDisc);

    this.portalGlowMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0x6d5cff,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.portalGlow = new THREE.Sprite(this.portalGlowMat);
    this.portalGlow.position.set(0, centerY, 0.1);
    this.portalGlow.scale.setScalar(11);
    group.add(this.portalGlow);

    // Flanking pillars.
    [-1, 1].forEach((side) => {
      const px = side * 5.65;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.95, 9.2, 8), this.stoneMat);
      pillar.position.set(px, 4.55, 0);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      group.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 2.1), this.stoneMat);
      cap.position.set(px, 9.35, 0);
      cap.castShadow = true;
      group.add(cap);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.0, 6), this.stoneMat);
      spike.position.set(px, 10.6, 0);
      spike.castShadow = true;
      group.add(spike);

      this.colliders.push({ x: this.portalPos.x + px, z: this.portalPos.z, r: 1.05, kind: 'portal' });
    });

    this.portalLight = new THREE.PointLight(0x6f6cff, 18, 26, 2);
    this.portalLight.position.set(0, centerY, 1.6);
    group.add(this.portalLight);

    this.scene.add(group);
  }

  createParticles() {
    const random = mulberry32(2024);
    this.fireflyCount = 200;
    this.fireflyBase = new Float32Array(this.fireflyCount * 3);
    this.fireflyData = [];
    const fireflyPositions = new Float32Array(this.fireflyCount * 3);
    for (let i = 0; i < this.fireflyCount; i += 1) {
      let x;
      let z;
      if (random() < 0.55) {
        const t = random();
        const side = (random() - 0.5) * 28;
        const p = this.getSpawnPointAlongPath(t, side);
        x = p.x + (random() - 0.5) * 7;
        z = p.z + (random() - 0.5) * 7;
      } else {
        const angle = random() * TWO_PI;
        const radius = Math.sqrt(random()) * 120;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
      }
      const y = this.heightAt(x, z) + 0.55 + random() * 3.3;
      this.fireflyBase[i * 3] = x;
      this.fireflyBase[i * 3 + 1] = y;
      this.fireflyBase[i * 3 + 2] = z;
      fireflyPositions[i * 3] = x;
      fireflyPositions[i * 3 + 1] = y;
      fireflyPositions[i * 3 + 2] = z;
      this.fireflyData.push({
        phase: random() * TWO_PI,
        speed: 0.35 + random() * 0.8,
        radius: 0.5 + random() * 1.4,
      });
    }
    const fireflyGeo = new THREE.BufferGeometry();
    fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: this.pre.firefly.getHex(),
      size: 0.52,
      map: getGlowTexture(),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    this.fireflies = new THREE.Points(fireflyGeo, this.fireflyMat);
    this.fireflies.frustumCulled = false;
    this.scene.add(this.fireflies);

    // Ambient floating dust.
    const dustCount = 520;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      const angle = random() * TWO_PI;
      const radius = Math.sqrt(random()) * 110;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      dustPositions[i * 3] = x;
      dustPositions[i * 3 + 1] = this.heightAt(x, z) + 1 + random() * 9;
      dustPositions[i * 3 + 2] = z;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: 0xbcd2ff,
      size: 0.18,
      map: getGlowTexture(),
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    this.dust = new THREE.Points(dustGeo, this.dustMat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    // Drifting ash around the player in the cursed phase.
    this.ashCount = 420;
    this.ashOffsets = new Float32Array(this.ashCount * 3);
    this.ashSpeeds = new Float32Array(this.ashCount);
    const ashPositions = new Float32Array(this.ashCount * 3);
    for (let i = 0; i < this.ashCount; i += 1) {
      this.ashOffsets[i * 3] = (random() - 0.5) * 54;
      this.ashOffsets[i * 3 + 1] = random() * 20;
      this.ashOffsets[i * 3 + 2] = (random() - 0.5) * 54;
      this.ashSpeeds[i] = 0.55 + random() * 1.2;
      ashPositions[i * 3] = this.ashOffsets[i * 3];
      ashPositions[i * 3 + 1] = this.ashOffsets[i * 3 + 1];
      ashPositions[i * 3 + 2] = this.ashOffsets[i * 3 + 2];
    }
    const ashGeo = new THREE.BufferGeometry();
    ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPositions, 3));
    this.ashMat = new THREE.PointsMaterial({
      color: 0xff7a63,
      size: 0.2,
      map: getGlowTexture(),
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    this.ash = new THREE.Points(ashGeo, this.ashMat);
    this.ash.frustumCulled = false;
    this.ash.visible = false;
    this.scene.add(this.ash);
  }

  setPhase(phase) {
    if (phase !== 2 || this.phase === 2) return;
    this.phase = 2;
    this.phaseT = 0;
    this.portalActive = true;
    this.deadTreeGroup.visible = true;
    this.ash.visible = true;
    this.applyTreePhaseColors();
    this.mushroomCapMat.color.setHex(0xff5147);
    this.mushroomCapMat.emissive.setHex(0xff2334);
    this.innerRuneColorTarget = new THREE.Color(0xff3b5c);
  }

  collectWand() {
    if (this.wandCollected) return;
    this.wandCollected = true;
    this.wandGroup.visible = false;
    this.wandBeam.visible = false;
    this.beaconGlow.visible = false;
    this.wandLight.visible = false;
  }

  applyAtmosphere(t) {
    const pre = this.pre;
    const post = this.post;
    this.scene.fog.color.lerpColors(pre.fogColor, post.fogColor, t);
    this.scene.fog.density = lerp(pre.fogDensity, post.fogDensity, t);

    this.skyUniforms.uTop.value.lerpColors(pre.skyTop, post.skyTop, t);
    this.skyUniforms.uBottom.value.lerpColors(pre.skyBottom, post.skyBottom, t);
    this.skyUniforms.uGlow.value.lerpColors(pre.skyGlow, post.skyGlow, t);
    this.skyUniforms.uGlowStrength.value = lerp(pre.glowStrength, post.glowStrength, t);

    this.hemi.color.lerpColors(pre.hemiSky, post.hemiSky, t);
    this.hemi.groundColor.lerpColors(pre.hemiGround, post.hemiGround, t);
    this.hemi.intensity = lerp(pre.hemiIntensity, post.hemiIntensity, t);
    this.ambient.color.lerpColors(pre.ambientColor, post.ambientColor, t);
    this.ambient.intensity = lerp(pre.ambientIntensity, post.ambientIntensity, t);
    this.moonLight.color.lerpColors(pre.dirColor, post.dirColor, t);
    this.moonLight.intensity = lerp(pre.dirIntensity, post.dirIntensity, t);

    this.starMaterial.color.lerpColors(pre.stars, post.stars, t);
    this.moonMaterial.color.lerpColors(pre.moon, post.moon, t);
    this.moonGlowMaterial.color.lerpColors(pre.moon, post.moon, t);
    this.moonGlowMaterial.opacity = lerp(0.32, 0.46, t);

    this.terrainMat.color.lerpColors(pre.terrainTint, post.terrainTint, t);
    this.fireflyMat.color.lerpColors(pre.firefly, post.firefly, t);
    this.dustMat.color.setRGB(lerp(0.74, 1, t), lerp(0.82, 0.42, t), lerp(1, 0.35, t));
    if (this.mountainMat) {
      this.mountainMat.color.setRGB(lerp(0.085, 0.12, t), lerp(0.105, 0.055, t), lerp(0.17, 0.065, t));
    }

    this.runeRing.material.color.lerpColors(pre.altarRune, post.altarRune, t);
    this.innerRuneRing.material.color.lerpColors(pre.altarRune, post.altarRune, t);
    this.altarRuneMat.color.lerpColors(pre.altarRune, post.altarRune, t);
    this.altarLight.color.lerpColors(pre.altarLight, post.altarLight, t);
    this.flameSprites.forEach(({ material }) => {
      material.color.lerpColors(pre.flame, post.flame, t);
    });

    this.portalRuneMat.color.lerpColors(pre.portalRune, post.portalRune, t);
    this.portalRuneRing.material.color.lerpColors(pre.portalRune, post.portalRune, t);
    this.portalGlowMat.color.lerpColors(new THREE.Color(0x6d5cff), new THREE.Color(0xff4fb4), t);
    this.portalRingMat.emissive.lerpColors(new THREE.Color(0x1d1640), new THREE.Color(0x6f2466), t);
    this.portalRingMat.emissiveIntensity = lerp(0.55, 1.3, t);
    this.portalLight.color.lerpColors(new THREE.Color(0x6f6cff), new THREE.Color(0xff4fbf), t);
    this.portalUniforms.uActive.value = smoothstep(0.05, 0.55, t);
  }

  markWandCollected() {
    this.collectWand();
  }

  resolveCollisions(position, radius) {
    for (let iteration = 0; iteration < 2; iteration += 1) {
      for (const c of this.colliders) {
        const dx = position.x - c.x;
        const dz = position.z - c.z;
        const minDist = c.r + radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.0001;
          const push = minDist - dist;
          position.x += (dx / dist) * push;
          position.z += (dz / dist) * push;
        }
      }
    }
    const distance = Math.hypot(position.x, position.z);
    if (distance > WORLD_RADIUS) {
      const scale = WORLD_RADIUS / distance;
      position.x *= scale;
      position.z *= scale;
    }
  }

  clipCamera(origin, desired) {
    let maxT = 1;
    for (const c of this.colliders) {
      // Low props shouldn't yank the camera in close and hide the wizard.
      if (c.kind === 'rock' || c.kind === 'pedestal' || c.kind === 'brazier') continue;
      const t = segmentCircleHit(origin.x, origin.z, desired.x, desired.z, c.x, c.z, c.r + 0.32);
      if (t !== null && t < maxT) maxT = t;
    }
    if (maxT < 1) {
      const clamped = Math.max(0.32, maxT * 0.9);
      return origin.clone().lerp(desired, clamped);
    }
    return desired;
  }

  update(dt, time, player) {
    this.time = time;

    if (this.phase === 2) {
      this.phaseT = Math.min(1, this.phaseT + dt / 3.6);
      this.applyAtmosphere(smoothstep(0, 1, this.phaseT));
    }

    // Moonlight follows the player so shadows remain crisp.
    this.moonLight.position.set(player.position.x + 34, player.position.y + 52, player.position.z + 24);
    this.moonLight.target.position.set(player.position.x, player.position.y, player.position.z);
    this.moonLight.target.updateMatrixWorld();

    // Sun/moon and star motion.
    this.stars.rotation.y = time * 0.0035;

    // Wand hover and glow.
    if (!this.wandCollected) {
      const bob = Math.sin(time * 1.7) * 0.16;
      this.wandGroup.position.set(this.wandPos.x, this.wandPos.y + 3.15 + bob, this.wandPos.z);
      this.wandGroup.rotation.y = time * 0.9;
      this.wandGroup.rotation.z = 0.16 + Math.sin(time * 1.2) * 0.08;
      const pulse = 0.82 + Math.sin(time * 4.2) * 0.18;
      this.wandGlow.scale.setScalar(1.65 + pulse * 0.5);
      this.wandOrb.material.emissiveIntensity = 1.35 + pulse * 0.8;
      this.wandLight.intensity = 10 + pulse * 8;
      this.wandLight.position.set(
        this.wandPos.x,
        this.wandPos.y + 4.1 + bob,
        this.wandPos.z,
      );
      // Fade the marker beam when the player is already at the altar so it
      // never whites out the close-up view.
      const distanceToWand = Math.hypot(player.position.x - this.wandPos.x, player.position.z - this.wandPos.z);
      const beamVisibility = smoothstep(7, 24, distanceToWand);
      this.beaconGlow.material.opacity = (0.55 + pulse * 0.3) * beamVisibility;
      this.beaconGlow.scale.setScalar(5.0 + pulse * 1.5);
      this.wandBeamMat.opacity = (0.07 + pulse * 0.055) * beamVisibility;
    }

    this.runeRing.rotation.z = time * 0.08;
    this.innerRuneRing.rotation.z = -time * 0.15;
    this.runeRing.material.opacity = (this.wandCollected ? 0.16 : 0.36) + Math.sin(time * 2.4) * 0.08;
    this.innerRuneRing.material.opacity = 0.28 + Math.sin(time * 2.4 + 1) * 0.1;

    this.flameSprites.forEach(({ sprite, seed }) => {
      const flicker = 0.86 + Math.sin(time * 9 + seed) * 0.1 + Math.sin(time * 17 + seed * 2) * 0.06;
      sprite.scale.set(1.05 * flicker, 1.85 * flicker, 1);
      sprite.material.opacity = 0.82 + flicker * 0.12;
    });

    // Portal animation.
    this.portalUniforms.uTime.value = time;
    this.portalFloatRing.rotation.z = time * (this.portalActive ? 0.42 : 0.08);
    this.portalRuneRing.rotation.z = -time * (this.portalActive ? 0.2 : 0.04);
    const portalT = smoothstep(0.05, 0.55, this.phaseT);
    const portalPulse = 0.5 + Math.sin(time * 2.8) * 0.5;
    this.portalGlowMat.opacity = lerp(0.13, 0.52 + portalPulse * 0.16, portalT);
    this.portalGlow.scale.setScalar(lerp(10, 13.5 + portalPulse * 1.5, portalT));
    this.portalRuneMat.opacity = lerp(0.25, 0.78 + portalPulse * 0.15, portalT);
    this.portalRuneRing.material.opacity = lerp(0.22, 0.55, portalT);
    this.portalLight.intensity = lerp(14, 42 + portalPulse * 16, portalT);
    this.portalRuneRing.material.needsUpdate = false;

    // Fireflies drift around their anchor points.
    const ffPositions = this.fireflies.geometry.attributes.position.array;
    for (let i = 0; i < this.fireflyCount; i += 1) {
      const data = this.fireflyData[i];
      const base = i * 3;
      ffPositions[base] = this.fireflyBase[base] + Math.sin(time * data.speed + data.phase) * data.radius;
      ffPositions[base + 1] = this.fireflyBase[base + 1] + Math.sin(time * data.speed * 1.7 + data.phase * 1.3) * 0.45;
      ffPositions[base + 2] = this.fireflyBase[base + 2] + Math.cos(time * data.speed * 0.8 + data.phase) * data.radius;
    }
    this.fireflies.geometry.attributes.position.needsUpdate = true;

    // Slow dust rotation.
    this.dust.rotation.y = time * 0.006;

    // Drifting ash follows the player.
    if (this.phase === 2) {
      this.ash.position.set(player.position.x, 0, player.position.z);
      const positions = this.ash.geometry.attributes.position.array;
      for (let i = 0; i < this.ashCount; i += 1) {
        const base = i * 3;
        positions[base + 1] -= this.ashSpeeds[i] * dt;
        positions[base] += Math.sin(time * 0.7 + i) * dt * 0.35 + dt * 0.25;
        if (positions[base + 1] < 0) {
          positions[base + 1] = 20;
          positions[base] = (Math.random() - 0.5) * 54;
          positions[base + 2] = (Math.random() - 0.5) * 54;
        }
      }
      this.ash.geometry.attributes.position.needsUpdate = true;
    }
  }
}
