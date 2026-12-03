export function SceneLighting({ isDark }: { isDark: boolean }) {
  return (
    <>
      <ambientLight intensity={isDark ? 0.55 : 0.72} />
      <hemisphereLight
        args={[
          isDark ? '#93c5fd' : '#e0f2fe',
          isDark ? '#0f172a' : '#cbd5e1',
          isDark ? 0.5 : 0.65
        ]}
      />
      <directionalLight
        position={[24, 38, 22]}
        intensity={isDark ? 1.15 : 1.45}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={5}
        shadow-camera-far={90}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={32}
        shadow-camera-bottom={-12}
      />
      <directionalLight
        position={[-18, 16, -16]}
        intensity={isDark ? 0.35 : 0.45}
        color={isDark ? '#60a5fa' : '#bae6fd'}
      />
    </>
  );
}
