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
   * Bắt đúng 1 khuôn mặt duy nhất từ khung hình camera và trích xuất vector 128 chiều.
   */
  async detectSingleFaceDescriptor(videoEl: HTMLVideoElement): Promise<number[]> {
    const faceapi = await this.ensureModelsLoaded();
    const options = new faceapi.TinyFaceDetectorOptions({
      inputSize: 224,
      scoreThreshold: 0.55,
    });

    const detections = await faceapi
      .detectAllFaces(videoEl, options)
      .withFaceLandmarks(true)
      .withFaceDescriptors();

    if (detections.length === 0) {
      throw new Error('Không thấy khuôn mặt trong khung hình. Vui lòng nhìn thẳng đủ sáng.');
    }
    if (detections.length > 1) {
      throw new Error('Phát hiện nhiều hơn 1 khuôn mặt. Vui lòng chỉ để mình bạn trong khung hình.');
    }

    return Array.from(detections[0].descriptor);
  }
}
