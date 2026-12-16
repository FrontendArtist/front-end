import { useCartStore, selectTotalPrice, selectFinalTotalPrice, selectItemLevelDiscount } from '../useCartStore';
import { getCartItemExternalId } from '@/lib/cartItemIdentity';

test('بازیابی سبد نسخهٔ فعلی، محصولات تکراری را با رعایت موجودی ادغام می‌کند', async () => {
  localStorage.setItem('cart-storage', JSON.stringify({
    version: useCartStore.persist.getOptions().version,
    state: {
      items: [
        { id: 25, documentId: '25', externalId: '25', quantity: '2', price: 100, stock: 5 },
        { id: '25', type: 'product', documentId: 'doc-25', quantity: 4, price: 100, stock: 4 },
      ],
    },
  }));

  try {
    await useCartStore.persist.rehydrate();
    const { items } = useCartStore.getState();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 25, type: 'product', documentId: 'doc-25', quantity: 4, stock: 4 });
    expect(getCartItemExternalId(items[0])).toBe('doc-25');
  } finally {
    useCartStore.getState().clearCart();
    useCartStore.persist.clearStorage();
  }
});

describe('useCartStore Noor calculations', () => {
  beforeEach(() => {
    useCartStore.getState().clearCart();
  });

  test('addItem supports priceNoor directly', () => {
    useCartStore.getState().addItem({
      id: 'course-1',
      title: 'دوره تست',
      priceNoor: 150.5,
      type: 'course',
    });

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(150.5);
    expect(items[0].priceNoor).toBe(150.5);
  });

  test('selectTotalPrice handles decimal addition without floating point imprecision', () => {
    useCartStore.getState().addItem({
      id: 'prod-1',
      title: 'محصول ۱',
      priceNoor: 10.1,
      type: 'product',
    });
    useCartStore.getState().addItem({
      id: 'prod-2',
      title: 'محصول ۲',
      priceNoor: 20.2,
      type: 'product',
    });

    const state = useCartStore.getState();
    const total = selectTotalPrice(state);
    expect(total).toBe(30.3);
  });

  test('selectFinalTotalPrice applies coupon discount cleanly on Noor', () => {
    useCartStore.getState().addItem({
      id: 'prod-1',
      title: 'محصول ۱',
      priceNoor: 100,
      type: 'product',
    });

    useCartStore.getState().applyCoupon({
      code: 'OFF20',
      discountAmount: 20.5,
    });

    const state = useCartStore.getState();
    const finalTotal = selectFinalTotalPrice(state);
    expect(finalTotal).toBe(79.5);
  });
});
