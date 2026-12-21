// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// "Show your sign": the camera, MediaPipe Hand Landmarker and Pose Landmarker,
// and recording one showing as frames for core's trackOf. §9.1: everything
// runs on this device. Camera pictures are read by the models in this page and
// are never stored or sent. Only the hand points measured from them are kept.

import type { Frame, Point } from "../../packages/core/src/index.js";

export type CameraConfig = {
  module: string;
  wasm: string;
  handModel: string;
  poseModel: string;
  downloads: { what: string; from: string; size: string }[];
};

type Landmark = { x: number; y: number; z: number };
type HandResult = { landmarks: Landmark[][]; worldLandmarks: Landmark[][] };
type PoseResult = { landmarks: Landmark[][] };
type Task<R> = { detectForVideo(v: HTMLVideoElement, t: number): R; close(): void };
type Vision = {
  FilesetResolver: { forVisionTasks(base: string): Promise<unknown> };
  HandLandmarker: { createFromOptions(f: unknown, o: unknown): Promise<Task<HandResult>> };
  PoseLandmarker: { createFromOptions(f: unknown, o: unknown): Promise<Task<PoseResult>> };
};

export class Camera {
  private stream: MediaStream | null = null;
  private hands: Task<HandResult> | null = null;
  private pose: Task<PoseResult> | null = null;
  private lastT = -1;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly cfg: CameraConfig,
  ) {}

  /** Ask for the camera and load the models. Throws a plain-words Error when either fails. */
  async start(say: (s: string) => void): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot use a camera here.");
    say("Asking for the camera.");
    try {
      // No audio, ever.
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false });
    } catch {
      throw new Error("The camera did not start. Check that this site may use the camera.");
    }
    this.video.srcObject = this.stream;
    await this.video.play();
    say("Downloading the camera models. This can take a minute the first time.");
    let vision: Vision;
    try {
      vision = (await import(this.cfg.module)) as Vision;
    } catch {
      this.stop();
      throw new Error("The camera models could not be downloaded. Everything else still works.");
    }
    const files = await vision.FilesetResolver.forVisionTasks(this.cfg.wasm);
    const base = { runningMode: "VIDEO" };
    [this.hands, this.pose] = await Promise.all([
      vision.HandLandmarker.createFromOptions(files, { ...base, numHands: 2, baseOptions: { modelAssetPath: this.cfg.handModel } }),
      vision.PoseLandmarker.createFromOptions(files, { ...base, numPoses: 1, baseOptions: { modelAssetPath: this.cfg.poseModel } }),
    ]);
    say("The camera is ready.");
  }

  get ready(): boolean {
    return !!(this.hands && this.pose && this.stream);
  }

  /** What the models see now, as a core Frame. */
  private frame(): Frame | null {
    const t = performance.now();
    if (!this.hands || !this.pose || t <= this.lastT || this.video.readyState < 2) return null;
    this.lastT = t;
    const h = this.hands.detectForVideo(this.video, t);
    const p = this.pose.detectForVideo(this.video, t);
    const body = p.landmarks[0];
    const pt = (l: Landmark): Point => ({ x: l.x, y: l.y, z: l.z });
    return {
      t,
      aspect: this.video.videoWidth / (this.video.videoHeight || 1),
      hands: h.landmarks.map((image, i) => ({ image: image.map(pt), ...(h.worldLandmarks[i] ? { world: h.worldLandmarks[i]!.map(pt) } : {}) })),
      shoulders: body && body[11] && body[12] ? [pt(body[11]), pt(body[12])] : null,
    };
  }

  /** Record for `ms` milliseconds. `tick` gets the share of time gone, 0 to 1, and whether a hand is seen. */
  record(ms: number, tick: (done: number, hand: boolean) => void): Promise<Frame[]> {
    return new Promise((resolve) => {
      const frames: Frame[] = [];
      const start = performance.now();
      const step = () => {
        const f = this.frame();
        if (f) frames.push(f);
        const done = (performance.now() - start) / ms;
        tick(Math.min(1, done), !!f && f.hands.length > 0);
        if (done < 1) requestAnimationFrame(step);
        else resolve(frames);
      };
      requestAnimationFrame(step);
    });
  }

  /** Stop the camera and free the models. */
  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.hands?.close();
    this.pose?.close();
    this.hands = this.pose = null;
  }
}
