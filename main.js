/* =====================================================================
   NUESTRO UNIVERSO — main.js
   Experiencia 3D romántica construida con Three.js (vanilla ES6).
   Organizado en secciones independientes y comentadas:
     1. Pantalla de carga (canvas 2D)
     2. Intro cinematográfica (typewriter)
     3. Configuración de la escena 3D (Three.js)
     4. Universo: estrellas, nebulosas, sol, planetas
     5. Vuelo de cámara cinematográfico
     6. Interacción: hover / click en sol y planetas
     7. Portal de los recuerdos (protección con fecha + SHA-256)
     8. Modal de la fotografía y mensaje final
     9. Estrella fugaz secreta
    10. Música de fondo
    11. Loop de animación y responsive
   ===================================================================== */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* =====================================================================
   CONFIGURACIÓN
   La fecha secreta nunca se guarda en texto plano: se compara su hash
   SHA-256 contra lo que el usuario escribe. Para cambiarla, genera un
   nuevo hash (por ejemplo con `crypto.subtle.digest` en la consola del
   navegador) a partir del string "DDMMAAAA" y reemplaza el valor aquí.
   Hash de ejemplo actual: corresponde a la fecha 14/02/2024.
   ===================================================================== */
const SECRET_DATE_HASH = 'a1140510c180bd7ba67c36c5dd4cf3452fd2b0105f0abcdcc5ce45748ba0385c';
/* =====================================================================
   MOTOR DE AUDIO SINTETIZADO (Web Audio API)
   No usamos archivos de sonido externos: tanto los efectos de interfaz
   (clics, campanas, whoosh) como los ambientes de cada planeta (viento,
   pájaros, reloj, campanas, agua, piano...) se sintetizan en tiempo real.
   Esto mantiene el proyecto autocontenido y ligero.
   ===================================================================== */
let audioCtx = null;
let masterGain = null;

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.6; // volumen general de efectos/ambientes, discreto
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// Tono simple con envolvente suave, base de todos los efectos de interfaz.
function playTone(freq, duration = 0.15, type = 'sine', peak = 0.05, delay = 0) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(masterGain);
    const t0 = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  } catch (e) { /* Web Audio no disponible: la experiencia sigue en silencio */ }
}

function playClickSound() { playTone(560, 0.1, 'sine', 0.035); }
function playChimeSound() {
  playTone(880, 0.5, 'sine', 0.045);
  playTone(1318, 0.6, 'sine', 0.03, 0.06);
}
function playWhooshSound() {
  try {
    const ctx = getAudioCtx();
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 1.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(200, ctx.currentTime);
    filter.frequency.linearRampToValueAtTime(1800, ctx.currentTime + 1.1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    noise.start();
    noise.stop(ctx.currentTime + 1.3);
  } catch (e) { /* silencioso si el navegador no lo permite */ }
}

function createNoiseBuffer(ctx, seconds = 3) {
  const bufferSize = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/* --- Ambientes continuos por planeta: cada uno expone start()/stop() --- */
let currentAmbient = null;

function stopCurrentAmbient() {
  if (currentAmbient) {
    currentAmbient.stop();
    currentAmbient = null;
  }
}

function startAmbientFor(identity) {
  stopCurrentAmbient();
  const ctx = getAudioCtx();
  const builders = {
    crystal: buildWindBirdsAmbient,   // Tu sonrisa: viento + pájaros
    time: buildClockSandAmbient,      // Nuestro tiempo: reloj + arena
    magic: buildBellsDustAmbient,     // Magia: campanas + polvo mágico
    peace: buildWaterWindAmbient,     // Mi paz: agua + viento
    destiny: buildSpaceAmbient,       // Destino: ambiente espacial
    forever: buildPianoAmbient,       // Siempre: piano muy suave
  };
  const builder = builders[identity];
  if (!builder) return;
  currentAmbient = builder(ctx);
}

function buildFilteredNoiseLoop(ctx, { freq = 500, type = 'lowpass', gainValue = 0.05, seconds = 4 } = {}) {
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, seconds);
  noise.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(gainValue, ctx.currentTime + 1.2);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  noise.start();
  return { noise, filter, gain };
}

// Tu sonrisa: viento suave + pájaros ocasionales
function buildWindBirdsAmbient(ctx) {
  const wind = buildFilteredNoiseLoop(ctx, { freq: 420, gainValue: 0.045, seconds: 4 });
  const birdInterval = setInterval(() => {
    if (Math.random() > 0.45) {
      const base = 1400 + Math.random() * 900;
      playTone(base, 0.18, 'sine', 0.03);
      setTimeout(() => playTone(base * 1.15, 0.14, 'sine', 0.02), 120);
    }
  }, 1400);
  return {
    stop() {
      clearInterval(birdInterval);
      fadeOutAndStop(ctx, wind.gain, [wind.noise]);
    },
  };
}

// Nuestro tiempo: tic-tac de reloj + siseo de arena
function buildClockSandAmbient(ctx) {
  const sand = buildFilteredNoiseLoop(ctx, { freq: 2200, type: 'highpass', gainValue: 0.02, seconds: 3 });
  const tickInterval = setInterval(() => {
    playTone(1000, 0.05, 'square', 0.02);
  }, 1000);
  return {
    stop() {
      clearInterval(tickInterval);
      fadeOutAndStop(ctx, sand.gain, [sand.noise]);
    },
  };
}

// Magia: campanas suaves + destellos agudos (polvo mágico)
function buildBellsDustAmbient(ctx) {
  const bellInterval = setInterval(() => {
    const notes = [880, 987.77, 1174.66, 1318.51];
    const note = notes[Math.floor(Math.random() * notes.length)];
    playTone(note, 1.4, 'sine', 0.03);
  }, 2600);
  const dustInterval = setInterval(() => {
    if (Math.random() > 0.5) playTone(2000 + Math.random() * 1400, 0.12, 'sine', 0.012);
  }, 500);
  return {
    stop() {
      clearInterval(bellInterval);
      clearInterval(dustInterval);
    },
  };
}

// Mi paz: agua + viento muy suave
function buildWaterWindAmbient(ctx) {
  const water = buildFilteredNoiseLoop(ctx, { freq: 900, type: 'bandpass', gainValue: 0.04, seconds: 4 });
  const wind = buildFilteredNoiseLoop(ctx, { freq: 350, type: 'lowpass', gainValue: 0.025, seconds: 5 });
  return {
    stop() {
      fadeOutAndStop(ctx, water.gain, [water.noise]);
      fadeOutAndStop(ctx, wind.gain, [wind.noise]);
    },
  };
}

// Destino: drone espacial grave con brillo lento (LFO)
function buildSpaceAmbient(ctx) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = 70;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.08;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 10;
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 2);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start();
  lfo.start();
  const shimmerInterval = setInterval(() => {
    playTone(1800 + Math.random() * 600, 1.2, 'sine', 0.012);
  }, 3000);
  return {
    stop() {
      clearInterval(shimmerInterval);
      fadeOutAndStop(ctx, gain, [osc, lfo]);
    },
  };
}

// Siempre: piano muy suave, arpegio lento
function buildPianoAmbient(ctx) {
  const scale = [523.25, 587.33, 659.25, 783.99, 880]; // C D E G A (pentatónica)
  let step = 0;
  const noteInterval = setInterval(() => {
    const note = scale[step % scale.length];
    playTone(note, 1.6, 'sine', 0.025);
    step++;
  }, 1800);
  return {
    stop() {
      clearInterval(noteInterval);
    },
  };
}

function fadeOutAndStop(ctx, gainNode, sources, time = 0.8) {
  try {
    gainNode.gain.cancelScheduledValues(ctx.currentTime);
    gainNode.gain.setValueAtTime(gainNode.gain.value, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + time);
    sources.forEach((s) => setTimeout(() => { try { s.stop(); } catch (e) {} }, time * 1000 + 50));
  } catch (e) { /* nodo ya detenido */ }
}

/* =====================================================================
   MEMORIA DE VISITAS (LocalStorage)
   El universo "recuerda" cuántas veces Evelyn ha entrado, y saluda
   distinto cada vez.
   ===================================================================== */
const FIRST_VISIT_MESSAGES = [
  'Bienvenida a este pequeño universo.',
  'Qué bonito volver a verte, Evelyn.',
  'Sabía que regresarías.',
];
const RETURNING_VISIT_MESSAGES = [
  'El universo te ha estado esperando.',
  'Cada visita tuya lo hace un poco más brillante.',
  'Aquí sigue todo, esperándote.',
  'Otra vez tú... y otra vez, me alegra.',
  'Este lugar existe un poco más cuando vuelves.',
];

function applyVisitGreeting() {
  try {
    const key = 'nuestroUniverso_visitCount';
    const count = parseInt(localStorage.getItem(key) || '0', 10) + 1;
    localStorage.setItem(key, String(count));
    const greeting = count <= FIRST_VISIT_MESSAGES.length
      ? FIRST_VISIT_MESSAGES[count - 1]
      : RETURNING_VISIT_MESSAGES[(count - FIRST_VISIT_MESSAGES.length - 1) % RETURNING_VISIT_MESSAGES.length];
    const el = document.getElementById('visit-greeting');
    if (el) el.textContent = greeting;
  } catch (e) { /* LocalStorage no disponible (modo privado, etc.) */ }
}

/* =====================================================================
   1. PANTALLA DE CARGA
   ===================================================================== */
function initLoadingScreen() {
  const canvas = document.getElementById('loading-canvas');
  const ctx = canvas.getContext('2d');
  let width, height;

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  // Miles de estrellas de fondo, moviéndose muy lentamente
  const stars = Array.from({ length: 1400 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() * 1.4 + 0.2,
    speed: Math.random() * 0.05 + 0.01,
    alpha: Math.random() * 0.6 + 0.3,
  }));

  // Galaxia espiral simple en el centro
  const galaxyArms = 3;
  const galaxyParticles = Array.from({ length: 700 }, (_, i) => {
    const arm = i % galaxyArms;
    const t = Math.random();
    return {
      angle: (arm / galaxyArms) * Math.PI * 2 + t * 4,
      radius: t * 140,
      speed: 0.0025 + Math.random() * 0.0015,
      size: Math.random() * 1.6 + 0.4,
    };
  });

  let rafId;
  function draw() {
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, width, height);

    // estrellas de fondo
    stars.forEach((s) => {
      s.y += s.speed;
      if (s.y > height) s.y = 0;
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = '#f4f2ec';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // galaxia girando en el centro
    const cx = width / 2;
    const cy = height / 2;
    ctx.globalAlpha = 1;
    galaxyParticles.forEach((p) => {
      p.angle += p.speed;
      const x = cx + Math.cos(p.angle) * p.radius;
      const y = cy + Math.sin(p.angle) * p.radius * 0.5;
      const dist = p.radius / 140;
      const grad = dist < 0.3 ? '#d9b26a' : dist < 0.7 ? '#9b6fd1' : '#5b7bd6';
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.85 - dist * 0.4;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });

    // núcleo brillante
    const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 40);
    coreGlow.addColorStop(0, 'rgba(217,178,106,0.9)');
    coreGlow.addColorStop(1, 'rgba(217,178,106,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();

    rafId = requestAnimationFrame(draw);
  }
  draw();

  // Barra de progreso simulada
  const progressFill = document.getElementById('progress-fill');
  let progress = 0;
  const progressInterval = setInterval(() => {
    progress += Math.random() * 12 + 4;
    if (progress >= 100) {
      progress = 100;
      clearInterval(progressInterval);
      setTimeout(() => {
        const loadingScreen = document.getElementById('loading-screen');
        loadingScreen.style.opacity = '0';
        setTimeout(() => {
          cancelAnimationFrame(rafId);
          loadingScreen.classList.add('hidden');
          showIntro();
        }, 1600);
      }, 500);
    }
    progressFill.style.width = progress + '%';
  }, 260);
}

/* =====================================================================
   2. INTRO CINEMATOGRÁFICA (efecto máquina de escribir)
   ===================================================================== */
function typeLine(el, text, speed = 45) {
  return new Promise((resolve) => {
    let i = 0;
    el.textContent = '';
    el.style.borderRightColor = 'rgba(244,242,236,0.6)';
    const interval = setInterval(() => {
      el.textContent += text.charAt(i);
      i++;
      if (i >= text.length) {
        clearInterval(interval);
        setTimeout(() => {
          el.style.borderRightColor = 'transparent';
          resolve();
        }, 400);
      }
    }, speed);
  });
}

async function showIntro() {
  const introScreen = document.getElementById('intro-screen');
  introScreen.classList.remove('hidden');

  const line1 = document.getElementById('intro-line-1');
  const line2 = document.getElementById('intro-line-2');
  const nameEl = document.getElementById('intro-name');
  const enterBtn = document.getElementById('enter-universe-btn');

  await typeLine(line1, 'Hay personas que pasan por nuestra vida...');
  await wait(900);
  await typeLine(line2, '...y otras que la cambian para siempre.');
  await wait(900);

  nameEl.style.animationPlayState = 'running';
  await wait(2400);

  enterBtn.classList.remove('hidden');

  enterBtn.addEventListener('click', () => {
    playClickSound();
    introScreen.style.opacity = '0';
    setTimeout(() => {
      introScreen.classList.add('hidden');
      startUniverse();
    }, 1400);
  }, { once: true });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* =====================================================================
   3. CONFIGURACIÓN DE LA ESCENA 3D
   ===================================================================== */
let scene, camera, renderer, controls, composer, bokehPass, bloomPass;
let sceneRenderPaused = false; // se activa mientras la escena cinematográfica de un planeta está abierta
let sunGroup, sunMesh, sunGlow, sunParticles, sunCoronaLayers;
let planetGroups = [];
let starfield;
let raycaster, mouse;
let clock;
let cameraFlightT = 0;
let flyingToSun = false;
let sunFocused = false;
let selectedPlanet = null;
let dimFactor = { value: 1 }; // controla el "apagado" del universo al enfocar el sol/planeta

const INTERACTIVE_OBJECTS = [];

function initScene() {
  const canvas = document.getElementById('scene-canvas');

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05060f, 0.0026);

  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 2000);
  // La cámara inicia muy lejos, para el vuelo cinematográfico de entrada
  camera.position.set(0, 40, 260);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.15; // extremadamente lento
  controls.minDistance = 6;
  controls.maxDistance = 90;
  controls.enablePan = false;
  controls.target.set(0, 0, 0);
  controls.enabled = false; // se activa cuando termina el vuelo cinematográfico

  clock = new THREE.Clock();
  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2(-999, -999);

  // Postprocesado: bloom suave para dar brillo cinematográfico
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.85, // strength
    0.6,  // radius
    0.15  // threshold
  );
  bloomPass.userData = bloomPass.userData || {};
  bloomPass.userData.baseStrength = 0.85;
  composer.addPass(bloomPass);

  // Desenfoque de profundidad de campo: se activa al enfocar el sol o un planeta,
  // para que el resto del universo se vea desenfocado cinematográficamente.
  bokehPass = new BokehPass(scene, camera, {
    focus: 10,
    aperture: 0.00035,
    maxblur: 0.007,
  });
  bokehPass.enabled = false;
  composer.addPass(bokehPass);

  // Motion blur muy sutil (rastro de fotogramas anteriores). El damp cercano
  // a 1 conserva casi todo el frame actual: apenas se nota, pero suaviza
  // los movimientos de cámara.
  const afterimagePass = new AfterimagePass(0.86);
  composer.addPass(afterimagePass);

  // Entorno HDRI procedural (sin archivos externos): da reflejos suaves y
  // realistas a los materiales físicos de los planetas (PMREM + RoomEnvironment).
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  pmremGenerator.dispose();

  createLights();
  createStarfield();
  createNebulae();
  createSun();
  createPlanets();

  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('click', onPointerClick);
  renderer.domElement.addEventListener('touchend', onTouchTap, { passive: true });

  animate();
}

let ambientLight, sunLight;

function createLights() {
  ambientLight = new THREE.AmbientLight(0x2a3560, 0.6);
  scene.add(ambientLight);
  sunLight = new THREE.PointLight(0xffd89a, 3.2, 200, 2);
  sunLight.position.set(0, 0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 60;
  sunLight.shadow.bias = -0.002;
  scene.add(sunLight);
}

/* =====================================================================
   4. UNIVERSO: ESTRELLAS, NEBULOSAS, SOL, PLANETAS
   ===================================================================== */
function createStarfield() {
  const starCount = 6000;
  const positions = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const twinklePhase = new Float32Array(starCount);
  const twinkleSpeed = new Float32Array(starCount);

  for (let i = 0; i < starCount; i++) {
    const radius = 120 + Math.random() * 500;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloatSpread(2));
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = radius * Math.cos(phi);
    // Tamaños variados: la mayoría diminutas, algunas notablemente más grandes
    sizes[i] = Math.random() < 0.08 ? THREE.MathUtils.randFloat(2.2, 3.6) : THREE.MathUtils.randFloat(0.6, 1.6);
    twinklePhase[i] = Math.random() * Math.PI * 2;
    twinkleSpeed[i] = THREE.MathUtils.randFloat(0.6, 2.2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(twinklePhase, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(twinkleSpeed, 1));

  // Shader propio (en vez de PointsMaterial) para poder variar tamaño y
  // opacidad de cada estrella de forma individual: así el campo de estrellas
  // "titila" de verdad en vez de parpadear todo junto.
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vTwinkle;
      void main() {
        vTwinkle = 0.55 + 0.45 * sin(uTime * aSpeed + aPhase);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (300.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        float alpha = smoothstep(0.5, 0.0, d) * vTwinkle * uOpacity;
        gl_FragColor = vec4(0.96, 0.95, 0.93, alpha);
      }
    `,
  });

  starfield = new THREE.Points(geometry, material);
  scene.add(starfield);
}

function makeGlowTexture(colorHex) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, colorHex);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

let nebulaGroup, spaceDust;

function createNebulae() {
  // Nebulosas azules y violetas: sprites grandes semitransparentes, agrupadas
  // para poder moverlas juntas (parallax + respiración) desde animate().
  nebulaGroup = new THREE.Group();
  const nebulaConfigs = [
    { color: 'rgba(80,110,220,0.35)', pos: [-90, 30, -160], scale: 220 },
    { color: 'rgba(60,90,200,0.28)', pos: [120, -40, -220], scale: 260 },
    { color: 'rgba(140,90,210,0.32)', pos: [-140, -60, -140], scale: 240 },
    { color: 'rgba(160,100,220,0.26)', pos: [80, 70, -260], scale: 280 },
  ];

  nebulaConfigs.forEach((cfg, i) => {
    const texture = makeGlowTexture(cfg.color);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(...cfg.pos);
    sprite.scale.set(cfg.scale, cfg.scale, 1);
    sprite.userData.baseScale = cfg.scale;
    sprite.userData.breathePhase = i * 1.7;
    sprite.userData.breatheSpeed = 0.08 + i * 0.02;
    nebulaGroup.add(sprite);
  });
  scene.add(nebulaGroup);

  // Polvo espacial animado: puntos pequeños flotando cerca del centro, con
  // una deriva de rotación muy lenta para que nunca se sienta estático.
  const dustCount = 800;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const radius = 15 + Math.random() * 60;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 20;
    dustPositions[i * 3] = Math.cos(theta) * radius;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = Math.sin(theta) * radius;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xd9b26a,
    size: 0.35,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  spaceDust = new THREE.Points(dustGeo, dustMat);
  spaceDust.name = 'spaceDust';
  scene.add(spaceDust);
}

function createSun() {
  sunGroup = new THREE.Group();

  const geometry = new THREE.SphereGeometry(3.4, 48, 48);
  const material = new THREE.MeshStandardMaterial({
    color: 0xd9b26a,
    emissive: 0xd9822c,
    emissiveIntensity: 1.4,
    roughness: 0.35,
    metalness: 0.1,
  });
  sunMesh = new THREE.Mesh(geometry, material);
  sunMesh.userData = { type: 'sun', baseScale: 1, hoverT: 0, isHovered: false };
  sunGroup.add(sunMesh);
  INTERACTIVE_OBJECTS.push(sunMesh);

  // Resplandor (sprite) detrás del sol
  const glowTexture = makeGlowTexture('rgba(255,214,150,0.9)');
  sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, transparent: true, depthWrite: false }));
  sunGlow.scale.set(16, 16, 1);
  sunGroup.add(sunGlow);

  // Corona solar: dos capas superpuestas que rotan a distinta velocidad,
  // dando la sensación de una corona viva en vez de un halo estático.
  const coronaTexture = makeGlowTexture('rgba(255,190,120,0.55)');
  sunCoronaLayers = [0, 1].map((i) => {
    const layer = new THREE.Sprite(new THREE.SpriteMaterial({
      map: coronaTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.35 - i * 0.1,
      blending: THREE.AdditiveBlending,
    }));
    const scale = 9 + i * 3;
    layer.scale.set(scale, scale, 1);
    layer.userData.baseScale = scale;
    layer.userData.spinSpeed = i === 0 ? 0.05 : -0.03;
    sunGroup.add(layer);
    return layer;
  });

  // Partículas girando alrededor del sol (ondas de energía)
  const ringCount = 260;
  const ringPositions = new Float32Array(ringCount * 3);
  for (let i = 0; i < ringCount; i++) {
    const radius = 4.4 + Math.random() * 1.6;
    const angle = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 1.2;
    ringPositions[i * 3] = Math.cos(angle) * radius;
    ringPositions[i * 3 + 1] = y;
    ringPositions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3));
  const ringMat = new THREE.PointsMaterial({ color: 0xffe0a8, size: 0.25, transparent: true, opacity: 0.85, depthWrite: false });
  sunParticles = new THREE.Points(ringGeo, ringMat);
  sunGroup.add(sunParticles);

  scene.add(sunGroup);
}

// Ondas de energía expansivas: un anillo que crece y se desvanece, como un
// pulso solar. Se lanza periódicamente desde el loop de animación.
const sunEnergyWaves = [];
let sunNextWaveAt = 2;
function spawnSunEnergyWave() {
  const ringGeo = new THREE.RingGeometry(3.6, 3.9, 48);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const wave = new THREE.Mesh(ringGeo, ringMat);
  wave.rotation.x = Math.PI / 2;
  wave.userData.age = 0;
  sunGroup.add(wave);
  sunEnergyWaves.push(wave);
}

/* ---------------------------------------------------------------------
   TEXTURAS PROCEDURALES DE PLANETAS
   No usamos archivos de imagen externos: cada superficie, cada mapa de
   relieve (bump) y cada halo se generan con canvas 2D en tiempo de
   carga. Esto mantiene el proyecto autocontenido y nos permite darle a
   cada planeta una identidad visual única sin depender de assets.
   --------------------------------------------------------------------- */

// Ruido simple en escala de grises, reutilizado como base de relieve (bump)
// para todos los planetas, con distinta escala/densidad según el mundo.
function generateBumpTexture({ size = 512, blobCount = 260, minR = 4, maxR = 22, base = '#808080' } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < blobCount; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = minR + Math.random() * (maxR - minR);
    const light = Math.random() > 0.5;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, light ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Planeta 1 — "Tu sonrisa": superficie cristalina con grietas luminosas.
function generateCrystalTexture(baseColor, glowColor) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, baseColor.light);
  grad.addColorStop(1, baseColor.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Facetas cristalinas suaves (polígonos translúcidos)
  for (let i = 0; i < 40; i++) {
    const cx = Math.random() * size;
    const cy = Math.random() * size;
    const r = 20 + Math.random() * 40;
    ctx.beginPath();
    const sides = 5 + Math.floor(Math.random() * 3);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      s === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.05})`;
    ctx.fill();
  }

  // Grietas luminosas: líneas quebradas brillantes
  for (let i = 0; i < 10; i++) {
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 1.2;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 8;
    const segments = 5 + Math.floor(Math.random() * 4);
    for (let s = 0; s < segments; s++) {
      x += (Math.random() - 0.5) * 70;
      y += (Math.random() - 0.5) * 70;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  return new THREE.CanvasTexture(c);
}

// Planeta 4 — "Mi paz": nubes suaves sobre atmósfera azul profunda.
function generateCloudsTexture(baseColor) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, baseColor.light);
  grad.addColorStop(1, baseColor.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 24; i++) {
    const cx = Math.random() * size;
    const cy = Math.random() * size;
    const rw = 40 + Math.random() * 90;
    const rh = rw * (0.25 + Math.random() * 0.2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.random() * Math.PI);
    const cloudGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rw);
    cloudGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
    cloudGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cloudGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return new THREE.CanvasTexture(c);
}

// Planeta 3 — "Magia": brillo interno con pequeñas motas encantadas.
function generateMagicTexture(baseColor, glowColor) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 1.3);
  grad.addColorStop(0, baseColor.light);
  grad.addColorStop(1, baseColor.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 120; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 1.6 + 0.3;
    ctx.fillStyle = glowColor;
    ctx.globalAlpha = Math.random() * 0.6 + 0.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return new THREE.CanvasTexture(c);
}

// Planeta 5 — "Destino": degradado dorado-violeta con líneas de energía.
function generateDestinyTexture(colorA, colorB, glowColor) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, colorA);
  grad.addColorStop(1, colorB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.35;
    const y = (i / 6) * size + Math.random() * 20;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.3, y - 40, size * 0.7, y + 40, size, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  return new THREE.CanvasTexture(c);
}

// Planeta 6 — "Siempre": azul profundo con estrellas doradas atrapadas.
function generateHeavenlyTexture(baseColor, glowColor) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 1.2);
  grad.addColorStop(0, baseColor.light);
  grad.addColorStop(1, baseColor.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 90; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 1.2 + 0.3;
    ctx.fillStyle = Math.random() > 0.5 ? glowColor : '#ffffff';
    ctx.globalAlpha = Math.random() * 0.7 + 0.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return new THREE.CanvasTexture(c);
}

/* ---------------------------------------------------------------------
   DATOS DE LOS PLANETAS
   Paleta general: azul profundo, azul celeste, violeta, dorado, blanco.
   Sin colores neón. Cada planeta define su propia identidad visual.
   --------------------------------------------------------------------- */
const PLANETS_DATA = [
  {
    name: 'Tu sonrisa',
    identity: 'crystal',
    color: 0x8ec9ff,
    haloColor: 'rgba(180,220,255,0.85)',
    accentColor: '#ffffff',
    radius: 0.95,
    distance: 9,
    speed: 0.14,
    roughness: 0.25,
    metalness: 0.1,
    emissiveIntensity: 0.5,
    lines: [
      'Evelyn...',
      'Hay sonrisas bonitas...',
      'y luego está la tuya.',
      'Tiene esa forma tan especial de hacer que un día cualquiera se sienta diferente.',
      'A veces basta con recordarla para que también aparezca una sonrisa en mi rostro.',
      'Gracias por tener esa luz tan tuya.',
    ],
  },
  {
    name: 'Nuestro tiempo',
    identity: 'time',
    color: 0x6a4b9e,
    haloColor: 'rgba(155,111,209,0.75)',
    accentColor: '#d9b26a',
    radius: 1.1,
    distance: 13.5,
    speed: 0.11,
    rings: true,
    roughness: 0.45,
    metalness: 0.2,
    emissiveIntensity: 0.25,
    lines: [
      'Evelyn...',
      'Siempre dicen que el tiempo pasa igual para todos.',
      'Pero cuando comparto un momento contigo...',
      'parece olvidarse de avanzar.',
      'Y cuando termina...',
      'siempre siento que me hubiera gustado quedarme un ratito más.',
    ],
  },
  {
    name: 'Magia',
    identity: 'magic',
    color: 0xd9b26a,
    haloColor: 'rgba(217,178,106,0.8)',
    accentColor: '#f0d9a3',
    radius: 0.8,
    distance: 18,
    speed: 0.09,
    sparkles: true,
    nebula: true,
    roughness: 0.3,
    metalness: 0.1,
    emissiveIntensity: 0.6,
    lines: [
      'Evelyn...',
      'Nunca creí demasiado en la magia.',
      'Hasta que apareciste.',
      'Porque desde entonces...',
      'los momentos simples se volvieron recuerdos inolvidables.',
    ],
  },
  {
    name: 'Mi paz',
    identity: 'peace',
    color: 0x1c3d78,
    haloColor: 'rgba(70,110,190,0.6)',
    accentColor: '#c9d6ff',
    radius: 1.05,
    distance: 22.5,
    speed: 0.07,
    atmosphere: true,
    roughness: 0.5,
    metalness: 0.05,
    emissiveIntensity: 0.2,
    lines: [
      'Evelyn...',
      'Hay lugares que transmiten tranquilidad.',
      'Pero descubrí que también existen personas capaces de hacerlo.',
      'Contigo...',
      'todo parece un poco más sencillo.',
    ],
  },
  {
    name: 'Destino',
    identity: 'destiny',
    color: 0xc9a86a,
    haloColor: 'rgba(217,178,106,0.7)',
    accentColor: '#9b6fd1',
    radius: 0.95,
    distance: 27,
    speed: 0.06,
    moons: 2,
    energyLines: true,
    roughness: 0.35,
    metalness: 0.25,
    emissiveIntensity: 0.35,
    lines: [
      'Evelyn...',
      'Entre millones de caminos...',
      'nuestras historias terminaron cruzándose.',
      'Y si pudiera elegir otra vez...',
      'volvería a recorrer exactamente el mismo camino para encontrarte.',
    ],
  },
  {
    name: 'Siempre',
    identity: 'forever',
    color: 0x14224a,
    haloColor: 'rgba(217,178,106,0.85)',
    accentColor: '#d9b26a',
    radius: 0.75,
    distance: 31.5,
    speed: 0.05,
    heart: true,
    roughness: 0.3,
    metalness: 0.3,
    emissiveIntensity: 0.3,
    lines: [
      'Evelyn...',
      'No sé qué traerá el mañana.',
      'Pero sí sé que conocerte ha sido uno de los regalos más bonitos que me ha dado la vida.',
      'Gracias por existir.',
    ],
  },
];

function createPlanets() {
  PLANETS_DATA.forEach((data) => {
    const orbitGroup = new THREE.Group();
    orbitGroup.userData.speed = data.speed;
    orbitGroup.rotation.y = Math.random() * Math.PI * 2;

    // --- Textura y material físico único según la identidad del planeta ---
    const baseColorObj = new THREE.Color(data.color);
    const lightColor = baseColorObj.clone().lerp(new THREE.Color(0xffffff), 0.35).getStyle();
    const darkColor = baseColorObj.clone().lerp(new THREE.Color(0x000000), 0.45).getStyle();
    let map;

    switch (data.identity) {
      case 'crystal':
        map = generateCrystalTexture({ light: lightColor, dark: darkColor }, '#ffffff');
        break;
      case 'magic':
        map = generateMagicTexture({ light: lightColor, dark: darkColor }, data.accentColor);
        break;
      case 'peace':
        map = generateCloudsTexture({ light: lightColor, dark: darkColor });
        break;
      case 'destiny':
        map = generateDestinyTexture(lightColor, '#6a4b9e', data.accentColor);
        break;
      case 'forever':
        map = generateHeavenlyTexture({ light: lightColor, dark: darkColor }, data.accentColor);
        break;
      default:
        map = generateMagicTexture({ light: lightColor, dark: darkColor }, data.accentColor);
    }

    const bumpMap = generateBumpTexture({
      blobCount: data.identity === 'crystal' ? 90 : 220,
      minR: data.identity === 'crystal' ? 10 : 4,
      maxR: data.identity === 'crystal' ? 30 : 18,
    });

    const geometry = new THREE.SphereGeometry(data.radius, 64, 64);
    const material = new THREE.MeshPhysicalMaterial({
      map,
      bumpMap,
      bumpScale: data.identity === 'crystal' ? 0.02 : 0.01,
      roughness: data.roughness,
      metalness: data.metalness,
      clearcoat: data.identity === 'crystal' ? 0.6 : 0.15,
      clearcoatRoughness: 0.3,
      emissive: baseColorObj.clone().multiplyScalar(0.4),
      emissiveMap: map,
      emissiveIntensity: data.emissiveIntensity,
      envMapIntensity: 0.6,
    });

    const planetMesh = new THREE.Mesh(geometry, material);
    planetMesh.position.set(data.distance, 0, 0);
    planetMesh.castShadow = true;
    planetMesh.receiveShadow = true;
    planetMesh.userData = {
      type: 'planet',
      data,
      baseScale: 1,
      hoverT: 0,          // progreso de la transición de hover (0 → 1), dura ~0.5s
      isHovered: false,
      floatPhase: Math.random() * Math.PI * 2,
      floatSpeed: 0.4 + Math.random() * 0.3,
      floatAmplitude: 0.12 + Math.random() * 0.08,
      baseY: 0,
      nextSparkleAt: Math.random() * 4,
    };
    orbitGroup.add(planetMesh);
    INTERACTIVE_OBJECTS.push(planetMesh);

    // Halo de luz propio, con color acorde a la identidad del planeta
    const haloTexture = makeGlowTexture(data.haloColor);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }));
    const haloScale = data.radius * 6;
    halo.scale.set(haloScale, haloScale, 1);
    halo.userData.baseScale = haloScale;
    planetMesh.add(halo);
    planetMesh.userData.halo = halo;

    // Partículas orbitando de forma continua (identidad propia por planeta)
    const orbitParticles = createOrbitingParticles(data);
    planetMesh.add(orbitParticles);
    planetMesh.userData.orbitParticles = orbitParticles;

    // --- Detalles específicos por planeta ---

    // Planeta 2 "Nuestro tiempo": anillos elegantes con pequeñas estrellas atrapadas
    if (data.rings) {
      const ringGeo = new THREE.RingGeometry(data.radius * 1.6, data.radius * 2.4, 64);
      const ringMat = new THREE.MeshPhysicalMaterial({
        color: data.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
        roughness: 0.4,
        metalness: 0.3,
        emissive: new THREE.Color(data.color).multiplyScalar(0.2),
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2.4;
      planetMesh.add(ring);

      // Estrellas diminutas atrapadas dentro del anillo
      const trappedCount = 60;
      const trappedPos = new Float32Array(trappedCount * 3);
      for (let i = 0; i < trappedCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = data.radius * (1.6 + Math.random() * 0.8);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const v = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2.4);
        trappedPos[i * 3] = v.x;
        trappedPos[i * 3 + 1] = v.y;
        trappedPos[i * 3 + 2] = v.z;
      }
      const trappedGeo = new THREE.BufferGeometry();
      trappedGeo.setAttribute('position', new THREE.BufferAttribute(trappedPos, 3));
      const trappedMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, transparent: true, opacity: 0.9, depthWrite: false });
      const trappedStars = new THREE.Points(trappedGeo, trappedMat);
      planetMesh.add(trappedStars);
      planetMesh.userData.trappedStars = trappedStars;
    }

    // Planeta 3 "Magia": pequeña nebulosa envolvente
    if (data.nebula) {
      const nebulaTex = makeGlowTexture('rgba(217,178,106,0.4)');
      const nebulaSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebulaTex, transparent: true, depthWrite: false, opacity: 0.5 }));
      const nScale = data.radius * 4.5;
      nebulaSprite.scale.set(nScale, nScale * 0.7, 1);
      planetMesh.add(nebulaSprite);
      planetMesh.userData.nebulaSprite = nebulaSprite;
    }

    // Atmósfera translúcida (efecto Fresnel simplificado): todos los planetas
    // la tienen, con más presencia en "Mi paz" para reforzar su calma.
    {
      const atmoScale = data.identity === 'peace' ? 1.14 : 1.08;
      const atmoOpacity = data.identity === 'peace' ? 0.18 : 0.1;
      const atmoGeo = new THREE.SphereGeometry(data.radius * atmoScale, 48, 48);
      const atmoMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(data.accentColor || data.color),
        transparent: true,
        opacity: atmoOpacity,
        roughness: 1,
        metalness: 0,
        side: THREE.BackSide,
        emissive: baseColorObj.clone().multiplyScalar(0.3),
        emissiveIntensity: 0.3,
      });
      const atmosphere = new THREE.Mesh(atmoGeo, atmoMat);
      planetMesh.add(atmosphere);
      planetMesh.userData.atmosphere = atmosphere;
    }

    // Planeta 5 "Destino": dos lunas con órbitas visibles y líneas de energía
    if (data.moons) {
      planetMesh.userData.moonOrbits = [];
      planetMesh.userData.energyLineObjs = [];
      for (let m = 0; m < data.moons; m++) {
        const moonDist = data.radius * (2 + m * 0.9);
        const moonGeo = new THREE.SphereGeometry(data.radius * 0.22, 20, 20);
        const moonMat = new THREE.MeshPhysicalMaterial({ color: 0xf4f2ec, roughness: 0.7, metalness: 0.05, emissive: 0x33261a, emissiveIntensity: 0.2 });
        const moon = new THREE.Mesh(moonGeo, moonMat);
        const moonOrbit = new THREE.Group();
        moon.position.set(moonDist, 0, 0);
        moonOrbit.rotation.z = m * 0.6;
        moonOrbit.userData.speed = 1.1 + m * 0.35;
        moonOrbit.add(moon);
        planetMesh.add(moonOrbit);
        planetMesh.userData.moonOrbits.push(moonOrbit);

        // Órbita visible: anillo muy fino
        const orbitLineGeo = new THREE.RingGeometry(moonDist - 0.01, moonDist + 0.01, 64);
        const orbitLineMat = new THREE.MeshBasicMaterial({ color: data.accentColor, transparent: true, opacity: 0.25, side: THREE.DoubleSide });
        const orbitLine = new THREE.Mesh(orbitLineGeo, orbitLineMat);
        orbitLine.rotation.copy(moonOrbit.rotation);
        planetMesh.add(orbitLine);

        // Pequeña línea de energía entre el planeta y la luna
        if (data.energyLines) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), moon.position.clone()]);
          const lineMat = new THREE.LineBasicMaterial({ color: data.accentColor, transparent: true, opacity: 0.4 });
          const energyLine = new THREE.Line(lineGeo, lineMat);
          moonOrbit.add(energyLine);
          planetMesh.userData.energyLineObjs.push({ line: energyLine, mat: lineMat });
        }
      }
    }

    // Planeta 6 "Siempre": corazón formado por partículas doradas orbitando
    if (data.heart) {
      const heartOrbit = new THREE.Group();
      heartOrbit.userData.speed = 0.6;
      const heartPts = generateHeartParticlePoints(70, data.radius * 0.45);
      const heartPositions = new Float32Array(heartPts.length * 3);
      heartPts.forEach((p, i) => {
        heartPositions[i * 3] = p.x;
        heartPositions[i * 3 + 1] = p.y;
        heartPositions[i * 3 + 2] = 0; 
      });
      const heartGeo = new THREE.BufferGeometry();
      heartGeo.setAttribute('position', new THREE.BufferAttribute(heartPositions, 3));
      const heartMat = new THREE.PointsMaterial({ color: 0xd9b26a, size: 0.05, transparent: true, opacity: 0.95, depthWrite: false });
      const heartPoints = new THREE.Points(heartGeo, heartMat);
      heartPoints.rotation.z = Math.PI / 2;
      heartPoints.position.set(data.radius * 2.3, 0, 0);
      heartOrbit.add(heartPoints);
      planetMesh.add(heartOrbit);
      planetMesh.userData.heartOrbit = heartOrbit;

      // Aura brillante alrededor del corazón
      const auraTex = makeGlowTexture('rgba(217,178,106,0.6)');
      const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: auraTex, transparent: true, depthWrite: false, opacity: 0.6 }));
      aura.scale.set(data.radius * 1.8, data.radius * 1.8, 1);
      heartPoints.add(aura);
    }

    orbitGroup.add(planetMesh);
    scene.add(orbitGroup);
    planetGroups.push(orbitGroup);
  });
}

// Genera partículas orbitando continuamente alrededor de un planeta;
// su cantidad y color varían para que cada mundo se sienta distinto.
function createOrbitingParticles(data) {
  const count = data.identity === 'magic' ? 55 : 30;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = data.radius * (1.4 + Math.random() * 0.9);
    const h = (Math.random() - 0.5) * data.radius * 0.8;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = h;
    positions[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const color = new THREE.Color(data.accentColor || '#ffffff');
  const mat = new THREE.PointsMaterial({ color, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.userData.spinSpeed = 0.15 + Math.random() * 0.15;
  return points;
}

// Curva paramétrica de corazón, usada para distribuir partículas doradas
// en el planeta "Siempre".
function generateHeartParticlePoints(count, scale) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    points.push({ x: (x * scale) / 16, y: (y * scale) / 16 });
  }
  return points;
}

/* =====================================================================
   5. VUELO DE CÁMARA CINEMATOGRÁFICO
   ===================================================================== */
function startUniverse() {
  document.getElementById('scene-canvas').classList.remove('hidden');
  if (!scene) initScene();
  flyingToSun = true;
  cameraFlightT = 0;
}

function updateCameraFlight(delta) {
  if (!flyingToSun) return;
  cameraFlightT += delta * 0.12; // duración del vuelo
  const t = Math.min(cameraFlightT, 1);
  const eased = easeInOutCubic(t);

  const startPos = new THREE.Vector3(0, 40, 260);
  const endPos = new THREE.Vector3(0, 6, 22);
  camera.position.lerpVectors(startPos, endPos, eased);
  camera.lookAt(0, 0, 0);

  if (t >= 1) {
    flyingToSun = false;
    controls.enabled = true;
    controls.target.set(0, 0, 0);
    scheduleShootingStar();
  }
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/* =====================================================================
   6. INTERACCIÓN: HOVER / CLICK EN SOL Y PLANETAS
   ===================================================================== */
function onPointerMove(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function onTouchTap(event) {
  if (!event.changedTouches || !event.changedTouches[0]) return;
  const touch = event.changedTouches[0];
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((touch.clientY - rect.top) / rect.height) * 2 + 1;
  handleSelection();
}

function onPointerClick() {
  handleSelection();
}

function handleSelection() {
  if (flyingToSun || sunFocused || selectedPlanet) return;

  // Primero comprueba si se hizo clic sobre una estrella fugaz (todas son clicables)
  raycaster.setFromCamera(mouse, camera);
  raycaster.params.Points.threshold = 1.2;
  const starHits = raycaster.intersectObjects(shootingStarsClickable, false);
  if (starHits.length > 0) {
    const star = starHits[0].object;
    scene.remove(star);
    const idx = shootingStarsClickable.indexOf(star);
    if (idx >= 0) shootingStarsClickable.splice(idx, 1);
    playChimeSound();
    document.getElementById('secret-message').textContent = star.userData.message;
    document.getElementById('secret-panel').classList.remove('hidden');
    return;
  }

  // Luego comprueba sol y planetas
  raycaster.params.Points.threshold = 1;
  const hits = raycaster.intersectObjects(INTERACTIVE_OBJECTS, false);
  if (hits.length === 0) return;
  const target = hits[0].object;

  if (target.userData.type === 'sun') {
    focusSun();
  } else if (target.userData.type === 'planet') {
    focusPlanet(target);
  }
}

function focusSun() {
  sunFocused = true;
  controls.autoRotate = false;
  controls.enabled = false;
  dimUniverse(true);
  bokehPass.enabled = true;
  bokehPass.uniforms.focus.value = 7;
  playWhooshSound();

  // Vuelo de acercamiento al sol
  animateCameraTo(new THREE.Vector3(0, 1.5, 7), new THREE.Vector3(0, 0, 0), 1600, () => {
    setTimeout(showPortal, 400);
  });
}

function focusPlanet(planetMesh) {
  selectedPlanet = planetMesh;
  controls.autoRotate = false;
  controls.enabled = false;
  dimUniverse(true, 0.35);
  bokehPass.enabled = true;
  playWhooshSound();

  const worldPos = new THREE.Vector3();
  planetMesh.getWorldPosition(worldPos);
  const camTarget = worldPos.clone().add(new THREE.Vector3(0, 0.8, 3.4));
  bokehPass.uniforms.focus.value = camTarget.distanceTo(worldPos);

  animateCameraTo(camTarget, worldPos, 1300, () => {
    // Miles de partículas salen del planeta antes de abrir su pequeño mundo
    burstIntoParticles(worldPos, planetMesh.userData.data.accentColor || planetMesh.userData.data.color, 260, 2.6, 0.05);
    setTimeout(() => openPlanetCinematic(planetMesh), 500);
  });
}

function animateCameraTo(targetPos, lookAt, duration, onComplete) {
  const startPos = camera.position.clone();
  const startTime = performance.now();

  function step(now) {
    const t = Math.min((now - startTime) / duration, 1);
    const eased = easeInOutCubic(t);
    camera.position.lerpVectors(startPos, targetPos, eased);
    camera.lookAt(lookAt);
    controls.target.lerp(lookAt, eased);
    if (t < 1) {
      requestAnimationFrame(step);
    } else if (onComplete) {
      onComplete();
    }
  }
  requestAnimationFrame(step);
}

function dimUniverse(active, targetOpacity = 0.5) {
  const target = active ? targetOpacity : 1;
  const startVal = dimFactor.value;
  const startTime = performance.now();
  const bloomStart = bloomPass.strength;
  const bloomTarget = active ? bloomPass.userData.baseStrength * 0.55 : bloomPass.userData.baseStrength;
  function step(now) {
    const t = Math.min((now - startTime) / 900, 1);
    const eased = easeInOutCubic(t);
    dimFactor.value = startVal + (target - startVal) * eased;
    bloomPass.strength = bloomStart + (bloomTarget - bloomStart) * eased;
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

/* Cierre del panel de planeta: vuelve la cámara a una vista general */
document.addEventListener('DOMContentLoaded', () => {
  const closePlanetBtn = document.getElementById('close-planet-btn');
  closePlanetBtn.addEventListener('click', () => {
    playClickSound();
    closePlanetCinematic();
    dimUniverse(false);
    bokehPass.enabled = false;
    controls.enabled = true;
    controls.autoRotate = true;
    selectedPlanet = null;
    animateCameraTo(new THREE.Vector3(0, 6, 22), new THREE.Vector3(0, 0, 0), 1200);
  });

  const closeSecretBtn = document.getElementById('close-secret-btn');
  closeSecretBtn.addEventListener('click', () => {
    playClickSound();
    document.getElementById('secret-panel').classList.add('hidden');
  });
});

/* =====================================================================
   6b. ESCENA CINEMATOGRÁFICA DE APERTURA DE PLANETAS
   Cada planeta abre su propio "pequeño mundo": una ilustración animada
   (dibujada con canvas 2D — no generamos imágenes externas, así que la
   estética es de ilustración vectorial suave, no fotografía), un sonido
   ambiental sintetizado y un mensaje que aparece línea por línea con
   efecto máquina de escribir.
   ===================================================================== */
let planetSceneRafId = null;
let planetSceneState = null;
let planetSceneCtx = null;
let planetSceneCanvasEl = null;
let planetSceneToken = 0;

function openPlanetCinematic(planetMesh) {
  const data = planetMesh.userData.data;
  const token = ++planetSceneToken;

  playChimeSound();
  startAmbientFor(data.identity);
  sceneRenderPaused = true;

  const overlay = document.getElementById('planet-scene');
  const titleEl = document.getElementById('planet-scene-title');
  const messageEl = document.getElementById('planet-scene-message');
  titleEl.textContent = data.name;
  messageEl.textContent = '';
  overlay.classList.remove('hidden');

  planetSceneCanvasEl = document.getElementById('planet-scene-canvas');
  planetSceneCtx = planetSceneCanvasEl.getContext('2d');
  resizePlanetSceneCanvas();
  planetSceneState = createPlanetSceneState(data.identity, planetSceneCanvasEl.width, planetSceneCanvasEl.height);

  const startTime = performance.now();
  function loop(now) {
    if (token !== planetSceneToken) return; // se cerró o se abrió otro planeta
    const t = (now - startTime) / 1000;
    drawPlanetScene(data.identity, planetSceneCtx, planetSceneCanvasEl.width, planetSceneCanvasEl.height, t, planetSceneState);
    planetSceneRafId = requestAnimationFrame(loop);
  }
  planetSceneRafId = requestAnimationFrame(loop);

  playLineSequence(messageEl, data.lines, token);
}

function closePlanetCinematic() {
  planetSceneToken++; // invalida cualquier loop o secuencia de texto en curso
  document.getElementById('planet-scene').classList.add('hidden');
  if (planetSceneRafId) cancelAnimationFrame(planetSceneRafId);
  planetSceneRafId = null;
  planetSceneState = null;
  stopCurrentAmbient();
  sceneRenderPaused = false;
}

function resizePlanetSceneCanvas() {
  planetSceneCanvasEl.width = window.innerWidth;
  planetSceneCanvasEl.height = window.innerHeight;
}
window.addEventListener('resize', () => {
  const overlay = document.getElementById('planet-scene');
  if (planetSceneCanvasEl && overlay && !overlay.classList.contains('hidden')) {
    resizePlanetSceneCanvas();
  }
});

// Reproduce varias líneas en secuencia, cada una con efecto máquina de escribir
async function playLineSequence(el, lines, token) {
  el.innerHTML = "";

  for (const line of lines) {
    if (token !== planetSceneToken) return;

    const lineElement = document.createElement("div");
    lineElement.className = "planet-line";

    el.appendChild(lineElement);

    await typeLine(lineElement, line, 32);

    await wait(1100);
  }

  el.classList.add("finished");
}
/* --- Estado inicial de partículas por escena (se crea una sola vez al abrir) --- */
function createPlanetSceneState(identity, w, h) {
  const rand = (min, max) => min + Math.random() * (max - min);
  switch (identity) {
    case 'crystal': // Tu sonrisa: pradera, flores y mariposas al amanecer
      return {
        flowers: Array.from({ length: 44 }, () => ({
          x: Math.random() * w,
          y: h * 0.6 + Math.random() * h * 0.36,
          size: rand(5, 12),
          hue: rand(180, 330),
          phase: Math.random() * Math.PI * 2,
        })),
        butterflies: Array.from({ length: 6 }, () => ({
          baseX: Math.random() * w,
          baseY: h * 0.28 + Math.random() * h * 0.28,
          phase: Math.random() * Math.PI * 2,
          speed: rand(0.35, 0.7),
          flap: Math.random() * Math.PI * 2,
        })),
      };
    case 'time': // Nuestro tiempo: reloj antiguo y arena cayendo
      return {
        sand: Array.from({ length: 90 }, () => ({ y: Math.random(), speed: rand(0.12, 0.28), x: rand(-5, 5) })),
        stars: Array.from({ length: 70 }, () => ({ x: Math.random() * w, y: Math.random() * h * 0.55, r: rand(0.5, 1.6), phase: Math.random() * Math.PI * 2 })),
      };
    case 'magic': // Magia: bosque encantado con luciérnagas
      return {
        fireflies: Array.from({ length: 34 }, () => ({ x: Math.random() * w, y: h * 0.35 + Math.random() * h * 0.55, phase: Math.random() * Math.PI * 2, speed: rand(0.3, 0.7), driftX: rand(-14, 14), driftY: rand(-10, 10) })),
        dust: Array.from({ length: 60 }, () => ({ angle: Math.random() * Math.PI * 2, radius: rand(40, Math.min(w, h) * 0.35), speed: rand(0.05, 0.15) })),
      };
    case 'peace': // Mi paz: lago, montañas y nubes
      return {
        clouds: Array.from({ length: 6 }, () => ({ x: Math.random() * w, y: h * (0.1 + Math.random() * 0.18), scale: rand(0.7, 1.5), speed: rand(6, 14) })),
        grass: Array.from({ length: 60 }, () => ({ x: Math.random() * w, phase: Math.random() * Math.PI * 2 })),
      };
    case 'destiny': // Destino: dos estrellas que terminan uniéndose
      return {
        stars: Array.from({ length: 80 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: rand(0.5, 1.6), phase: Math.random() * Math.PI * 2 })),
      };
    case 'forever': // Siempre: árbol bajo un cielo estrellado, con lluvia de estrellas y un corazón
      return {
        stars: Array.from({ length: 100 }, () => ({ x: Math.random() * w, y: Math.random() * h * 0.75, r: rand(0.5, 1.7), phase: Math.random() * Math.PI * 2 })),
        meteors: Array.from({ length: 5 }, () => ({ x: rand(0, w), y: rand(0, h * 0.4), speed: rand(260, 420), delay: rand(0, 6), length: rand(60, 110) })),
        heartPoints: generateHeartPoints(90, Math.min(w, h) * 0.09),
      };
    default:
      return {};
  }
}

function drawPlanetScene(identity, ctx, w, h, t, state) {
  switch (identity) {
    case 'crystal': drawMeadowScene(ctx, w, h, t, state); break;
    case 'time': drawClockScene(ctx, w, h, t, state); break;
    case 'magic': drawForestScene(ctx, w, h, t, state); break;
    case 'peace': drawLakeScene(ctx, w, h, t, state); break;
    case 'destiny': drawDestinyScene(ctx, w, h, t, state); break;
    case 'forever': drawForeverScene(ctx, w, h, t, state); break;
    default: ctx.clearRect(0, 0, w, h);
  }
}

// Tu sonrisa: pradera al amanecer, flores meciéndose y mariposas
function drawMeadowScene(ctx, w, h, t, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#1c2b52');
  sky.addColorStop(0.55, '#8a6a8f');
  sky.addColorStop(0.75, '#e8a76b');
  sky.addColorStop(1, '#f7d9a0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Resplandor del amanecer
  const sunY = h * 0.66;
  const glow = ctx.createRadialGradient(w / 2, sunY, 0, w / 2, sunY, w * 0.35);
  glow.addColorStop(0, 'rgba(255,224,170,0.9)');
  glow.addColorStop(1, 'rgba(255,224,170,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(w / 2, sunY, w * 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Pradera
  ctx.fillStyle = '#1a2f22';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.quadraticCurveTo(w * 0.5, h * 0.56, w, h * 0.62);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Flores meciéndose con el viento
  state.flowers.forEach((f) => {
    const sway = Math.sin(t * 0.9 + f.phase) * 0.35;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(sway);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.fillStyle = `hsla(${f.hue},70%,75%,0.85)`;
      ctx.ellipse(Math.cos(a) * f.size * 0.5, Math.sin(a) * f.size * 0.5, f.size * 0.4, f.size * 0.22, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.fillStyle = '#f7d9a0';
    ctx.arc(0, 0, f.size * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Mariposas volando lentamente
  state.butterflies.forEach((b) => {
    const x = b.baseX + Math.sin(t * b.speed + b.phase) * 60;
    const y = b.baseY + Math.sin(t * b.speed * 1.7 + b.phase) * 24;
    const flap = Math.sin(t * 9 + b.flap) * 0.5 + 0.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(-4, 0, 4 * (0.4 + flap * 0.6), 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(4, 0, 4 * (0.4 + flap * 0.6), 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

// Nuestro tiempo: reloj antiguo con arena cayendo, sobre un cielo de constelaciones
function drawClockScene(ctx, w, h, t, state) {
  ctx.fillStyle = '#160f2a';
  ctx.fillRect(0, 0, w, h);

  state.stars.forEach((s) => {
    ctx.globalAlpha = 0.4 + Math.sin(t * 1.4 + s.phase) * 0.3;
    ctx.fillStyle = '#f4f2ec';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  const cx = w * 0.5, cy = h * 0.42, r = Math.min(w, h) * 0.16;

  // Esfera del reloj
  ctx.strokeStyle = 'rgba(217,178,106,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    ctx.lineTo(cx + Math.cos(a) * r * 0.96, cy + Math.sin(a) * r * 0.96);
    ctx.strokeStyle = 'rgba(244,242,236,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Agujas girando muy lentamente
  const hourAngle = t * 0.05;
  const minAngle = t * 0.3;
  ctx.strokeStyle = '#f4f2ec';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(hourAngle) * r * 0.5, cy + Math.sin(hourAngle) * r * 0.5);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(minAngle) * r * 0.72, cy + Math.sin(minAngle) * r * 0.72);
  ctx.stroke();

  // Reloj de arena que nunca termina de caer
  const hgX = w * 0.5, hgTop = cy + r + 40, hgH = h * 0.22, hgW = r * 0.6;
  ctx.strokeStyle = 'rgba(217,178,106,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hgX - hgW, hgTop);
  ctx.lineTo(hgX + hgW, hgTop);
  ctx.lineTo(hgX, hgTop + hgH / 2);
  ctx.lineTo(hgX - hgW, hgTop + hgH);
  ctx.moveTo(hgX + hgW, hgTop + hgH);
  ctx.lineTo(hgX, hgTop + hgH / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hgX - hgW, hgTop);
  ctx.lineTo(hgX + hgW, hgTop);
  ctx.lineTo(hgX, hgTop + hgH / 2);
  ctx.lineTo(hgX - hgW, hgTop + hgH);
  ctx.lineTo(hgX + hgW, hgTop + hgH);
  ctx.lineTo(hgX, hgTop + hgH / 2);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = 'rgba(217,178,106,0.85)';
  state.sand.forEach((grain) => {
    grain.y = (grain.y + grain.speed * 0.01) % 1;
    const gy = hgTop + grain.y * hgH;
    const gx = hgX + grain.x * (grain.y < 0.5 ? (0.5 - grain.y) : (grain.y - 0.5));
    ctx.beginPath();
    ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Magia: bosque encantado con luciérnagas y polvo mágico girando
function drawForestScene(ctx, w, h, t, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0e1030');
  sky.addColorStop(1, '#2a1b4d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Siluetas de árboles
  const treeCount = 7;
  for (let i = 0; i < treeCount; i++) {
    const tx = (i / (treeCount - 1)) * w;
    const th = h * (0.3 + (i % 3) * 0.06);
    const glowAmt = 0.15 + Math.sin(t * 0.6 + i) * 0.05;
    ctx.fillStyle = `rgba(90,60,140,${0.5 + glowAmt})`;
    ctx.beginPath();
    ctx.moveTo(tx, h - th);
    ctx.lineTo(tx - th * 0.28, h);
    ctx.lineTo(tx + th * 0.28, h);
    ctx.closePath();
    ctx.fill();
  }

  // Polvo mágico girando lentamente alrededor del centro
  const cx = w / 2, cy = h * 0.5;
  ctx.fillStyle = 'rgba(217,178,106,0.55)';
  state.dust.forEach((d) => {
    const a = d.angle + t * d.speed;
    const x = cx + Math.cos(a) * d.radius;
    const y = cy + Math.sin(a) * d.radius * 0.6;
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  });

  // Luciérnagas parpadeando
  state.fireflies.forEach((f) => {
    const x = f.x + Math.sin(t * f.speed + f.phase) * f.driftX;
    const y = f.y + Math.cos(t * f.speed + f.phase) * f.driftY;
    const alpha = 0.3 + Math.sin(t * 2.4 + f.phase) * 0.3 + 0.3;
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = '#f0d9a3';
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

// Mi paz: lago, montañas y nubes moviéndose despacio
function drawLakeScene(ctx, w, h, t, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, '#274a86');
  sky.addColorStop(1, '#8fb4e0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.6);

  // Montañas en capas (profundidad)
  const layers = [
    { color: '#2c3f66', y: h * 0.42, amp: 40 },
    { color: '#1c2c4d', y: h * 0.5, amp: 55 },
  ];
  layers.forEach((layer, i) => {
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.6);
    for (let x = 0; x <= w; x += 40) {
      const y = layer.y - Math.sin(x * 0.004 + i) * layer.amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h * 0.6);
    ctx.closePath();
    ctx.fill();
  });

  // Lago con reflejo
  const lake = ctx.createLinearGradient(0, h * 0.6, 0, h);
  lake.addColorStop(0, '#3a5a86');
  lake.addColorStop(1, '#12203a');
  ctx.fillStyle = lake;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  ctx.strokeStyle = 'rgba(244,242,236,0.08)';
  for (let i = 0; i < 6; i++) {
    const y = h * 0.65 + i * 14 + Math.sin(t * 0.5 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Nubes desplazándose muy despacio
  state.clouds.forEach((c) => {
    c.x = (c.x + c.speed * 0.016) % (w + 200);
    const x = c.x - 100;
    const y = c.y;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(x + k * 26 * c.scale, y, 26 * c.scale, 14 * c.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Pasto en primer plano, moviéndose con la brisa
  ctx.strokeStyle = 'rgba(20,60,40,0.7)';
  ctx.lineWidth = 2;
  state.grass.forEach((g) => {
    const sway = Math.sin(t * 1.2 + g.phase) * 6;
    ctx.beginPath();
    ctx.moveTo(g.x, h);
    ctx.quadraticCurveTo(g.x + sway, h - 18, g.x + sway * 1.4, h - 30);
    ctx.stroke();
  });
}

// Destino: dos estrellas que terminan uniéndose, con auroras suaves
function drawDestinyScene(ctx, w, h, t, state) {
  ctx.fillStyle = '#0a0a1c';
  ctx.fillRect(0, 0, w, h);

  state.stars.forEach((s) => {
    ctx.globalAlpha = 0.35 + Math.sin(t * 1.2 + s.phase) * 0.3;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Auroras: bandas translúcidas onduladas
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    const baseY = h * (0.25 + i * 0.12);
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= w; x += 30) {
      const y = baseY + Math.sin(x * 0.006 + t * 0.4 + i) * 26;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, baseY + 120);
    ctx.lineTo(0, baseY + 120);
    ctx.closePath();
    const auroraGrad = ctx.createLinearGradient(0, baseY, 0, baseY + 120);
    auroraGrad.addColorStop(0, i % 2 === 0 ? 'rgba(107,79,209,0.18)' : 'rgba(90,150,220,0.14)');
    auroraGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = auroraGrad;
    ctx.fill();
  }

  // Dos estrellas que se acercan, se funden en una y el ciclo se repite
  const cycle = 8;
  const cycleT = (t % cycle) / cycle;
  const approach = Math.min(cycleT / 0.75, 1);
  const eased = easeInOutCubic(approach);
  const cx = w / 2, cy = h * 0.45;
  const gap = (1 - eased) * w * 0.28;
  const starA = { x: cx - gap, y: cy };
  const starB = { x: cx + gap, y: cy };
  const merged = cycleT > 0.78;

  const drawStarGlow = (x, y, size) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, size);
    g.addColorStop(0, 'rgba(255,240,210,0.95)');
    g.addColorStop(1, 'rgba(255,240,210,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  };

  if (!merged) {
    drawStarGlow(starA.x, starA.y, 20);
    drawStarGlow(starB.x, starB.y, 20);
  } else {
    const flashT = (cycleT - 0.78) / 0.22;
    drawStarGlow(cx, cy, 20 + Math.sin(flashT * Math.PI) * 50);
  }
}

// Siempre: árbol bajo un cielo estrellado, lluvia de estrellas y un corazón dorado
function drawForeverScene(ctx, w, h, t, state) {
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, w, h);

  state.stars.forEach((s) => {
    ctx.globalAlpha = 0.3 + Math.sin(t * 1.3 + s.phase) * 0.3;
    ctx.fillStyle = '#f4f2ec';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Estrellas fugaces cayendo
  ctx.strokeStyle = 'rgba(244,242,236,0.8)';
  ctx.lineWidth = 2;
  state.meteors.forEach((m) => {
    const cycle = 6;
    const localT = ((t - m.delay) % cycle + cycle) % cycle;
    if (localT > 1.4) return;
    const progress = localT / 1.4;
    const x = m.x + progress * 160;
    const y = m.y + progress * 220;
    ctx.globalAlpha = 1 - progress;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - m.length * 0.6, y - m.length);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Árbol silueta
  const treeX = w / 2, groundY = h * 0.86;
  ctx.fillStyle = '#0c1424';
  ctx.fillRect(treeX - 6, groundY - 90, 12, 90);
  ctx.beginPath();
  ctx.ellipse(treeX, groundY - 110, 70, 55, 0, 0, Math.PI * 2);
  ctx.fill();

  // Corazón formado lentamente por partículas doradas (aparece y se sostiene)
  const cycle = 6;
  const cycleT = (t % cycle) / cycle;
  const formT = easeInOutCubic(Math.min(cycleT / 0.5, 1));
  const hold = cycleT > 0.5 && cycleT < 0.85;
  const fade = cycleT >= 0.85 ? 1 - (cycleT - 0.85) / 0.15 : 1;
  const cx = w / 2, cy = h * 0.32;

  ctx.fillStyle = `rgba(217,178,106,${0.9 * fade})`;
  state.heartPoints.forEach((p, i) => {
    const scatterAngle = i * 2.4;
    const scatterR = Math.min(w, h) * 0.28;
    const sx = cx + Math.cos(scatterAngle) * scatterR;
    const sy = cy + Math.sin(scatterAngle) * scatterR;
    const px = sx + (cx + p.x - sx) * formT;
    const py = sy + (cy + p.y - sy) * formT;
    ctx.beginPath();
    ctx.arc(px, py, 1.6, 0, Math.PI * 2);
    ctx.fill();
  });
  void hold; // (reservado para un posible brillo extra durante la pausa)
}

/* =====================================================================
   7. PORTAL DE LOS RECUERDOS
   ===================================================================== */
let portalSphere;

function showPortal() {
  // Esfera de cristal flotando frente a la cámara
  const geometry = new THREE.SphereGeometry(1.1, 32, 32);
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.25,
    roughness: 0.05,
    transmission: 0.9,
    thickness: 1,
    metalness: 0,
    emissive: 0xd9b26a,
    emissiveIntensity: 0.15,
  });
  portalSphere = new THREE.Mesh(geometry, material);
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  portalSphere.position.copy(camera.position).add(camDir.multiplyScalar(4));
  scene.add(portalSphere);

  document.getElementById('portal-panel').classList.remove('hidden');
}

async function hashDate(rawValue) {
  const digitsOnly = rawValue.replace(/\D/g, ''); // normaliza a "DDMMAAAA"
  const encoder = new TextEncoder();
  const data = encoder.encode(digitsOnly);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function setupPortalListeners() {
  const dateInput = document.getElementById('date-input');
  const openBtn = document.getElementById('open-memories-btn');
  const errorEl = document.getElementById('portal-error');

  // Formatea automáticamente como DD / MM / AAAA mientras escribe
dateInput.addEventListener('input', (e) => {
  let cursor = dateInput.selectionStart;

  let digits = dateInput.value.replace(/\D/g, '').slice(0, 8);

  let formatted = digits;

  if (digits.length > 4) {
    formatted = `${digits.slice(0, 2)} / ${digits.slice(2, 4)} / ${digits.slice(4)}`;
  } else if (digits.length > 2) {
    formatted = `${digits.slice(0, 2)} / ${digits.slice(2)}`;
  }

  dateInput.value = formatted;

  // mantiene el cursor al final
  dateInput.setSelectionRange(formatted.length, formatted.length);
});
  async function attemptUnlock() {
    const hash = await hashDate(dateInput.value);
    if (hash === SECRET_DATE_HASH) {
      unlockPortal();
    } else {
      errorEl.textContent = 'Las estrellas aún no reconocen ese recuerdo...';
      dateInput.classList.add('shake');
      setTimeout(() => dateInput.classList.remove('shake'), 500);
    }
  }

  openBtn.addEventListener('click', attemptUnlock);
  dateInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') attemptUnlock();
  });
}

function unlockPortal() {
  document.getElementById('portal-panel').classList.add('hidden');

  // La esfera se rompe en partículas doradas
  if (portalSphere) {
    burstIntoParticles(portalSphere.position.clone());
    scene.remove(portalSphere);
    portalSphere = null;
  }

  // El universo recupera su brillo
  dimUniverse(false, 1);

  // La cámara continúa acercándose y aparece el modal principal
  animateCameraTo(camera.position.clone(), new THREE.Vector3(0, 0, 0), 900, () => {
    document.getElementById('memory-modal').classList.remove('hidden');
  });
}

function burstIntoParticles(position, color = 0xd9b26a, count = 120, spread = 4, particleSize = 0.18) {
  const positions = new Float32Array(count * 3);
  const velocities = [];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = position.x;
    positions[i * 3 + 1] = position.y;
    positions[i * 3 + 2] = position.z;
    velocities.push(new THREE.Vector3(
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread
    ));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color, size: particleSize, transparent: true, opacity: 1, depthWrite: false });
  const burst = new THREE.Points(geo, mat);
  scene.add(burst);

  const startTime = performance.now();
  function animateBurst(now) {
    const t = (now - startTime) / 1400;
    if (t >= 1) {
      scene.remove(burst);
      geo.dispose();
      mat.dispose();
      return;
    }
    const pos = burst.geometry.attributes.position;
    for (let i = 0; i < count; i++) {
      pos.array[i * 3] += velocities[i].x * 0.02;
      pos.array[i * 3 + 1] += velocities[i].y * 0.02;
      pos.array[i * 3 + 2] += velocities[i].z * 0.02;
    }
    pos.needsUpdate = true;
    mat.opacity = 1 - t;
    requestAnimationFrame(animateBurst);
  }
  requestAnimationFrame(animateBurst);
}

/* =====================================================================
   8. MODAL DE LA FOTOGRAFÍA Y MENSAJE FINAL
   ===================================================================== */
function setupFinalLetterListener() {
  document.getElementById('read-final-btn').addEventListener('click', () => {
    document.getElementById('memory-modal').classList.add('hidden');
    showFinalLetter();
  });
}

function showFinalLetter() {
  const canvas = document.getElementById('scene-canvas');
  canvas.style.transition = 'opacity 2s ease';
  canvas.style.opacity = '0';

  const letterScreen = document.getElementById('final-letter');
  letterScreen.classList.remove('hidden');
  spawnLetterParticles();

  // Después de un tiempo de lectura, la carta desaparece y llega la escena final
  document.getElementById("btn-finish-experience").addEventListener("click", () => {

    letterScreen.style.opacity = "0";
    letterScreen.style.transition = "opacity 2s ease";

    setTimeout(() => {

        letterScreen.classList.add("hidden");
        showFinalStarScene();

    }, 2000);

});
} 
function spawnLetterParticles() {
  const container = document.getElementById('letter-particles');
  container.innerHTML = '';
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('span');
    p.style.left = Math.random() * 100 + '%';
    p.style.animationDuration = 4 + Math.random() * 5 + 's';
    p.style.animationDelay = Math.random() * 6 + 's';
    p.style.opacity = String(0.4 + Math.random() * 0.5);
    container.appendChild(p);
  }
}

/* =====================================================================
   9. ESTRELLA FUGAZ SECRETA + ESTRELLAS FUGACES AMBIENTALES
   Todas las estrellas fugaces son clicables. La primera que aparece (a los
   ~30s) lleva el mensaje "secreto" original; el resto muestra frases cortas
   tomadas de un banco, sin repetir la misma dos veces seguidas.
   ===================================================================== */
const SECRET_STAR_MESSAGE = 'Encontraste un secreto.\nGracias por seguir aquí.\nEso significa mucho para mí.';
const SHOOTING_STAR_MESSAGES = [
  'Qué bonito que sigas aquí.',
  'Espero haberte sacado una sonrisa.',
  'El universo es inmenso... pero hoy todo gira alrededor de ti.',
  'Gracias por seguir explorando este pequeño universo.',
  'Algunas personas aparecen una vez en la vida y dejan una huella para siempre.',
];
let lastStarMessageIndex = -1;
function pickStarMessage() {
  if (SHOOTING_STAR_MESSAGES.length === 1) return SHOOTING_STAR_MESSAGES[0];
  let idx;
  do {
    idx = Math.floor(Math.random() * SHOOTING_STAR_MESSAGES.length);
  } while (idx === lastStarMessageIndex);
  lastStarMessageIndex = idx;
  return SHOOTING_STAR_MESSAGES[idx];
}

function scheduleShootingStar() {
  // Estrellas fugaces aleatorias para ambientación
  setInterval(() => {
    if (!sunFocused && !selectedPlanet) spawnShootingStar(false);
  }, 7000 + Math.random() * 5000);

  // La primera estrella "secreta" aparece a los ~30s
  setTimeout(() => {
    if (!sunFocused && !selectedPlanet) spawnShootingStar(true);
  }, 30000);
}

function spawnShootingStar(isSecret) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([0, 0, 0]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: isSecret ? 0xffe6a8 : 0xffffff,
    size: isSecret ? 0.6 : 0.4,
    transparent: true,
  });
  const star = new THREE.Points(geo, mat);

  const startPos = new THREE.Vector3(
    THREE.MathUtils.randFloatSpread(80) + 40,
    THREE.MathUtils.randFloat(20, 50),
    THREE.MathUtils.randFloatSpread(80) - 40
  );
  const endPos = startPos.clone().add(new THREE.Vector3(-60, -30, 20));
  star.position.copy(startPos);
  star.userData = {
    isSecret,
    startPos,
    endPos,
    t: 0,
    message: isSecret ? SECRET_STAR_MESSAGE : pickStarMessage(),
  };
  scene.add(star);

  // Todas las estrellas fugaces son clicables mientras cruzan el cielo
  shootingStarsClickable.push(star);

  const startTime = performance.now();
  const duration = isSecret ? 6000 : 3200;
  function step(now) {
    const t = Math.min((now - startTime) / duration, 1);
    star.position.lerpVectors(startPos, endPos, t);
    mat.opacity = 1 - t;
    if (t < 1 && star.parent) {
      requestAnimationFrame(step);
    } else {
      scene.remove(star);
      const idx = shootingStarsClickable.indexOf(star);
      if (idx >= 0) shootingStarsClickable.splice(idx, 1);
    }
  }
  requestAnimationFrame(step);
}

const shootingStarsClickable = [];

/* =====================================================================
   10. MÚSICA DE FONDO
   ===================================================================== */
function setupMusic() {
  const btn = document.getElementById('music-toggle');
  const audio = document.getElementById('bg-music');
  audio.volume = 0.28; // volumen bajo, ambiente relajante
  let playing = false;

  btn.addEventListener('click', () => {
    if (!playing) {
      audio.play().catch(() => {});
      btn.textContent = '🔊';
    } else {
      audio.pause();
      btn.textContent = '🔈';
    }
    playing = !playing;
  });
}

/* =====================================================================
   11. ESCENA FINAL: LAS ESTRELLAS FORMAN "ANELHI EVELYN" Y LUEGO UN CORAZÓN
   ===================================================================== */

// Muestrea el texto dado sobre un canvas oculto y devuelve puntos {x,y}
// (relativos al centro) tomados de los píxeles donde se dibujó el texto.
// Así "escribimos" el nombre con partículas en vez de con una fuente plana.
function sampleTextPoints(text, count, targetWidth) {
  const sampleCanvas = document.createElement('canvas');
  const scale = 4; // súper-muestreo para un contorno más limpio
  const fontSize = 90;
  sampleCanvas.width = targetWidth * scale;
  sampleCanvas.height = fontSize * 1.6 * scale;
  const sctx = sampleCanvas.getContext('2d');
  sctx.fillStyle = '#fff';
  sctx.font = `600 ${fontSize * scale}px 'Cormorant Garamond', serif`;
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText(text, sampleCanvas.width / 2, sampleCanvas.height / 2);

  const { data } = sctx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
  const candidates = [];
  for (let y = 0; y < sampleCanvas.height; y += 3) {
    for (let x = 0; x < sampleCanvas.width; x += 3) {
      const alpha = data[(y * sampleCanvas.width + x) * 4 + 3];
      if (alpha > 128) candidates.push({ x: x - sampleCanvas.width / 2, y: y - sampleCanvas.height / 2 });
    }
  }

  const points = [];
  for (let i = 0; i < count; i++) {
    const c = candidates.length > 0
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : { x: 0, y: 0 };
    points.push({ x: c.x / scale, y: c.y / scale });
  }
  return points;
}

function showFinalStarScene() {
  const finalScene = document.getElementById('final-star-scene');
  finalScene.classList.remove('hidden');
  playChimeSound();

  const canvas = document.getElementById('final-canvas');
  const ctx = canvas.getContext('2d');
  let w, h;
  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  const cx = () => w / 2;
  const cy = () => h / 2 - 60;

  const particleCount = 2000;

  // Posiciones iniciales: estrellas dispersas por toda la pantalla
  const scatterPositions = Array.from({ length: particleCount }, () => ({
    x: (Math.random() - 0.5) * w,
    y: (Math.random() - 0.5) * h,
  }));

  const namePoints = sampleTextPoints('ANELHI EVELYN', particleCount, Math.min(w * 0.86, 900));
  const heartPoints = generateHeartPoints(particleCount, 30);

  // Tres fases: 1) dispersión → nombre  2) el nombre permanece  3) nombre → corazón
  const T_GATHER = 2600;
  const T_HOLD = 2400;
  const T_MORPH = 2400;
  const start = performance.now() + 1200; // pequeña espera antes de empezar

  let signaturesShown = false;

  function drawFrame(now) {
    ctx.fillStyle = 'rgba(5,6,15,1)';
    ctx.fillRect(0, 0, w, h);

    const elapsedMs = now - start;
    let mode, localT;
    if (elapsedMs < 0) {
      mode = 'wait';
      localT = 0;
    } else if (elapsedMs < T_GATHER) {
      mode = 'gather';
      localT = elapsedMs / T_GATHER;
    } else if (elapsedMs < T_GATHER + T_HOLD) {
      mode = 'hold';
      localT = 1;
    } else if (elapsedMs < T_GATHER + T_HOLD + T_MORPH) {
      mode = 'morph';
      localT = (elapsedMs - T_GATHER - T_HOLD) / T_MORPH;
    } else {
      mode = 'done';
      localT = 1;
    }
    const eased = localT < 0.5 ? 4 * localT * localT * localT : 1 - Math.pow(-2 * localT + 2, 3) / 2;

    ctx.fillStyle = '#d9b26a';
    for (let i = 0; i < particleCount; i++) {
      let x, y, size;
      if (mode === 'wait') {
        x = cx() + scatterPositions[i].x;
        y = cy() + scatterPositions[i].y;
        size = 1.3;
      } else if (mode === 'gather' || mode === 'hold') {
        const from = scatterPositions[i];
        const to = namePoints[i];
        x = cx() + from.x + (to.x - from.x) * eased;
        y = cy() + from.y + (to.y - from.y) * eased;
        size = 1.2 + eased * 1;
      } else {
        const from = namePoints[i];
        const to = heartPoints[i];
        x = cx() + from.x + (to.x - from.x) * eased;
        y = cy() + from.y + (to.y - from.y) * eased;
        size = mode === 'done' ? 1.8 : 1.5;
      }
      ctx.globalAlpha = 0.75 + Math.random() * 0.25;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (mode === 'done' && !signaturesShown) {
  signaturesShown = true;

  document.getElementById('final-quote').classList.add('show');
  console.log("Firma mostrada");
  console.log(document.getElementById('final-actions'));

  setTimeout(() => {
    document.getElementById('final-signature').classList.add('show');

    setTimeout(() => {
      document.getElementById('final-actions').classList.add('show');
    }, 1500);

  }, 500);
}
    requestAnimationFrame(drawFrame);
  }
  requestAnimationFrame(drawFrame);
}

function generateHeartPoints(count, scale) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    points.push({ x: (x * scale) / 16, y: (y * scale) / 16 });
  }
  return points;
}

/* =====================================================================
   LOOP DE ANIMACIÓN
   ===================================================================== */
function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  const elapsed = clock.getElapsedTime();

  // Mientras se muestra el "pequeño mundo" de un planeta (canvas 2D a pantalla
  // completa), no hace falta seguir renderizando la escena 3D de fondo.
  if (sceneRenderPaused) return;

  updateCameraFlight(delta);
  if (controls.enabled) controls.update();

  // Hover sobre objetos interactivos: se calcula primero para que el sol y
  // los planetas puedan combinar su propia animación (pulso, flotación) con
  // el estado de hover en el mismo frame. La transición completa dura ~0.5s.
  if (!flyingToSun && !sunFocused && !selectedPlanet) {
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(INTERACTIVE_OBJECTS, false);
    document.body.classList.toggle('hovering-interactive', hits.length > 0);
    const hoveredObj = hits.length > 0 ? hits[0].object : null;

    INTERACTIVE_OBJECTS.forEach((obj) => {
      const isHover = obj === hoveredObj;
      const wasHovered = obj.userData.isHovered;

      // Ráfaga de partículas al entrar en hover (sol o planeta)
      if (isHover && !wasHovered) {
        const worldPos = new THREE.Vector3();
        obj.getWorldPosition(worldPos);
        const accent = obj.userData.data ? (obj.userData.data.accentColor || obj.userData.data.color) : 0xffe0a8;
        burstIntoParticles(worldPos, accent, 18, 1.2, 0.05);
      }
      obj.userData.isHovered = isHover;

      // hoverT avanza/retrocede a una velocidad tal que la transición dura ~0.5s
      const hoverSpeed = delta / 0.5;
      obj.userData.hoverT = THREE.MathUtils.clamp(
        obj.userData.hoverT + (isHover ? hoverSpeed : -hoverSpeed),
        0,
        1
      );

      // Aumenta ligeramente el brillo emisivo durante el hover
      if (obj.material && obj.material.emissiveIntensity !== undefined) {
        const baseIntensity = obj.userData.data ? obj.userData.data.emissiveIntensity : 1.4;
        obj.material.emissiveIntensity = baseIntensity + obj.userData.hoverT * 0.6;
      }
    });
  }

  // Rotación del sol y pulso sutil, combinado con el aumento de tamaño por hover
  if (sunMesh) {
    sunMesh.rotation.y += delta * 0.08;
    sunParticles.rotation.y += delta * 0.15;
    const pulse = 1 + Math.sin(elapsed * 1.4) * 0.03;
    const hoverBoost = 1 + 0.1 * sunMesh.userData.hoverT;
    sunMesh.scale.setScalar(sunMesh.userData.baseScale * pulse * hoverBoost);

    // Corona: rotación lenta en direcciones opuestas + brillo extra en hover
    sunCoronaLayers.forEach((layer) => {
      layer.material.rotation += delta * layer.userData.spinSpeed;
      const breathe = 1 + Math.sin(elapsed * 0.7 + layer.userData.spinSpeed * 10) * 0.05;
      layer.scale.setScalar(layer.userData.baseScale * breathe);
      layer.material.opacity = (layer.userData.baseScale > 10 ? 0.25 : 0.35) + sunMesh.userData.hoverT * 0.25;
    });

    // Ondas de energía: crecen y se desvanecen, se lanzan cada ~3.5s
    sunNextWaveAt -= delta;
    if (sunNextWaveAt <= 0) {
      spawnSunEnergyWave();
      sunNextWaveAt = 3.5 + Math.random();
    }
    for (let i = sunEnergyWaves.length - 1; i >= 0; i--) {
      const wave = sunEnergyWaves[i];
      wave.userData.age += delta;
      const t = wave.userData.age / 2.4;
      if (t >= 1) {
        sunGroup.remove(wave);
        wave.geometry.dispose();
        wave.material.dispose();
        sunEnergyWaves.splice(i, 1);
        continue;
      }
      const scale = 1 + t * 3.2;
      wave.scale.set(scale, scale, scale);
      wave.material.opacity = 0.5 * (1 - t);
    }
  }

  // Traslación, rotación y "vida" de cada planeta
  planetGroups.forEach((group) => {
    group.rotation.y += delta * group.userData.speed * 0.15;
    const planetMesh = group.children[0];
    const pd = planetMesh.userData;

    planetMesh.rotation.y += delta * 0.3;

    // Escala combinada: base + aumento de ~10% durante el hover (transición de 0.5s)
    planetMesh.scale.setScalar(pd.baseScale * (1 + 0.1 * pd.hoverT));

    // Flotación muy ligera usando una función seno (vida propia del planeta)
    planetMesh.position.y = Math.sin(elapsed * pd.floatSpeed + pd.floatPhase) * pd.floatAmplitude;

    // Halo: pulso suave de opacidad
    if (pd.halo) {
      pd.halo.material.opacity = 0.4 + Math.sin(elapsed * 1.2 + pd.floatPhase) * 0.12 + (pd.isHovered ? 0.25 * pd.hoverT : 0);
    }

    // Partículas orbitando de forma continua
    if (pd.orbitParticles) {
      pd.orbitParticles.rotation.y += delta * pd.orbitParticles.userData.spinSpeed;
    }

    if (pd.trappedStars) pd.trappedStars.rotation.z += delta * 0.05;
    if (pd.nebulaSprite) pd.nebulaSprite.material.rotation += delta * 0.1;
    if (pd.atmosphere) {
      const breathe = 1 + Math.sin(elapsed * 0.6 + pd.floatPhase) * 0.01;
      pd.atmosphere.scale.setScalar(breathe);
    }

    if (pd.moonOrbits) {
      pd.moonOrbits.forEach((orbit) => { orbit.rotation.y += delta * orbit.userData.speed; });
    }
    if (pd.energyLineObjs) {
      pd.energyLineObjs.forEach((e) => { e.mat.opacity = 0.25 + Math.sin(elapsed * 2 + pd.floatPhase) * 0.15; });
    }
    if (pd.heartOrbit) {
      pd.heartOrbit.rotation.y += delta * pd.heartOrbit.userData.speed;
    }

    // Emisión continua de pequeñas partículas (destellos), aleatoria por planeta
    pd.nextSparkleAt -= delta;
    if (pd.nextSparkleAt <= 0) {
      const worldPos = new THREE.Vector3();
      planetMesh.getWorldPosition(worldPos);
      const sparkleCount = pd.isHovered ? 10 : 4;
      burstIntoParticles(worldPos, pd.data.accentColor || pd.data.color, sparkleCount, 0.6, 0.04);
      pd.nextSparkleAt = (pd.isHovered ? 0.6 : 2.5) + Math.random() * 1.5;
    }
  });

  // Titileo real del campo de estrellas (shader) + rotación casi imperceptible
  if (starfield) {
    starfield.rotation.y += delta * 0.002;
    starfield.material.uniforms.uTime.value = elapsed;
    starfield.material.uniforms.uOpacity.value = 0.9 * (0.3 + 0.7 * dimFactor.value);
  }

  // El universo "respira": nebulosas con escala/opacidad pulsando muy lento,
  // más un parallax sutil que sigue al puntero.
  if (nebulaGroup) {
    const parallaxX = THREE.MathUtils.clamp(mouse.x, -1, 1) * 3;
    const parallaxY = THREE.MathUtils.clamp(mouse.y, -1, 1) * 2;
    nebulaGroup.position.x += (parallaxX - nebulaGroup.position.x) * 0.02;
    nebulaGroup.position.y += (parallaxY - nebulaGroup.position.y) * 0.02;
    nebulaGroup.children.forEach((sprite) => {
      const breathe = 1 + Math.sin(elapsed * sprite.userData.breatheSpeed + sprite.userData.breathePhase) * 0.06;
      sprite.scale.set(sprite.userData.baseScale * breathe, sprite.userData.baseScale * breathe, 1);
    });
  }
  if (spaceDust) {
    spaceDust.rotation.y += delta * 0.01;
    spaceDust.position.y = Math.sin(elapsed * 0.15) * 0.6;
  }

  // Aplica el "apagado" del universo cuando se enfoca el sol o un planeta
  if (ambientLight) ambientLight.intensity = 0.6 * dimFactor.value;

  composer.render();
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

/* =====================================================================
   INICIALIZACIÓN GENERAL
   ===================================================================== */
window.addEventListener('DOMContentLoaded', () => {
  applyVisitGreeting();
  initLoadingScreen();
  setupPortalListeners();
  setupFinalLetterListener();
  setupMusic();
});
document.getElementById('btn-back-universe').addEventListener('click', () => {

  const finalScene = document.getElementById('final-star-scene');

  finalScene.classList.add('hidden');

  // vuelve a mostrar el universo
  const canvas = document.getElementById('scene-canvas');
  canvas.style.opacity = '1';

});

document.getElementById('btn-back-universe').addEventListener('click', () => {

  const finalScene = document.getElementById('final-star-scene');

  finalScene.classList.add('hidden');

  const canvas = document.getElementById('scene-canvas');

  canvas.style.opacity = '1';
  canvas.style.pointerEvents = 'auto';

  // Restaurar interacción
  if (controls) {
    controls.enabled = true;
  }

  // Restaurar calidad
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);

});