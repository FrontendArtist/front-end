/**
 * دریافت مقدار نرمال‌شده نقش کاربر
 * @param {object} user
 * @returns {string}
 */
export function getUserRole(user) {
    if (!user || !user.role) return '';
    if (typeof user.role === 'string') return user.role.trim().toLowerCase();
    if (typeof user.role === 'object') {
        return (user.role.type || user.role.name || '').trim().toLowerCase();
    }
    return '';
}

/**
 * بررسی اینکه کاربر ادمین (administrator) است یا خیر
 * @param {object} user
 * @returns {boolean}
 */
export function isUserAdmin(user) {
    const role = getUserRole(user);
    return role === 'administrator' || role === 'admin';
}

/**
 * بررسی اینکه کاربر منتور / استاد (mentor) یا ادمین است یا خیر
 * @param {object} user
 * @returns {boolean}
 */
export function isUserMentor(user) {
    const role = getUserRole(user);
    return role === 'mentor' || role === 'استاد' || role === 'administrator' || role === 'admin';
}
