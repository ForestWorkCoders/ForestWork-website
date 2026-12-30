// WebGL2 drawing of an equirectangular picture: one full-screen triangle, the direction of each pixel looked up in the picture.
import { PANORAMA_HFOV, type PanoramaView } from './panorama.ts'

const VERTEX = `#version 300 es
out vec2 screen;
void main() {
  screen = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(screen, 0.0, 1.0);
}`

// view: yaw, pitch, tan of half the horizontal and of half the vertical field of view
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec4 view;
in vec2 screen;
out vec4 colour;
const float PI = 3.141592653589793;
void main() {
  vec2 p = screen * view.zw;
  float c = cos(view.y), s = sin(view.y);
  vec3 ray = vec3(p.x, p.y * c + s, c - p.y * s);
  float lon = atan(ray.x, ray.z) + view.x;
  float lat = atan(ray.y, length(ray.xz));
  colour = texture(picture, vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI));
}`

function link(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null
}

/** The picture as a texture that wraps left to right; no mipmaps, so no seam. Null when the GPU cannot take it */
function upload(gl: WebGL2RenderingContext, image: HTMLImageElement): WebGLTexture | null {
  if (Math.max(image.naturalWidth, image.naturalHeight) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return null
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image)
  return gl.getError() === gl.NO_ERROR ? texture : null
}

/** Draws at the canvas's size on screen, at up to 2 device pixels per CSS pixel */
function paint(gl: WebGL2RenderingContext, location: WebGLUniformLocation | null, view: PanoramaView) {
  const canvas = gl.canvas as HTMLCanvasElement
  const density = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(1, Math.round(canvas.clientWidth * density))
  const height = Math.max(1, Math.round(canvas.clientHeight * density))
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const across = Math.tan(PANORAMA_HFOV / 2)
  gl.viewport(0, 0, width, height)
  gl.uniform4f(location, view.yaw, view.pitch, across, across * height / width)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

/** Null when the browser or GPU cannot show the picture; `onLost` runs if the context is taken away later */
export function createPanorama(canvas: HTMLCanvasElement, image: HTMLImageElement, onLost: () => void) {
  const gl = canvas.getContext('webgl2', { antialias: false })
  if (!gl) return null
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  const program = link(gl)
  const texture = program && upload(gl, image)
  if (!program || !texture) {
    release()
    return null
  }
  gl.useProgram(program)
  const location = gl.getUniformLocation(program, 'view')
  canvas.addEventListener('webglcontextlost', onLost)
  return {
    draw: (view: PanoramaView) => paint(gl, location, view),
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost)
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
      release()
    }
  }
}
