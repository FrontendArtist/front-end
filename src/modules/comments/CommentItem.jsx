'use client';

import { useState } from 'react';
import {
    Calendar,
    Star,
    Reply,
    ChevronDown,
    ChevronUp,
    ShieldCheck,
    MessageSquare,
    CornerDownLeft,
    Send,
    Loader2,
    X,
    CheckCircle2,
    AlertCircle,
    LogIn,
} from 'lucide-react';
import { isOfficialAdminComment, toPersianDigits } from './commentUtils';
import styles from './CommentItem.module.scss';

/**
 * CommentItem - Recursive component for rendering individual comments & inline replies.
 * Standardizes nested replies to eliminate box-in-box clutter.
 */
const CommentItem = ({
    comment,
    onReply,
    depth = 0,
    parentAuthor = null,
    inlineReply = null,
}) => {
    const MAX_DEPTH = 3;
    const replies = Array.isArray(comment?.replies) ? comment.replies : [];
    const [showReplies, setShowReplies] = useState(() =>
        depth === 0 ? replies.length <= 3 : true
    );

    if (!comment) {
        return null;
    }

    const {
        id,
        documentId,
        name,
        content = '',
        rating = 0,
        user = { username: 'کاربر مهمان' },
        createdAt,
    } = comment;

    const commentKey = documentId || id;
    const displayUsername = name || user?.username || 'کاربر مهمان';

    const formattedDate = createdAt
        ? new Date(createdAt).toLocaleDateString('fa-IR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        })
        : '';

    const avatarLetter = displayUsername ? displayUsername.charAt(0).toUpperCase() : 'ک';

    const renderStars = () => {
        return Array.from({ length: 5 }, (_, index) => (
            <Star
                key={index}
                className={`${styles.star} ${index < rating ? styles.filled : ''}`}
                fill={index < rating ? 'currentColor' : 'none'}
            />
        ));
    };

    const handleReplyClick = () => {
        if (onReply && commentKey) {
            onReply(commentKey);
        }
    };

    const isAdmin = isOfficialAdminComment(comment);
    const isReply = depth > 0;
    const isAlreadyAdminText = displayUsername.trim() === 'مدیریت' || displayUsername.trim() === 'مدیر';

    const isReplyingHere = Boolean(inlineReply && inlineReply.activeReplyId === commentKey);
    const isReplySuccessHere = Boolean(inlineReply && inlineReply.replySuccessTargetId === commentKey);
    const replyContentLength = (inlineReply?.replyContent || '').trim().length;

    const handleInlineFormSubmit = (e) => {
        e.preventDefault();
        if (inlineReply?.onSubmitReply && commentKey) {
            inlineReply.onSubmitReply(commentKey);
        }
    };

    return (
        <div
            className={`${styles.commentNode} ${isReply ? styles.isReply : styles.isMainComment} ${isReply && isAdmin ? styles.isAdminReply : ''}`}
            data-depth={depth}
        >
            <div className={styles.commentContentWrapper}>
                <div className={styles.commentHeader}>
                    <div className={styles.userInfo}>
                        <div className={`${styles.avatar} ${isAdmin ? styles.adminAvatar : ''}`}>
                            {isAdmin ? (
                                <ShieldCheck className={styles.adminAvatarIcon} aria-hidden="true" />
                            ) : (
                                avatarLetter
                            )}
                        </div>
                        <div className={styles.userMeta}>
                            <div className={styles.usernameRow}>
                                {isAlreadyAdminText && isAdmin ? (
                                    <span className={styles.adminBadge}>
                                        <ShieldCheck className={styles.badgeIcon} />
                                        مدیریت
                                    </span>
                                ) : (
                                    <>
                                        <span className={styles.username}>{displayUsername}</span>
                                        {isAdmin && (
                                            <span className={styles.adminBadge}>
                                                <ShieldCheck className={styles.badgeIcon} />
                                                مدیریت
                                            </span>
                                        )}
                                    </>
                                )}

                                {isReply && parentAuthor && (
                                    <span className={styles.replyToTag}>
                                        <CornerDownLeft className={styles.replyToIcon} />
                                        <span>در پاسخ به</span>
                                        <strong>{parentAuthor}</strong>
                                    </span>
                                )}
                            </div>
                            {formattedDate && (
                                <time className={styles.timestamp}>
                                    <Calendar className={styles.timeIcon} />
                                    <span>{formattedDate}</span>
                                </time>
                            )}
                        </div>
                    </div>

                    {rating > 0 && depth === 0 && (
                        <div className={styles.ratingBadge}>
                            <div className={styles.stars}>{renderStars()}</div>
                            <span className={styles.ratingNum}>{toPersianDigits(rating)}</span>
                        </div>
                    )}
                </div>

                <div className={styles.commentBody}>
                    <p className={styles.content}>{content}</p>
                </div>

                <div className={styles.commentFooter}>
                    {depth < MAX_DEPTH && (
                        <button
                            type="button"
                            onClick={handleReplyClick}
                            className={`${styles.replyBtn} ${isReplyingHere ? styles.replyBtnActive : ''}`}
                            aria-label={`پاسخ به ${displayUsername}`}
                            aria-expanded={isReplyingHere}
                        >
                            <Reply className={styles.replyIcon} />
                            <span>{isReplyingHere ? 'بستن پاسخ' : 'پاسخ'}</span>
                        </button>
                    )}

                    {replies.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setShowReplies(!showReplies)}
                            className={styles.toggleRepliesBtn}
                            aria-label={showReplies ? 'مخفی کردن پاسخ‌ها' : 'نمایش پاسخ‌ها'}
                        >
                            {showReplies ? (
                                <ChevronUp className={styles.chevronIcon} />
                            ) : (
                                <ChevronDown className={styles.chevronIcon} />
                            )}
                            <span>
                                {showReplies
                                    ? `مخفی کردن پاسخ‌ها (${toPersianDigits(replies.length)})`
                                    : `مشاهده ${toPersianDigits(replies.length)} پاسخ`}
                            </span>
                        </button>
                    )}
                </div>

                {isReplySuccessHere && (
                    <div className={styles.inlineReplySuccess} role="status">
                        <CheckCircle2 className={styles.inlineSuccessIcon} />
                        <span>پاسخ شما ثبت شد و پس از تأیید مدیریت نمایش داده می‌شود.</span>
                    </div>
                )}

                {isReplyingHere && (
                    <div className={styles.inlineReplyBox}>
                        {!inlineReply.isLoggedIn ? (
                            <div className={styles.inlineReplyGuest}>
                                <span className={styles.inlineGuestText}>
                                    برای ارسال پاسخ به <strong>{displayUsername}</strong> ابتدا وارد حساب خود شوید.
                                </span>
                                <div className={styles.inlineGuestActions}>
                                    <button
                                        type="button"
                                        className={styles.inlineLoginBtn}
                                        onClick={() => inlineReply.onOpenAuthModal?.()}
                                    >
                                        <LogIn className={styles.inlineBtnIcon} />
                                        <span>ورود / ثبت‌نام</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.inlineReplyCancel}
                                        onClick={inlineReply.onCancelReply}
                                    >
                                        <X className={styles.inlineBtnIcon} />
                                        <span>انصراف</span>
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <form className={styles.inlineReplyForm} onSubmit={handleInlineFormSubmit}>
                                <div className={styles.inlineReplyHeader}>
                                    <span className={styles.inlineReplyTitle}>
                                        <CornerDownLeft className={styles.inlineReplyTitleIcon} />
                                        در پاسخ به <strong>{displayUsername}</strong>
                                    </span>
                                    <button
                                        type="button"
                                        className={styles.inlineReplyCancel}
                                        onClick={inlineReply.onCancelReply}
                                        disabled={inlineReply.isSubmittingReply}
                                    >
                                        <X className={styles.inlineBtnIcon} />
                                        <span>انصراف</span>
                                    </button>
                                </div>

                                {inlineReply.replyError && (
                                    <div className={styles.inlineReplyError} role="alert">
                                        <AlertCircle className={styles.inlineErrorIcon} />
                                        <span>{inlineReply.replyError}</span>
                                    </div>
                                )}

                                <input
                                    type="text"
                                    className={styles.inlineReplyInput}
                                    value={inlineReply.replyName}
                                    onChange={(e) => inlineReply.setReplyName(e.target.value)}
                                    placeholder="نام و نام خانوادگی..."
                                    disabled={inlineReply.isSubmittingReply}
                                    maxLength={50}
                                />

                                <textarea
                                    className={styles.inlineReplyTextarea}
                                    value={inlineReply.replyContent}
                                    onChange={(e) => inlineReply.setReplyContent(e.target.value)}
                                    placeholder={`پاسخ خود به ${displayUsername} را بنویسید... (حداقل ${toPersianDigits(inlineReply.minLength)} کاراکتر)`}
                                    disabled={inlineReply.isSubmittingReply}
                                    maxLength={inlineReply.maxLength}
                                    autoFocus
                                />

                                <div className={styles.inlineReplyFooter}>
                                    <span className={styles.inlineCharCount}>
                                        {toPersianDigits(replyContentLength)} / {toPersianDigits(inlineReply.maxLength)} کاراکتر
                                    </span>
                                    <button
                                        type="submit"
                                        className={styles.inlineReplySubmit}
                                        disabled={inlineReply.isSubmittingReply}
                                    >
                                        {inlineReply.isSubmittingReply ? (
                                            <>
                                                <Loader2 className={styles.inlineSpinner} />
                                                <span>در حال ارسال...</span>
                                            </>
                                        ) : (
                                            <>
                                                <Send className={styles.inlineBtnIcon} />
                                                <span>ارسال پاسخ</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                )}
            </div>

            {/* Threaded Nested Replies */}
            {showReplies && replies.length > 0 && (
                <div className={styles.repliesContainer}>
                    {depth < MAX_DEPTH ? (
                        replies.map((reply) => (
                            <CommentItem
                                key={reply.id || reply.documentId}
                                comment={reply}
                                onReply={onReply}
                                depth={depth + 1}
                                parentAuthor={displayUsername}
                                inlineReply={inlineReply}
                            />
                        ))
                    ) : (
                        <div className={styles.maxDepthReached}>
                            <MessageSquare className={styles.maxDepthIcon} />
                            <span>ادامه پاسخ‌ها به سقف مجاز رسید</span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default CommentItem;
