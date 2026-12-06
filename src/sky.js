// Céu: ciclo dia/noite (20 min reais por dia, como 24000 ticks), sol, lua, estrelas e nuvens.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { terrainUniforms } from './world.js';
import { mulberry32, clamp, lerp } from './util.js';

export const DAY_SECONDS = 1200;

function pixelCanvas(size, fn) { const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'); fn(ctx, size); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace; return t; }

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, glow: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 glow; varying vec3 vP; void main(){ float h = clamp(vP.y,0.,1.); vec3 c = mix(hor, top, pow(h,0.55)); if (vP.y < 0.0) c = mix(hor, hor*0.6, clamp(-vP.y*3.0,0.,1.)); float s = max(dot(vP, sunDir),0.); c += glow*pow(s,6.0)*0.6*(1.0-h); gl_FragColor = vec4(c,1.); }',
    }));
    this.dome.renderOrder = -10; this.group.add(this.dome);
    const sunTex = pixelCanvas(32, (c) => { c.fillStyle = 'rgba(255,240,180,0.25)'; c.fillRect(0, 0, 32, 32); c.fillStyle = '#fff6c8'; c.fillRect(6, 6, 20, 20); c.fillStyle = '#ffffff'; c.fillRect(9, 9, 14, 14); });
    const moonTex = pixelCanvas(32, (c) => { c.fillStyle = '#d8dce8'; c.fillRect(8, 8, 16, 16); c.fillStyle = '#b0b4c4'; [[11, 11, 3], [17, 14, 4], [12, 19, 2], [19, 10, 2]].forEach(([x, y, s]) => c.fillRect(x, y, s, s)); });
    const bm = (t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), bm(sunTex)); this.group.add(this.sun);
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(45, 45), bm(moonTex)); this.group.add(this.moon);
    // estrelas
    const rng = mulberry32(99); const pts = [];
    for (let i = 0; i < 1100; i++) { const u = rng() * 2 - 1, th = rng() * Math.PI * 2; const r = Math.sqrt(1 - u * u); pts.push(r * Math.cos(th) * 420, Math.abs(u) * 420, r * Math.sin(th) * 420); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
    this.group.add(this.stars);
    // aurora boreal (faixa ondulante, visível em noites frias)
    const ag = new THREE.PlaneGeometry(900, 120, 60, 1);
    this.aurora = new THREE.Mesh(ag, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { t: { value: 0 }, a: { value: 0 } },
      vertexShader: 'varying vec2 vU; uniform float t; void main(){ vU = uv; vec3 p = position; p.z += sin(p.x*0.012 + t*0.3)*60.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: 'varying vec2 vU; uniform float t; uniform float a; void main(){ float band = sin(vU.x*40.0 + t*0.8)*0.5+0.5; float f = pow(vU.y,1.5)*(1.0-vU.y)*4.0; vec3 c = mix(vec3(0.1,1.0,0.5), vec3(0.4,0.3,1.0), vU.y); gl_FragColor = vec4(c*f*(0.4+band*0.6)*a, 1.0); }',
    }));
    this.aurora.position.set(0, 230, -250); this.aurora.rotation.x = -0.25; this.group.add(this.aurora);
    // nuvens
    const cloudTex = pixelCanvas(64, (c) => {
      const r = mulberry32(5); const g = new Float32Array(64 * 64);
      for (let o = 0; o < 3; o++) { const s = 4 << o; for (let i = 0; i < (64 / s) * (64 / s); i++) { const v = r(); const x0 = (i % (64 / s)) * s, y0 = Math.floor(i / (64 / s)) * s; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) g[(y0 + y) * 64 + x0 + x] += v / (o + 1); } }
      for (let i = 0; i < 64 * 64; i++) if (g[i] > 1.22) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(i % 64, Math.floor(i / 64), 1, 1); }
    });
    cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping; cloudTex.repeat.set(4, 4);
    this.cloudTex = cloudTex;
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(1536, 1536), new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, opacity: 0.85 }));
    this.clouds.rotation.x = -Math.PI / 2; scene.add(this.clouds);
    this.daylight = 1; this.fogColor = new THREE.Color();
  }
  isNight() { const t = G.time; return t > 0.53 && t < 0.97; }
  update(dt, camera, underwater) {
    const t = G.time; const a = t * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.25).normalize();
    const elev = sunDir.y;
    const day = clamp(elev * 3.2 + 0.35, 0, 1);
    this.daylight = lerp(0.27, 1, day);
    const sunset = clamp(1 - Math.abs(elev) * 4, 0, 1) * (elev > -0.25 ? 1 : 0);
    const top = new THREE.Color(0.02, 0.03, 0.08).lerp(new THREE.Color(0.32, 0.55, 0.95), day);
    const hor = new THREE.Color(0.04, 0.05, 0.11).lerp(new THREE.Color(0.68, 0.8, 0.98), day).lerp(new THREE.Color(0.98, 0.55, 0.3), sunset * 0.65);
    const U = this.dome.material.uniforms; U.top.value.copy(top); U.hor.value.copy(hor); U.sunDir.value.copy(sunDir); U.glow.value.setRGB(1, 0.6, 0.3).multiplyScalar(sunset + day * 0.3);
    this.group.position.copy(camera.position);
    this.sun.position.copy(sunDir).multiplyScalar(380); this.sun.lookAt(camera.position);
    this.moon.position.copy(sunDir).multiplyScalar(-380); this.moon.lookAt(camera.position);
    this.stars.material.opacity = clamp(1 - day * 1.6, 0, 1);
    this.stars.rotation.z = a * 0.2;
    // aurora em biomas frios
    const cold = G.player ? G.player.coldBiome : false;
    this.aurora.material.uniforms.t.value += dt; this.aurora.material.uniforms.a.value = lerp(this.aurora.material.uniforms.a.value, cold ? clamp(1 - day * 2, 0, 1) * 0.6 : 0, dt * 0.5);
    // nuvens
    this.clouds.position.set(Math.floor(camera.position.x / 64) * 64, 150, Math.floor(camera.position.z / 64) * 64);
    this.cloudTex.offset.x = (G.time * DAY_SECONDS * 0.006) % 1;
    this.clouds.material.color.setScalar(lerp(0.15, 1, day));
    // névoa e uniforms do terreno
    this.fogColor.copy(hor);
    const rd = G.settings.renderDist * 16;
    const Tu = terrainUniforms;
    if (underwater) { this.fogColor.setRGB(0.05, 0.15, 0.35).multiplyScalar(0.4 + this.daylight * 0.6); Tu.uFogNear.value = 1; Tu.uFogFar.value = 22; }
    else { Tu.uFogNear.value = rd * 0.55; Tu.uFogFar.value = rd * 0.95; }
    Tu.uFogColor.value.copy(this.fogColor);
    Tu.uDaylight.value = this.daylight;
    Tu.uSkyTint.value.setRGB(1, 1, 1).lerp(new THREE.Color(1, 0.8, 0.65), sunset * 0.5).lerp(new THREE.Color(0.55, 0.62, 1.0), 1 - day);
    Tu.uUnder.value = underwater ? 1 : 0;
    G.scene.background = this.fogColor;
  }
}
