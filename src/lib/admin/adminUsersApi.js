import { adminFetch } from './adminFetch';
import {
    getBatchBalancesWithByeMoney,
    getAdminCourseOrders,
    getAdminCourseOrderDetails,
} from '@/lib/byeMoneyApi';
import { dedupeCourses, readCoursePublishedAt, isCourseDraft } from '@/lib/courseDeduplication';

async function mapWithConcurrency(list, limit, fn) {
    const results = new Array(list.length);
    let next = 0;
    async function worker() {
        while (next < list.length) {
            const idx = next++;
            results[idx] = await fn(list[idx], idx);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
    return results;
}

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
    const userEndpoint = [
        `/api/users/${userId}?`,
        'populate[role][fields][0]=name&populate[role][fields][1]=type',
        '&populate[courses][fields][0]=id&populate[courses][fields][1]=documentId&populate[courses][fields][2]=title&populate[courses][fields][3]=slug&populate[courses][fields][4]=publishedAt',
    ].join('');

    const ordersEndpoint = `/api/orders?filters[user][id][$eq]=${userId}&sort=createdAt:desc&pagination[limit]=50&populate[items][populate]=*`;

    const commentsEndpoint = [
        `/api/comments?filters[user][id][$eq]=${userId}`,
        '&populate[article][fields][0]=title&populate[article][fields][1]=slug',
        '&populate[course][fields][0]=title&populate[course][fields][1]=slug',
        '&populate[product][fields][0]=title&populate[product][fields][1]=slug',
        '&populate[user][fields][0]=username',
        '&populate[comment_replies][fields][0]=id&populate[comment_replies][fields][1]=documentId&populate[comment_replies][fields][2]=content&populate[comment_replies][fields][3]=isApproved&populate[comment_replies][fields][4]=createdAt&populate[comment_replies][fields][5]=name',
        '&populate[comment_replies][populate][user][fields][0]=username',
        '&sort=createdAt:desc&pagination[limit]=100',
    ].join('');

    try {
        const [userRes, ordersRes, commentsRes] = await Promise.all([
            adminFetch(userEndpoint, jwt),
            adminFetch(ordersEndpoint, jwt),
            adminFetch(commentsEndpoint, jwt),
        ]);

        if (!userRes) return { user: null, error: true };

        const attrs = userRes.data ? (userRes.data.attributes || userRes.data) : (userRes.attributes || userRes);
        const dataWrap = userRes.data || userRes;

        const legacyOrdersError = !ordersRes ? 'خطا در دریافت سفارش‌های قدیمی از سرور.' : null;
        const commentsError = !commentsRes ? 'خطا در دریافت نظرات کاربر از سرور.' : null;

        const rawComments = commentsRes?.data || [];
        const commentsTotal = commentsRes?.meta?.pagination?.total ?? rawComments.length;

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

            const rawReplies = cAttrs.comment_replies?.data || cAttrs.comment_replies || [];
            const replies = (Array.isArray(rawReplies) ? rawReplies : []).map(r => {
                const rAttrs = r.attributes || r;
                const rawReplyUser = rAttrs.user?.data || rAttrs.user;
                const replyUserAttrs = rawReplyUser?.attributes || rawReplyUser;
                return {
                    id: r.id,
                    documentId: r.documentId || null,
                    content: rAttrs.content || '',
                    isApproved: Boolean(rAttrs.isApproved),
                    createdAt: rAttrs.createdAt || null,
                    authorName: replyUserAttrs?.username || rAttrs.name || 'ادمین',
                };
            });

            return {
                id: c.id,
                documentId: c.documentId || null,
                content: cAttrs.content,
                isApproved: cAttrs.isApproved || false,
                createdAt: cAttrs.createdAt || null,
                relatedTo,
                article,
                course,
                product,
                replies,
            };
        });

        const targetExternalId = dataWrap.documentId || null;

        // ── استعلام موازی سفارش‌های بای‌مانی و نگاشت فصل‌های ثبت‌نام‌شده ────────
        const rawChapterIds = Array.isArray(attrs.enrolledChapters)
            ? attrs.enrolledChapters.map(String).filter(Boolean)
            : [];
        const rawChapterIntegrationIds = Array.isArray(attrs.enrolledChapterIntegrationIds)
            ? attrs.enrolledChapterIntegrationIds.map(String).filter(Boolean)
            : [];
        const hasChapterEnrollments = rawChapterIds.length > 0 || rawChapterIntegrationIds.length > 0;

        const [byeMoneyOutcome, coursesCatalogOutcome] = await Promise.all([
            targetExternalId
                ? getAdminCourseOrders({ jwt, buyerExternalUserId: targetExternalId, page: 1, pageSize: 50 }).catch((err) => ({
                      success: false,
                      error: err?.message || 'خطا در ارتباط با سامانه مالی',
                  }))
                : Promise.resolve({
                      success: false,
                      error: 'شناسه یکتای کاربر برای استعلام سامانه مالی موجود نیست.',
                  }),
            hasChapterEnrollments
                ? adminFetch('/api/courses?fields[0]=id&fields[1]=title&fields[2]=slug&populate[chapters][fields][0]=id&populate[chapters][fields][1]=title&populate[chapters][fields][2]=integrationId&pagination[limit]=100', jwt).catch(() => null)
                : Promise.resolve(null),
        ]);

        // ── پردازش سفارش‌های سامانه مالی (ByeMoney) ──────────────────────────
        let byeMoneyOrders = [];
        let byeMoneyOrdersTotalCount = 0;
        let byeMoneyOrdersError = null;
        if (byeMoneyOutcome?.success && byeMoneyOutcome.data) {
            const rawByeMoneyOrders = Array.isArray(byeMoneyOutcome.data.items)
                ? byeMoneyOutcome.data.items
                : [];
            byeMoneyOrdersTotalCount = Number(byeMoneyOutcome.data.totalCount ?? rawByeMoneyOrders.length);
            // برای نمایش اقلام هر سفارش (حداکثر ۲۰ سفارش اخیر با همزمانی کنترل‌شده)
            const ordersToEnrich = rawByeMoneyOrders.slice(0, 20);
            const detailsList = await mapWithConcurrency(ordersToEnrich, 6, async (row) => {
                try {
                    const res = await getAdminCourseOrderDetails({ jwt, orderId: row.orderId });
                    if (res?.success && res.data?.order) {
                        return res.data.order;
                    }
                } catch (_) {}
                return null;
            });

            byeMoneyOrders = rawByeMoneyOrders.map((row, idx) => {
                const detailOrder = detailsList[idx] || null;
                const rawItems = Array.isArray(detailOrder?.items) ? detailOrder.items : [];
                return {
                    orderId: row.orderId,
                    shortOrderNumber: String(row.orderId || '').split(':').pop().slice(0, 8).toUpperCase(),
                    financialStatus: row.financialStatus || null,
                    deliveryStatus: row.deliveryStatus || null,
                    totalPrice: row.finalAmountInNoor ?? 0,
                    refundedAmountInNoor: row.refundedAmountInNoor ?? null,
                    currency: 'نور',
                    createdAt: row.createdAtUtc || null,
                    itemCount: row.itemCount ?? rawItems.length,
                    items: rawItems.map((it, iIdx) => ({
                        id: it.purchaseId || it.itemId || `${row.orderId}-${iIdx}`,
                        title: it.title || it.itemTitle || it.courseTitle || it.productTitle || 'آیتم',
                        quantity: Number(it.quantity) || 1,
                        itemType: it.itemType || null,
                        amountInNoor: it.totalAmountInNoor ?? it.unitPriceInNoor ?? it.amountInNoor ?? null,
                    })),
                };
            });
        } else if (byeMoneyOutcome && !byeMoneyOutcome.success) {
            byeMoneyOrdersError = byeMoneyOutcome.error || 'خطا در دریافت سفارش‌های سامانه مالی';
        }

        // ── نگاشت فصل‌های ثبت‌نام‌شده ────────────────────────────────────────
        const enrolledChapters = [];
        if (hasChapterEnrollments) {
            const chapterById = new Map();
            const chapterByIntegrationId = new Map();
            const catalogCourses = coursesCatalogOutcome?.data || [];
            for (const c of catalogCourses) {
                const cAttrs = c.attributes || c;
                const chaps = cAttrs.chapters || [];
                for (const ch of chaps) {
                    const info = {
                        id: ch.id,
                        title: ch.title || `فصل #${ch.id}`,
                        integrationId: ch.integrationId || null,
                        courseTitle: cAttrs.title || 'دوره',
                        courseSlug: cAttrs.slug || null,
                    };
                    if (ch.id !== undefined && ch.id !== null) {
                        chapterById.set(String(ch.id), info);
                    }
                    if (ch.integrationId) {
                        chapterByIntegrationId.set(String(ch.integrationId), info);
                    }
                }
            }

            const seenChapterKeys = new Set();
            for (const chId of rawChapterIds) {
                const matched = chapterById.get(chId);
                const key = matched ? `id:${matched.id}` : `raw:${chId}`;
                if (seenChapterKeys.has(key)) continue;
                seenChapterKeys.add(key);
                enrolledChapters.push(
                    matched || {
                        id: chId,
                        title: `فصل #${chId}`,
                        integrationId: null,
                        courseTitle: null,
                        courseSlug: null,
                    }
                );
            }
            for (const intId of rawChapterIntegrationIds) {
                const matched = chapterByIntegrationId.get(intId);
                const key = matched ? `id:${matched.id}` : `int:${intId}`;
                if (seenChapterKeys.has(key)) continue;
                seenChapterKeys.add(key);
                enrolledChapters.push(
                    matched || {
                        id: intId,
                        title: `فصل (${intId})`,
                        integrationId: intId,
                        courseTitle: null,
                        courseSlug: null,
                    }
                );
            }
        }

        const rawRole = attrs.role?.data || attrs.role;
        const roleAttrs = rawRole?.attributes || rawRole;

        const user = {
            id: dataWrap.id,
            documentId: targetExternalId,
            username: attrs.username || '—',
            firstName: attrs.firstName || '',
            lastName: attrs.lastName || '',
            email: attrs.email || '—',
            phoneNumber: attrs.phoneNumber || '—',
            role: roleAttrs?.name || roleAttrs?.type || 'نامشخص',
            isMobileVerified: Boolean(attrs.isMobileVerified),
            blocked: Boolean(attrs.blocked),
            createdAt: attrs.createdAt || null,
            byeMoneyOrders,
            byeMoneyOrdersTotalCount,
            byeMoneyOrdersError,
            legacyOrdersError,
            orders: (Array.isArray(ordersRes?.data) ? ordersRes.data : (Array.isArray(ordersRes) ? ordersRes : [])).map(o => {
                const oAttrs = o.attributes || o;
                const rawItems = o.items || oAttrs.items || [];
                return {
                    id: o.id,
                    documentId: o.documentId,
                    totalPrice: oAttrs.totalPrice ?? 0,
                    currency: oAttrs.currency || 'تومان',
                    orderStatus: oAttrs.orderStatus || 'نامشخص',
                    paymentStatus: oAttrs.paymentStatus || 'در انتظار پرداخت',
                    createdAt: oAttrs.createdAt || null,
                    items: (Array.isArray(rawItems) ? rawItems : []).map((it, idx) => ({
                        id: it.id || idx,
                        title: it.title || 'آیتم',
                        quantity: Number(it.quantity) || 1,
                        price: it.price ?? null,
                    })),
                };
            }),
            courses: dedupeCourses(attrs.courses?.data || attrs.courses || [], { excludeDrafts: false }).map(c => {
                const cAttrs = c.attributes || c;
                const { hasField, value: publishedAt } = readCoursePublishedAt(c);
                return {
                    id: c.id,
                    documentId: c.documentId || cAttrs.documentId || null,
                    title: c.title || cAttrs.title || '—',
                    slug: c.slug || cAttrs.slug || null,
                    ...(hasField ? { publishedAt } : {}),
                    isPublished: !isCourseDraft(c),
                };
            }),
            enrolledChapters,
            comments,
            commentsTotal,
            commentsError,
        };

        return { user, error: false };
    } catch (e) {
        console.error('[getUserDetails] error:', e);
        return { user: null, error: true };
    }
}

const LEDGER_QUERY_KEYS = ['userExternalId', 'type', 'direction', 'page', 'pageSize'];

function ledgerErrorMessage(status, json) {
    if (status === 401) return 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.';
    if (status === 403) return 'دسترسی مشاهدهٔ گردش نور برای این حساب فعال نیست.';
    if (status === 400) return 'فیلتر انتخاب‌شده معتبر نیست.';
    if (typeof json?.error === 'string' && json.error.trim()) return json.error;
    return 'دریافت گردش نور ناموفق بود.';
}

/**
 * گردش دفترکل یک کاربر از route سروری Next. مرورگر هرگز بای‌مانی را مستقیم صدا نمی‌زند (BND-07).
 */
export async function getAdminUserLedgerTransactions({
    userExternalId,
    type,
    direction,
    page,
    pageSize,
    signal,
} = {}) {
    const params = new URLSearchParams();
    const values = { userExternalId, type, direction, page, pageSize };
    for (const key of LEDGER_QUERY_KEYS) {
        const value = values[key];
        if (value !== undefined && value !== null && value !== '') {
            params.set(key, String(value));
        }
    }

    const empty = {
        success: false,
        items: [],
        page: Number(page) || 1,
        pageSize: Number(pageSize) || 20,
        totalCount: 0,
    };

    try {
        const response = await fetch(`/api/admin/ledger/transactions?${params.toString()}`, {
            cache: 'no-store',
            signal,
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
            return {
                ...empty,
                status: response.status,
                error: ledgerErrorMessage(response.status, json),
            };
        }
        return {
            success: true,
            status: response.status,
            items: Array.isArray(json.items) ? json.items : [],
            page: Number(json.page ?? page ?? 1),
            pageSize: Number(json.pageSize ?? pageSize ?? 20),
            totalCount: Number(json.totalCount ?? 0),
        };
    } catch (err) {
        if (err?.name === 'AbortError') throw err;
        return { ...empty, status: 0, error: 'خطا در ارتباط با سرور.' };
    }
}
