import { CmsArticleCategoryDto, CmsArticleStatus, SaveCmsArticleRequest } from '../../../models/cms_models';

export interface SeoCheckItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ActiveFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  ul: boolean;
  ol: boolean;
  alignLeft: boolean;
  alignCenter: boolean;
  alignRight: boolean;
  blockquote: boolean;
}

export function extractPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractAutoSummary(plainText: string): string {
  if (!plainText) return '';
  if (plainText.length <= 155) return plainText;
  return plainText.slice(0, 152).trimEnd() + '...';
}

export function extractFirstImageUrl(html: string): string {
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1]?.trim() || '';
}

export function extractTitleFromHtml(html: string): string {
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match?.[1]) {
    const h1Text = extractPlainText(h1Match[1]);
    if (h1Text) return h1Text.slice(0, 255);
  }

  const withNewlines = html
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ');

  const firstLine = withNewlines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);

  return firstLine ? firstLine.slice(0, 255) : '';
}

export function buildSeoChecklist(opts: {
  titleLen: number;
  summaryLen: number;
  hasCustomSummary: boolean;
  html: string;
  hasThumb: boolean;
  words: number;
}): SeoCheckItem[] {
  const hasHeading = /<h[2-6]\b/i.test(opts.html);
  return [
    {
      key: 'title',
      label: 'Độ dài tiêu đề chuẩn Google (30–65 ký tự)',
      passed: opts.titleLen >= 30 && opts.titleLen <= 65,
      detail: `${opts.titleLen} ký tự`,
    },
    {
      key: 'summary',
      label: 'Mô tả ngắn / Meta Description (80–160 ký tự)',
      passed: opts.summaryLen >= 80 && opts.summaryLen <= 160,
      detail: opts.hasCustomSummary
        ? `${opts.summaryLen} ký tự`
        : `${opts.summaryLen} ký tự (tự trích)`,
    },
    {
      key: 'heading',
      label: 'Có tiêu đề mục phụ (H2 / H3) phân cấu trúc',
      passed: hasHeading,
      detail: hasHeading ? 'Đã có' : 'Chưa có',
    },
    {
      key: 'thumb',
      label: 'Có ảnh đại diện (tự lấy ảnh đầu tiên hoặc tải lên)',
      passed: opts.hasThumb,
      detail: opts.hasThumb ? 'Đã có' : 'Chưa có',
    },
    {
      key: 'length',
      label: 'Độ dài nội dung đạt chuẩn (≥ 300 từ)',
      passed: opts.words >= 300,
      detail: `${opts.words} từ`,
    },
  ];
}

export function buildLiveSeoTip(opts: {
  titleLen: number;
  words: number;
  html: string;
  hasThumb: boolean;
  summaryLen: number;
}): string {
  if (opts.titleLen < 30) return `Tiêu đề nên từ 30–65 ký tự (hiện ${opts.titleLen})`;
  if (opts.titleLen > 65) return `Tiêu đề hơi dài (${opts.titleLen}/65 ký tự)`;
  if (!/<h[23]\b/i.test(opts.html)) return 'Thêm 1 tiêu đề mục H2/H3 để chia bố cục';
  if (!opts.hasThumb) return 'Chèn 1 ảnh vào bài hoặc chọn ảnh đại diện';
  if (opts.summaryLen < 80) return `Mô tả ngắn còn ít (${opts.summaryLen}/80–160 ký tự)`;
  if (opts.summaryLen > 160) return `Mô tả ngắn hơi dài (${opts.summaryLen}/160 ký tự)`;
  if (opts.words < 300) return `Cần thêm ~${300 - opts.words} từ để đạt chuẩn 300 từ`;
  return 'Đạt chuẩn SEO 100% — Sẵn sàng xuất bản';
}

export function slugifyTitle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toggleBlockquoteInCanvas(canvas: HTMLElement): void {
  canvas.focus({ preventScroll: true });
  const sel = window.getSelection();
  const anchor = sel?.anchorNode ?? null;
  const anchorEl =
    anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as HTMLElement | null);
  const bq = anchorEl?.closest('blockquote') ?? null;

  if (bq && canvas.contains(bq)) {
    const p = document.createElement('p');
    if (bq.textContent?.trim()) {
      while (bq.firstChild) p.appendChild(bq.firstChild);
    } else {
      p.appendChild(document.createElement('br'));
    }
    bq.replaceWith(p);

    const range = document.createRange();
    range.selectNodeContents(p);
    range.collapse(false);
    sel?.removeAllRanges();
    sel?.addRange(range);
    return;
  }

  document.execCommand('formatBlock', false, 'BLOCKQUOTE');
}

export function applyHeadingInCanvas(canvas: HTMLElement, normalizedTag: string): void {
  const sel = window.getSelection();
  const anchor = sel?.anchorNode ?? null;

  if (!canvas.textContent?.trim() && canvas.children.length === 0) {
    const block = document.createElement(normalizedTag);
    block.appendChild(document.createElement('br'));
    canvas.innerHTML = '';
    canvas.appendChild(block);
    const range = document.createRange();
    range.setStart(block, 0);
    range.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(range);
    return;
  }

  document.execCommand('formatBlock', false, `<${normalizedTag}>`);

  const curSel = window.getSelection();
  const curNode = curSel?.anchorNode ?? anchor;
  const curEl =
    curNode?.nodeType === Node.TEXT_NODE
      ? curNode.parentElement
      : (curNode as HTMLElement | null);

  if (curEl && canvas.contains(curEl)) {
    const existingBlock = curEl.closest('h1, h2, h3, h4, h5, h6, p, blockquote');
    if (existingBlock && existingBlock !== canvas) {
      if (existingBlock.tagName.toLowerCase() !== normalizedTag) {
        const replacement = document.createElement(normalizedTag);
        while (existingBlock.firstChild) replacement.appendChild(existingBlock.firstChild);
        existingBlock.replaceWith(replacement);
        const range = document.createRange();
        range.selectNodeContents(replacement);
        range.collapse(false);
        curSel?.removeAllRanges();
        curSel?.addRange(range);
      }
    } else if (curNode && curNode.parentElement === canvas) {
      const wrapper = document.createElement(normalizedTag);
      curNode.parentNode?.insertBefore(wrapper, curNode);
      wrapper.appendChild(curNode);
      const range = document.createRange();
      range.selectNodeContents(wrapper);
      range.collapse(false);
      curSel?.removeAllRanges();
      curSel?.addRange(range);
    }
  }
}

export function insertTwoColumnsInCanvas(canvas: HTMLElement): void {
  const cols = document.createElement('div');
  cols.className = 'cms-cols-2';

  const leftCol = document.createElement('div');
  leftCol.className = 'cms-col';
  const leftP = document.createElement('p');
  leftP.textContent = 'Nội dung cột bên trái...';
  leftCol.appendChild(leftP);

  const rightCol = document.createElement('div');
  rightCol.className = 'cms-col';
  const rightP = document.createElement('p');
  rightP.textContent = 'Nội dung cột bên phải...';
  rightCol.appendChild(rightP);

  cols.appendChild(leftCol);
  cols.appendChild(rightCol);

  const afterP = document.createElement('p');
  afterP.appendChild(document.createElement('br'));

  const sel = window.getSelection();
  const anchor = sel?.anchorNode ?? null;
  const anchorEl =
    anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as HTMLElement | null);
  const currentTopBlock = anchorEl?.closest(
    'h1, h2, h3, h4, h5, h6, p, blockquote, ul, ol, .cms-cols-2',
  );

  if (currentTopBlock && canvas.contains(currentTopBlock) && currentTopBlock.parentElement === canvas) {
    currentTopBlock.after(cols, afterP);
  } else {
    canvas.appendChild(cols);
    canvas.appendChild(afterP);
  }

  const range = document.createRange();
  range.selectNodeContents(leftP);
  sel?.removeAllRanges();
  sel?.addRange(range);
}

export interface ArticleEditorMetrics {
  plainContent: string;
  wordCount: number;
  charCount: number;
  estimatedReadMinutes: number;
  effectiveSummary: string;
  effectiveThumbnailUrl: string;
  hasInlineH1: boolean;
  extractedTitle: string;
  seoChecklist: SeoCheckItem[];
  seoScore: number;
  seoScorePercent: number;
  seoScoreLevel: 'good' | 'medium' | 'low';
  liveSeoNextTip: string;
  seoTooltip: string;
}

export function computeArticleMetrics(opts: {
  content: string;
  summary: string;
  thumbnailUrl: string;
}): ArticleEditorMetrics {
  const plainContent = extractPlainText(opts.content);
  const wordCount = plainContent ? plainContent.split(' ').length : 0;
  const charCount = plainContent.length;
  const estimatedReadMinutes = Math.max(1, Math.ceil(wordCount / 200));
  const autoSummary = extractAutoSummary(plainContent);
  const effectiveSummary = opts.summary.trim() || autoSummary;
  const effectiveThumbnailUrl = opts.thumbnailUrl.trim() || extractFirstImageUrl(opts.content);
  const hasInlineH1 = /<h1\b[^>]*>[\s\S]*?<\/h1>/i.test(opts.content);
  const extractedTitle = extractTitleFromHtml(opts.content);

  const seoChecklist = buildSeoChecklist({
    titleLen: extractedTitle.length,
    summaryLen: effectiveSummary.length,
    hasCustomSummary: opts.summary.trim().length > 0,
    html: opts.content,
    hasThumb: effectiveThumbnailUrl.length > 0,
    words: wordCount,
  });
  const seoScore = seoChecklist.filter((item) => item.passed).length;
  const seoScorePercent = Math.round((seoScore / seoChecklist.length) * 100);
  const seoScoreLevel: 'good' | 'medium' | 'low' =
    seoScore >= 4 ? 'good' : seoScore >= 2 ? 'medium' : 'low';
  const liveSeoNextTip = buildLiveSeoTip({
    titleLen: extractedTitle.length,
    words: wordCount,
    html: opts.content,
    hasThumb: effectiveThumbnailUrl.length > 0,
    summaryLen: effectiveSummary.length,
  });
  const seoTooltip = seoChecklist
    .map((item) => `${item.passed ? '✓' : '○'} ${item.label} (${item.detail})`)
    .join('\n');

  return {
    plainContent,
    wordCount,
    charCount,
    estimatedReadMinutes,
    effectiveSummary,
    effectiveThumbnailUrl,
    hasInlineH1,
    extractedTitle,
    seoChecklist,
    seoScore,
    seoScorePercent,
    seoScoreLevel,
    liveSeoNextTip,
    seoTooltip,
  };
}

export function resolveSaveModalDefaults(opts: {
  extractedTitle: string;
  formTitle: string;
  formCategoryId: string;
  categories: CmsArticleCategoryDto[];
  formAuthorName: string;
  formSummary: string;
  formPullQuote: string;
  formIsFeatured: boolean;
}) {
  return {
    title: opts.extractedTitle.trim() || opts.formTitle.trim(),
    categoryId:
      Number(opts.formCategoryId) > 0
        ? opts.formCategoryId
        : String(opts.categories.find((c) => c.isActive)?.categoryId ?? opts.categories[0]?.categoryId ?? 0),
    author: opts.formAuthorName.trim() || 'Fiin Coffee Editorial',
    summary: opts.formSummary.trim(),
    pullQuote: opts.formPullQuote.trim(),
    isFeatured: opts.formIsFeatured,
  };
}

export function buildSaveArticlePayload(opts: {
  articleId: number | null;
  title: string;
  slug: string;
  categoryId: number;
  summary: string;
  pullQuote: string;
  content: string;
  thumbnailUrl: string;
  caption: string;
  authorName: string;
  readTimeMinutes: number;
  relatedProductIds: string;
  isFeatured: boolean;
  status: CmsArticleStatus;
  publishedAt: string;
}): SaveCmsArticleRequest {
  return {
    articleId: opts.articleId ?? undefined,
    title: opts.title,
    slug: opts.slug.trim() || slugifyTitle(opts.title) || undefined,
    categoryId: opts.categoryId,
    summary: opts.summary,
    pullQuote: opts.pullQuote.trim() || undefined,
    content: opts.content.trim() || '<p></p>',
    thumbnailUrl: opts.thumbnailUrl || '',
    caption: opts.caption.trim() || undefined,
    authorName: opts.authorName.trim() || 'Fiin Coffee Editorial',
    readTimeMinutes: opts.readTimeMinutes,
    relatedProductIds: opts.relatedProductIds.trim() || undefined,
    isFeatured: opts.isFeatured,
    status: opts.status,
    publishedAt: opts.publishedAt || undefined,
  };
}
