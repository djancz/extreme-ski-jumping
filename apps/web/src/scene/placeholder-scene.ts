import * as THREE from 'three';

/**
 * Placeholder scene for Milestone 1: a stylized ski jumping environment
 * (snow ground, inrun tower, slope) with a slowly orbiting camera.
 * Proves the Three.js pipeline, resize handling and clean teardown work.
 *
 * @returns a dispose function to stop the loop and free GPU resources.
 */
export function createPlaceholderScene(mount: HTMLElement): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.shadowMap.enabled = true;
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbdd7ee);
  scene.fog = new THREE.Fog(0xbdd7ee, 150, 900);

  const camera = new THREE.PerspectiveCamera(55, mount.clientWidth / mount.clientHeight, 0.1, 3000);

  // Lighting: cool sky ambient + warm low sun for long alpine shadows.
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x9fb4c8, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2df, 2.2);
  sun.position.set(-180, 220, 140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -300;
  sun.shadow.camera.right = 300;
  sun.shadow.camera.top = 300;
  sun.shadow.camera.bottom = -300;
  scene.add(sun);

  const snow = new THREE.MeshStandardMaterial({ color: 0xf3f7fb, roughness: 0.9 });
  const structure = new THREE.MeshStandardMaterial({ color: 0x324a5f, roughness: 0.6 });

  // Valley floor.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), snow);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Stylized hill: steep upper slope, flatter landing, outrun.
  const slope = new THREE.Mesh(new THREE.BoxGeometry(60, 4, 320), snow);
  slope.position.set(0, 42, -120);
  slope.rotation.x = Math.PI / 4.2;
  slope.castShadow = true;
  slope.receiveShadow = true;
  scene.add(slope);

  const landing = new THREE.Mesh(new THREE.BoxGeometry(60, 3, 260), snow);
  landing.position.set(0, -6, -340);
  landing.rotation.x = Math.PI / 7.5;
  landing.receiveShadow = true;
  scene.add(landing);

  const outrun = new THREE.Mesh(new THREE.BoxGeometry(60, 2, 140), snow);
  outrun.position.set(0, -38, -500);
  outrun.receiveShadow = true;
  scene.add(outrun);

  // Inrun tower.
  const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 90, 10), structure);
  tower.position.set(0, 95, 55);
  tower.castShadow = true;
  scene.add(tower);

  // Distant "mountains".
  for (let i = 0; i < 9; i++) {
    const h = 120 + ((i * 53) % 160);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(150 + ((i * 37) % 90), h, 6), snow);
    const angle = (i / 9) * Math.PI * 2;
    cone.position.set(Math.cos(angle) * 900, h / 2 - 10, Math.sin(angle) * 900);
    scene.add(cone);
  }

  let raf = 0;
  const start = performance.now();
  const tick = (now: number) => {
    const t = (now - start) / 1000;
    const radius = 260;
    camera.position.set(
      Math.sin(t * 0.12) * radius,
      70 + Math.sin(t * 0.07) * 12,
      Math.cos(t * 0.12) * radius - 220,
    );
    camera.lookAt(0, 10, -230);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  const onResize = () => {
    camera.aspect = mount.clientWidth / mount.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(mount.clientWidth, mount.clientHeight);
  };
  window.addEventListener('resize', onResize);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
    renderer.dispose();
    mount.removeChild(renderer.domElement);
  };
}
