// Post-processing: bloom + cinematic grade (vignette, film grain, chromatic aberration, cold tint).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.32 }, grain: { value: 0.045 }, aberr: { value: 0.0016 }, sat: { value: 0.86 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, vig, grain, aberr, sat; varying vec2 vUv;
  float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
  void main(){
    vec2 c = vUv - 0.5; float d = dot(c, c);
    vec2 off = c * aberr * (1.0 + d * 6.0);
    vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
    float l = dot(col, vec3(0.299, 0.587, 0.114)); col = mix(vec3(l), col, sat);
    col *= mix(vec3(0.92, 0.98, 1.06), vec3(1.04, 1.0, 0.96), smoothstep(0.0, 0.6, l));
    col = 0.18 * pow(max(col, 0.0) / 0.18, vec3(1.09));
    col += vec3(0.0, 0.0035, 0.006) * (1.0 - smoothstep(0.0, 0.25, l));
    col *= 1.0 - smoothstep(0.12, 0.62, d) * vig * 2.2;
    col += (rnd(vUv * 1024.0) - 0.5) * grain;
    gl_FragColor = vec4(col, 1.0);
  }`,
};

export class Post {
  constructor(renderer, scene, camera, player, q) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.player = player; this.q = q; this.build();
  }
  build() {
    const r = this.r, q = this.q; this.enabled = q.post;
    if (!this.enabled) return;
    const size = r.getDrawingBufferSize(new THREE.Vector2()); const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new EffectComposer(r, rt); this.composer.addPass(new RenderPass(this.scene, this.camera));
    const vm = new RenderPass(this.player.vmScene, this.player.vmCam); vm.clear = false; vm.clearDepth = true; this.composer.addPass(vm);
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.6, 0.65, 0.86); this.composer.addPass(this.bloom); }
    this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade); this.composer.addPass(new OutputPass());
  }
  /** the graphics preset changed while playing: throw the old composer away and build the one the new preset wants */
  rebuild() {
    if (this.composer) { try { this.composer.dispose(); } catch (e) { /* older three.js: the targets are collected with the composer */ } }
    this.composer = null; this.bloom = null; this.grade = null; this.build();
  }
  setSize(w, h, pr) { if (this.composer) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); } }
  render(dt, t) {
    const r = this.r;
    if (this.composer) { this.grade.uniforms.time.value = t % 100; this.composer.render(dt); return; }
    r.autoClear = true; r.render(this.scene, this.camera); r.autoClear = false; r.clearDepth(); r.render(this.player.vmScene, this.player.vmCam); r.autoClear = true;
  }
}
