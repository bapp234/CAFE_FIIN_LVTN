import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { resolveBackendUrl } from '../core/api_config';
import {
  CmsPublicService,
  PublicCmsArticleListItemDto,
} from './cms_public_service';
import {
  CustomerOrderService,
  PublicMembershipVoucherDto,
} from './customer_order_service';

export interface SearchProductCard {
  id: string;
  name: string;
  categoryName: string;
  price: number;
  image: string;
  badge?: string;
  description: string;
  isFeatured: boolean;
}

export interface SearchArticleCard {
  id: number;
  slug: string;
  title: string;
  categoryName: string;
  summary: string;
  thumbnail: string;
  dateLabel: string;
  readTimeLabel: string;
  isFeatured: boolean;
}

export interface SearchVoucherCard {
  id: number;
  code: string;
  title: string;
  description: string;
  discountShort: string;
  minOrderLabel: string;
  expiryLabel: string;
  pointsCost: number;
  isFree: boolean;
}

export interface SiteSearchResult {
  products: SearchProductCard[];
  articles: SearchArticleCard[];
  vouchers: SearchVoucherCard[];
  total: number;
}

export function normalizeVietnamese(raw: string | null | undefined): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function matchesViQuery(
  fields: Array<string | null | undefined>,
  query: string
): boolean {
  const normQ = normalizeVietnamese(query);
  if (!normQ) return true;
  const tokens = normQ.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = fields.map((f) => normalizeVietnamese(f)).join(' ');
  return tokens.every((tk) => haystack.includes(tk));
}

@Injectable({ providedIn: 'root' })
export class SiteSearchService {
  private readonly orderService = inject(CustomerOrderService);
  private readonly cmsPublicService = inject(CmsPublicService);

  readonly isLoading = signal<boolean>(false);
  readonly isLoaded = signal<boolean>(false);
  readonly products = signal<SearchProductCard[]>([]);
  readonly articles = signal<SearchArticleCard[]>([]);
  readonly vouchers = signal<SearchVoucherCard[]>([]);

  private loadPromise: Promise<void> | null = null;

  ensureLoaded(): Promise<void> {
    if (this.isLoaded()) {
      return Promise.resolve();
    }
    if (!this.loadPromise) {
      this.loadPromise = this.fetchAll().finally(() => {
        this.loadPromise = null;
      });
    }
    return this.loadPromise;
  }

  search(query: string): SiteSearchResult {
    const products = this.products().filter((p) =>
      matchesViQuery([p.name, p.categoryName, p.description, p.badge], query)
    );
    const articles = this.articles().filter((a) =>
      matchesViQuery([a.title, a.categoryName, a.summary], query)
    );
    const vouchers = this.vouchers().filter((v) =>
      matchesViQuery([v.code, v.title, v.description, v.discountShort], query)
    );
    return {
      products,
      articles,
      vouchers,
      total: products.length + articles.length + vouchers.length,
    };
  }

  formatPrice(price: number): string {
    return `${Math.round(price).toLocaleString('vi-VN')}đ`;
  }

  private async fetchAll(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [menu, articlesRes, membership] = await Promise.all([
        this.orderService.getMenu().catch(() => null),
        firstValueFrom(this.cmsPublicService.getArticles({ page: 1, pageSize: 50 })).catch(() => null),
        this.orderService.loadPublicMembershipOverview().catch(() => null),
      ]);

      if (menu) {
        const catMap = new Map<number, string>();
        for (const c of menu.categories) {
          catMap.set(c.categoryId, c.categoryName);
        }
        const priceMap = new Map<number, number>();
        for (const v of menu.variants) {
          if (v.isDefault || !priceMap.has(v.productId)) {
            priceMap.set(v.productId, v.price);
          }
        }
        this.products.set(
          menu.products.map((p) => ({
            id: String(p.productId),
            name: p.productName,
            categoryName: catMap.get(p.categoryId) || 'Thực đơn Fiin',
            price: priceMap.get(p.productId) ?? p.basePrice,
            image: p.imageUrl || '',
            badge: p.badgeText || (p.isFeatured ? 'Nổi bật' : undefined),
            description: p.description || '',
            isFeatured: Boolean(p.isFeatured),
          }))
        );
      }

      if (articlesRes?.success && articlesRes.data?.items) {
        this.articles.set(
          articlesRes.data.items.map((a: PublicCmsArticleListItemDto) => ({
            id: a.articleId,
            slug: a.slug,
            title: a.title,
            categoryName: a.categoryName || 'Chuyện phiếm',
            summary: a.summary || '',
            thumbnail: a.thumbnailUrl ? resolveBackendUrl(a.thumbnailUrl) : '',
            dateLabel: this.formatDate(a.publishedAt || a.createdAt),
            readTimeLabel: `${Math.max(1, a.readTimeMinutes || 3)} phút đọc`,
            isFeatured: Boolean(a.isFeatured),
          }))
        );
      }

      if (membership?.vouchers?.length) {
        this.vouchers.set(
          membership.vouchers.map((v: PublicMembershipVoucherDto) => ({
            id: v.voucherId,
            code: v.voucherCode,
            title: v.voucherName,
            description:
              v.description || `Áp dụng cho đơn từ ${this.formatPrice(v.minOrderAmount)}`,
            discountShort: this.formatDiscountShort(v.discountType, v.discountValue),
            minOrderLabel: `Từ ${this.formatPrice(v.minOrderAmount)}`,
            expiryLabel: v.endAt ? `Đến ${this.formatDate(v.endAt)}` : 'Đang áp dụng',
            pointsCost: v.pointsCost,
            isFree: v.pointsCost <= 0,
          }))
        );
      }

      this.isLoaded.set(true);
    } finally {
      this.isLoading.set(false);
    }
  }

  private formatDiscountShort(discountType: string, value: number): string {
    const norm = (discountType || '').trim().toLowerCase();
    if (norm === 'percent' || norm === 'percentage') {
      return `-${Math.round(value)}%`;
    }
    if (value >= 1000 && value % 1000 === 0) {
      return `-${value / 1000}K`;
    }
    return `-${this.formatPrice(value)}`;
  }

  private formatDate(raw: string | null | undefined): string {
    if (!raw) return 'Đang áp dụng';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return 'Đang áp dụng';
    return d.toLocaleDateString('vi-VN');
  }
}
