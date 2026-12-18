-- One identity request waiting per person, even after a double send.
create unique index if not exists identity_one_pending on mivadounuu.identity_checks (user_id) where status = 'pending';
