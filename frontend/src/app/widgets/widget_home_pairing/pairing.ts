import {
    AfterViewInit,
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    OnDestroy,
    computed,
    input,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
    LucideCheck,
    LucideCoffee,
    LucideCroissant,
    LucidePlus,
    LucideShoppingBag,
    LucideSparkles,
} from '@lucide/angular';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Product } from '../../pages/page_home/home_models';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';

gsap.registerPlugin(ScrollTrigger);

export interface PairingComboSelection {
    food: Product;
    drink: Product;
    comboPrice: number;
    savedAmount: number;
}

@Component({
    selector: 'app-widget-home-pairing',
    imports: [
        CommonModule,
        LucideSparkles,
        LucideCoffee,
        LucideCroissant,
        LucidePlus,
        LucideCheck,
        LucideShoppingBag,
        MediaFrameComponent,
    ],
    templateUrl: './pairing.html',
    styleUrl: './pairing.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetHomePairing implements AfterViewInit, OnDestroy {
    readonly sectionId = input<string>('goc-diem-tam');
    readonly badge = input<string>('BỮA SÁNG CHUẨN GU');
    readonly title = input<string>('GÓC ĐIỂM TÂM SÀI GÒN');
    readonly subtitle = input<string>('Ghép bất kỳ 1 ly nước lẻ + 1 bánh ngọt — Tự động giảm ngay 10.000đ trong giỏ hàng');
    readonly heroImage = input.required<string>();

    // Danh sách bánh & danh sách cà phê gợi ý ghép cặp
    readonly foodItems = input.required<Product[]>();
    readonly drinkOptions = input.required<Product[]>();

    // Sự kiện khi bấm vào 1 món lẻ hoặc thêm cả Combo
    readonly selectSingleProduct = output<Product>();
    readonly addComboToCart = output<PairingComboSelection>();

    readonly sectionRef = viewChild.required<ElementRef<HTMLElement>>('pairingSection');
    readonly priceBoxRef = viewChild<ElementRef<HTMLElement>>('comboPriceEl');

    // State chọn món để ghép cặp
    readonly selectedFoodIndex = signal<number>(0);
    readonly selectedDrinkIndex = signal<number>(0);

    readonly activeFood = computed(() => this.foodItems()[this.selectedFoodIndex()] ?? this.foodItems()[0]);
    readonly activeDrink = computed(() => this.drinkOptions()[this.selectedDrinkIndex()] ?? this.drinkOptions()[0]);

    // Khớp quy tắc tự động giảm 10.000đ/cặp nước + bánh trong sp_CUST_PlaceOrder
    readonly originalTotal = computed(() => (this.activeFood()?.price ?? 0) + (this.activeDrink()?.price ?? 0));
    readonly savedAmount = computed(() => Math.min(this.originalTotal(), 10_000));
    readonly comboPrice = computed(() => Math.max(0, this.originalTotal() - this.savedAmount()));

    private gsapCtx?: gsap.Context;

    ngAfterViewInit(): void {
        this.gsapCtx = gsap.context(() => {
            const el = this.sectionRef().nativeElement;

            gsap.from('.gsap-pairing-reveal', {
                y: 24,
                opacity: 0,
                duration: 0.6,
                stagger: 0.1,
                ease: 'power3.out',
                clearProps: 'transform',
                scrollTrigger: {
                    trigger: el,
                    start: 'top 86%',
                    once: true,
                },
            });
        }, this.sectionRef().nativeElement);
    }

    ngOnDestroy(): void {
        this.gsapCtx?.revert();
    }

    chooseFood(index: number): void {
        if (this.selectedFoodIndex() === index) return;
        this.selectedFoodIndex.set(index);
        this.animatePriceChange();
    }

    chooseDrink(index: number): void {
        if (this.selectedDrinkIndex() === index) return;
        this.selectedDrinkIndex.set(index);
        this.animatePriceChange();
    }

    onAddCombo(event: MouseEvent): void {
        const food = this.activeFood();
        const drink = this.activeDrink();
        if (!food || !drink) return;

        gsap.fromTo(
            event.currentTarget as HTMLElement,
            { scale: 0.95 },
            {
                scale: 1,
                duration: 0.28,
                ease: 'back.out(2)',
                onComplete: () => {
                    this.addComboToCart.emit({
                        food,
                        drink,
                        comboPrice: this.comboPrice(),
                        savedAmount: this.savedAmount(),
                    });
                },
            }
        );
    }

    formatPrice(price: number): string {
        return price.toLocaleString('vi-VN') + 'đ';
    }

    private animatePriceChange(): void {
        const el = this.priceBoxRef()?.nativeElement;
        if (!el) return;
        gsap.fromTo(
            el,
            { y: -6, opacity: 0.4 },
            { y: 0, opacity: 1, duration: 0.25, ease: 'power2.out' }
        );
    }
}