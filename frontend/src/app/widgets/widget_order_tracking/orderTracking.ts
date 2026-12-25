import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  LucideCheck,
  LucideClock,
  LucideFastForward,
  LucideMapPin,
  LucidePackageCheck,
  LucideTruck,
} from '@lucide/angular';
import { CustomerOrderDto } from '../../services/customer_order_service';

const ORDER_STAGES = [
  { key: 'Pending', label: 'Chờ duyệt' },
  { key: 'Processing', label: 'Pha chế' },
  { key: 'Ready', label: 'Pha xong' },
  { key: 'Delivering', label: 'Đang giao' },
  { key: 'Completed', label: 'Hoàn thành' },
] as const;

@Component({
  selector: 'app-order-tracking',
  standalone: true,
  imports: [
    CommonModule,
    LucideCheck,
    LucideClock,
    LucideFastForward,
    LucideMapPin,
    LucidePackageCheck,
    LucideTruck,
  ],
  templateUrl: './orderTracking.html',
  styleUrl: './orderTracking.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetOrderTracking {
  private readonly destroyRef = inject(DestroyRef);

  readonly order = input.required<CustomerOrderDto>();
  readonly confirming = input<boolean>(false);
  readonly confirmReceived = output<number>();

  readonly stages = ORDER_STAGES;
  readonly nowMs = signal(Date.now());
  readonly demoOffsetMinutes = signal(0);

  constructor() {
    const timer = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  readonly currentStepIndex = computed(() => {
    const status = this.order().orderStatus;
    switch (status) {
      case 'Pending':
      case 'Confirmed':
        return 0;
      case 'Processing':
        return 1;
      case 'Ready':
        return 2;
      case 'Delivering':
        return 3;
      case 'Completed':
        return 4;
      default:
        return -1;
    }
  });

  readonly isDelivering = computed(() => this.order().orderStatus === 'Delivering');
  readonly canCustomerConfirm = computed(
    () => this.order().orderStatus === 'Delivering' && this.order().paymentStatus === 'Paid'
  );

  readonly progressPercent = computed<number>(() => {
    const startMs = Date.parse(this.order().deliveringAt ?? '');
    const endMs = Date.parse(this.order().estimatedDeliveryAt ?? '');
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return 20;
    }
    const virtualNowMs = this.nowMs() + this.demoOffsetMinutes() * 60_000;
    const rawPct = Math.round(((virtualNowMs - startMs) / (endMs - startMs)) * 100);
    return Math.max(5, Math.min(95, rawPct));
  });

  readonly remainingMinutes = computed<number | null>(() => {
    const endMs = Date.parse(this.order().estimatedDeliveryAt ?? '');
    if (Number.isNaN(endMs)) {
      return null;
    }
    const virtualNowMs = this.nowMs() + this.demoOffsetMinutes() * 60_000;
    return Math.max(0, Math.ceil((endMs - virtualNowMs) / 60_000));
  });

  fastForwardDemo(): void {
    this.demoOffsetMinutes.update((m) => m + 5);
  }

  resetDemoOffset(): void {
    this.demoOffsetMinutes.set(0);
  }

  onConfirmReceived(): void {
    if (!this.canCustomerConfirm() || this.confirming()) return;
    this.confirmReceived.emit(this.order().orderId);
  }
}
