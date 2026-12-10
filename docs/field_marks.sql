-- Applied to the SPECTRA Supabase project on 10 Dec 2026 as migration "field_marks".
-- Copy this into spectra-frontend/supabase/migrations so the repository matches the database.
create table public.field_marks (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete cascade,
  kind text not null check (kind in ('takeoff', 'hazard', 'nofly', 'access', 'other')),
  label text not null default '' check (length(label) <= 120),
  lat double precision not null check (lat >= -90 and lat <= 90),
  lon double precision not null check (lon >= -180 and lon <= 180),
  device text check (device is null or length(device) <= 120),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index field_marks_place on public.field_marks (project_id, building_id);
create index field_marks_building on public.field_marks (building_id);
create index field_marks_created_by on public.field_marks (created_by);

create trigger field_marks_check before insert or update on public.field_marks
  for each row execute function private.field_row_check();

alter table public.field_marks enable row level security;
create policy field_marks_read on public.field_marks for select to authenticated using (private.can_read_project(project_id));
create policy field_marks_add on public.field_marks for insert to authenticated
  with check (private.can_write_project(project_id) and created_by = (select auth.uid()));
create policy field_marks_remove on public.field_marks for delete to authenticated using (created_by = (select auth.uid()));

revoke all on public.field_marks from anon, authenticated;
grant select, insert, delete on public.field_marks to authenticated;
