import * as echarts from "echarts/core";

let loading: Promise<void> | undefined;

/** Loads the 3D charts when the first one is shown; the others do not need them. */
export function load3d(): Promise<void> {
  if (!document.createElement("canvas").getContext("webgl")) return Promise.reject(new Error("3D maps need WebGL, which is not available here."));
  loading ??= import("./map-3d")
    .then(({ default: extensions }) => { echarts.use(extensions); })
    .catch((error) => { loading = undefined; throw error; });
  return loading;
}
