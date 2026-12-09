import { createClient } from '@supabase/supabase-js';

export const REPORT_EDITOR_EMAIL = 'editor@control-center.example';

export const reportEditor = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
        auth: {
            storageKey: 'control-center-report-editor',
            persistSession: true,
            detectSessionInUrl: false,
        },
    },
);

export async function isReportEditorDeviceRegistered() {
    const { data, error } = await reportEditor.auth.getUser();
    return !error && data.user?.app_metadata.control_center_report_editor === true;
}

export async function unregisterReportEditorDevice() {
    const { error } = await reportEditor.auth.signOut({ scope: 'local' });
    if (error) throw new Error('이 기기의 등록을 해제하지 못했습니다. 다시 시도해 주세요.');
}

export async function authenticateReportEditor(password: string) {
    const { data, error } = await reportEditor.auth.signInWithPassword({
        email: REPORT_EDITOR_EMAIL,
        password,
    });

    if (error) {
        throw new Error(error.status === 429
            ? '시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.'
            : '편집 비밀번호를 확인해 주세요.');
    }

    if (data.user?.app_metadata.control_center_report_editor !== true) {
        await reportEditor.auth.signOut({ scope: 'local' });
        throw new Error('보고서 편집 권한이 설정되어 있지 않습니다.');
    }
}
