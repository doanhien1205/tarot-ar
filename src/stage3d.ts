// The Three.js stage. Everything 3D lives here: renderer, lighting, the
// Blender-built card and armillary models, drifting dust, and the light the
// user's hand carries.
//
// World units are CSS pixels and the camera is placed so that the z = 0 plane
// maps 1:1 onto the viewport. Layout code can therefore keep thinking in
// screen pixels, and depth (z) is pure added drama.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const FOV = 30;

// Additive glow that leaves the canvas alpha untouched. Three's stock
// AdditiveBlending also adds alpha, which paints opaque black boxes over the
// camera feed showing through the transparent canvas.
const GLOW_BLEND = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;
const BASE = import.meta.env.BASE_URL;

export interface Anchor {
  x: number; // viewport px
  y: number;
  z: number;
  r: number; // on-screen radius, px
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 10, 10000);
  /** Distance at which one world unit is one CSS pixel. */
  dist = 1000;
  W = 1;
  H = 1;

  private cardTemplate!: THREE.Group;
  private backMaterial!: THREE.MeshStandardMaterial;
  private edgeMaterial!: THREE.MeshStandardMaterial;
  private armillary = new THREE.Group();
  private rings: { obj: THREE.Object3D; axis: "x" | "y" | "z"; speed: number }[] = [];
  private crystal: THREE.Mesh | null = null;
  private crystalMaterial!: THREE.MeshPhysicalMaterial;
  private glowMaterial: THREE.MeshStandardMaterial | null = null;
  private anchor: Anchor = { x: 0, y: 0, z: 0, r: 100 };
  private spin = 1;
  private pulse = 0;
  private dust!: THREE.Points;
  private handLight = new THREE.PointLight(0xffd9a0, 0, 0, 2);
  private key = new THREE.DirectionalLight(0xfff0d8, 1.0);
  private halo!: THREE.Mesh;
  private dim!: THREE.Mesh;
  private dimTarget = 0;
  readonly ready: Promise<void>;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(innerWidth < 720 ? 1024 : 2048);
    this.key.shadow.bias = -0.0015;
    this.key.shadow.normalBias = 1.2;
    this.key.shadow.radius = 5;
    this.scene.add(this.key, this.key.target, new THREE.AmbientLight(0xfff2e0, 0.22), this.handLight, this.armillary);

    // Something for the cards to cast their shadows onto: an invisible sheet
    // floating just behind them, so they read as hovering in the room.
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.32 }));
    sheet.name = "shadow-sheet";
    sheet.position.z = -46;
    sheet.receiveShadow = true;
    this.scene.add(sheet);

    this.resize();
    this.ready = this.load();
  }

  // ---- assets ---------------------------------------------------------------

  private async load() {
    const gltf = new GLTFLoader();
    const [card, arm, env, back] = await Promise.all([
      gltf.loadAsync(`${BASE}models/card.glb`),
      gltf.loadAsync(`${BASE}models/armillary.glb`),
      new HDRLoader().loadAsync(`${BASE}env/altar.hdr`),
      loadImage(`${BASE}card-back.svg`),
    ]);

    // Environment: the Cycles-rendered softboxes become the gold's reflections.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    env.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.environment = pmrem.fromEquirectangular(env).texture;
    this.scene.environmentIntensity = 1.0;
    env.dispose();
    pmrem.dispose();

    // Card back: the SVG art, plus a mask so only the gold linework is metallic.
    const { map, orm } = backTextures(back, this.renderer.capabilities.getMaxAnisotropy());
    this.backMaterial = new THREE.MeshStandardMaterial({ map, metalnessMap: orm, roughnessMap: orm, metalness: 1, roughness: 1 });
    this.edgeMaterial = new THREE.MeshStandardMaterial({ color: 0xf2c56b, metalness: 1, roughness: 0.28 });

    this.cardTemplate = card.scene.getObjectByName("card") as THREE.Group;
    this.cardTemplate.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const name = (o.material as THREE.Material).name;
        o.userData.slot = name;
        o.castShadow = true;
        o.receiveShadow = true;
        if (name === "back") o.material = this.backMaterial;
        if (name === "edge") o.material = this.edgeMaterial;
      }
    });

    this.setupArmillary(arm.scene);
    this.setupDust();

    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: glowTexture(), ...GLOW_BLEND, premultipliedAlpha: true, opacity: 0 }),
    );
    this.dim = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x05040f, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.dim.position.z = 150;
    this.dim.renderOrder = 5;
    this.scene.add(this.halo, this.dim);
    this.resize();
  }

  private setupArmillary(root: THREE.Object3D) {
    this.crystalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x3a2a96, emissive: 0x5b3dff, emissiveIntensity: 0.45, roughness: 0.08, metalness: 0.55,
      iridescence: 1, iridescenceIOR: 1.8, clearcoat: 1, flatShading: true,
    });
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshStandardMaterial;
      if (m.name === "gem") o.material = this.crystalMaterial;
      if (m.name === "glow") {
        this.glowMaterial ??= m;
        o.material = this.glowMaterial;
        m.emissiveIntensity = 1.2;
      }
    });
    const get = (n: string) => root.getObjectByName(n)!;
    this.crystal = get("crystal") as THREE.Mesh;
    // Nested gimbals: each ring turns about a different diameter.
    get("ring_outer").rotation.set(Math.PI / 2, 0, 0);
    get("ring_mid").rotation.set(Math.PI / 2, 0.9, 0);
    get("ring_inner").rotation.set(0.5, 0, 1.2);
    this.rings = [
      { obj: get("ring_outer"), axis: "y", speed: 0.16 },
      { obj: get("ring_mid"), axis: "x", speed: -0.23 },
      { obj: get("ring_inner"), axis: "y", speed: 0.31 },
      { obj: get("stars"), axis: "y", speed: 0.04 },
      { obj: get("crystal"), axis: "y", speed: 0.5 },
    ];
    this.armillary.add(root);
    this.armillary.rotation.set(0.42, 0, 0.41); // tipped like the Earth's axis
    this.armillary.scale.setScalar(0.001);
  }

  private setupDust() {
    const N = 260;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 2;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 2;
      pos[i * 3 + 2] = Math.random();
      seed[i] = Math.random() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      ...GLOW_BLEND,
      uniforms: { uTime: { value: 0 }, uBox: { value: new THREE.Vector3(1, 1, 1) }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float seed;
        uniform float uTime; uniform vec3 uBox; uniform float uPx;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = fract(p.y * 0.5 + 0.5 + uTime * (0.006 + 0.004 * fract(seed))) * 2.0 - 1.0; // slow upward drift, wrapped
          p.x += sin(uTime * 0.25 + seed) * 0.03;
          vec3 w = vec3(p.x * uBox.x, p.y * uBox.y, mix(-uBox.z, uBox.z * 0.5, p.z));
          vec4 mv = modelViewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          float twinkle = 0.55 + 0.45 * sin(uTime * (0.8 + fract(seed * 7.0)) + seed * 13.0);
          vA = twinkle * smoothstep(1.0, 0.8, abs(p.y));
          gl_PointSize = uPx * (1.0 + 2.2 * fract(seed * 3.0)) * min(2.2, uBox.y * 3.7 / -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * a * a * vA * 0.55, 1.0);
        }`,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  // ---- cards ----------------------------------------------------------------

  /**
   * A fresh card (unit width). While it is in the deck both sides show the back
   * design; its own face material is attached only once it is drawn.
   */
  createCard(): { obj: THREE.Group; front: THREE.MeshPhysicalMaterial } {
    const obj = this.cardTemplate.clone();
    const front = new THREE.MeshPhysicalMaterial({ color: 0xefe6d0, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.3 });
    obj.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.slot === "front") o.material = this.backMaterial;
    });
    obj.rotation.order = "ZYX"; // z is always the on-screen spin, whichever face is up
    this.scene.add(obj);
    return { obj, front };
  }

  loadFace(obj: THREE.Group, material: THREE.MeshPhysicalMaterial, url: string, reversed: boolean) {
    new THREE.TextureLoader().load(url, (t) => {
      obj.traverse((o) => {
        if (o instanceof THREE.Mesh && o.userData.slot === "front") o.material = material;
      });
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false; // glTF UV convention
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      if (reversed) {
        t.center.set(0.5, 0.5);
        t.rotation = Math.PI;
      }
      material.map = t;
      material.color.set(0xffffff);
      material.needsUpdate = true;
    });
  }

  removeCard(obj: THREE.Group, front?: THREE.MeshPhysicalMaterial) {
    this.scene.remove(obj);
    front?.map?.dispose();
    front?.dispose();
  }

  /** World position that appears at viewport pixel (x, y) when placed at depth z. */
  toWorld(x: number, y: number, z: number, out: { x: number; y: number }) {
    const k = (this.dist - z) / this.dist;
    out.x = (x - this.W / 2) * k;
    out.y = (this.H / 2 - y) * k;
    return k;
  }

  // ---- per-frame inputs -----------------------------------------------------

  setArmillary(a: Anchor, spin: number) {
    this.anchor = a;
    this.spin = spin;
  }

  /** A flash through the crystal, e.g. when a card is revealed. */
  kick(amount = 1) {
    this.pulse = Math.min(2, this.pulse + amount);
  }

  setHalo(pose: { x: number; y: number; z: number; rz: number; w: number; h: number } | null) {
    if (!this.halo) return;
    const m = this.halo.material as THREE.MeshBasicMaterial;
    if (!pose) {
      m.opacity = 0;
      return;
    }
    m.opacity = 0.5;
    this.halo.position.set(pose.x, pose.y, pose.z - 2);
    this.halo.rotation.z = pose.rz;
    this.halo.scale.set(pose.w * 1.7, pose.h * 1.42, 1);
  }

  setDim(on: boolean) {
    this.dimTarget = on ? 0.62 : 0;
  }

  resize() {
    this.W = innerWidth;
    this.H = innerHeight;
    this.renderer.setPixelRatio(this.quality > 0 ? 1 : Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(this.W, this.H, false);
    this.dist = this.H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.aspect = this.W / this.H;
    this.camera.near = this.dist * 0.05;
    this.camera.far = this.dist * 4;
    this.camera.updateProjectionMatrix();

    const span = Math.max(this.W, this.H);
    this.key.position.set(-span * 0.35, span * 0.55, span * 1.1);
    const sc = this.key.shadow.camera;
    sc.left = -this.W * 0.75;
    sc.right = this.W * 0.75;
    sc.top = this.H * 0.75;
    sc.bottom = -this.H * 0.75;
    sc.near = 1;
    sc.far = span * 3;
    sc.updateProjectionMatrix();
    this.scene.getObjectByName("shadow-sheet")?.scale.set(this.W * 3, this.H * 3, 1);
    this.dim?.scale.set(this.W * 3, this.H * 3, 1);
    if (this.dust) (this.dust.material as THREE.ShaderMaterial).uniforms.uBox.value.set(this.W * 0.75, this.H * 0.75, this.dist * 0.45);
  }

  private p = { x: 0, y: 0 };

  // Adaptive quality: if frames stay slow, shed resolution first, then shadows.
  private quality = 0; // 0 full · 1 no supersampling · 2 no shadows either
  private slowFor = 0;
  private frameAvg = 0.016;

  private watchFrameRate(dt: number) {
    this.frameAvg += (dt - this.frameAvg) * 0.05;
    this.slowFor = this.frameAvg > 0.04 ? this.slowFor + dt : 0;
    if (this.slowFor < 2.5 || this.quality >= 2) return;
    this.quality++;
    this.slowFor = 0;
    this.frameAvg = 0.016;
    if (this.quality === 1) this.resize();
    else {
      this.renderer.shadowMap.enabled = false;
      this.key.castShadow = false;
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.material as THREE.Material).needsUpdate = true;
      });
    }
  }

  /**
   * @param tilt  -1..1 on each axis: phone tilt or mouse position. Moves the camera for real parallax.
   * @param hand  viewport px of the tracked hand, or null.
   */
  render(now: number, dt: number, tilt: { x: number; y: number }, hand: { x: number; y: number; pinch: boolean } | null) {
    const t = now / 1000;
    this.watchFrameRate(dt);
    this.camera.position.set(tilt.x * this.W * 0.045, -tilt.y * this.H * 0.04, this.dist);
    this.camera.lookAt(0, 0, 0);

    // Armillary: ease toward its anchor, spin with the room's energy.
    const a = this.anchor;
    const k = this.toWorld(a.x, a.y, a.z, this.p);
    const ease = Math.min(1, dt * 2.6);
    this.armillary.position.x += (this.p.x - this.armillary.position.x) * ease;
    this.armillary.position.y += (this.p.y - this.armillary.position.y) * ease;
    this.armillary.position.z += (a.z - this.armillary.position.z) * ease;
    const scale = (a.r * k) / 1.2; // the model's horizon ring has radius 1.2
    this.armillary.scale.setScalar(this.armillary.scale.x + (scale - this.armillary.scale.x) * ease);
    this.pulse *= Math.pow(0.12, dt);
    const speed = this.spin + this.pulse * 5;
    for (const r of this.rings) r.obj.rotation[r.axis] += r.speed * speed * dt;
    this.armillary.rotation.y += 0.05 * speed * dt;
    if (this.crystalMaterial) {
      this.crystalMaterial.emissiveIntensity = 0.45 + 0.15 * Math.sin(t * 1.7) + this.pulse * 3;
      this.crystal?.scale.setScalar(1 + this.pulse * 0.25 + 0.03 * Math.sin(t * 1.7));
    }
    if (this.glowMaterial) this.glowMaterial.emissiveIntensity = 1.2 + this.pulse * 4;

    // The hand is a lantern: gold foil glints as it moves over the cards.
    if (hand) {
      this.toWorld(hand.x, hand.y, 170, this.p);
      this.handLight.position.set(this.p.x, this.p.y, 170);
      this.handLight.intensity += ((hand.pinch ? 5.5 : 3) * 170 * 170 - this.handLight.intensity) * Math.min(1, dt * 8);
    } else this.handLight.intensity *= Math.pow(0.02, dt);

    if (this.dim) {
      const m = this.dim.material as THREE.MeshBasicMaterial;
      m.opacity += (this.dimTarget - m.opacity) * Math.min(1, dt * 6);
      this.dim.visible = m.opacity > 0.005;
    }
    if (this.dust) {
      const u = (this.dust.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = t;
      u.uPx.value = this.renderer.getPixelRatio();
    }
    this.renderer.render(this.scene, this.camera);
  }
}

// ---- texture helpers ---------------------------------------------------------

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${url}`));
    img.src = url;
  });
}

/** Colour map for the card back, and a roughness(G)/metalness(B) map derived from its gold linework. */
function backTextures(img: HTMLImageElement, anisotropy: number) {
  const w = 512;
  const h = Math.round((w * 600) / 350);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const src = ctx.getImageData(0, 0, w, h);
  const mask = document.createElement("canvas");
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext("2d")!;
  const dst = mctx.createImageData(w, h);
  for (let i = 0; i < src.data.length; i += 4) {
    // Gold is warm and bright; the indigo ground is cool and dark.
    const gold = Math.max(0, Math.min(1, (src.data[i] - src.data[i + 2]) / 90));
    dst.data[i] = 255;
    dst.data[i + 1] = Math.round(255 * (0.62 - 0.36 * gold)); // roughness
    dst.data[i + 2] = Math.round(255 * gold); // metalness
    dst.data[i + 3] = 255;
  }
  mctx.putImageData(dst, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const orm = new THREE.CanvasTexture(mask);
  for (const t of [map, orm]) {
    t.flipY = false;
    t.anisotropy = anisotropy;
  }
  return { map, orm };
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  grad.addColorStop(0, "rgba(255, 214, 140, 0.9)");
  grad.addColorStop(0.55, "rgba(255, 196, 110, 0.35)");
  grad.addColorStop(1, "rgba(255, 190, 100, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
