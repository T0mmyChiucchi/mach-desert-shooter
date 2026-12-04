import * as THREE from 'three';
import { disposeObjectTree } from './GeometryUtils.ts';

/**
 * Owns WebGLRenderer (capped dpr <= 2), PerspectiveCamera, sun-bleached Tatooine lighting,
 * distant binary suns sky group, and exponential desert heat fog.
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
    this.scene.background = new THREE.Color(0xf3cf9a);
    this.scene.fog = new THREE.FogExp2(0xebc18b, 0.00245);

    this.camera = new THREE.PerspectiveCamera(65, width / height, 0.5, 1800);

    // Warm sun-bleached desert fill + crisp directional sunlight
    const hemiLight = new THREE.HemisphereLight(0xfff3db, 0xc4733d, 1.2);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d2, 2.35);
    sunLight.position.set(160, 195, -240);
    this.scene.add(sunLight);

    // Distant stylized binary suns sky backdrop anchored around camera each frame
    this.skyGroup = this.createBinarySunsBackdrop();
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

  private createBinarySunsBackdrop(): THREE.Group {
    const group = new THREE.Group();

    const majorSunGeo = new THREE.SphereGeometry(56, 16, 12);
    const majorSunMat = new THREE.MeshBasicMaterial({
      color: 0xfff5d6,
      fog: false,
      depthWrite: false,
    });
    const majorSun = new THREE.Mesh(majorSunGeo, majorSunMat);
    majorSun.position.set(360, 290, -1100);
    group.add(majorSun);

    const minorSunGeo = new THREE.SphereGeometry(32, 14, 10);
    const minorSunMat = new THREE.MeshBasicMaterial({
      color: 0xffba6b,
      fog: false,
      depthWrite: false,
    });
    const minorSun = new THREE.Mesh(minorSunGeo, minorSunMat);
    minorSun.position.set(490, 220, -1100);
    group.add(minorSun);

    return group;
  }
}
