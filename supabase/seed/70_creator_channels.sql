-- Invented members and channels for the profile Channels tab (#500, item 2). Local stack only.
-- Dates are relative to now() so "last active" stays believable. Avatars are a file of this site, so no network is needed.
--
--   member              state                                                             Channels tab
--   900000000000000041  Twitch, active                                                    card
--   900000000000000042  Twitch, gone quiet (long names)                                   card, 暫停更新 · Inactive
--   900000000000000043  YouTube, override 'on', never checked (no cached data)            card, name and button only
--   900000000000000044  Twitch, checked and no longer listed by Twitch (account gone)     none
--   900000000000000045  Twitch, active creator, override 'off'                            none
--   900000000000000046  Twitch, active creator, show_on_profile false                     none
insert into public.discord_users (discord_id, username, global_name, server_nick, in_guild, synced_at, avatar, joined_at)
values
  (900000000000000041, 'seed_stream_fern',   'Fern Live',    null, true, '2026-12-01 00:00+00', null, '2024-04-01 00:00+00'),
  (900000000000000042, 'seed_stream_quiet',  'Quiet Cedar',  null, true, '2026-12-01 00:00+00', null, '2024-04-02 00:00+00'),
  (900000000000000043, 'seed_stream_tube',   'Tube Birch',   null, true, '2026-12-01 00:00+00', null, '2024-04-03 00:00+00'),
  (900000000000000044, 'seed_stream_gone',   'Gone Alder',   null, true, '2026-12-01 00:00+00', null, '2024-04-04 00:00+00'),
  (900000000000000045, 'seed_stream_off',    'Off Maple',    null, true, '2026-12-01 00:00+00', null, '2024-04-05 00:00+00'),
  (900000000000000046, 'seed_stream_hidden', 'Hidden Rowan', null, true, '2026-12-01 00:00+00', null, '2024-04-06 00:00+00');

insert into public.member_profiles (discord_id)
values (900000000000000041), (900000000000000042), (900000000000000043), (900000000000000044), (900000000000000045), (900000000000000046);

insert into public.member_linked_accounts (discord_id, provider, provider_account_id, name, show_on_profile, is_active, last_active_at, creator_since, channel, activity_checked_at)
values
  (900000000000000041, 'twitch', '99100041', 'seed_fern_live', true, true, now() - interval '2 days', now() - interval '90 days',
    '{"login": "seed_fern_live", "display_name": "FernLive", "avatar_url": "/android-chrome-192x192.png", "broadcaster_type": "affiliate", "live_since": null}', now() - interval '1 hour'),
  (900000000000000042, 'twitch', '99100042', 'seed_quiet_cedar_of_the_far_north', true, false, now() - interval '75 days', now() - interval '200 days',
    '{"login": "seed_quiet_cedar_of_the_far_north", "display_name": "很久沒有開台的雪松林間小鎮長名字實況主頻道", "avatar_url": "/android-chrome-192x192.png", "broadcaster_type": "", "live_since": null}', now() - interval '1 hour'),
  (900000000000000043, 'youtube', 'UCseed_channel_0000000043', 'Birch Seed Channel', true, null, null, null, null, null),
  (900000000000000044, 'twitch', '99100044', 'seed_gone_alder', true, false, now() - interval '40 days', now() - interval '200 days', null, now() - interval '1 hour'),
  (900000000000000045, 'twitch', '99100045', 'seed_off_maple', true, true, now() - interval '3 days', now() - interval '90 days',
    '{"login": "seed_off_maple", "display_name": "OffMaple", "avatar_url": "/android-chrome-192x192.png", "broadcaster_type": "affiliate", "live_since": null}', now() - interval '1 hour'),
  (900000000000000046, 'twitch', '99100046', 'seed_hidden_rowan', false, true, now() - interval '3 days', now() - interval '90 days',
    '{"login": "seed_hidden_rowan", "display_name": "HiddenRowan", "avatar_url": "/android-chrome-192x192.png", "broadcaster_type": "affiliate", "live_since": null}', now() - interval '1 hour');

insert into public.creator_overrides (provider, provider_account_id, setting)
values
  ('youtube', 'UCseed_channel_0000000043', 'on'),
  ('twitch', '99100045', 'off');
