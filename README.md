# 전투기 시뮬레이터 게임

컴퓨터 그래픽스 Term Project (202212129 남재희, 2분반)

순수 JavaScript + WebGL2(GLSL ES 3.00)로 구현한 전투기 조종 게임입니다.
하늘 반구로 둘러싸인 도시 위를 비행하면서 빌딩 옥상에 세워진 과녁 10개를 레이저로 모두 맞히면 클리어합니다.
Three.js 등 렌더링 라이브러리와 외부 3D 모델은 사용하지 않았고, 행렬 계산에만 HW1에서 제공된 `gl-matrix`를 사용했습니다.

## 실행 방법

1. 프로젝트 폴더의 `index.html`을 Chrome 등 브라우저로 엽니다.
2. 텍스처 이미지가 보이지 않으면 로컬 웹 서버로 실행합니다.
   (`file://`로 열면 브라우저 보안 정책 때문에 이미지 텍스처를 불러오지 못할 수 있습니다.)
   - VS Code: `index.html`을 Live Server로 열기
   - 또는 프로젝트 폴더에서 `python -m http.server 8000` 실행 후 `http://localhost:8000` 접속
3. 엔진 소리는 브라우저 자동 재생 정책 때문에 페이지를 한 번 클릭하거나 키를 누른 뒤부터 재생될 수 있습니다.

## 조작 키

| 키 | 동작 |
|---|---|
| W / S | 기수를 위 / 아래로 (최대 ±80°) |
| A / D | 왼쪽 / 오른쪽으로 기울며 선회 (키를 떼면 수평 복귀) |
| Enter | 양 날개의 포구에서 레이저 발사 |
| 1 / 2 / 3 | 후방 추적 / 조종석 / 관제탑 시점 |
| C | 시점 순환 |

## 게임 규칙

- 전투기는 일정한 속도로 계속 전진합니다.
- 게임을 시작할 때마다 빌딩의 높이와 텍스처, 과녁의 위치가 랜덤으로 정해집니다.
- 레이저가 과녁에 맞으면 과녁이 사라지고, 과녁을 모두 맞히면 **GAME CLEAR**입니다.
- 지면, 빌딩, 하늘 경계(반구)에 닿으면 **GAME OVER**입니다.
- 결과 화면의 **다시하기** 버튼으로 새 도시에서 다시 시작합니다.
- 과녁 개수, 비행 속도, 도시 크기 등은 `js/main.js`의 `CONFIG`에서 바꿀 수 있습니다.

## 파일 구성

```
index.html             화면 구성 (캔버스, HUD, 결과 화면, 다시하기 버튼)
lib/gl-matrix-min.js   행렬 라이브러리 (HW1 제공)
js/geometry.js         기본 도형: 정육면체, 사각형 평면, 사각뿔, 원기둥, 구/반구
js/textures.js         텍스처 생성, wrapping / filtering(mipmap) 설정
js/shaders.js          Vertex / Fragment shader (Phong 조명, 텍스처)
js/main.js             장면 생성, 전투기 계층 구조, 입력, 카메라, 레이저, 충돌, 게임 진행
textures/              sky, asphalt, grass, building1~3 이미지
sounds/                airplane.mp3 (엔진), laser.mp3 (레이저 발사음)
```

## 필수 조건 적용 위치

| 조건 | 구현 |
|---|---|
| 1. 기본 도형으로 객체 구성 | `geometry.js` 기본 도형 → `main.js` `generateCity()`, `buildAirplane()`, `render()` |
| 2. 계층적 변환 | `main.js` `childMatrix()`, `buildAirplane()` (동체 → 날개 → 보조익 / 포구, 동체 → 꼬리 → 승강타) |
| 3. 키보드 입력 | `main.js` `keydown` / `keyup` 리스너, `update()` |
| 4. 이미지 텍스처링 | `textures.js` `setTextureParameters()` (하늘 CLAMP_TO_EDGE, 아스팔트 MIRRORED_REPEAT, 잔디·빌딩 REPEAT + mipmap), `main.js` `setMaterial()` |
| 5. 재질별 Phong 라이팅 | `shaders.js` fragment shader, `main.js` `materials` (재질별 ka / kd / ks / shininess) |
| 6. 시점 전환 | `main.js` `getCamera()` (후방 추적 / 조종석 / 관제탑) |
| 7. 자유 기능 | 충돌 판정과 게임 오버 / 다시하기, 효과음 |

## 외부 자료

- `gl-matrix`: HW1 제공 라이브러리 (행렬 / 벡터 계산)
- 잔디 텍스쳐: https://www.magnific.com/free-vector/seamless-green-grass-pattern_13187581.htm#fromView=keyword&page=1&position=3&uuid=21cb9318-0652-467e-849a-b46e0ff73251&track=ais_hybrid&query=Grass+texture
- 아스팔트 텍스처: https://www.magnific.com/free-photo/black-road-texture_946256.htm#fromView=keyword&page=1&position=0&uuid=4133378a-8f73-4b6f-bdd5-d95119f9fa55&track=ais_hybrid&query=Black+asphalt+texture
- 비행기 효과음: https://pixabay.com/ko/sound-effects/%EA%B8%B0%EC%88%A0-airplane-atmos-22955/
- 레이저 효과음: https://pixabay.com/sound-effects/search/laser/
