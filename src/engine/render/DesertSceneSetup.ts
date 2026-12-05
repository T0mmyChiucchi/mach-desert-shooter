import * as THREE from 'three';
import { buildSculptedDesertCloudGeometries } from './DesertCloudBuilder.ts';
import { disposeObjectTree } from './GeometryUtils.ts';

const HORIZON_FOG_HEX = 0xf2dcb8;
const SUN_POSITION = new THREE.Vector3(190, 215, -240);

const SKY_GRADIENT_GLSL = `
uniform vec3 uHorizonColor;
uniform vec3 uLowerSkyColor;
uniform vec3 uMidSkyColor;
uniform vec3 uZenithColor;
uniform vec3 uSunDir;
uniform vec3 uSunGlowColor;

vec3 evalDesertSkyGradient(vec3 dir, bool includeSunDisc) {
  float y = dir.y;
  float hLower = smoothstep(0.015, 0.17, y);
  float hMid = smoothstep(0.11, 0.44, y);
  float hTop = smoothstep(0.34, 0.90, y);

  vec3 col = mix(uHorizonColor, uLowerSkyColor, hLower);
  col = mix(col, uMidSkyColor, hMid);
  col = mix(col, uZenithColor, hTop);

  float sunCos = max(dot(dir, uSunDir), 0.0);
  float halo = pow(sunCos, 16.0) * 0.22 + pow(sunCos, 150.0) * 0.55;
  float disc = includeSunDisc ? smoothstep(0.9985, 0.9994, sunCos) * 0.85 : 0.0;
  return mix(col, uSunGlowColor, clamp(halo + disc, 0.0, 1.0));
}
`;

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
varying vec3 vDir;
${SKY_GRADIENT_GLSL}

void main() {
  vec3 col = evalDesertSkyGradient(normalize(vDir), true);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const CLOUD_SHELF_VERT = `
varying vec3 vSkyPos;
varying vec3 vNormalDir;
varying vec3 vVertColor;

void main() {
  vSkyPos = position;
  vNormalDir = normalize(normal);
  vVertColor = color;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CLOUD_SHELF_FRAG = `
varying vec3 vSkyPos;
varying vec3 vNormalDir;
varying vec3 vVertColor;
${SKY_GRADIENT_GLSL}

void main() {
  vec3 dir = normalize(vSkyPos);
  vec3 n = normalize(vNormalDir);
  vec3 skyCol = evalDesertSkyGradient(dir, false);

  // Preserve crisp sunlit warm-white upper faces vs cool steel-blue/slate undersides
  float sunWrap = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  float warmRim = pow(max(dot(dir, uSunDir), 0.0), 6.0) * max(n.y * 0.5 + 0.5, 0.0);
  vec3 cloudCol = vVertColor * (0.94 + sunWrap * 0.14) + uSunGlowColor * warmRim * 0.10;

  // Height-based horizon haze integration melts lower edges seamlessly into #f2dcb8 glow
  float horizonBlend = 1.0 - smoothstep(0.025, 0.165, dir.y);
  float baseWeight = 0.78 + 0.22 * clamp(-n.y * 0.5 + 0.5, 0.0, 1.0);
  float aerialFade = clamp(0.07 + horizonBlend * baseWeight * 0.91, 0.0, 0.98);
  vec3 hazeTarget = mix(skyCol, uHorizonColor, horizonBlend * 0.52);

  vec3 finalCol = mix(cloudCol, hazeTarget, aerialFade);
  gl_FragColor = vec4(finalCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const CIRRUS_VERT = `
attribute float aMask;
varying vec3 vSkyPos;
varying vec3 vVertColor;
varying float vMask;

void main() {
  vSkyPos = position;
  vVertColor = color;
  vMask = aMask;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CIRRUS_FRAG = `
varying vec3 vSkyPos;
varying vec3 vVertColor;
varying float vMask;

void main() {
  vec3 dir = normalize(vSkyPos);
  float horizonFade = smoothstep(0.08, 0.24, dir.y);
  float alpha = clamp(vMask * horizonFade * 0.52, 0.0, 0.56);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(vVertColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Owns WebGLRenderer (capped dpr <= 2), PerspectiveCamera, Monument Valley desert lighting,
 * procedural azure-to-cream gradient sky dome matched to FogExp2, and camera-anchored
 * wind-sheared sculpted desert cloud bands with horizon haze integration.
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
    const sharedSkyUniforms = {
      uHorizonColor: { value: new THREE.Color(HORIZON_FOG_HEX) },
      uLowerSkyColor: { value: new THREE.Color(0xb9ddf2) },
      uMidSkyColor: { value: new THREE.Color(0x6ebae8) },
      uZenithColor: { value: new THREE.Color(0x2f88df) },
      uSunDir: { value: sunDir },
      uSunGlowColor: { value: new THREE.Color(0xfff6dc) },
    };

    const skyGeo = new THREE.SphereGeometry(1750, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: sharedSkyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -10;
    group.add(skyDome);

    const clouds = buildSculptedDesertCloudGeometries(sunDir);

    const shelfMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_SHELF_VERT,
      fragmentShader: CLOUD_SHELF_FRAG,
      uniforms: sharedSkyUniforms,
      vertexColors: true,
      fog: false,
    });
    const cloudShelfMesh = new THREE.Mesh(clouds.shelfGeo, shelfMat);
    cloudShelfMesh.renderOrder = -5;
    group.add(cloudShelfMesh);

    const cirrusMat = new THREE.ShaderMaterial({
      vertexShader: CIRRUS_VERT,
      fragmentShader: CIRRUS_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const cloudCirrusMesh = new THREE.Mesh(clouds.cirrusGeo, cirrusMat);
    cloudCirrusMesh.renderOrder = -4;
    group.add(cloudCirrusMesh);

    return group;
  }
}
