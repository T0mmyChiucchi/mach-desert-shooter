import * as THREE from 'three';
import type { MachBreakTier } from '../../domain/events/DomainEvents.ts';
import type { Vec3 } from '../../domain/math/Vec3.ts';

interface ShockwaveSlot {
  active: boolean;
  age: number;
  duration: number;
  maxRadius: number;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
}

interface StompRingSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  maxRadius: number;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
}

const POOL_SIZE = 3;
const STOMP_POOL_SIZE = 4;

const RING_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RING_FRAG = `
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress;
uniform float uIntensity;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ringRadius = mix(0.08, 0.90, uProgress);
  float ringWidth = mix(0.095, 0.042, uProgress);
  float band = exp(-pow((r - ringRadius) / ringWidth, 2.0));
  float halo = exp(-pow((r - ringRadius * 0.95) / (ringWidth * 2.5), 2.0)) * 0.34;
  float edgeMask = 1.0 - smoothstep(0.86, 1.0, r);
  float fade = (1.0 - smoothstep(0.45, 1.0, uProgress)) * uIntensity;
  float alpha = (band + halo) * edgeMask * fade;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * (1.15 + band * 0.9) * alpha, alpha);
}
`;

/**
 * Renders both Mach 1-6 camera-facing shockwave halo rings and world-space
 * Walker STOMP ground shockwave rings without heap allocations.
 */
export class ShockwaveRingManager {
  private readonly geometry: THREE.PlaneGeometry;
  private readonly stompGeometry: THREE.PlaneGeometry;
  private readonly slots: ShockwaveSlot[] = [];
  private readonly stompSlots: StompRingSlot[] = [];

  constructor(scene: THREE.Scene) {
    this.geometry = new THREE.PlaneGeometry(2, 2);
    this.stompGeometry = new THREE.PlaneGeometry(2, 2);
    this.stompGeometry.rotateX(-Math.PI / 2);

    for (let i = 0; i < POOL_SIZE; i++) {
      const material = createRingShaderMaterial(0x90f7ff, false);
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 12;
      scene.add(mesh);

      this.slots.push({
        active: false,
        age: 0,
        duration: 0.45,
        maxRadius: 80,
        mesh,
        material,
      });
    }

    for (let i = 0; i < STOMP_POOL_SIZE; i++) {
      const material = createRingShaderMaterial(0xff8c29, true);
      const mesh = new THREE.Mesh(this.stompGeometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      scene.add(mesh);

      this.stompSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: 0,
        duration: 0.85,
        maxRadius: 115,
        mesh,
        material,
      });
    }
  }

  public trigger(tier: MachBreakTier): void {
    let target = this.slots[0];
    for (let i = 0; i < this.slots.length; i++) {
      if (!this.slots[i].active) {
        target = this.slots[i];
        break;
      }
      if (this.slots[i].age > target.age) target = this.slots[i];
    }

    target.active = true;
    target.age = 0;
    target.duration = tier >= 4 ? 0.54 : tier >= 2 ? 0.48 : 0.42;
    target.maxRadius = 72 + (tier - 1) * 11;

    const colorUniform = target.material.uniforms.uColor.value as THREE.Color;
    if (tier === 1) {
      colorUniform.setHex(0x88f5ff);
      target.material.uniforms.uIntensity.value = 0.85;
    } else if (tier <= 3) {
      colorUniform.setHex(0xff68e8);
      target.material.uniforms.uIntensity.value = 1.05;
    } else {
      colorUniform.setHex(0xffe492);
      target.material.uniforms.uIntensity.value = 1.25 + (tier - 4) * 0.14;
    }

    target.material.uniforms.uProgress.value = 0;
    target.mesh.visible = true;
  }

  public triggerGroundStomp(x: number, y: number, z: number, blastRadius: number): void {
    let target = this.stompSlots[0];
    for (let i = 0; i < this.stompSlots.length; i++) {
      if (!this.stompSlots[i].active) {
        target = this.stompSlots[i];
        break;
      }
      if (this.stompSlots[i].age > target.age) target = this.stompSlots[i];
    }

    target.active = true;
    target.x = x;
    target.y = y + 0.85;
    target.z = z;
    target.age = 0;
    target.duration = 0.85;
    target.maxRadius = blastRadius * 1.12;
    (target.material.uniforms.uColor.value as THREE.Color).setHex(0xff8c29);
    target.material.uniforms.uIntensity.value = 1.45;
    target.material.uniforms.uProgress.value = 0;
    target.mesh.position.set(target.x, target.y, target.z);
    target.mesh.scale.setScalar(8);
    target.mesh.visible = true;
  }

  public shiftOrigin(dx: number, dz: number): void {
    for (let i = 0; i < this.stompSlots.length; i++) {
      const slot = this.stompSlots[i];
      if (!slot.active) continue;
      slot.x -= dx;
      slot.z -= dz;
      slot.mesh.position.set(slot.x, slot.y, slot.z);
    }
  }

  public reset(): void {
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i].active = false;
      this.slots[i].mesh.visible = false;
    }
    for (let i = 0; i < this.stompSlots.length; i++) {
      this.stompSlots[i].active = false;
      this.stompSlots[i].mesh.visible = false;
    }
  }

  public update(shipPos: Vec3, camera: THREE.PerspectiveCamera, dt: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;

      slot.age += dt;
      const t = slot.age / slot.duration;
      if (t >= 1) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      const eased = 1 - Math.pow(1 - t, 2.2);
      const radius = 3.2 + eased * slot.maxRadius;

      slot.mesh.position.set(shipPos.x, shipPos.y, shipPos.z);
      slot.mesh.quaternion.copy(camera.quaternion);
      slot.mesh.scale.setScalar(radius);
      slot.material.uniforms.uProgress.value = eased;
    }

    for (let i = 0; i < this.stompSlots.length; i++) {
      const slot = this.stompSlots[i];
      if (!slot.active) continue;

      slot.age += dt;
      const t = slot.age / slot.duration;
      if (t >= 1) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      const eased = 1 - Math.pow(1 - t, 1.8);
      const radius = 8 + eased * slot.maxRadius;
      slot.mesh.position.set(slot.x, slot.y, slot.z);
      slot.mesh.scale.setScalar(radius);
      slot.material.uniforms.uProgress.value = eased;
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i].mesh.removeFromParent();
      this.slots[i].material.dispose();
    }
    for (let i = 0; i < this.stompSlots.length; i++) {
      this.stompSlots[i].mesh.removeFromParent();
      this.stompSlots[i].material.dispose();
    }
    this.slots.length = 0;
    this.stompSlots.length = 0;
    this.geometry.dispose();
    this.stompGeometry.dispose();
  }
}

function createRingShaderMaterial(
  colorHex: number,
  depthTest: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uProgress: { value: 0 },
      uIntensity: { value: 1 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest,
    side: depthTest ? THREE.DoubleSide : THREE.FrontSide,
    fog: false,
  });
}
