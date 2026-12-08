-- Sessions nur mit Fragen, die die Kursleitung selbst füllt (Leinwand,
-- Kursleitungs-Wortwolke): Der Beamer zeigt nie Code oder QR-Code, auch nicht
-- vor dem Start. Dafür meldet der öffentliche Zustand neu «noJoin».

create or replace function public.live_public_state(p_session_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'sessionId', s.id,
    'code', s.code,
    'title', s.title,
    'status', s.status,
    'votingOpen', s.voting_open and s.status = 'live' and (s.voting_deadline is null or s.voting_deadline > now()),
    'resultsVisible', s.results_visible,
    'showQr', s.show_qr,
    'reveal', s.reveal,
    'leaderboard', s.leaderboard and s.status = 'live',
    'hasQuiz', exists (select 1 from public.live_questions x where x.session_id = s.id and x.enabled and x.type = 'quiz'),
    'noJoin', exists (select 1 from public.live_questions x where x.session_id = s.id and x.enabled)
      and not exists (select 1 from public.live_questions x where x.session_id = s.id and x.enabled
        and not (x.type = 'board' or (x.type = 'wordcloud' and x.config->>'teacherOnly' = 'true')) is true),
    'deadline', case when s.voting_deadline is not null then floor(extract(epoch from s.voting_deadline) * 1000) end,
    'serverNow', floor(extract(epoch from now()) * 1000),
    'version', s.state_version,
    'question', case when s.status = 'live' and q.id is not null then jsonb_build_object(
      'id', q.id,
      'type', q.type,
      'title', q.title,
      'description', q.description,
      'config', case when s.reveal then q.config - 'internal' else q.config - 'internal' - 'correct' end,
      'number', (select count(*) from public.live_questions x where x.session_id = s.id and x.enabled and x.position <= q.position),
      'total', (select count(*) from public.live_questions x where x.session_id = s.id and x.enabled)
    ) end
  )
  from public.live_sessions s
  left join public.live_questions q on q.id = s.current_question_id
  where s.id = p_session_id
$$;

revoke execute on function public.live_public_state(uuid) from public, anon, authenticated;
