import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Gender } from '../../types'
import { AGE_MAX, AGE_MIN } from '../../types'
import { GENDER_META } from '../../lib/meta'

/**
 * «Галактика аудитории»: каждый подписчик — звезда.
 *  - рукав галактики = пол (розовый — женщины, синий — мужчины, янтарный — не определён);
 *  - расстояние от центра = возраст (ближе к ядру — моложе), без возраста — внешнее гало;
 *  - подходящие под фильтр звёзды горят, остальные гаснут.
 */

export interface GalaxyPoint {
  gender: Gender
  age?: number
}

export interface GalaxyHoverInfo {
  index: number
  title: string
  subtitle: string
}

interface Props {
  points: readonly GalaxyPoint[]
  /** mask[i] = 1 — точка подходит под фильтр. null — все активны. */
  mask?: Uint8Array | null
  selected?: number | null
  onSelect?: (index: number) => void
  describe?: (index: number) => GalaxyHoverInfo | null
  interactive?: boolean
  showGuides?: boolean
  autoRotateSpeed?: number
  className?: string
}

const ARM_ANGLE: Record<Gender, number> = { female: 0, male: (2 * Math.PI) / 3, unknown: (4 * Math.PI) / 3 }
const GENDER_CODE: Gender[] = ['female', 'male', 'unknown']
const R_MIN = 1.2
const R_MAX = 8.5
const TWIST = 0.38

export function radiusForAge(age: number): number {
  const t = Math.min(1, Math.max(0, (age - AGE_MIN) / (AGE_MAX - AGE_MIN)))
  return R_MIN + Math.pow(t, 0.8) * (R_MAX - R_MIN)
}

/** Детерминированный «случайный» шум по индексу точки. */
function noise(i: number, k: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35)
  h ^= h >>> 13
  h = Math.imul(h, 0x27d4eb2f)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
function gauss(i: number, k: number): number {
  const u = Math.max(1e-6, noise(i, k))
  const v = noise(i, k + 7)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function layout(p: GalaxyPoint, i: number, out: Float32Array, o: number) {
  let r: number
  let thickness: number
  if (p.age === undefined) {
    r = R_MAX + 0.7 + noise(i, 1) * 2.4
    thickness = 0.55
  } else {
    r = radiusForAge(p.age) + gauss(i, 2) * 0.16
    thickness = 0.12 + 0.4 * Math.exp(-r / 2.2)
  }
  const spread = p.age === undefined ? 0.5 : 0.22 + 0.018 * r
  const theta = ARM_ANGLE[p.gender] + r * TWIST + gauss(i, 3) * spread
  out[o] = Math.cos(theta) * r
  out[o + 1] = gauss(i, 4) * thickness
  out[o + 2] = Math.sin(theta) * r
}

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aActive;
  attribute float aSeed;
  attribute float aBirth;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float born = clamp((uTime - aBirth) / 0.9, 0.0, 1.0);
    float twinkle = 0.82 + 0.18 * sin(uTime * (0.8 + aSeed * 2.2) + aSeed * 40.0);
    float size = uSize * mix(0.55, 1.0, aActive) * (0.65 + aSeed * 0.7) * born;
    gl_PointSize = size * uPixelRatio * (36.0 / -mv.z);
    float luma = dot(aColor, vec3(0.299, 0.587, 0.114));
    vColor = mix(mix(vec3(luma), aColor, 0.25) * 0.75, aColor, aActive);
    vAlpha = mix(0.2, 1.0, aActive) * twinkle * born;
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, d);
    float glow = pow(core, 2.4);
    vec3 col = vColor * (0.55 + 0.95 * glow) + vec3(1.0) * pow(core, 10.0) * 0.55;
    gl_FragColor = vec4(col, glow * vAlpha);
  }
`

const COLORS: Record<Gender, THREE.Color> = {
  female: new THREE.Color('#ff5c9e'),
  male: new THREE.Color('#3f9bff'),
  unknown: new THREE.Color('#f0a516'),
}

function Stars({ points, mask, selected, onSelect, describe, interactive }: Props) {
  const geom = useRef<THREE.BufferGeometry>(null)
  const { gl, raycaster, camera } = useThree()
  const births = useRef(new Float32Array(0))
  const active = useRef(new Float32Array(0))
  const animating = useRef(true)
  const clock = useRef(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    raycaster.params.Points = { threshold: 0.14 }
  }, [raycaster])

  const n = points.length
  const buffers = useMemo(() => {
    const position = new Float32Array(n * 3)
    const color = new Float32Array(n * 3)
    const seed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const p = points[i]
      layout(p, i, position, i * 3)
      const c = COLORS[p.gender]
      const v = 0.85 + noise(i, 9) * 0.3
      color[i * 3] = c.r * v
      color[i * 3 + 1] = c.g * v
      color[i * 3 + 2] = c.b * v
      seed[i] = noise(i, 11)
    }
    // Сохраняем «время рождения» старых звёзд, новые плавно зажигаются.
    const prev = births.current
    const birth = new Float32Array(n)
    birth.set(prev.subarray(0, Math.min(prev.length, n)))
    for (let i = prev.length; i < n; i++) birth[i] = clock.current + noise(i, 13) * 0.6
    births.current = birth

    const prevActive = active.current
    const act = new Float32Array(n)
    act.set(prevActive.subarray(0, Math.min(prevActive.length, n)))
    for (let i = prevActive.length; i < n; i++) act[i] = 1
    active.current = act
    animating.current = true
    return { position, color, seed, birth, act }
  }, [points, n])

  useEffect(() => {
    animating.current = true
  }, [mask])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uSize: { value: 3 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])

  useFrame((_, delta) => {
    clock.current += delta
    const u = material.uniforms
    u.uTime.value = clock.current
    u.uPixelRatio.value = Math.min(gl.getPixelRatio(), 2)
    // Когда камера дальше (широкий монитор), звёзды чуть крупнее — чтобы галактика не «рассыпалась».
    const zoom = THREE.MathUtils.clamp(camera.position.length() / 16, 1, 1.7)
    u.uSize.value = (n > 15000 ? 2.3 : n > 5000 ? 2.8 : 3.4) * zoom
    if (!animating.current || !geom.current) return
    // Работаем с массивом, который реально привязан к геометрии (в dev StrictMode useMemo вызывается дважды).
    const attr = geom.current.getAttribute('aActive') as THREE.BufferAttribute | undefined
    if (!attr) return
    const act = attr.array as Float32Array<ArrayBuffer>
    active.current = act
    const k = Math.min(1, delta * 7)
    let moving = false
    for (let i = 0; i < act.length; i++) {
      const target = !mask ? 1 : mask[i] ?? 0
      const d = target - act[i]
      if (d > 0.002 || d < -0.002) {
        act[i] += d * k
        moving = true
      } else act[i] = target
    }
    attr.needsUpdate = true
    animating.current = moving
  })

  const pick = (e: ThreeEvent<PointerEvent | MouseEvent>): number | null => {
    let best: number | null = null
    let bestD = Infinity
    for (const hit of e.intersections) {
      if (hit.object !== e.eventObject || hit.index === undefined) continue
      if (mask && !mask[hit.index]) continue
      const d = hit.distanceToRay ?? Infinity
      if (d < bestD) {
        bestD = d
        best = hit.index
      }
    }
    return best
  }

  const hoverInfo = hover !== null && describe ? describe(hover) : null
  const pos = (i: number): [number, number, number] => [buffers.position[i * 3], buffers.position[i * 3 + 1], buffers.position[i * 3 + 2]]

  return (
    <>
      <points
        frustumCulled={false}
        onPointerMove={
          interactive
            ? (e) => {
                const i = pick(e)
                if (i !== hover) setHover(i)
                document.body.style.cursor = i !== null ? 'pointer' : ''
              }
            : undefined
        }
        onPointerOut={
          interactive
            ? () => {
                setHover(null)
                document.body.style.cursor = ''
              }
            : undefined
        }
        onClick={
          interactive
            ? (e) => {
                if (e.delta > 8) return
                const i = pick(e)
                if (i !== null) onSelect?.(i)
              }
            : undefined
        }
      >
        <bufferGeometry ref={geom} key={n}>
          <bufferAttribute attach="attributes-position" args={[buffers.position, 3]} />
          <bufferAttribute attach="attributes-aColor" args={[buffers.color, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[buffers.seed, 1]} />
          <bufferAttribute attach="attributes-aBirth" args={[buffers.birth, 1]} />
          <bufferAttribute attach="attributes-aActive" args={[buffers.act, 1]} usage={THREE.DynamicDrawUsage} />
        </bufferGeometry>
        <primitive object={material} attach="material" />
      </points>

      {hoverInfo && hover !== null && hover < n && (
        <Html position={pos(hover)} center style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div className="pointer-events-none -translate-y-8 rounded-xl border border-white/10 bg-[#14121f]/90 px-3 py-2 text-xs whitespace-nowrap shadow-xl backdrop-blur">
            <div className="font-semibold text-ink">{hoverInfo.title}</div>
            <div className="text-muted">{hoverInfo.subtitle}</div>
          </div>
        </Html>
      )}

      {selected !== null && selected !== undefined && selected < n && (
        <Html position={pos(selected)} center style={{ pointerEvents: 'none' }} zIndexRange={[10, 0]}>
          <div className="relative h-9 w-9">
            <span className="absolute inset-0 animate-ping rounded-full border-2 border-white/70" />
            <span className="absolute inset-2 rounded-full border-2 border-white shadow-[0_0_18px_rgba(255,255,255,0.9)]" />
          </div>
        </Html>
      )}
    </>
  )
}

/** Подбирает расстояние камеры под пропорции экрана, чтобы галактика целиком помещалась и на телефоне, и на мониторе. */
function CameraFit({ radius = 10.5 }: { radius?: number }) {
  const { camera, size } = useThree()
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / Math.max(1, size.height)
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const th = tv * aspect
    const d = THREE.MathUtils.clamp(Math.max(radius / th, (radius * 0.62) / tv) * 0.86, 9, 38)
    const dir = cam.position.clone().normalize()
    if (dir.lengthSq() < 0.5) dir.set(0, 0.5, 0.86).normalize()
    cam.position.copy(dir.multiplyScalar(d))
    cam.updateProjectionMatrix()
  }, [camera, size.width, size.height, radius])
  return null
}

function Guides() {
  const rings = [20, 30, 40, 50, 60]
  const ringGeoms = useMemo(
    () =>
      rings.map((age) => {
        const r = radiusForAge(age)
        const pts: THREE.Vector3[] = []
        for (let i = 0; i <= 128; i++) {
          const a = (i / 128) * Math.PI * 2
          pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r))
        }
        return { age, r, geom: new THREE.BufferGeometry().setFromPoints(pts) }
      }),
    [],
  )
  return (
    <group>
      {ringGeoms.map(({ age, r, geom }) => (
        <group key={age}>
          <lineLoop geometry={geom}>
            <lineBasicMaterial color="#8f8ab8" transparent opacity={0.13} depthWrite={false} />
          </lineLoop>
          <Html position={[0, 0, r]} center style={{ pointerEvents: 'none' }} zIndexRange={[5, 0]}>
            <div className="rounded-full bg-black/40 px-1.5 py-px text-[10px] font-medium text-white/45">{age}</div>
          </Html>
        </group>
      ))}
      {GENDER_CODE.map((g) => {
        const r = R_MAX + 0.4
        const theta = ARM_ANGLE[g] + r * TWIST
        return (
          <Html key={g} position={[Math.cos(theta) * (r + 0.5), 0.6, Math.sin(theta) * (r + 0.5)]} center style={{ pointerEvents: 'none' }} zIndexRange={[5, 0]}>
            <div className="flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap" style={{ color: GENDER_META[g].color }}>
              <span aria-hidden>{GENDER_META[g].glyph}</span>
              {GENDER_META[g].plural}
            </div>
          </Html>
        )
      })}
    </group>
  )
}

function Dust() {
  const geom = useMemo(() => {
    const n = 1400
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const r = 40 + noise(i, 21) * 50
      const t = noise(i, 22) * Math.PI * 2
      const p = Math.acos(2 * noise(i, 23) - 1)
      pos[i * 3] = r * Math.sin(p) * Math.cos(t)
      pos[i * 3 + 1] = r * Math.cos(p)
      pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    return g
  }, [])
  return (
    <points geometry={geom} frustumCulled={false}>
      <pointsMaterial size={0.18} color="#b9b4e6" transparent opacity={0.5} depthWrite={false} sizeAttenuation />
    </points>
  )
}

function Core() {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 1.3) * 0.06)
  })
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,240,250,0.95)')
    g.addColorStop(0.18, 'rgba(255,150,200,0.45)')
    g.addColorStop(0.5, 'rgba(152,135,239,0.12)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  }, [])
  return (
    <sprite ref={ref} scale={[3.2, 3.2, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  )
}

export function Galaxy({ className, showGuides = true, autoRotateSpeed = 0.35, interactive = true, ...rest }: Props) {
  const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return (
    <div className={className}>
      <Canvas
        camera={{ position: [0, 8.5, 14.5], fov: 50, near: 0.1, far: 200 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onPointerMissed={() => (document.body.style.cursor = '')}
      >
        <fog attach="fog" args={['#07060d', 30, 80]} />
        <CameraFit />
        <Dust />
        <Core />
        <group rotation={[0.08, 0, -0.06]}>
          <Stars {...rest} interactive={interactive} />
          {showGuides && <Guides />}
        </group>
        <OrbitControls
          enablePan={false}
          enableZoom={interactive}
          enableRotate={interactive}
          enableDamping
          dampingFactor={0.08}
          autoRotate={!prefersReduced}
          autoRotateSpeed={autoRotateSpeed}
          minDistance={5}
          maxDistance={42}
          maxPolarAngle={Math.PI * 0.49}
        />
      </Canvas>
    </div>
  )
}
