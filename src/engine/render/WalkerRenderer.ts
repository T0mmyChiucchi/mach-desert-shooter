import * as THREE from 'three';
import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { disposeObjectTree, mergePartsAndDispose } from './GeometryUtils.ts';

const MAX_WALKER_SLOTS = 8;

const HIP_SOCKETS: readonly [number, number, number][] = [
  [-8.0, -1.0, -8.5],
  [8.0, -1.0, -8.5],
  [-8.0, -1.0, 8.5],
  [8.0, -1.0, 8.5],
];
const LEG_PHASES: readonly number[] = [0, Math.PI, Math.PI, 0];

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const SCRATCH_HIP = new THREE.Vector3();
const SCRATCH_KNEE = new THREE.Vector3();
const SCRATCH_FOOT = new THREE.Vector3();
const SCRATCH_DELTA = new THREE.Vector3();
const SCRATCH_DIR = new THREE.Vector3();
const COLOR_CORE_IDLE = new THREE.Color(0xff7718);
const COLOR_CORE_STOMP = new THREE.Color(0xff2c12);
const COLOR_CORE_CRIT = new THREE.Color(0xfff1a8);

interface WalkerRigSlot {
  readonly root: THREE.Group;
  readonly chassisGroup: THREE.Group;
  readonly coreMat: THREE.MeshStandardMaterial;
  readonly stompRing: THREE.Mesh;
  readonly stompRingMat: THREE.MeshBasicMaterial;
  readonly upperLegs: THREE.Mesh[];
  readonly lowerLegs: THREE.Mesh[];
}

/**
 * Renders towering 4-legged Giant Desert Walkers with procedural dune-planted leg gait,
 * glowing orange-amber belly weak-spot cores, and sand-projected STOMP warning rings.
 */
export class WalkerRenderer {
  private readonly rigs: WalkerRigSlot[] = [];
  private readonly carapaceGeo: THREE.BufferGeometry;
  private readonly trimGeo: THREE.BufferGeometry;
  private readonly coreGeo: THREE.BufferGeometry;
  private readonly upperLegGeo: THREE.BufferGeometry;
  private readonly lowerLegGeo: THREE.BufferGeometry;
  private readonly stompRingGeo: THREE.BufferGeometry;

  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.carapaceGeo = buildWalkerCarapaceGeometry();
    this.trimGeo = buildWalkerTrimGeometry();
    this.coreGeo = new THREE.CylinderGeometry(3.5, 2.7, 3.8, 10);
    this.upperLegGeo = buildUpperLegGeometry();
    this.lowerLegGeo = buildLowerLegGeometry();
    this.stompRingGeo = new THREE.RingGeometry(0.91, 1.0, 42);
    this.stompRingGeo.rotateX(-Math.PI / 2);

    this.armorMat = new THREE.MeshStandardMaterial({
      color: 0x2b3038,
      flatShading: true,
      roughness: 0.44,
      metalness: 0.62,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x52453e,
      flatShading: true,
      roughness: 0.62,
      metalness: 0.4,
    });

    for (let i = 0; i < MAX_WALKER_SLOTS; i++) {
      const root = new THREE.Group();
      root.visible = false;

      const chassisGroup = new THREE.Group();
      chassisGroup.rotation.order = 'YXZ';
      chassisGroup.add(new THREE.Mesh(this.carapaceGeo, this.armorMat));
      chassisGroup.add(new THREE.Mesh(this.trimGeo, this.trimMat));

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xffa03b,
        emissive: COLOR_CORE_IDLE,
        emissiveIntensity: 1.45,
        flatShading: true,
        roughness: 0.22,
        metalness: 0.25,
      });
      const coreMesh = new THREE.Mesh(this.coreGeo, coreMat);
      coreMesh.position.set(0, WALKER_CONFIG.bellyCoreOffsetY, 0);
      chassisGroup.add(coreMesh);
      root.add(chassisGroup);

      const upperLegs: THREE.Mesh[] = [];
      const lowerLegs: THREE.Mesh[] = [];
      for (let l = 0; l < 4; l++) {
        const upper = new THREE.Mesh(this.upperLegGeo, this.armorMat);
        const lower = new THREE.Mesh(this.lowerLegGeo, this.trimMat);
        root.add(upper);
        root.add(lower);
        upperLegs.push(upper);
        lowerLegs.push(lower);
      }

      const stompRingMat = new THREE.MeshBasicMaterial({
        color: 0xffa629,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const stompRing = new THREE.Mesh(this.stompRingGeo, stompRingMat);
      stompRing.visible = false;
      stompRing.scale.setScalar(WALKER_CONFIG.stompBlastRadius);
      root.add(stompRing);

      scene.add(root);
      this.rigs.push({
        root,
        chassisGroup,
        coreMat,
        stompRing,
        stompRingMat,
        upperLegs,
        lowerLegs,
      });
    }
  }

  public sync(
    enemies: readonly EnemyUnit[],
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    elapsed: number,
  ): void {
    let slotIdx = 0;

    for (let i = 0; i < enemies.length && slotIdx < this.rigs.length; i++) {
      const e = enemies[i];
      if (!e.active || e.behavior !== EnemyBehavior.GiantWalker) continue;

      const rig = this.rigs[slotIdx++];
      rig.root.visible = true;
      rig.chassisGroup.position.set(e.position.x, e.position.y, e.position.z);
      rig.chassisGroup.rotation.set(e.pitch, e.yaw, e.roll, 'YXZ');

      const stomping = e.stompWindup > 0;
      if (stomping) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 16);
        rig.coreMat.emissive.copy(COLOR_CORE_IDLE).lerp(COLOR_CORE_STOMP, 0.55 + pulse * 0.45);
        rig.coreMat.emissiveIntensity = 2.0 + pulse * 1.1;

        const windupNorm = clamp(1 - e.stompWindup / e.stompMaxWindup, 0, 1);
        const groundY = terrain.getHeight(e.position.x + originX, e.position.z + originZ);
        rig.stompRing.visible = true;
        rig.stompRing.position.set(e.position.x, groundY + 0.65, e.position.z);
        rig.stompRingMat.opacity = 0.28 + pulse * 0.35 + windupNorm * 0.25;
      } else {
        rig.coreMat.emissive.copy(COLOR_CORE_IDLE);
        rig.coreMat.emissiveIntensity = 1.4;
        rig.stompRing.visible = false;
      }

      if (e.coreHitFlash > 0.02) {
        rig.coreMat.emissive.lerp(COLOR_CORE_CRIT, e.coreHitFlash);
        rig.coreMat.emissiveIntensity += e.coreHitFlash * 2.2;
      }

      this.syncLegs(rig, e, terrain, originX, originZ, stomping);
    }

    for (let i = slotIdx; i < this.rigs.length; i++) {
      this.rigs[i].root.visible = false;
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.rigs.length; i++) {
      const rig = this.rigs[i];
      rig.root.removeFromParent();
      rig.coreMat.dispose();
      rig.stompRingMat.dispose();
    }
    this.rigs.length = 0;

    this.carapaceGeo.dispose();
    this.trimGeo.dispose();
    this.coreGeo.dispose();
    this.upperLegGeo.dispose();
    this.lowerLegGeo.dispose();
    this.stompRingGeo.dispose();
    this.armorMat.dispose();
    this.trimMat.dispose();
  }

  private syncLegs(
    rig: WalkerRigSlot,
    e: EnemyUnit,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    stomping: boolean,
  ): void {
    const cosY = Math.cos(e.yaw);
    const sinY = Math.sin(e.yaw);

    for (let k = 0; k < 4; k++) {
      const [hx, hy, hz] = HIP_SOCKETS[k];
      const hipX = e.position.x + hx * cosY + hz * sinY;
      const hipY = e.position.y + hy;
      const hipZ = e.position.z - hx * sinY + hz * cosY;
      SCRATCH_HIP.set(hipX, hipY, hipZ);

      const phase = e.walkPhase + LEG_PHASES[k];
      const strideSwing = stomping ? 0 : Math.sin(phase) * 5.0;
      const footLift = stomping ? 0 : Math.max(0, Math.cos(phase)) * 4.2;

      const fxLocal = hx * 1.65;
      const fzLocal = hz * 1.42 - strideSwing;
      const footX = e.position.x + fxLocal * cosY + fzLocal * sinY;
      const footZ = e.position.z - fxLocal * sinY + fzLocal * cosY;
      const footGroundY = terrain.getHeight(footX + originX, footZ + originZ);
      SCRATCH_FOOT.set(footX, footGroundY + footLift, footZ);

      const outLen = Math.hypot(hx, hz);
      const outLocalX = hx / outLen;
      const outLocalZ = hz / outLen;
      const outWorldX = outLocalX * cosY + outLocalZ * sinY;
      const outWorldZ = -outLocalX * sinY + outLocalZ * cosY;

      SCRATCH_KNEE.set(
        lerp(hipX, footX, 0.48) + outWorldX * 4.8,
        Math.max(hipY, SCRATCH_FOOT.y) + 5.6,
        lerp(hipZ, footZ, 0.48) + outWorldZ * 4.8,
      );

      alignSegmentMesh(rig.upperLegs[k], SCRATCH_HIP, SCRATCH_KNEE);
      alignSegmentMesh(rig.lowerLegs[k], SCRATCH_KNEE, SCRATCH_FOOT);
    }
  }
}

function alignSegmentMesh(
  mesh: THREE.Mesh,
  start: THREE.Vector3,
  end: THREE.Vector3,
): void {
  SCRATCH_DELTA.subVectors(end, start);
  const len = SCRATCH_DELTA.length();
  if (len <= 1e-4) return;
  SCRATCH_DIR.copy(SCRATCH_DELTA).divideScalar(len);
  mesh.position.copy(start);
  mesh.quaternion.setFromUnitVectors(UP_AXIS, SCRATCH_DIR);
  mesh.scale.set(1, len, 1);
}

function buildWalkerCarapaceGeometry(): THREE.BufferGeometry {
  const mainHull = new THREE.BoxGeometry(15.5, 4.4, 21.0);
  mainHull.translate(0, 1.4, 0);

  const prow = new THREE.CylinderGeometry(3.2, 7.2, 8.2, 6);
  prow.rotateX(Math.PI / 2);
  prow.scale(1.25, 0.55, 1);
  prow.translate(0, 1.2, -13.2);

  const rearDeck = new THREE.BoxGeometry(11.5, 3.6, 5.5);
  rearDeck.translate(0, 1.8, 12.0);

  const dorsalCap = new THREE.BoxGeometry(9.6, 2.2, 16.5);
  dorsalCap.translate(0, 4.2, 0.5);

  const sponsonPos: readonly [number, number][] = [
    [-8.0, -8.5],
    [8.0, -8.5],
    [-8.0, 8.5],
    [8.0, 8.5],
  ];
  const parts: THREE.BufferGeometry[] = [mainHull, prow, rearDeck, dorsalCap];

  for (let i = 0; i < sponsonPos.length; i++) {
    const [sx, sz] = sponsonPos[i];
    const sponson = new THREE.BoxGeometry(4.2, 3.2, 5.2);
    sponson.translate(sx, -0.2, sz);
    parts.push(sponson);
  }

  return mergePartsAndDispose(parts);
}

function buildWalkerTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let side = -1; side <= 1; side += 2) {
    const cageStrut = new THREE.BoxGeometry(1.1, 4.2, 6.5);
    cageStrut.translate(side * 3.8, -2.5, 0);
    parts.push(cageStrut);

    const cannon = new THREE.CylinderGeometry(0.45, 0.65, 6.2, 6);
    cannon.rotateX(Math.PI / 2);
    cannon.translate(side * 3.8, -0.4, -14.8);
    parts.push(cannon);
  }
  const bellyFrame = new THREE.BoxGeometry(8.6, 0.9, 8.6);
  bellyFrame.translate(0, -1.3, 0);
  parts.push(bellyFrame);

  return mergePartsAndDispose(parts);
}

function buildUpperLegGeometry(): THREE.BufferGeometry {
  const strut = new THREE.CylinderGeometry(0.95, 1.25, 1, 6);
  strut.translate(0, 0.5, 0);
  return strut;
}

function buildLowerLegGeometry(): THREE.BufferGeometry {
  const shin = new THREE.CylinderGeometry(0.75, 1.05, 0.94, 6);
  shin.translate(0, 0.47, 0);

  const footPad = new THREE.CylinderGeometry(1.15, 2.2, 0.08, 6);
  footPad.translate(0, 0.96, 0);

  return mergePartsAndDispose([shin, footPad]);
}

export { disposeObjectTree };
