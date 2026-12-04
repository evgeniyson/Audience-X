import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { ROOT_R, type BubbleData, type BubbleNode } from '../../engine/bubbles'
import { formatNumber } from '../../lib/text'

/**
 * «Пузыри сегментов» на Three.js.
 * Вложенные «стеклянные» пузыри (площадь = число людей) и сами люди внутри — светящиеся точки-«подсолнухи».
 * Нажатие на пузырь — фильтр (пузырь разрастается на весь экран), колесо/щипок — зум, клик по точке — профиль.
 */

interface Props {
  data: BubbleData | null
  selected?: number | null
  starred?: Int32Array
  onBubble?: (node: BubbleNode) => void
  onSelect?: (index: number) => void
  personTip?: (index: number) => React.ReactNode
  interactive?: boolean
  className?: string
  /** Меняется — камера плавно возвращается к общему виду. */
  viewKey?: string
  compact?: boolean
  /** Кнопки «+ / −»: каждое новое n — шаг зума в factor раз. */
  zoomCmd?: { n: number; factor: number }
}

const MORPH_SECONDS = 1.1
const MAX_BUBBLES = 2048

// ───────────────────────── шейдеры ─────────────────────────

const bubbleVertex = /* glsl */ `
  attribute vec3 iColor;
  attribute vec2 iInfo; // x — глубина, y — подсветка
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec2 vInfo;
  void main() {
    vUv = uv;
    vColor = iColor;
    vInfo = iInfo;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`

const bubbleFragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec2 vInfo;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;
    float aa = fwidth(d) * 1.5;
    // «стеклянный» шар: псевдо-объём, ободок и блик
    float z = sqrt(max(0.0, 1.0 - d * d));
    vec3 n = normalize(vec3(p, z));
    vec3 L = normalize(vec3(-0.45, 0.55, 0.75));
    float diff = clamp(dot(n, L), 0.0, 1.0);
    float spec = pow(clamp(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 28.0);
    float rim = smoothstep(0.80, 1.0, d) * (1.0 - smoothstep(1.0 - aa, 1.0, d));
    float edge = 1.0 - smoothstep(1.0 - aa * 2.0, 1.0, d);
    float depth = vInfo.x;
    float hover = vInfo.y;
    float fill = (0.035 + 0.02 * depth) * (0.55 + 0.45 * diff);
    vec3 col = vColor * (0.9 + 0.6 * rim) + vec3(1.0) * spec * 0.4;
    float alpha = (fill + rim * (0.55 + 0.25 * hover) + spec * 0.14 + hover * 0.06) * edge;
    gl_FragColor = vec4(col, alpha);
  }
`

const dotVertex = /* glsl */ `
  attribute vec3 aFrom;
  attribute float aSize;
  attribute float aSizeFrom;
  attribute vec3 aColor;
  attribute vec3 aColorFrom;
  attribute float aSeed;
  uniform float uTime;
  uniform float uMorph;
  uniform float uZoom;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
  void main() {
    float m = ease(clamp(uMorph * 1.5 - aSeed * 0.5, 0.0, 1.0));
    vec3 p = mix(aFrom, position, m);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    float size = mix(aSizeFrom, aSize, m);
    float px = size * uZoom * uPixelRatio;
    gl_PointSize = size > 0.0001 ? max(px, 1.4 * uPixelRatio) : 0.0;
    vColor = mix(aColorFrom, aColor, m);
    float twinkle = 0.88 + 0.12 * sin(uTime * (0.7 + aSeed * 1.8) + aSeed * 30.0);
    vAlpha = twinkle * clamp(size * 40.0, 0.0, 1.0);
  }
`

const dotFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, d);
    float glow = pow(core, 1.6);
    vec3 col = vColor * (0.7 + 0.8 * glow) + vec3(1.0) * pow(core, 8.0) * 0.4;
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

// ───────────────────────── пузыри ─────────────────────────

interface Disp {
  id: string
  x: number
  y: number
  r: number
  tx: number
  ty: number
  tr: number
  depth: number
  color: THREE.Color
  alive: boolean
}

function BubbleLayer({ data, hoverId }: { data: BubbleData; hoverId: string | null }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const disp = useRef(new Map<string, Disp>())
  const list = useRef<Disp[]>([])
  const geom = useMemo(() => {
    const g = new THREE.PlaneGeometry(2, 2)
    g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(MAX_BUBBLES * 3), 3))
    g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(MAX_BUBBLES * 2), 2))
    return g
  }, [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: bubbleVertex,
        fragmentShader: bubbleFragment,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      }),
    [],
  )
  useEffect(
    () => () => {
      geom.dispose()
      material.dispose()
    },
    [geom, material],
  )

  // Новые данные: цели для существующих пузырей, новые вырастают из центра родителя, лишние сжимаются.
  useLayoutEffect(() => {
    const map = disp.current
    const seen = new Set<string>()
    for (const n of data.nodes) {
      seen.add(n.id)
      const d = map.get(n.id)
      if (d) {
        d.tx = n.x
        d.ty = n.y
        d.tr = n.r
        d.depth = n.depth
        d.color.set(n.color)
        d.alive = true
      } else {
        // Узлы идут сверху вниз, поэтому родитель уже в map: новый пузырь вырастает из его текущего центра.
        const pd = n.parent ? map.get(n.parent) : undefined
        map.set(n.id, { id: n.id, x: pd ? pd.x : n.x, y: pd ? pd.y : n.y, r: 0, tx: n.x, ty: n.y, tr: n.r, depth: n.depth, color: new THREE.Color(n.color), alive: true })
      }
    }
    for (const d of map.values())
      if (!seen.has(d.id)) {
        d.alive = false
        d.tr = 0
      }
    list.current = [...map.values()].sort((a, b) => a.depth - b.depth)
  }, [data])

  const m4 = useMemo(() => new THREE.Matrix4(), [])
  useFrame((_, dt) => {
    const im = mesh.current
    if (!im) return
    const k = 1 - Math.exp(-dt * 7)
    const colors = geom.getAttribute('iColor') as THREE.InstancedBufferAttribute
    const info = geom.getAttribute('iInfo') as THREE.InstancedBufferAttribute
    let count = 0
    for (const d of list.current) {
      d.x += (d.tx - d.x) * k
      d.y += (d.ty - d.y) * k
      d.r += (d.tr - d.r) * k
      if (!d.alive && d.r < 0.005) {
        disp.current.delete(d.id)
        continue
      }
      if (count >= MAX_BUBBLES) break
      m4.makeScale(d.r, d.r, 1).setPosition(d.x, d.y, d.depth * 0.001)
      im.setMatrixAt(count, m4)
      colors.setXYZ(count, d.color.r, d.color.g, d.color.b)
      info.setXY(count, d.depth, d.id === hoverId ? 1 : 0)
      count++
    }
    if (count !== list.current.length) list.current = list.current.filter((d) => disp.current.has(d.id))
    im.count = count
    im.instanceMatrix.needsUpdate = true
    colors.needsUpdate = true
    info.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geom, material, MAX_BUBBLES]} frustumCulled={false} renderOrder={1} />
}

// ───────────────────────── люди-точки ─────────────────────────

function DotLayer({ data }: { data: BubbleData }) {
  const geom = useMemo(() => new THREE.BufferGeometry(), [])
  const { gl, camera } = useThree()
  const morph = useRef(1)
  const clock = useRef(0)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: dotVertex,
        fragmentShader: dotFragment,
        uniforms: { uTime: { value: 0 }, uMorph: { value: 1 }, uZoom: { value: 1 }, uPixelRatio: { value: 1 } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  )
  useEffect(
    () => () => {
      geom.dispose()
      material.dispose()
    },
    [geom, material],
  )

  useLayoutEffect(() => {
    const n = data.n
    const prevTo = geom.getAttribute('position') as THREE.BufferAttribute | undefined
    const prevFrom = geom.getAttribute('aFrom') as THREE.BufferAttribute | undefined
    const prevSize = geom.getAttribute('aSize') as THREE.BufferAttribute | undefined
    const prevSizeFrom = geom.getAttribute('aSizeFrom') as THREE.BufferAttribute | undefined
    const prevCol = geom.getAttribute('aColor') as THREE.BufferAttribute | undefined
    const prevColFrom = geom.getAttribute('aColorFrom') as THREE.BufferAttribute | undefined
    const prevN = prevTo ? prevTo.count : 0
    const m = morph.current
    const from = new Float32Array(n * 3)
    const sizeFrom = new Float32Array(n)
    const colorFrom = new Float32Array(n * 3)
    const seed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      seed[i] = seedOf(i)
      if (i < prevN && prevTo && prevFrom && prevSize && prevSizeFrom && prevCol && prevColFrom) {
        const e = easeCpu(Math.min(1, Math.max(0, m * 1.5 - seed[i] * 0.5)))
        for (let k = 0; k < 3; k++) {
          const j = i * 3 + k
          from[j] = prevFrom.array[j] + (prevTo.array[j] - prevFrom.array[j]) * e
          colorFrom[j] = prevColFrom.array[j] + (prevCol.array[j] - prevColFrom.array[j]) * e
        }
        sizeFrom[i] = prevSizeFrom.array[i] + (prevSize.array[i] - prevSizeFrom.array[i]) * e
      } else {
        // новые люди появляются на своём месте, вырастая из нуля
        from[i * 3] = data.positions[i * 3]
        from[i * 3 + 1] = data.positions[i * 3 + 1]
        colorFrom[i * 3] = data.colors[i * 3]
        colorFrom[i * 3 + 1] = data.colors[i * 3 + 1]
        colorFrom[i * 3 + 2] = data.colors[i * 3 + 2]
      }
    }
    geom.setAttribute('position', new THREE.BufferAttribute(data.positions, 3))
    geom.setAttribute('aFrom', new THREE.BufferAttribute(from, 3))
    geom.setAttribute('aSize', new THREE.BufferAttribute(data.sizes, 1))
    geom.setAttribute('aSizeFrom', new THREE.BufferAttribute(sizeFrom, 1))
    geom.setAttribute('aColor', new THREE.BufferAttribute(data.colors, 3))
    geom.setAttribute('aColorFrom', new THREE.BufferAttribute(colorFrom, 3))
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    geom.computeBoundingSphere()
    morph.current = 0
  }, [data, geom])

  useFrame((_, dt) => {
    clock.current += dt
    if (morph.current < 1) morph.current = Math.min(1, morph.current + dt / MORPH_SECONDS)
    const u = material.uniforms
    u.uTime.value = clock.current
    u.uMorph.value = morph.current
    u.uZoom.value = (camera as THREE.OrthographicCamera).zoom
    u.uPixelRatio.value = Math.min(gl.getPixelRatio(), 2)
  })

  return <points geometry={geom} material={material} frustumCulled={false} renderOrder={2} />
}

function StarredLayer({ data, starred }: { data: BubbleData; starred: Int32Array }) {
  const geom = useMemo(() => {
    const arr: number[] = []
    for (const i of starred) if (i < data.n && data.sizes[i] > 0) arr.push(data.positions[i * 3], data.positions[i * 3 + 1], 0.01)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    return g
  }, [data, starred])
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')!
    ctx.strokeStyle = 'rgba(255,214,102,1)'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(32, 32, 24, 0, Math.PI * 2)
    ctx.stroke()
    return new THREE.CanvasTexture(c)
  }, [])
  const ref = useRef<THREE.PointsMaterial>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.size = 18 + Math.sin(clock.elapsedTime * 3) * 3
  })
  if (!starred.length) return null
  return (
    <points geometry={geom} frustumCulled={false} renderOrder={3}>
      <pointsMaterial ref={ref} map={texture} size={18} sizeAttenuation={false} transparent depthWrite={false} depthTest={false} />
    </points>
  )
}

// ───────────────────────── HTML-слой: подписи и подсказки ─────────────────────────

type Anchors = Map<string, { el: HTMLElement; x: number; y: number; r: number; minPx: number; pr: number; minParentPx: number }>

function Anchor({ id, x, y, r = 0, minPx = 0, pr = 0, minParentPx = 0, anchors, children, interactive }: { id: string; x: number; y: number; r?: number; minPx?: number; pr?: number; minParentPx?: number; anchors: React.RefObject<Anchors>; children: React.ReactNode; interactive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const map = anchors.current
    if (ref.current) map.set(id, { el: ref.current, x, y, r, minPx, pr, minParentPx })
    return () => {
      map.delete(id)
    }
  }, [id, x, y, r, minPx, pr, minParentPx, anchors])
  return (
    <div ref={ref} className="absolute top-0 left-0 will-change-transform" style={{ visibility: 'hidden', pointerEvents: interactive ? 'auto' : 'none' }}>
      {children}
    </div>
  )
}

function Projector({ anchors }: { anchors: React.RefObject<Anchors> }) {
  const { camera, size } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const zoom = (camera as THREE.OrthographicCamera).zoom
    for (const a of anchors.current.values()) {
      // Подписи вложенных пузырей — только когда родитель крупный на экране (иначе они налезают друг на друга).
      if ((a.minPx && a.r * zoom < a.minPx) || (a.minParentPx && a.pr * zoom < a.minParentPx)) {
        a.el.style.visibility = 'hidden'
        continue
      }
      v.set(a.x, a.y, 0).project(camera)
      const x = (v.x * 0.5 + 0.5) * size.width
      const y = (-v.y * 0.5 + 0.5) * size.height
      if (x < -200 || y < -200 || x > size.width + 200 || y > size.height + 200) {
        a.el.style.visibility = 'hidden'
        continue
      }
      a.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
      a.el.style.visibility = 'visible'
    }
  })
  return null
}

// ───────────────────────── камера ─────────────────────────

function ViewRig({ controls, viewKey, zoomCmd }: { controls: React.RefObject<OrbitControlsImpl | null>; viewKey?: string; zoomCmd?: { n: number; factor: number } }) {
  const { camera, size } = useThree()
  const goal = useRef<{ zoom: number; x: number; y: number } | null>(null)
  const fitZoom = () => Math.min(size.width, size.height) / (ROOT_R * 2 * 1.06)

  useEffect(() => {
    goal.current = { zoom: fitZoom(), x: 0, y: 0 }
  }, [size.width, size.height, viewKey])

  useEffect(() => {
    const c = controls.current
    if (!zoomCmd?.n || !c) return
    const cam = camera as THREE.OrthographicCamera
    const from = goal.current?.zoom ?? cam.zoom
    const z = Math.min(fitZoom() * 80, Math.max(fitZoom() * 0.7, from * zoomCmd.factor))
    goal.current = { zoom: z, x: goal.current?.x ?? c.target.x, y: goal.current?.y ?? c.target.y }
  }, [zoomCmd?.n])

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
    const cam = camera as THREE.OrthographicCamera
    if (c) {
      c.minZoom = fitZoom() * 0.7
      c.maxZoom = fitZoom() * 80
    }
    if (!g || !c) return
    const k = 1 - Math.exp(-dt * 6)
    cam.zoom += (g.zoom - cam.zoom) * k
    c.target.x += (g.x - c.target.x) * k
    c.target.y += (g.y - c.target.y) * k
    cam.position.x = c.target.x
    cam.position.y = c.target.y
    cam.updateProjectionMatrix()
    c.update()
    if (Math.abs(cam.zoom - g.zoom) < 0.01 && Math.abs(c.target.x - g.x) < 0.001 && Math.abs(c.target.y - g.y) < 0.001) goal.current = null
  })
  return null
}

// ───────────────────────── сцена ─────────────────────────

interface Hover {
  node: BubbleNode | null
  person: number | null
}

function pickAt(data: BubbleData, x: number, y: number, zoom: number): Hover {
  let node: BubbleNode | null = null
  for (const n of data.nodes) {
    const dx = x - n.x
    const dy = y - n.y
    if (dx * dx + dy * dy <= n.r * n.r && (!node || n.depth > node.depth)) node = n
  }
  let person: number | null = null
  if (node && node.leaf && node.len) {
    const i0 = data.order[node.start]
    const sizePx = data.sizes[i0] * zoom
    if (sizePx >= 5) {
      let best = Infinity
      for (let k = node.start; k < node.start + node.len; k++) {
        const i = data.order[k]
        const dx = x - data.positions[i * 3]
        const dy = y - data.positions[i * 3 + 1]
        const d = dx * dx + dy * dy
        if (d < best) {
          best = d
          person = i
        }
      }
      const s = data.sizes[i0]
      if (best > s * s * 0.6) person = null
    }
  }
  return { node, person }
}

function Scene({ data, starred, interactive, onBubble, onSelect, setHover, hover, viewKey, zoomCmd }: Props & { setHover: (h: Hover) => void; hover: Hover; anchors: React.RefObject<Anchors> }) {
  const controls = useRef<OrbitControlsImpl | null>(null)
  const { camera } = useThree()
  const last = useRef<string>('')

  const move = (e: ThreeEvent<PointerEvent>) => {
    if (!data || !interactive) return
    const h = pickAt(data, e.point.x, e.point.y, (camera as THREE.OrthographicCamera).zoom)
    const key = `${h.node?.id ?? ''}|${h.person ?? ''}`
    if (key !== last.current) {
      last.current = key
      setHover(h)
      document.body.style.cursor = h.person !== null || h.node?.action ? 'pointer' : ''
    }
  }

  return (
    <>
      <mesh position={[0, 0, -1]} onPointerMove={move} onPointerOut={() => (setHover({ node: null, person: null }), (last.current = ''), (document.body.style.cursor = ''))} onClick={(e) => {
        if (!data || !interactive || e.delta > 6) return
        const h = pickAt(data, e.point.x, e.point.y, (camera as THREE.OrthographicCamera).zoom)
        if (h.person !== null) onSelect?.(h.person)
        else if (h.node?.action) onBubble?.(h.node)
      }}>
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {data && <BubbleLayer data={data} hoverId={hover.node?.action ? hover.node.id : null} />}
      {data && <DotLayer data={data} />}
      {data && starred && <StarredLayer data={data} starred={starred} />}
      <OrbitControls
        ref={controls}
        enableRotate={false}
        enablePan={interactive}
        enableZoom={interactive}
        screenSpacePanning
        zoomToCursor
        mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }}
        enableDamping
        dampingFactor={0.12}
      />
      <ViewRig controls={controls} viewKey={viewKey} zoomCmd={zoomCmd} />
    </>
  )
}

export function Bubbles(props: Props) {
  const { className, data, selected, onBubble, personTip, compact, interactive = true } = props
  const anchors = useRef<Anchors>(new Map())
  const [hover, setHover] = useState<Hover>({ node: null, person: null })
  useEffect(() => setHover({ node: null, person: null }), [data])

  const labelNodes = useMemo(() => (data ? data.nodes.filter((n) => n.depth > 0) : []), [data])
  const radiusOf = useMemo(() => new Map((data?.nodes ?? []).map((n) => [n.id, n.r])), [data])
  const topDepth = useMemo(() => {
    // Самый верхний уровень, где больше одного пузыря, — его подписи видны всегда.
    if (!data) return 1
    const counts = new Map<number, number>()
    for (const n of data.nodes) counts.set(n.depth, (counts.get(n.depth) ?? 0) + 1)
    let d = 1
    while ((counts.get(d) ?? 0) === 1 && counts.has(d + 1)) d++
    return d
  }, [data])
  const selectedPos = data && selected !== null && selected !== undefined && selected < data.n && data.sizes[selected] > 0 ? [data.positions[selected * 3], data.positions[selected * 3 + 1]] : null
  const hp = hover.person
  const personPos = data && hp !== null && hp < data.n ? [data.positions[hp * 3], data.positions[hp * 3 + 1]] : null
  const hn = hover.node

  return (
    <div className={className}>
      <Canvas orthographic camera={{ position: [0, 0, 50], zoom: 20, near: 0.1, far: 200 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
        <Scene {...props} hover={hover} setHover={setHover} anchors={anchors} interactive={interactive} />
        <Projector anchors={anchors} />
      </Canvas>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labelNodes.map((n) => {
          // Цепочку единственных пузырей (после «проваливания») не подписываем — путь виден в хлебных крошках.
          if (n.depth < topDepth) return null
          const clickable = !!n.action && !!onBubble && interactive
          const top = !n.leaf || n.len > 0
          return (
            <Anchor
              key={n.id}
              id={n.id}
              x={n.x}
              y={top ? n.y + n.r * 0.86 : n.y}
              r={n.r}
              minPx={compact ? 46 : 38}
              pr={n.depth > topDepth && n.parent ? (radiusOf.get(n.parent) ?? 0) : 0}
              minParentPx={n.depth > topDepth ? (compact ? 260 : 230) : 0}
              anchors={anchors}
              interactive={clickable}
            >
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onBubble?.(n)}
                className={`flex max-w-[180px] items-center gap-1 rounded-full border px-2 py-0.5 whitespace-nowrap backdrop-blur-sm transition-colors ${
                  n.depth === 1 ? 'text-[12px] font-bold' : 'text-[11px] font-semibold'
                } ${clickable ? 'cursor-pointer border-white/15 bg-black/50 text-white/90 hover:border-white/50' : 'cursor-default border-white/5 bg-black/35 text-white/60'}`}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: n.color }} />
                <span className="truncate">{n.label}</span>
                <span className="font-normal text-white/50 tabular-nums">{formatNumber(n.count)}</span>
              </button>
            </Anchor>
          )
        })}

        {hn && hp === null && hn.depth > 0 && (
          <Anchor id="__hover-node" x={hn.x} y={hn.y - hn.r * 0.2} anchors={anchors}>
            <div className="rounded-xl border border-white/10 bg-panel-solid/92 px-3 py-2 text-xs whitespace-nowrap shadow-xl backdrop-blur">
              <div className="font-semibold text-ink">{hn.label}</div>
              <div className="text-muted tabular-nums">
                {formatNumber(hn.count)} чел. · {Math.round(hn.share * 100)}% {hn.depth > 1 ? 'от группы' : 'аудитории'}
              </div>
              {hn.action && <div className="mt-0.5 text-[11px] text-accent">Нажмите — отфильтровать</div>}
            </div>
          </Anchor>
        )}
        {personPos && personTip && hp !== null && (
          <Anchor id="__hover-person" x={personPos[0]} y={personPos[1]} anchors={anchors}>
            <div className="-translate-y-8 rounded-xl border border-white/10 bg-panel-solid/92 px-3 py-2 text-xs whitespace-nowrap shadow-xl backdrop-blur">{personTip(hp)}</div>
          </Anchor>
        )}
        {selectedPos && (
          <Anchor id="__selected" x={selectedPos[0]} y={selectedPos[1]} anchors={anchors}>
            <div className="relative h-8 w-8">
              <span className="absolute inset-0 animate-ping rounded-full border-2 border-white/70" />
              <span className="absolute inset-1.5 rounded-full border-2 border-white shadow-[0_0_18px_rgba(255,255,255,0.9)]" />
            </div>
          </Anchor>
        )}
      </div>
    </div>
  )
}
