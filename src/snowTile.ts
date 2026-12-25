import { tiles } from './ign'
import { boundsOf, heights } from './relief'
import { snowTiles } from './snow'

/**
 * Tuiles du fond « Neige » : couleurs et neige de l'image satellite du jour (10 m), détails fins de la photo aérienne IGN
 * (20 cm, prise en été). La photo n'apporte que ses contrastes locaux (moins de 50 m),
 * jamais sa couleur ni son enneigement.
 */
export const SNOW = (day: string) => `snow://${day}/{z}/{x}/{y}`
/**
 * Hiver reconstitué : le satellite dit quelle part de chaque carré de 10 m est enneigée, la pente et la photo d'été disent où dans ce carré.
 * Un carré sans neige reste sans neige. La lumière du jour de prise disparaît : les ombres viennent du soleil calculé.
 */
export const WINTER = (day: string) => `winter://${day}/{z}/{x}/{y}`
export const SNOW_ZOOMS = { minzoom: 9, maxzoom: 18 }
const SIZE = 512
/** Dernier zoom utile du satellite ; au-delà, on l'agrandit et la photo apporte le détail. */
const COARSE = 13
/** Zoom de la photo floutée (27 m par pixel) à laquelle on compare la photo fine. */
const WIDE = 12
/** Force des contrastes de la photo. */
const DETAIL = 0.8
const PHOTO = tiles('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg')

const VERTEX = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0, 1); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D sat, infra, fine, wide;
uniform vec3 part, far; // place de la tuile dans l'image satellite et dans la photo floutée : décalage, échelle
uniform float detail;
uniform highp sampler2D ground; // altitudes (m), une par pixel
uniform float winter, cell; // hiver reconstitué ; mètres réels par pixel
float high(ivec2 p) { return texelFetch(ground, clamp(p, ivec2(0), ivec2(511)), 0).r; }
in vec2 uv; out vec4 color;
// Agrandissement bicubique : sans lui, les pixels de 10 m se voient.
vec4 smoothed(sampler2D t, vec2 at) {
  vec2 size = vec2(textureSize(t, 0));
  vec2 q = at * size - .5, f = fract(q);
  q -= f;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2;
  vec2 a = (q - .5) / size, b = (q + .5 + w2 / w) / size, c = (q + 2.5) / size;
  return texture(t, a) * w0.x * w0.y + texture(t, vec2(b.x, a.y)) * w.x * w0.y + texture(t, vec2(c.x, a.y)) * w3.x * w0.y
    + texture(t, vec2(a.x, b.y)) * w0.x * w.y + texture(t, b) * w.x * w.y + texture(t, vec2(c.x, b.y)) * w3.x * w.y
    + texture(t, vec2(a.x, c.y)) * w0.x * w3.y + texture(t, vec2(b.x, c.y)) * w.x * w3.y + texture(t, c) * w3.x * w3.y;
}
float light(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main() {
  vec2 at = part.xy + uv * part.z;
  float there = step(.5, texture(sat, at).a);
  vec3 c = clamp(smoothed(sat, at).rgb, 0., 1.);
  // En infrarouge moyen, la neige est sombre et les nuages restent clairs.
  float cloud = smoothstep(.2, .36, texture(infra, at).r) * smoothstep(.36, .54, light(c));
  float local = .4;
  if (detail > 0.) {
    local = light(smoothed(wide, far.xy + uv * far.z).rgb);
    // Là où une photo manque, le satellite reste seul.
    float known = step(.99, texture(fine, uv).a) * step(.99, smoothed(wide, far.xy + uv * far.z).a);
    float ratio = (light(texture(fine, uv).rgb) + .06) / (light(smoothed(wide, far.xy + uv * far.z).rgb) + .06);
    c *= mix(pow(clamp(ratio, .3, 1.35), detail), 1., max(cloud, 1. - known));
  }
  vec4 photo = texture(fine, uv);
  if (winter > 0. && photo.a > .99) {
    vec3 seen = clamp(smoothed(sat, at).rgb, 0., 1.);
    float green = seen.g * seen.g * 1.15, swir = clamp(smoothed(infra, at).r, 0., 1.);
    ivec2 p = ivec2(uv * 512.);
    vec2 slope = vec2(high(p + ivec2(1, 0)) - high(p - ivec2(1, 0)), high(p + ivec2(0, 1)) - high(p - ivec2(0, 1))) / (2. * cell);
    float steep = degrees(atan(length(slope)));
    // Indice de neige habituel (vert et infrarouge moyen) : un rapport, donc valable aussi à l'ombre.
    float part = smoothstep(.05, .6, (green - swir) / max(green + swir, .01));
    // L'eau a le même indice que la neige, mais elle est plate et sombre.
    part *= mix(smoothstep(.08, .16, green), smoothstep(.01, .03, green), smoothstep(3., 6., steep));
    // Où, dans le carré : plutôt sur les replats et les parties claires, moins sur les parois et les arbres.
    float fit = clamp(log((light(photo.rgb) + .06) / (local + .06)), -1.5, 1.);
    // Sur les parois, la photo ne montre plus que du grain : la pente décide presque seule.
    fit = 1.6 * fit * detail * (1. - .6 * smoothstep(48., 60., steep)) - .17 * max(steep - 45., 0.);
    float cover = smoothstep(-1.1, 1.1, log((part + .003) / (1.003 - part)) + fit);
    cover *= smoothstep(.02, .12, part);
    // Roche et forêt plus sombres et plus contrastées qu'en plein été : la photo est prise au soleil haut.
    vec3 bare = pow(photo.rgb, vec3(1.45)) * vec3(.92, .86, .8);
    // La photo garde un peu de son modelé sous la neige, sans quoi les champs seraient unis.
    vec3 snow = vec3(.90, .92, .95) * clamp(1. + .14 * fit, .78, 1.05);
    c = mix(bare, snow, cover);
  }
  c = mix(c, vec3(.86, .74, .80) * (.35 + .65 * light(c)), cloud * .75);
  // Sans image : des hachures, qu'on ne peut pas prendre pour de la neige.
  vec3 none = mix(vec3(.50, .53, .57), vec3(.60, .63, .67), step(.5, fract((uv.x + uv.y) * 16.)));
  color = vec4(mix(none, clamp(c, 0., 1.), there), 1.);
}`

type Painter = { gl: WebGL2RenderingContext; canvas: OffscreenCanvas; at: (name: string) => WebGLUniformLocation | null }
let painter: Painter | null = null

function start(): Painter {
  if (painter && !painter.gl.isContextLost()) return painter
  const canvas = new OffscreenCanvas(SIZE, SIZE)
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false })
  if (!gl) throw new Error('WebGL 2 indisponible')
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'p')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Fond neige : ${gl.getProgramInfoLog(program)}`)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  ;['sat', 'infra', 'fine', 'wide', 'ground'].forEach((name, unit) => {
    gl.uniform1i(gl.getUniformLocation(program, name), unit)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE)
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, name === 'ground' ? gl.NEAREST : gl.LINEAR)
  })
  return (painter = { gl, canvas, at: (name) => gl.getUniformLocation(program, name) })
}

/** null = pas d'image à cet endroit. */
async function image(url: string, signal: AbortSignal): Promise<ImageBitmap | null> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) })
    if (res.ok) return createImageBitmap(await res.blob(), { premultiplyAlpha: 'none' })
    // L'IGN répond parfois 404 à tort : on redemande une fois avant d'y croire.
    if (res.status === 204 || (res.status === 404 && (attempt || !url.startsWith(PHOTO.slice(0, 20))))) return null
    if (attempt >= 2 || (res.status !== 429 && res.status !== 404 && res.status < 500)) throw new Error(`Fond neige : HTTP ${res.status}`)
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt))
  }
}

const fill = (url: string, z: number, x: number, y: number) =>
  url.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)

/** Carré de `side` × `side` photos IGN à partir d'un coin. */
const photos = (z: number, x: number, y: number, side: number, signal: AbortSignal) =>
  Promise.all(Array.from({ length: side * side }, (_, i) => image(fill(PHOTO, z, x + (i % side), y + Math.floor(i / side)), signal)))

const wides = new Map<string, Promise<(ImageBitmap | null)[]>>()
/** Photo floutée autour d'une tuile, la même pour toutes les dates. */
function blurred(x: number, y: number, signal: AbortSignal) {
  const key = `${x}/${y}`
  let found = wides.get(key)
  if (!found) {
    found = photos(WIDE, x - 1, y - 1, 3, signal)
    wides.set(key, found)
    found.catch(() => wides.delete(key))
    if (wides.size > 40) wides.delete(wides.keys().next().value!)
  }
  return found
}

type Coarse = { sat: ImageBitmap | null; infra: ImageBitmap | null; wide: (ImageBitmap | null)[] }
const coarse = new Map<string, Promise<Coarse>>()

/** Images larges, communes à toutes les tuiles proches : elles ne suivent donc pas l'annulation d'une seule tuile. */
function around(day: string, z: number, x: number, y: number): Promise<Coarse> {
  const key = `${day}/${z}/${x}/${y}`
  let found = coarse.get(key)
  if (!found) {
    const { signal } = new AbortController()
    found = snowTiles(day).then(async (url) => {
      const [sat, infra, wide] = await Promise.all([
        image(fill(url.colors, z, x, y), signal),
        image(fill(url.infra, z, x, y), signal),
        z === COARSE ? blurred(x >> 1, y >> 1, signal) : [],
      ])
      return { sat, infra, wide }
    })
    coarse.set(key, found)
    found.catch(() => coarse.delete(key))
    // Les images déjà utilisées sont libérées par le ramasse-miettes.
    if (coarse.size > 40) coarse.delete(coarse.keys().next().value!)
  }
  return found
}

export async function snowTile(day: string, z: number, x: number, y: number, signal: AbortSignal, winter = false): Promise<ImageBitmap> {
  const up = Math.max(0, z - COARSE)
  const scale = 2 ** up
  const [{ sat, infra, wide }, fine, ground] = await Promise.all([
    around(day, z - up, Math.floor(x / scale), Math.floor(y / scale)),
    up || winter ? photos(z + 1, 2 * x, 2 * y, 2, signal) : [],
    winter ? heights(z, x, y, SIZE) : null,
  ])
  signal.throwIfAborted()
  const { gl, canvas, at } = start()
  const load = (unit: number, parts: (ImageBitmap | null)[]) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    const side = Math.sqrt(parts.length)
    const width = parts.find((p) => p)?.width ?? 1
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side * width, side * width, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    // Une image absente reste transparente, donc hachurée.
    parts.forEach((p, i) => p && gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % side) * width, Math.floor(i / side) * width, gl.RGBA, gl.UNSIGNED_BYTE, p))
  }
  load(0, [sat])
  load(1, [infra])
  const sharp = fine.some((p) => p) && wide.some((p) => p)
  if (sharp || winter) load(2, fine)
  if (sharp) load(3, wide)
  if (ground) {
    gl.activeTexture(gl.TEXTURE4)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, SIZE, SIZE, 0, gl.RED, gl.FLOAT, ground)
    const [west, south, east, north] = boundsOf(z, x, y)
    // Échelle de Mercator au milieu de la tuile.
    gl.uniform1f(at('cell'), (east - west) / SIZE / Math.cosh((south + north) / 2 / 6378137))
  }
  gl.uniform1f(at('winter'), ground && fine.some((p) => p) ? 1 : 0)
  gl.uniform3f(at('part'), (x % scale) / scale, (y % scale) / scale, 1 / scale)
  // La photo floutée déborde d'une image de chaque côté, sinon les bords des tuiles se verraient.
  const step = 2 ** (z - WIDE)
  gl.uniform3f(at('far'), (x / step - Math.floor(x / step) + 1) / 3, (y / step - Math.floor(y / step) + 1) / 3, 1 / step / 3)
  gl.uniform1f(at('detail'), sharp ? DETAIL : 0)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  // Sans relecture de pixels : les navigateurs qui les brouillent n'y changent rien.
  return canvas.transferToImageBitmap()
}
