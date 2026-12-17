import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideChevronLeft, LucideChevronRight } from '@lucide/angular';
import * as THREE from 'three';
import { resolveBackendUrl } from '../../core/api_config';
import type { DiaryBookConfig, DiaryBookPage } from '../../entities/diary_book_models';
import {
  createDiarySheetGeometry,
  createPageCurlMaterial,
  getDiaryCurlParams,
} from './diary_book_geometry';
import { DiaryPageTextureManager } from './diary_page_canvas_renderer';

interface SheetGpuPair {
  readonly sheetIndex: number;
  readonly frontMat: THREE.ShaderMaterial;
  readonly backMat: THREE.ShaderMaterial;
  readonly frontMesh: THREE.Mesh;
  readonly backMesh: THREE.Mesh;
  lastProgress: number;
}

const PAGE_W = 4.65;
const PAGE_H = 4.75;
const SHEET_STEP_Z = 0.008;
const MIN_WEBGL_VIEWPORT_PX = 768;

@Component({
  selector: 'app-widget-diary-book-3d',
  imports: [CommonModule, LucideChevronLeft, LucideChevronRight],
  templateUrl: './diaryBook3d.html',
  styleUrl: './diaryBook3d.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetDiaryBook3d {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ngZone = inject(NgZone);

  readonly book = input.required<DiaryBookConfig>();
  readonly activePageIndex = input<number>(0);
  readonly interactiveOnly = input<boolean>(false);
  readonly backdropColor = input<string>('#F2E8D0');

  readonly pageChange = output<number>();

  readonly stageHost = viewChild<ElementRef<HTMLElement>>('stageHost');
  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('bookCanvas');

  readonly isWebGlEnabled = signal<boolean>(true);
  readonly internalPageIndex = signal<number>(0);

  readonly pages = computed(() => this.book().pages);
  readonly totalPages = computed(() => Math.max(1, this.pages().length));
  readonly currentPage = computed<DiaryBookPage>(() => {
    const list = this.pages();
    const idx = Math.max(0, Math.min(list.length - 1, this.internalPageIndex()));
    return list[idx] ?? list[0];
  });

  readonly resolvedMobileImage = computed(() => {
    const url = this.currentPage()?.imageUrl?.trim();
    return url ? resolveBackendUrl(url) : '';
  });

  readonly canGoPrev = computed(() => this.internalPageIndex() > 0);
  readonly canGoNext = computed(() => this.internalPageIndex() < this.totalPages() - 1);

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private bookGroup: THREE.Group | null = null;
  private sheetsGroup: THREE.Group | null = null;
  private coverMesh: THREE.Mesh | null = null;
  private ribbonMesh: THREE.Mesh | null = null;
  private baseLeftMesh: THREE.Mesh | null = null;
  private baseRightMesh: THREE.Mesh | null = null;
  private sharedSheetGeom: THREE.PlaneGeometry | null = null;
  private fallbackTexture: THREE.DataTexture | null = null;

  private textureManager: DiaryPageTextureManager | null = null;
  private sheetPairs: SheetGpuPair[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private currentConfig: DiaryBookConfig | null = null;

  private currentFloat = 0;
  private targetFloat = 0;
  private isScrollDriven = false;
  private rafId: number | null = null;
  private pointerActive = false;
  private pointerId = -1;
  private dragStartX = 0;
  private dragStartFloat = 0;
  private dragMoved = false;
  private lastDragVelocity = 0;
  private lastPointerX = 0;
  private lastPointerTime = 0;
  private lastEmittedPage = -1;
  private lastTextureCenterPage = -1;
  private pointerHostEl: HTMLElement | null = null;
  /** Chặn ScrollTrigger ghi đè ngược khi người dùng vừa thả tay kéo trang (chống nhảy lặp) */
  private dragSettleUntil = 0;

  constructor() {
    effect(() => {
      const extIdx = this.activePageIndex();
      const maxIdx = Math.max(0, this.book().pages.length - 1);
      const clamped = Math.max(0, Math.min(maxIdx, extIdx));
      this.internalPageIndex.set(clamped);

      if (!this.isScrollDriven && !this.pointerActive) {
        this.targetFloat = clamped;
        this.scheduleRender();
      }
    });

    effect(() => {
      const cfg = this.book();
      this.currentConfig = cfg;
      if (!this.scene) return;
      this.lastTextureCenterPage = -1;
      this.syncBookWithConfig(cfg);
      this.scheduleRender();
    });

    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;

      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const checkViewport = (): boolean =>
        this.interactiveOnly() || (!reduceMotion && window.innerWidth >= MIN_WEBGL_VIEWPORT_PX);

      const shouldUseWebGl = checkViewport();
      this.isWebGlEnabled.set(shouldUseWebGl);

      if (shouldUseWebGl) {
        this.ngZone.runOutsideAngular(() => this.initThreeScene());
      }

      const onWindowResize = () => {
        const nextWebGl = checkViewport();
        if (nextWebGl !== this.isWebGlEnabled()) {
          this.ngZone.run(() => this.isWebGlEnabled.set(nextWebGl));
          if (nextWebGl && !this.renderer) {
            queueMicrotask(() => this.ngZone.runOutsideAngular(() => this.initThreeScene()));
          } else if (!nextWebGl && this.renderer) {
            this.disposeThreeScene();
          }
        }
      };

      this.ngZone.runOutsideAngular(() => {
        window.addEventListener('resize', onWindowResize, { passive: true });
      });

      this.destroyRef.onDestroy(() => {
        window.removeEventListener('resize', onWindowResize);
        this.unbindPointerListeners();
        this.disposeThreeScene();
      });
    });
  }

  /**
   * API tốc độ cao cho GSAP ScrollTrigger: cập nhật thẳng tiến độ lật 0..(N-1)
   * hoàn toàn ngoài Angular Change Detection để giữ 60fps tuyệt đối.
   */
  setScrollProgress(floatPage: number | null): void {
    if (floatPage === null) {
      this.isScrollDriven = false;
      return;
    }
    this.isScrollDriven = true;
    if (this.pointerActive || performance.now() < this.dragSettleUntil) return;

    const maxIdx = Math.max(0, (this.currentConfig?.pages.length ?? 1) - 1);
    const clamped = Math.max(0, Math.min(maxIdx, floatPage));
    this.targetFloat = clamped;
    this.scheduleRender();
  }

  prevPage(): void {
    this.flipToPage(this.internalPageIndex() - 1);
  }

  nextPage(): void {
    this.flipToPage(this.internalPageIndex() + 1);
  }

  flipToPage(index: number): void {
    const maxIdx = Math.max(0, this.totalPages() - 1);
    const clamped = Math.max(0, Math.min(maxIdx, index));
    this.internalPageIndex.set(clamped);
    this.targetFloat = clamped;
    this.emitPageIfChanged(clamped);
    this.scheduleRender();
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this.isWebGlEnabled() || !this.renderer) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    this.pointerActive = true;
    this.pointerId = event.pointerId;
    this.dragStartX = event.clientX;
    this.lastPointerX = event.clientX;
    this.lastPointerTime = performance.now();
    this.dragStartFloat = this.currentFloat;
    this.dragMoved = false;
    this.lastDragVelocity = 0;
    this.pointerHostEl?.classList.add('is-dragging');
    this.pointerHostEl?.setPointerCapture?.(event.pointerId);
    this.scheduleRender();
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.pointerActive || event.pointerId !== this.pointerId) return;

    const hostWidth = this.pointerHostEl?.clientWidth || 720;
    const dx = event.clientX - this.dragStartX;
    if (Math.abs(dx) > 6) {
      this.dragMoved = true;
    }

    const now = performance.now();
    const dt = Math.max(8, now - this.lastPointerTime);
    this.lastDragVelocity = (event.clientX - this.lastPointerX) / dt;
    this.lastPointerX = event.clientX;
    this.lastPointerTime = now;

    const maxIdx = Math.max(0, (this.currentConfig?.pages.length ?? 1) - 1);
    const nextFloat = this.dragStartFloat - dx / (hostWidth * 0.42);
    this.targetFloat = Math.max(0, Math.min(maxIdx, nextFloat));
    this.scheduleRender();
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.pointerActive || event.pointerId !== this.pointerId) return;

    this.pointerHostEl?.releasePointerCapture?.(event.pointerId);
    this.pointerHostEl?.classList.remove('is-dragging');
    this.pointerActive = false;
    this.pointerId = -1;

    const maxIdx = Math.max(0, (this.currentConfig?.pages.length ?? 1) - 1);
    let snapped: number;

    if (!this.dragMoved) {
      const rect = this.pointerHostEl?.getBoundingClientRect();
      const clickedRight = rect ? event.clientX >= rect.left + rect.width / 2 : true;
      snapped = clickedRight
        ? Math.min(maxIdx, this.internalPageIndex() + 1)
        : Math.max(0, this.internalPageIndex() - 1);
    } else {
      const delta = this.targetFloat - this.dragStartFloat;
      const fastSwipeLeft = this.lastDragVelocity < -0.32;
      const fastSwipeRight = this.lastDragVelocity > 0.32;

      if (delta > 0.2 || fastSwipeLeft) {
        snapped = Math.min(maxIdx, Math.ceil(this.dragStartFloat + 0.01));
      } else if (delta < -0.2 || fastSwipeRight) {
        snapped = Math.max(0, Math.floor(this.dragStartFloat - 0.01));
      } else {
        snapped = Math.round(this.targetFloat);
      }
    }

    snapped = Math.max(0, Math.min(maxIdx, snapped));
    this.targetFloat = snapped;
    // Khóa nhận ngược từ ScrollTrigger trong 600ms để cú lật hít xong êm, không bị nhảy lặp lại
    this.dragSettleUntil = performance.now() + 600;
    this.ngZone.run(() => {
      this.internalPageIndex.set(snapped);
      this.emitPageIfChanged(snapped);
    });
    this.scheduleRender();
  };

  private bindPointerListeners(host: HTMLElement): void {
    this.unbindPointerListeners();
    this.pointerHostEl = host;
    host.addEventListener('pointerdown', this.handlePointerDown);
    host.addEventListener('pointermove', this.handlePointerMove);
    host.addEventListener('pointerup', this.handlePointerUp);
    host.addEventListener('pointercancel', this.handlePointerUp);
  }

  private unbindPointerListeners(): void {
    if (!this.pointerHostEl) return;
    this.pointerHostEl.removeEventListener('pointerdown', this.handlePointerDown);
    this.pointerHostEl.removeEventListener('pointermove', this.handlePointerMove);
    this.pointerHostEl.removeEventListener('pointerup', this.handlePointerUp);
    this.pointerHostEl.removeEventListener('pointercancel', this.handlePointerUp);
    this.pointerHostEl = null;
  }

  private emitPageIfChanged(index: number): void {
    if (index !== this.lastEmittedPage) {
      this.lastEmittedPage = index;
      this.pageChange.emit(index);
    }
  }

  private initThreeScene(): void {
    const canvas = this.canvasRef()?.nativeElement;
    const host = this.stageHost()?.nativeElement;
    if (!canvas || !host || this.renderer) return;

    const isCompact = window.innerWidth < 1024 || host.clientWidth < 680;
    this.textureManager = new DiaryPageTextureManager(isCompact);

    let renderer: THREE.WebGLRenderer;
    try {
      // alpha: true + antialias: false + stencil: false: nền trong suốt để lộ background thiết kế mà vẫn siêu nhẹ GPU
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
        stencil: false,
        powerPreference: 'default',
      });
    } catch {
      this.ngZone.run(() => this.isWebGlEnabled.set(false));
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(26, 2, 0.1, 80);
    this.camera = camera;

    const bookGroup = new THREE.Group();
    bookGroup.rotation.x = 0.04;
    scene.add(bookGroup);
    this.bookGroup = bookGroup;

    // 1 pixel texture kem làm fallback khởi tạo tức thì
    const fallbackTex = new THREE.DataTexture(new Uint8Array([250, 244, 228, 255]), 1, 1);
    fallbackTex.needsUpdate = true;
    this.fallbackTexture = fallbackTex;

    const cfg = this.currentConfig ?? this.book();

    // Bóng nền bán trong suốt mảnh dưới bìa sổ (hòa tự nhiên trên mọi nền phía sau)
    const deskShadowGeo = new THREE.PlaneGeometry(PAGE_W * 2 + 0.44, PAGE_H + 0.36);
    const deskShadowMat = new THREE.MeshBasicMaterial({
      color: '#1C1512',
      transparent: true,
      opacity: 0.14,
    });
    const deskShadowMesh = new THREE.Mesh(deskShadowGeo, deskShadowMat);
    deskShadowMesh.position.set(0.09, -0.11, -0.07);
    bookGroup.add(deskShadowMesh);

    // Bìa cứng gọn sắc nét (không xếp chồng nhiều hộp thừa)
    const coverGeo = new THREE.PlaneGeometry(PAGE_W * 2 + 0.32, PAGE_H + 0.26);
    const coverMat = new THREE.MeshBasicMaterial({
      color: cfg.coverColor || '#2F5D58',
    });
    const coverMesh = new THREE.Mesh(coverGeo, coverMat);
    coverMesh.position.set(0, 0, -0.05);
    bookGroup.add(coverMesh);
    this.coverMesh = coverMesh;

    // Viền chỉ mảnh màu kem ôm quanh bìa
    const borderGeo = new THREE.EdgesGeometry(coverGeo);
    const borderMat = new THREE.LineBasicMaterial({ color: '#F2E8D0' });
    const borderLine = new THREE.LineSegments(borderGeo, borderMat);
    borderLine.position.set(0, 0, -0.045);
    bookGroup.add(borderLine);

    // Dây ruy-băng mảnh đánh dấu trang ở đáy gáy
    const ribbonGeo = new THREE.PlaneGeometry(0.2, 0.34);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: cfg.ribbonColor || '#9B2D20',
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.position.set(0, -PAGE_H / 2 - 0.16, -0.04);
    bookGroup.add(ribbonMesh);
    this.ribbonMesh = ribbonMesh;

    // Hai mặt giấy nền trái/phải dùng MeshBasicMaterial (0 tải lighting PBR)
    const basePageGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H);
    const baseLeftMat = new THREE.MeshBasicMaterial({ map: fallbackTex });
    const baseRightMat = new THREE.MeshBasicMaterial({ map: fallbackTex });

    const baseLeft = new THREE.Mesh(basePageGeo, baseLeftMat);
    baseLeft.position.set(-PAGE_W / 2, 0, 0.001);
    bookGroup.add(baseLeft);
    this.baseLeftMesh = baseLeft;

    const baseRight = new THREE.Mesh(basePageGeo, baseRightMat);
    baseRight.position.set(PAGE_W / 2, 0, 0.001);
    bookGroup.add(baseRight);
    this.baseRightMesh = baseRight;

    // Dùng CHUNG 1 PlaneGeometry(26x6) cho mọi tờ giấy — 100% uốn cong góc giấy trên GPU Shader!
    this.sharedSheetGeom = createDiarySheetGeometry(PAGE_W, PAGE_H, 26, 6);

    const sheetsGroup = new THREE.Group();
    bookGroup.add(sheetsGroup);
    this.sheetsGroup = sheetsGroup;

    this.currentFloat = this.internalPageIndex();
    this.targetFloat = this.currentFloat;
    this.syncBookWithConfig(cfg);
    this.updateViewportSize();

    this.bindPointerListeners(host);
    this.resizeObserver = new ResizeObserver(() => {
      this.updateViewportSize();
      this.scheduleRender();
    });
    this.resizeObserver.observe(host);

    this.scheduleRender();
  }

  private syncBookWithConfig(cfg: DiaryBookConfig): void {
    if (!this.sheetsGroup || !this.textureManager || !this.sharedSheetGeom || !this.fallbackTexture) {
      return;
    }

    if (this.coverMesh) {
      (this.coverMesh.material as THREE.MeshBasicMaterial).color.set(cfg.coverColor || '#2F5D58');
    }
    if (this.ribbonMesh) {
      (this.ribbonMesh.material as THREE.MeshBasicMaterial).color.set(
        cfg.ribbonColor || '#9B2D20',
      );
    }

    const sheetCount = Math.max(0, cfg.pages.length - 1);
    const curl = getDiaryCurlParams();

    if (this.sheetPairs.length !== sheetCount) {
      this.disposeSheetsOnly();
      for (let i = 0; i < sheetCount; i++) {
        const frontMat = createPageCurlMaterial(
          THREE.FrontSide,
          false,
          PAGE_W,
          curl,
          this.fallbackTexture,
        );
        const backMat = createPageCurlMaterial(
          THREE.BackSide,
          true,
          PAGE_W,
          curl,
          this.fallbackTexture,
        );

        const frontMesh = new THREE.Mesh(this.sharedSheetGeom, frontMat);
        const backMesh = new THREE.Mesh(this.sharedSheetGeom, backMat);
        frontMesh.frustumCulled = false;
        backMesh.frustumCulled = false;

        this.sheetsGroup.add(frontMesh);
        this.sheetsGroup.add(backMesh);

        this.sheetPairs.push({
          sheetIndex: i,
          frontMat,
          backMat,
          frontMesh,
          backMesh,
          lastProgress: -1,
        });
      }
    }

    const maxIdx = Math.max(0, cfg.pages.length - 1);
    if (this.currentFloat > maxIdx) this.currentFloat = maxIdx;
    if (this.targetFloat > maxIdx) this.targetFloat = maxIdx;

    this.refreshWindowedTextures(cfg, Math.round(this.currentFloat), true);
    this.applyBookUniforms(this.currentFloat, true);
  }

  /**
   * CHỈ gắn lại texture khi đổi trang (hoặc đổi dữ liệu CMS) — tuyệt đối KHÔNG chạy mỗi frame!
   */
  private refreshWindowedTextures(
    cfg: DiaryBookConfig,
    centerPage: number,
    force = false,
  ): void {
    if (!this.textureManager || cfg.pages.length === 0) return;
    if (!force && centerPage === this.lastTextureCenterPage) return;
    this.lastTextureCenterPage = centerPage;

    const onReady = () => this.scheduleRender();
    const lastIdx = cfg.pages.length - 1;

    if (this.baseLeftMesh) {
      const mat = this.baseLeftMesh.material as THREE.MeshBasicMaterial;
      const tex = this.textureManager.getPageTexture(cfg, 0, 'left', onReady);
      if (mat.map !== tex) {
        mat.map = tex;
        mat.needsUpdate = true;
      }
    }
    if (this.baseRightMesh) {
      const mat = this.baseRightMesh.material as THREE.MeshBasicMaterial;
      const tex = this.textureManager.getPageTexture(cfg, lastIdx, 'right', onReady);
      if (mat.map !== tex) {
        mat.map = tex;
        mat.needsUpdate = true;
      }
    }

    for (const pair of this.sheetPairs) {
      const idx = pair.sheetIndex;
      const inWindow = Math.abs(idx - centerPage) <= 2 || Math.abs(idx + 1 - centerPage) <= 2;
      if (!inWindow) continue;

      const frontTex = this.textureManager.getPageTexture(cfg, idx, 'right', onReady);
      if (pair.frontMat.uniforms['uMap'].value !== frontTex) {
        pair.frontMat.uniforms['uMap'].value = frontTex;
      }

      const backTex = this.textureManager.getPageTexture(cfg, idx + 1, 'left', onReady);
      if (pair.backMat.uniforms['uMap'].value !== backTex) {
        pair.backMat.uniforms['uMap'].value = backTex;
      }
    }

    this.textureManager.pruneOutsideWindow(cfg, centerPage, 2);
  }

  /**
   * Cập nhật duy nhất 2 biến uniform float trên GPU — chi phí < 0.05ms mỗi frame.
   */
  private applyBookUniforms(bookFloat: number, forceAll = false): void {
    const totalSheets = this.sheetPairs.length;
    if (totalSheets === 0) return;

    for (let i = 0; i < totalSheets; i++) {
      const pair = this.sheetPairs[i];
      const rawP = Math.max(0, Math.min(1, bookFloat - i));
      // S-curve mượt (smoothstep) giúp từng tờ giấy khởi tốc nhẹ và đáp xuống êm tay thay vì chạy thẳng đơ
      const p = rawP * rawP * (3 - 2 * rawP);

      if (!forceAll && Math.abs(p - pair.lastProgress) < 0.0003) {
        continue;
      }
      pair.lastProgress = p;

      const rightStackZ = (totalSheets - i) * SHEET_STEP_Z;
      const leftStackZ = (i + 1) * SHEET_STEP_Z;
      const baseZ = rightStackZ + (leftStackZ - rightStackZ) * p;

      pair.frontMat.uniforms['uFlip'].value = p;
      pair.frontMat.uniforms['uBaseZ'].value = baseZ;
      pair.backMat.uniforms['uFlip'].value = p;
      pair.backMat.uniforms['uBaseZ'].value = baseZ;
    }
  }

  private updateViewportSize(): void {
    const host = this.stageHost()?.nativeElement;
    if (!host || !this.renderer || !this.camera) return;

    const width = Math.max(320, host.clientWidth);
    const height = Math.max(280, host.clientHeight);
    this.renderer.setSize(width, height, false);

    const aspect = width / height;
    this.camera.aspect = aspect;

    // Ôm sát khung nhìn để cuốn sổ to, rõ, chiếm ~94% chiều ngang/dọc sân khấu
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const neededDistH = 5.38 / (2 * Math.tan(fovRad / 2));
    const neededDistW = 9.95 / (2 * Math.tan(fovRad / 2) * aspect);
    const dist = Math.max(neededDistH, neededDistW);

    this.camera.position.set(0, -dist * 0.04, dist);
    this.camera.lookAt(0, -0.02, 0);
    this.camera.updateProjectionMatrix();
  }

  private scheduleRender(): void {
    if (this.rafId !== null || !this.renderer) return;
    this.ngZone.runOutsideAngular(() => {
      this.rafId = window.requestAnimationFrame(this.tickFrame);
    });
  }

  private readonly tickFrame = (): void => {
    this.rafId = null;
    if (!this.renderer || !this.scene || !this.camera) return;

    const diff = this.targetFloat - this.currentFloat;
    const isMoving = Math.abs(diff) > 0.0005;

    if (isMoving) {
      // Quán tính mượt trên cả cuộn chuột & vuốt tay giúp từng nấc con lăn hóa thành đường lật mềm
      const ease = this.pointerActive ? 0.34 : 0.22;
      this.currentFloat += diff * ease;
    } else {
      this.currentFloat = this.targetFloat;
    }

    const nearestPage = Math.round(this.currentFloat);
    if (this.currentConfig) {
      this.refreshWindowedTextures(this.currentConfig, nearestPage);
    }

    this.applyBookUniforms(this.currentFloat);
    this.renderer.render(this.scene, this.camera);

    if (isMoving || this.pointerActive) {
      this.rafId = window.requestAnimationFrame(this.tickFrame);
    }
  };

  private disposeSheetsOnly(): void {
    if (!this.sheetsGroup) return;
    for (const pair of this.sheetPairs) {
      this.sheetsGroup.remove(pair.frontMesh);
      this.sheetsGroup.remove(pair.backMesh);
      pair.frontMat.dispose();
      pair.backMat.dispose();
    }
    this.sheetPairs = [];
  }

  private disposeThreeScene(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.unbindPointerListeners();

    this.disposeSheetsOnly();
    this.sharedSheetGeom?.dispose();
    this.sharedSheetGeom = null;

    this.fallbackTexture?.dispose();
    this.fallbackTexture = null;

    this.textureManager?.disposeAll();
    this.textureManager = null;

    if (this.scene) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
    }

    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.bookGroup = null;
    this.sheetsGroup = null;
    this.coverMesh = null;
    this.ribbonMesh = null;
    this.baseLeftMesh = null;
    this.baseRightMesh = null;
  }
}
