import { cache as reactCache } from 'react';
import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { STRAPI_API_URL } from './api';
import { refreshSessionToken } from './strapiTokenRefresh';
import { dedupeCourses } from './courseDeduplication';
export { getUserRole, isUserAdmin, isUserMentor } from './authRoles';

const DEFAULT_DEV_SECRET = 'dev-secret-key-change-this';
const isProductionRuntime =
    typeof window === 'undefined' &&
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PHASE !== 'phase-production-build';

if (
    isProductionRuntime &&
    (!process.env.NEXTAUTH_SECRET || process.env.NEXTAUTH_SECRET === DEFAULT_DEV_SECRET)
) {
    throw new Error(
        '🔴 [AUTH] NEXTAUTH_SECRET is not set or is using the insecure default value in production.'
    );
}

/**
 * واکشی اطلاعات تکمیلی کاربر (دوره‌ها و فصل‌های خریداری شده و نقش) برای قرارگیری در سشن
 * @param {string} userId - آیدی کاربر در Strapi
 * @param {string} jwt - توکن دسترسی
 */
async function fetchUserSessionDataRaw(userId, tokenToUse) {
    try {
        const params = new URLSearchParams({
            'fields[0]': 'id',
            'fields[1]': 'firstName',
            'fields[2]': 'lastName',
            'fields[3]': 'is_foreigner',
            'fields[4]': 'enrolledChapters',
            'fields[5]': 'enrolledChapterIntegrationIds',
            'populate[courses][fields][0]': 'id',
            'populate[courses][fields][1]': 'documentId',
            'populate[courses][fields][2]': 'slug',
            'populate[courses][fields][3]': 'publishedAt',
            'populate[role][fields][0]': 'id',
            'populate[role][fields][1]': 'name',
            'populate[role][fields][2]': 'type',
        });
        const userRes = await fetch(`${STRAPI_API_URL}/api/users/${userId}?${params.toString()}`, {
            headers: { Authorization: `Bearer ${tokenToUse}` },
            cache: 'no-store'
        });
        const contentType = userRes.headers.get('content-type') || '';
        if (userRes.ok && contentType.includes('application/json')) {
            const userData = await userRes.json();
            const courses = dedupeCourses(
                Array.isArray(userData.courses) ? userData.courses : [],
                { excludeDrafts: true }
            );
            const rawRole = userData.role;
            const role =
                rawRole && typeof rawRole === 'object'
                    ? {
                        ...(rawRole.id != null ? { id: rawRole.id } : {}),
                        ...(rawRole.name ? { name: rawRole.name } : {}),
                        ...(rawRole.type ? { type: rawRole.type } : {}),
                    }
                    : rawRole || null;
            return {
                enrolledCourses: [...new Set(courses.map(c => c.id).filter(id => id != null))],
                enrolledCourseDocumentIds: [...new Set(courses.map(c => c.documentId).filter(Boolean).map(String))],
                enrolledSlugs: [...new Set(courses.map(c => c.slug).filter(Boolean))],
                enrolledChapters: Array.isArray(userData.enrolledChapters)
                    ? userData.enrolledChapters.map(Number)
                    : [],
                enrolledChapterIntegrationIds: Array.isArray(userData.enrolledChapterIntegrationIds)
                    ? userData.enrolledChapterIntegrationIds.map(String)
                    : [],
                firstName: userData.firstName || '',
                lastName: userData.lastName || '',
                role,
                is_foreigner: Boolean(userData.is_foreigner),
            };
        }
    } catch (e) {
        if (process.env.NODE_ENV === 'development') {
            console.warn('[NextAuth] session callback - failed to fetch user data:', e.message);
        }
    }
    return null;
}

const inFlightUserSessionRequests = new Map();

function fetchUserSessionDataDeduped(userId, tokenToUse) {
    const cacheKey = `${userId}:${tokenToUse || ''}`;
    const existing = inFlightUserSessionRequests.get(cacheKey);
    if (existing) {
        return existing;
    }
    const promise = fetchUserSessionDataRaw(userId, tokenToUse).finally(() => {
        inFlightUserSessionRequests.delete(cacheKey);
    });
    inFlightUserSessionRequests.set(cacheKey, promise);
    return promise;
}

const fetchUserSessionDataCached =
    typeof reactCache === 'function'
        ? reactCache(fetchUserSessionDataDeduped)
        : fetchUserSessionDataDeduped;

async function fetchUserSessionData(userId, jwt) {
    const tokenToUse = process.env.STRAPI_API_TOKEN || jwt;
    return fetchUserSessionDataCached(userId, tokenToUse);
}

export const authOptions = {
    providers: [
        CredentialsProvider({
            id: 'otp-login',
            name: 'ورود با کد یکبار مصرف',
            credentials: {
                phoneNumber: { label: 'شماره موبایل', type: 'text' },
                otpCode: { label: 'کد تایید', type: 'text' },
            },
            async authorize(credentials) {
                const { phoneNumber, otpCode } = credentials;

                if (!phoneNumber || !otpCode) return null;

                const verifyUrl = `${STRAPI_API_URL}/api/auth/otp/verify`;

                try {
                    const response = await fetch(verifyUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ phoneNumber, otpCode }),
                        cache: 'no-store'
                    });

                    // خواندن پاسخ صریح متنی قبل از پارس JSON برای جلوگیری از کرش <!DOCTYPE
                    const contentType = response.headers.get('content-type') || '';
                    if (!contentType.includes('application/json')) {
                        console.error('[NextAuth] Response is not JSON:', contentType);
                        return null;
                    }

                    const data = await response.json();

                    if (!response.ok) {
                        console.error('[NextAuth] Verification failed:', data);
                        return null;
                    }

                    const { jwt, user } = data;

                    if (user && jwt) {
                        return {
                            ...user,
                            id: user.id,
                            jwt: jwt,
                            role: user.role || 'user'
                        };
                    }
                    return null;
                } catch (error) {
                    console.error('[NextAuth] authorize error:', error.message);
                    return null;
                }
            },
        }),

        CredentialsProvider({
            id: 'password-login',
            name: 'ورود با رمز عبور',
            credentials: {
                phoneNumber: { label: 'شماره موبایل', type: 'text' },
                password: { label: 'رمز عبور', type: 'password' },
                isRegister: { label: 'ثبت‌نام', type: 'text' },
                firstName: { label: 'نام', type: 'text' },
                lastName: { label: 'نام خانوادگی', type: 'text' },
                email: { label: 'ایمیل', type: 'text' },
            },
            async authorize(credentials) {
                const { phoneNumber, password, isRegister, firstName, lastName, email } = credentials;

                if (!phoneNumber || !password) return null;

                const endpoint = isRegister === 'true'
                    ? `${STRAPI_API_URL}/api/auth/password/register`
                    : `${STRAPI_API_URL}/api/auth/password/login`;

                try {
                    const response = await fetch(endpoint, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ phoneNumber, password, firstName, lastName, email }),
                        cache: 'no-store'
                    });

                    const contentType = response.headers.get('content-type') || '';
                    if (!contentType.includes('application/json')) {
                        console.error('[NextAuth] Response is not JSON:', contentType);
                        return null;
                    }

                    const data = await response.json();

                    if (!response.ok) {
                        const errMsg = data?.error?.message || data?.error || 'اطلاعات ورود اشتباه است';
                        throw new Error(errMsg);
                    }

                    const { jwt, user } = data;

                    if (user && jwt) {
                        return {
                            ...user,
                            id: user.id,
                            jwt: jwt,
                            role: user.role || 'user'
                        };
                    }
                    return null;
                } catch (error) {
                    console.error('[NextAuth] password authorize error:', error.message);
                    throw error;
                }
            },
        }),
    ],

    callbacks: {
        async jwt({ token, user, trigger, session }) {
            if (user) {
                token.id = user.id;
                token.jwt = user.jwt;
                token.phoneNumber = user.phoneNumber;
                token.role = user.role; // انتقال role به توکن
                token.firstName = user.firstName || '';
                token.lastName = user.lastName || '';
                token.is_foreigner = Boolean(user.is_foreigner);
            }
            if (trigger === 'update' && session) {
                if (session.firstName !== undefined) token.firstName = session.firstName;
                if (session.lastName !== undefined) token.lastName = session.lastName;
                if (session.is_foreigner !== undefined) token.is_foreigner = session.is_foreigner;
            }
            // توکن استرپی کوتاه‌عمر است (BND-08)؛ نشست next-auth با تمدید سروری زنده می‌ماند.
            if (!user) {
                return refreshSessionToken(token);
            }
            return token;
        },
        async session({ session, token }) {
            if (token?.error) session.error = token.error;
            if (session && session.user && token) {
                session.user.id = token.id;
                session.user.jwt = token.jwt;
                session.user.phoneNumber = token.phoneNumber;
                session.user.role = token.role; // انتقال role به سشن برای دسترسی در فرانت‌اند
                session.user.firstName = token.firstName || '';
                session.user.lastName = token.lastName || '';
                session.user.is_foreigner = Boolean(token.is_foreigner);

                // واکشی آخرین وضعیت دوره‌ها و فصل‌های فعال کاربر از استراپی
                if (token.id) {
                    const extraData = await fetchUserSessionData(token.id, token.jwt);
                    if (extraData) {
                        session.user.enrolledCourses = extraData.enrolledCourses;
                        session.user.enrolledCourseDocumentIds = extraData.enrolledCourseDocumentIds || [];
                        session.user.enrolledSlugs = extraData.enrolledSlugs;
                        session.user.enrolledChapters = extraData.enrolledChapters;
                        session.user.enrolledChapterIntegrationIds = extraData.enrolledChapterIntegrationIds || [];
                        if (extraData.firstName !== undefined) session.user.firstName = extraData.firstName;
                        if (extraData.lastName !== undefined) session.user.lastName = extraData.lastName;
                        if (extraData.is_foreigner !== undefined) {
                            session.user.is_foreigner = Boolean(extraData.is_foreigner);
                            token.is_foreigner = Boolean(extraData.is_foreigner);
                        }
                        if (extraData.role) {
                            session.user.role = extraData.role;
                            token.role = extraData.role;
                        }
                    }
                }
            }
            return session;
        },
    },
    secret:
        process.env.NODE_ENV === 'production'
            ? process.env.NEXTAUTH_SECRET
            : (process.env.NEXTAUTH_SECRET || DEFAULT_DEV_SECRET),
    trustHost: true,
    logger: {
        error(code, metadata) {
            console.error(`🔴 [NextAuth]: ${code}`, metadata?.message || metadata || '');
        },
        warn(code) {
            console.warn(`🟡 [NextAuth]: ${code}`);
        },
    },
};


// مسیرهای پرداخت فقط هویت امضاشده را لازم دارند؛ آدرس و مبلغ جداگانه از سرور خوانده می‌شوند.
// سشن عمومی همچنان دوره‌ها و نقش به‌روز را برای پروفایل و کنترل دسترسی دریافت می‌کند.
export const paymentAuthOptions = {
    ...authOptions,
    callbacks: {
        ...authOptions.callbacks,
        async session({ session, token }) {
            if (token?.error) session.error = token.error;
            if (session?.user && token) {
                Object.assign(session.user, {
                    id: token.id,
                    jwt: token.jwt,
                    phoneNumber: token.phoneNumber,
                    role: token.role,
                    firstName: token.firstName || '',
                    lastName: token.lastName || '',
                    is_foreigner: Boolean(token.is_foreigner),
                });
            }
            return session;
        },
    },
};

/** سشن سبک بدون واکشی دوره‌ها از استراپی؛ برای Route Handlerهایی که فقط هویت/توکن کاربر را لازم دارند. */
export const lightAuthOptions = paymentAuthOptions;

