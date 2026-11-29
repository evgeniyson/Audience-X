import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { GalaxyLayout } from '../../types'
import type { GalaxyLabel } from '../../engine/layout'

/**
 * 3D-карта аудитории. Каждая точка — человек.
 * Раскладку (где стоит точка) и цвет считает воркер; здесь — анимация перетекания между режимами,
 * подсветка найденных, подписи-кнопки, отмеченные ★ и полёт камеры к выбранному человеку.
 */

interface Props {
  positions: Float32Array
  colors: Float32Array
  mask?: Uint8Array | null
  selected?: number | null
  starred?: Int32Array
  labels?: GalaxyLabel[]
  rings?: number[]
  activeLabels?: Set<string>
  onLabel?: (l: GalaxyLabel) => void
  onSelect?: (index: number) => void
  onHover?: (index: number | null) => void
  hoverContent?: React.ReactNode
  hovered?: number | null
  interactive?: boolean
  autoRotateSpeed?: number
  layout?: GalaxyLayout
  className?: string
  compact?: boolean
}

const MORPH_SECONDS = 1.7

const vertexShader = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aColor;
  attribute vec3 aColorFrom;
  attribute float aActive;
  attribute float aSeed;
  uniform float uTime;
  uniform float uMorph;
  uniform float uPixelRatio;
  uniform float uSize;
  varying vec3 vColor;
  varying float vAlpha;
  float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
  void main() {
    float m = ease(clamp(uMorph * 1.6 - aSeed * 0.6, 0.0, 1.0));
    vec3 p = mix(aFrom, position, m);
    // лёгкий вихрь во время перетекания
    float sw = sin(m * 3.14159) * 0.12;
    p.xz += vec2(-p.z, p.x) * sw;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vec3 col = mix(aColorFrom, aColor, m);
    float twinkle = 0.82 + 0.18 * sin(uTime * (0.8 + aSeed * 2.2) + aSeed * 40.0);
    float size = uSize * mix(0.55, 1.0, aActive) * (0.65 + aSeed * 0.7);
    gl_PointSize = size * uPixelRatio * (36.0 / -mv.z);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    vColor = mix(mix(vec3(luma), col, 0.25) * 0.75, col, aActive);
    vAlpha = mix(0.2, 1.0, aActive) * twinkle;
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
    vec3 col = vColor * (0.55 + 0.95 * glow) + vec3(1.0) * pow(core, 10.0) * 0.55 * length(vColor);
    gl_FragColor = vec4(col, glow * vAlpha);
  }
`

function easeCpu(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function seedOf(i: number) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ 0x2545f491
  h ^= h >>> 13
  h = Math.imul(h, 0x27d4eb2f)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

function Stars({ positions, colors, mask, onSelect, onHover, interactive }: Props) {
  const geom = useMemo(() => new THREE.BufferGeometry(), [])
  const { gl, raycaster, camera } = useThree()
  const morph = useRef(1)
  const animating = useRef(true)
  const clock = useRef(0)
  const lastHover = useRef<number | null>(null)

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uTime: { value: 0 }, uMorph: { value: 1 }, uPixelRatio: { value: 1 }, uSize: { value: 3 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  )
  useEffect(
    () => () => {
      material.dispose()
      geom.dispose()
    },
    [material, geom],
  )

  useEffect(() => {
    raycaster.params.Points = { threshold: 0.14 }
  }, [raycaster])

  // Новые позиции/цвета: перетекаем из текущего видимого состояния.
  useLayoutEffect(() => {
    const n = positions.length / 3
    const prevTo = geom.getAttribute('position') as THREE.BufferAttribute | undefined
    const prevFrom = geom.getAttribute('aFrom') as THREE.BufferAttribute | undefined
    const prevCol = geom.getAttribute('aColor') as THREE.BufferAttribute | undefined
    const prevColFrom = geom.getAttribute('aColorFrom') as THREE.BufferAttribute | undefined
    const prevActive = geom.getAttribute('aActive') as THREE.BufferAttribute | undefined
    const prevN = prevTo ? prevTo.count : 0
    const m = morph.current

    const from = new Float32Array(n * 3)
    const colorFrom = new Float32Array(n * 3)
    const active = new Float32Array(n)
    const seed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      seed[i] = seedOf(i)
      if (i < prevN && prevTo && prevFrom && prevCol && prevColFrom) {
        const e = easeCpu(Math.min(1, Math.max(0, m * 1.6 - seed[i] * 0.6)))
        for (let k = 0; k < 3; k++) {
          const j = i * 3 + k
          from[j] = prevFrom.array[j] + (prevTo.array[j] - prevFrom.array[j]) * e
          colorFrom[j] = prevColFrom.array[j] + (prevCol.array[j] - prevColFrom.array[j]) * e
        }
        active[i] = prevActive ? prevActive.array[i] : 1
      } else {
        // новые точки вылетают из ядра и разгораются
        active[i] = mask ? (mask[i] ?? 1) : 1
      }
    }
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geom.setAttribute('aFrom', new THREE.BufferAttribute(from, 3))
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geom.setAttribute('aColorFrom', new THREE.BufferAttribute(colorFrom, 3))
    const act = new THREE.BufferAttribute(active, 1)
    act.setUsage(THREE.DynamicDrawUsage)
    geom.setAttribute('aActive', act)
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    geom.computeBoundingSphere()
    morph.current = 0
    animating.current = true
  }, [positions, colors, geom])

  useEffect(() => {
    animating.current = true
  }, [mask])

  useFrame((_, delta) => {
    clock.current += delta
    const u = material.uniforms
    u.uTime.value = clock.current
    if (morph.current < 1) morph.current = Math.min(1, morph.current + delta / MORPH_SECONDS)
    u.uMorph.value = morph.current
    u.uPixelRatio.value = Math.min(gl.getPixelRatio(), 2)
    const n = positions.length / 3
    const zoom = THREE.MathUtils.clamp(camera.position.length() / 16, 1, 1.7)
    u.uSize.value = (n > 100_000 ? 1.7 : n > 15000 ? 2.3 : n > 5000 ? 2.8 : 3.4) * zoom
    if (!animating.current) return
    const attr = geom.getAttribute('aActive') as THREE.BufferAttribute | undefined
    if (!attr) return
    const act = attr.array as Float32Array
    const k = Math.min(1, delta * 7)
    let moving = false
    for (let i = 0; i < act.length; i++) {
      const target = !mask ? 1 : (mask[i] ?? 0)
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

  return (
    <points
      geometry={geom}
      material={material}
      frustumCulled={false}
      onPointerMove={
        interactive
          ? (e) => {
              const i = pick(e)
              if (i !== lastHover.current) {
                lastHover.current = i
                onHover?.(i)
              }
              document.body.style.cursor = i !== null ? 'pointer' : ''
            }
          : undefined
      }
      onPointerOut={
        interactive
          ? () => {
              lastHover.current = null
              onHover?.(null)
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
    />
  )
}

/** Отмеченные ★ — золотые пульсирующие звёзды поверх галактики. */
function StarredLayer({ positions, starred }: { positions: Float32Array; starred: Int32Array }) {
  const ref = useRef<THREE.Points>(null)
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,214,102,0.9)')
    g.addColorStop(1, 'rgba(255,180,40,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    return new THREE.CanvasTexture(c)
  }, [])
  const geom = useMemo(() => {
    const n = positions.length / 3
    const arr: number[] = []
    for (const i of starred) if (i < n) arr.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    return g
  }, [positions, starred])
  useFrame(({ clock }) => {
    const m = ref.current?.material as THREE.PointsMaterial | undefined
    if (m) m.size = 0.55 + Math.sin(clock.elapsedTime * 2.4) * 0.12
  })
  if (!starred.length) return null
  return (
    <points ref={ref} geometry={geom} frustumCulled={false}>
      <pointsMaterial map={texture} size={0.6} sizeAttenuation transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  )
}

function Rings({ rings }: { rings: number[] }) {
  const geoms = useMemo(
    () =>
      rings.map((r) => {
        const pts: THREE.Vector3[] = []
        for (let i = 0; i <= 128; i++) {
          const a = (i / 128) * Math.PI * 2
          pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r))
        }
        return new THREE.BufferGeometry().setFromPoints(pts)
      }),
    [rings],
  )
  return (
    <group>
      {geoms.map((g, k) => (
        <lineLoop key={k} geometry={g}>
          <lineBasicMaterial color="#8f8ab8" transparent opacity={0.13} depthWrite={false} />
        </lineLoop>
      ))}
    </group>
  )
}

/** Точки привязки HTML-элементов к 3D-координатам (проецируются каждый кадр). */
type Anchors = Map<string, { el: HTMLElement; pos: [number, number, number] }>

function Anchor({ id, pos, anchors, children, interactive }: { id: string; pos: [number, number, number]; anchors: React.RefObject<Anchors>; children: React.ReactNode; interactive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const map = anchors.current
    if (ref.current) map.set(id, { el: ref.current, pos })
    return () => {
      map.delete(id)
    }
  }, [id, pos, anchors])
  return (
    <div ref={ref} className="absolute top-0 left-0 will-change-transform" style={{ visibility: 'hidden', pointerEvents: interactive ? 'auto' : 'none' }}>
      {children}
    </div>
  )
}

/** Внутри Canvas: переводит 3D-координаты якорей в экранные. */
function Projector({ anchors }: { anchors: React.RefObject<Anchors> }) {
  const { camera, size } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    for (const { el, pos } of anchors.current.values()) {
      v.set(pos[0], pos[1], pos[2]).project(camera)
      if (v.z > 1 || v.z < -1) {
        el.style.visibility = 'hidden'
        continue
      }
      const x = (v.x * 0.5 + 0.5) * size.width
      const y = (-v.y * 0.5 + 0.5) * size.height
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
      el.style.visibility = 'visible'
    }
  })
  return null
}

function LabelButton({ l, on, onLabel, compact }: { l: GalaxyLabel; on: boolean; onLabel?: (l: GalaxyLabel) => void; compact?: boolean }) {
  const clickable = !!l.action && !!onLabel
  const small = l.kind === 'ring' || l.kind === 'axis'
  if (compact && small && !on) return null
  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => onLabel?.(l)}
      title={clickable ? (on ? 'Снять фильтр' : 'Отфильтровать') : undefined}
      className={`flex items-center gap-1 rounded-full border px-2 py-0.5 whitespace-nowrap backdrop-blur-sm transition-colors ${small ? 'text-[10px]' : 'text-[11px] font-semibold'} ${
        on ? 'border-white/70 bg-white/20 text-white' : 'border-white/10 bg-black/45 text-white/75 hover:border-white/40 hover:text-white'
      } ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
      style={!on && l.color ? { color: l.color } : undefined}
    >
      <span>{l.text}</span>
      {l.sub && <span className="font-normal text-white/45">{l.sub}</span>}
    </button>
  )
}

const VIEW_DIR: Record<GalaxyLayout, THREE.Vector3> = {
  galaxy: new THREE.Vector3(0, 0.5, 0.86).normalize(),
  cities: new THREE.Vector3(0, 0.62, 0.78).normalize(),
  age: new THREE.Vector3(0.18, 0.3, 0.94).normalize(),
  activity: new THREE.Vector3(0, 0.55, 0.83).normalize(),
}

/** Камера: подстройка под экран и режим, полёт к выбранному человеку и обратно. */
function CameraRig({ controls, focus, layout }: { controls: React.RefObject<OrbitControlsImpl | null>; focus: THREE.Vector3 | null; layout: GalaxyLayout }) {
  const { camera, size } = useThree()
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null)

  const home = () => {
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / Math.max(1, size.height)
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const radius = layout === 'age' ? 11.8 : 10.5
    const d = THREE.MathUtils.clamp(Math.max(radius / (tv * aspect), (radius * 0.62) / tv) * 0.86, 9, 38)
    return { pos: VIEW_DIR[layout].clone().multiplyScalar(d), target: new THREE.Vector3() }
  }

  useEffect(() => {
    if (!focus) goal.current = home()
  }, [layout, size.width, size.height])

  useEffect(() => {
    const c = controls.current
    if (focus && c) {
      const dir = camera.position.clone().sub(c.target).normalize()
      goal.current = { pos: focus.clone().add(dir.multiplyScalar(4.2)), target: focus.clone() }
    } else goal.current = home()
  }, [focus])

  useEffect(() => {
    const c = controls.current
    if (!c) return
    const cancel = () => {
      goal.current = null
    }
    c.addEventListener('start', cancel)
    return () => c.removeEventListener('start', cancel)
  }, [controls])

  useFrame((_, dt) => {
    const g = goal.current
    const c = controls.current
    if (!g || !c) return
    const k = 1 - Math.pow(0.02, dt)
    camera.position.lerp(g.pos, k)
    c.target.lerp(g.target, k)
    c.update()
    if (camera.position.distanceTo(g.pos) < 0.02 && c.target.distanceTo(g.target) < 0.02) goal.current = null
  })
  return null
}

function Dust() {
  const geom = useMemo(() => {
    const n = 1400
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const r = 40 + seedOf(i * 3 + 1) * 50
      const t = seedOf(i * 3 + 2) * Math.PI * 2
      const p = Math.acos(2 * seedOf(i * 3 + 3) - 1)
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

function Core({ visible }: { visible: boolean }) {
  const ref = useRef<THREE.Sprite>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(3.2 * (1 + Math.sin(clock.elapsedTime * 1.3) * 0.06))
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
    <sprite ref={ref} visible={visible}>
      <spriteMaterial map={texture} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  )
}

function Scene(props: Props & { anchors: React.RefObject<Anchors> }) {
  const { positions, selected, starred, rings, interactive = true, autoRotateSpeed = 0.35, layout = 'galaxy', anchors } = props
  const controls = useRef<OrbitControlsImpl | null>(null)
  const n = positions.length / 3
  const focus = useMemo(
    () => (interactive && selected !== null && selected !== undefined && selected < n ? new THREE.Vector3(positions[selected * 3], positions[selected * 3 + 1], positions[selected * 3 + 2]) : null),
    [selected, positions, interactive, n],
  )
  const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  return (
    <>
      <fog attach="fog" args={['#07060d', 30, 80]} />
      <Dust />
      <Core visible={layout !== 'age'} />
      <Stars {...props} />
      {starred && <StarredLayer positions={positions} starred={starred} />}
      {rings && rings.length > 0 && <Rings rings={rings} />}
      <Projector anchors={anchors} />
      <OrbitControls
        ref={controls}
        enablePan={false}
        enableZoom={interactive}
        enableRotate={interactive}
        enableDamping
        dampingFactor={0.08}
        autoRotate={!prefersReduced && !focus}
        autoRotateSpeed={layout === 'age' ? autoRotateSpeed * 0.4 : autoRotateSpeed}
        minDistance={2.5}
        maxDistance={42}
        maxPolarAngle={Math.PI * 0.49}
      />
      <CameraRig controls={controls} focus={focus} layout={layout} />
    </>
  )
}

export function Galaxy({ className, ...rest }: Props) {
  const anchors = useRef<Anchors>(new Map())
  const { positions, labels, activeLabels, onLabel, compact, hovered, hoverContent, selected } = rest
  const n = positions.length / 3
  const at = (i: number): [number, number, number] => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
  const hoverPos = useMemo(() => (hovered !== null && hovered !== undefined && hovered < n ? at(hovered) : null), [hovered, positions])
  const selectedPos = useMemo(() => (selected !== null && selected !== undefined && selected < n ? at(selected) : null), [selected, positions])
  return (
    <div className={className}>
      <Canvas
        camera={{ position: [0, 14, 26], fov: 50, near: 0.1, far: 200 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onPointerMissed={() => (document.body.style.cursor = '')}
      >
        <Scene {...rest} anchors={anchors} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels?.map((l) => (
          <Anchor key={l.id} id={l.id} pos={l.position} anchors={anchors} interactive={!!l.action && !!onLabel}>
            <LabelButton l={l} on={!!activeLabels?.has(l.id)} onLabel={onLabel} compact={compact} />
          </Anchor>
        ))}
        {selectedPos && (
          <Anchor id="__selected" pos={selectedPos} anchors={anchors}>
            <div className="relative h-9 w-9">
              <span className="absolute inset-0 animate-ping rounded-full border-2 border-white/70" />
              <span className="absolute inset-2 rounded-full border-2 border-white shadow-[0_0_18px_rgba(255,255,255,0.9)]" />
            </div>
          </Anchor>
        )}
        {hoverPos && hoverContent && (
          <Anchor id="__hover" pos={hoverPos} anchors={anchors}>
            <div className="-translate-y-9 rounded-xl border border-white/10 bg-[#14121f]/92 px-3 py-2 text-xs whitespace-nowrap shadow-xl backdrop-blur">{hoverContent}</div>
          </Anchor>
        )}
      </div>
    </div>
  )
}
