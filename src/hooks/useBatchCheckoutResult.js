'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as NextAuthReact from 'next-auth/react';
import { getTopUpCheckout } from '@/lib/courseCheckoutApi';
import { getCheckoutBatch, patchCheckoutBatch } from '@/lib/checkoutBatchApi';
import { finalizeCheckoutBatch } from '@/lib/multiOriginCheckoutOrchestrator';
import { buyerFacingText } from '@/lib/buyerFacingText';

const POLL_DELAY_MS = 2000;
const MAX_TOPUP_POLLS = 15;

function useContextSession() {
    return useContext(NextAuthReact.SessionContext) || { data: null, status: 'unauthenticated' };
}

const useSafeSession = (NextAuthReact.SessionContext && !NextAuthReact.useSession?._isMockFunction)
    ? useContextSession
    : NextAuthReact.useSession;

export default function useBatchCheckoutResult({ batchId = '', topUpId = '', urlStatus = '' } = {}) {
    const sessionResult = useSafeSession() || { data: null, status: 'unauthenticated' };
    const { data: session, status: sessionStatus } = sessionResult;
    const jwt = session?.user?.jwt || null;

    const shouldActivate = Boolean(batchId) || (Boolean(topUpId) && urlStatus !== 'failed' && urlStatus !== 'cancel');

    const [state, setState] = useState(() => ({
        isBatchMode: Boolean(batchId),
        phase: batchId ? 'loading' : 'idle',
        batch: null,
        paidGroups: [],
        availableGroups: [],
        unavailableItems: [],
        failedGroup: null,
        remainingGroups: [],
        couponError: null,
        progress: null,
        errorMessage: null,
        isActionBusy: false,
    }));

    const activeBatchRef = useRef(null);
    activeBatchRef.current = state.batch;

    const runOrchestration = useCallback(async (batchData, authJwt, onlyGroupKeys = null) => {
        setState((prev) => ({
            ...prev,
            isBatchMode: true,
            phase: 'processing',
            batch: batchData,
            errorMessage: null,
            progress: {
                index: 0,
                total: (batchData.groups || []).filter((g) => g.status === 'pending' && (!onlyGroupKeys || onlyGroupKeys.includes(g.groupKey))).length,
                group: null,
            },
        }));

        const outcome = await finalizeCheckoutBatch({
            batch: batchData,
            jwt: authJwt,
            onlyGroupKeys,
            onProgress: (info) => {
                setState((prev) => ({ ...prev, progress: info }));
            },
        });

        if (outcome.status === 'completed') {
            setState((prev) => ({
                ...prev,
                phase: 'completed',
                paidGroups: outcome.paidGroups,
                failedGroup: null,
                remainingGroups: [],
                progress: null,
                isActionBusy: false,
            }));
            return;
        }

        setState((prev) => ({
            ...prev,
            phase: 'partial_failure',
            paidGroups: outcome.paidGroups,
            failedGroup: outcome.failedGroup,
            remainingGroups: outcome.remainingGroups,
            errorMessage: outcome.failedGroup?.errorMessage || 'ثبت یکی از مرسوله‌ها با خطا مواجه شد.',
            progress: null,
            isActionBusy: false,
        }));
    }, []);

    useEffect(() => {
        if (!shouldActivate) {
            setState((prev) => ({ ...prev, isBatchMode: false, phase: 'idle' }));
            return;
        }
        if (sessionStatus === 'loading' || !jwt) return;

        const controller = new AbortController();
        let timerId = null;

        const wait = (ms) => new Promise((resolve) => {
            timerId = setTimeout(resolve, ms);
        });

        const execute = async () => {
            try {
                let resolvedBatchId = batchId;

                if (!resolvedBatchId && topUpId) {
                    try {
                        const probed = await getCheckoutBatch(topUpId, { checkAvailability: false, signal: controller.signal });
                        resolvedBatchId = probed?.batchId || '';
                    } catch (err) {
                        if (controller.signal.aborted) return;
                        if (err?.status === 404 || err?.code === 'BATCH_NOT_FOUND') {
                            setState((prev) => ({ ...prev, isBatchMode: false, phase: 'idle' }));
                            return;
                        }
                        throw err;
                    }
                }

                if (!resolvedBatchId) {
                    setState((prev) => ({ ...prev, isBatchMode: false, phase: 'idle' }));
                    return;
                }

                setState((prev) => ({ ...prev, isBatchMode: true, phase: topUpId ? 'confirming_topup' : 'checking_availability' }));

                if (topUpId) {
                    for (let attempt = 0; attempt < MAX_TOPUP_POLLS; attempt += 1) {
                        if (controller.signal.aborted) return;
                        const topUpData = await getTopUpCheckout(topUpId, jwt, controller.signal);
                        if (controller.signal.aborted) return;

                        if (topUpData?.isUnderReview || topUpData?.topUpStatus === 'UnderReview') {
                            setState((prev) => ({
                                ...prev,
                                isBatchMode: true,
                                phase: 'financialReview',
                                errorMessage: 'پرداخت شما در صف بررسی مالی است و پس از تایید، مبلغ در کیف نور شما قرار می‌گیرد.',
                            }));
                            return;
                        }

                        if (['Rejected', 'Unresolved', 'ManuallyRefunded'].includes(topUpData?.topUpStatus)) {
                            setState((prev) => ({
                                ...prev,
                                isBatchMode: true,
                                phase: 'failed',
                                errorMessage: 'پرداخت بانکی تایید نشد؛ هیچ سفارشی ثبت نشده است.',
                            }));
                            return;
                        }

                        if (topUpData?.topUpStatus === 'Confirmed') {
                            break;
                        }

                        if (attempt === MAX_TOPUP_POLLS - 1) {
                            setState((prev) => ({
                                ...prev,
                                isBatchMode: true,
                                phase: 'failed',
                                errorMessage: 'تایید شارژ بانکی بیش از حد معمول زمان برد. وضعیت را از کیف نور پیگیری کنید.',
                            }));
                            return;
                        }

                        await wait(POLL_DELAY_MS);
                    }
                }

                if (controller.signal.aborted) return;
                setState((prev) => ({ ...prev, isBatchMode: true, phase: 'checking_availability' }));

                const batch = await getCheckoutBatch(resolvedBatchId, {
                    checkAvailability: true,
                    signal: controller.signal,
                });
                if (controller.signal.aborted) return;

                if (batch.status === 'completed') {
                    setState((prev) => ({
                        ...prev,
                        isBatchMode: true,
                        phase: 'completed',
                        batch,
                        paidGroups: (batch.groups || []).filter((g) => g.status === 'paid'),
                    }));
                    return;
                }

                if (batch.status === 'cancelled') {
                    setState((prev) => ({
                        ...prev,
                        isBatchMode: true,
                        phase: 'cancelled',
                        batch,
                    }));
                    return;
                }

                if (batch.availability && batch.availability.allAvailable === false) {
                    const availableSet = new Set(batch.availability.availableGroupKeys || []);
                    const availableGroups = (batch.groups || []).filter(
                        (g) => g.status === 'pending' && availableSet.has(g.groupKey),
                    );
                    setState((prev) => ({
                        ...prev,
                        isBatchMode: true,
                        phase: 'needs_decision',
                        batch,
                        availableGroups,
                        unavailableItems: batch.availability.unavailableItems || [],
                        couponError: batch.availability.couponError || null,
                    }));
                    return;
                }

                await runOrchestration(batch, jwt);
            } catch (error) {
                if (controller.signal.aborted) return;
                setState((prev) => ({
                    ...prev,
                    isBatchMode: true,
                    phase: 'failed',
                    errorMessage: buyerFacingText(error?.message, error?.reason) || 'خطا در بررسی وضعیت سفارش‌ها.',
                }));
            }
        };

        execute();

        return () => {
            controller.abort();
            if (timerId) clearTimeout(timerId);
        };
    }, [shouldActivate, batchId, topUpId, jwt, sessionStatus, runOrchestration]);

    const confirmRegisterAvailable = useCallback(async () => {
        const batch = activeBatchRef.current;
        if (!batch || !jwt) return;
        setState((prev) => ({ ...prev, isActionBusy: true, errorMessage: null }));
        try {
            const updatedBatch = await patchCheckoutBatch(batch.batchId, {
                action: 'skip_unavailable',
                unavailableGroupKeys: (batch.groups || [])
                    .filter((g) => g.status === 'pending' && !state.availableGroups.some((ag) => ag.groupKey === g.groupKey))
                    .map((g) => g.groupKey),
            });
            await runOrchestration(updatedBatch, jwt);
        } catch (error) {
            setState((prev) => ({
                ...prev,
                isActionBusy: false,
                phase: 'failed',
                errorMessage: buyerFacingText(error?.message, error?.reason) || 'ثبت مرسوله‌های موجود با خطا مواجه شد.',
            }));
        }
    }, [jwt, runOrchestration, state.availableGroups]);

    const cancelRemainingBatch = useCallback(async () => {
        const batch = activeBatchRef.current;
        if (!batch || !jwt) return;
        setState((prev) => ({ ...prev, isActionBusy: true, errorMessage: null }));
        try {
            const updated = await patchCheckoutBatch(batch.batchId, { action: 'cancel' });
            setState((prev) => ({
                ...prev,
                isActionBusy: false,
                batch: updated,
                phase: 'cancelled',
            }));
        } catch (error) {
            setState((prev) => ({
                ...prev,
                isActionBusy: false,
                errorMessage: buyerFacingText(error?.message, error?.reason) || 'لغو دسته سفارش با خطا مواجه شد.',
            }));
        }
    }, [jwt]);

    const continueRemainingGroups = useCallback(async () => {
        const batch = activeBatchRef.current;
        if (!batch || !jwt) return;
        setState((prev) => ({ ...prev, isActionBusy: true, errorMessage: null }));
        const remainingKeys = state.remainingGroups.map((g) => g.groupKey);
        const freshBatch = await getCheckoutBatch(batch.batchId, { checkAvailability: false }).catch(() => batch);
        await runOrchestration(freshBatch, jwt, remainingKeys);
    }, [jwt, runOrchestration, state.remainingGroups]);

    return {
        ...state,
        confirmRegisterAvailable,
        cancelRemainingBatch,
        continueRemainingGroups,
    };
}
