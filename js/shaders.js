'use strict';

const vertexShaderSource = `#version 300 es

uniform mat4 modelMat, viewMat, projMat;
uniform vec2 uvScale;

layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 texCoord;

out vec3 v_worldPos;   // 조명 계산용 world 위치
out vec3 v_normal;
out vec2 v_texCoord;

void main() {
    vec4 worldPos = modelMat * vec4(position, 1.0);
    v_worldPos = worldPos.xyz;

    mat3 normalMat = transpose(inverse(mat3(modelMat)));
    v_normal = normalize(normalMat * normal);

    v_texCoord = texCoord * uvScale;

    gl_Position = projMat * viewMat * worldPos;
}
`;

const fragmentShaderSource = `#version 300 es

precision highp float;


// 재질
uniform vec3 uColor;
uniform sampler2D colorMap;
uniform bool useTexture;
uniform bool unlit;
uniform float ka;          // ambient 계수
uniform float kd;          // diffuse 계수
uniform float ks;          // specular 계수 
uniform float shininess;   // specular 지수 

// 태양 (directional light)
uniform vec3 lightDir;     // 표면 -> 태양 방향
uniform vec3 lightColor;
uniform vec3 eyePos;       // 카메라 world 위치

in vec3 v_worldPos;
in vec3 v_normal;
in vec2 v_texCoord;

out vec4 outColor;

void main() {
    vec3 n = normalize(v_normal);

    vec3 baseColor = uColor;
    if (useTexture) {
        baseColor *= texture(colorMap, v_texCoord).rgb;
    }

    if (unlit) {
        outColor = vec4(baseColor, 1.0);
        return;
    }

    vec3 l = normalize(lightDir);
    vec3 v = normalize(eyePos - v_worldPos);
    vec3 r = reflect(-l, n);

    float diffuse = max(dot(n, l), 0.0);

    float specular = 0.0;
    if (diffuse > 0.0) {
        specular = pow(max(dot(r, v), 0.0), shininess);
    }

    vec3 ambientTerm  = ka * baseColor;
    vec3 diffuseTerm  = kd * diffuse * baseColor * lightColor;
    vec3 specularTerm = ks * specular * lightColor;

    outColor = vec4(ambientTerm + diffuseTerm + specularTerm, 1.0);
}
`;