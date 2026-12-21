-- aPrueba v0.2: database for accounts, Pruebas, answers and ratings (Supabase / Postgres).
-- Source: Aprueba – Data Structure, section 10 (draft of 29 Oct 2026) and decisions of 30 Oct 2026:
--   testers sign up themselves (adult confirms on sign-up); nicknames unique ignoring case and accents;
--   backstage = Supabase dashboard + Excel export, through the views in schema "backstage".
-- Questions are NOT stored here: they live in questions.json and are referred to by ID (e.g. CIE5-T05-S01-010).
-- Run once in the Supabase SQL Editor. Safe to re-run: it only creates what is missing.

create extension if not exists unaccent with schema extensions;

-- ---------- students: one row per account ----------
create table if not exists public.students (
  id               uuid primary key references auth.users (id) on delete cascade,
  nickname         text check (nickname is null or char_length(btrim(nickname)) between 2 and 20),
  nickname_key     text,              -- lower case, no accents: used for uniqueness
  leaderboard      boolean not null default false,   -- opted in to the leaderboard
  adult_confirmed  boolean not null default false,   -- the adult ticked the box on sign-up
  grado            text not null default '5to' check (grado in ('4to', '5to', '6to')),   -- current grade, the student switches it freely (grados_4to_6to, 18 Nov 2026)
  activa           boolean not null default true,    -- false after «Desactivar mi cuenta»; signing in again sets it back (tarea6_activa_top20, 21 Dec 2026)
  created_at       timestamptz not null default now()
);
create unique index if not exists students_nickname_key on public.students (nickname_key);

create or replace function public.set_nickname_key() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.nickname := nullif(btrim(new.nickname), '');
  new.nickname_key := case when new.nickname is null then null
                           else lower(extensions.unaccent(new.nickname)) end;
  return new;
end $$;
drop trigger if exists students_nickname_key on public.students;
create trigger students_nickname_key before insert or update of nickname on public.students
  for each row execute function public.set_nickname_key();

-- A student row is created automatically when an account signs up.
-- tarea6_activa_top20 (21 Dec 2026): the parent's optional leaderboard tick box comes in the metadata too (missing = false).
create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.students (id, adult_confirmed, leaderboard)
  values (new.id,
          coalesce((new.raw_user_meta_data ->> 'adult_confirmed')::boolean, false),
          coalesce((new.raw_user_meta_data ->> 'leaderboard')::boolean, false))
  on conflict (id) do nothing;
  return new;
end $$;
-- Trigger functions run on their own; nobody needs to call them through the API.
revoke execute on function public.on_new_user() from public, anon, authenticated;
revoke execute on function public.set_nickname_key() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.on_new_user();

-- ---------- pruebas: one row per finished Prueba (an abandoned Prueba is not saved) ----------
create table if not exists public.pruebas (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null default auth.uid() references public.students (id) on delete cascade,
  tipo          text not null check (tipo in ('grado', 'materia', 'tema')),
  materia       text check (materia in ('CIE', 'LEN', 'MAT', 'SOC')),   -- empty for a whole-grade Prueba
  tema          text check (tema ~ '^T[0-9]{2}$'),                     -- empty unless a Tema Prueba
  started_at    timestamptz not null,
  finished_at   timestamptz not null,
  duracion_seg  integer not null check (duracion_seg >= 0),
  n_preguntas   smallint not null check (n_preguntas between 1 and 30),
  n_correctas   smallint not null check (n_correctas between 0 and n_preguntas),
  puntos        integer not null check (puntos >= 0),                  -- as awarded at the time (correct answers × points)
  bono_racha    integer not null default 0 check (bono_racha >= 0),    -- racha bonus earned by this Prueba (bonos_racha_aciertos, 17 Nov 2026)
  grado         text not null default '5to' check (grado in ('4to', '5to', '6to')),   -- grade of the Prueba (grados_4to_6to, 18 Nov 2026)
  sin_puntos    boolean not null default false,  -- saved without points or bonuses: implausible (puntos_en_base, 17 Dec 2026)
  created_at    timestamptz not null default now()
);
create index if not exists pruebas_student on public.pruebas (student_id, grado, finished_at);

-- ---------- answers: one row per question answered ----------
create table if not exists public.answers (
  id           bigint generated always as identity primary key,
  prueba_id    uuid not null references public.pruebas (id) on delete cascade,
  student_id   uuid not null default auth.uid() references public.students (id) on delete cascade,
  question_id  text not null check (question_id ~ '^[A-Z]{3}[0-9]-T[0-9]{2}-S[0-9]{2}-[0-9]{3}$'),
  posicion     smallint not null check (posicion between 1 and 30),
  opcion       text not null check (opcion in ('K', 'D1', 'D2', 'D3')),  -- K = the correct answer
  correcta     boolean not null,
  tiempo_ms    integer not null check (tiempo_ms >= 0),
  answered_at  timestamptz not null,
  bono         integer not null default 0 check (bono >= 0),           -- aciertos seguidos bonus of this answer (17 Nov 2026)
  check (correcta = (opcion = 'K'))
);
create index if not exists answers_student on public.answers (student_id);
create index if not exists answers_question on public.answers (question_id);
create index if not exists answers_prueba on public.answers (prueba_id);

-- ---------- ratings: one thumb per student and question; removing a rating deletes the row ----------
create table if not exists public.ratings (
  student_id   uuid not null default auth.uid() references public.students (id) on delete cascade,
  question_id  text not null check (question_id ~ '^[A-Z]{3}[0-9]-T[0-9]{2}-S[0-9]{2}-[0-9]{3}$'),
  valor        smallint not null check (valor in (-1, 1)),
  updated_at   timestamptz not null default now(),
  primary key (student_id, question_id)
);

-- ---------- Saving a Prueba: the Prueba and its answers in one step (all or nothing) ----------
-- p = {id, grado (4to, 5to or 6to; 5to when missing; 18 Nov 2026), tipo, materia, tema, started_at, finished_at, duracion_seg, n_preguntas, n_correctas, puntos,
--      ajustes: {bonoRacha, aciertosSeguidosDesde, bonoAciertoSeguido, zonaHoraria},   (17 Nov 2026; optional)
--      answers: [{question_id, posicion, opcion, correcta, tiempo_ms, answered_at}, ...]}
-- Bonuses (migration bonos_racha_aciertos, 17 Nov 2026) are worked out here and saved as awarded: from the
-- aciertosSeguidosDesde-th correct answer in a row, each correct answer earns bonoAciertoSeguido (answers.bono); the first
-- Prueba of a day (Venezuela time) that brings the racha to a multiple of 5 days earns bonoRacha (pruebas.bono_racha).
-- Racha: a day with a Prueba counts; a Saturday or Sunday without one is skipped; a weekday without one stops it.
-- Without ajustes (an app before the bonuses) every bonus is 0.
-- The app gives each Prueba its id, so a retry after a dropped connection is ignored (no duplicates).
-- grados_4to_6to (18 Nov 2026): the Prueba's grade is saved; answers of another grade are refused; the racha counts
-- Pruebas of every grade, and a racha bonus belongs to the grade of the Prueba that earned it.
-- fix_bono_racha (14 Dec 2026): the racha bonus is worked out before the insert and saved in it. Before, a second step
-- (update) wrote it, which students may not do, so every Prueba that earned the bonus failed and was not saved.
-- puntos_en_base (17 Dec 2026): save_prueba is the only way to write a Prueba (security definer; students have no
-- insert right on pruebas or answers). The database counts the correct answers and works out the points
-- (ajustes.puntosPorCorrecta, puntosPorIncorrecta; the page's n_correctas and puntos are ignored). A Prueba under 2 s a
-- question, or the 21st or later within one hour, is saved with sin_puntos = true: no points, no bonuses. A finished_at
-- more than 10 minutes ahead is set to now() + 10 minutes.
create or replace function public.save_prueba(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  me uuid := auth.uid();
  pid uuid;
  wanted uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid());
  g text := coalesce(p ->> 'grado', '5to');
  aj jsonb := coalesce(p -> 'ajustes', '{}'::jsonb);
  b_racha int := least(greatest(coalesce((aj ->> 'bonoRacha')::int, 0), 0), 500);
  desde int := least(greatest(coalesce((aj ->> 'aciertosSeguidosDesde')::int, 7), 2), 30);
  b_acierto int := least(greatest(coalesce((aj ->> 'bonoAciertoSeguido')::int, 0), 0), 100);
  ppc int := least(greatest(coalesce((aj ->> 'puntosPorCorrecta')::int, 10), 0), 50);
  ppi int := least(greatest(coalesce((aj ->> 'puntosPorIncorrecta')::int, 0), 0), 50);
  zona text := coalesce(aj ->> 'zonaHoraria', 'America/Caracas');
  nq int := (p ->> 'n_preguntas')::int;
  nc int;
  fin timestamptz := least((p ->> 'finished_at')::timestamptz, now() + interval '10 minutes');
  ini timestamptz;
  dur int := greatest(coalesce((p ->> 'duracion_seg')::int, 0), 0);
  sin boolean := false;
  pts int;
  bono int := 0;
  dia date;
  d date;
  dias date[];
  n int := 0;
begin
  if me is null then raise exception 'not signed in'; end if;
  if g not in ('4to', '5to', '6to') then raise exception 'unknown grado'; end if;
  if nq is null or nq < 1 or nq > 50 then raise exception 'bad n_preguntas'; end if;
  if fin is null then raise exception 'finished_at missing'; end if;
  if jsonb_array_length(p -> 'answers') <> nq then
    raise exception 'answers do not match n_preguntas';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'answers') a
             where substr(a ->> 'question_id', 4, 1) <> left(g, 1)) then
    raise exception 'answers of another grade';
  end if;
  if exists (select 1 from public.pruebas q where q.id = wanted) then
    return wanted;   -- already saved: nothing changes
  end if;

  ini := least(coalesce((p ->> 'started_at')::timestamptz, fin), fin);
  select count(*) filter (where (a ->> 'correcta')::boolean) into nc
  from jsonb_array_elements(p -> 'answers') a;

  -- Implausible: too fast to read, or too many in one hour. Saved, but no points and no bonuses.
  if dur < 2 * nq then sin := true; end if;
  if (select count(*) from public.pruebas q
      where q.student_id = me and q.finished_at > fin - interval '1 hour' and q.finished_at <= fin) >= 20 then
    sin := true;
  end if;
  pts := case when sin then 0 else nc * ppc + (nq - nc) * ppi end;

  -- Racha bonus: first Prueba of the day, and the racha (weekends do not break it) is a multiple of 5.
  if b_racha > 0 and not sin then
    dia := (fin at time zone zona)::date;
    if not exists (select 1 from public.pruebas q
                   where q.student_id = me
                     and (q.finished_at at time zone zona)::date = dia) then
      select array_agg(distinct (q.finished_at at time zone zona)::date) into dias
      from public.pruebas q
      where q.student_id = me and (q.finished_at at time zone zona)::date < dia;
      dias := coalesce(dias, '{}'::date[]) || dia;
      d := dia;
      loop
        if d = any(dias) then n := n + 1;
        elsif extract(isodow from d) in (6, 7) then null;
        else exit;
        end if;
        d := d - 1;
        exit when d < dia - 3660;
      end loop;
      if n > 0 and n % 5 = 0 then bono := b_racha; end if;
    end if;
  end if;

  insert into public.pruebas (id, student_id, grado, tipo, materia, tema, started_at, finished_at,
                              duracion_seg, n_preguntas, n_correctas, puntos, bono_racha, sin_puntos)
  values (wanted, me, g, p ->> 'tipo', p ->> 'materia', p ->> 'tema', ini, fin,
          dur, nq, nc, pts, bono, sin)
  on conflict (id) do nothing
  returning id into pid;
  if pid is null then return wanted; end if;   -- saved meanwhile: nothing changes

  insert into public.answers (prueba_id, student_id, question_id, posicion, opcion, correcta,
                              tiempo_ms, answered_at, bono)
  select pid, me, x.qid, x.pos, x.opc, x.cor, x.t, x.at,
         case when not sin and x.cor and b_acierto > 0 and x.pos - x.last_wrong >= desde then b_acierto else 0 end
  from (
    select a ->> 'question_id' as qid, (a ->> 'posicion')::int as pos, a ->> 'opcion' as opc,
           coalesce((a ->> 'correcta')::boolean, false) as cor, (a ->> 'tiempo_ms')::int as t,
           (a ->> 'answered_at')::timestamptz as at,
           max(case when coalesce((a ->> 'correcta')::boolean, false) then 0 else (a ->> 'posicion')::int end)
             over (order by (a ->> 'posicion')::int rows unbounded preceding) as last_wrong
    from jsonb_array_elements(p -> 'answers') a
  ) x;

  return pid;
end $function$;
revoke all on function public.save_prueba(jsonb) from public, anon;
grant execute on function public.save_prueba(jsonb) to authenticated;

-- ---------- Access rules: each student sees and writes only their own rows ----------
alter table public.students enable row level security;
alter table public.pruebas  enable row level security;
alter table public.answers  enable row level security;
alter table public.ratings  enable row level security;

drop policy if exists "own row: read"   on public.students;
drop policy if exists "own row: update" on public.students;
create policy "own row: read"   on public.students for select to authenticated using (id = (select auth.uid()));
create policy "own row: update" on public.students for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- adult_confirmed is set only at sign-up; the app cannot change it.
revoke update on public.students from anon, authenticated;
grant update (nickname, leaderboard, grado, activa) on public.students to authenticated;

drop policy if exists "own pruebas: read" on public.pruebas;
drop policy if exists "own pruebas: add"  on public.pruebas;
create policy "own pruebas: read" on public.pruebas for select to authenticated using (student_id = (select auth.uid()));

drop policy if exists "own answers: read" on public.answers;
drop policy if exists "own answers: add"  on public.answers;
create policy "own answers: read" on public.answers for select to authenticated using (student_id = (select auth.uid()));

drop policy if exists "own ratings" on public.ratings;
create policy "own ratings" on public.ratings for all to authenticated
  using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));

-- Saved Pruebas and answers are a record of what happened: no edits or deletes from the app.
revoke update, delete on public.pruebas, public.answers from anon, authenticated;
-- puntos_en_base (17 Dec 2026): no direct inserts either; save_prueba is the only way in.
revoke insert on public.pruebas, public.answers from anon, authenticated;
revoke all on public.students, public.pruebas, public.answers, public.ratings from anon;

-- ---------- Backstage views (author only) ----------
-- Schema "backstage" is not exposed to the app: only the Supabase dashboard can read it.
-- Days are counted in Venezuela time.
create schema if not exists backstage;
revoke all on schema backstage from public, anon, authenticated;

create or replace view backstage.por_tester as
select s.nickname,
       u.email,
       s.adult_confirmed,
       s.leaderboard,
       s.created_at::date                                              as alta,
       count(distinct p.id)                                            as pruebas,
       count(distinct (p.finished_at at time zone 'America/Caracas')::date) as dias_jugados,
       min((p.finished_at at time zone 'America/Caracas')::date)       as primer_dia,
       max((p.finished_at at time zone 'America/Caracas')::date)       as ultimo_dia,
       round(avg(a.correcta::int) filter (where a.question_id like 'CIE%') * 100) as pct_ciencias,
       round(avg(a.correcta::int) filter (where a.question_id like 'LEN%') * 100) as pct_lengua,
       round(avg(a.correcta::int) filter (where a.question_id like 'MAT%') * 100) as pct_matematicas,
       round(avg(a.correcta::int) filter (where a.question_id like 'SOC%') * 100) as pct_sociales,
       -- added 3 November 2026 (at the end, so the view can be replaced in place)
       (u.last_sign_in_at at time zone 'America/Caracas')::timestamp(0) as ultimo_login,
       (max(p.finished_at) at time zone 'America/Caracas')::timestamp(0) as ultima_prueba,
       (now() at time zone 'America/Caracas')::date
         - max((p.finished_at at time zone 'America/Caracas')::date)   as dias_sin_jugar,
       count(distinct p.id) filter (where p.finished_at > now() - interval '7 days') as pruebas_7_dias,
       round(avg(a.correcta::int) * 100)                               as pct_total,
       (select count(*) from public.ratings r where r.student_id = s.id) as pulgares_dados
from public.students s
join auth.users u on u.id = s.id
left join public.pruebas p on p.student_id = s.id
left join public.answers a on a.prueba_id = p.id
group by s.id, u.email, u.last_sign_in_at;

create or replace view backstage.por_pregunta as
with r as (
  select question_id,
         count(*) filter (where valor = 1)  as votos_arriba,
         count(*) filter (where valor = -1) as votos_abajo
  from public.ratings group by question_id),
a as (
  select question_id,
         count(*)                                  as veces,
         round(avg(correcta::int) * 100)           as pct_correcta,
         count(*) filter (where opcion = 'K')      as opcion_k,
         count(*) filter (where opcion = 'D1')     as opcion_d1,
         count(*) filter (where opcion = 'D2')     as opcion_d2,
         count(*) filter (where opcion = 'D3')     as opcion_d3,
         round(avg(tiempo_ms) / 1000.0, 1)         as tiempo_medio_seg
  from public.answers group by question_id)
select coalesce(a.question_id, r.question_id) as question_id,
       coalesce(a.veces, 0) as veces, a.pct_correcta,
       coalesce(a.opcion_k, 0) as opcion_k, coalesce(a.opcion_d1, 0) as opcion_d1,
       coalesce(a.opcion_d2, 0) as opcion_d2, coalesce(a.opcion_d3, 0) as opcion_d3,
       a.tiempo_medio_seg,
       coalesce(r.votos_arriba, 0) as votos_arriba, coalesce(r.votos_abajo, 0) as votos_abajo
from a full join r on r.question_id = a.question_id;

create or replace view backstage.resumen as
select count(*)                                   as testers,
       count(*) filter (where pruebas > 0)        as testers_con_pruebas,
       coalesce(sum(pruebas), 0)                  as pruebas,
       round(avg(pruebas) filter (where pruebas > 0), 1)      as pruebas_por_tester,
       round(avg(dias_jugados) filter (where pruebas > 0), 1) as dias_por_tester
from backstage.por_tester;

-- One row per question with at least one thumb, thumbs down first (added 3 November 2026).
-- Stems are not in the database; look them up in the master workbook by question_id.
create or replace view backstage.votos as
select question_id,
       left(question_id, 3)                     as materia,
       split_part(question_id, '-', 2)          as tema,
       split_part(question_id, '-', 3)          as subtema,
       count(*) filter (where valor = 1)        as votos_arriba,
       count(*) filter (where valor = -1)       as votos_abajo,
       (max(updated_at) at time zone 'America/Caracas')::date as ultimo_voto
from public.ratings
group by question_id
order by votos_abajo desc, votos_arriba desc, question_id;
-- ---------- Tabla de posiciones (leaderboard, v0.2 step 5, defined 4 November 2026) ----------
-- Score = points: every correct answer, repeats included. Only students who opted in appear.
-- Returns ONLY rank, nickname, points and whether the row is the caller's; never the email or anything else,
-- and nothing about students who did not opt in.
--   periodo: 'semana' (this week), 'mes' (this month) or 'siempre' (all time)
--   materia: null for the whole grade, or 'CIE', 'LEN', 'MAT', 'SOC'. Per-Materia points are counted from the
--            answers (correct answers of that Materia × points per correct answer), because a whole-grade
--            Prueba mixes Materias; whole-grade points use the points saved on each Prueba.
--   top_n, inicio_semana, zona, pts_correcta: from the app's settings (tablaTop, inicioSemana, zonaHoraria,
--            puntosPorCorrecta). Weeks and months are worked out in that time zone.
-- Rows: the top_n students with points in the period (ties share a rank: 1, 1, 3), plus the caller's own row
-- if the caller opted in and is not among them (rank null when the caller has no points in the period).
-- 17 Nov 2026 (bonos_racha_aciertos): top_n null = everyone (tablaTop «Todos», the Tabla redesign); the score adds the
-- bonuses: whole grade = Prueba points + racha bonuses + aciertos seguidos bonuses; one Materia = its correct answers ×
-- points + its aciertos seguidos bonuses (the racha bonus belongs to the grade only).
-- 18 Nov 2026 (grados_4to_6to): one board per grade, p_grado (last; 5to by default); every sum counts that grade's Pruebas.
-- 21 Dec 2026 (tarea6_activa_top20): at most 20 rows (p_top_n null or larger = 20) plus the caller's own; inactive accounts left out.
create or replace function public.tabla_posiciones(p_periodo text, p_materia text default null::text,
  p_top_n integer default 20, p_inicio_semana text default 'lunes'::text,
  p_zona text default 'America/Caracas'::text, p_pts_correcta integer default 10,
  p_grado text default '5to'::text)
returns table(rango integer, apodo text, puntos integer, soy_yo boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  loc timestamp;
  desde timestamptz;
  topn int;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_periodo not in ('semana', 'mes', 'siempre') then raise exception 'periodo must be semana, mes or siempre'; end if;
  if p_materia is not null and p_materia not in ('CIE', 'LEN', 'MAT', 'SOC') then raise exception 'unknown materia'; end if;
  if p_inicio_semana not in ('lunes', 'domingo') then raise exception 'inicio_semana must be lunes or domingo'; end if;
  if p_grado not in ('4to', '5to', '6to') then raise exception 'grado must be 4to, 5to or 6to'; end if;
  topn := least(greatest(coalesce(p_top_n, 20), 1), 20);   -- tarea6: at most 20 rows (plus the caller's own)
  p_pts_correcta := least(greatest(coalesce(p_pts_correcta, 10), 0), 100);
  loc := now() at time zone p_zona;
  desde := case p_periodo
    when 'semana' then (case p_inicio_semana
                          when 'lunes' then date_trunc('week', loc)
                          else date_trunc('week', loc + interval '1 day') - interval '1 day' end) at time zone p_zona
    when 'mes' then date_trunc('month', loc) at time zone p_zona
    else '-infinity'::timestamptz end;
  return query
  with pts as (
    select s.id, s.nickname,
           coalesce(case when p_materia is null
             then (select sum(p.puntos + p.bono_racha) from public.pruebas p
                   where p.student_id = s.id and p.grado = p_grado and p.finished_at >= desde)
                  + coalesce((select sum(a.bono) from public.answers a
                   join public.pruebas p on p.id = a.prueba_id
                   where a.student_id = s.id and p.grado = p_grado and p.finished_at >= desde), 0)
             else (select count(*) filter (where a.correcta) * p_pts_correcta + coalesce(sum(a.bono), 0)
                   from public.answers a
                   join public.pruebas p on p.id = a.prueba_id
                   where a.student_id = s.id and p.grado = p_grado and p.finished_at >= desde
                     and not p.sin_puntos and left(a.question_id, 3) = p_materia) end, 0)::int as total
    from public.students s
    where s.leaderboard and s.activa and s.nickname is not null),
  ranked as (
    select (rank() over (order by total desc))::int as r,
           row_number() over (order by total desc, lower(nickname)) as rn,
           nickname, total, id
    from pts where total > 0)
  select x.r, x.nickname, x.total, x.id = me from ranked x where x.rn <= topn
  union all
  select y.r, y.nickname, y.total, true from (
    select k.r, k.nickname, k.total, k.rn from ranked k where k.id = me
    union all
    select null, p.nickname, 0, null from pts p where p.id = me and p.total = 0) y
  where y.rn is null or y.rn > topn
  order by 1 nulls last, 2;
end $$;
revoke all on function public.tabla_posiciones(text, text, int, text, text, int, text) from public, anon;
grant execute on function public.tabla_posiciones(text, text, int, text, text, int, text) to authenticated;

-- ---------- Thumbs archive (migration ratings_archivo, applied 3 December 2026) ----------
-- Thumbs reset by a thumbs review. RLS on and no policies: author and dashboard only.
create table if not exists public.ratings_archivo (
  id bigint generated always as identity primary key,
  student_id uuid not null,
  question_id text not null,
  valor smallint not null,
  updated_at timestamptz,
  archivado_el timestamptz not null default now(),
  revision text not null
);
comment on table public.ratings_archivo is 'Thumbs archived by the thumbs review when a question is fixed or kept; the live count in ratings starts again at zero. Author and dashboard only.';
create index if not exists ratings_archivo_question_idx on public.ratings_archivo (question_id);
alter table public.ratings_archivo enable row level security;
revoke all on public.ratings_archivo from anon, authenticated;

-- ---------- Weekly summary (migration resumen_semanal, applied 9 December 2026) ----------
-- Author only: totals, new members (with email), top 10 by Pruebas, top 10 weekly points per grade.
-- Run in the dashboard SQL editor: select * from backstage.resumen_semanal();  (last full week, Venezuela time)

-- Accounts left out of the weekly summary (the author's own). Rows are data, added in the dashboard
-- or through the connector, never in this file.
create table if not exists backstage.cuentas_excluidas (
  student_id uuid primary key references public.students(id) on delete cascade,
  nota text,
  created_at timestamptz not null default now()
);
alter table backstage.cuentas_excluidas enable row level security;
revoke all on backstage.cuentas_excluidas from public, anon, authenticated;

-- resumen_semanal_escalera (17 December 2026; task 6): totals row 6, all accounts with the protection ladder's
-- thresholds; section «5 Revisar», accounts with 5 or more perfect Pruebas under 60 seconds in the week, or any
-- Prueba saved without points (sin_puntos). The author judges each case.
create or replace function backstage.resumen_semanal(
  p_fecha date default null,               -- any day of the week wanted; empty = last full week
  p_inicio_semana text default 'lunes',    -- Ajustes: inicioSemana
  p_zona text default 'America/Caracas')   -- Ajustes: zonaHoraria
returns table(
  seccion text, grado text, rango integer, apodo text, email text, alta date,
  pruebas integer, pruebas_total integer, puntos integer, en_tabla boolean,
  dato text, esta_semana integer, semana_anterior integer)
language plpgsql stable security definer set search_path to ''
as $$
declare
  hoy date := (now() at time zone p_zona)::date;
  ref date;
  ini date;
  desde timestamptz; hasta timestamptz; desde_ant timestamptz;
begin
  if p_inicio_semana not in ('lunes', 'domingo') then raise exception 'inicio_semana must be lunes or domingo'; end if;
  ref := coalesce(p_fecha, hoy - 7);
  ini := case p_inicio_semana when 'lunes' then date_trunc('week', ref)::date
             else (date_trunc('week', ref + 1) - interval '1 day')::date end;
  desde := ini::timestamp at time zone p_zona;
  hasta := (ini + 7)::timestamp at time zone p_zona;
  desde_ant := (ini - 7)::timestamp at time zone p_zona;
  return query
  with excl as (select e.student_id from backstage.cuentas_excluidas e),
  todas as (
    select p.* from public.pruebas p where p.finished_at >= desde and p.finished_at < hasta),
  sem as (select t.* from todas t where t.student_id not in (select student_id from excl)),
  ant as (
    select p.* from public.pruebas p where p.finished_at >= desde_ant and p.finished_at < desde
      and p.student_id not in (select student_id from excl)),
  tot as (
    select 1 as o, 'Semana'::text as d, null::int as a, null::int as b
    union all select 2, 'Testers activos', (select count(distinct student_id) from sem)::int, (select count(distinct student_id) from ant)::int
    union all select 3, 'Pruebas', (select count(*) from sem)::int, (select count(*) from ant)::int
    union all select 4, 'Cuentas nuevas',
      (select count(*) from public.students s where s.created_at >= desde and s.created_at < hasta
         and s.id not in (select student_id from excl))::int,
      (select count(*) from public.students s where s.created_at >= desde_ant and s.created_at < desde
         and s.id not in (select student_id from excl))::int
    union all select 5, 'Pruebas de cuentas excluidas (no incluidas arriba)',
      (select count(*) from todas t where t.student_id in (select student_id from excl))::int, null
    union all select 6, 'Cuentas en total (escalera: preparar nivel 1 a las 75, nivel 1 a las 100, nivel 2 a las 150 o con 30 nuevas en una semana)',
      (select count(*) from public.students s where s.created_at < hasta and s.id not in (select student_id from excl))::int,
      (select count(*) from public.students s where s.created_at < desde and s.id not in (select student_id from excl))::int),
  nuevos as (
    select s.grado, s.nickname, u.email::text as email, (s.created_at at time zone p_zona)::date as alta
    from public.students s left join auth.users u on u.id = s.id
    where s.created_at >= desde and s.created_at < hasta and s.id not in (select student_id from excl)),
  cuenta as (
    select s.grado, s.nickname, u.email::text as email, s.leaderboard,
           (select count(*) from sem x where x.student_id = s.id)::int as n,
           (select count(*) from public.pruebas x where x.student_id = s.id)::int as n_total
    from public.students s left join auth.users u on u.id = s.id
    where s.id not in (select student_id from excl)),
  top_p as (
    select c.*, (rank() over (order by c.n desc))::int as r from cuenta c where c.n > 0),
  pts as (
    select x.student_id, x.grado,
           sum(x.puntos + x.bono_racha)::int
           + coalesce((select sum(a.bono) from public.answers a join sem y on y.id = a.prueba_id
                       where y.student_id = x.student_id and y.grado = x.grado), 0)::int as total,
           count(*)::int as n
    from sem x group by x.student_id, x.grado),
  top_s as (
    select t.*, (rank() over (partition by t.grado order by t.total desc))::int as r
    from pts t where t.total > 0),
  filas as (
    select '1 Totales' as c1, null::text as c2, null::int as c3, null::text as c4, null::text as c5, null::date as c6,
           null::int as c7, null::int as c8, null::int as c9, null::boolean as c10,
           case when t.o = 1 then 'Semana del ' || to_char(ini, 'DD/MM/YYYY') || ' al ' || to_char(ini + 6, 'DD/MM/YYYY') else t.d end as c11,
           t.a as c12, t.b as c13, t.o as k1, null::text as k2
    from tot t
    union all
    select '2 Nuevos', n.grado, null, n.nickname, n.email, n.alta, null, null, null, null, null, null, null,
           0, to_char(n.alta, 'YYYYMMDD') || coalesce(n.email, '') from nuevos n
    union all
    select '3 Top Pruebas', c.grado, c.r, c.nickname, c.email, null, c.n, c.n_total, null, c.leaderboard, null, null, null,
           c.r, lower(coalesce(c.nickname, c.email, ''))
    from top_p c where c.r <= 10
    union all
    select '4 Top puntos', t.grado, t.r, s.nickname, u.email::text, null, t.n, null, t.total, s.leaderboard, null, null, null,
           t.r, t.grado || lower(coalesce(s.nickname, u.email, ''))
    from top_s t join public.students s on s.id = t.student_id left join auth.users u on u.id = s.id
    where t.r <= 10
    union all
    select '5 Revisar', r.grado, null, s.nickname, u.email::text, null, r.perfectas, r.sin_pts, null, s.leaderboard,
           'Perfectas en menos de 60 s: ' || r.perfectas || ' · sin puntos: ' || r.sin_pts, null, null,
           0, lower(coalesce(s.nickname, u.email, ''))
    from (select x.student_id, max(x.grado) as grado,
                 count(*) filter (where x.n_correctas = x.n_preguntas and x.duracion_seg < 60)::int as perfectas,
                 count(*) filter (where x.sin_puntos)::int as sin_pts
          from sem x group by x.student_id) r
    join public.students s on s.id = r.student_id left join auth.users u on u.id = s.id
    where r.perfectas >= 5 or r.sin_pts > 0)
  select f.c1, f.c2, f.c3, f.c4, f.c5, f.c6, f.c7, f.c8, f.c9, f.c10, f.c11, f.c12, f.c13
  from filas f
  order by f.c1, case when f.c1 = '4 Top puntos' then f.c2 end, f.k1, f.k2;
end $$;
revoke all on function backstage.resumen_semanal(date, text, text) from public, anon, authenticated;
