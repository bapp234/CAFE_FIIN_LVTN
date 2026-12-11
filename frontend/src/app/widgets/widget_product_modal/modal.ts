import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideFileEdit,
  LucideMinus,
  LucidePlus,
  LucideShoppingBag,
  LucideX,
} from '@lucide/angular';
import gsap from 'gsap';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { CustomerOrderService, MenuVariantDto } from '../../services/customer_order_service';

export interface ToppingOption {
  id: string;
  name: string;
  price: number;
}

export interface ModalProduct {
  id: string;
  productId?: number;
  name: string;
  brand?: string;
  price: number;
  image: string;
  badge?: string;
  category: string;
  description?: string;
}

export interface CustomizedItem {
  product: ModalProduct;
  variantId?: number;
  size: string;
  sugar?: string;
  ice?: string;
  toppings?: ToppingOption[];
  note?: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

@Component({
  selector: 'app-widget-product-modal',
  imports: [
    FormsModule,
    LucideX,
    LucidePlus,
    LucideMinus,
    LucideShoppingBag,
    LucideCheck,
    LucideFileEdit,
    MediaFrameComponent,
  ],
  templateUrl: './modal.html',
  styleUrl: './modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'handleClose()',
  },
})
export class WidgetProductModal implements AfterViewInit, OnDestroy {
  private readonly orderService = inject(CustomerOrderService);

  readonly product = input.required<ModalProduct>();
  readonly variants = input<MenuVariantDto[]>([]);

  readonly closeModal = output<void>();
  readonly addToCart = output<CustomizedItem>();

  readonly backdropRef = viewChild.required<ElementRef<HTMLElement>>('backdrop');
  readonly sheetRef = viewChild.required<ElementRef<HTMLElement>>('modalSheet');
  readonly qtyRef = viewChild<ElementRef<HTMLElement>>('qtyEl');
  readonly totalRef = viewChild<ElementRef<HTMLElement>>('totalEl');

  readonly productVariants = computed<MenuVariantDto[]>(() => {
    const passed = this.variants();
    if (passed.length > 0) return passed;
    const prod = this.product();
    const pid = prod.productId ?? Number(prod.id);
    return (this.orderService.menu()?.variants ?? []).filter((v) => v.productId === pid);
  });

  readonly selectedVariantId = signal<number | null>(null);
  readonly note = signal<string>('');
  readonly modalQuantity = signal<number>(1);
  readonly isClosing = signal<boolean>(false);

  readonly selectedVariant = computed<MenuVariantDto | null>(() => {
    const list = this.productVariants();
    if (list.length === 0) return null;
    const id = this.selectedVariantId();
    return list.find((v) => v.variantId === id) ?? list[0];
  });

  readonly isSelectedSoldOut = computed<boolean>(() => {
    const v = this.selectedVariant();
    return v ? this.isVariantSoldOut(v) : false;
  });

  readonly maxQty = computed<number | null>(() => {
    const q = this.selectedVariant()?.maxSellableQty;
    return q != null && q > 0 ? Math.floor(q) : null;
  });

  readonly canIncrement = computed<boolean>(() => {
    if (this.isSelectedSoldOut()) return false;
    const max = this.maxQty();
    return max === null || this.modalQuantity() < max;
  });

  readonly unitPrice = computed<number>(
    () => this.selectedVariant()?.price ?? this.product().price
  );

  readonly totalPrice = computed<number>(() => this.unitPrice() * this.modalQuantity());

  private gsapCtx?: gsap.Context;

  constructor() {
    effect(() => {
      // Khởi tạo biến thể mặc định còn hàng mỗi khi mở sản phẩm mới
      this.product();
      const list = this.productVariants();
      const preferred =
        list.find((v) => v.isDefault && !this.isVariantSoldOut(v)) ??
        list.find((v) => !this.isVariantSoldOut(v)) ??
        list[0] ??
        null;
      this.selectedVariantId.set(preferred ? preferred.variantId : null);
      this.modalQuantity.set(1);
      this.note.set('');
    });
  }

  ngAfterViewInit(): void {
    const isMobile = window.innerWidth < 640;

    this.gsapCtx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

      tl.fromTo(
        this.backdropRef().nativeElement,
        { opacity: 0 },
        { opacity: 1, duration: 0.2 }
      ).fromTo(
        this.sheetRef().nativeElement,
        isMobile ? { y: 40, opacity: 0 } : { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.26 },
        '-=0.12'
      );
    }, this.backdropRef().nativeElement);
  }

  ngOnDestroy(): void {
    this.gsapCtx?.revert();
  }

  isVariantSoldOut(v: MenuVariantDto): boolean {
    return v.maxSellableQty != null && v.maxSellableQty <= 0;
  }

  selectVariant(v: MenuVariantDto): void {
    if (this.isVariantSoldOut(v) || this.selectedVariantId() === v.variantId) return;
    this.selectedVariantId.set(v.variantId);
    if (v.maxSellableQty != null && v.maxSellableQty > 0) {
      const cap = Math.floor(v.maxSellableQty);
      if (this.modalQuantity() > cap) {
        this.modalQuantity.set(cap);
      }
    }
    this.bumpPrice();
  }

  handleClose(): void {
    if (this.isClosing()) return;
    this.isClosing.set(true);

    const tl = gsap.timeline({
      onComplete: () => this.closeModal.emit(),
    });

    tl.to(this.sheetRef().nativeElement, {
      y: 16,
      opacity: 0,
      duration: 0.18,
      ease: 'power2.in',
    }).to(
      this.backdropRef().nativeElement,
      { opacity: 0, duration: 0.14 },
      '-=0.1'
    );
  }

  increment(): void {
    if (!this.canIncrement()) return;
    this.modalQuantity.update((q) => q + 1);
    this.bumpQty();
    this.bumpPrice();
  }

  decrement(): void {
    if (this.modalQuantity() <= 1) return;
    this.modalQuantity.update((q) => q - 1);
    this.bumpQty();
    this.bumpPrice();
  }

  submit(): void {
    if (this.isSelectedSoldOut()) return;
    const chosen = this.selectedVariant();
    this.addToCart.emit({
      product: this.product(),
      variantId: chosen?.variantId,
      size: chosen?.sizeName ?? 'Tiêu chuẩn',
      note: this.note().trim() || undefined,
      quantity: this.modalQuantity(),
      unitPrice: this.unitPrice(),
      totalPrice: this.totalPrice(),
    });
  }

  formatPrice(p: number): string {
    return p.toLocaleString('vi-VN') + 'đ';
  }

  private bumpQty(): void {
    const el = this.qtyRef()?.nativeElement;
    if (!el) return;
    gsap.fromTo(el, { scale: 1.2 }, { scale: 1, duration: 0.18 });
  }

  private bumpPrice(): void {
    const el = this.totalRef()?.nativeElement;
    if (!el) return;
    gsap.fromTo(el, { y: -3, opacity: 0.6 }, { y: 0, opacity: 1, duration: 0.18 });
  }
}
