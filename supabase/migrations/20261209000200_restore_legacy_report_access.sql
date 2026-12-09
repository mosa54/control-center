begin;

set local lock_timeout = '5s';

-- The legacy client sends report changes through the public Data API.
alter table public.reports enable row level security;
grant select, insert, update, delete on table public.reports to anon, authenticated;
drop policy if exists "Read current control center reports" on public.reports;
drop policy if exists "Control center report editor" on public.reports;
drop policy if exists "Legacy control center report access" on public.reports;
create policy "Legacy control center report access"
on public.reports for all to anon, authenticated
using (id in (
    'accident', 'casualty', 'building-register', 'building-plan', 'misc-docs',
    'response-plan', 'field-command', 'resource-support', 'media-responses',
    'media-briefing-examples', 'assembly-roster'
));

drop policy if exists "Enable report file read" on storage.objects;
drop policy if exists "Enable report file insert" on storage.objects;
drop policy if exists "Enable report file update" on storage.objects;
drop policy if exists "Enable report file delete" on storage.objects;
drop policy if exists "Control center report attachments editor" on storage.objects;
drop policy if exists "Legacy control center report attachments" on storage.objects;
create policy "Legacy control center report attachments"
on storage.objects for all to anon, authenticated
using (
    bucket_id = 'report-files'
    and split_part(name, '/', 1) in (
        'accident', 'casualty', 'building-register', 'building-plan', 'misc-docs',
        'response-plan', 'field-command', 'resource-support'
    )
);

commit;
