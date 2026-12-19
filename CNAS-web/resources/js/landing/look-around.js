// One 360° photo to look around in, on the landing page: a single WebGL triangle instead of the full viewer library
// (panorama-viewer.js), which is too heavy to download here. The photo is only downloaded when it is nearly in view.
// createLookAround(canvas, { src, yaw, pitch, onFail }); yaw and pitch are radians from the photo's center.

const VERTEX = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
const FRAGMENT = `precision highp float;
varying vec2 v;
uniform sampler2D photo;
uniform vec2 field;
uniform float yaw, pitch;
void main() {
    vec3 d = normalize(vec3(v * field, 1.));
    float c = cos(pitch), s = sin(pitch);
    d = vec3(d.x, d.y * c + d.z * s, d.z * c - d.y * s);
    float lon = atan(d.x, d.z) + yaw, lat = asin(clamp(d.y, -1., 1.));
    gl_FragColor = texture2D(photo, vec2(fract(lon / 6.2831853 + .5), .5 - lat / 3.14159265));
}`;
const MAX_PITCH = 0.7;
const KEYS = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };

export function createLookAround(canvas, { src, yaw = 0, pitch = 0, onFail = () => {} }) {
    const gl = canvas.getContext('webgl', { antialias: false });
    if (!gl) {
        onFail();
        return;
    }
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const uniform = (name) => gl.getUniformLocation(program, name);
    const [field, yawAt, pitchAt] = [uniform('field'), uniform('yaw'), uniform('pitch')];
    let ready = false;

    const draw = () => {
        if (!ready || !canvas.clientHeight) return;
        const ratio = Math.min(devicePixelRatio, 2);
        const [width, height] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
        if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
        gl.viewport(0, 0, width, height);
        const tall = Math.min(0.82, (1.05 * height) / width);
        gl.uniform2f(field, (tall * width) / height, tall);
        gl.uniform1f(yawAt, yaw);
        gl.uniform1f(pitchAt, pitch);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const look = (right, up) => {
        yaw += right;
        pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch + up));
        draw();
    };

    const load = async () => {
        const photo = new Image();
        photo.src = src;
        await photo.decode();
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        ready = true;
        draw();
    };
    new IntersectionObserver((entries, observer) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        load().catch(onFail);
    }, { rootMargin: '50px' }).observe(canvas);
    new ResizeObserver(draw).observe(canvas);

    let from = null;
    canvas.addEventListener('pointerdown', (event) => {
        from = [event.clientX, event.clientY];
        canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
        if (!from) return;
        const scale = 1.6 / canvas.clientHeight;
        // A finger moving up or down scrolls the page, so touch only turns the photo sideways.
        look((from[0] - event.clientX) * scale, event.pointerType === 'touch' ? 0 : (event.clientY - from[1]) * scale);
        from = [event.clientX, event.clientY];
    });
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (from = null));
    canvas.addEventListener('keydown', (event) => {
        if (!KEYS[event.key]) return;
        event.preventDefault();
        look(...KEYS[event.key]);
    });
}
