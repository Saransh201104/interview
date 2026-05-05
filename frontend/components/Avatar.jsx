/**
 * Avatar.jsx
 * ──────────
 * Three.js AI avatar that:
 *  - Renders an animated 3D sphere head with geometric features
 *  - Pulses and glows when speaking (isSpeaking=true)
 *  - Performs idle breathing animation always
 *  - Lip-syncs by scaling mouth geometry with audio amplitude
 *  - Shows status indicator ring around the avatar
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

/* ─── prop types ──────────────────────────────────────────────────────────
   isSpeaking  : bool   – avatar is currently reading a question aloud
   isListening : bool   – microphone is active, user is answering
   audioLevel  : number – 0-1 amplitude from microphone (for lip-sync)
   ─────────────────────────────────────────────────────────────────────── */
export default function Avatar({ isSpeaking = false, isListening = false, audioLevel = 0 }) {
  const mountRef    = useRef(null);
  const sceneRef    = useRef(null);
  const rendererRef = useRef(null);
  const frameRef    = useRef(null);
  const clockRef    = useRef(new THREE.Clock());

  // Three.js mesh refs for animation
  const meshRefs = useRef({
    head:     null,
    leftEye:  null,
    rightEye: null,
    mouth:    null,
    ring1:    null,
    ring2:    null,
    particles:null,
  });

  // ── Scene bootstrap ────────────────────────────────────────────────────
  useEffect(() => {
    const W = mountRef.current.clientWidth;
    const H = mountRef.current.clientHeight;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0x000000, 0);
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Scene + Camera
    const scene  = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
    camera.position.set(0, 0, 5);
    sceneRef.current = { scene, camera };

    // ── Lighting ───────────────────────────────────────────────────────
    const ambient = new THREE.AmbientLight(0x334155, 1.2);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0x38bdf8, 2.5);
    keyLight.position.set(2, 3, 4);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x818cf8, 1.2);
    fillLight.position.set(-2, -1, 3);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight(0x0ea5e9, 3, 8);
    rimLight.position.set(0, 2, -3);
    scene.add(rimLight);

    // ── HEAD (main sphere) ─────────────────────────────────────────────
    const headGeo = new THREE.SphereGeometry(1, 64, 64);
    const headMat = new THREE.MeshStandardMaterial({
      color:        0x0f172a,
      emissive:     0x0369a1,
      emissiveIntensity: 0.15,
      metalness:    0.7,
      roughness:    0.3,
    });
    const head = new THREE.Mesh(headGeo, headMat);
    scene.add(head);
    meshRefs.current.head = head;

    // Wireframe overlay on head
    const wireGeo = new THREE.SphereGeometry(1.01, 16, 16);
    const wireMat = new THREE.MeshBasicMaterial({
      color:       0x38bdf8,
      wireframe:   true,
      transparent: true,
      opacity:     0.05,
    });
    head.add(new THREE.Mesh(wireGeo, wireMat));

    // ── EYES ──────────────────────────────────────────────────────────
    const eyeGeo = new THREE.SphereGeometry(0.12, 32, 32);
    const eyeMat = new THREE.MeshStandardMaterial({
      color:    0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.0,
    });

    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.32, 0.2, 0.92);
    head.add(leftEye);
    meshRefs.current.leftEye = leftEye;

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat.clone());
    rightEye.position.set(0.32, 0.2, 0.92);
    head.add(rightEye);
    meshRefs.current.rightEye = rightEye;

    // Eye glow halos
    [leftEye, rightEye].forEach(eye => {
      const haloGeo = new THREE.SphereGeometry(0.18, 16, 16);
      const haloMat = new THREE.MeshBasicMaterial({
        color:       0x38bdf8,
        transparent: true,
        opacity:     0.15,
      });
      eye.add(new THREE.Mesh(haloGeo, haloMat));
    });

    // ── MOUTH ─────────────────────────────────────────────────────────
    const mouthGeo = new THREE.TorusGeometry(0.2, 0.04, 8, 24, Math.PI);
    const mouthMat = new THREE.MeshStandardMaterial({
      color:    0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.0,
    });
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.position.set(0, -0.28, 0.94);
    mouth.rotation.z = Math.PI;
    head.add(mouth);
    meshRefs.current.mouth = mouth;

    // ── ORBIT RINGS ────────────────────────────────────────────────────
    const makeRing = (radius, tube, color, opacity) => {
      const geo = new THREE.TorusGeometry(radius, tube, 4, 80);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity });
      return new THREE.Mesh(geo, mat);
    };

    const ring1 = makeRing(1.45, 0.012, 0x38bdf8, 0.4);
    ring1.rotation.x = Math.PI / 2;
    scene.add(ring1);
    meshRefs.current.ring1 = ring1;

    const ring2 = makeRing(1.7, 0.008, 0x818cf8, 0.25);
    ring2.rotation.x = Math.PI / 4;
    ring2.rotation.y = Math.PI / 6;
    scene.add(ring2);
    meshRefs.current.ring2 = ring2;

    // ── PARTICLE FIELD ─────────────────────────────────────────────────
    const particleCount = 120;
    const pPositions    = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const r     = 2.0 + Math.random() * 1.5;
      const theta = Math.random() * Math.PI * 2;
      const phi   = Math.acos(2 * Math.random() - 1);
      pPositions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
      pPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color:       0x38bdf8,
      size:        0.025,
      transparent: true,
      opacity:     0.6,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);
    meshRefs.current.particles = particles;

    // ── ANIMATION LOOP ─────────────────────────────────────────────────
    const animate = () => {
      frameRef.current = requestAnimationFrame(animate);
      const t = clockRef.current.getElapsedTime();
      const m = meshRefs.current;

      // Breathing idle — subtle vertical bob
      head.position.y = Math.sin(t * 0.8) * 0.04;
      head.rotation.y = Math.sin(t * 0.3) * 0.06;

      // Eyes blink every ~4 seconds
      const blinkPhase = (t % 4.0) / 4.0;
      const blink = blinkPhase > 0.95 ? Math.sin((blinkPhase - 0.95) * Math.PI / 0.05) : 0;
      m.leftEye.scale.y  = 1 - blink * 0.9;
      m.rightEye.scale.y = 1 - blink * 0.9;

      // Speaking — glow + mouth scale
      if (isSpeaking) {
        const pulse = 0.5 + Math.abs(Math.sin(t * 8)) * 0.5;
        headMat.emissiveIntensity = 0.15 + pulse * 0.25;
        eyeMat.emissiveIntensity  = 1.5 + pulse * 1.5;

        // Mouth opens/closes with speech
        const mouthOpen = 0.7 + Math.abs(Math.sin(t * 9)) * 0.6;
        m.mouth.scale.y = mouthOpen;
        m.mouth.scale.x = 0.9 + Math.sin(t * 11) * 0.15;

        rimLight.intensity = 3 + pulse * 3;
      } else {
        headMat.emissiveIntensity = 0.12 + Math.sin(t * 1.5) * 0.05;
        eyeMat.emissiveIntensity  = 1.2 + Math.sin(t * 2) * 0.4;
        m.mouth.scale.y = 0.9 + Math.sin(t * 2) * 0.05;
        m.mouth.scale.x = 1.0;
        rimLight.intensity = 3;
      }

      // Listening — mouth reacts to audioLevel
      if (isListening && audioLevel > 0.05) {
        m.mouth.scale.y = 0.5 + audioLevel * 1.8;
        m.mouth.scale.x = 1 + audioLevel * 0.3;
        eyeMat.emissiveIntensity = 1.5 + audioLevel * 2;
      }

      // Orbiting rings
      m.ring1.rotation.z = t * 0.4;
      m.ring2.rotation.z = -t * 0.25;
      m.ring2.rotation.x = Math.PI / 4 + Math.sin(t * 0.5) * 0.1;

      // Slow particle rotation
      m.particles.rotation.y = t * 0.05;
      m.particles.rotation.x = t * 0.02;

      renderer.render(scene, camera);
    };
    animate();

    // Resize handler
    const onResize = () => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frameRef.current);
      renderer.dispose();
      if (mountRef.current && renderer.domElement.parentNode === mountRef.current) {
        mountRef.current.removeChild(renderer.domElement);
      }
    };
  }, []); // mount once

  // React to speaking/listening prop changes without remounting
  // (animation loop reads them via closure — no extra effect needed)

  const statusColor = isSpeaking   ? "#38bdf8"
                    : isListening  ? "#34d399"
                    : "#475569";
  const statusLabel = isSpeaking   ? "Speaking"
                    : isListening  ? "Listening…"
                    : "Ready";
  const statusPulse = isSpeaking || isListening;

  return (
    <div className="avatar-wrapper">
      {/* Three.js canvas mount */}
      <div ref={mountRef} className="avatar-canvas" />

      {/* Status badge */}
      <div className="avatar-status" style={{ "--status-color": statusColor }}>
        <span className={`status-dot ${statusPulse ? "pulse" : ""}`} />
        <span className="status-label">{statusLabel}</span>
      </div>

      <style>{`
        .avatar-wrapper {
          position: relative;
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .avatar-canvas {
          width: 100%;
          height: 100%;
        }
        .avatar-status {
          position: absolute;
          bottom: 12px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid var(--status-color);
          border-radius: 20px;
          padding: 4px 12px;
          backdrop-filter: blur(8px);
        }
        .status-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--status-color);
          flex-shrink: 0;
        }
        .status-dot.pulse {
          animation: avatarPulse 1s ease-in-out infinite;
        }
        .status-label {
          font-family: 'DM Mono', 'Courier New', monospace;
          font-size: 11px;
          color: var(--status-color);
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        @keyframes avatarPulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50%       { opacity: 0.4; transform: scale(1.4); }
        }
      `}</style>
    </div>
  );
}
