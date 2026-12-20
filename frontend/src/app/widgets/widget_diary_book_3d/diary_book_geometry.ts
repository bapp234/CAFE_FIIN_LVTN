import * as THREE from 'three';

export interface DiaryCurlParams {
  /** Độ trễ mép ngoài khi tờ giấy lật (radian, khuyến nghị 0.30 – 0.60) */
  readonly outerEdgeLag: number;
  /** Độ vồng parabol nhô lên trục Z ở giữa cú lật (khuyến nghị 0.40 – 0.80) */
  readonly archLift: number;
  /** Độ đậm bóng tối tại nếp gấp & gáy giấy khi lật (0.0 – 0.45) */
  readonly foldShadowStrength: number;
  /** Độ cong chéo ở góc dưới tờ giấy khi lật (0.0 – 0.35) */
  readonly cornerPeel: number;
}

/**
 * Tham số hình học uốn cong trang giấy chạy 100% trên GPU Vertex Shader (0% tải CPU).
 */
export function getDiaryCurlParams(): DiaryCurlParams {
  return {
    outerEdgeLag: 0.48,
    archLift: 0.62,
    foldShadowStrength: 0.24,
    cornerPeel: 0.22,
  };
}

/**
 * Tạo lưới giấy chuẩn hóa với gáy sổ tại x = 0 -> pageWidth.
 * Chia 26x6 phân đoạn chạy 100% trên GPU (1 geometry dùng chung cho tất cả các tờ).
 */
export function createDiarySheetGeometry(
  pageWidth: number,
  pageHeight: number,
  segmentsX = 26,
  segmentsY = 6,
): THREE.PlaneGeometry {
  const geom = new THREE.PlaneGeometry(pageWidth, pageHeight, segmentsX, segmentsY);
  geom.translate(pageWidth / 2, 0, 0);
  return geom;
}

const PAGE_VERTEX_SHADER = /* glsl */ `
  uniform float uFlip;
  uniform float uPageWidth;
  uniform float uBaseZ;
  uniform float uLag;
  uniform float uArch;
  uniform float uCorner;

  varying vec2 vUv;
  varying float vShade;

  const float PI = 3.14159265359;

  void main() {
    vUv = uv;

    // u = 0 tại gáy sổ (bám chặt tuyệt đối), u = 1 tại mép ngoài tờ giấy
    float u = clamp(position.x / uPageWidth, 0.0, 1.0);
    float t = clamp(uFlip, 0.0, 1.0);

    // Đường cong mượt hình chuông cho lực uốn ở giữa cú lật
    float bend = sin(t * PI);

    // Góc dưới (uv.y = 0) nhấc sớm hơn mép trên (uv.y = 1) như tay người lật trang thật
    float cornerLead = bend * uCorner * u * (0.5 - uv.y);
    float localT = clamp(t + cornerLead * 0.28, 0.0, 1.0);
    float localBend = sin(localT * PI);

    // Mép ngoài cong trễ mượt theo lực cản không khí
    float lag = localBend * uLag * pow(u, 1.4);
    float theta = clamp(localT * PI - lag, 0.0, PI);

    float radius = position.x;
    float archLift = localBend * sin(u * PI) * uArch;
    float cornerZ = bend * pow(u, 1.8) * (0.5 - uv.y) * uCorner * 0.7;

    vec3 pos = vec3(
      radius * cos(theta),
      position.y,
      radius * sin(theta) + archLift + cornerZ + uBaseZ
    );

    // Bóng đổ tự nhiên tại khe gáy & lưng cong của tờ giấy khi lật
    float spineAo = smoothstep(0.0, 0.14, u);
    float curveShade = localBend * sin(u * PI);
    vShade = mix(0.86, 1.0, spineAo) * (1.0 - curveShade * 0.15);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const PAGE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uMirrorX;
  uniform float uShadowStrength;
  uniform float uFlip;

  varying vec2 vUv;
  varying float vShade;

  const float PI = 3.14159265359;

  void main() {
    vec2 sampleUv = vec2(uMirrorX > 0.5 ? (1.0 - vUv.x) : vUv.x, vUv.y);
    vec4 tex = texture2D(uMap, sampleUv);

    float bend = sin(clamp(uFlip, 0.0, 1.0) * PI);
    float dynamicDarken = 1.0 - bend * uShadowStrength * 0.42;
    vec3 color = tex.rgb * vShade * dynamicDarken;

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createPageCurlMaterial(
  side: THREE.Side,
  mirrorX: boolean,
  pageWidth: number,
  curl: DiaryCurlParams,
  fallbackTexture: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side,
    vertexShader: PAGE_VERTEX_SHADER,
    fragmentShader: PAGE_FRAGMENT_SHADER,
    uniforms: {
      uMap: { value: fallbackTexture },
      uFlip: { value: 0 },
      uPageWidth: { value: pageWidth },
      uBaseZ: { value: 0 },
      uLag: { value: curl.outerEdgeLag },
      uArch: { value: curl.archLift },
      uCorner: { value: curl.cornerPeel },
      uMirrorX: { value: mirrorX ? 1.0 : 0.0 },
      uShadowStrength: { value: curl.foldShadowStrength },
    },
  });
}
