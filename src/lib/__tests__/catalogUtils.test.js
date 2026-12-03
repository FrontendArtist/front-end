import { formatStrapiCourses, getEffectiveCoursePrice } from '../courseUtils';
import { formatStrapiProducts, formatStrapiProduct } from '../productUtils';
import { strapiBlocksToHtml, parseRichTextToHtml } from '../htmlUtils';

describe('courseUtils & productUtils with Noor pricing', () => {
  test('formatStrapiCourses extracts priceNoor and rounds the discount down, preserving the base precision', () => {
    const apiResponse = {
      data: [
        {
          id: 1,
          documentId: 'doc-course-1',
          title: 'دوره نور',
          slug: 'noor-course',
          price: 100.5,
          discountPercent: 10,
        },
      ],
    };

    const formatted = formatStrapiCourses(apiResponse);
    expect(formatted).toHaveLength(1);
    expect(formatted[0].originalPrice).toBe(100.5);
    // مبلغ تخفیف ۱۰ نور است؛ دقت قیمت پایه در مبلغ نهایی ۹۰٫۵ حفظ می‌شود.
    expect(formatted[0].price.noor).toBe(90.5);
    expect(formatted[0].priceNoor).toBe(90.5);
  });

  test('getEffectiveCoursePrice returns Noor as primary unit', () => {
    const course = {
      price: { noor: 150.25, original: 200 },
    };
    const res = getEffectiveCoursePrice(course, null);
    expect(res.noor).toBe(150.25);
    expect(res.originalNoor).toBe(200);
  });

  test('formatStrapiProducts extracts priceNoor and preserves decimal Noor price', () => {
    const apiResponse = {
      data: [
        {
          id: 10,
          documentId: 'doc-prod-10',
          attributes: {
            title: 'محصول نوری',
            slug: 'noor-prod',
            price: 75.5,
          },
        },
      ],
    };

    const formatted = formatStrapiProducts(apiResponse);
    expect(formatted).toHaveLength(1);
    expect(formatted[0].price.noor).toBe(75.5);
    expect(formatted[0].priceNoor).toBe(75.5);
  });
});

test.each([undefined, '2099-01-01', '2000-01-01', 'invalid'])(
  'دوره، محصول و محصول خلاصه با تاریخ %s محاسبه یکسان دارند', discountUntil => {
    const record = { id: 1, title: 'آزمون', price: 109, discountPercent: 10, discountUntil };
    const expected = !discountUntil || discountUntil === '2099-01-01' ? 99 : 109;
    expect(formatStrapiCourses({ data: [record] })[0].priceNoor).toBe(expected);
    expect(formatStrapiProducts({ data: [record] })[0].priceNoor).toBe(expected);
    expect(formatStrapiProduct(record).priceNoor).toBe(expected);
  });

describe('product description & htmlUtils', () => {
  test('formatStrapiProducts preserves description and shortDescription without content', () => {
    const blocks = [
      { type: 'heading', level: 2, children: [{ type: 'text', text: 'معرفی محصول' }] },
      { type: 'paragraph', children: [{ type: 'text', text: 'متن کامل توضیحات' }] },
    ];
    const formatted = formatStrapiProducts({
      data: [
        {
          id: 21,
          documentId: 'doc-prod-21',
          title: 'کتاب نمونه',
          slug: 'sample-book',
          shortDescription: 'توضیح کوتاه ثابت',
          description: blocks,
          content: 'legacy-content-should-be-ignored',
        },
      ],
    });

    expect(formatted).toHaveLength(1);
    expect(formatted[0].shortDescription).toBe('توضیح کوتاه ثابت');
    expect(formatted[0].description).toEqual(blocks);
    expect(formatted[0]).not.toHaveProperty('content');
  });

  test('strapiBlocksToHtml renders headings, links, and skips empty paragraphs', () => {
    const html = strapiBlocksToHtml([
      { type: 'heading', level: 2, children: [{ type: 'text', text: 'سرتیتر' }] },
      { type: 'paragraph', children: [{ type: 'text', text: '' }] },
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'مشاهده ' },
          { type: 'link', url: 'https://tarhelahi.ir', children: [{ type: 'text', text: 'لینک', bold: true }] },
        ],
      },
    ]);

    expect(html).toBe(
      '<h2>سرتیتر</h2><p>مشاهده <a href="https://tarhelahi.ir" target="_blank" rel="noopener noreferrer"><strong>لینک</strong></a></p>'
    );
  });

  test('parseRichTextToHtml returns empty string for empty blocks and parses non-empty blocks', async () => {
    await expect(
      parseRichTextToHtml([{ type: 'paragraph', children: [{ type: 'text', text: '' }] }])
    ).resolves.toBe('');

    await expect(
      parseRichTextToHtml([
        { type: 'heading', level: 2, children: [{ type: 'text', text: 'توضیحات' }] },
        { type: 'paragraph', children: [{ type: 'text', text: 'متن محصول' }] },
      ])
    ).resolves.toBe('<h2>توضیحات</h2><p>متن محصول</p>');
  });
});
