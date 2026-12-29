// echarts-gl comes without types.
declare module "echarts-gl/lib/util/graphicGL.js" {
  const graphicGL: { Shader: { import(source: string): void } };
  export default graphicGL;
}
declare module "echarts-gl/lib/util/shader/displayShadow.glsl.js" {
  const source: string;
  export default source;
}
declare module "echarts-gl/lib/*/install.js" {
  import type { use } from "echarts/core";
  export const install: Extract<Parameters<typeof use>[0], (...args: never[]) => unknown>;
}
