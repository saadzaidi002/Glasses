import { useEffect, useRef } from 'react'

/** Builds the glasses model: frame, lenses, and the board, camera and battery on the arms. */
function buildGlasses(THREE) {
  const group = new THREE.Group()
  const frame = new THREE.MeshStandardMaterial({ color: '#17211e', roughness: 0.35, metalness: 0.2 })
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#bcd8e2', transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide,
  })

  const rounded = (w, h, r) => {
    const s = new THREE.Shape()
    s.moveTo(-w / 2 + r, -h / 2)
    s.lineTo(w / 2 - r, -h / 2)
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
    s.lineTo(w / 2, h / 2 - r)
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
    s.lineTo(-w / 2 + r, h / 2)
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
    s.lineTo(-w / 2, -h / 2 + r)
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
    return s
  }

  for (const side of [-1, 1]) {
    const rim = rounded(1.6, 1.1, 0.42)
    rim.holes.push(rounded(1.38, 0.88, 0.32))
    const rimMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(rim, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 16 }),
      frame,
    )
    rimMesh.position.set(side * 0.98, 0, -0.06)
    group.add(rimMesh)

    const lens = new THREE.Mesh(new THREE.ShapeGeometry(rounded(1.38, 0.88, 0.32), 16), glass)
    lens.position.set(side * 0.98, 0, 0)
    group.add(lens)

    // the arm runs from the hinge backwards, then bends down behind the ear
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 2.6), frame)
    arm.position.set(side * 1.8, 0.3, -1.3)
    group.add(arm)
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.11), frame)
    tip.position.set(side * 1.8, 0.1, -2.58)
    tip.rotation.x = -0.35
    group.add(tip)
  }

  const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 12, 24, Math.PI), frame)
  bridge.position.set(0, 0.22, 0)
  group.add(bridge)

  // tiny computer (XIAO ESP32-S3) on the right arm
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.8), new THREE.MeshStandardMaterial({ color: '#155e4c', roughness: 0.6 }))
  board.position.set(1.88, 0.3, -1.0)
  group.add(board)
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.4), new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 0.8, roughness: 0.3 }))
  shield.position.set(1.93, 0.3, -1.05)
  group.add(shield)
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), new THREE.MeshBasicMaterial({ color: '#ffb000' }))
  led.position.set(1.93, 0.4, -0.72)
  group.add(led)

  // camera at the right hinge, looking forward
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.2), new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.4 }))
  camBody.position.set(1.72, 0.48, 0.02)
  group.add(camBody)
  const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 24), new THREE.MeshStandardMaterial({ color: '#0b1320', metalness: 0.9, roughness: 0.1 }))
  camLens.rotation.x = Math.PI / 2
  camLens.position.set(1.72, 0.48, 0.14)
  group.add(camLens)

  // battery on the left arm
  const battery = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.75), new THREE.MeshStandardMaterial({ color: '#e8ece9', roughness: 0.5 }))
  battery.position.set(-1.9, 0.3, -1.1)
  group.add(battery)
  const charge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.55), new THREE.MeshStandardMaterial({ color: '#2e9e5b' }))
  charge.position.set(-1.9, 0.3, -1.05)
  group.add(charge)

  return { group, led }
}

/** A pair of glasses turning slowly in the hero's right column. Scrolling turns it further. */
export default function Glasses3D() {
  const holder = useRef(null)

  useEffect(() => {
    let stop = () => {}
    let cancelled = false
    import('three').then((THREE) => {
      if (cancelled || !holder.current) return
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      let renderer
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      } catch {
        return // no WebGL: the page works without the model
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      holder.current.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
      camera.position.set(0, 1.2, 9)
      camera.lookAt(0, 0, 0)
      scene.add(new THREE.AmbientLight('#ffffff', 1.1))
      const key = new THREE.DirectionalLight('#ffffff', 2.2)
      key.position.set(3, 4, 5)
      scene.add(key)
      const rim = new THREE.DirectionalLight('#e09b12', 1.2)
      rim.position.set(-4, 2, -3)
      scene.add(rim)

      const { group, led } = buildGlasses(THREE)
      group.rotation.x = 0.15
      scene.add(group)

      // Fill the hero's right column and fit the glasses inside it, whichever way they face.
      const size = () => {
        const el = holder.current
        if (!el) return
        const w = el.clientWidth || 1
        const h = el.clientHeight || 1
        renderer.setSize(w, h)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        const viewH = 2 * Math.tan((camera.fov * Math.PI) / 360) * 9
        const viewW = viewH * camera.aspect
        group.scale.setScalar(Math.min(1.05, (viewW * 0.8) / 4.6, (viewH * 0.8) / 2.4))
      }
      size()

      let visible = true
      const io = 'IntersectionObserver' in window
        ? new IntersectionObserver(([e]) => { visible = e.isIntersecting })
        : null
      io?.observe(holder.current)

      let frame = 0
      let turn = 0
      let lastScroll = window.scrollY
      const clock = new THREE.Clock()
      const tick = () => {
        const dt = Math.min(clock.getDelta(), 0.05)
        const scrolled = window.scrollY - lastScroll
        lastScroll = window.scrollY
        turn += dt * 0.45 + scrolled * 0.004
        group.rotation.y = turn
        group.position.y = Math.sin(clock.elapsedTime * 0.8) * 0.12
        led.material.color.set(Math.sin(clock.elapsedTime * 3) > 0 ? '#ffb000' : '#5a4a20')
        if (visible) renderer.render(scene, camera)
        frame = requestAnimationFrame(tick)
      }
      if (still) {
        group.rotation.y = -0.6
        renderer.render(scene, camera)
      } else {
        tick()
      }
      const pause = () => {
        if (still) return
        cancelAnimationFrame(frame)
        if (!document.hidden) { clock.getDelta(); tick() }
      }
      const resized = () => { size(); if (still) renderer.render(scene, camera) }
      const ro = 'ResizeObserver' in window ? new ResizeObserver(resized) : null
      ro?.observe(holder.current)
      window.addEventListener('resize', resized)
      document.addEventListener('visibilitychange', pause)
      stop = () => {
        cancelAnimationFrame(frame)
        window.removeEventListener('resize', resized)
        ro?.disconnect()
        io?.disconnect()
        document.removeEventListener('visibilitychange', pause)
        renderer.dispose()
        renderer.domElement.remove()
      }
    })
    return () => { cancelled = true; stop() }
  }, [])

  return <div ref={holder} className="hero-3d" aria-hidden="true" />
}
