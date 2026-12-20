import * as T from 'three'

const VERT = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const FRAG = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform float uFall;
  uniform vec2 uLook;
  uniform float uFlash;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  vec3 starLayer(vec2 uv, float scale, float density) {
    vec2 gv = fract(uv * scale) - 0.5;
    vec2 id = floor(uv * scale);
    vec3 col = vec3(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 offs = vec2(float(x), float(y));
        vec2 n = hash22(id + offs);
        if (n.x > density) continue;
        vec2 pos = offs + (n - 0.5) * 0.72 - gv;
        float d = length(pos);
        float size = mix(0.014, 0.055, pow(n.y, 4.0));
        float star = smoothstep(size, 0.0, d);
        float halo = exp(-d * 18.0) * 0.28 * pow(n.y, 2.0);
        float twinkle = 0.86 + 0.14 * sin(uTime * (1.2 + n.x * 2.5) + n.y * 6.28);
        vec3 tint = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.90, 0.74), fract(n.x * 17.3));
        col += tint * (star + halo) * twinkle;
      }
    }
    return col;
  }

  vec3 sampleCosmos(vec2 dir, float streak) {
    // Subtle dark-indigo / slate nebula band behind the stars
    float band = exp(-pow(dir.y * 2.2 - dir.x * 0.8 + 0.15, 2.0) * 2.8);
    float neb = fbm(dir * 2.6 + vec2(uTime * 0.008, -uTime * 0.005));
    vec3 sky = vec3(0.012, 0.016, 0.028) + band * neb * vec3(0.045, 0.070, 0.125);

    // Three depth layers of stars
    vec2 drift = vec2(uTime * 0.004, -uTime * 0.002);
    vec3 stars = vec3(0.0);
    stars += starLayer(dir + drift, 10.5, 0.42) * 1.15;
    stars += starLayer(dir * 1.37 - drift * 0.7 + 4.2, 22.0, 0.52) * 0.75;
    stars += starLayer(dir * 2.11 + 9.7, 38.0, 0.55) * 0.42;

    // Slight radial warp stretch during final plunge
    if (streak > 0.01) {
      vec2 radial = normalize(dir + vec2(1e-5)) * streak * 0.045;
      stars += starLayer(dir + drift - radial, 10.5, 0.42) * 0.55 * streak;
    }
    return sky + stars;
  }

  void main() {
    float minDim = min(uResolution.x, uResolution.y);
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / minDim;

    // Horizon radius expands from distant sphere -> time-dilation hold -> swallows viewport
    float rH = mix(0.145, 0.295, smoothstep(0.0, 0.74, uFall)) + smoothstep(0.74, 1.0, uFall) * 1.18;

    // Subtle spacesuit head parallax
    vec2 p = uv - uLook * 0.24;
    float r = length(p);

    // Schwarzschild-style ray deflection + gentle frame-dragging swirl near the photon sphere
    float safeR = max(r, rH * 0.42);
    float bend = (rH * rH * 1.42) / max(safeR * safeR, 0.0012);
    float swirl = 0.45 * exp(-(max(r - rH, 0.0)) / (0.32 * rH + 0.05)) * (0.45 + 0.85 * uFall);
    float c = cos(swirl), s = sin(swirl);
    vec2 pSwirl = mat2(c, -s, s, c) * p;
    vec2 lensed = pSwirl * (1.0 - min(bend, 0.88)) - uLook * 0.14;

    // Radial fall zoom into sky coordinates (single sampleCosmos pass for smooth mobile FPS)
    float zoom = 1.0 - 0.28 * uFall;
    float streak = smoothstep(0.55, 1.0, uFall);
    vec3 col = sampleCosmos(lensed * zoom, streak);

    // Einstein ring lensing boost + subtle chromatic rim dispersion right outside the photon sphere
    float distFromEdge = max(r - rH, 0.0);
    float einsteinGlow = exp(-distFromEdge / (0.14 * rH + 0.015));
    col *= (1.0 + einsteinGlow * 0.85) * mix(vec3(1.0), vec3(0.92, 0.98, 1.08), einsteinGlow * 0.45);

    // Brittle Hollow pale-blue / warm-white photon ring & rotating gravitational wisps
    float ringDist = abs(r - rH * 1.028);
    float photonCore = exp(-ringDist / (0.011 + 0.016 * rH));
    float outerHalo = exp(-distFromEdge / (0.24 * rH + 0.035));

    // Seamless spiral polar-cartesian coordinates (zero atan branch cut at 9 o'clock!)
    float a1 = -uTime * 0.42 - r * 9.5;
    float a2 = uTime * 0.28 - r * 14.0;
    mat2 rot1 = mat2(cos(a1), -sin(a1), sin(a1), cos(a1));
    mat2 rot2 = mat2(cos(a2), -sin(a2), sin(a2), cos(a2));
    vec2 pn = p / max(r, 1e-4);
    float wisp1 = fbm((rot1 * pn) * (2.6 + r * 5.0) + vec2(r * 4.0, -uTime * 0.25));
    float wisp2 = fbm((rot2 * pn) * (4.2 + r * 7.0) + vec2(-r * 6.0, uTime * 0.18));
    float wisps = smoothstep(0.32, 0.88, wisp1 * 0.65 + wisp2 * 0.35) * outerHalo;

    vec3 sapphire = vec3(0.45, 0.74, 1.0);
    vec3 ivory = vec3(1.0, 0.95, 0.86);
    float intensity = 0.85 + 0.85 * uFall;

    col += ivory * photonCore * (0.95 + 0.45 * uFall);
    col += sapphire * outerHalo * (0.38 + 0.45 * uFall);
    col += mix(sapphire, ivory, 0.35) * wisps * 0.62 * intensity;

    // Pitch-black event horizon interior (anti-aliased edge)
    float shadowMask = smoothstep(rH * 0.985, rH * 1.015, r);
    col *= shadowMask;

    // White-hole bloom emergence right at the end of the fall
    vec3 whiteHoleCol = mix(vec3(0.76, 0.91, 1.0), vec3(0.98, 0.99, 1.0), uFlash);
    float radialBloom = smoothstep(1.35 - uFlash * 1.5, 0.0, r);
    col = mix(col, whiteHoleCol, clamp(uFlash * 0.82 + uFlash * radialBloom * 0.35, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`

export class BlackHoleIntro {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private material: T.ShaderMaterial
  private mesh: T.Mesh
  private elapsed = 0
  private fall = 0
  private plunge = 0
  private plunging = false
  private lookX = 0
  private lookY = 0
  private targetX = 0
  private targetY = 0

  constructor(width: number, height: number) {
    this.material = new T.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: new T.Vector2(Math.max(1, width), Math.max(1, height)) },
        uFall: { value: 0 },
        uLook: { value: new T.Vector2(0, 0) },
        uFlash: { value: 0 },
      },
    })
    this.mesh = new T.Mesh(new T.PlaneGeometry(2, 2), this.material)
    this.scene.add(this.mesh)
  }

  resize(width: number, height: number) {
    this.material.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height))
  }

  setLook(nx: number, ny: number) {
    this.targetX = T.MathUtils.clamp(nx, -0.22, 0.22)
    this.targetY = T.MathUtils.clamp(ny, -0.16, 0.16)
  }

  update(dt: number, assetsReady: boolean) {
    this.elapsed += dt
    this.lookX = T.MathUtils.damp(this.lookX, this.targetX, 4.5, dt)
    this.lookY = T.MathUtils.damp(this.lookY, this.targetY, 4.5, dt)

    if (!this.plunging) {
      // Phase 1: accelerate smoothly toward 0.74 over ~2.2s; hold at event horizon via
      // relativistic time dilation if 3D assets are still downloading.
      if (assetsReady && this.elapsed >= 2.2) {
        this.plunging = true
      } else {
        const target = Math.min(0.735, (this.elapsed / 2.25) ** 1.35 * 0.735)
        this.fall = T.MathUtils.damp(this.fall, target, assetsReady ? 4.0 : 2.2, dt)
        if (assetsReady && this.elapsed >= 2.15 && this.fall >= 0.66) {
          this.plunging = true
        }
      }
    }

    let flash = 0
    let done = false
    if (this.plunging) {
      this.plunge = Math.min(1, this.plunge + dt / 1.0)
      const ease = this.plunge * this.plunge
      this.fall = Math.max(this.fall, 0.72 + 0.28 * ease)
      const t = T.MathUtils.clamp((this.plunge - 0.56) / 0.44, 0, 1)
      flash = t * t * (3 - 2 * t)
      if (this.plunge >= 1) done = true
    }

    this.material.uniforms.uTime.value = this.elapsed
    this.material.uniforms.uFall.value = this.fall
    this.material.uniforms.uLook.value.set(this.lookX, this.lookY)
    this.material.uniforms.uFlash.value = flash

    return { done, fall: this.fall, flash }
  }

  render(renderer: T.WebGLRenderer) {
    renderer.clear()
    renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
