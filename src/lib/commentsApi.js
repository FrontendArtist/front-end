/**
 * Comments API - لایه API اختصاصی برای سیستم نظرات
 * آپدیت شده: هماهنگی با نام‌های جدید فیلدها (comment_parent, comment_replies) در Strapi
 */

import { apiClient } from './apiClient';
import { withErrorHandling } from './apiErrorHandler';
import { CACHE_TAGS } from './cacheTags';

const COMMENTS_CACHE_OPTIONS = { next: { revalidate: 3600, tags: [CACHE_TAGS.comments] } };

// شناسه کاربر تستی (اگر سیستم Auth ندارید)
const MOCK_USER_ID = 1;

/**
 * واکشی نظرات تأیید شده برای یک موجودیت
 */
export async function getComments(entityType, entityId) {
    return withErrorHandling(
        async () => {
            if (!entityType || !entityId) {
                throw new Error('entityType و entityId الزامی هستند');
            }

            const entityFieldMap = {
                article: 'article',
                product: 'product',
                course: 'course',
                user: 'user'
            };

            const entityField = entityFieldMap[entityType];
            if (!entityField) {
                throw new Error(`نوع موجودیت نامعتبر: ${entityType}`);
            }

            // ساخت Query String با نام‌های جدید فیلدها
            const queryParams = new URLSearchParams({
                // ✅ ۱. فیلتر برای کامنت‌های سطح اول
                'filters[isApproved][$eq]': 'true',
                [`filters[${entityField}][documentId][$eq]`]: entityId,

                // فیلتر برای کامنت‌های والد (فقط root comments)
                'filters[comment_parent][$null]': 'true',

                // فیلدهای کاربر در سطح اول
                'populate[user][fields][0]': 'username',
                'populate[user][fields][1]': 'documentId',

                // 👇👇👇 فیکس اصلی برای سطح اول پاسخ‌ها (Level 1 Replies)
                'populate[comment_replies][filters][isApproved][$eq]': 'true', // ✅ فیلتر برای Level 1
                'populate[comment_replies][populate][user][fields][0]': 'username',
                'populate[comment_replies][populate][user][fields][1]': 'documentId',

                // 👇👇👇 فیکس اصلی برای سطح دوم پاسخ‌ها (Level 2 Replies)
                'populate[comment_replies][populate][comment_replies][filters][isApproved][$eq]': 'true', // ✅ فیلتر برای Level 2
                'populate[comment_replies][populate][comment_replies][populate][user][fields][0]': 'username',
                'populate[comment_replies][populate][comment_replies][populate][user][fields][1]': 'documentId',

                // 👇👇👇 فیکس اصلی برای سطح سوم پاسخ‌ها (Level 3 Replies)
                'populate[comment_replies][populate][comment_replies][populate][comment_replies][filters][isApproved][$eq]': 'true', // ✅ فیلتر برای Level 3
                'populate[comment_replies][populate][comment_replies][populate][comment_replies][populate][user][fields][0]': 'username',
                'populate[comment_replies][populate][comment_replies][populate][comment_replies][populate][user][fields][1]': 'documentId',

                'sort': 'createdAt:desc',
                'pagination[pageSize]': '100',
            });

            const endpoint = `/api/comments?${queryParams.toString()}`;
            const response = await apiClient(endpoint, COMMENTS_CACHE_OPTIONS);

            return formatComments(response.data || []);
        },
        'واکشی نظرات',
        []
    );
}

/**
 * فرمت کردن داده‌ها و تبدیل نام‌های جدید به ساختار استاندارد UI
 */
function formatComments(rawComments) {
    if (!Array.isArray(rawComments)) {
        return [];
    }

    return rawComments.map(item => {
        const attrs = item.attributes || item;

        return {
            id: item.id,
            documentId: item.documentId, // جهت احتیاط برای عملیات بعدی
            name: attrs.name, // 👈 نام وارد شده توسط کاربر در هنگام ثبت
            content: attrs.content || '',
            rating: attrs.rating || 0,
            createdAt: attrs.createdAt || new Date().toISOString(),
            user: formatUser(attrs.user?.data || attrs.user),

            // 👇 اینجا جادو اتفاق می‌افتد:
            // ما دیتای 'comment_replies' را می‌خوانیم اما به نام 'replies' برمی‌گردانیم
            // تا کامپوننت‌های React (CommentItem) خراب نشوند.
            replies: formatComments(attrs.comment_replies?.data || attrs.comment_replies || [])
        };
    });
}

function formatUser(userData) {
    if (!userData) return { id: 0, username: 'کاربر مهمان' };
    const attrs = userData.attributes || userData;
    return { id: userData.id || 0, username: attrs.username || 'کاربر مهمان' };
}

/**
 * ارسال نظر جدید (آپدیت شده با comment_parent)
 */
export async function submitComment(commentData) {
    try {
        const dataPayload = {
            name: commentData.name, // 👈 اضافه شد
            content: commentData.content.trim(),
            isApproved: false,
        };

        if (!commentData.parentId) {
            dataPayload.rating = Number(commentData.rating) || 5;
        }

        // اتصال موجودیت ها
        if (commentData.entityType === 'article') {
            dataPayload.article = commentData.entityId;
        } else if (commentData.entityType === 'product') {
            dataPayload.product = commentData.entityId;
        } else if (commentData.entityType === 'course') {
            dataPayload.course = commentData.entityId;
        }

        // 👇 اتصال پاسخ به والد
        if (commentData.parentId) {
            console.log("🔗 Connecting reply to parent:", commentData.parentId);
            dataPayload.comment_parent = {
                connect: [commentData.parentId]
            };
        }

        console.log('📤 Sending Request to local API Proxy: /api/comments', {
            payload: dataPayload
        });

        // فراخوانی مستقیم API Proxy فرانت‌اند جهت امنیت و سازگاری آسان‌تر با تمام سشن‌ها و احراز هویت
        const response = await fetch('/api/comments', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ data: dataPayload })
        });

        if (!response.ok) {
            const errJson = await response.json().catch(() => null);
            throw new Error(errJson?.message || 'خطا در ارسال نظر. لطفاً دوباره تلاش کنید.');
        }

        const resData = await response.json();

        // چون فرمت خروجی Strapi ممکنه هنوز comment_replies باشه، از فرمتر ردش می‌کنیم
        const formatted = formatComments([resData.data || resData]);
        return formatted[0];

    } catch (error) {
        console.error('خطا در ارسال نظر:', error.message);
        throw error;
    }
}