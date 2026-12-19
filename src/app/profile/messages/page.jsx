'use client';

import { useEffect, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import MessagesList from '@/modules/profile/MessagesList';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import { useUserMessagesStore } from '@/store/useUserMessagesStore';
import styles from './messages.module.scss';

function MessagesContent() {
    const { data: session } = useSession();
    const searchParams = useSearchParams();
    const openParam = searchParams.get('open');
    const autoOpenMentor = openParam === 'mentor' || searchParams.get('mentor') === 'true';
    const autoOpenId = (!autoOpenMentor && openParam) ? openParam : null;

    const messages = useUserMessagesStore((state) =>
        session?.user?.id != null && state.userId === String(session.user.id) ? state.messages : []
    );
    const isLoading = useUserMessagesStore((state) => state.isLoading);
    const error = useUserMessagesStore((state) => state.error);
    const setMessagesUser = useUserMessagesStore((state) => state.setMessagesUser);
    const fetchMessages = useUserMessagesStore((state) => state.fetchMessages);
    const updateMessageInStore = useUserMessagesStore((state) => state.updateMessageInStore);

    useEffect(() => {
        const currentUserId = session?.user?.id ?? null;
        setMessagesUser(currentUserId);
        if (!session?.user?.jwt || !currentUserId) return;
        fetchMessages(session.user.jwt, currentUserId);
    }, [session?.user?.jwt, session?.user?.id, setMessagesUser, fetchMessages]);

    const handleUpdateMessage = (docId, updatedFields) => {
        updateMessageInStore(docId, updatedFields);
    };

    return (
        <div className={styles.messagesPage} dir="rtl">
            <div className={styles.messagesPage__header}>
                <h1 className={styles.messagesPage__title}>پیام‌های من</h1>
                <p className={styles.messagesPage__subtitle}>
                    لیست پیام‌هایی که از طریق فرم تماس یا ارتباط با استاد ارسال کرده‌اید
                </p>
            </div>

            {isLoading && (
                <div className={styles.messagesPage__loader}>
                    <div className={styles.messagesPage__spinner} />
                    <span>در حال بارگذاری...</span>
                </div>
            )}

            {!isLoading && error && (
                <StatusMessage
                    variant="error"
                    size="sm"
                    title={error}
                />
            )}

            {!isLoading && !error && messages.length === 0 && (
                <EmptyState
                    icon="messages"
                    title="پیامی وجود ندارد"
                    description="هنوز هیچ پیامی ارسال نکرده‌اید"
                    actionLabel="ارسال پیام"
                    actionHref="/contact"
                />
            )}

            {!isLoading && !error && messages.length > 0 && (
                <MessagesList
                    messages={messages}
                    onUpdateMessage={handleUpdateMessage}
                    autoOpenMentor={autoOpenMentor}
                    autoOpenId={autoOpenId}
                />
            )}
        </div>
    );
}

export default function MessagesPage() {
    return (
        <Suspense
            fallback={
                <div className={styles.messagesPage} dir="rtl">
                    <div className={styles.messagesPage__loader}>
                        <div className={styles.messagesPage__spinner} />
                        <span>در حال بارگذاری...</span>
                    </div>
                </div>
            }
        >
            <MessagesContent />
        </Suspense>
    );
}
