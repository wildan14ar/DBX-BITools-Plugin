// The part of echarts-gl that a 3D map needs, in a file of its own.
import { install } from "echarts-gl/lib/chart/map3D/install.js";
import graphicGL from "echarts-gl/lib/util/graphicGL.js";
import shadow from "echarts-gl/lib/util/shader/displayShadow.glsl.js";

// Every 3D scene asks for this shader, but only the online maps of echarts-gl bring it along.
graphicGL.Shader.import(shadow);

export default [install];
