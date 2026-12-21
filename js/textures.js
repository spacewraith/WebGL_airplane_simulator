'use strict';

// wrap: 텍스처 좌표가 0~1 밖으로 나갈 때의 처리 방식 (WebGL 상수)
//   gl.REPEAT          : 그대로 반복           (ABAB...)
//   gl.MIRRORED_REPEAT : 한 번씩 뒤집으며 반복 (A, 뒤집힌 A, A ...) -> 이음매가 덜 보임
//   gl.CLAMP_TO_EDGE   : 가장자리 색을 늘림 (반복 안 함, 하늘처럼 한 장만 씌울 때)
//
// 반복하는 텍스처는 멀리서 작게 보이므로 mipmap을 쓰고,
// CLAMP_TO_EDGE(한 장)는 mipmap 없이 LINEAR만 쓴다.
function setTextureParameters(wrap) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);

  if (wrap === gl.CLAMP_TO_EDGE) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  } else {
    // 축소될 때: mipmap 단계 2개 사이 + 텍셀 4개 사이를 모두 보간 (trilinear)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}

// defaultColor: [r, g, b] (0~255), imagePath: 이미지 경로
// wrap: gl.REPEAT / gl.MIRRORED_REPEAT / gl.CLAMP_TO_EDGE
// onLoad: 이미지 교체가 끝났을 때 호출할 함수 (선택)
function createTexture(defaultColor, imagePath, wrap, onLoad) {
  const texture = gl.createTexture();

  // 1) 1x1 기본색
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array([...defaultColor, 255])
  );
  setTextureParameters(wrap);

  // 2) 이미지 로드 후 교체
  const image = new Image();
  image.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // 이미지는 위쪽이 0행, 텍스처 좌표는 아래쪽이 v = 0 -> 세로로 뒤집어서 올림
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    setTextureParameters(wrap);   // 이미지가 바뀌었으니 mipmap도 다시 생성
    console.log(`텍스처 로드: ${imagePath}`);
    if (onLoad) onLoad();
  };
  image.onerror = () => {
    console.warn(`텍스처 로드 실패, 기본색 사용: ${imagePath}`);
  };
  image.src = imagePath;

  return texture;
}