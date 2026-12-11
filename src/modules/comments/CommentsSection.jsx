'use client';

import { useSession } from 'next-auth/react';
import {
    MessageSquare,
    Send,
    Star,
    User,
    Sparkles,
    CheckCircle2,
    AlertCircle,
    Loader2,
    PenTool,
    MessageCircle,
    LogIn,
    ArrowUpDown,
    ChevronDown,
} from 'lucide-react';
import useAuthStore from '@/store/authStore';
import CommentItem from './CommentItem';
import CardSkeletonHorizontal from '@/components/ui/Skeleton/CardSkeletonHorizontal';
import { useCommentsManager } from './hooks/useCommentsManager';
import { toPersianDigits } from './commentUtils';
import styles from './CommentsSection.module.scss';

/**
 * CommentsSection - Modern & Premium component for displaying and submitting comments
 *
 * @param {Object} props
 * @param {string} props.entityType - Type of entity: 'article' | 'product' | 'course' | 'user'
 * @param {number|string} props.entityId - ID of the entity
 * @param {Array} props.initialComments - SSR-fetched comments (optional)
 */
const CommentsSection = ({ entityType, entityId, initialComments = [] }) => {
    const { data: session } = useSession();
    const openAuthModal = useAuthStore((state) => state.openAuthModal);

    const {
        comments,
        isLoading,
        isSubmitting,
        replyingTo,
        submitStatus,
        errorMessage,
        fieldErrors,
        name,
        setName,
        content,
        setContent,
        rating,
        hoveredRating,
        setHoveredRating,
        rootCommentsCount,
        repliesCount,
        ratingStats,
        sortBy,
        setSortBy,
        visibleComments,
        hasMoreComments,
        remainingCommentsCount,
        handleShowMore,
        replyName,
        setReplyName,
        replyContent,
        setReplyContent,
        isSubmittingReply,
        replyError,
        replySuccessTargetId,
        contentLength,
        isContentValid,
        MIN_CONTENT_LENGTH,
        MAX_CONTENT_LENGTH,
        handleRatingClick,
        handleSubmit,
        handleReply,
        handleCancelReply,
        handleInlineReplySubmit,
    } = useCommentsManager({ entityType, entityId, initialComments, session });

    const ratingLabels = {
        1: 'خیلی ضعیف',
        2: 'ضعیف',
        3: 'متوسط',
        4: 'خوب',
        5: 'عالی',
    };

    const sortOptions = [
        { id: 'newest', label: 'جدیدترین' },
        { id: 'highest', label: 'بیشترین امتیاز' },
        { id: 'lowest', label: 'کمترین امتیاز' },
    ];

    const activeRatingValue = hoveredRating || rating;
    const isLoggedIn = Boolean(session?.user);
    const fullName = [session?.user?.firstName, session?.user?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();
    const userDisplayLabel = fullName || session?.user?.name || session?.user?.username || '';
    const userIdentifier = session?.user?.email || session?.user?.phoneNumber || session?.user?.phone || '';

    const renderStarRating = () => {
        return Array.from({ length: 5 }, (_, index) => {
            const starValue = index + 1;
            const isActive = starValue <= activeRatingValue;

            return (
                <button
                    key={starValue}
                    type="button"
                    className={`${styles.starButton} ${isActive ? styles.active : ''}`}
                    onClick={() => handleRatingClick(starValue)}
                    onMouseEnter={() => setHoveredRating(starValue)}
                    onMouseLeave={() => setHoveredRating(0)}
                    aria-label={`امتیاز ${toPersianDigits(starValue)} ستاره`}
                >
                    <Star className={styles.starIcon} fill={isActive ? 'currentColor' : 'none'} />
                </button>
            );
        });
    };

    const inlineReplyConfig = {
        activeReplyId: replyingTo,
        replyName,
        setReplyName,
        replyContent,
        setReplyContent,
        isSubmittingReply,
        replyError,
        replySuccessTargetId,
        onSubmitReply: handleInlineReplySubmit,
        onCancelReply: handleCancelReply,
        isLoggedIn,
        onOpenAuthModal: () => openAuthModal(),
        minLength: MIN_CONTENT_LENGTH,
        maxLength: MAX_CONTENT_LENGTH,
    };

    return (
        <section className={styles.commentsSection} id="comments">
            {/* Header Section */}
            <header className={styles.header}>
                <div className={styles.headerTitleGroup}>
                    <div className={styles.iconBadge}>
                        <MessageSquare className={styles.headerIcon} />
                    </div>
                    <div>
                        <h2 className={styles.title}>دیدگاه‌ها و نظرات</h2>
                        <p className={styles.description}>
                            نظرات و تجربیات خود را با دیگران به اشتراک بگذارید
                        </p>
                    </div>
                </div>

                {ratingStats.count > 0 && (
                    <div className={styles.overallRatingBadge}>
                        <div className={styles.ratingScore}>{toPersianDigits(ratingStats.avg)}</div>
                        <div className={styles.ratingStars}>
                            {Array.from({ length: 5 }, (_, i) => (
                                <Star
                                    key={i}
                                    className={`${styles.smallStar} ${i < Math.round(Number(ratingStats.avg)) ? styles.filled : ''}`}
                                    fill={i < Math.round(Number(ratingStats.avg)) ? 'currentColor' : 'none'}
                                />
                            ))}
                        </div>
                        <span className={styles.ratingCount}>
                            ({toPersianDigits(ratingStats.count)} امتیاز ثبت‌شده)
                        </span>
                    </div>
                )}
            </header>

            {/* Comment Form or Guest Login CTA */}
            {!isLoggedIn ? (
                <div className={styles.guestFormCard}>
                    <div className={styles.guestFormContent}>
                        <div className={styles.guestIconBadge}>
                            <PenTool className={styles.formTitleIcon} />
                        </div>
                        <div>
                            <h3 className={styles.guestTitle}>دیدگاه خود را ثبت کنید</h3>
                            <p className={styles.guestSubtitle}>
                                برای ثبت نظر و امتیازدهی، ابتدا وارد حساب کاربری خود شوید.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className={styles.guestLoginBtn}
                        onClick={() => openAuthModal()}
                    >
                        <LogIn className={styles.sendIcon} />
                        <span>ورود / ثبت‌نام</span>
                    </button>
                </div>
            ) : (
                <form
                    id="comment-form"
                    className={styles.submitForm}
                    onSubmit={handleSubmit}
                    noValidate
                >
                    <div className={styles.formHeader}>
                        <div className={styles.formTitle}>
                            <PenTool className={styles.formTitleIcon} />
                            <span>ثبت دیدگاه جدید</span>
                        </div>
                        <div className={styles.userBadge}>
                            <User className={styles.userBadgeIcon} />
                            <span>
                                وارد شده به عنوان:{' '}
                                {userDisplayLabel ? (
                                    <strong>{userDisplayLabel}</strong>
                                ) : (
                                    <bdi dir="ltr" className={styles.userIdentifier}>
                                        {userIdentifier}
                                    </bdi>
                                )}
                            </span>
                        </div>
                    </div>

                    {/* Success Alert */}
                    {submitStatus === 'success' && (
                        <div className={styles.successMessage} role="status">
                            <CheckCircle2 className={styles.alertIcon} />
                            <div>
                                <strong>دیدگاه شما با موفقیت ثبت شد!</strong>
                                <p>نظر شما پس از بررسی و تأیید مدیریت در سایت قرار خواهد گرفت.</p>
                            </div>
                        </div>
                    )}

                    {/* Error Alert */}
                    {submitStatus === 'error' && (
                        <div className={styles.errorMessage} role="alert">
                            <AlertCircle className={styles.alertIcon} />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    <div className={styles.formGrid}>
                        {/* Rating Input */}
                        <div className={styles.formGroup}>
                            <label className={styles.label}>
                                امتیاز شما
                                <span className={styles.required}>*</span>
                            </label>
                            <div
                                className={`${styles.starRatingContainer} ${fieldErrors.rating ? styles.hasError : ''}`}
                                aria-invalid={Boolean(fieldErrors.rating)}
                            >
                                <div className={styles.starInput}>
                                    {renderStarRating()}
                                </div>
                                {activeRatingValue > 0 ? (
                                    <span className={styles.ratingTextLabel}>
                                        {ratingLabels[activeRatingValue]} ({toPersianDigits(activeRatingValue)} از ۵)
                                    </span>
                                ) : (
                                    <span className={styles.ratingTextPlaceholder}>
                                        امتیاز خود را انتخاب کنید
                                    </span>
                                )}
                            </div>
                            {fieldErrors.rating && (
                                <p className={styles.fieldError}>{fieldErrors.rating}</p>
                            )}
                        </div>

                        {/* Name Input */}
                        <div className={styles.formGroup}>
                            <label htmlFor="comment-name" className={styles.label}>
                                نام شما
                                <span className={styles.required}>*</span>
                            </label>
                            <div className={styles.inputWrapper}>
                                <User className={styles.inputIcon} />
                                <input
                                    id="comment-name"
                                    type="text"
                                    className={`${styles.inputStyle} ${fieldErrors.name ? styles.hasError : ''}`}
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="نام و نام خانوادگی..."
                                    disabled={isSubmitting}
                                    maxLength={50}
                                    aria-invalid={Boolean(fieldErrors.name)}
                                />
                            </div>
                            {fieldErrors.name && (
                                <p className={styles.fieldError}>{fieldErrors.name}</p>
                            )}
                        </div>
                    </div>

                    {/* Content Input */}
                    <div className={styles.formGroup}>
                        <label htmlFor="comment-content" className={styles.label}>
                            متن دیدگاه
                            <span className={styles.required}>*</span>
                        </label>
                        <div className={styles.textareaWrapper}>
                            <textarea
                                id="comment-content"
                                className={`${styles.textarea} ${fieldErrors.content ? styles.hasError : ''}`}
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                placeholder={`دیدگاه، پرسش یا پیشنهاد خود را وارد کنید... (حداقل ${toPersianDigits(MIN_CONTENT_LENGTH)} کاراکتر)`}
                                disabled={isSubmitting}
                                maxLength={MAX_CONTENT_LENGTH}
                                aria-invalid={Boolean(fieldErrors.content)}
                            />
                        </div>
                        {fieldErrors.content && (
                            <p className={styles.fieldError}>{fieldErrors.content}</p>
                        )}
                        <div className={styles.charCountRow}>
                            <div className={`${styles.charCount} ${!isContentValid && contentLength > 0 ? styles.error : ''}`}>
                                {toPersianDigits(contentLength)} / {toPersianDigits(MAX_CONTENT_LENGTH)} کاراکتر
                                {contentLength > 0 && contentLength < MIN_CONTENT_LENGTH && (
                                    <span className={styles.minWarning}>
                                        {' '}(حداقل {toPersianDigits(MIN_CONTENT_LENGTH)} کاراکتر نیاز است)
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Submit Button */}
                    <button
                        type="submit"
                        className={styles.submitButton}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? (
                            <>
                                <Loader2 className={styles.spinnerIcon} />
                                <span>در حال ارسال...</span>
                            </>
                        ) : (
                            <>
                                <Send className={styles.sendIcon} />
                                <span>ثبت دیدگاه</span>
                            </>
                        )}
                    </button>
                </form>
            )}

            {/* Comments List */}
            <div className={styles.commentsListContainer}>
                <div className={styles.commentsListHeader}>
                    <div className={styles.commentsCountBadge}>
                        <MessageCircle className={styles.countIcon} />
                        <span>نظرات کاربران</span>
                        <span className={styles.countPill}>{toPersianDigits(rootCommentsCount)}</span>
                        {repliesCount > 0 && (
                            <span className={styles.repliesSubCount}>
                                و {toPersianDigits(repliesCount)} پاسخ
                            </span>
                        )}
                    </div>

                    {rootCommentsCount > 1 && (
                        <div className={styles.sortBar} role="group" aria-label="مرتب‌سازی دیدگاه‌ها">
                            <ArrowUpDown className={styles.sortIcon} />
                            {sortOptions.map((option) => (
                                <button
                                    key={option.id}
                                    type="button"
                                    className={`${styles.sortBtn} ${sortBy === option.id ? styles.sortBtnActive : ''}`}
                                    onClick={() => setSortBy(option.id)}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {isLoading ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '24px' }}>
                        <CardSkeletonHorizontal />
                        <CardSkeletonHorizontal />
                        <CardSkeletonHorizontal />
                    </div>
                ) : comments.length === 0 ? (
                    <div className={styles.emptyState}>
                        <div className={styles.emptyIconWrapper}>
                            <Sparkles className={styles.emptyIcon} />
                        </div>
                        <h3 className={styles.emptyTitle}>هنوز نظری ثبت نشده است</h3>
                        <p className={styles.emptySubtext}>اولین نفری باشید که دیدگاه خود را به اشتراک می‌گذارد!</p>
                    </div>
                ) : (
                    <>
                        <div className={styles.commentsTree}>
                            {visibleComments.map((comment) => (
                                <CommentItem
                                    key={comment.id || comment.documentId}
                                    comment={comment}
                                    onReply={handleReply}
                                    depth={0}
                                    inlineReply={inlineReplyConfig}
                                />
                            ))}
                        </div>

                        {hasMoreComments && (
                            <div className={styles.loadMoreWrapper}>
                                <button
                                    type="button"
                                    className={styles.loadMoreBtn}
                                    onClick={handleShowMore}
                                >
                                    <span>
                                        مشاهده نظرات بیشتر ({toPersianDigits(remainingCommentsCount)})
                                    </span>
                                    <ChevronDown className={styles.loadMoreIcon} />
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
};

export default CommentsSection;
