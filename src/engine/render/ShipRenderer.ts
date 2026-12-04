import * as THREE from 'three';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { MachBreakTier } from '../../domain/events/DomainEvents.ts';
import { clamp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { disposeObjectTree } from './GeometryUtils.ts';
import { ThrusterBeamRenderer } from './ThrusterBeamRenderer.ts';

/**
 * Stylized low-poly desert hover-ship mesh with dynamic Mach 1-6 thruster beams,
 * ground proximity hover-shadow disc, and sonic shock-cone pulse.
 */
export class ShipRenderer {
  public readonly group = new THREE.Group();
  private readonly thrusters: ThrusterBeamRenderer;
  private readonly shadowDisc: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly machCone: THREE.Mesh;
  private readonly machConeMat: THREE.MeshBasicMaterial;
  private readonly hullMat: THREE.MeshStandardMaterial;
  private machPulse = 0;
  private burnoutFlare = 0;

  constructor(scene: THREE.Scene) {
    this.group.rotation.order = 'YXZ';

    this.hullMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0d4,
      flatShading: true,
      roughness: 0.45,
      metalness: 0.35,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xd95f2b,
      flatShading: true,
      roughness: 0.55,
      metalness: 0.2,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x1b2733,
      flatShading: true,
      roughness: 0.2,
      metalness: 0.85,
    });
    const engineMat = new THREE.MeshStandardMaterial({
      color: 0x3b3d42,
      flatShading: true,
      roughness: 0.6,
      metalness: 0.55,
    });

    // Main sleek needle fuselage pointing along -Z
    const noseGeo = new THREE.ConeGeometry(0.9, 5.2, 6);
    noseGeo.rotateX(-Math.PI / 2);
    noseGeo.scale(1.15, 0.52, 1);
    const nose = new THREE.Mesh(noseGeo, this.hullMat);
    nose.position.set(0, 0, -1.6);
    this.group.add(nose);

    const rearBodyGeo = new THREE.BoxGeometry(1.75, 0.72, 2.6);
    const rearBody = new THREE.Mesh(rearBodyGeo, this.hullMat);
    rearBody.position.set(0, 0.05, 1.5);
    this.group.add(rearBody);

    // Cockpit canopy
    const canopyGeo = new THREE.BoxGeometry(0.85, 0.48, 1.65);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 0.42, -0.35);
    canopy.rotation.x = 0.14;
    this.group.add(canopy);

    // Forward-swept wings + wingtip laser pods
    const wingGeo = new THREE.BoxGeometry(2.15, 0.14, 1.35);
    const leftWing = new THREE.Mesh(wingGeo, accentMat);
    leftWing.position.set(-1.55, -0.05, 0.7);
    leftWing.rotation.y = 0.32;
    this.group.add(leftWing);

    const rightWing = new THREE.Mesh(wingGeo.clone(), accentMat);
    rightWing.position.set(1.55, -0.05, 0.7);
    rightWing.rotation.y = -0.32;
    this.group.add(rightWing);

    const cannonGeo = new THREE.CylinderGeometry(0.14, 0.16, 2.2, 6);
    cannonGeo.rotateX(Math.PI / 2);
    const leftCannon = new THREE.Mesh(cannonGeo, engineMat);
    leftCannon.position.set(-1.95, -0.15, -0.3);
    this.group.add(leftCannon);

    const rightCannon = new THREE.Mesh(cannonGeo.clone(), engineMat);
    rightCannon.position.set(1.95, -0.15, -0.3);
    this.group.add(rightCannon);

    // Twin side engine pods
    const podGeo = new THREE.CylinderGeometry(0.32, 0.38, 2.2, 6);
    podGeo.rotateX(Math.PI / 2);
    const leftPod = new THREE.Mesh(podGeo, engineMat);
    leftPod.position.set(-0.92, 0.1, 1.85);
    this.group.add(leftPod);

    const rightPod = new THREE.Mesh(podGeo.clone(), engineMat);
    rightPod.position.set(0.92, 0.1, 1.85);
    this.group.add(rightPod);

    this.thrusters = new ThrusterBeamRenderer(this.group);

    // Sonic shock-cone pulse around hull
    const coneGeo = new THREE.ConeGeometry(3.2, 6.2, 18, 1, true);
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

    // Lightweight hover ground shadow disc
    const shadowGeo = new THREE.CircleGeometry(3.1, 14);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x5e3418,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadowMat = shadowMat;
    this.shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);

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

    // Invulnerability shield tint flicker
    if (ship.invulnTimer > 0 && Math.floor(elapsed * 22) % 2 === 0) {
      this.hullMat.emissive.setHex(0x4a2010);
    } else {
      this.hullMat.emissive.setHex(0x000000);
    }

    // Sonic shock-cone expansion animation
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

    // Ground shadow directly beneath ship, fading gracefully during high dune air-time
    const groundY = terrain.getHeight(ship.position.x + originX, ship.position.z + originZ);
    const altitude = Math.max(0, ship.position.y - groundY);
    const shadowScale = clamp(1.15 - altitude * 0.032, 0.35, 1.15);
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
