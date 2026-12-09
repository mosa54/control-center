'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { authenticateReportEditor, isReportEditorDeviceRegistered, unregisterReportEditorDevice } from '@/lib/reportEditor';

export default function ReportEditorDialog({ onSuccess, onCancel, pin = '1234' }: {
    onSuccess: () => void;
    onCancel: () => void;
    pin?: string;
}) {
    const [registered, setRegistered] = useState<boolean | null>(null);
    const [input, setInput] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let active = true;
        void isReportEditorDeviceRegistered().then(result => {
            if (active) setRegistered(result);
        }).catch(() => {
            if (!active) return;
            setRegistered(false);
            setError('기기 등록 상태를 확인하지 못했습니다.');
        });
        return () => { active = false; };
    }, []);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!input || busy || registered === null) return;

        if (registered && input !== pin) {
            setError('기존 4자리 PIN을 확인해 주세요.');
            return;
        }

        setBusy(true);
        try {
            if (!registered) {
                await authenticateReportEditor(input);
            } else if (!await isReportEditorDeviceRegistered()) {
                setRegistered(false);
                setInput('');
                setError('기기 인증이 만료되었습니다. 편집 비밀번호로 다시 등록해 주세요.');
                return;
            }
            onSuccess();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '편집 권한을 확인하지 못했습니다.');
        } finally {
            setBusy(false);
        }
    };

    const unregister = async () => {
        setBusy(true);
        try {
            await unregisterReportEditorDevice();
            setRegistered(false);
            setInput('');
            setError('');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '기기 등록을 해제하지 못했습니다.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="pin-overlay">
            <form className="pin-modal" role="dialog" aria-modal="true" aria-label="보고서 편집 권한" onSubmit={submit}>
                <h3>보고서 편집 권한</h3>
                {registered === null ? <p role="status">기기 등록 상태를 확인하는 중…</p> : (
                    <>
                        <label htmlFor="report-editor-password">{registered ? '기존 4자리 PIN' : '기기 등록용 편집 비밀번호'}</label>
                        <input
                            id="report-editor-password"
                            type="password"
                            inputMode={registered ? 'numeric' : undefined}
                            autoComplete={registered ? 'off' : 'current-password'}
                            maxLength={registered ? 4 : undefined}
                            value={input}
                            onChange={(event) => { setInput(event.target.value); setError(''); }}
                            disabled={busy}
                            autoFocus
                        />
                    </>
                )}
                {error && <p role="alert" style={{ color: '#D32F2F', fontSize: '14px' }}>{error}</p>}
                <div className="pin-modal-actions">
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={onCancel}>취소</button>
                    <button className="btn btn-primary" type="submit" disabled={busy || !input}>{busy ? '확인 중…' : '확인'}</button>
                </div>
                {registered && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void unregister()}>이 기기 등록 해제</button>}
            </form>
        </div>
    );
}
