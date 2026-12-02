/**
 * @file src/lib/htmlUtils.js
 * @description ابزارهای تبدیل محتوای Strapi به HTML
 *
 * این فایل از strapiUtils.js جدا شده تا SRP رعایت شود.
 * strapiUtils.js مسئول فرمت داده است، htmlUtils.js مسئول تبدیل rich text به HTML.
 *
 * @module lib/htmlUtils
 */

import { API_BASE_URL } from './api';

/**
 * تبدیل فرمت Strapi v5 Blocks / Rich Text به رشته HTML
 *
 * @param {Array|string|null} blocks - محتوای blocks از Strapi
 * @returns {string} HTML string آماده برای رندر
 */
export function strapiBlocksToHtml(blocks) {
  if (!blocks) return '';
  if (typeof blocks === 'string') return blocks;
  if (!Array.isArray(blocks)) {
    if (typeof blocks === 'object') blocks = [blocks];
    else return '';
  }

  const escapeAttr = (val) => String(val || '').replace(/"/g, '&quot;');

  const renderChildren = (children) => {
    if (!Array.isArray(children)) return '';
    return children
      .map((child) => {
        if (!child) return '';
        if (typeof child === 'string') return child;
        if (child.type === 'link' && child.url) {
          return `<a href="${escapeAttr(child.url)}" target="_blank" rel="noopener noreferrer">${renderChildren(child.children)}</a>`;
        }
        let text = child.text || '';
        if (child.bold) text = `<strong>${text}</strong>`;
        if (child.italic) text = `<em>${text}</em>`;
        if (child.underline) text = `<u>${text}</u>`;
        if (child.strikethrough) text = `<s>${text}</s>`;
        if (child.code) text = `<code>${text}</code>`;
        return text;
      })
      .join('');
  };

  const renderList = (block) => {
    const tag = block.format === 'ordered' ? 'ol' : 'ul';
    const items = Array.isArray(block.children)
      ? block.children
          .map((item) => {
            if (item?.type === 'list') {
              return `<li>${renderList(item)}</li>`;
            }
            return `<li>${renderChildren(item?.children || [item])}</li>`;
          })
          .join('')
      : '';
    return `<${tag}>${items}</${tag}>`;
  };

  return blocks
    .map((block) => {
      if (!block) return '';
      if (typeof block === 'string') return block;

      const childrenHtml = renderChildren(block.children);

      switch (block.type) {
        case 'heading': {
          const level = block.level || 2;
          return `<h${level}>${childrenHtml}</h${level}>`;
        }
        case 'paragraph':
          return childrenHtml ? `<p>${childrenHtml}</p>` : '';
        case 'list':
          return renderList(block);
        case 'quote':
          return `<blockquote><p>${childrenHtml}</p></blockquote>`;
        case 'code':
          return `<pre><code>${childrenHtml}</code></pre>`;
        case 'image': {
          const rawUrl = block.image?.url || '';
          if (!rawUrl) return '';
          const url = rawUrl.startsWith('/') && !rawUrl.startsWith('/images/')
            ? `${API_BASE_URL}${rawUrl}`
            : rawUrl;
          const alt = escapeAttr(block.image?.alternativeText || '');
          return `<figure><img src="${escapeAttr(url)}" alt="${alt}" /></figure>`;
        }
        default:
          return childrenHtml ? `<p>${childrenHtml}</p>` : '';
      }
    })
    .filter(Boolean)
    .join('');
}

/**
 * تبدیل امن توضیحات / محتوای Strapi (Blocks، Markdown یا HTML) به HTML آماده رندر
 * اگر خروجی فاقد متن یا مدیای قابل نمایش باشد، رشته خالی برمی‌گرداند.
 *
 * @param {Array|object|string|null} input
 * @returns {Promise<string>}
 */
export async function parseRichTextToHtml(input) {
  if (!input) return '';

  let html = '';
  if (Array.isArray(input) || typeof input === 'object') {
    html = strapiBlocksToHtml(input);
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return '';
    try {
      const { marked } = await import('marked');
      marked.setOptions({ breaks: true, gfm: true });
      html = await marked.parse(trimmed);
    } catch (err) {
      console.warn('[htmlUtils] خطا در پارس Markdown:', err?.message);
      html = trimmed;
    }
  }

  if (!html) return '';
  const hasVisibleContent =
    /<img\b|<video\b|<iframe\b/i.test(html) ||
    html.replace(/<[^>]+>/g, '').trim().length > 0;

  return hasVisibleContent ? html : '';
}
