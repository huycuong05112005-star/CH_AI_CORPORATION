import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraMode } from '../types/headquarters.types.js';
import { getFloorWorldY } from '../utils/floorConstants.js';

const OVERVIEW_POS = new THREE.Vector3(21, 18, 27);
const OVERVIEW_TARGET = new THREE.Vector3(0, 10.5, 0);

export function CameraController({
  cameraMode,
  selectedFloorNumber,
  zoomStep,
  resetCounter
}: {
  cameraMode: CameraMode;
  selectedFloorNumber: number | null;
  zoomStep: number;
  resetCounter: number;
}) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const desiredPos = useRef(OVERVIEW_POS.clone());
  const desiredTarget = useRef(OVERVIEW_TARGET.clone());
  const isAnimating = useRef(true);

  const floorCenterY = useMemo(
    () => (selectedFloorNumber !== null ? getFloorWorldY(selectedFloorNumber) + 1.1 : 10.5),
    [selectedFloorNumber]
  );

  // Create OrbitControls once and dispose on unmount
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 8;
    controls.maxDistance = 54;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2.06;
    controls.target.copy(OVERVIEW_TARGET);
    camera.position.copy(OVERVIEW_POS);
    controls.update();

    const handleChange = () => {
      // Clamp pan target inside reasonable bounds around headquarters
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -12, 12);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, -4, 28);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -10, 10);
      invalidate();
    };
    const handleStart = () => {
      // Stop scripted lerp immediately if user grabs the camera
      isAnimating.current = false;
    };

    controls.addEventListener('change', handleChange);
    controls.addEventListener('start', handleStart);
    controlsRef.current = controls;
    invalidate();

    return () => {
      controls.removeEventListener('change', handleChange);
      controls.removeEventListener('start', handleStart);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, invalidate]);

  // Update scripted target when mode, floor, zoomStep or reset changes
  useEffect(() => {
    const zoomMultiplier = Math.max(0.55, Math.min(1.55, 1 - zoomStep * 0.1));

    if (cameraMode === 'BUILDING_OVERVIEW' || selectedFloorNumber === null) {
      desiredTarget.current.copy(OVERVIEW_TARGET);
      const offset = OVERVIEW_POS.clone().sub(OVERVIEW_TARGET).multiplyScalar(zoomMultiplier);
      desiredPos.current.copy(OVERVIEW_TARGET).add(offset);
    } else if (cameraMode === 'FLOOR_FOCUS') {
      desiredTarget.current.set(0, floorCenterY, 0);
      desiredPos.current.set(
        13 * zoomMultiplier,
        floorCenterY + 5.2 * zoomMultiplier,
        18 * zoomMultiplier
      );
    } else if (cameraMode === 'DEPARTMENT_FOCUS') {
      desiredTarget.current.set(0, floorCenterY, 0.5);
      desiredPos.current.set(
        7.5 * zoomMultiplier,
        floorCenterY + 3.2 * zoomMultiplier,
        14.5 * zoomMultiplier
      );
    } else {
      // INSPECTOR_FOCUS: slightly shifted right so left-focused building frames alongside inspector
      desiredTarget.current.set(1.5, floorCenterY, 0.5);
      desiredPos.current.set(
        9.5 * zoomMultiplier,
        floorCenterY + 3.8 * zoomMultiplier,
        16 * zoomMultiplier
      );
    }

    isAnimating.current = true;
    invalidate();
  }, [cameraMode, selectedFloorNumber, floorCenterY, zoomStep, resetCounter, invalidate]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (isAnimating.current) {
      const alpha = 1 - Math.exp(-6 * Math.min(delta, 0.05));
      camera.position.lerp(desiredPos.current, alpha);
      controls.target.lerp(desiredTarget.current, alpha);
      controls.update();

      const posDist = camera.position.distanceTo(desiredPos.current);
      const targetDist = controls.target.distanceTo(desiredTarget.current);
      if (posDist < 0.05 && targetDist < 0.05) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
        controls.update();
        isAnimating.current = false;
      } else {
        invalidate();
      }
    } else {
      controls.update();
    }
  });

  return null;
}
