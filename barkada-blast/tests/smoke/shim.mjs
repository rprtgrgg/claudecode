export * from 'three';
export class WebGLRenderer {
  constructor(o) { this.domElement = o?.canvas; }
  setClearColor() {} setPixelRatio() {} setSize() {}
  render(scene) { globalThis.__renders = (globalThis.__renders || 0) + 1; globalThis.__scene = scene; }
}
