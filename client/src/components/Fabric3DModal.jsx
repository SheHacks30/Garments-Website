import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { Rotate3D, Sparkles } from 'lucide-react';
import { Modal } from './ui';

function Cloth({ image }) {
  const mesh = useRef(null);
  const texture = useTexture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const time = clock.getElapsedTime();
    const positions = mesh.current.geometry.attributes.position;
    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const y = positions.getY(index);
      const wave = Math.sin(x * 1.8 + time * 0.5) * 0.07 + Math.cos(y * 1.25 + time * 0.37) * 0.05;
      positions.setZ(index, wave);
    }
    positions.needsUpdate = true;
    mesh.current.geometry.computeVertexNormals();
  });

  return (
    <mesh ref={mesh} rotation={[-0.12, 0, 0]} castShadow>
      <planeGeometry args={[2.5, 3.1, 56, 56]} />
      <meshPhysicalMaterial
        map={texture}
        side={THREE.DoubleSide}
        roughness={0.72}
        metalness={0.02}
        sheen={0.55}
        sheenColor="#f2e7d4"
        sheenRoughness={0.65}
      />
    </mesh>
  );
}

function Scene({ image }) {
  return (
    <>
      <ambientLight intensity={1.1} />
      <directionalLight position={[2.4, 3.2, 4.5]} intensity={2.1} castShadow />
      <directionalLight position={[-3, -1, 2]} intensity={0.65} color="#e8d3ad" />
      <Cloth image={image} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.66, 0]} receiveShadow>
        <circleGeometry args={[1.9, 64]} />
        <meshBasicMaterial color="#e7ddcb" transparent opacity={0.46} depthWrite={false} />
      </mesh>
      <OrbitControls
        enablePan={false}
        enableZoom
        minDistance={3.2}
        maxDistance={5.2}
        minPolarAngle={Math.PI / 3}
        maxPolarAngle={Math.PI / 1.8}
        autoRotate
        autoRotateSpeed={0.42}
      />
    </>
  );
}

export default function Fabric3DModal({ fabric, image, onClose }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Modal
      open
      onClose={onClose}
      size="modal--wide"
      title="Cloth in three dimensions"
      description={`${fabric.name} · ${fabric.color} · drag to turn the weave`}
      footer={<button type="button" className="btn btn--quiet" onClick={onClose}>Back to the photograph</button>}
    >
      <div className="fabric-3d">
        <div className="fabric-3d__canvas">
          {reduced ? (
            <img src={image} alt={`${fabric.name} cloth`} className="fabric-3d__still" />
          ) : (
            <Suspense fallback={<div className="fabric-3d__loading"><Sparkles size={18} /> Preparing the cloth…</div>}>
              <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.25, 4.4], fov: 42 }} shadows>
                <Scene image={image} />
              </Canvas>
            </Suspense>
          )}
        </div>
        <div className="fabric-3d__note">
          <span className="tag"><Rotate3D size={12} /> {reduced ? 'Static cloth study' : 'Drag to explore · scroll to move closer'}</span>
          <p>The photograph remains the primary visual record. This optional material study is rendered from the same approved cloth image and is disabled in reduced-motion preferences.</p>
        </div>
      </div>
    </Modal>
  );
}
