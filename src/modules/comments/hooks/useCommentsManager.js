import { useState, useEffect, useMemo, useRef } from 'react';
import { submitComment } from '@/lib/commentsApi';
import {
    calculateRatingStats,
    countCommentsAndReplies,
    sortComments,
    toPersianDigits,
} from '../commentUtils';

const PAGE_SIZE = 10;

export const useCommentsManager = ({ entityType, entityId, initialComments, session }) => {
    const [comments, setComments] = useState(initialComments);
    const [isLoading, setIsLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitStatus, setSubmitStatus] = useState('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [fieldErrors, setFieldErrors] = useState({ rating: '', name: '', content: '' });

    const [name, setNameState] = useState('');
    const [content, setContentState] = useState('');
    const [rating, setRating] = useState(0);
    const [hoveredRating, setHoveredRating] = useState(0);

    // Sorting & pagination
    const [sortBy, setSortByState] = useState('newest');
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

    // Inline reply state (independent from main review form; no star rating required)
    const [replyingTo, setReplyingTo] = useState(null);
    const [replyName, setReplyNameState] = useState('');
    const [replyContent, setReplyContentState] = useState('');
    const [isSubmittingReply, setIsSubmittingReply] = useState(false);
    const [replyError, setReplyError] = useState('');
    const [replySuccessTargetId, setReplySuccessTargetId] = useState(null);

    const submitTimerRef = useRef(null);
    const replySuccessTimerRef = useRef(null);

    useEffect(() => {
        setComments(initialComments);
    }, [initialComments]);

    useEffect(() => {
        const fullName = [session?.user?.firstName, session?.user?.lastName]
            .filter(Boolean)
            .join(' ')
            .trim();
        const displayName = fullName || session?.user?.name || session?.user?.username || '';
        if (displayName) {
            setNameState((prev) => prev || displayName);
            setReplyNameState((prev) => prev || displayName);
        }
    }, [session]);

    useEffect(() => {
        return () => {
            if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
            if (replySuccessTimerRef.current) clearTimeout(replySuccessTimerRef.current);
        };
    }, []);

    const {
        rootCount: rootCommentsCount,
        repliesCount,
        totalCount: totalCommentsCount,
    } = useMemo(() => countCommentsAndReplies(comments), [comments]);

    const ratingStats = useMemo(() => calculateRatingStats(comments), [comments]);

    const sortedComments = useMemo(
        () => sortComments(comments, sortBy),
        [comments, sortBy]
    );

    const visibleComments = useMemo(
        () => sortedComments.slice(0, visibleCount),
        [sortedComments, visibleCount]
    );

    const hasMoreComments = visibleCount < sortedComments.length;
    const remainingCommentsCount = Math.max(0, sortedComments.length - visibleCount);

    const setSortBy = (nextSort) => {
        setSortByState(nextSort);
        setVisibleCount(PAGE_SIZE);
    };

    const handleShowMore = () => {
        setVisibleCount((prev) => prev + PAGE_SIZE);
    };

    const replyingAuthorName = useMemo(() => {
        if (!replyingTo) return null;

        const findComment = (items) => {
            for (const item of items) {
                if (item.documentId === replyingTo || item.id === replyingTo) {
                    return item.name || item.user?.username || 'کاربر';
                }
                if (item.replies && item.replies.length > 0) {
                    const found = findComment(item.replies);
                    if (found) return found;
                }
            }
            return null;
        };

        return findComment(comments) || 'کاربر';
    }, [replyingTo, comments]);

    const MIN_CONTENT_LENGTH = 10;
    const MAX_CONTENT_LENGTH = 1000;
    const contentLength = content.trim().length;
    const isContentValid = contentLength >= MIN_CONTENT_LENGTH && contentLength <= MAX_CONTENT_LENGTH;
    const isNameValid = name.trim().length >= 2;
    const isFormValid = isContentValid && rating > 0 && isNameValid;

    const setName = (value) => {
        setNameState(value);
        if (fieldErrors.name) {
            setFieldErrors((prev) => ({ ...prev, name: '' }));
        }
    };

    const setContent = (value) => {
        setContentState(value);
        if (fieldErrors.content) {
            setFieldErrors((prev) => ({ ...prev, content: '' }));
        }
    };

    const handleRatingClick = (value) => {
        setRating(value);
        if (fieldErrors.rating) {
            setFieldErrors((prev) => ({ ...prev, rating: '' }));
        }
    };

    const setReplyName = (value) => {
        setReplyNameState(value);
        if (replyError) setReplyError('');
    };

    const setReplyContent = (value) => {
        setReplyContentState(value);
        if (replyError) setReplyError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!session) {
            setErrorMessage('برای ثبت نظر ابتدا باید وارد حساب کاربری خود شوید');
            setSubmitStatus('error');
            return;
        }

        const nextErrors = { rating: '', name: '', content: '' };
        if (rating <= 0) {
            nextErrors.rating = 'لطفاً امتیاز خود را با انتخاب ستاره مشخص کنید.';
        }
        if (name.trim().length < 2) {
            nextErrors.name = 'لطفاً نام خود را وارد کنید (حداقل ۲ حرف).';
        }
        if (contentLength < MIN_CONTENT_LENGTH) {
            nextErrors.content = `متن دیدگاه باید حداقل ${toPersianDigits(MIN_CONTENT_LENGTH)} کاراکتر باشد.`;
        } else if (contentLength > MAX_CONTENT_LENGTH) {
            nextErrors.content = `متن دیدگاه نمی‌تواند بیشتر از ${toPersianDigits(MAX_CONTENT_LENGTH)} کاراکتر باشد.`;
        }

        if (nextErrors.rating || nextErrors.name || nextErrors.content) {
            setFieldErrors(nextErrors);
            setSubmitStatus('idle');
            setErrorMessage('');
            return;
        }

        setFieldErrors({ rating: '', name: '', content: '' });
        setIsSubmitting(true);
        setSubmitStatus('idle');
        setErrorMessage('');

        try {
            const commentData = {
                name: name.trim(),
                content: content.trim(),
                rating,
                entityType,
                entityId,
            };

            await submitComment(commentData);

            setSubmitStatus('success');
            setContentState('');
            setRating(0);

            if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
            submitTimerRef.current = setTimeout(() => {
                setSubmitStatus('idle');
            }, 6000);
        } catch (error) {
            console.error('Error submitting comment:', error);
            setErrorMessage(error.message || 'خطا در ارسال نظر. لطفاً دوباره تلاش کنید.');
            setSubmitStatus('error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleReply = (commentId) => {
        setReplyError('');
        setReplySuccessTargetId(null);
        setReplyingTo((prev) => {
            if (prev === commentId) return null;
            return commentId;
        });
        const fullName = [session?.user?.firstName, session?.user?.lastName]
            .filter(Boolean)
            .join(' ')
            .trim();
        const fallbackName = fullName || session?.user?.name || session?.user?.username || '';
        setReplyNameState((prev) => prev || name.trim() || fallbackName);
        setReplyContentState('');
    };

    const handleCancelReply = () => {
        setReplyingTo(null);
        setReplyError('');
        setReplyContentState('');
    };

    const handleInlineReplySubmit = async (parentId) => {
        if (!session) {
            setReplyError('برای ارسال پاسخ ابتدا باید وارد حساب کاربری خود شوید.');
            return;
        }

        const trimmedName = replyName.trim();
        const trimmedContent = replyContent.trim();

        if (trimmedName.length < 2) {
            setReplyError('لطفاً نام خود را وارد کنید (حداقل ۲ حرف).');
            return;
        }

        if (trimmedContent.length < MIN_CONTENT_LENGTH) {
            setReplyError(`متن پاسخ باید حداقل ${toPersianDigits(MIN_CONTENT_LENGTH)} کاراکتر باشد.`);
            return;
        }

        if (trimmedContent.length > MAX_CONTENT_LENGTH) {
            setReplyError(`متن پاسخ نمی‌تواند بیشتر از ${toPersianDigits(MAX_CONTENT_LENGTH)} کاراکتر باشد.`);
            return;
        }

        setIsSubmittingReply(true);
        setReplyError('');

        try {
            await submitComment({
                name: trimmedName,
                content: trimmedContent,
                entityType,
                entityId,
                parentId,
            });

            setReplyContentState('');
            setReplyingTo(null);
            setReplySuccessTargetId(parentId);

            if (replySuccessTimerRef.current) clearTimeout(replySuccessTimerRef.current);
            replySuccessTimerRef.current = setTimeout(() => {
                setReplySuccessTargetId(null);
            }, 6000);
        } catch (error) {
            console.error('Error submitting reply:', error);
            setReplyError(error.message || 'خطا در ارسال پاسخ. لطفاً دوباره تلاش کنید.');
        } finally {
            setIsSubmittingReply(false);
        }
    };

    return {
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
        totalCommentsCount,
        ratingStats,
        sortBy,
        setSortBy,
        sortedComments,
        visibleComments,
        hasMoreComments,
        remainingCommentsCount,
        handleShowMore,
        replyingAuthorName,
        replyName,
        setReplyName,
        replyContent,
        setReplyContent,
        isSubmittingReply,
        replyError,
        replySuccessTargetId,
        contentLength,
        isContentValid,
        isFormValid,
        MIN_CONTENT_LENGTH,
        MAX_CONTENT_LENGTH,
        handleRatingClick,
        handleSubmit,
        handleReply,
        handleCancelReply,
        handleInlineReplySubmit,
    };
};
