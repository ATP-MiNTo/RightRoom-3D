/** The basic light rig: soft sky/ground fill plus one key light. */
export function Lights() {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#8a8378', 1.1]} />
      <directionalLight position={[6, 10, 4]} intensity={1.6} />
    </>
  );
}
