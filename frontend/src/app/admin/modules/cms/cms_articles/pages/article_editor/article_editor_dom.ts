import { ActiveFormatState, escapeHtmlText } from './article_editor_helpers';

export function cleanEmptyFigures(canvas: HTMLElement): void {
  canvas.querySelectorAll('figure').forEach((fig) => {
    if (!fig.querySelector('img') && !(fig.textContent || '').replace(/\u00A0|\u200B/g, '').trim()) {
      fig.remove();
    }
  });
}

export function queryCanvasSelectionSnapshot(
  canvas: HTMLElement | undefined,
  headingValues: string[],
  fontSizeValues: string[],
): {
  formats: ActiveFormatState;
  heading?: string;
  fontSize?: string;
  range: Range | null;
} {
  const sel = window.getSelection();
  const anchor = sel?.anchorNode ?? null;
  const anchorEl =
    anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as HTMLElement | null);
  const bq = anchorEl?.closest('blockquote') ?? null;
  const inBlockquote = !!(bq && canvas && canvas.contains(bq));

  const formats: ActiveFormatState = {
    bold: document.queryCommandState('bold'),
    italic: document.queryCommandState('italic'),
    underline: document.queryCommandState('underline'),
    ul: document.queryCommandState('insertUnorderedList'),
    ol: document.queryCommandState('insertOrderedList'),
    alignLeft: document.queryCommandState('justifyLeft'),
    alignCenter: document.queryCommandState('justifyCenter'),
    alignRight: document.queryCommandState('justifyRight'),
    blockquote: inBlockquote,
  };

  let heading: string | undefined;
  let fontSize: string | undefined;
  let range: Range | null = null;

  if (canvas && anchorEl && canvas.contains(anchorEl)) {
    if (sel && sel.rangeCount > 0) {
      range = sel.getRangeAt(0).cloneRange();
    }
    const block = anchorEl.closest('h1, h2, h3, h4, h5, h6, p');
    const tag = block ? block.tagName.toUpperCase() : 'P';
    heading = headingValues.includes(tag) ? tag : 'P';

    const computedPx = `${Math.round(parseFloat(getComputedStyle(anchorEl).fontSize || '16'))}px`;
    if (fontSizeValues.includes(computedPx)) {
      fontSize = computedPx;
    }
  }

  return { formats, heading, fontSize, range };
}

export function handleEditorKeydown(
  event: KeyboardEvent,
  canvas: HTMLElement,
  callbacks: {
    onInput: () => void;
    onRefreshFormats: () => void;
    onResetHeading: () => void;
  },
): void {
  const sel = window.getSelection();
  const anchor = sel?.anchorNode ?? null;
  const anchorEl =
    anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as HTMLElement | null);
  const headingBlock = anchorEl?.closest('h1, h2, h3, h4, h5, h6');
  const quoteBlock = anchorEl?.closest('blockquote');

  if (quoteBlock && canvas.contains(quoteBlock)) {
    const currentLineEl = anchorEl?.closest('p, div, blockquote') ?? quoteBlock;
    const isEmptyLine = !(currentLineEl.textContent || '').trim();
    if ((event.key === 'Enter' && !event.shiftKey && isEmptyLine) || event.key === 'Tab') {
      event.preventDefault();
      if (currentLineEl !== quoteBlock && isEmptyLine) {
        currentLineEl.remove();
      }
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      quoteBlock.after(p);

      const range = document.createRange();
      range.selectNodeContents(p);
      range.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(range);

      callbacks.onInput();
      callbacks.onRefreshFormats();
      return;
    }
  }

  if (event.key === 'Tab') {
    event.preventDefault();
    if (headingBlock && canvas.contains(headingBlock)) {
      const p = document.createElement('p');
      if (headingBlock.textContent?.trim()) {
        while (headingBlock.firstChild) {
          p.appendChild(headingBlock.firstChild);
        }
      } else {
        p.appendChild(document.createElement('br'));
      }
      headingBlock.replaceWith(p);

      const range = document.createRange();
      range.selectNodeContents(p);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);

      callbacks.onResetHeading();
      callbacks.onInput();
    } else {
      document.execCommand('insertText', false, '    ');
      callbacks.onInput();
    }
    return;
  }

  if (event.key === 'Enter' && !event.shiftKey && headingBlock && canvas.contains(headingBlock)) {
    event.preventDefault();
    const tagName = headingBlock.tagName.toLowerCase();
    const newHeading = document.createElement(tagName);

    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const afterRange = document.createRange();
      afterRange.setStart(range.endContainer, range.endOffset);
      afterRange.setEnd(headingBlock, headingBlock.childNodes.length);
      const trailing = afterRange.extractContents();
      newHeading.appendChild(trailing);
    }

    if (!newHeading.textContent && newHeading.querySelectorAll('br,img').length === 0) {
      newHeading.appendChild(document.createElement('br'));
    }
    if (!headingBlock.textContent && headingBlock.querySelectorAll('br,img').length === 0) {
      headingBlock.appendChild(document.createElement('br'));
    }

    headingBlock.insertAdjacentElement('afterend', newHeading);

    const nextRange = document.createRange();
    nextRange.setStart(newHeading, 0);
    nextRange.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(nextRange);

    callbacks.onInput();
  }
}

export function insertStyledCaretSpan(
  canvas: HTMLElement,
  sel: Selection | null,
  styles: { fontSize?: string; fontFamily?: string },
): void {
  const span = document.createElement('span');
  if (styles.fontSize) span.style.fontSize = styles.fontSize;
  if (styles.fontFamily) span.style.fontFamily = styles.fontFamily;
  const zws = document.createTextNode('\u200B');
  span.appendChild(zws);

  if (sel && sel.rangeCount > 0 && canvas.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    range.insertNode(span);
    const nextRange = document.createRange();
    nextRange.setStart(zws, 1);
    nextRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nextRange);
  } else {
    canvas.appendChild(span);
  }
}

export function applyFontFamilyToCanvas(canvas: HTMLElement, font: string): void {
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) {
    document.execCommand('fontName', false, font);
  } else {
    insertStyledCaretSpan(canvas, sel, { fontFamily: font });
  }
}

export function applyFontSizeToCanvas(canvas: HTMLElement, px: string): void {
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) {
    document.execCommand('fontSize', false, '7');
    canvas.querySelectorAll('font[size="7"]').forEach((f) => {
      const span = document.createElement('span');
      span.style.fontSize = px;
      span.innerHTML = f.innerHTML;
      f.replaceWith(span);
    });
  } else {
    insertStyledCaretSpan(canvas, sel, { fontSize: px });
  }
}

export function attachImageCornerResize(
  event: MouseEvent,
  img: HTMLImageElement,
  onResize: (w: number, h: number) => void,
  onDone: () => void,
): boolean {
  const rect = img.getBoundingClientRect();
  if (event.clientX < rect.right - 24 || event.clientY < rect.bottom - 24) {
    return false;
  }

  event.preventDefault();
  img.classList.add('is-img-selected');

  const startX = event.clientX;
  const startY = event.clientY;
  const startW = rect.width;
  const startH = rect.height;

  const onMove = (moveEv: MouseEvent) => {
    const nextW = Math.max(40, Math.round(startW + (moveEv.clientX - startX)));
    const nextH = Math.max(30, Math.round(startH + (moveEv.clientY - startY)));
    img.style.width = `${nextW}px`;
    img.style.height = `${nextH}px`;
    onResize(nextW, nextH);
  };

  const onUp = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    onDone();
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  return true;
}

export function applyImageDimension(img: HTMLImageElement, axis: 'width' | 'height', raw: string): void {
  const v = raw.trim();
  if (!v) {
    img.style[axis] = '';
  } else if (/^\d+$/.test(v)) {
    img.style[axis] = `${Math.max(20, Number(v))}px`;
  } else {
    img.style[axis] = v;
  }
}

export function alignImageInEditor(img: HTMLImageElement, align: 'left' | 'center' | 'right'): void {
  const figure = img.closest('figure');
  if (figure) {
    figure.style.textAlign = align;
  } else {
    img.style.display = 'block';
    img.style.marginLeft = align === 'left' ? '0' : 'auto';
    img.style.marginRight = align === 'right' ? '0' : 'auto';
  }
}

export function insertImageElementInCanvas(
  canvas: HTMLElement | undefined,
  url: string,
  rawAlt: string,
): void {
  const defaultAlt = escapeHtmlText(rawAlt);
  const safeUrl = escapeHtmlText(url);
  const figureHtml = `<figure class="article-inline-figure"><img src="${safeUrl}" alt="${defaultAlt}" /></figure><p><br></p>`;

  const inserted = document.execCommand('insertHTML', false, figureHtml);
  if (canvas && (!inserted || !canvas.querySelector(`img[src="${CSS.escape(url)}"]`))) {
    const figure = document.createElement('figure');
    figure.className = 'article-inline-figure';
    const img = document.createElement('img');
    img.src = url;
    img.alt = rawAlt;
    figure.appendChild(img);
    const p = document.createElement('p');
    p.appendChild(document.createElement('br'));
    canvas.appendChild(figure);
    canvas.appendChild(p);
  }
}

export function captureRangeFromCanvas(canvas: HTMLElement | undefined): Range | null {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && canvas && canvas.contains(sel.anchorNode)) {
    return sel.getRangeAt(0).cloneRange();
  }
  return null;
}

export function restoreRangeToCanvas(canvas: HTMLElement | undefined, savedRange: Range | null): void {
  if (!canvas) return;
  canvas.focus({ preventScroll: true });
  if (savedRange && canvas.contains(savedRange.commonAncestorContainer)) {
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
  }
}

export function extractImageToolbarFields(img: HTMLImageElement) {
  return {
    width: img.style.width ? img.style.width.replace('px', '') : '',
    height: img.style.height && img.style.height !== 'auto' ? img.style.height.replace('px', '') : '',
    title: img.getAttribute('title') || '',
    alt: img.getAttribute('alt') || '',
  };
}

export function setImageAttrOrRemove(img: HTMLImageElement, attr: 'title' | 'alt', raw: string): void {
  const trimmed = raw.trim();
  if (trimmed) img.setAttribute(attr, trimmed);
  else img.removeAttribute(attr);
}

export function removeImageFromEditor(img: HTMLImageElement): void {
  const figure = img.closest('figure');
  if (figure) figure.remove();
  else img.remove();
}

export function normalizeCanvasHtml(el: HTMLElement): { isEmpty: boolean; html: string } {
  cleanEmptyFigures(el);
  const plainText = (el.textContent || '').replace(/\u00A0|\u200B/g, '').trim();
  const hasMedia = !!el.querySelector('img, hr, video, iframe, table');
  if (!plainText && !hasMedia) {
    if (el.innerHTML !== '') el.innerHTML = '';
    return { isEmpty: true, html: '' };
  }
  return { isEmpty: false, html: el.innerHTML };
}
