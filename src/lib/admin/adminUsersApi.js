import { adminFetch } from './adminFetch';
import { getBatchBalancesWithByeMoney } from '@/lib/byeMoneyApi';

function normalizeSearchText(input) {
    if (!input) return '';
    return String(input)
        .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
        .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace(/ي/g, 'ی')
        .replace(/ك/g, 'ک')
        .replace(/[\u200c\s]+/g, ' ')
        .trim();
}

function buildUserFilterQuery({ search, role } = {}) {
    const params = new URLSearchParams();

    const normalized = normalizeSearchText(search);
    if (normalized) {
        let orIndex = 0;

        // تطابق چندکلمه‌ای روی نام، نام خانوادگی و نام کاربری
        const tokens = normalized.split(' ').filter(Boolean);
        if (tokens.length > 0) {
            tokens.forEach((token, tokenIdx) => {
                params.set(`filters[$or][${orIndex}][$and][${tokenIdx}][$or][0][firstName][$containsi]`, token);
                params.set(`filters[$or][${orIndex}][$and][${tokenIdx}][$or][1][lastName][$containsi]`, token);
                params.set(`filters[$or][${orIndex}][$and][${tokenIdx}][$or][2][username][$containsi]`, token);
            });
            orIndex += 1;
        }

        // جستجوی شماره موبایل پس از حذف فاصله/خط تیره و تبدیل پیش‌شماره ۹۸
        const phoneCandidate = normalized
            .replace(/[\s-]+/g, '')
            .replace(/^(\+98|0098)/, '0');
        const phoneDigits = phoneCandidate.replace(/\D/g, '');
        if (phoneDigits.length > 0) {
            params.set(`filters[$or][${orIndex}][phoneNumber][$containsi]`, phoneDigits);
            orIndex += 1;
        }

        // جستجو روی ایمیل
        params.set(`filters[$or][${orIndex}][email][$containsi]`, normalized);
    }

    if (role === 'user') {
        params.set('filters[role][type][$in][0]', 'authenticated');
        params.set('filters[role][type][$in][1]', 'user');
    } else if (role === 'admin') {
        params.set('filters[role][type][$in][0]', 'administrator');
        params.set('filters[role][type][$in][1]', 'admin');
    }

    return params.toString();
}

export async function getTotalUsersCount(jwt, filterQuery = '') {
    const suffix = filterQuery ? `?${filterQuery}` : '';
    try {
        const countData = await adminFetch(`/api/users/count${suffix}`, jwt);
        if (typeof countData === 'number') return countData;
        if (countData?.count !== undefined) return countData.count;
    } catch (_) {}

    try {
        const fallbackQuery = filterQuery
            ? `pagination[limit]=1&pagination[withCount]=true&${filterQuery}`
            : 'pagination[limit]=1&pagination[withCount]=true';
        const data = await adminFetch(`/api/users?${fallbackQuery}`, jwt);
        if (data?.meta?.pagination?.total !== undefined) {
            return data.meta.pagination.total;
        }
        if (Array.isArray(data)) {
            return data.length;
        }
    } catch (_) {}
    return null;
}

export async function getUsers(jwt, { page, pageSize, start, limit = 20, search, role } = {}) {
    const currentLimit = (pageSize || limit || 50);
    let currentStart = 0;
    if (start !== undefined && start !== null) {
        currentStart = Number(start) || 0;
    } else if (page !== undefined && page !== null) {
        const p = Number(page) || 1;
        const ps = Number(pageSize) || 50;
        currentStart = (p - 1) * ps;
    }

    const filterQuery = buildUserFilterQuery({ search, role });
    const paginationQuery = `_start=${currentStart}&_limit=${currentLimit}&start=${currentStart}&limit=${currentLimit}&pagination[start]=${currentStart}&pagination[limit]=${currentLimit}`;
    const endpoint = `/api/users?populate=role&sort=createdAt:desc&${paginationQuery}${filterQuery ? `&${filterQuery}` : ''}`;

    try {
        const [res, totalCount] = await Promise.all([
            adminFetch(endpoint, jwt),
            getTotalUsersCount(jwt, filterQuery).catch(() => null),
        ]);
        if (!res) return { users: [], meta: null, error: true };

        const isArray = Array.isArray(res);
        const usersList = isArray ? res : (res.data || []);

        // اگر استراپی تمام کاربران را یکجا فرستاد و پارامتر لیمیت را اعمال نکرد، بر اساس start و limit برش می‌زنیم
        let slicedList = usersList;
        if (usersList.length > currentLimit) {
            slicedList = usersList.slice(currentStart, currentStart + currentLimit);
        }

        const users = slicedList.map((u) => {
            const attrs = u.attributes || u;
            return {
                id: u.id,
                documentId: u.documentId || String(u.id),
                username: attrs.username || attrs.name || '—',
                firstName: attrs.firstName || '',
                lastName: attrs.lastName || '',
                email: attrs.email || '—',
                phoneNumber: attrs.phoneNumber || '—',
                role: attrs.role?.name || attrs.role?.type || 'نامشخص',
                // موجودی فقط از بای‌مانی؛ null = نامشخص (استعلام ناموفق یا بدون Wallet.View)، نه ۰
                noorBalance: null,
                giftBalance: null,
                balanceUnavailable: true,
                createdAt: attrs.createdAt
            };
        });

        // ── دریافت دسته‌جمعی موجودی زنده نور از سامانه ByeMoney ────────────
        const userIds = users.map(u => u.documentId || String(u.id)).filter(Boolean);
        if (userIds.length > 0) {
            try {
                const batchRes = await getBatchBalancesWithByeMoney({ userIds, jwt });
                if (batchRes.success) {
                    users.forEach(u => {
                        u.balanceUnavailable = false;
                        if (batchRes.balances) {
                            const docBalance = batchRes.balances[u.documentId];
                            const idBalance = batchRes.balances[String(u.id)];
                            const liveBalance = docBalance !== undefined ? docBalance : idBalance;
                            if (liveBalance !== undefined && liveBalance !== null) {
                                u.noorBalance = Number(liveBalance);
                            }
                        }
                        if (batchRes.giftBalances) {
                            const docGift = batchRes.giftBalances[u.documentId];
                            const idGift = batchRes.giftBalances[String(u.id)];
                            const liveGift = docGift !== undefined ? docGift : idGift;
                            if (liveGift !== undefined && liveGift !== null) {
                                u.giftBalance = Number(liveGift);
                            }
                        }
                    });
                } else {
                    console.warn('[getUsers] ByeMoney batch-balances failed:', batchRes.status, batchRes.error);
                }
            } catch (err) {
                console.warn('[getUsers] ByeMoney balances enrichment failed, balances unknown:', err.message || err);
            }
        }

        const total = totalCount ?? (res.meta?.pagination?.total ?? usersList.length);

        const meta = {
            pagination: {
                total,
                start: currentStart,
                limit: currentLimit,
                page: page || 1,
                pageSize: currentLimit,
            }
        };

        return { users, meta, error: false };
    } catch (e) {
        console.error('[getUsers] error:', e);
        return { users: [], meta: null, error: true };
    }
}

export async function getUserDetails(userId, jwt) {
    const userEndpoint = `/api/users/${userId}?populate[orders][fields][0]=id&populate[orders][fields][1]=totalPrice&populate[orders][fields][2]=orderStatus&populate[orders][fields][3]=paymentStatus&populate[orders][fields][4]=createdAt&populate[courses][fields][0]=id&populate[courses][fields][1]=title&populate[courses][fields][2]=price`;
    const commentsEndpoint = `/api/comments?filters[user][id][$eq]=${userId}&populate[article][fields][0]=title&populate[article][fields][1]=slug&populate[course][fields][0]=title&populate[course][fields][1]=slug&populate[product][fields][0]=title&populate[product][fields][1]=slug&populate[user][fields][0]=username&sort=createdAt:desc&pagination[limit]=100`;

    try {
        const [userRes, commentsRes] = await Promise.all([
            adminFetch(userEndpoint, jwt),
            adminFetch(commentsEndpoint, jwt),
        ]);

        if (!userRes) return { user: null, error: true };

        const attrs = userRes.data ? (userRes.data.attributes || userRes.data) : (userRes.attributes || userRes);
        const dataWrap = userRes.data || userRes;

        const rawComments = commentsRes?.data || [];

        const comments = rawComments.map(c => {
            const cAttrs = c.attributes || c;

            const rawArticle = cAttrs.article?.data || cAttrs.article;
            const articleAttrs = rawArticle?.attributes || rawArticle;
            const article = rawArticle
                ? { id: rawArticle.id, documentId: rawArticle.documentId, slug: articleAttrs?.slug, title: articleAttrs?.title }
                : null;

            const rawCourse = cAttrs.course?.data || cAttrs.course;
            const courseAttrs = rawCourse?.attributes || rawCourse;
            const course = rawCourse
                ? { id: rawCourse.id, documentId: rawCourse.documentId, slug: courseAttrs?.slug, title: courseAttrs?.title }
                : null;

            const rawProduct = cAttrs.product?.data || cAttrs.product;
            const productAttrs = rawProduct?.attributes || rawProduct;
            const product = rawProduct
                ? { id: rawProduct.id, documentId: rawProduct.documentId, slug: productAttrs?.slug, title: productAttrs?.title }
                : null;

            let relatedTo = null;
            if (article) relatedTo = { type: 'مقاله', title: article.title };
            if (course) relatedTo = { type: 'دوره', title: course.title };
            if (product) relatedTo = { type: 'محصول', title: product.title };

            return {
                id: c.id,
                documentId: c.documentId || String(c.id),
                content: cAttrs.content,
                isApproved: cAttrs.isApproved || false,
                createdAt: cAttrs.createdAt,
                relatedTo,
                article,
                course,
                product
            };
        });

        const targetExternalId = dataWrap.documentId || String(dataWrap.id);
        let liveNoorBalance = null;
        let liveGiftBalance = null;
        let balanceUnavailable = true;
        try {
            const batchRes = await getBatchBalancesWithByeMoney({ userIds: [targetExternalId], jwt });
            if (batchRes.success) {
                balanceUnavailable = false;
                if (batchRes.balances) {
                    const b = batchRes.balances[targetExternalId] ?? batchRes.balances[String(dataWrap.id)];
                    if (b !== undefined && b !== null) {
                        liveNoorBalance = Number(b);
                    }
                }
                if (batchRes.giftBalances) {
                    const gb = batchRes.giftBalances[targetExternalId] ?? batchRes.giftBalances[String(dataWrap.id)];
                    if (gb !== undefined && gb !== null) {
                        liveGiftBalance = Number(gb);
                    }
                }
            }
        } catch (_) {}

        const user = {
            id: dataWrap.id,
            documentId: targetExternalId,
            username: attrs.username || '—',
            email: attrs.email || '—',
            phoneNumber: attrs.phoneNumber || '—',
            noorBalance: liveNoorBalance,
            giftBalance: liveGiftBalance,
            balanceUnavailable,
            createdAt: attrs.createdAt,
            orders: (attrs.orders?.data || attrs.orders || []).map(o => ({
                id: o.id,
                documentId: o.documentId,
                totalPrice: o.totalPrice ?? o.attributes?.totalPrice ?? 0,
                orderStatus: o.orderStatus || o.attributes?.orderStatus || 'pending',
                paymentStatus: o.paymentStatus || o.attributes?.paymentStatus || 'pending_payment',
                createdAt: o.createdAt || o.attributes?.createdAt,
                items: o.items || o.attributes?.items || []
            })),
            courses: (attrs.courses?.data || attrs.courses || []).map(c => ({
                id: c.id,
                documentId: c.documentId,
                title: c.title || c.attributes?.title || '—',
                price: c.price || c.attributes?.price || 0,
            })),
            comments,
        };

        return { user, error: false };
    } catch (e) {
        console.error('[getUserDetails] error:', e);
        return { user: null, error: true };
    }
}
