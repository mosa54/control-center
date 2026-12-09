begin;

set local lock_timeout = '5s';

do $$
begin
    if not exists (
        select 1
        from auth.users
        where email = 'editor@control-center.example'
          and email_confirmed_at is not null
          and raw_app_meta_data @> '{"control_center_report_editor": true}'::jsonb
    ) then
        raise exception 'Confirm and authorize the shared report editor account before changing access';
    end if;
end $$;

alter table public.reports enable row level security;

revoke all privileges on table public.reports from public, anon, authenticated;
grant select on table public.reports to anon, authenticated;
grant insert, update, delete on table public.reports to authenticated;

drop policy if exists "Read current control center reports" on public.reports;
create policy "Read current control center reports"
on public.reports for select to anon, authenticated
using (id in (
    'accident', 'casualty', 'building-register', 'building-plan', 'misc-docs',
    'response-plan', 'field-command', 'resource-support', 'media-responses',
    'media-briefing-examples', 'assembly-roster'
));

drop policy if exists "Control center report editor" on public.reports;
create policy "Control center report editor"
on public.reports for all to authenticated
using (
    (select auth.jwt() -> 'app_metadata') @> '{"control_center_report_editor": true}'::jsonb
    and id in (
        'accident', 'casualty', 'building-register', 'building-plan', 'misc-docs',
        'response-plan', 'field-command', 'resource-support', 'media-responses',
        'media-briefing-examples', 'assembly-roster'
    )
)
with check (
    (select auth.jwt() -> 'app_metadata') @> '{"control_center_report_editor": true}'::jsonb
    and id in (
        'accident', 'casualty', 'building-register', 'building-plan', 'misc-docs',
        'response-plan', 'field-command', 'resource-support', 'media-responses',
        'media-briefing-examples', 'assembly-roster'
    )
);

-- The public bucket still serves report attachments by URL.
drop policy if exists "Enable report file read" on storage.objects;
drop policy if exists "Enable report file insert" on storage.objects;
drop policy if exists "Enable report file update" on storage.objects;
drop policy if exists "Enable report file delete" on storage.objects;
drop policy if exists "Control center report attachments editor" on storage.objects;
create policy "Control center report attachments editor"
on storage.objects for all to authenticated
using (
    bucket_id = 'report-files'
    and (select auth.jwt() -> 'app_metadata') @> '{"control_center_report_editor": true}'::jsonb
)
with check (
    bucket_id = 'report-files'
    and (select auth.jwt() -> 'app_metadata') @> '{"control_center_report_editor": true}'::jsonb
);

commit;
