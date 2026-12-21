'use strict';


// ========================================
// 1. WebGL 컨텍스트 / 라이브러리
// ========================================
const canvas = document.querySelector('#glCanvas');
const gl = canvas.getContext('webgl2');

if (!gl) {
  alert("WebGL2를 사용할 수 없습니다. / WebGL2 is not available.");
}

// gl-matrix 축약 이름
const mat4 = glMatrix.mat4;
const mat3 = glMatrix.mat3;
const vec3 = glMatrix.vec3;
const toRad = glMatrix.glMatrix.toRadian;   // 도(deg) -> 라디안


// ========================================
// 2. 설정값
// 값을 바꿔 게임의 크기, 난이도, 조작감을 조절한다.
// ========================================
const CONFIG = {
  // ---- 무대 ----
  DOME_RADIUS: 900,         // 하늘 반구 반지름 = 무대 경계(충돌)
  GROUND_HALF: 930,         // 바닥 반 크기. 반구보다 약간 크게 해서 가장자리 틈을 없앰

  // ---- 도시 격자 ----
  BLOCK_PITCH: 150,         // 격자 한 칸 = 잔디 120 + 도로 30
  BLOCK_HALF: 60,           // 잔디 블록 반 크기 (120 x 120)
  BLOCK_RANGE: 6,           // 블록 인덱스 -6 ~ 6
  BUILDING_HALF: 21,        // 빌딩 바닥 반 크기 (42 x 42)
  BUILDING_OFFSET: 30,      // 블록 중심 -> 빌딩 중심 거리
  BUILDING_MIN_HEIGHT: 25,  // 빌딩 높이 범위 (시작할 때마다 랜덤)
  BUILDING_MAX_HEIGHT: 230,

  // ---- 태양 ----
  SUN_ELEVATION: 60,        // 지평선 위 고도각 (deg)
  SUN_AZIMUTH: 200,         // 방위각 (deg)

  // ---- 비행 ----
  FLIGHT_SPEED: 95,         // 전진 속도 (unit/s)
  PITCH_RATE: 50,           // W/S 기수 회전 속도 (deg/s)
  MAX_PITCH: 80,            // 기수 각 제한 (수직에서의 짐벌락 방지)
  MAX_ROLL: 45,             // A/D 최대 기울기 (deg)
  ROLL_RATE: 120,           // 기울기 변화 속도 (deg/s)
  TURN_RATE: 55,            // 최대로 기울었을 때의 선회 속도 (deg/s)
  SURFACE_RATE: 150,        // 보조날개/승강타 움직임 속도 (deg/s)

  // ---- 레이저 ----
  LASER_SPEED: 260,         // 비행기 속도에 더해지는 레이저 속도 (unit/s)
  LASER_LIFE: 1.6,          // 수명 (초) -> 최대 사거리 약 570
  LASER_COOLDOWN: 0.18,     // 연사 최소 간격 (초)

  // ---- 충돌 / 시작 ----
  PLANE_RADIUS: 2.2,               // 충돌 판정용 구 반지름
  START_POSITION: [0, 250, 230],   // 도시 남쪽 상공, 빌딩 최고 높이(230)보다 위

  // ---- 과녁 ----
  TARGET_COUNT: 10,         // 과녁 총 개수 (빌딩 수보다 많으면 빌딩 수만큼)
  TARGET_RADIUS: 10,        // 과녁 반지름 = 명중 판정 구 반지름
};


// ========================================
// 3. 조명
// ========================================

// 태양에 의한 조명이니 directional light를 가정한다.
// 각도를 기반으로 광원 방향 벡터를 구한다.
const sunDirection = normalize3([
  Math.cos(toRad(CONFIG.SUN_ELEVATION)) * Math.sin(toRad(CONFIG.SUN_AZIMUTH)),
  Math.sin(toRad(CONFIG.SUN_ELEVATION)),
  Math.cos(toRad(CONFIG.SUN_ELEVATION)) * Math.cos(toRad(CONFIG.SUN_AZIMUTH)),
]);
const sunColor = [1.0, 0.97, 0.9];   


// ========================================
// 4. 수학 보조 함수
// ========================================

// value를 [min, max] 범위로 제한
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// current를 target 쪽으로 최대 step만큼 이동 (넘어가지 않음)
// 예: A키를 떼면 roll이 0을 향해 일정 속도로 돌아옴
function approach(current, target, step) {
  if (current < target) return Math.min(current + step, target);
  return Math.max(current - step, target);
}

// [min, max) 범위의 실수 난수
function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

// yaw / pitch로부터 비행기의 앞 방향 (로컬 -z축) 계산
// = Ry(yaw) * Rx(pitch) * (0, 0, -1)
function getForward(yawDeg, pitchDeg) {
  const yaw = toRad(yawDeg);
  const pitch = toRad(pitchDeg);
  return [
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  ];
}

// 부모 행렬과 변환을 입력 받아 자식행렬을 만든다.
function childMatrix(parent, translate, rotateXDeg = 0, scale = null) {
  const m = mat4.clone(parent);
  mat4.translate(m, m, translate);
  if (rotateXDeg !== 0) mat4.rotateX(m, m, toRad(rotateXDeg));
  if (scale) mat4.scale(m, m, scale);
  return m;
}

// 점 p에 행렬 m을 적용해 위치를 변환한다.
function transformPoint(m, p) {
  return vec3.transformMat4(vec3.create(), p, m);
}

// 방향 변환: m × (x, y, z, 0) -> 회전만 적용 (이동 무시)
// column-major이므로 m[0], m[1], m[2]가 첫 번째 열 (로컬 x축이 world에서 향하는 방향)
function transformDirection(m, d) {
  return [
    m[0] * d[0] + m[4] * d[1] + m[8]  * d[2],
    m[1] * d[0] + m[5] * d[1] + m[9]  * d[2],
    m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
  ];
}


// ========================================
// 5. Shader 컴파일 / Program 생성 / Uniform 위치
// ========================================
function createShader(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Shader Compile Error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const program = gl.createProgram();
gl.attachShader(program, createShader(gl.VERTEX_SHADER, vertexShaderSource));
gl.attachShader(program, createShader(gl.FRAGMENT_SHADER, fragmentShaderSource));
gl.linkProgram(program);

if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
  console.error('Program Link Error:', gl.getProgramInfoLog(program));
}

gl.useProgram(program);

// shader의 uniform 변수 위치 
const loc = {
  // 변환 행렬
  modelMat: gl.getUniformLocation(program, 'modelMat'),
  viewMat:  gl.getUniformLocation(program, 'viewMat'),
  projMat:  gl.getUniformLocation(program, 'projMat'),

  // 재질 / 텍스처
  uColor:   gl.getUniformLocation(program, 'uColor'),
  unlit:    gl.getUniformLocation(program, "unlit"),
  uvScale:  gl.getUniformLocation(program, "uvScale"),
  colorMap:  gl.getUniformLocation(program, "colorMap"),
  useTexture:  gl.getUniformLocation(program, "useTexture"),
  ka:         gl.getUniformLocation(program, 'ka'),
  kd:         gl.getUniformLocation(program, 'kd'),
  ks:         gl.getUniformLocation(program, 'ks'),
  shininess:  gl.getUniformLocation(program, 'shininess'),

  // 조명 / 카메라
  lightDir:   gl.getUniformLocation(program, 'lightDir'),
  lightColor: gl.getUniformLocation(program, 'lightColor'),
  eyePos:     gl.getUniformLocation(program, 'eyePos'),
};


// ========================================
// 6. Mesh 생성 / 바인딩
// ========================================
const POSITION_LOC = 0;   // layout(location = 0)
const NORMAL_LOC = 1;     // layout(location = 1)
const TEXCOORD_LOC = 2;   // layout(location = 2)

function createArrayBuffer(data) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return buffer;
}

// 도형 데이터 -> GPU 버퍼 묶음(mesh 객체)
function createMesh(data) {
  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

  return {
    positionBuffer: createArrayBuffer(data.positions),
    normalBuffer: createArrayBuffer(data.normals),
    texCoordBuffer: createArrayBuffer(data.texCoords),
    indexBuffer,
    indexCount: data.indices.length,
  };
}

// 그리기 직전에 이 mesh의 버퍼들을 attribute에 연결한다. 
function bindMesh(mesh) {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
  gl.enableVertexAttribArray(POSITION_LOC);
  gl.vertexAttribPointer(POSITION_LOC, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
  gl.enableVertexAttribArray(NORMAL_LOC);
  gl.vertexAttribPointer(NORMAL_LOC, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.texCoordBuffer);
  gl.enableVertexAttribArray(TEXCOORD_LOC);
  gl.vertexAttribPointer(TEXCOORD_LOC, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
}

// 장면에서 쓰는 모든 기본 도형 (한 번만 만들어 재사용)
const meshes = {
  cube: createMesh(createCube()),                       // 정육면체 (-1 ~ 1)
  quad: createMesh(createQuad()),                       // 바닥 평면 (y = 0)
  dome: createMesh(createSphere(24, 64, toRad(100))),   // 하늘 반구 (가장자리가 지면 아래까지)
  sphere: createMesh(createSphere(16, 24)),             // 구 (태양)
  buildingBox: createMesh(createCube(true)),            // 빌딩용 정육면체 (옆면만 텍스처)
  pyramid: createMesh(createPyramid()),                 // 사각뿔 (기수, 과녁 표지)
  cylinder: createMesh(createCylinder(16)),             // 원기둥 (포신, 레이저, 과녁)
};


// ========================================
// 7. 텍스처 / 재질
// ========================================
// createTexture(기본 색, 이미지 경로, 반복 여부)
const textures = {
  sky:     createTexture([110, 170, 230], 'textures/sky.jpg', gl.CLAMP_TO_EDGE),
  asphalt: createTexture([70, 70, 75],    'textures/asphalt.jpg', gl.MIRRORED_REPEAT),
  grass:   createTexture([80, 130, 50],   'textures/grass.jpg', gl.REPEAT),
  building1: createTexture([185, 180, 170], 'textures/building1.jpg', gl.REPEAT),
  building2: createTexture([185, 180, 170], 'textures/building2.jpg', gl.REPEAT),
  building3: createTexture([185, 180, 170], 'textures/building3.jpg', gl.REPEAT),
};

// 재질 = 이 물체를 "어떻게 칠할지"를 묶은 객체
// color: 기본 색, texture: 이미지, unlit: 조명 무시(스스로 빛남)
// ka: ambient term 계수,  kd: diffuse term 계수,  ks: specular term 계수,  shininess
// unlit: phong lighting을 적용할지 말지(태양과 하늘은 조명의 영향을 받지 않는다.)
const materials = {
  // ---- 배경 ----
  sky:      { color: [1, 1, 1], texture: textures.sky, unlit: true },
  sun:      { color: [1.0, 0.95, 0.75], unlit: true },
  asphalt:  { color: [1, 1, 1], texture: textures.asphalt, ka: 0.35, kd: 0.75, ks: 0.15, shininess: 16 },
  grass:    { color: [1, 1, 1], texture: textures.grass,   ka: 0.35, kd: 0.75, ks: 0.02, shininess: 4 },

  // ---- 빌딩: 텍스처 3종 중 하나를 빌딩마다 랜덤 선택 ----
  building: [{ color: [1, 1, 1], texture: textures.building1, ka: 0.35, kd: 0.7, ks: 0.35, shininess: 24 },
             { color: [1, 1, 1], texture: textures.building2, ka: 0.35, kd: 0.7, ks: 0.35, shininess: 24 },
             { color: [1, 1, 1], texture: textures.building3, ka: 0.35, kd: 0.7, ks: 0.35, shininess: 24 }
  ],

  // ---- 비행기 ----
  metal:    { color: [0.62, 0.66, 0.70], ka: 0.25, kd: 0.6, ks: 1.0, shininess: 64 },
  darkMetal: { color: [0.30, 0.33, 0.36], ka: 0.25, kd: 0.6, ks: 0.9, shininess: 48 },
  accent:    { color: [0.75, 0.25, 0.15], ka: 0.25, kd: 0.7, ks: 0.8, shininess: 48 },
  glass:     { color: [0.10, 0.18, 0.30], ka: 0.3,  kd: 0.5, ks: 1.4, shininess: 128 },
  exhaust:   { color: [1.0, 0.55, 0.15], unlit: true },

  // ---- 레이저 / 과녁 ----
  laser:     { color: [1.0, 0.12, 0.08], unlit: true },
  targetRed:   { color: [0.85, 0.10, 0.10], ka: 0.35, kd: 0.7, ks: 0.3, shininess: 16 },
  targetWhite: { color: [0.95, 0.95, 0.95], ka: 0.35, kd: 0.7, ks: 0.3, shininess: 16 },
  marker:      { color: [1.0, 0.85, 0.1], unlit: true },
};


// ========================================
// 8. 화면 / 깊이 설정
// ========================================
gl.viewport(0, 0, canvas.width, canvas.height);
gl.enable(gl.DEPTH_TEST);
gl.depthFunc(gl.LESS);   
gl.clearDepth(1.0);
gl.clearColor(0.08, 0.09, 0.12, 1.0);


// ========================================
// 9. 게임 상태
// update()가 바꾸고, render()는 읽어서 그리기만 한다.
// 시작 / 재시작 시 값은 resetGame()에서 다시 설정된다.
// ========================================

// ---- 도시 / 과녁 ----
let grassBlocks = [];   // { x, z }
let buildings = [];     // { x, z, half, height, color, textures_num }
let targets = [];       // { center, poleHeight, alive }

// ---- 비행기 ----
const plane = {
  position: [0, 100, 230],
  yaw: 0,         // 좌우 방향 (deg)
  pitch: 0,       // 위아래 방향 (deg)
  roll: 0,        // 좌우 기울기 (deg)
  aileron: 0,     // 보조날개 각도 (deg)
  elevator: 0,    // 승강타 각도 (deg)
};

// ---- 레이저 ----
let lasers = [];           // { position, direction, yaw, pitch, life }
let laserCooldown = 0;     // 0 이하일 때만 발사 가능
let fireRequested = false; // Enter를 누른 순간 true -> update에서 처리

// ---- 진행 ----
let hitCount = 0;     // 맞힌 과녁 수
let running = true;   // false = 게임 오버 / 클리어 (update 정지)


// ========================================
// 10. 도시 / 과녁 생성 
// ========================================
function generateCity() {
  grassBlocks = []; // [x: 중심의 x 좌표, z: 중심의 z 좌표]
  buildings = []; // [x: 중심의 x 좌표, z: 중심의 z 좌표, half: 너비의 절반, height: 빌딩 높이, color: 빌딩 기본색, textures_num: 적용텍스처 번호]

  const n = CONFIG.BLOCK_RANGE;
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const cx = i * CONFIG.BLOCK_PITCH;
      const cz = j * CONFIG.BLOCK_PITCH;

      grassBlocks.push({ x: cx, z: cz });

      // 블록마다 2 x 2 = 4개의 빌딩
      for (const dx of [-1, 1]) {
        for (const dz of [-1, 1]) {

          buildings.push({
            x: cx + dx * CONFIG.BUILDING_OFFSET,
            z: cz + dz * CONFIG.BUILDING_OFFSET,
            half: CONFIG.BUILDING_HALF,
            height: randomRange(CONFIG.BUILDING_MIN_HEIGHT, CONFIG.BUILDING_MAX_HEIGHT),
            color: [1.0, 1.0, 1.0],
            textures_num: Math.floor(Math.random() * 3)   // 빌딩 텍스처 0 ~ 2
          });
        }
      }
    }
  }

  generateTargets();

  console.log(`도시 생성: 블록 ${grassBlocks.length}개, 빌딩 ${buildings.length}개`);
}

// 빌딩 중 TARGET_COUNT개를 무작위로 골라 옥상에 과녁 배치
function generateTargets() {
  targets = [];
  hitCount = 0;

  // 빌딩 배열을 복사해서 무작위로 섞음 (Fisher-Yates 셔플)
  // -> 같은 빌딩이 두 번 뽑히지 않음
  const pool = [...buildings];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const count = Math.min(CONFIG.TARGET_COUNT, pool.length);
  for (let i = 0; i < count; i++) {
    const b = pool[i];
    // 원판 중심 = 옥상에서 (반지름 + 4) 위 -> 원판 아래 끝이 옥상에서 4 떨어짐
    const poleHeight = CONFIG.TARGET_RADIUS + 4;
    targets.push({
      center: [b.x, b.height + poleHeight, b.z],
      poleHeight,
      alive: true,
    });
  }
}


// ========================================
// 11. 비행기 계층 구조
// frame 행렬은 자식에게 물려주고,
// scale은 그리기용 복사본(geometry)에만 적용해 자식에게 전달되지 않게 한다.
//
//   body ─┬─ 동체 / 기수 / 조종석 유리 / 엔진 불꽃
//         ├─ wingFrame (좌, 우) ─┬─ 날개
//         │                      ├─ aileronFrame ── 보조날개
//         │                      └─ cannonFrame ─── 포신, 포구(muzzle)
//         └─ tailFrame ─┬─ 수직 / 수평 꼬리날개
//                       └─ elevatorFrame ── 승강타
//
// 반환: parts([mesh, 행렬, 재질] 목록), body 행렬(카메라용), muzzles(레이저 발사 위치)
// ========================================
function buildAirplane() {
  const parts = [];
  const muzzles = [];

  // ---- body frame: 위치 -> yaw(Y) -> pitch(X) -> roll(Z) ----
  const body = mat4.create();
  mat4.translate(body, body, plane.position);
  mat4.rotateY(body, body, toRad(plane.yaw));
  mat4.rotateX(body, body, toRad(plane.pitch));
  mat4.rotateZ(body, body, toRad(plane.roll));

  // 동체: 길이 6 (z: -3 ~ 3), 폭 1.2, 높이 1
  parts.push([meshes.cube, childMatrix(body, [0, 0, 0], 0, [0.6, 0.5, 3.0]), materials.metal]);

  // 기수: 사각뿔 꼭짓점(+y)을 앞(-z)으로 눕힘 (X축 -90도)
  // 길이 1.5 -> 중심을 동체 앞면(z = -3)에서 0.75 더 앞으로
  parts.push([meshes.pyramid, childMatrix(body, [0, 0, -3.75], -90, [0.6, 0.75, 0.5]), materials.metal]);

  // 조종석 유리
  parts.push([meshes.cube, childMatrix(body, [0, 0.55, -1.0], 0, [0.38, 0.28, 1.0]), materials.glass]);

  // ---- 좌우 날개: side = -1(왼쪽), +1(오른쪽) ----
  for (const side of [-1, 1]) {
    // 날개 frame: 동체 옆면(x = ±0.6)에 붙은 날개 뿌리
    const wingFrame = childMatrix(body, [side * 0.6, -0.1, 0.4]);

    // 날개: 폭 5 (뿌리에서 바깥으로), 앞뒤 2, 두께 0.16
    parts.push([meshes.cube, childMatrix(wingFrame, [side * 2.5, 0, 0], 0, [2.5, 0.08, 1.0]), materials.metal]);

    // 보조날개 frame: 날개 뒷전(z = +1)을 힌지로 X축 회전
    // 왼쪽과 오른쪽이 반대로 움직여야 비행기가 기운다 -> side를 곱함
    const aileronFrame = childMatrix(wingFrame, [side * 3.3, 0, 1.0], side * plane.aileron);
    // 힌지에서 뒤로 0.3 이동한 곳이 보조날개 중심 -> 힌지가 앞쪽 모서리가 된다
    parts.push([meshes.cube, childMatrix(aileronFrame, [0, 0, 0.3], 0, [1.4, 0.05, 0.3]), materials.accent]);

    // 레이저 포신 frame: 날개 끝 아래
    const cannonFrame = childMatrix(wingFrame, [side * 4.6, -0.18, -0.6]);
    // 원기둥(y축)을 X축 -90도 회전해 앞(-z)을 향하게
    parts.push([meshes.cylinder, childMatrix(cannonFrame, [0, 0, -0.6], -90, [0.09, 0.9, 0.09]), materials.darkMetal]);
    // 포신 끝보다 조금 앞(z = -1.6)을 world 좌표로 변환 -> 레이저 발사 위치
    muzzles.push(transformPoint(cannonFrame, [0, 0, -1.6]));
  }

  // ---- 꼬리 ----
  const tailFrame = childMatrix(body, [0, 0, 2.5]);
  // 수직 꼬리날개
  parts.push([meshes.cube, childMatrix(tailFrame, [0, 0.85, 0.1], 0, [0.06, 0.75, 0.55]), materials.accent]);
  // 수평 꼬리날개
  parts.push([meshes.cube, childMatrix(tailFrame, [0, 0, 0.1], 0, [1.8, 0.05, 0.4]), materials.metal]);

  // 승강타 frame: 수평 꼬리날개 뒷전(z = 0.5)을 힌지로 회전
  // 기수를 올릴 때(elevator > 0) 뒷전이 위로 -> X축 음의 회전
  const elevatorFrame = childMatrix(tailFrame, [0, 0, 0.5], -plane.elevator);
  parts.push([meshes.cube, childMatrix(elevatorFrame, [0, 0, 0.2], 0, [1.8, 0.04, 0.2]), materials.accent]);

  // 엔진 불꽃: 시간에 따라 크기가 살짝 변함 (sin으로 0.85 ~ 1.15배)
  const flicker = 1.0 + 0.15 * Math.sin(performance.now() * 0.05);
  parts.push([meshes.cube, childMatrix(body, [0, 0, 3.02], 0, [0.42 * flicker, 0.32 * flicker, 0.03]), materials.exhaust]);

  return { body, parts, muzzles };
}


// ========================================
// 12. 카메라 
// 1: 후방 추적, 2: 조종석, 3: 관제탑
// ========================================
let cameraMode = 0;
const cameraNames = ['후방 추적', '조종석', '관제탑'];


// 현재 시점의 eye, view 행렬, projection 행렬 계산
// body: 비행기 body 행렬 (조종석 시점에서 사용)
function getCamera(body) {
  let eye;
  let target;
  let up;
  let fovy = 60;

  if (cameraMode === 0) {
    // ---- 후방 추적: roll을 뺀 yaw/pitch 좌표계 ----
    // 비행기가 기울어도 카메라는 기울지 않아 지평선이 안정적
    const heading = mat4.create();
    mat4.translate(heading, heading, plane.position);
    mat4.rotateY(heading, heading, toRad(plane.yaw));
    mat4.rotateX(heading, heading, toRad(plane.pitch));

    eye    = transformPoint(heading, [0, 4.5, 17]);    // 뒤로 17, 위로 4.5
    target = transformPoint(heading, [0, 1.5, -6]);    // 비행기 약간 앞
    up     = transformDirection(heading, [0, 1, 0]);

  } else if (cameraMode === 1) {
    // ---- 조종석: roll까지 포함된 body 좌표계 ----
    // 비행기가 기울면 카메라도 같이 기울어 지평선이 기울어 보인다
    eye    = transformPoint(body, [0, 1.05, -2.4]);    // 조종석 유리 앞, 기수 위
    target = transformPoint(body, [0, 0.9, -30]);      // 기수 방향 멀리
    up     = transformDirection(body, [0, 1, 0]);
    fovy = 70;                                          // 조종석은 넓게

  } else if (cameraMode === 2) {
    // ---- 관제탑: 고정된 위치에서 비행기를 바라봄 ----
    eye = [160, 300, 160];
    target = plane.position;
    up = [0, 1, 0];

    // 비행기가 멀어질수록 시야각을 좁혀 확대 (줌 렌즈)
    // 반지름 25인 영역이 화면에 꽉 차는 각도 = 2 × atan(25 / 거리)
    const distance = Math.hypot(
      target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]
    );
    fovy = clamp(2 * Math.atan(25 / distance) * 180 / Math.PI, 8, 60);
  }

  const viewMat = mat4.lookAt(mat4.create(), eye, target, up);
  const projMat = mat4.perspective(
    mat4.create(), toRad(fovy), canvas.width / canvas.height, 0.5, 1800
  );

  return { eye, viewMat, projMat };
}


// ========================================
// 13. 충돌 / 명중 판정
// ========================================

// 비행기를 반지름 PLANE_RADIUS의 구로 근사
// 충돌하면 이유 문자열, 아니면 null
function checkCollision() {
  const p = plane.position;
  const r = CONFIG.PLANE_RADIUS;

  // 바닥과 비행기 충돌 판정(구의 밑바닥이 바닥과 닿는지)
  if (p[1] - r <= 0) {
    return '지면에 충돌했습니다.';
  }

  // 무대 경계와 비행기 충돌 판정, 구의 가장 바깥 점이 하늘 반구에 닿음
  if (Math.hypot(p[0], p[1], p[2]) + r >= CONFIG.DOME_RADIUS) {
    return '무대 경계에 충돌했습니다.';
  }

  // 3) 빌딩: 상자(AABB) 위에서 구 중심에 가장 가까운 점까지의 거리
  for (const b of buildings) {
    const closest = [
      clamp(p[0], b.x - b.half, b.x + b.half),
      clamp(p[1], 0, b.height),
      clamp(p[2], b.z - b.half, b.z + b.half),
    ];
    const distance = Math.hypot(
      p[0] - closest[0], p[1] - closest[1], p[2] - closest[2]
    );
    if (distance <= r) {
      return '빌딩에 충돌했습니다.';
    }
  }

  return null;
}

// 레이저 점 p가 과녁 중심에서 반지름 이내인가 (구 판정)
function laserHitsTarget(p, t) {
  const c = t.center;
  return Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) <= CONFIG.TARGET_RADIUS;
}


// ========================================
// 14. 업데이트: 매 프레임 상태 변경 (dt = 지난 프레임 이후 경과 초)
// 순서: 입력 -> 비행기 자세 -> 이동 -> 레이저 발사 -> 레이저 이동/명중
//       -> 클리어 판정 -> 충돌 판정
// ========================================
function update(dt) {
  // ---- 입력: 눌림 = 1, 안 눌림 = 0 ----
  const pitchInput = (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0);
  const rollInput  = (keys['KeyA'] ? 1 : 0) - (keys['KeyD'] ? 1 : 0);

  // ---- W/S: 기수 위/아래 (누르는 동안 계속, 떼면 그 각도 유지) ----
  plane.pitch = clamp(
    plane.pitch + pitchInput * CONFIG.PITCH_RATE * dt,
    -CONFIG.MAX_PITCH,
    CONFIG.MAX_PITCH
  );

  // ---- A/D: 목표 기울기로 다가감, 떼면 목표가 0 -> 수평 복귀 ----
  const targetRoll = rollInput * CONFIG.MAX_ROLL;
  plane.roll = approach(plane.roll, targetRoll, CONFIG.ROLL_RATE * dt);

  // ---- 기울어진 만큼 선회 (최대 기울기일 때 TURN_RATE) ----
  plane.yaw += CONFIG.TURN_RATE * (plane.roll / CONFIG.MAX_ROLL) * dt;

  // ---- 조종면 애니메이션 (입력에 따라 꺾이고, 떼면 원위치) ----
  plane.aileron  = approach(plane.aileron,  rollInput * 25,  CONFIG.SURFACE_RATE * dt);
  plane.elevator = approach(plane.elevator, pitchInput * 20, CONFIG.SURFACE_RATE * dt);

  // ---- 앞 방향으로 전진 ----
  const forward = getForward(plane.yaw, plane.pitch);
  for (let k = 0; k < 3; k++) {
    plane.position[k] += forward[k] * CONFIG.FLIGHT_SPEED * dt;
  }

  // ---- 레이저 발사 ----
  laserCooldown -= dt;
  if (fireRequested && laserCooldown <= 0) {
    const { muzzles } = buildAirplane();   // 이동한 뒤의 최신 포구 위치
    for (const muzzle of muzzles) {
      lasers.push({
        position: [muzzle[0], muzzle[1], muzzle[2]],
        direction: forward,          // 발사 순간의 방향 고정 (이후 선회해도 직진)
        yaw: plane.yaw,
        pitch: plane.pitch,
        life: CONFIG.LASER_LIFE,
      });
    }
    laserCooldown = CONFIG.LASER_COOLDOWN;

    sounds.laser.currentTime = 0;    // 연속 발사 시 처음부터 다시 재생
    playSound(sounds.laser);
  }
  fireRequested = false;   // 쿨다운 중에 누른 요청은 버림

  // ---- 레이저 이동 / 소멸 / 명중 ----
  const laserSpeed = CONFIG.LASER_SPEED + CONFIG.FLIGHT_SPEED;
  for (const laser of lasers) {
    for (let k = 0; k < 3; k++) {
      laser.position[k] += laser.direction[k] * laserSpeed * dt;
    }
    laser.life -= dt;

    const p = laser.position;

    // 바닥 아래 또는 하늘 반구 밖 -> 소멸
    if (p[1] < 0 || Math.hypot(p[0], p[1], p[2]) > CONFIG.DOME_RADIUS) {
      laser.life = 0;
      continue;
    }

    // 과녁 명중 -> 과녁 제거 + 레이저 소멸
    for (const t of targets) {
      if (t.alive && laserHitsTarget(p, t)) {
        t.alive = false;
        hitCount++;
        laser.life = 0;
        break;
      }
    }
  }

  // 수명이 다한 레이저 제거 (반복 중에 지우지 않고 끝난 뒤 한 번에 정리)
  lasers = lasers.filter((laser) => laser.life > 0);

  // ---- 과녁을 모두 맞히면 클리어 (충돌 검사보다 먼저 -> 같은 프레임이면 클리어 우선) ----
  if (hitCount >= targets.length) {
    gameClear();
    return;
  }

  // ---- 충돌 확인 ----
  const crash = checkCollision();
  if (crash) {
    gameOver(crash);
  }
}


// ========================================
// 15. 그리기
// ========================================

// 재질 값을 shader uniform으로 전달
function setMaterial(material, uvScale) {
  gl.uniform3fv(loc.uColor, material.color);
  gl.uniform1i(loc.unlit, material.unlit ? 1 : 0);
  gl.uniform2fv(loc.uvScale, uvScale);

  // 값이 없는 재질(unlit 등)은 ?? 뒤의 기본값 사용
  gl.uniform1f(loc.ka, material.ka ?? 0.3);
  gl.uniform1f(loc.kd, material.kd ?? 0.7);
  gl.uniform1f(loc.ks, material.ks ?? 0.0);
  gl.uniform1f(loc.shininess, material.shininess ?? 1.0);

  if (material.texture) {
    gl.activeTexture(gl.TEXTURE0);                     // 0번 텍스처 유닛 선택
    gl.bindTexture(gl.TEXTURE_2D, material.texture);   // 그 유닛에 텍스처 연결
    gl.uniform1i(loc.colorMap, 0);                     // sampler는 0번 유닛을 읽어라
    gl.uniform1i(loc.useTexture, 1);
  } else {
    gl.uniform1i(loc.useTexture, 0);
  }
}


// 어떤 도형이든 같은 방식으로 그린다.
// uvScale: 텍스처 반복 횟수 [가로, 세로]
function drawMesh(mesh, modelMat, material, uvScale = [1, 1]) {
  bindMesh(mesh);
  setMaterial(material, uvScale);

  gl.uniformMatrix4fv(loc.modelMat, false, modelMat);

  gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
}

// 한 프레임 그리기
// 순서: 카메라 -> 하늘 -> 태양 -> 바닥 -> 잔디 -> 빌딩 -> 과녁 -> 비행기 -> 레이저
function render() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // ---- 비행기 계층을 먼저 계산 (카메라가 body 행렬을 사용) ----
  const airplane = buildAirplane();
  const camera = getCamera(airplane.body);

  gl.uniformMatrix4fv(loc.viewMat, false, camera.viewMat);
  gl.uniformMatrix4fv(loc.projMat, false, camera.projMat);
  gl.uniform3fv(loc.lightDir, sunDirection);
  gl.uniform3fv(loc.lightColor, sunColor);

  // ---- 하늘 반구: 단위 반구를 반지름만큼 균등 확대 ----
  const domeMat = mat4.create();
  mat4.scale(domeMat, domeMat, [CONFIG.DOME_RADIUS, CONFIG.DOME_RADIUS, CONFIG.DOME_RADIUS]);
  drawMesh(meshes.dome, domeMat, materials.sky);

  // ---- 태양: 태양 방향으로 반구 반지름의 0.9배 거리에 구 ----
  const sunMat = mat4.create();
  const sunDistance = CONFIG.DOME_RADIUS * 0.9;
  mat4.translate(sunMat, sunMat, [
    sunDirection[0] * sunDistance,
    sunDirection[1] * sunDistance,
    sunDirection[2] * sunDistance,
  ]);
  mat4.scale(sunMat, sunMat, [12, 12, 12]);
  drawMesh(meshes.sphere, sunMat, materials.sun);

  // ---- 바닥 (아스팔트) ----
  // 텍스처를 바닥 전체 폭 / 48번 반복
  const groundMat = mat4.create();
  mat4.scale(groundMat, groundMat, [CONFIG.GROUND_HALF, 1, CONFIG.GROUND_HALF]);
  const groundRepeat = 2 * CONFIG.GROUND_HALF / 48;
  drawMesh(meshes.quad, groundMat, materials.asphalt, [groundRepeat, groundRepeat]);

  // ---- 잔디 블록 (바닥과 겹치지 않게 0.1 위) ----
  for (const block of grassBlocks) {
    const m = mat4.create();
    mat4.translate(m, m, [block.x, 0.1, block.z]);
    mat4.scale(m, m, [CONFIG.BLOCK_HALF, 1, CONFIG.BLOCK_HALF]);
    drawMesh(meshes.quad, m, materials.grass, [4, 4]);
  }

  // ---- 빌딩 ----
  for (const b of buildings) {
    const m = mat4.create();
    // 큐브 y 범위가 -1 ~ 1이므로 높이의 절반만큼 올려 바닥에 세운다.
    mat4.translate(m, m, [b.x, b.height / 2, b.z]);
    mat4.scale(m, m, [b.half, b.height / 2, b.half]);

    // 빌딩마다 텍스처와 색이 다르므로 해당 재질을 복사해서 color만 바꾼다.
    const material = { ...materials.building[b.textures_num], color: b.color };

    // 가로 1번, 세로는 높이에 비례해 반복 (높이 14마다 한 번)
    drawMesh(meshes.buildingBox, m, material, [1, b.height / 14]);
  }

  // ---- 과녁 (옥상에 세워진 원판, 항상 비행기를 향함) ----
  const time = performance.now() / 1000;
  const R = CONFIG.TARGET_RADIUS;
  const rings = [
    [R,        materials.targetRed],
    [R * 0.66, materials.targetWhite],
    [R * 0.33, materials.targetRed],
  ];

  for (const t of targets) {
    if (!t.alive) continue;   // 맞힌 과녁은 그리지 않음
    const c = t.center;

    // 과녁 frame: 원판 중심으로 이동 -> 로컬 +z가 비행기를 향하도록 Y축 회전 (빌보드)
    // Ry(θ)는 (0,0,1)을 (sinθ, 0, cosθ)로 보내므로 θ = atan2(dx, dz)
    const dx = plane.position[0] - c[0];
    const dz = plane.position[2] - c[2];
    const frame = mat4.create();
    mat4.translate(frame, frame, c);
    mat4.rotateY(frame, frame, Math.atan2(dx, dz));

    // 원판 3겹: 원기둥(축 y)을 X축 90° 회전해 축을 z(앞뒤)로 눕힘
    // 큰 원판이 뒤, 작은 원판이 앞 (+z로 0.3씩) -> 같은 위치에 겹치는 면이 없음
    rings.forEach(([radius, material], i) => {
      drawMesh(meshes.cylinder,
        childMatrix(frame, [0, 0, i * 0.3], 90, [radius, 0.15, radius]), material);
    });

    // 기둥: 원판 중심에서 옥상까지, 원판 바로 뒤에
    const h = t.poleHeight;
    drawMesh(meshes.cylinder,
      childMatrix(frame, [0, -h / 2, -0.6], 0, [0.6, h / 2, 0.6]), materials.darkMetal);

    // 받침대: 옥상 위 납작한 상자
    drawMesh(meshes.cube,
      childMatrix(frame, [0, -h + 0.5, -0.6], 0, [3, 0.5, 3]), materials.darkMetal);

    // 표지: 원판 위에서 회전하며 위아래로 흔들림 (월드 기준, 빌보드 회전과 무관)
    const marker = mat4.create();
    mat4.translate(marker, marker, [c[0], c[1] + R + 8 + 2 * Math.sin(time * 2), c[2]]);
    mat4.rotateY(marker, marker, time * 2);
    mat4.rotateX(marker, marker, Math.PI);   // 뒤집기 (꼭짓점이 아래를 향함)
    mat4.scale(marker, marker, [4, 5, 4]);
    drawMesh(meshes.pyramid, marker, materials.marker);
  }

  // ---- 비행기 (buildAirplane이 계산한 부품 목록) ----
  for (const [mesh, matrix, material] of airplane.parts) {
    drawMesh(mesh, matrix, material);
  }

  // ---- 레이저 (붉고 얇은 원기둥) ----
  // 정점 기준 적용 순서: scale -> 눕히기 -> pitch -> yaw -> 위치
  for (const laser of lasers) {
    const m = mat4.create();
    mat4.translate(m, m, laser.position);
    mat4.rotateY(m, m, toRad(laser.yaw));
    mat4.rotateX(m, m, toRad(laser.pitch));
    mat4.rotateX(m, m, toRad(-90));      // 원기둥 y축 -> 진행 방향(-z)
    mat4.scale(m, m, [0.07, 2.2, 0.07]); // 굵기 0.14, 길이 4.4
    drawMesh(meshes.cylinder, m, materials.laser);
  }
}


// ========================================
// 16. HUD
// ========================================
const hud = document.getElementById('hud');

function updateHud() {
  // 방위: 북쪽(-z) = 0°, 시계 방향 증가. yaw+는 왼쪽 회전이므로 부호를 뒤집음
  let heading = (-plane.yaw) % 360;
  if (heading < 0) heading += 360;

  hud.textContent =
    `고도 ${plane.position[1].toFixed(0)}  |  ` +
    `방위 ${heading.toFixed(0)}°  |  ` +
    `기수 ${plane.pitch.toFixed(0)}°  |  ` +
    `기울기 ${plane.roll.toFixed(0)}°  |  ` +
    `시점 ${cameraNames[cameraMode]}  |  ` +
    `과녁 ${hitCount} / ${targets.length}`;
}


// ========================================
// 17. 게임 흐름 (게임 오버 / 클리어 / 재시작)
// ========================================

// 캔버스 아래 결과 패널 표시 (게임 오버와 클리어 공용)
function showResult(title, message, isClear) {
  const panel = document.getElementById('gameOver');
  document.getElementById('resultTitle').textContent = title;
  document.getElementById('gameOverReason').textContent = message;
  panel.classList.toggle('clear', isClear);   // 클리어면 초록색 스타일
  panel.style.display = 'block';
}

// 충돌 -> 게임 정지 + GAME OVER 패널
function gameOver(reason) {
  running = false;
  sounds.plane.pause();
  showResult('GAME OVER', `${reason} (과녁 ${hitCount} / ${targets.length})`, false);
}

// 과녁 전부 명중 -> 게임 정지 + GAME CLEAR 패널
function gameClear() {
  running = false;
  sounds.plane.pause();
  showResult('GAME CLEAR', `과녁 ${targets.length}개를 모두 맞혔습니다!`, true);
}

// 처음 시작과 다시하기에서 공통으로 사용하는 초기화
function resetGame() {
  generateCity();   // 빌딩 높이·색·텍스처, 과녁 위치 새로 랜덤

  plane.position = [...CONFIG.START_POSITION];
  plane.yaw = 0;
  plane.pitch = 0;
  plane.roll = 0;
  plane.aileron = 0;
  plane.elevator = 0;

  lasers = [];
  laserCooldown = 0;
  fireRequested = false;
  hitCount = 0;
  running = true;

  document.getElementById('gameOver').style.display = 'none';
}


// ========================================
// 18. 소리
// ========================================
const sounds = {
  plane : new Audio('sounds/airplane.mp3'),   // 엔진 소리 (반복)
  laser : new Audio('sounds/laser.mp3'),      // 레이저 발사음
}
sounds.plane.loop = true;

function playSound(audio) {
  audio.play().catch(() => {});
}

function startEngineSound() {
  if (running && sounds.plane.paused) playSound(sounds.plane);
}

// 탭이 숨겨지면 엔진 소리 정지, 돌아오면 게임 중일 때만 다시 재생
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    sounds.plane.pause();
  } else if (document.visibilityState === "visible" && running) {
    startEngineSound();
  }
});


// ========================================
// 19. 입력 (키보드 / 버튼)
// ========================================

// 키 상태 저장: 눌려 있으면 true (event.code 사용 -> 한글 입력 상태에서도 동작)
// 비행 조작(W/A/S/D)은 update()가 매 프레임 이 상태를 읽어서 처리한다.
const keys = {};

window.addEventListener('keydown', (event) => {
  keys[event.code] = true;
  startEngineSound();

  // ---- 한 번만 동작하는 키 ----
  if (event.code === 'KeyR') generateCity();                  // 도시 / 과녁 재생성

  // ---- 시점 전환 ----
  if (event.code === 'Digit1') cameraMode = 0;
  if (event.code === 'Digit2') cameraMode = 1;
  if (event.code === 'Digit3') cameraMode = 2;
  if (event.code === 'KeyC') cameraMode = (cameraMode + 1) % 3;


  // ---- Enter: 누른 순간에만 발사 요청 (누르고 있을 때의 자동 반복은 무시) ----
  if ((event.code === 'Enter' || event.code === 'NumpadEnter') && !event.repeat) {
    fireRequested = true;
  }

  // ---- 페이지 스크롤 등 브라우저 기본 동작 막기 ----
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter'].includes(event.code) ||
      event.code.startsWith('Arrow')) {
    event.preventDefault();
  }
});

window.addEventListener('keyup', (event) => {
  keys[event.code] = false;
});

// 창이 포커스를 잃으면 keyup이 오지 않으므로 모든 키를 해제
window.addEventListener('blur', () => {
  for (const code in keys) keys[code] = false;
});

// 다시하기 버튼
document.getElementById('restartButton').addEventListener('click', () => {
  resetGame();
  canvas.focus();   // 키 입력이 다시 게임으로 가도록 포커스 복귀
  startEngineSound(); 
});


// ========================================
// 20. 메인 루프 (시작)
// 매 프레임: dt 계산 -> update(게임 중일 때만) -> render -> HUD -> 다음 프레임 예약
// ========================================
let lastTime = performance.now();

function frame(now) {
  // ms -> 초. 탭 전환 등으로 시간이 크게 튀어도 최대 0.05초로 제한
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (running) {
    update(dt);   // 게임 오버 / 클리어면 상태 변화 정지
  }

  render();       // 멈춘 상태에서도 계속 그림 (시점 전환 가능)
  updateHud();

  requestAnimationFrame(frame);   // 다음 화면 갱신 직전에 다시 호출 예약
}

playSound(sounds.laser);
resetGame();                      // 첫 시작도 재시작과 같은 초기화
requestAnimationFrame(frame);
