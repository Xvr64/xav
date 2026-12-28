import { defineConfig, type Plugin } from 'vite';

/** The only built-in chunks Three adds to a ShaderMaterial (WebGLProgram, checked at r170). */
const THREE_CHUNKS_USED = new Set(['tonemapping_pars_fragment', 'colorspace_pars_fragment']);

/**
 * GLSL lives in strings, where no minifier looks. Production builds
 *   - drop the comments from the site's own shaders, and
 *   - empty Three's built-in material shaders (mesh*, points, shadows...). The whales draw with
 *     their own ShaderMaterials and never compile one, yet the renderer keeps them all reachable.
 * Using a built-in Three material or an #include means adding its chunks to THREE_CHUNKS_USED.
 */
function trimShaders(): Plugin {
  return {
    name: 'trim-shaders',
    apply: 'build',
    transform(code, id) {
      const file = id.replace(/\\/g, '/');
      if (file.endsWith('/three/build/three.module.js')) {
        const from = code.indexOf('var alphahash_fragment');
        const to = code.indexOf('const ShaderChunk = {');
        if (from < 0 || to < from) this.error("Three's shader chunks have moved: review trimShaders in vite.config.ts");
        const chunks = code.slice(from, to).replace(/^(var|const) (\w+) = "(?:[^"\\]|\\.)*";$/gm, (line, keyword, name) =>
          THREE_CHUNKS_USED.has(name) ? line : `${keyword} ${name} = "";`);
        return { code: code.slice(0, from) + chunks + code.slice(to), map: null };
      }
      if (file.includes('/node_modules/') || !/\.tsx?$/.test(file) || !/gl_Position|gl_FragCoord|#version 300 es/.test(code)) return null;
      // Whole-line comments only: every one of them, in TypeScript or GLSL, is safe to drop
      return { code: code.replace(/^[ \t]*\/\/.*\r?\n/gm, ''), map: null };
    }
  };
}

export default defineConfig({
  plugins: [trimShaders()],
  build: {
    rollupOptions: {
      input: {
        portfolio: 'index.html'
      }
    }
  }
});
