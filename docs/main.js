/*
 * 背景の動く絵（WebGL2）
 * 場面1 水面 → 場面2 ラメの布 → 場面3 濡れたガラス越しの花
 * スクロール位置に合わせて切り替わる。
 * まずは下の SETTINGS を変えてみてください。色はシェーダー内の「〜の色」とある行で変えられます。
 */
(() => {
  const SETTINGS = {
    speed: 1, // 動きの速さ。0.5で半分
    ripple: 1, // 波紋の強さ。0でなし
    introMs: 1800, // 最初に白から現れるまでの時間（ミリ秒）
    maxPixelRatio: 1.75, // 描画の細かさの上限。重いときは下げる
    waterDepth: [2.02, 2.12, 2.23], // 赤・緑・青の光が届く深さ。差を広げると虹色が強くなる
  };
  const cv = document.getElementById("background"),
    gl = cv.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const WAVES = `
// AMP 波の高さ / KS 波の細かさ / EX 細かい波の弱まり方
#ifndef AMP
#define AMP .145
#define KS 1.5
#define EX 1.75
#endif
uniform float t;
uniform vec4 rip[6];
const int NW = 13;
const vec4 W[13] = vec4[13](vec4(.92, .39, 1.35, .0), vec4(-.55, .83, 1.7, 1.3), vec4(.17, -.98, 2.1, 4.1),
                            vec4(-.97, -.22, 2.5, 2.2), vec4(.64, .77, 3.0, 5.3), vec4(-.80, .60, 3.5, .7),
                            vec4(.99, -.12, 4.1, 3.4), vec4(-.33, -.94, 4.7, 1.9), vec4(.45, -.89, 5.5, 4.8),
                            vec4(-.99, .10, 6.3, 2.9), vec4(.71, .70, 7.4, .4), vec4(-.60, .80, 8.7, 3.9),
                            vec4(.08, .99, 10.2, 5.9));
// 点 p での水面の傾き g と、曲がり具合 H = (xx, yy, xy)
void surf(vec2 p, out vec2 g, out vec3 H) {
  g = vec2(0.);
  H = vec3(0.);
  p += .16 * sin(p.yx * vec2(1.1, 1.4) + vec2(.13, -.11) * t + vec2(.4, 2.));
  for (int i = 0; i < NW; i++) {
    vec4 w = W[i];
    w.z *= KS;
    float a = AMP / pow(w.z, EX), f = dot(w.xy, p) * w.z + t * .42 * sqrt(w.z) + w.w, s = sin(f), c = cos(f);
    g += w.xy * (a * w.z * c);
    H -= vec3(w.x * w.x, w.y * w.y, w.x * w.y) * (a * w.z * w.z * s);
  }
  for (int i = 0; i < 6; i++) {
    float q = t - rip[i].z;
    if (rip[i].w > 0. && q < 5.) {
      vec2 d = p - rip[i].xy;
      float r = length(d) + 1e-3;
      vec2 n = d / r;
      float R = q * .62, z = (r - R) / .24,
            e = rip[i].w * exp(-z * z) * exp(-q * .9) * smoothstep(0., .25, q), k = 17., f = k * (r - R);
      float f1 = e * (-sin(f) * k), f2 = e * (-cos(f) * k * k);
      g += n * f1 * .0011;
      H += (vec3(n.x * n.x, n.y * n.y, n.x * n.y) * f2 + vec3(n.y * n.y, n.x * n.x, -n.x * n.y) * f1 / r) *
           .0011;
    }
  }
}
`;
  const VS_FULL = `#version 300 es
in vec2 p;
void main() {
  gl_Position = vec4(p, 0., 1.);
}
`;
  // 頂点1つが太陽の光1本。水面で曲がって水底に届く位置へ動かす
  const VS_C = `#version 300 es
precision highp float;
in vec2 p;
uniform vec2 ext;
uniform float D;
out vec2 s;
${WAVES}

void main() {
  s = p * ext * 1.35;
  vec2 g;
  vec3 H;
  surf(s, g, H);
  gl_Position = vec4((s + D * g) / (ext * 1.12), 0., 1.);
}
`;
  const FS_C = `#version 300 es
precision highp float;
in vec2 s;
out vec4 o;
uniform float D, gain;
${WAVES}

void main() {
  vec2 g;
  vec3 H;
  surf(s, g, H);
  float d = (1. + D * H.x) * (1. + D * H.y) - D * D * H.z * H.z;
  o = vec4(gain / (abs(d) + .055));
}
`;
  const LIB = `
float h1(vec2 p) {
  p = fract(p * vec2(.1031, .1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 97.31);
}
vec2 h2(vec2 p) {
  return vec2(h1(p), h1(p + 37.7));
}
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
}
float fb(vec2 p) {
  float a = .5, s = 0.;
  for (int i = 0; i < 4; i++) {
    s += a * n2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    a *= .5;
  }
  return s;
}
vec3 film(float x) {
  return .5 + .5 * cos(6.2832 * (x + vec3(0., .33, .67)));
}
// パステルの虹（水色→青紫→ピンク→淡い黄色）
vec3 holo(float x) {
  x = fract(x) * 4.;
  vec3 a = vec3(.70, .93, 1.), b = vec3(.84, .80, 1.), c = vec3(1., .80, .92), d = vec3(1., .95, .82);
  float f = smoothstep(0., 1., fract(x));
  return x < 1. ? mix(a, b, f) : x < 2. ? mix(b, c, f) : x < 3. ? mix(c, d, f) : mix(d, a, f);
}
mat2 R(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
`;
  const FS_F = `#version 300 es
precision highp float;
out vec4 o;
const float PI = 3.14159;
${LIB}

uniform vec2 res;
// 花の絵。最初に1回だけ描いて、ガラス越しにぼかして使う
vec3 petal(vec3 col, vec2 q, float r, float an, float len, float wid, float sd, vec3 base, vec3 deep,
           float dk) {
  vec2 d = q * mat2(cos(an), -sin(an), sin(an), cos(an)) / r;
  float x = d.x / len, y = d.y / wid;
  float wob = .050 * sin(atan(y, x - .5) * 3. + sd * 3.) + .030 * sin(atan(y, x - .5) * 5. + sd * 7.) +
              .012 * sin(atan(y, x - .5) * 11. + sd * 5.);
  float s = length(vec2((x - .50) / .52, y * (1.06 - .22 * x))) + wob;
  col *= mix(vec3(1.), vec3(.80, .70, .75),
             smoothstep(1.45, .95, s) * step(.95, s) * smoothstep(-.1, .3, x) * .85);
  if (s < 1.) {
    float m = smoothstep(1., .955, s);
    float curl = smoothstep(.62, .98, s) * smoothstep(.1, .6, x);
    vec3 c = mix(deep, base, smoothstep(-.10, .85, x + .06 * sin(y * 3. + sd)));
    c = mix(c, vec3(1., .985, .98), curl * .55);
    c *= 1. - .10 * (.5 + .5 * y) * smoothstep(1., .2, s) -
         .08 * smoothstep(.75, .55, s) * smoothstep(.35, .60, s);
    c *= 1. - .018 * sin(y * 26. + sd * 5.);
    c *= 1. - dk;
    col = mix(col, c, m);
  }
  return col;
}
vec3 fl(vec2 u, vec2 c, float r, float sd, vec3 base, vec3 deep, vec3 col) {
  vec2 q = u - c;
  if (length(q) > r * 1.4)
    return col;
  q *= R(sd * 1.7);
  q.y *= 1.08 + .25 * h1(vec2(sd, 3.));
  col *= 1. - .12 * smoothstep(1.35, .6, length(q) / r);
  for (int j = 0; j < 7; j++) {
    float k = float(j);
    int n = j < 2 ? 5 : j < 4 ? 4 : 3;
    float sc = 1. - k * .132;
    for (int i = 0; i < 5; i++) {
      if (i >= n)
        break;
      float an = 6.2832 * (float(i) + .5 * k + .45 * h1(vec2(sd + k, float(i)))) / float(n) + k * .6;
      float lv = h1(vec2(float(i) * 1.7, sd * 3. + k));
      col =
          petal(col, q, r, an + (j < 2 ? .5 * (lv - .5) : 0.), sc * (j < 2 ? .70 + .62 * lv : .84 + .28 * lv),
                sc * (j < 2 ? .50 + .16 * lv : .60 + .07 * k), sd + k * 3. + float(i), base, deep, k * .018);
    }
  }
  return col;
}
void main() {
  vec2 u = gl_FragCoord.xy / res * 1.4;
  vec3 c = mix(vec3(.36, .31, .35), vec3(.54, .52, .63), smoothstep(.3, .7, fb(u * 2.6 + 2.)));
  c = mix(c, vec3(.40, .42, .35), smoothstep(.48, .72, fb(u * 3.4 + 9.)) * .7);
  c = mix(c, vec3(.62, .42, .45), smoothstep(.55, .75, fb(u * 2. + 21.)) * .6);
  // 花の色（pk/pd ピンク、wh/wd 白、lv/ld 青紫、pc/pe ピーチ。前が花びら、後ろが奥の色）
  vec3 pk = vec3(.95, .85, .87), pd = vec3(.76, .52, .57), wh = vec3(.95, .93, .94), wd = vec3(.74, .66, .72),
       lv = vec3(.80, .83, .95), ld = vec3(.48, .52, .72), pc = vec3(.95, .82, .78), pe = vec3(.74, .43, .41);
  for (int i = 0; i < 30; i++) {
    float k = float(i);
    vec2 q = vec2(h1(vec2(k, 1.)), h1(vec2(k, 5.))) * 1.5 - .05;
    c = fl(u, q, .075 + .035 * h1(vec2(k, 9.)), k + 20., lv, ld, c);
  }
  for (int i = 0; i < 30; i++) {
    float k = float(i), row = floor(k / 5.);
    vec2 q = vec2((mod(k, 5.) + .5 * mod(row, 2.) + .1) * .31, (row + .35) * .255) +
             (vec2(h1(vec2(k, 3.)), h1(vec2(k, 7.))) - .5) * .13;
    float z = h1(vec2(k, 11.));
    if (z > .82)
      continue;
    float w = fract(k * .382 + .1);
    vec3 A = w < .36   ? pk
             : w < .62 ? wh
             : w < .86 ? pc
                       : lv,
         B = w < .36   ? pd
             : w < .62 ? wd
             : w < .86 ? pe
                       : ld;
    c = fl(u, q, .17 + .10 * h1(vec2(k, 13.)), k + 2., A, B, c);
  }
  o = vec4(c, 1.);
}
`;
  const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 res, ext, tilt;
uniform float dp, s1, s2, open, cs;
uniform sampler2D cau, flo;
${LIB}

${WAVES}

#define T0 1.
#define T1 .3
// ===== 場面1：水面 =====
vec3 water(vec2 p, vec2 px) {
  vec2 g;
  vec3 H;
  surf(p, g, H);
  // 光を集めるには細かすぎるさざ波。見え方だけをゆがめる
  vec2 f = vec2(0.);
  float a = .034, k = 14.;
  vec2 q = p + g * .9;
  for (int i = 0; i < 5; i++) {
    float an = float(i) * 2.4 + .7;
    vec2 d = vec2(cos(an), sin(an));
    f += d * cos(dot(d, q) * k + t * (1.1 + .25 * float(i)) + 3. * n2(q * 1.7 + float(i))) * a;
    k *= 1.32;
    a *= .82;
  }
  vec2 G = g + f * (.15 + 1.3 * smoothstep(.35, .75, n2(p * .9 + 4.)));
  vec2 v = p + G * .42;
  vec2 e = 1. / (ext * 1.12);
  vec2 ds = G * .085;
  vec3 c = vec3(0.);
  float b = 2.6 * dp / min(res.x, res.y) * 3.1;
  for (int i = 0; i < 6; i++) {
    float an = float(i) * 1.0472 + h1(px) * 1.0472;
    vec2 j = vec2(cos(an), sin(an)) * b * (.45 + .55 * mod(float(i), 2.));
    c += vec3(texture(cau, (v + ds + j) * e * .5 + .5).r, texture(cau, (v + j) * e * .5 + .5).g,
              texture(cau, (v - ds + j) * e * .5 + .5).b);
  }
  c *= cs / 6.;
  vec3 glow = textureLod(cau, v * e * .5 + .5, 4.5).rgb * cs;
  float dl = fb(p * .55 + vec2(.02 * t, 1.7)), pk = fb(p * .8 + 6.);
  // 水の色（濃い青、薄い青、砂の色）
  vec3 deep = mix(vec3(.44, .65, .75), vec3(.66, .78, .83), smoothstep(.28, .62, dl));
  deep = mix(deep, vec3(.80, .79, .82), smoothstep(.40, .75, pk) * .85);
  // 均一な光は青のまま、集まった光の線だけ白く飛ばす
  float gl = dot(glow, vec3(.333));
  vec3 th = 1. - exp(-max(c - .95, 0.) * .34);
  vec3 col = deep * (.80 + .16 * min(gl, 1.8)) + vec3(.045, .05, .055) * min(gl, 2.);
  col = mix(col, vec3(1.), th * .90);
  col += smoothstep(3., 8., c) * .16;
  // 斜面にたまる、油膜のような虹色
  float fm = smoothstep(.42, .66, fb(p * .85 + vec2(3. + .015 * t, .4) + g * .5));
  vec3 ir = holo(length(g + vec2(.25, .1)) * 2.6 + dl * 1.3 + .16 * p.y + .02 * t);
  col = mix(col, ir * (.80 + .24 * min(gl, 1.2)), fm * .62);
  col = mix(col, vec3(1.), th * fm * .7);
  // 水面に映る空と太陽
  vec3 n = normalize(vec3(-G * 1.5, 1.));
  float fr = pow(clamp(1. - n.z, 0., 1.), 1.2);
  col = mix(col, vec3(.93, .96, 1.), clamp(fr * 1.5, 0., .55));
  vec3 L = normalize(vec3(-.20 + tilt.x * .12, .30 + tilt.y * .12, 1.));
  float sp = max(dot(n, L), 0.);
  col += vec3(1., .99, .97) * pow(sp, 2600.) * .7;
  return col;
}
// ===== 場面2：ラメの布 =====
float fold(vec2 p, out vec2 q) {
  q = p;
  float s = 0.;
  for (int i = 1; i < 5; i++) {
    float k = float(i);
    q += vec2(.62 / k * sin(k * 1.15 * q.y + .09 * t + k * 1.7),
              .40 / k * cos(k * .95 * q.x - .07 * t + k * .9));
  }
  float a = q.x * 1.55 + q.y * .5, b = q.x * 2.7 - q.y * 1.1 + 1.2;
  float r1 = 1. - abs(sin(a)), r2 = 1. - abs(sin(b));
  r1 = 1. - sqrt(1. - r1 * r1 * .955);
  r2 = 1. - sqrt(1. - r2 * r2 * .95);
  return .78 * (.5 + .5 * sin(a * 2. - 1.2)) + .30 * sin(b) * .5 + .62 * r1 + .22 * r2;
}
vec3 silk(vec2 p, vec2 px) {
  vec2 q, q2, sp = R(.62) * p * .62 + vec2(.3, .9);
  float e = .010, h = fold(sp, q);
  vec2 g = vec2(fold(sp + vec2(e, 0.), q2) - h, fold(sp + vec2(0., e), q2) - h) / e;
  g = g * R(.62) * .62;
  // となりのひだにさえぎられた影
  vec2 ld = normalize(vec2(-.55, .62));
  float oc = 0.;
  for (int i = 1; i < 6; i++) {
    float k = float(i) * .085;
    oc = max(oc, (fold(sp + R(.62) * ld * k * .62, q2) - h - k * .62) / (.22 + k));
  }
  float sh = 1. - smoothstep(.0, 1.1, oc) * .75;
  vec3 n = normalize(vec3(-g, 1.));
  vec3 L = normalize(vec3(-.55, .62, .58)), L2 = normalize(vec3(.75, -.30, .45));
  float d = clamp(dot(n, L) * sh, 0., 1.), d2 = max(dot(n, L2), 0.);
  float sheer = pow(1. - n.z, 1.5);
  // 布の色（影、中間、明るい面、照り返し）
  vec3 c = mix(vec3(.42, .47, .60), vec3(.74, .70, .76), smoothstep(.05, .55, d));
  c = mix(c, vec3(.95, .90, .90), smoothstep(.48, .95, d));
  c = mix(c, vec3(.93, .80, .75), d2 * d2 * .50);
  c += vec3(1., .97, .95) * pow(max(dot(n, normalize(L + vec3(0, 0, 1))), 0.), 30.) * .22 * sh;
  c += vec3(.20, .21, .26) * sheer * sh * .8;
  c = mix(c, c * (.55 + .55 * holo(h * .8 + d * 1.1 + q.x * .1)), .35 + .45 * clamp(sheer * 2., 0., 1.));
  c *= .965 + .07 * h1(floor(px / dp * 1.2));
  // ラメ。1粒ずつ向きが違い、光と角度が合った瞬間に光る
  for (int k = 0; k < 3; k++) {
    float s = (k == 0 ? 2.3 : k == 1 ? 4.2 : 8.) * dp;
    vec2 u = R(.4 + float(k)) * px / s + float(k) * 91.;
    vec2 i = floor(u), r = h2(i);
    vec2 fp = u - i - .5 - (r - .5) * .5;
    float b = h1(i + 5.5);
    float ph = r.x * 6.283 + t * (.5 + r.y * .8) + dot(g, vec2(2., 1.5)) + dot(tilt, r) * 5.;
    float fla = pow(.5 + .5 * cos(ph), k == 0 ? 14. : k == 1 ? 34. : 90.);
    float dens = (.30 + .90 * smoothstep(.25, .85, d)) * (.45 + .75 * smoothstep(.34, .62, fb(p * 1.7 + 2.)));
    float ds = smoothstep(k == 0 ? .6 : .42, k == 0 ? .2 : .05, length(fp));
    vec3 hue = mix(vec3(1.), holo(b + r.x) * holo(b + r.x), k == 0 ? .5 : .8);
    c += hue * fla * ds * dens *
         (k == 0   ? .42
          : k == 1 ? .75
                   : 1.25) *
         step(k == 2   ? .60
              : k == 1 ? .30
                       : .0,
              b);
  }
  return c;
}
// ===== 場面3：濡れたガラス越しの花 =====
vec3 F(vec2 u, float l) {
  return textureLod(flo, u, l).rgb;
}
vec3 FB(vec2 u, float r, float a) {
  vec3 s = vec3(0.);
  float l = max(0., log2(r * 1024. * .55));
  for (int i = 0; i < 20; i++) {
    float k = float(i) + .5, th = k * 2.39996 + a;
    s += textureLod(flo, u + vec2(cos(th), sin(th)) * sqrt(k / 20.) * r, l).rgb;
  }
  return s / 20.;
}
vec3 glass(vec2 p, vec2 px) {
  float fz = min(.185, .465 / max(ext.x, ext.y));
  vec2 fc = vec2(max(.36, ext.x * fz + .02), .5);
  vec2 fu = p * fz + fc + vec2(.006 * sin(t * .11), .008 * sin(t * .09));
  // 花びらがガラスに触れているところだけピントが合う
  float near = smoothstep(.47, .66, fb(p * .62 + vec2(1.3, 5.)));
  // ぼかしの強さ（左の数字を大きくすると、もっとぼける）
  vec3 c = FB(fu, mix(.024, .0034, near), h1(px) * 1.2);
  c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .78);
  c = mix(c * 1.05 + .015, vec3(.93, .90, .915), .24 - .10 * near);
  for (int k = 0; k < 4; k++) {
    float s = (k == 0 ? 6.5 : k == 1 ? 12. : k == 2 ? 25. : 64.) * dp;
    vec2 u = px / s + float(k) * 53.;
    vec2 i = floor(u), r = h2(i);
    float b = h1(i + 9.1), rad = (k == 3 ? .13 : .17) + .24 * b * b;
    vec2 ce = (r - .5) * (1. - 2. * rad);
    vec2 d = u - i - .5 - ce;
    d.x *= 1. + .35 * (r.y - .5);
    d.y *= .92 + .1 * r.x;
    d += .05 * rad * sin(d.yx * 14. / rad * .25 + r * 6.);
    float l = length(d) / rad, on = step(k == 0   ? .42
                                         : k == 1 ? .52
                                         : k == 2 ? .66
                                                  : .80,
                                         h1(i + 2.7)) *
                                    step(.3, fb(p * 1.5 + float(k)) + .25 * b);
    if (l < 1. && on > 0.) {
      float z = sqrt(1. - l * l);
      vec2 nn = d / rad;
      float m = smoothstep(1., .86, l);
      vec3 dc = F(fu - nn * (.035 + .10 * rad) * 1.3, 2.6);
      dc = mix(vec3(dot(dc, vec3(.3, .59, .11))), dc, .8);
      dc = mix(dc, dc * vec3(.62, .60, .66), smoothstep(.45, 1., l) * smoothstep(-.3, .9, nn.y) * .85);
      dc += vec3(.30, .29, .31) * smoothstep(.35, 1., l) * smoothstep(-.1, -.95, nn.y);
      dc += vec3(1.) * smoothstep(.26, .10, length(nn - vec2(-.36, .42))) * .8;
      c = mix(c, dc, m * (k == 0 ? .55 : .9));
    } else if (on > 0. && l < 1.35)
      c *= 1. - .10 * smoothstep(1.35, 1., l) * step(d.y, 0.);
  }
  return c;
}
void main() {
  vec2 px = gl_FragCoord.xy, uv = (px - .5 * res) / min(res.x, res.y);
  vec2 p = uv * 2. * 1.55;
  float nz = fb(uv * 1.6 + 3.) * .55 + .5 * (px.y / res.y);
  float m1 = smoothstep(nz - .12, nz + .12, s1 * 1.35 - .15),
        m2 = smoothstep(nz - .12, nz + .12, s2 * 1.35 - .15);
  vec3 c = vec3(0.);
  if (m1 < 1.)
    c = water(p, px);
  if (m1 > 0. && m2 < 1.)
    c = mix(c, silk(p, px), m1);
  if (m2 > 0.)
    c = mix(c, glass(p, px), m2);
  c += vec3(1., .98, .96) * .22 * (m1 * (1. - m1) + m2 * (1. - m2)) * 2.;
  c = mix(vec3(1.), c, open);
  c += (h1(px + fract(t)) - .5) * .012;
  o = vec4(c, 1.);
}
`;
  let draw = () => {};
  // 背景の準備が済んだ（または描けない）ことを splash.js に知らせる
  const ready = () => dispatchEvent(new Event("background-ready"));
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const start = async () => {
    // シェーダーの準備は数秒かかることがある。先に起動画面を描かせてから始める
    await window.splashShown;
    // 準備の完了を、画面を止めずに確かめるための拡張機能
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const compile = (v, f) => {
      const p = gl.createProgram(),
        shaders = [];
      for (const [ty, s] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f],
      ]) {
        const h = gl.createShader(ty);
        gl.shaderSource(h, s.replace(/\/\/.*$/gm, ""));
        gl.compileShader(h);
        gl.attachShader(p, h);
        shaders.push(h);
      }
      gl.bindAttribLocation(p, 0, "p");
      gl.linkProgram(p);
      return { p, shaders };
    };
    // compile の結果を受け取る。終わる前に呼ぶと画面が止まるので、必ず待ってから呼ぶ
    const prog = ({ p, shaders }) => {
      for (const h of shaders)
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(h));
      const u = {},
        n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const q = gl.getActiveUniform(p, i).name;
        u[q.replace("[0]", "")] = gl.getUniformLocation(p, q);
      }
      return { p, u };
    };
    // 光の強さを細かく記録できる形式が使えるか
    const half = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    gl.getExtension("OES_texture_float_linear");
    const jobs = [compile(VS_C, FS_C), compile(VS_FULL, FS_F), compile(VS_FULL, FS)];
    if (parallel)
      while (!gl.isContextLost() && !jobs.every((j) => gl.getProgramParameter(j.p, parallel.COMPLETION_STATUS_KHR)))
        await pause(30);
    if (gl.isContextLost()) throw new Error("WebGL context lost");
    const [PC, PF, PM] = jobs.map(prog);
    const tri = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tri);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const gb = gl.createBuffer(),
      ib = gl.createBuffer();
    let gc = 0;
    const mesh = (as) => {
      const nx = Math.max(60, Math.min(620, Math.round(Math.sqrt(120000 * as)))),
        ny = Math.floor(120000 / (nx + 1)) - 1,
        gv = new Float32Array((nx + 1) * (ny + 1) * 2),
        gi = new Uint32Array(nx * ny * 6);
      let q = 0;
      for (let y = 0; y <= ny; y++)
        for (let x = 0; x <= nx; x++) {
          gv[q++] = (x / nx) * 2 - 1;
          gv[q++] = (y / ny) * 2 - 1;
        }
      q = 0;
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const a = y * (nx + 1) + x;
          gi.set([a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1], q);
          q += 6;
        }
      gc = q;
      gl.bindBuffer(gl.ARRAY_BUFFER, gb);
      gl.bufferData(gl.ARRAY_BUFFER, gv, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gi, gl.STATIC_DRAW);
    };
    gl.enableVertexAttribArray(0);
    const bind = (b) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    };
    const target = (w, h, hf) => {
      const x = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        hf ? gl.RGBA16F : gl.RGBA8,
        w,
        h,
        0,
        gl.RGBA,
        hf ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0);
      return { x, f, w, h };
    };
    // 花の絵を1回だけ描いておく
    const FT = target(1024, 1024, false);
    gl.viewport(0, 0, 1024, 1024);
    gl.useProgram(PF.p);
    bind(tri);
    gl.uniform2f(PF.u.res, 1024, 1024);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, FT.x);
    gl.generateMipmap(gl.TEXTURE_2D);
    let CT = null,
      hf = !!half,
      cw = 0,
      ch = 0,
      W = 1,
      H = 1,
      dp = 1,
      q0 = 1,
      id = 0,
      last = 0,
      slow = 0,
      t0 = null,
      s1 = 0,
      s2 = 0,
      tx = 0,
      ty = 0,
      gx = 0,
      gy = 0,
      rn = 0,
      lastR = 0;
    const rip = new Float32Array(24).fill(0),
      ext = [1, 1];
    const secs = [document.getElementById("works"), document.getElementById("awards")];
    const size = () => {
      const w = cv.clientWidth,
        h = cv.clientHeight;
      dp = Math.min(SETTINGS.maxPixelRatio, devicePixelRatio || 1) * q0;
      W = cv.width = Math.round(w * dp);
      H = cv.height = Math.round(h * dp);
      const m = Math.min(w, h);
      ext[0] = (1.55 * w) / m;
      ext[1] = (1.55 * h) / m;
      mesh(w / h);
      if (CT) {
        gl.deleteTexture(CT.x);
        gl.deleteFramebuffer(CT.f);
      }
      const k = Math.min(1, 1100 / Math.max(W, H));
      CT = target(Math.round(W * k), Math.round(H * k), hf);
      if (hf && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        hf = false;
        size();
      }
      cw = w;
      ch = h;
    };
    // 場面の切り替わり具合（0〜1）
    const want = (i) => {
      const r = secs[i].getBoundingClientRect();
      return Math.max(0, Math.min(1, 1 - r.top / innerHeight));
    };
    const now = (ms) => (still.matches ? 14 : (ms / 1000) * SETTINGS.speed + 10);
    draw = (ms) => {
      id = 0;
      const r = still.matches;
      if (t0 === null) t0 = ms;
      // 遅い端末では、少しずつ解像度を下げる
      if (!r && last && ms - t0 > 2500) {
        if (ms - last > 30) {
          if (++slow > 14 && q0 > 0.5) {
            q0 *= 0.82;
            slow = 0;
            size();
          }
        } else slow = Math.max(0, slow - 1);
      }
      last = ms;
      const a = want(0),
        b = want(1);
      s1 = r ? a : s1 + (a - s1) * 0.12;
      s2 = r ? b : s2 + (b - s2) * 0.12;
      gx += (tx - gx) * 0.05;
      gy += (ty - gy) * 0.05;
      const t = now(ms);
      // 水底に集まる光を、赤・緑・青で少しずつずらして描く（ずれが虹色になる）
      if (s1 < 0.999) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, CT.f);
        gl.viewport(0, 0, CT.w, CT.h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(PC.p);
        bind(gb);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform2f(PC.u.ext, ext[0], ext[1]);
        gl.uniform1f(PC.u.t, t);
        gl.uniform4fv(PC.u.rip, rip);
        gl.uniform1f(PC.u.gain, hf ? 1 : 0.2);
        SETTINGS.waterDepth.forEach((D, i) => {
          gl.colorMask(i === 0, i === 1, i === 2, true);
          gl.uniform1f(PC.u.D, D);
          gl.drawElements(gl.TRIANGLES, gc, gl.UNSIGNED_INT, 0);
        });
        gl.colorMask(true, true, true, true);
        gl.disable(gl.BLEND);
        gl.bindTexture(gl.TEXTURE_2D, CT.x);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      // 画面に描く
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(PM.p);
      bind(tri);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, CT.x);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, FT.x);
      gl.activeTexture(gl.TEXTURE0);
      const u = PM.u;
      gl.uniform1i(u.cau, 0);
      gl.uniform1i(u.flo, 1);
      gl.uniform2f(u.res, W, H);
      gl.uniform2f(u.ext, ext[0], ext[1]);
      gl.uniform2f(u.tilt, gx, gy);
      gl.uniform1f(u.dp, dp);
      gl.uniform1f(u.cs, hf ? 1 : 5);
      gl.uniform1f(u.t, t);
      gl.uniform4fv(u.rip, rip);
      gl.uniform1f(u.s1, s1);
      gl.uniform1f(u.s2, s2);
      const op = r ? 1 : Math.min(1, (ms - t0) / SETTINGS.introMs);
      gl.uniform1f(u.open, op * op * (3 - 2 * op));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (cv.style.visibility) {
        cv.style.visibility = "";
        ready();
      }
      if (!r && !document.hidden) kick();
    };
    const kick = () => {
      if (!id) id = requestAnimationFrame(draw);
    };
    // 指やカーソルで水面に波紋を落とす
    const drop = (x, y, a) => {
      const m = Math.min(innerWidth, innerHeight);
      rip.set(
        [
          ((x - innerWidth / 2) / m) * 3.1,
          (-(y - innerHeight / 2) / m) * 3.1,
          now(performance.now()),
          a * SETTINGS.ripple,
        ],
        rn * 4,
      );
      rn = (rn + 1) % 6;
    };
    addEventListener(
      "pointerdown",
      (e) => {
        if (!still.matches) drop(e.clientX, e.clientY, 1);
      },
      { passive: true },
    );
    addEventListener(
      "pointermove",
      (e) => {
        tx = (e.clientX / innerWidth) * 2 - 1;
        ty = 1 - (e.clientY / innerHeight) * 2;
        if (e.pointerType !== "touch" && e.timeStamp - lastR > 420 && !still.matches) {
          lastR = e.timeStamp;
          drop(e.clientX, e.clientY, 0.45);
        }
      },
      { passive: true },
    );
    size();
    kick();
    addEventListener("resize", () => {
      if (cv.clientWidth !== cw || cv.clientHeight !== ch) size();
      kick();
    });
    addEventListener("scroll", kick, { passive: true });
    addEventListener("visibilitychange", () => {
      last = 0;
      kick();
    });
    still.addEventListener("change", kick);
    cv.addEventListener("webglcontextlost", () => {
      cv.style.display = "none";
    });
  };
  const giveUp = () => {
    cv.style.display = "none";
    ready();
  };
  if (gl) {
    cv.style.visibility = "hidden"; // 描けるまでは fallback の静止画を見せる
    start().catch((e) => {
      console.error(e);
      giveUp();
    });
  } else giveUp();
})();
