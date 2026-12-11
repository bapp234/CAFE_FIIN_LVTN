import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Title, Meta } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { initCmsPreviewBridge, loadAndApplyPageOverrides } from '../../core/cms_inline_editor';
import { WidgetLandingHeader } from '../../widgets/widget_landingHeader/landingHeader';
import { WidgetLandingHero } from '../../widgets/widget_landingHero/landingHero';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { WidgetLandingAbout } from '../../widgets/widget_landingAbout/landingAbout';
import { WidgetLandingNews } from '../../widgets/widget_landingNews/widget_landingNews';
import { WidgetLandingSignature } from '../../widgets/widget_landingSignature/widget_landingSignature';
import { WidgetLandingNewsletter } from '../../widgets/widget_landingNewsletter/widget_landingNewsletter';
import { WidgetCmsDynamicSection } from '../../widgets/widget_cms_dynamic_section/cms_dynamic_section';
import { CmsPublicService, PublicCmsSectionDto } from '../../services/cms_public_service';

@Component({
  selector: 'app-page-landing',
  imports: [
    WidgetLandingHeader,
    WidgetLandingHero,
    WidgetLandingAbout,
    WidgetLandingSignature,
    WidgetLandingNews,
    WidgetLandingNewsletter,
    WidgetLandingFooter,
    WidgetCmsDynamicSection,
  ],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageLanding implements OnInit {
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly cmsPublicService = inject(CmsPublicService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  readonly sectionsLoaded = signal<boolean>(false);
  readonly landingSections = signal<PublicCmsSectionDto[]>([]);
  readonly showFooter = signal<boolean>(true);

  ngOnInit(): void {
    this.titleService.setTitle('Cà Phê Sài Gòn - Hương Vị Truyền Thống Giữa Lòng Thành Phố');

    this.metaService.updateTag({
      name: 'description',
      content: 'Trang giới thiệu không gian và thực đơn cà phê Sài Gòn truyền thống. Thưởng thức hương vị cà phê đậm đà và đặt hàng trực tuyến tiện lợi.'
    });

    this.metaService.updateTag({
      property: 'og:title',
      content: 'Cà Phê Sài Gòn - Hương Vị Truyền Thống'
    });

    this.metaService.updateTag({
      property: 'og:description',
      content: 'Khám phá câu chuyện cà phê phin, không gian ấm cúng và thực đơn đồ uống phong phú.'
    });

    this.metaService.updateTag({
      property: 'og:type',
      content: 'website'
    });

    void this.loadDynamicSections();
    void loadAndApplyPageOverrides(this.http, 'LANDING');

    initCmsPreviewBridge({
      http: this.http,
      destroyRef: this.destroyRef,
      pageGroup: 'LANDING',
      onReloadSections: () => this.loadDynamicSections(),
      onApplyDraftSections: (all) => {
        const landing = (all as PublicCmsSectionDto[])
          .filter((s) => s.pageGroup === 'LANDING' && s.isVisible)
          .sort((a, b) => a.displayOrder - b.displayOrder);
        this.landingSections.set(landing);
        this.sectionsLoaded.set(true);
        this.showFooter.set(
          (all as PublicCmsSectionDto[]).some((s) => s.placementCode === 'GLOBAL_FOOTER' && s.isVisible),
        );
      },
    });
  }

  private async loadDynamicSections(): Promise<void> {
    try {
      const [landingRes, globalRes] = await Promise.all([
        firstValueFrom(this.cmsPublicService.getPageSections('LANDING')),
        firstValueFrom(this.cmsPublicService.getPageSections('GLOBAL')),
      ]);

      if (landingRes.success && Array.isArray(landingRes.data)) {
        this.landingSections.set(landingRes.data);
      } else {
        this.landingSections.set([]);
      }

      if (globalRes.success && Array.isArray(globalRes.data)) {
        this.showFooter.set(globalRes.data.some((s) => s.placementCode === 'GLOBAL_FOOTER'));
      }
    } catch {
      this.landingSections.set([]);
    } finally {
      this.sectionsLoaded.set(true);
    }
  }
}
