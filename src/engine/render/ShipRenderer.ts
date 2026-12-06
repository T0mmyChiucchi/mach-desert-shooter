import * as THREE from 'three';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import type { MachBreakTier } from '../../domain/events/DomainEvents.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { DriftVaporCone } from './DriftVaporCone.ts';
import { disposeObjectTree } from './GeometryUtils.ts';
import { ThrusterBeamRenderer } from './ThrusterBeamRenderer.ts';
import { buildTrimaranPartGeometries } from './TrimaranMeshBuilder.ts';

const REACTOR_HALO_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const REACTOR_HALO_FRAG = `
varying vec2 vUv;
uniform vec3 uColor;
uniform float uIntensity;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float core = exp(-r * r * 11.0) * 0.70;
  float corona = exp(-r * r * 3.8) * 0.38;
  float edge = 1.0 - smoothstep(0.65, 1.0, r);
  float alpha = (core + corona) * edge * uIntensity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * (1.2 + core) * alpha, alpha);
}
`;

/**
 * 3-pod trimaran desert Mach-interceptor hover-speeder renderer with smooth brushed-gunmetal
 * nacelles, glowing blue circular rear reactor core, pure twin Mach 1-6 outboard thruster beams,
 * continuous high-G drift vapor cone, sonic shock-cone pulse, and ground shadow disc.
 */
export class ShipRenderer {
  public readonly group = new THREE.Group();
  private readonly thrusters: ThrusterBeamRenderer;
  private readonly driftVaporCone: DriftVaporCone;
  private readonly shadowDisc: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly machCone: THREE.Mesh;
  private readonly machConeMat: THREE.MeshBasicMaterial;
  private readonly silverMat: THREE.MeshStandardMaterial;
  private readonly darkMat: THREE.MeshStandardMaterial;
  private readonly nozzleThroatMat: THREE.MeshBasicMaterial;
  private readonly reactorCoreMat: THREE.MeshStandardMaterial;
  private readonly reactorHalo: THREE.Mesh;
  private readonly reactorHaloMat: THREE.ShaderMaterial;
  private machPulse = 0;
  private burnoutFlare = 0;

  constructor(scene: THREE.Scene) {
    this.group.rotation.order = 'YXZ';

    this.silverMat = new THREE.MeshStandardMaterial({
      color: 0xcdd4dc,
      flatShading: false,
      roughness: 0.24,
      metalness: 0.62,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x22272f,
      flatShading: false,
      roughness: 0.40,
      metalness: 0.50,
    });
    const goldBandMat = new THREE.MeshStandardMaterial({
      color: 0xffc629,
      emissive: 0x4a2f00,
      emissiveIntensity: 0.44,
      flatShading: false,
      roughness: 0.24,
      metalness: 0.56,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xd0f9ff,
      emissive: 0x4beeff,
      emissiveIntensity: 1.45,
      flatShading: false,
      roughness: 0.12,
      metalness: 0.72,
    });
    this.nozzleThroatMat = new THREE.MeshBasicMaterial({
      color: 0x70ecff,
      fog: false,
    });
    this.reactorCoreMat = new THREE.MeshStandardMaterial({
      color: 0xc2fbff,
      emissive: 0x24e6ff,
      emissiveIntensity: 2.05,
      flatShading: false,
      roughness: 0.16,
      metalness: 0.22,
      fog: false,
    });

    const parts = buildTrimaranPartGeometries();
    this.group.add(new THREE.Mesh(parts.silverGeo, this.silverMat));
    this.group.add(new THREE.Mesh(parts.darkGeo, this.darkMat));
    this.group.add(new THREE.Mesh(parts.goldGeo, goldBandMat));
    this.group.add(new THREE.Mesh(parts.canopyGeo, canopyMat));
    this.group.add(new THREE.Mesh(parts.throatGeo, this.nozzleThroatMat));
    this.group.add(new THREE.Mesh(parts.reactorCoreGeo, this.reactorCoreMat));

    this.reactorHaloMat = new THREE.ShaderMaterial({
      vertexShader: REACTOR_HALO_VERT,
      fragmentShader: REACTOR_HALO_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0x45ebff) },
        uIntensity: { value: 0.72 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.reactorHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), this.reactorHaloMat);
    this.reactorHalo.position.set(0, 0.04, 2.895);
    this.reactorHalo.renderOrder = 1;
    this.group.add(this.reactorHalo);

    this.thrusters = new ThrusterBeamRenderer(this.group);
    this.driftVaporCone = new DriftVaporCone(this.group);

    const coneGeo = new THREE.ConeGeometry(3.2, 6.4, 20, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    this.machConeMat = new THREE.MeshBasicMaterial({
      color: 0xdffbff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.machCone = new THREE.Mesh(coneGeo, this.machConeMat);
    this.machCone.visible = false;
    this.machCone.renderOrder = 3;
    this.group.add(this.machCone);

    const shadowGeo = new THREE.CircleGeometry(3.3, 14);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x5c361a,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(shadowGeo, this.shadowMat);

    scene.add(this.group);
    scene.add(this.shadowDisc);
  }

  public triggerMachPulse(tier: MachBreakTier = 1): void {
    this.machPulse = 1;
    if (tier === 1) {
      this.machConeMat.color.setHex(0xb8fcff);
    } else if (tier <= 3) {
      this.machConeMat.color.setHex(0xff72eb);
    } else {
      this.machConeMat.color.setHex(0xffe48c);
    }
  }

  public triggerBurnoutFlare(): void {
    this.burnoutFlare = 1;
  }

  public reset(): void {
    this.machPulse = 0;
    this.burnoutFlare = 0;
    this.machCone.visible = false;
    this.machConeMat.opacity = 0;
    this.silverMat.emissive.setHex(0x000000);
    this.darkMat.emissive.setHex(0x000000);
    this.thrusters.reset();
    this.driftVaporCone.reset();
  }

  public sync(
    ship: HoverShip,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    dt: number,
    elapsed: number,
  ): void {
    this.group.position.set(ship.position.x, ship.position.y, ship.position.z);
    this.group.rotation.set(ship.pitch, ship.yaw, ship.roll);

    if (this.burnoutFlare > 0) {
      this.burnoutFlare = Math.max(0, this.burnoutFlare - dt * 1.4);
    }

    this.thrusters.sync(ship, this.burnoutFlare, dt, elapsed);
    this.driftVaporCone.sync(ship, this.burnoutFlare, dt, elapsed);

    if (ship.isBurnout || this.burnoutFlare > 0.25) {
      this.nozzleThroatMat.color.setHex(0xff8e42);
    } else if (ship.isBoosting && ship.machNumber >= 4.0) {
      this.nozzleThroatMat.color.setHex(0xffe285);
    } else if (ship.isBoosting && ship.machNumber >= 1.5) {
      this.nozzleThroatMat.color.setHex(0xf475ff);
    } else {
      this.nozzleThroatMat.color.setHex(0x70ecff);
    }

    this.syncReactorPulse(ship, elapsed);

    if (ship.invulnTimer > 0 && Math.floor(elapsed * 22) % 2 === 0) {
      this.silverMat.emissive.setHex(0x5c2410);
      this.darkMat.emissive.setHex(0x3a1608);
    } else {
      this.silverMat.emissive.setHex(0x000000);
      this.darkMat.emissive.setHex(0x000000);
    }

    if (this.machPulse > 0) {
      this.machPulse = Math.max(0, this.machPulse - dt * 1.9);
      const t = 1 - this.machPulse;
      this.machCone.visible = true;
      this.machCone.scale.set(1 + t * 2.5, 1 + t * 2.5, 1 + t * 0.75);
      this.machCone.position.set(0, 0, t * 4.5);
      this.machConeMat.opacity = this.machPulse * 0.58;
    } else {
      this.machCone.visible = false;
    }

    const groundY = terrain.getHeight(ship.position.x + originX, ship.position.z + originZ);
    const altitude = Math.max(0, ship.position.y - groundY);
    const shadowScale = clamp(1.18 - altitude * 0.032, 0.36, 1.18);
    this.shadowDisc.position.set(ship.position.x, groundY + 0.18, ship.position.z);
    this.shadowDisc.scale.setScalar(shadowScale);
    this.shadowMat.opacity = clamp(0.36 - altitude * 0.014, 0.08, 0.36);
  }

  public dispose(): void {
    this.thrusters.dispose();
    this.driftVaporCone.dispose();
    this.group.removeFromParent();
    this.shadowDisc.removeFromParent();
    disposeObjectTree(this.group);
    disposeObjectTree(this.shadowDisc);
  }

  private syncReactorPulse(ship: HoverShip, elapsed: number): void {
    const speedFactor = clamp(ship.speed / HOVER_SHIP_CONFIG.combatRefSpeed, 0, 1);
    const boostDrive = ship.isBoosting ? 1 : speedFactor * 0.45;
    const pulseRate = ship.isBoosting ? 13.5 : 7.5;
    const pulseWave = 0.5 + 0.5 * Math.sin(elapsed * pulseRate);

    this.reactorCoreMat.emissiveIntensity = lerp(1.75, 2.65, boostDrive) + pulseWave * 0.32;
    this.reactorHaloMat.uniforms.uIntensity.value =
      lerp(0.58, 0.94, boostDrive) + pulseWave * 0.12;
    const haloScale = lerp(0.92, 1.18, boostDrive) + pulseWave * 0.06;
    this.reactorHalo.scale.setScalar(haloScale);
  }
}
