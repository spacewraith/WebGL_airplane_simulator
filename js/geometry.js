'use strict';

// ----------------------------------------------------------------------------
// 벡터 유틸리티
// ----------------------------------------------------------------------------
function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize3(v) {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}

// ============================================================================
// 도형 데이터
// 모든 도형 함수는 같은 형식을 반환한다:
//   { positions, normals, texCoords, indices }
// 그래서 main.js의 createMesh()가 도형 종류와 상관없이 처리할 수 있다.
// ============================================================================

function toMeshData(positions, normals, texCoords, indices) {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    texCoords: new Float32Array(texCoords),
    indices: new Uint16Array(indices),
  };
}

function createCube(sideOnlyUV = false) {
  const positions = [
    // front (+z)
    -1, -1,  1,   1, -1,  1,   1,  1,  1,  -1,  1,  1,
    // right (+x)
     1, -1,  1,   1, -1, -1,   1,  1, -1,   1,  1,  1,
    // back (-z)
     1, -1, -1,  -1, -1, -1,  -1,  1, -1,   1,  1, -1,
    // left (-x)
    -1, -1, -1,  -1, -1,  1,  -1,  1,  1,  -1,  1, -1,
    // top (+y)
    -1,  1,  1,   1,  1,  1,   1,  1, -1,  -1,  1, -1,
    // bottom (-y)
    -1, -1, -1,   1, -1, -1,   1, -1,  1,  -1, -1,  1,
  ];

  const faceNormals = [
    [0, 0, 1],    // front
    [1, 0, 0],    // right
    [0, 0, -1],   // back
    [-1, 0, 0],   // left
    [0, 1, 0],    // top
    [0, -1, 0],   // bottom
  ];

  const normals = [];
  const texCoords = [];
  const indices = [];

  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      normals.push(...faceNormals[face]);
    }

    // face 4 = top, face 5 = bottom
    if (sideOnlyUV && face >= 4) {
      texCoords.push(0, 0,  0, 0,  0, 0,  0, 0);
    } else {
      texCoords.push(0, 0,  1, 0,  1, 1,  0, 1);
    }

    const base = face * 4;
    indices.push(base, base + 1, base + 2,  base, base + 2, base + 3);
  }

  return toMeshData(positions, normals, texCoords, indices);
}

// ----------------------------------------------------------------------------
// XZ 평면 사각형 (y = 0, x와 z는 -1 ~ 1, 법선 +y)
// 바닥과 잔디 블록에 사용한다. modelMat의 scale로 원하는 크기로 늘린다.
// ----------------------------------------------------------------------------
function createQuad() {
  const positions = [
    -1, 0,  1,    // 앞 왼쪽
     1, 0,  1,    // 앞 오른쪽
     1, 0, -1,    // 뒤 오른쪽
    -1, 0, -1,    // 뒤 왼쪽
  ];
  const normals = [
    0, 1, 0,   0, 1, 0,   0, 1, 0,   0, 1, 0,
  ];
  const texCoords = [
    0, 0,   1, 0,   1, 1,   0, 1,
  ];
  const indices = [0, 1, 2,  0, 2, 3];

  return toMeshData(positions, normals, texCoords, indices);
}

// ----------------------------------------------------------------------------
// 구 / 반구 (HW2 Task1 createSphere 확장)
//   theta: 북극(0)에서 아래로 내려가는 각도 (위도)
//   phi  : 한 바퀴 도는 각도 (경도)
//   maxTheta = PI   -> 완전한 구
//   maxTheta = PI/2 -> 위쪽 반구
// ----------------------------------------------------------------------------
function createSphere(latitudeBands, longitudeBands, maxTheta = Math.PI) {
  const positions = [];
  const normals = [];
  const texCoords = [];
  const indices = [];

  for (let latitude = 0; latitude <= latitudeBands; latitude++) {
    const theta = latitude * maxTheta / latitudeBands;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let longitude = 0; longitude <= longitudeBands; longitude++) {
      const phi = longitude * 2 * Math.PI / longitudeBands;

      // 구면 좌표 -> 직교 좌표 (반지름 1)
      const x = Math.cos(phi) * sinTheta;
      const y = cosTheta;
      const z = Math.sin(phi) * sinTheta;

      // 단위 구에서는 위치 벡터 = 바깥 방향 법선
      positions.push(x, y, z);
      normals.push(x, y, z);

      // 경도 -> u, 위도 -> v (위쪽 꼭대기가 v = 1)
      texCoords.push(1 - longitude / longitudeBands, 1 - latitude / latitudeBands);
    }
  }

  // 인접한 정점 4개(first, first+1, second, second+1)를 삼각형 2개로 연결
  for (let latitude = 0; latitude < latitudeBands; latitude++) {
    for (let longitude = 0; longitude < longitudeBands; longitude++) {
      const first = latitude * (longitudeBands + 1) + longitude;
      const second = first + longitudeBands + 1;

      indices.push(first, first + 1, second);
      indices.push(second, first + 1, second + 1);
    }
  }

  return toMeshData(positions, normals, texCoords, indices);
}

// ----------------------------------------------------------------------------
// 사각뿔 (꼭짓점 (0,1,0), 밑면 y = -1, 밑면 한 변 길이 2)
// 옆면 법선 = 두 모서리 벡터의 외적 (면에 수직)
// ----------------------------------------------------------------------------
function createPyramid() {
  const apex = [0, 1, 0];
  const base = [
    [-1, -1,  1],
    [ 1, -1,  1],
    [ 1, -1, -1],
    [-1, -1, -1],
  ];

  const positions = [];
  const normals = [];
  const texCoords = [];
  const indices = [];

  // 옆면 4개: (base[i], base[i+1], apex)
  for (let i = 0; i < 4; i++) {
    const a = base[i];
    const b = base[(i + 1) % 4];
    const edge1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const edge2 = [apex[0] - a[0], apex[1] - a[1], apex[2] - a[2]];
    const n = normalize3(cross3(edge1, edge2));

    const start = positions.length / 3;
    positions.push(...a, ...b, ...apex);
    normals.push(...n, ...n, ...n);
    texCoords.push(0, 0,  1, 0,  0.5, 1);
    indices.push(start, start + 1, start + 2);
  }

  // 밑면 (법선 -y)
  const start = positions.length / 3;
  positions.push(...base[3], ...base[2], ...base[1], ...base[0]);
  for (let k = 0; k < 4; k++) normals.push(0, -1, 0);
  texCoords.push(0, 0,  1, 0,  1, 1,  0, 1);
  indices.push(start, start + 1, start + 2,  start, start + 2, start + 3);

  return toMeshData(positions, normals, texCoords, indices);
}

// ----------------------------------------------------------------------------
// 원기둥 (y축 방향, y = -1 ~ 1, 반지름 1)
// 옆면 법선 = (cos, 0, sin) / 뚜껑 법선 = ±y
// ----------------------------------------------------------------------------
function createCylinder(segments) {
  const positions = [];
  const normals = [];
  const texCoords = [];
  const indices = [];

  // 옆면: 각도마다 아래/위 정점 2개
  for (let i = 0; i <= segments; i++) {
    const angle = i * 2 * Math.PI / segments;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const u = i / segments;

    positions.push(x, -1, z,   x, 1, z);
    normals.push(x, 0, z,   x, 0, z);
    texCoords.push(u, 0,   u, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;      // 아래
    const b = a + 1;      // 위
    const c = a + 2;      // 다음 아래
    const d = a + 3;      // 다음 위
    indices.push(a, b, d,  a, d, c);
  }

  // 위(+1) / 아래(-1) 뚜껑: 중심점 + 테두리를 부채꼴로 연결
  for (const side of [1, -1]) {
    const center = positions.length / 3;
    positions.push(0, side, 0);
    normals.push(0, side, 0);
    texCoords.push(0.5, 0.5);

    for (let i = 0; i <= segments; i++) {
      const angle = i * 2 * Math.PI / segments;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      positions.push(x, side, z);
      normals.push(0, side, 0);
      texCoords.push(0.5 + 0.5 * x, 0.5 + 0.5 * z);
    }
    for (let i = 0; i < segments; i++) {
      const a = center + 1 + i;
      const b = a + 1;
      if (side > 0) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  }

  return toMeshData(positions, normals, texCoords, indices);
}