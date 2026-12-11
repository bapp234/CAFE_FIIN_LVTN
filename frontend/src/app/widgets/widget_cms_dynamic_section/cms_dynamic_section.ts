import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { resolveBackendUrl } from '../../core/api_config';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { PublicCmsSectionDto } from '../../services/cms_public_service';

@Component({
  selector: 'app-widget-cms-dynamic-section',
  standalone: true,
  imports: [RouterLink, MediaFrameComponent],
  templateUrl: './cms_dynamic_section.html',
  styleUrl: './cms_dynamic_section.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetCmsDynamicSection {
  readonly section = input.required<PublicCmsSectionDto>();

  readonly primaryBanner = computed(() => this.section().banners?.[0] ?? null);

  readonly resolvedImage = computed(() => {
    const bannerImg = this.primaryBanner()?.imageUrl;
    const secImg = this.section().imageUrl;
    const raw = (bannerImg || secImg || '').trim();
    return raw ? resolveBackendUrl(raw) : '';
  });

  readonly resolvedTitle = computed(
    () => this.primaryBanner()?.title || this.section().title,
  );

  readonly resolvedSubtitle = computed(
    () => this.primaryBanner()?.subtitle || this.section().subtitle || '',
  );

  readonly resolvedDescription = computed(
    () => this.primaryBanner()?.description || this.section().description || '',
  );

  readonly resolvedLink = computed(
    () => this.primaryBanner()?.targetUrl || this.section().ctaLink || '',
  );

  readonly resolvedCtaLabel = computed(
    () => this.section().ctaLabel || 'Khám phá ngay',
  );

  readonly marqueeText = computed(() => {
    const banners = this.section().banners || [];
    const text = banners.map((b) => b.contentText || b.title).filter(Boolean).join('  ★  ');
    return text || this.section().subtitle || this.section().title;
  });
}
