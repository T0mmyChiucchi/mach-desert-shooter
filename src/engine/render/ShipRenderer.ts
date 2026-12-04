import * as THREE from 'three';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { MachBreakTier } from '../../domain/events/DomainEvents.ts';
import { clamp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { disposeObjectTree } from './GeometryUtils.ts';
import { ThrusterBeamRenderer } from './ThrusterBeamRenderer.ts';
import { buildTrimaranPartGeometries } from './TrimaranMeshBuilder.ts';

/**
 * 3-pod trimaran desert Mach-interceptor hover-speeder renderer with dynamic Mach 1-6
 * twin thruster beams, recessed nozzle glows, ground shadow disc, and sonic shock-cone pulse.
 */
export class ShipRenderer {
  public readonly group = new THREE.Group();
  private readonly thrusters: ThrusterBeamRenderer;
  private readonly shadowDisc: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly machCone: THREE.Mesh;
  private readonly machConeMat: THREE.MeshBasicMaterial;
  private readonly silverMat: THREE.MeshStandardMaterial;
  private readonly darkMat: THREE.MeshStandardMaterial;
  private readonly nozzleThroatMat: THREE.MeshBasicMaterial;
  private machPulse = 0;
  private burnoutFlare = 0;

  constructor(scene: THREE.Scene) {
    this.group.rotation.order = 'YXZ';

    this.silverMat = new THREE.MeshStandardMaterial({
      color: 0xd4dae0,
      flatShading: true,
      roughness: 0.3,
      metalness: 0.56,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      flatShading: true,
      roughness: 0.42,
      metalness: 0.48,
    });
    const goldBandMat = new THREE.MeshStandardMaterial({
      color: 0xffc629,
      emissive: 0x4a2f00,
      emissiveIntensity: 0.42,
      flatShading: true,
      roughness: 0.28,
      metalness: 0.52,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xdcfbff,
      emissive: 0x62f2ff,
      emissiveIntensity: 1.35,
      flatShading: true,
      roughness: 0.14,
      metalness: 0.72,
    });
    this.nozzleThroatMat = new THREE.MeshBasicMaterial({
      color: 0x70ecff,
      fog: false,
    });

    const parts = buildTrimaranPartGeometries();
    this.group.add(new THREE.Mesh(parts.silverGeo, this.silverMat));
    this.group.add(new THREE.Mesh(parts.darkGeo, this.darkMat));
    this.group.add(new THREE.Mesh(parts.goldGeo, goldBandMat));
    this.group.add(new THREE.Mesh(parts.canopyGeo, canopyMat));
    this.group.add(new THREE.Mesh(parts.throatGeo, this.nozzleThroatMat));

    this.thrusters = new ThrusterBeamRenderer(this.group);

    const coneGeo = new THREE.ConeGeometry(3.2, 6.4, 18, 1, true);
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

    if (ship.isBurnout || this.burnoutFlare > 0.25) {
      this.nozzleThroatMat.color.setHex(0xff8e42);
    } else if (ship.isBoosting && ship.machNumber >= 4.0) {
      this.nozzleThroatMat.color.setHex(0xffe285);
    } else if (ship.isBoosting && ship.machNumber >= 1.5) {
      this.nozzleThroatMat.color.setHex(0xf475ff);
    } else {
      this.nozzleThroatMat.color.setHex(0x70ecff);
    }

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
    this.group.removeFromParent();
    this.shadowDisc.removeFromParent();
    disposeObjectTree(this.group);
    disposeObjectTree(this.shadowDisc);
  }
}
