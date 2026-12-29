import { diagramProblem } from "./diagram-check";

// The engine calls this from its own small JavaScript runtime, without a browser.
Object.assign(globalThis, { diagramProblem });
