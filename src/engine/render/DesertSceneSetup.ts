import * as THREE from 'three';
import { clamp } from '../../domain/math/Vec3.ts';
import {
  disposeObjectTree,
  mergePartsAndDispose,
  toFlatNonIndexedAndDispose,
} from './GeometryUtils.ts';

const HORIZON_FOG_HEX = 0xf2dcb8;
const SUN_POSITION = new THREE.Vector3(190, 215, -240);

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
varying vec3 vDir;
uniform vec3 uHorizonColor;
uniform vec3 uLowerSkyColor;
uniform vec3 uMidSkyColor;
uniform vec3 uZenithColor;
uniform vec3 uSunDir;
uniform vec3 uSunGlowColor;

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;

  float hLower = smoothstep(0.015, 0.17, y);
  float hMid = smoothstep(0.11, 0.44, y);
  float hTop = smoothstep(0.34, 0.90, y);

  vec3 col = mix(uHorizonColor, uLowerSkyColor, hLower);
  col = mix(col, uMidSkyColor, hMid);
  col = mix(col, uZenithColor, hTop);

  float sunCos = max(dot(dir, uSunDir), 0.0);
  float halo = pow(sunCos, 16.0) * 0.22 + pow(sunCos, 150.0) * 0.55;
  float disc = smoothstep(0.9985, 0.9994, sunCos) * 0.85;
  col = mix(col, uSunGlowColor, clamp(halo + disc, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const CLOUD_SUN_WHITE = new THREE.Color(0xfffef8);
const CLOUD_MID_ICE = new THREE.Color(0xedf4fa);
const CLOUD_SHADE_SLATE = new THREE.Color(0x88a2c2);
const SCRATCH_CLOUD_COLOR = new THREE.Color();

/**
 * Owns WebGLRenderer (capped dpr <= 2), PerspectiveCamera, Monument Valley desert lighting,
 * procedural azure-to-cream gradient sky dome matched to FogExp2, and camera-anchored
 * stylized sculpted cloud banks.
 */
export class DesertSceneSetup {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  private readonly skyGroup: THREE.Group;
  private readonly resizeObserver: ResizeObserver;
  private readonly container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    const canvas = this.renderer.domElement;
    canvas.className = 'game-canvas';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(HORIZON_FOG_HEX);
    this.scene.fog = new THREE.FogExp2(HORIZON_FOG_HEX, 0.00215);

    this.camera = new THREE.PerspectiveCamera(65, width / height, 0.5, 2400);

    // Cool azure sky hemisphere fill + crisp warm desert sunlight
    const hemiLight = new THREE.HemisphereLight(0xcbe6ff, 0xc9965c, 1.18);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4de, 2.45);
    sunLight.position.copy(SUN_POSITION);
    this.scene.add(sunLight);

    this.skyGroup = this.createSkyAtmosphereRig();
    this.scene.add(this.skyGroup);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public syncSkyAnchor(): void {
    this.skyGroup.position.copy(this.camera.position);
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  public handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    disposeObjectTree(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private createSkyAtmosphereRig(): THREE.Group {
    const group = new THREE.Group();

    const sunDir = SUN_POSITION.clone().normalize();
    const skyGeo = new THREE.SphereGeometry(1750, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        uHorizonColor: { value: new THREE.Color(HORIZON_FOG_HEX) },
        uLowerSkyColor: { value: new THREE.Color(0xb9ddf2) },
        uMidSkyColor: { value: new THREE.Color(0x6ebae8) },
        uZenithColor: { value: new THREE.Color(0x2f88df) },
        uSunDir: { value: sunDir },
        uSunGlowColor: { value: new THREE.Color(0xfff6dc) },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -10;
    group.add(skyDome);

    const cloudGeo = buildStylizedCloudRingGeometry();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
      metalness: 0.0,
      emissive: 0x3b4859,
      emissiveIntensity: 0.44,
      fog: false,
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    cloudMesh.renderOrder = -5;
    group.add(cloudMesh);

    return group;
  }
}

interface CloudBankSpec {
  azimuthRad: number;
  elevationY: number;
  distance: number;
  length: number;
  height: number;
  depth: number;
  lobes: number;
  seed: number;
}

const CLOUD_BANKS: readonly CloudBankSpec[] = [
  // Sweeping northern / forward-horizon cloud anvil banks
  { azimuthRad: -1.65, elevationY: 265, distance: 1420, length: 340, height: 68, depth: 115, lobes: 5, seed: 1.1 },
  { azimuthRad: -1.18, elevationY: 335, distance: 1460, length: 245, height: 52, depth: 92, lobes: 4, seed: 2.3 },
  { azimuthRad: -2.22, elevationY: 230, distance: 1440, length: 290, height: 56, depth: 105, lobes: 4, seed: 3.4 },
  // Eastern & southeastern banks
  { azimuthRad: -0.45, elevationY: 310, distance: 1450, length: 270, height: 60, depth: 100, lobes: 4, seed: 4.5 },
  { azimuthRad: 0.18, elevationY: 245, distance: 1410, length: 310, height: 54, depth: 98, lobes: 5, seed: 5.6 },
  { azimuthRad: 0.88, elevationY: 360, distance: 1470, length: 220, height: 48, depth: 85, lobes: 3, seed: 6.7 },
  // Southern & western high desert cumulus shelves
  { azimuthRad: 1.58, elevationY: 280, distance: 1430, length: 350, height: 64, depth: 112, lobes: 5, seed: 7.8 },
  { azimuthRad: 2.25, elevationY: 225, distance: 1420, length: 260, height: 48, depth: 90, lobes: 4, seed: 8.9 },
  { azimuthRad: 2.95, elevationY: 340, distance: 1465, length: 295, height: 60, depth: 102, lobes: 4, seed: 10.1 },
  { azimuthRad: -2.85, elevationY: 390, distance: 1480, length: 215, height: 46, depth: 82, lobes: 3, seed: 11.2 },
];

function buildStylizedCloudRingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (let b = 0; b < CLOUD_BANKS.length; b++) {
    const bank = CLOUD_BANKS[b];
    const dirX = Math.cos(bank.azimuthRad);
    const dirZ = Math.sin(bank.azimuthRad);
    const tanX = -dirZ;
    const tanZ = dirX;

    for (let l = 0; l < bank.lobes; l++) {
      const frac = bank.lobes > 1 ? l / (bank.lobes - 1) - 0.5 : 0;
      const arch = 1 - Math.abs(frac) * 0.72;
      const lobeW = (bank.length / bank.lobes) * (1.25 + 0.35 * Math.sin(bank.seed + l * 2.1));
      const lobeH = bank.height * arch * (0.78 + 0.34 * Math.cos(bank.seed * 1.7 + l));
      const lobeD = bank.depth * (0.8 + 0.3 * Math.sin(l * 1.9 + bank.seed));

      const puff = buildFlatBottomCloudLobe(lobeW, lobeH, lobeD);
      // Orient puff tangential to the sky sphere around the camera
      puff.rotateY(-bank.azimuthRad);

      const spanOffset = frac * bank.length * 0.82;
      const radialOffset = Math.sin(l * 2.4 + bank.seed) * 32;
      const vertOffset = Math.cos(l * 1.8 + bank.seed) * 14;

      const cx = dirX * (bank.distance + radialOffset) + tanX * spanOffset;
      const cy = bank.elevationY + vertOffset;
      const cz = dirZ * (bank.distance + radialOffset) + tanZ * spanOffset;
      puff.translate(cx, cy, cz);

      parts.push(puff);
    }
  }

  return mergePartsAndDispose(parts);
}

function buildFlatBottomCloudLobe(
  width: number,
  height: number,
  depth: number,
): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 1);
  const pos = base.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    // Sculpt a crisp flat underside cloud shelf and billowing upper anvil facets
    if (y < -0.14) {
      y = -0.14 + (y + 0.14) * 0.12;
    } else if (y > 0.45) {
      y = 0.45 + (y - 0.45) * 1.15;
    }

    pos.setXYZ(i, x * width * 0.5, y * height, z * depth * 0.5);
  }
  pos.needsUpdate = true;

  const flat = toFlatNonIndexedAndDispose(base);
  const flatPos = flat.getAttribute('position') as THREE.BufferAttribute;
  const flatNorm = flat.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(flatPos.count * 3);

  for (let i = 0; i < flatPos.count; i += 3) {
    const ny = flatNorm.getY(i);
    if (ny > 0.2) {
      const topT = clamp((ny - 0.2) / 0.75, 0, 1);
      SCRATCH_CLOUD_COLOR.copy(CLOUD_MID_ICE).lerp(CLOUD_SUN_WHITE, topT);
    } else if (ny < -0.15) {
      const botT = clamp((-ny - 0.15) / 0.75, 0, 1);
      SCRATCH_CLOUD_COLOR.copy(CLOUD_MID_ICE).lerp(CLOUD_SHADE_SLATE, botT);
    } else {
      SCRATCH_CLOUD_COLOR.copy(CLOUD_MID_ICE);
    }

    for (let k = 0; k < 3; k++) {
      const idx = (i + k) * 3;
      colors[idx] = SCRATCH_CLOUD_COLOR.r;
      colors[idx + 1] = SCRATCH_CLOUD_COLOR.g;
      colors[idx + 2] = SCRATCH_CLOUD_COLOR.b;
    }
  }

  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}
