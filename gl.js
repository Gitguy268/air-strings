// A small layer over WebGL2 for effects on the camera picture and for scans. Every pass paints the whole target with one
// fragment shader; `limit` keeps the work to a part of it.
(function (root) {
  'use strict';

  // `size` is the frame in frame units, `box` where the mirrored camera picture lies in it.
  const HEAD = `#version 300 es
    precision highp float;
    precision highp sampler2DArray;
    precision highp sampler3D;
    uniform vec2 size, pixels;
    uniform vec4 box, fade;
    uniform sampler2D camera;
    out vec4 result;
    vec2 here() { return vec2(gl_FragCoord.x, pixels.y - gl_FragCoord.y) / pixels * size; }
    vec2 inPicture(vec2 p) { return vec2(1. - (p.x - box.x) / box.z, (p.y - box.y) / box.w); }
    float light(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
    // The songbook look shows the camera grey and faint; what replaces it has to match.
    vec3 likePage(vec3 c) { return mix(mix(c, vec3(light(c)), step(.001, fade.a)), fade.rgb, fade.a); }
  `;

  function createGL() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false });
    if (!gl) throw new Error('This browser has no WebGL2');
    gl.bindVertexArray(gl.createVertexArray());
    const floats = Boolean(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));

    function shader(type, code) {
      const made = gl.createShader(type);
      gl.shaderSource(made, code);
      gl.compileShader(made);
      if (!gl.getShaderParameter(made, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(made));
      return made;
    }
    const corners = shader(gl.VERTEX_SHADER, `#version 300 es
      void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`);

    // Returns { set(name → value) , id }. Values are numbers, arrays or textures.
    function program(code) {
      const id = gl.createProgram();
      gl.attachShader(id, corners);
      gl.attachShader(id, shader(gl.FRAGMENT_SHADER, HEAD + code));
      gl.linkProgram(id);
      if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id));
      const slots = {};
      let unit = 0;
      for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
        const { name, type } = gl.getActiveUniform(id, i);
        const texture = [gl.SAMPLER_2D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_3D].includes(type);
        slots[name.replace('[0]', '')] = { at: gl.getUniformLocation(id, name), type, unit: texture ? unit++ : 0 };
      }
      return { id, slots };
    }

    function set({ slots }, values) {
      for (const [name, value] of Object.entries(values)) {
        const slot = slots[name];
        if (!slot) continue;
        switch (slot.type) {
          case gl.SAMPLER_2D: case gl.SAMPLER_2D_ARRAY: case gl.SAMPLER_3D:
            gl.activeTexture(gl.TEXTURE0 + slot.unit);
            gl.bindTexture(value.kind, value.id);
            gl.uniform1i(slot.at, slot.unit);
            break;
          case gl.INT: case gl.BOOL: gl.uniform1i(slot.at, value); break;
          case gl.FLOAT: gl[value.length ? 'uniform1fv' : 'uniform1f'](slot.at, value); break;
          case gl.FLOAT_VEC2: gl.uniform2fv(slot.at, value); break;
          case gl.FLOAT_VEC3: gl.uniform3fv(slot.at, value); break;
          default: gl.uniform4fv(slot.at, value);
        }
      }
    }

    // A program of its own vertices, such as drops. `feedback` names what it writes back to a buffer. Returns { id, at(name → place) }.
    function link(vertex, fragment, feedback) {
      const id = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const made = gl.createShader(type);
        gl.shaderSource(made, code);
        gl.compileShader(made);
        if (!gl.getShaderParameter(made, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(made));
        gl.attachShader(id, made);
      }
      if (feedback) gl.transformFeedbackVaryings(id, feedback, gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(id);
      if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id));
      const at = {};
      for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(id, i);
        at[name.replace('[0]', '')] = gl.getUniformLocation(id, name);
      }
      return { id, at };
    }

    // `float` keeps values above 1 and small differences, for light that builds up. Only where `floats` is true.
    function texture({ width = 0, height = 0, depth = 0, mips = false, near = false, float = false } = {}) {
      const kind = depth ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
      const made = { id: gl.createTexture(), kind, width, height, mips, frame: null };
      gl.bindTexture(kind, made.id);
      const levels = mips && width ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
      if (depth) gl.texStorage3D(kind, 1, gl.RGBA8, width, height, depth);
      else if (width) gl.texStorage2D(kind, levels, float ? gl.RGBA16F : gl.RGBA8, width, height);
      gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : near ? gl.NEAREST : gl.LINEAR);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(kind, side, gl.CLAMP_TO_EDGE);
      return made;
    }

    // Puts a video, canvas or picture in a texture.
    function fill(made, source) {
      gl.bindTexture(gl.TEXTURE_2D, made.id);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (made.mips) gl.generateMipmap(gl.TEXTURE_2D);
    }

    // One channel of bytes, such as the mask of the person.
    function fillBytes(made, { width, height, data }) {
      gl.bindTexture(gl.TEXTURE_2D, made.id);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    }

    // A block of points with one or two bytes each, smooth in between unless `near`.
    function block({ size: [w, h, d], data, near = false }) {
      const made = { id: gl.createTexture(), kind: gl.TEXTURE_3D };
      gl.bindTexture(gl.TEXTURE_3D, made.id);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const two = data.length === 2 * w * h * d;
      gl.texImage3D(gl.TEXTURE_3D, 0, two ? gl.RG8 : gl.R8, w, h, d, 0, two ? gl.RG : gl.RED, gl.UNSIGNED_BYTE, data);
      for (const filter of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_3D, filter, near ? gl.NEAREST : gl.LINEAR);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
      return made;
    }

    // Lets go of a texture and what draws into it.
    function drop(made) {
      if (!made) return;
      gl.deleteTexture(made.id);
      for (const frame of Object.values(made.frames ?? {})) gl.deleteFramebuffer(frame);
    }

    function aim(target, layer = 0) {
      if (!target) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        return [canvas.width, canvas.height];
      }
      const key = layer;
      target.frames ??= {};
      if (!target.frames[key]) {
        target.frames[key] = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.frames[key]);
        if (target.kind === gl.TEXTURE_2D) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.id, 0);
        else gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target.id, 0, layer);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frames[key]);
      gl.viewport(0, 0, target.width, target.height);
      return [target.width, target.height];
    }

    // Runs a program over the canvas, or over a texture with { to, layer }. `limit` is { x, y, w, h } in frame units.
    function run(made, values, { to = null, layer = 0, limit = null, blend = false } = {}) {
      const pixels = aim(to, layer);
      gl.useProgram(made.id);
      set(made, { ...values, pixels });
      gl[blend ? 'enable' : 'disable'](gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl[limit ? 'enable' : 'disable'](gl.SCISSOR_TEST);
      if (limit) {
        const k = pixels[0] / values.size[0];
        const [x, y] = [Math.floor(limit.x * k), Math.floor(pixels[1] - (limit.y + limit.h) * k)];
        gl.scissor(x, y, Math.max(0, Math.ceil(limit.w * k) + 1), Math.max(0, Math.ceil(limit.h * k) + 1));
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (to?.mips) { gl.bindTexture(gl.TEXTURE_2D, to.id); gl.generateMipmap(gl.TEXTURE_2D); }
    }

    function read(from) {
      aim(from);
      const bytes = new Uint8Array(from.width * from.height * 4);
      gl.readPixels(0, 0, from.width, from.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      return bytes;
    }

    function wipe(width, height) {
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      aim(null);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    return { gl, canvas, floats, program, link, texture, block, drop, fill, fillBytes, run, read, wipe };
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  // What every shader needs to know about the page.
  function frameOf(kit) {
    const { x, y, w, h } = kit.cover();
    const { page, fade = 0 } = kit.look;
    return { size: [kit.width, kit.height], box: [x, y, w, h], fade: [...rgb(page), fade] };
  }

  root.AirGL = { createGL, frameOf, rgb };
})(globalThis);
