import { Injectable } from '@angular/core';

type FaceApiModule = typeof import('@vladmandic/face-api');

/**
 * Service lõi nhận diện khuôn mặt AI trên trình duyệt (@vladmandic/face-api).
 * Lazy-load thư viện & 3 model nhẹ từ /models/face-api để không làm nặng bundle Desktop.
 */
@Injectable({ providedIn: 'root' })
export class FaceRecognitionService {
  private faceApi: FaceApiModule | null = null;
  private loadPromise: Promise<FaceApiModule> | null = null;
  private readonly modelBaseUrl = '/models/face-api';

  async ensureModelsLoaded(): Promise<FaceApiModule> {
    if (this.faceApi) return this.faceApi;
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const mod = await import('@vladmandic/face-api');
        await Promise.all([
          mod.nets.tinyFaceDetector.loadFromUri(this.modelBaseUrl),
          mod.nets.faceLandmark68TinyNet.loadFromUri(this.modelBaseUrl),
          mod.nets.faceRecognitionNet.loadFromUri(this.modelBaseUrl),
        ]);
        this.faceApi = mod;
        return mod;
      })().catch((err) => {
        this.loadPromise = null;
        throw err;
      });
    }
    return this.loadPromise;
  }

  async openCamera(
    videoEl: HTMLVideoElement,
    facingMode: 'user' | 'environment' = 'user'
  ): Promise<MediaStream> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Trình duyệt không hỗ trợ mở camera (yêu cầu HTTPS).');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 480 },
        height: { ideal: 480 },
      },
      audio: false,
    });

    videoEl.srcObject = stream;
    videoEl.muted = true;
    videoEl.playsInline = true;
    await videoEl.play();
    return stream;
  }

  stopStream(stream: MediaStream | null, videoEl?: HTMLVideoElement | null): void {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
  }

  /**
   * Bắt đúng 1 khuôn mặt duy nhất, rõ nét, đủ gần và nhìn thẳng vào camera -> trả vector 128 chiều.
   */
  async detectSingleFaceDescriptor(videoEl: HTMLVideoElement): Promise<number[]> {
    const faceapi = await this.ensureModelsLoaded();
    const options = new faceapi.TinyFaceDetectorOptions({
      inputSize: 256,
      scoreThreshold: 0.7,
    });

    const detections = await faceapi
      .detectAllFaces(videoEl, options)
      .withFaceLandmarks(true)
      .withFaceDescriptors();

    if (detections.length === 0) {
      throw new Error('Không thấy khuôn mặt rõ nét. Vui lòng nhìn thẳng đủ sáng.');
    }
    if (detections.length > 1) {
      throw new Error('Phát hiện nhiều hơn 1 khuôn mặt. Vui lòng chỉ để mình bạn trong khung hình.');
    }

    const det = detections[0];
    const box = det.detection.box;
    const videoW = videoEl.videoWidth || 480;
    if (box.width < videoW * 0.2) {
      throw new Error('Khuôn mặt quá nhỏ. Vui lòng đưa mặt lại gần camera hơn.');
    }

    // Kiểm tra góc nhìn thẳng (Frontal Check) dựa trên 68 điểm landmarks (mắt trái, mắt phải, đầu mũi)
    const leftEye = det.landmarks.getLeftEye();
    const rightEye = det.landmarks.getRightEye();
    const nose = det.landmarks.getNose();
    if (leftEye.length > 0 && rightEye.length > 0 && nose.length >= 4) {
      const avgPoint = (pts: { x: number; y: number }[]) => ({
        x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
        y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
      });
      const l = avgPoint(leftEye);
      const r = avgPoint(rightEye);
      const n = nose[3]; // Đỉnh mũi
      const eyeSpan = Math.abs(r.x - l.x);

      if (eyeSpan < 20) {
        throw new Error('Không xác định được góc mặt. Vui lòng đưa mặt lại gần và nhìn thẳng.');
      }

      const distL = Math.abs(n.x - l.x);
      const distR = Math.abs(r.x - n.x);
      const yawSymmetry = Math.min(distL, distR) / Math.max(distL, distR, 0.0001);
      const rollRatio = Math.abs(r.y - l.y) / eyeSpan;

      if (yawSymmetry < 0.55 || rollRatio > 0.25) {
        throw new Error('Vui lòng nhìn thẳng trực diện vào camera (không quay nghiêng mặt).');
      }
    }

    return Array.from(det.descriptor);
  }

  /**
   * Chụp 2 khung hình liên tiếp cách nhau 200ms, kiểm tra độ ổn định (<= 0.22) rồi lấy trung bình
   * để chống spam nút bấm hoặc khung hình mờ/nhiễu.
   */
  async captureStableFaceDescriptor(
    videoEl: HTMLVideoElement,
    delayMs = 200,
    maxDrift = 0.22
  ): Promise<number[]> {
    const first = await this.detectSingleFaceDescriptor(videoEl);
    await new Promise((r) => setTimeout(r, delayMs));
    const second = await this.detectSingleFaceDescriptor(videoEl);

    let sumSq = 0;
    for (let i = 0; i < first.length; i++) {
      const diff = first[i] - second[i];
      sumSq += diff * diff;
    }
    const drift = Math.sqrt(sumSq);
    if (drift > maxDrift) {
      throw new Error('Khuôn mặt chưa ổn định. Vui lòng giữ yên mặt nhìn thẳng 1 giây rồi thử lại.');
    }

    return first.map((v, i) => Number(((v + second[i]) / 2).toFixed(6)));
  }
}
