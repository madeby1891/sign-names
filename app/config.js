// SPDX-License-Identifier: Apache-2.0
// My Sign Names: where the optional camera models come from.
//
// Only "Show your sign" uses these. Nothing else in the app goes online.
// The defaults load MediaPipe Tasks Vision (Apache-2.0, by Google) from
// jsDelivr and its two models from storage.googleapis.com. A host that serves
// the app under a strict Content-Security-Policy (script-src 'self'
// 'wasm-unsafe-eval') must serve these files itself and point the addresses
// below at its own copies. The sizes are shown to the owner before anything
// is downloaded.

const MEDIAPIPE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0";

export default {
  camera: {
    /** The ES module. */
    module: `${MEDIAPIPE}/vision_bundle.mjs`,
    /** The folder with vision_wasm_internal.js and vision_wasm_internal.wasm. */
    wasm: `${MEDIAPIPE}/wasm`,
    handModel:
      "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    poseModel:
      "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    /** What the owner is told will be downloaded, before the camera starts. */
    downloads: [
      { what: "MediaPipe Tasks Vision program", from: `${MEDIAPIPE}/vision_bundle.mjs`, size: "170 KB" },
      { what: "Its WebAssembly files", from: `${MEDIAPIPE}/wasm/`, size: "14 MB" },
      { what: "Hand model", from: "storage.googleapis.com/mediapipe-models/hand_landmarker", size: "7.8 MB" },
      { what: "Body model (shoulders only)", from: "storage.googleapis.com/mediapipe-models/pose_landmarker", size: "5.8 MB" },
    ],
  },
};
