-- « J'y vais » once per person and event, even after a double tap.
delete from mivadounuu.participants p
  using mivadounuu.participants q
  where p.event_id = q.event_id and p.user_email = q.user_email and p.id > q.id;
create unique index if not exists participants_once on mivadounuu.participants (event_id, user_email);
