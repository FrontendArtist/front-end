import { useCartStore } from './useCartStore';
import { deduplicateCartItems, isSameCartItem } from '@/lib/cartItemIdentity';
import { cancelOrdersAfterRemoval } from '@/lib/client/cartRemovalApi';
jest.mock('@/lib/client/cartRemovalApi', () => ({ cancelOrdersAfterRemoval: jest.fn() }));

const course = { id: 5, type: 'course', title: 'دوره', price: 100 };
const product = { id: 5, type: 'product', title: 'کالا', price: 50, stock: 10 };
const store = () => useCartStore.getState();
const find = (type) => store().items.find(item => item.type === type);

beforeEach(() => {
    jest.clearAllMocks();
    cancelOrdersAfterRemoval.mockResolvedValue(undefined);
    useCartStore.setState({ items: [], userId: null, removalError: null });
});

test.each([
    { id: '5' },
    { id: 10, documentId: 'doc-product' },
    { id: 11, externalId: 'doc-product' },
    { id: 12, productId: 5 },
])('افزودن محصول هم‌هویت، تعداد همان ردیف را افزایش می‌دهد: %o', (identity) => {
    store().addItem({ ...product, documentId: 'doc-product' });
    store().addItem({ ...product, ...identity });
    expect(store().items).toHaveLength(1);
    expect(store().items[0]).toMatchObject({ id: 5, quantity: 2 });
});

test('شناسه‌های پایدار متفاوت حتی با id یکسان دو محصول را متمایز می‌کنند', () => {
    expect(isSameCartItem(
        { ...product, documentId: 'doc-a' },
        { ...product, documentId: 'doc-b' },
    )).toBe(false);
});

test('محصول ساده و تنوع‌های آن در بازیابی مستقل می‌مانند', () => {
    const simple = { ...product, documentId: 'doc-product', quantity: 1 };
    const variant = { ...simple, id: 'variant-a', productId: 5, variantId: 'variant-a' };
    const otherVariant = { ...variant, id: 'variant-b', variantId: 'variant-b' };
    const recovered = deduplicateCartItems([simple, variant, otherVariant, { ...variant, variantId: 'VARIANT-A' }]);
    expect(recovered.map(({ id, quantity }) => [id, quantity])).toEqual([
        [5, 1], ['variant-a', 2], ['variant-b', 1],
    ]);
});

test.each([[5, 'doc-product'], ['doc-product', 5]])(
    'ردیف کامل، دو ردیف قدیمی با شناسه‌های %s و %s را ادغام می‌کند',
    (firstId, secondId) => {
        const recovered = deduplicateCartItems([
            { id: firstId, quantity: '2' },
            { id: secondId, quantity: 3 },
            { ...product, documentId: 'doc-product', stock: 4, quantity: 1 },
        ]);
        expect(recovered).toHaveLength(1);
        expect(recovered[0]).toMatchObject({
            id: firstId, documentId: 'doc-product', type: 'product', stock: 4, quantity: 4,
        });
    },
);

test('تغییر تعداد و حذف با شناسهٔ عددی و رشته‌ای یکسان عمل می‌کنند', async () => {
    store().addItem(product);
    store().updateQuantity('5', 3, 'product');
    expect(store().items[0].quantity).toBe(3);
    await store().removeItemManually('5', 'product');
    expect(store().items).toEqual([]);
});

test.each([
    ['دوره سپس کالا', [course, product]],
    ['کالا سپس دوره', [product, course]],
])('افزودن با شناسه یکسان: %s', (_, order) => {
    order.forEach(item => store().addItem(item));
    expect(store().items).toHaveLength(2);
    expect(find('course').quantity).toBe(1);
    expect(find('product').quantity).toBe(1);
    store().addItem(product);
    expect(find('product').quantity).toBe(2);
    expect(find('course').quantity).toBe(1);
});

test.each([[[course, product]], [[product, course]]])('تغییر تعداد و حذف یکی بر دیگری اثر ندارد', async (order) => {
    order.forEach(item => store().addItem(item));
    store().updateQuantity(5, 3, 'product');
    expect(find('product').quantity).toBe(3);
    expect(find('course').quantity).toBe(1);
    store().updateQuantity(5, 4, 'course'); // دوره تعدادپذیر نیست
    expect(find('course').quantity).toBe(1);
    expect(find('product').quantity).toBe(3);
    await store().removeItemManually(5, 'course');
    expect(store().items.map(item => item.type)).toEqual(['product']);
    store().addItem(course);
    store().removeItem(5, 'product');
    expect(store().items.map(item => item.type)).toEqual(['course']);
});

test('بازگرداندن قلم در خطا فقط همان نوع را برمی‌گرداند و قلم هم‌شماره را تکرار نمی‌کند', async () => {
    useCartStore.setState({ userId: 9 });
    [course, product].forEach(item => store().addItem(item));
    cancelOrdersAfterRemoval.mockRejectedValue(new Error('x'));
    await store().removeItemManually(5, 'course');
    expect(store().items).toHaveLength(2);
    expect(store().items.filter(item => item.type === 'course')).toHaveLength(1);
    expect(store().removalError).toBe('x');
});

test('قلم قدیمی بدون type همان کالا محسوب می‌شود', () => {
    useCartStore.setState({ items: [{ id: 5, price: 50, quantity: 2, stock: 10 }] });
    store().addItem(course);
    expect(store().items).toHaveLength(2);
    store().updateQuantity(5, 4, 'product');
    expect(store().items[0].quantity).toBe(4);
    store().removeItem(5, 'product');
    expect(store().items.map(item => item.type)).toEqual(['course']);
});

test('دو تنوع مختلف از یک محصول به‌عنوان دو ردیف مستقل در سبد خرید نگهداری می‌شوند', () => {
    const v1 = '11111111-1111-4111-8111-111111111111';
    const v2 = '22222222-2222-4222-8222-222222222222';
    const cheese1kg = { id: v1, productId: 99, documentId: 'doc-cheese', variantId: v1, externalId: v1, type: 'product', title: 'پنیر - ۱ کیلویی', price: 100, stock: 5 };
    const cheese2kg = { id: v2, productId: 99, documentId: 'doc-cheese', variantId: v2, externalId: v2, type: 'product', title: 'پنیر - ۲ کیلویی', price: 190, stock: 3 };

    store().addItem(cheese1kg);
    store().addItem(cheese2kg);
    store().addItem(cheese1kg);

    expect(store().items).toHaveLength(2);
    expect(store().items.find(i => i.variantId === v1).quantity).toBe(2);
    expect(store().items.find(i => i.variantId === v2).quantity).toBe(1);
    expect(store().items.every(i => i.documentId === 'doc-cheese')).toBe(true);

    store().updateQuantity(v2, 3, 'product');
    expect(store().items.find(i => i.variantId === v1).quantity).toBe(2);
    expect(store().items.find(i => i.variantId === v2).quantity).toBe(3);

    store().removeItem(v1, 'product');
    expect(store().items.map(i => i.variantId)).toEqual([v2]);
});
