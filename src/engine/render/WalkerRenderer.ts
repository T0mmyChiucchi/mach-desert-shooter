import * as THREE from 'three';
import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import {
  buildWalkerPartGeometries,
  WALKER_HIP_SOCKETS,
  type WalkerPartGeometries,
} from './WalkerMeshBuilder.ts';
import {
  createWalkerCoreMaterial,
  createWalkerStompRingMaterial,
} from './WalkerShaders.ts';

const MAX_WALKER_SLOTS = 8;
const MAX_LEG_SLOTS = MAX_WALKER_SLOTS * 4;
const LEG_PHASES: readonly number[] = [0, Math.PI, Math.PI, 0];

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);
const SCRATCH_CHASSIS_POS = new THREE.Vector3();
const SCRATCH_CHASSIS_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_CHASSIS_QUAT = new THREE.Quaternion();
const SCRATCH_CORE_POS = new THREE.Vector3();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_MAT = new THREE.Matrix4();

const SCRATCH_HIP = new THREE.Vector3();
const SCRATCH_KNEE = new THREE.Vector3();
const SCRATCH_FOOT = new THREE.Vector3();
const SCRATCH_DELTA = new THREE.Vector3();
const SCRATCH_DIR = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_AXIS_X = new THREE.Vector3();
const SCRATCH_AXIS_Y = new THREE.Vector3();
const SCRATCH_AXIS_Z = new THREE.Vector3();
const SCRATCH_RING_POS = new THREE.Vector3();
const SCRATCH_RING_QUAT = new THREE.Quaternion();

const COLOR_CORE_IDLE = new THREE.Color(0xff7b1c);
const COLOR_CORE_STOMP = new THREE.Color(0xff2c12);
const COLOR_CORE_CRIT = new THREE.Color(0xfff1a8);
const SCRATCH_COLOR = new THREE.Color();

/**
 * Instanced Giant Spider-Walker renderer: renders up to 8 active Walkers in 6 shared
 * InstancedMesh draw calls (+1 instanced STOMP telegraph ring batch when charging),
 * with glowing spherical belly weak-spot cores, faceted angled armor skirts, and
 * spindly double-jointed truss legs planted accurately onto the desert dunes.
 */
export class WalkerRenderer {
  private readonly parts: WalkerPartGeometries;
  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly stompRingMat: THREE.ShaderMaterial;

  private readonly carapaceMesh: THREE.InstancedMesh;
  private readonly trimMesh: THREE.InstancedMesh;
  private readonly coreMesh: THREE.InstancedMesh;
  private readonly upperLegMesh: THREE.InstancedMesh;
  private readonly kneeJointMesh: THREE.InstancedMesh;
  private readonly lowerLegMesh: THREE.InstancedMesh;
  private readonly stompRingMesh: THREE.InstancedMesh;

  private readonly stompOpacities = new Float32Array(MAX_WALKER_SLOTS);
  private readonly stompOpacityAttr: THREE.InstancedBufferAttribute;

  constructor(scene: THREE.Scene) {
    this.parts = buildWalkerPartGeometries();

    this.armorMat = new THREE.MeshStandardMaterial({
      color: 0x272c34,
      flatShading: true,
      roughness: 0.44,
      metalness: 0.64,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x524640,
      flatShading: true,
      roughness: 0.56,
      metalness: 0.48,
    });
    this.coreMat = createWalkerCoreMaterial();
    this.stompRingMat = createWalkerStompRingMaterial();

    this.stompOpacityAttr = new THREE.InstancedBufferAttribute(this.stompOpacities, 1);
    this.stompOpacityAttr.setUsage(THREE.DynamicDrawUsage);
    this.parts.stompRingGeo.setAttribute('aOpacity', this.stompOpacityAttr);

    this.carapaceMesh = createInstanced(this.parts.carapaceGeo, this.armorMat, MAX_WALKER_SLOTS, scene);
    this.trimMesh = createInstanced(this.parts.trimGeo, this.trimMat, MAX_WALKER_SLOTS, scene);
    this.coreMesh = createInstanced(this.parts.coreGeo, this.coreMat, MAX_WALKER_SLOTS, scene);
    this.coreMesh.setColorAt(0, COLOR_CORE_IDLE);
    if (this.coreMesh.instanceColor !== null) {
      this.coreMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }

    this.upperLegMesh = createInstanced(this.parts.upperLegGeo, this.armorMat, MAX_LEG_SLOTS, scene);
    this.kneeJointMesh = createInstanced(this.parts.kneeJointGeo, this.trimMat, MAX_LEG_SLOTS, scene);
    this.lowerLegMesh = createInstanced(this.parts.lowerLegGeo, this.trimMat, MAX_LEG_SLOTS, scene);
    this.stompRingMesh = createInstanced(
      this.parts.stompRingGeo,
      this.stompRingMat,
      MAX_WALKER_SLOTS,
      scene,
    );
  }

  public sync(
    enemies: readonly EnemyUnit[],
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    elapsed: number,
  ): void {
    let walkerCount = 0;
    let legCount = 0;
    let stompCount = 0;

    for (let i = 0; i < enemies.length && walkerCount < MAX_WALKER_SLOTS; i++) {
      const e = enemies[i];
      if (!e.active || e.behavior !== EnemyBehavior.GiantWalker) continue;

      SCRATCH_CHASSIS_POS.set(e.position.x, e.position.y, e.position.z);
      SCRATCH_CHASSIS_EULER.set(e.pitch, e.yaw, e.roll, 'YXZ');
      SCRATCH_CHASSIS_QUAT.setFromEuler(SCRATCH_CHASSIS_EULER);
      SCRATCH_MAT.compose(SCRATCH_CHASSIS_POS, SCRATCH_CHASSIS_QUAT, UNIT_SCALE);

      this.carapaceMesh.setMatrixAt(walkerCount, SCRATCH_MAT);
      this.trimMesh.setMatrixAt(walkerCount, SCRATCH_MAT);

      const stomping = e.stompWindup > 0;
      let coreIntensity = 1.45;
      let coreScale = 1.0;

      if (stomping) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 16);
        SCRATCH_COLOR.copy(COLOR_CORE_IDLE).lerp(COLOR_CORE_STOMP, 0.55 + pulse * 0.45);
        coreIntensity = 2.0 + pulse * 1.1;
        coreScale = 1.0 + 0.085 * pulse;

        const windupNorm = clamp(1 - e.stompWindup / e.stompMaxWindup, 0, 1);
        const groundY = terrain.getHeight(e.position.x + originX, e.position.z + originZ);
        SCRATCH_RING_POS.set(e.position.x, groundY + 0.65, e.position.z);
        SCRATCH_SCALE.setScalar(WALKER_CONFIG.stompBlastRadius);
        SCRATCH_MAT.compose(SCRATCH_RING_POS, SCRATCH_RING_QUAT, SCRATCH_SCALE);
        this.stompRingMesh.setMatrixAt(stompCount, SCRATCH_MAT);
        this.stompOpacities[stompCount] = 0.28 + pulse * 0.35 + windupNorm * 0.25;
        stompCount++;
      } else {
        SCRATCH_COLOR.copy(COLOR_CORE_IDLE);
      }

      if (e.coreHitFlash > 0.02) {
        SCRATCH_COLOR.lerp(COLOR_CORE_CRIT, e.coreHitFlash);
        coreIntensity += e.coreHitFlash * 2.2;
      }

      SCRATCH_COLOR.multiplyScalar(coreIntensity);
      this.coreMesh.setColorAt(walkerCount, SCRATCH_COLOR);

      SCRATCH_CORE_POS.set(0, WALKER_CONFIG.bellyCoreOffsetY, 0)
        .applyQuaternion(SCRATCH_CHASSIS_QUAT)
        .add(SCRATCH_CHASSIS_POS);
      SCRATCH_SCALE.setScalar(coreScale);
      SCRATCH_MAT.compose(SCRATCH_CORE_POS, SCRATCH_CHASSIS_QUAT, SCRATCH_SCALE);
      this.coreMesh.setMatrixAt(walkerCount, SCRATCH_MAT);

      walkerCount++;
      legCount = this.writeLegs(legCount, e, terrain, originX, originZ, stomping);
    }

    commitInstanceCount(this.carapaceMesh, walkerCount);
    commitInstanceCount(this.trimMesh, walkerCount);
    commitInstanceCount(this.coreMesh, walkerCount);
    if (walkerCount > 0 && this.coreMesh.instanceColor !== null) {
      this.coreMesh.instanceColor.needsUpdate = true;
    }

    commitInstanceCount(this.upperLegMesh, legCount);
    commitInstanceCount(this.kneeJointMesh, legCount);
    commitInstanceCount(this.lowerLegMesh, legCount);

    commitInstanceCount(this.stompRingMesh, stompCount);
    if (stompCount > 0) {
      this.stompOpacityAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    const meshes = [
      this.carapaceMesh,
      this.trimMesh,
      this.coreMesh,
      this.upperLegMesh,
      this.kneeJointMesh,
      this.lowerLegMesh,
      this.stompRingMesh,
    ];
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].removeFromParent();
      meshes[i].dispose();
    }

    this.parts.carapaceGeo.dispose();
    this.parts.trimGeo.dispose();
    this.parts.coreGeo.dispose();
    this.parts.upperLegGeo.dispose();
    this.parts.kneeJointGeo.dispose();
    this.parts.lowerLegGeo.dispose();
    this.parts.stompRingGeo.dispose();

    this.armorMat.dispose();
    this.trimMat.dispose();
    this.coreMat.dispose();
    this.stompRingMat.dispose();
  }

  private writeLegs(
    legIndex: number,
    e: EnemyUnit,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    stomping: boolean,
  ): number {
    const cosY = Math.cos(e.yaw);
    const sinY = Math.sin(e.yaw);

    for (let k = 0; k < 4; k++) {
      const [hx, hy, hz] = WALKER_HIP_SOCKETS[k];
      SCRATCH_HIP.set(hx, hy, hz).applyQuaternion(SCRATCH_CHASSIS_QUAT).add(SCRATCH_CHASSIS_POS);

      const phase = e.walkPhase + LEG_PHASES[k];
      const strideSwing = stomping ? 0 : Math.sin(phase) * 5.2;
      const footLift = stomping ? 0 : Math.max(0, Math.cos(phase)) * 4.4;

      const fxLocal = hx * 2.02;
      const fzLocal = hz * 1.68 - strideSwing;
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
        lerp(SCRATCH_HIP.x, footX, 0.46) + outWorldX * 5.6,
        Math.max(SCRATCH_HIP.y, SCRATCH_FOOT.y) + 7.2,
        lerp(SCRATCH_HIP.z, footZ, 0.46) + outWorldZ * 5.6,
      );

      writeSegmentInstance(this.upperLegMesh, legIndex, SCRATCH_HIP, SCRATCH_KNEE);
      writeKneeJointInstance(this.kneeJointMesh, legIndex, SCRATCH_HIP, SCRATCH_KNEE, SCRATCH_FOOT);
      writeSegmentInstance(this.lowerLegMesh, legIndex, SCRATCH_KNEE, SCRATCH_FOOT);
      legIndex++;
    }

    return legIndex;
  }
}

function createInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  capacity: number,
  scene: THREE.Scene,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

function commitInstanceCount(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  if (count > 0) {
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function writeSegmentInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  start: THREE.Vector3,
  end: THREE.Vector3,
): void {
  SCRATCH_DELTA.subVectors(end, start);
  const len = SCRATCH_DELTA.length();
  if (len <= 1e-4) {
    SCRATCH_SCALE.setScalar(0);
    SCRATCH_MAT.compose(start, SCRATCH_QUAT, SCRATCH_SCALE);
    mesh.setMatrixAt(index, SCRATCH_MAT);
    return;
  }
  SCRATCH_DIR.copy(SCRATCH_DELTA).divideScalar(len);
  SCRATCH_QUAT.setFromUnitVectors(UP_AXIS, SCRATCH_DIR);
  SCRATCH_SCALE.set(1, len, 1);
  SCRATCH_MAT.compose(start, SCRATCH_QUAT, SCRATCH_SCALE);
  mesh.setMatrixAt(index, SCRATCH_MAT);
}

function writeKneeJointInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  hip: THREE.Vector3,
  knee: THREE.Vector3,
  foot: THREE.Vector3,
): void {
  SCRATCH_AXIS_Z.subVectors(foot, hip);
  if (SCRATCH_AXIS_Z.lengthSq() <= 1e-6) {
    SCRATCH_AXIS_Z.set(0, -1, 0);
  } else {
    SCRATCH_AXIS_Z.normalize();
  }
  SCRATCH_AXIS_X.crossVectors(UP_AXIS, SCRATCH_AXIS_Z);
  if (SCRATCH_AXIS_X.lengthSq() <= 1e-6) {
    SCRATCH_AXIS_X.set(1, 0, 0);
  } else {
    SCRATCH_AXIS_X.normalize();
  }
  SCRATCH_AXIS_Y.crossVectors(SCRATCH_AXIS_Z, SCRATCH_AXIS_X).normalize();
  SCRATCH_MAT.makeBasis(SCRATCH_AXIS_X, SCRATCH_AXIS_Y, SCRATCH_AXIS_Z);
  SCRATCH_MAT.setPosition(knee);
  mesh.setMatrixAt(index, SCRATCH_MAT);
}
