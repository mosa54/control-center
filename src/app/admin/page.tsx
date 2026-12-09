'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp, SessionMode } from '@/lib/store';
import { parseExcelFile } from '@/lib/excel';
import { deleteUploadedScenario, getUploadedScenarioInfo, saveScenarioDocument } from '@/lib/scenarioDocumentStorage';
import { ScenarioDocument } from '@/lib/scenarioDocumentTypes';
import { resetReports } from '@/lib/resetReports';
import Toast from '@/components/Toast';
import AssemblyRoster from '@/components/AssemblyRoster';
import ReportEditorDialog from '@/components/ReportEditorDialog';

export default function AdminPage() {
    const {
        sessionMode, sessionSummary, excelData, getTotalCount,
        setSessionMode, setSessionSummary, setExcelData, resetAllCheckIns, setScenarioDocument
    } = useApp();
    const router = useRouter();

    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [pin, setPin] = useState('');
    const [pinError, setPinError] = useState(false);

    const [tempMode, setTempMode] = useState<SessionMode>(sessionMode);
    const [tempSummary, setTempSummary] = useState(sessionSummary);
    const [toast, setToast] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isScenarioUploading, setIsScenarioUploading] = useState(false);
    const [uploadedScenario, setUploadedScenario] = useState<Awaited<ReturnType<typeof getUploadedScenarioInfo>>>(null);
    const [reportResetBusy, setReportResetBusy] = useState(false);
    const [showReportResetPassword, setShowReportResetPassword] = useState(false);
    const [scenarioLookupFailed, setScenarioLookupFailed] = useState(false);
    const [scenarioBusy, setScenarioBusy] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const scenarioDisabled = isScenarioUploading || scenarioBusy || isDeleting;
    useEffect(() => {
        if (!isLoggedIn) return;
        let active = true;
        getUploadedScenarioInfo()
            .then(info => { if (active) setUploadedScenario(info); })
            .catch(() => { if (active) setScenarioLookupFailed(true); })
            .finally(() => { if (active) setScenarioBusy(false); });
        return () => { active = false; };
    }, [isLoggedIn]);

    const handleDeleteScenario = async () => {
        if (!uploadedScenario || scenarioDisabled) return;
        if (!window.confirm(`‘${uploadedScenario.filename}’을 삭제할까요? 삭제하면 훈련 화면에서 원문 보기 버튼이 사라집니다.`)) return;
        setIsDeleting(true);
        try {
            const removed = await deleteUploadedScenario(uploadedScenario.filename, uploadedScenario.uploadedAt);
            if (removed) setScenarioDocument(null);
            setUploadedScenario(removed ? null : await getUploadedScenarioInfo());
            setToast(removed ? '업로드한 시나리오를 삭제했습니다.' : '업로드 상태가 변경되어 목록을 갱신했습니다.');
        } catch {
            setToast('삭제 여부를 확인하지 못했습니다. 새로고침해 주세요.');
        } finally {
            setIsDeleting(false);
        }
    };
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const [showRoster, setShowRoster] = useState(false);

    const handleLogin = () => {
        if (pin === '1234') {
            setIsLoggedIn(true);
            setPinError(false);
            sessionStorage.setItem('adminAuth', 'true');
        } else {
            setPinError(true);
        }
    };

    useEffect(() => {
        if (typeof window !== 'undefined' && sessionStorage.getItem('adminAuth') === 'true') {
            setIsLoggedIn(true);
        }
    }, []);

    const handleSave = async () => {
        await setSessionMode(tempMode);
        await setSessionSummary(tempSummary);
        setToast('설정이 저장되었습니다.');
    };

    const handleResetReports = async () => {
        setShowReportResetPassword(false);
        if (!window.confirm('모든 사용자의 보고서 8종과 첨부파일을 삭제할까요? 삭제 후에는 복구할 수 없습니다.')) return;

        setReportResetBusy(true);
        try {
            await resetReports();
            setToast('보고서 초기화를 완료했습니다.');
        } catch (error) {
            console.error('Report reset failed:', error);
            setToast('초기화를 완료하지 못했습니다. 다시 시도해 주세요.');
        } finally {
            setReportResetBusy(false);
        }
    };

    const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        try {
            const buffer = await file.arrayBuffer();
            const data = parseExcelFile(buffer);
            await setExcelData(data);
            setToast(`엑셀 업로드 완료: 직원 ${data.employees.length}명, 임무 ${data.missions.length}개`);
        } catch (error) {
            console.error('Excel upload failed:', error);
            setToast('엑셀 파일을 반영하지 못했습니다.');
        } finally {
            setIsUploading(false);
            e.target.value = '';
        }
    }, [setExcelData]);

    const handleScenarioUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!/\.(pdf|xlsx)$/i.test(file.name)) {
            setToast('PDF 또는 엑셀(.xlsx) 파일만 업로드할 수 있습니다.');
            e.target.value = '';
            return;
        }

        setIsScenarioUploading(true);
        try {
            const formData = new FormData();
            formData.append('file', file);

            const response = await fetch('/api/scenario-document/parse', {
                method: 'POST',
                body: formData,
            });
            const responseText = await response.text();
            let result: { document?: ScenarioDocument; error?: string } | null = null;
            try {
                result = responseText ? JSON.parse(responseText) : null;
            } catch {
                throw new Error(responseText || `서버가 빈 응답을 반환했습니다. HTTP ${response.status}`);
            }

            if (!response.ok || !result?.document) {
                throw new Error(result?.error || `시나리오 추출에 실패했습니다. HTTP ${response.status}`);
            }

            const document = result.document as ScenarioDocument;
            await saveScenarioDocument(document);
            setScenarioDocument(document);
            setScenarioLookupFailed(false);
            setUploadedScenario({ filename: document.sourceFilename, uploadedAt: document.uploadedAt ?? null });
            setToast(`시나리오 업로드 완료: ${document.pages.length}${document.sourceType === 'xlsx' ? '개 상황' : '쪽'}`);
        } catch (error) {
            console.error('Scenario upload error:', error);
            const message = error instanceof Error ? error.message : '시나리오 업로드에 실패했습니다.';
            setToast(`${message} Supabase에 scenario_document 컬럼이 없으면 supabase_schema.sql의 마이그레이션을 먼저 실행하세요.`);
        } finally {
            setIsScenarioUploading(false);
            e.target.value = '';
        }
    }, [setScenarioDocument]);

    if (!isLoggedIn) {
        return (
            <div className="page">
                <div className="header">
                <button onClick={() => router.back()} className="header-back">←</button>
                    <h1 className="header-title">관리자 로그인</h1>
                </div>

                <div className="page-content" style={{ padding: '16px' }}>
                    <div className="card">
                        <div className="form-group">
                            <label className="form-label">관리자 PIN</label>
                            <input
                                type="password"
                                className="form-input"
                                value={pin}
                                onChange={(e) => {
                                    setPin(e.target.value);
                                    setPinError(false);
                                }}
                                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                                placeholder="PIN 입력"
                                maxLength={4}
                            />
                            {pinError && (
                                <p style={{ color: '#D32F2F', fontSize: '14px', marginTop: '8px' }}>
                                    잘못된 PIN입니다.
                                </p>
                            )}
                        </div>
                        <button
                            className="btn btn-primary btn-block"
                            onClick={handleLogin}
                        >
                            로그인
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (showRoster) {
        return <AssemblyRoster onClose={() => setShowRoster(false)} />;
    }

    return (
        <div className="page">
            <div className="header">
                <button onClick={() => router.back()} className="header-back">←</button>
                <h1 className="header-title">관리자 설정</h1>
            </div>

            <div className="page-content" style={{ padding: '16px 16px 96px 16px' }}>
                {/* 엑셀 업로드 섹션 */}
                <div className="card">
                    <div className="card-title">📊 직원·임무 데이터 관리</div>

                    {excelData && (
                        <div style={{
                            marginBottom: '16px',
                            padding: '12px',
                            background: '#E8F5E9',
                            borderRadius: '8px',
                            fontSize: '14px'
                        }}>
                            <div>✓ 직원: {excelData.employees.length}명</div>
                            <div>✓ 임무: {excelData.missions.length}개</div>
                            <div style={{ color: '#757575', marginTop: '4px' }}>
                                업로드: {excelData.uploadedAt.toLocaleString('ko-KR')}
                            </div>
                        </div>
                    )}

                    <label
                        className="btn btn-primary btn-block"
                        style={{
                            cursor: isUploading ? 'wait' : 'pointer',
                            opacity: isUploading ? 0.7 : 1
                        }}
                    >
                        {isUploading ? '업로드 중...' : '엑셀 파일 업로드'}
                        <input
                            type="file"
                            accept=".xlsx,.xls"
                            onChange={handleFileUpload}
                            disabled={isUploading}
                            style={{ display: 'none' }}
                        />
                    </label>

                    <p style={{ marginTop: '12px', fontSize: '13px', color: '#757575' }}>
                        ※ 시트1: 직원별 임무 (순, 소속부서, 직급, 성명, 직위, 통제단편성부, 임무코드, 비고)
                        <br />
                        ※ 시트2: 임무코드 (임무코드, 임무명, 임무내용)
                    </p>
                </div>

                {/* 시나리오 원문 업로드 */}
                <div className="card">
                    <div className="card-title">📄 시나리오 원문 관리</div>
                    <div style={{ padding: '12px', background: '#E8F5E9', borderRadius: '8px', fontSize: '14px', marginBottom: '16px' }}>
                        훈련 시나리오 PDF 또는 엑셀(.xlsx)을 업로드하면 직원들의 원문 보기 화면에 반영됩니다.
                    </div>
                    <label
                        className="btn btn-primary btn-block"
                        style={{
                            cursor: scenarioDisabled ? 'wait' : 'pointer',
                            opacity: scenarioDisabled ? 0.7 : 1,
                            background: '#2E7D32'
                        }}
                    >
                        {isScenarioUploading ? '시나리오 반영 중...' : '시나리오 PDF / 엑셀 업로드'}
                        <input
                            type="file"
                            accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx"
                            onChange={handleScenarioUpload}
                            disabled={scenarioDisabled}
                            style={{ display: 'none' }}
                        />
                    </label>
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: 13 }}>
                            {scenarioBusy ? '원문 확인 중…' : uploadedScenario ? `현재 원문 · ${uploadedScenario.filename}`
                                : scenarioLookupFailed ? '원문 조회 실패 · 새로고침해 주세요.' : '등록된 시나리오가 없습니다.'}
                        </span>
                        <button type="button" className="btn btn-secondary" onClick={handleDeleteScenario}
                            disabled={scenarioDisabled || !uploadedScenario}
                            style={{ color: uploadedScenario ? '#B71C1C' : '#757575', flexShrink: 0 }}>
                            {isDeleting ? '삭제 중…' : '원문 삭제'}
                        </button>
                    </div>
                    <p style={{ marginTop: '12px', fontSize: '13px', color: '#757575' }}>
                        ※ PDF의 6쪽부터 훈련 전 단계, 7쪽부터 1단계로 인식합니다.
                        <br />
                        ※ 엑셀은 주요상황, 시간, 대상자, 내용, 판단·행동 포인트, 근거 열을 읽습니다.
                        <br />
                        ※ 업로드한 문서는 직원들의 원문 보기 화면에 표시됩니다.
                    </p>
                </div>

                {/* 세션 모드 설정 */}
                <div className="card">
                    <div className="card-title">🚨 소집 모드 설정</div>

                    <div style={{
                        marginBottom: '16px',
                        padding: '12px',
                        background: sessionMode === 'emergency' ? '#FFEBEE' : '#E3F2FD',
                        borderRadius: '8px'
                    }}>
                        <span className={`session-badge ${sessionMode}`}>
                            {sessionMode === 'training' ? '훈련' : '실제 비상소집'}
                        </span>
                        <span style={{ fontSize: '14px', color: '#757575', marginLeft: '8px' }}>
                            {sessionSummary || '개요 없음'}
                        </span>
                    </div>

                    <div className="form-group">
                        <label className="form-label">소집 유형</label>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                                className={`btn ${tempMode === 'training' ? 'btn-primary' : 'btn-secondary'}`}
                                style={{
                                    flex: 1,
                                    background: tempMode === 'training' ? '#2196F3' : undefined
                                }}
                                onClick={() => setTempMode('training')}
                            >
                                훈련
                            </button>
                            <button
                                className={`btn ${tempMode === 'emergency' ? 'btn-primary' : 'btn-secondary'}`}
                                style={{
                                    flex: 1,
                                    background: tempMode === 'emergency' ? '#D32F2F' : undefined
                                }}
                                onClick={() => setTempMode('emergency')}
                            >
                                실제 비상소집
                            </button>
                        </div>
                    </div>

                    <div className="form-group">
                        <label className="form-label">개요 (최대 200자)</label>
                        <textarea
                            className="form-input"
                            value={tempSummary}
                            onChange={(e) => setTempSummary(e.target.value.slice(0, 200))}
                            placeholder="예: 2026년 상반기 재난대응 훈련"
                            rows={3}
                            style={{ resize: 'none' }}
                        />
                        <span style={{ fontSize: '12px', color: '#757575' }}>
                            {tempSummary.length}/200
                        </span>
                    </div>

                    <button
                        className="btn btn-primary btn-block"
                        onClick={handleSave}
                    >
                        설정 저장
                    </button>
                </div>

                {/* 상황부여 타임라인 */}
                <div className="card">
                    <div className="card-title">📋 상황부여 타임라인</div>
                    <div style={{ padding: '12px', background: '#F3E5F5', borderRadius: '8px', fontSize: '14px', marginBottom: '16px' }}>
                        훈련 중 시간순 상황 카드를 만들고, 즉시·예약·조건부로 참가자에게 부여합니다.
                    </div>
                    <Link href="/admin/timeline">
                        <button className="btn btn-block" style={{ background: '#7B1FA2', color: 'white' }}>
                            타임라인 관리
                        </button>
                    </Link>
                </div>

                {/* 통제단 소집 응소부 */}
                <div className="card">
                    <div className="card-title">📝 통제단 소집 응소부</div>
                    <div style={{ padding: '12px', background: '#F5F5F5', borderRadius: '8px', fontSize: '14px', marginBottom: '16px' }}>
                        현재까지 응소한 {getTotalCount()}명의 명단을 인쇄용 표 형태로 확인합니다.
                    </div>
                    <button
                        className="btn btn-secondary btn-block"
                        onClick={() => setShowRoster(true)}
                        style={{ border: '1px solid #E0E0E0', background: 'white' }}
                    >
                        응소부 보기 (인쇄)
                    </button>
                </div>

                <div className="card">
                    <div className="card-title">보고서 초기화</div>
                    <p style={{ fontSize: 14, marginBottom: 12 }}>보고서 8종의 저장 내용과 첨부파일을 삭제합니다.</p>
                    <button type="button" className="btn btn-block" style={{ background: '#B71C1C', color: 'white' }}
                        disabled={reportResetBusy} onClick={() => setShowReportResetPassword(true)}>
                        {reportResetBusy ? '초기화 중…' : '보고서 전체 초기화'}
                    </button>
                    {showReportResetPassword && (
                        <ReportEditorDialog
                            onSuccess={() => void handleResetReports()}
                            onCancel={() => setShowReportResetPassword(false)}
                        />
                    )}
                </div>

                {/* 응소 현황 초기화 */}
                <div className="card">
                    <div className="card-title">🔄 응소 현황 초기화</div>

                    <div style={{
                        marginBottom: '16px',
                        padding: '12px',
                        background: '#FFF3E0',
                        borderRadius: '8px',
                        fontSize: '14px'
                    }}>
                        현재 응소 인원: <strong>{getTotalCount()}명</strong>
                    </div>

                    {!showResetConfirm ? (
                        <button
                            className="btn btn-block"
                            style={{
                                background: '#FF5722',
                                color: 'white',
                                opacity: getTotalCount() === 0 ? 0.5 : 1
                            }}
                            disabled={getTotalCount() === 0}
                            onClick={() => setShowResetConfirm(true)}
                        >
                            응소 현황 초기화
                        </button>
                    ) : (
                        <div style={{
                            padding: '16px',
                            background: '#FFEBEE',
                            borderRadius: '8px',
                            textAlign: 'center'
                        }}>
                            <p style={{ marginBottom: '12px', fontWeight: 600, color: '#D32F2F' }}>
                                ⚠️ 모든 응소 데이터가 삭제됩니다.
                            </p>
                            <p style={{ marginBottom: '16px', fontSize: '14px', color: '#757575' }}>
                                모든 사용자가 자동 퇴청 처리됩니다.
                            </p>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                    className="btn btn-secondary"
                                    style={{ flex: 1 }}
                                    onClick={() => setShowResetConfirm(false)}
                                >
                                    취소
                                </button>
                                <button
                                    className="btn"
                                    style={{ flex: 1, background: '#D32F2F', color: 'white' }}
                                    onClick={async () => {
                                        await resetAllCheckIns();
                                        setShowResetConfirm(false);
                                        setToast('응소 현황이 초기화되었습니다.');
                                    }}
                                >
                                    초기화 확인
                                </button>
                            </div>
                        </div>
                    )}

                    <p style={{ marginTop: '12px', fontSize: '13px', color: '#757575' }}>
                        ※ 훈련 또는 비상소집 종료 후 초기화하세요.
                    </p>
                </div>

                {/* 다음 버전 기능 */}
                <details className="card" style={{ cursor: 'pointer' }}>
                    <summary style={{ fontWeight: 600, color: '#757575' }}>
                        다음 버전 기능 (준비 중)
                    </summary>
                    <div style={{ marginTop: '16px', color: '#9E9E9E', fontSize: '14px' }}>
                        <ul style={{ paddingLeft: '20px' }}>
                            <li>통계 및 리포트 출력</li>
                            <li>실시간 동기화 (WebSocket)</li>
                        </ul>
                    </div>
                </details>
            </div>

            {toast && (
                <Toast
                    message={toast}
                    onClose={() => setToast(null)}
                />
            )}
        </div>
    );
}
