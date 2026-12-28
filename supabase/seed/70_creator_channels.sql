-- Invented members, channels and videos for the profile Channels tab (#500, items 2 and 3). Local stack only.
-- Dates are relative to now() so "last active" stays believable. Avatars are a file of this site, so no network is needed.
--
-- Thumbnails and banners are invented paths on Twitch's image host; the e2e spec answers them itself (missing.jpg = 404).
--
--   member              state                                                             Channels tab             videos
--   900000000000000041  Twitch, active, Partner, banner, description                      card                     7 listed (6 show, one without a thumbnail) + 1 unlisted
--   900000000000000042  Twitch, gone quiet, Partner (long name and description)           card, broken banner,     1, long title, broken thumbnail
--                                                                                         暫停更新 · Inactive
--   900000000000000043  YouTube, override 'on', never checked (no cached data)            card, no banner, name    none
--                                                                                         and button only
--   900000000000000044  Twitch, checked and no longer listed by Twitch (account gone)     none                     none
--   900000000000000045  Twitch, active creator, override 'off'                            none                     2, must not leak
--   900000000000000046  Twitch, active creator, show_on_profile false                     none                     2, must not leak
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
    '{"login": "seed_fern_live", "display_name": "FernLive", "avatar_url": "/android-chrome-192x192.png", "broadcaster_type": "partner", "live_since": null, "offline_image_url": "https://static-cdn.jtvnw.net/seed/banner.png", "description": "Invented channel about building a fern bridge."}', now() - interval '1 hour'),
  (900000000000000042, 'twitch', '99100042', 'seed_quiet_cedar_of_the_far_north', true, false, now() - interval '75 days', now() - interval '200 days',
    '{"login": "seed_quiet_cedar_of_the_far_north", "display_name": "很久沒有開台的雪松林間小鎮長名字實況主頻道", "avatar_url": "/android-chrome-192x192.png", "broadcaster_type": "partner", "live_since": null, "offline_image_url": "https://static-cdn.jtvnw.net/seed/missing.jpg", "description": "虛構的頻道介紹：在遙遠北方的雪松林裡慢慢蓋一座小鎮。 An invented, very long channel description with one unbroken word: cedarcedarcedarcedarcedarcedarcedarcedarcedarcedarcedarcedarcedarcedarcedarcedar, and then more sentences so that it runs well past two lines on a wide card."}', now() - interval '1 hour'),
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

insert into public.creator_videos (provider, provider_account_id, video_id, title, started_at, duration_seconds, kind, thumbnail_url, listed)
select 'twitch', v.account, v.id, v.title, now() - v.age, v.seconds, v.kind,
  case when v.thumb is not null then 'https://static-cdn.jtvnw.net/seed/' || v.thumb end, v.listed
from (values
  ('99100041', '8810004108', 'Seed stream: removed from Twitch', interval '2 hours', 600,   'archive', 'ok.png',      false),
  ('99100041', '8810004101', 'Seed stream: building the fern bridge', interval '1 day', 11313, 'archive', 'ok.png',   true),
  ('99100041', '8810004102', 'Seed stream: no picture yet',     interval '2 days', 201,   'archive', null,           true),
  ('99100041', '8810004103', 'Seed upload: short clip',         interval '3 days', 45,    'upload',  'ok.png',       true),
  ('99100041', '8810004104', 'Seed stream: unknown length',     interval '4 days', 0,     'archive', 'ok.png',       true),
  ('99100041', '8810004105', 'Seed stream: fifth newest',       interval '5 days', 3600,  'archive', 'ok.png',       true),
  ('99100041', '8810004106', 'Seed stream: sixth newest',       interval '6 days', 3600,  'archive', 'ok.png',       true),
  ('99100041', '8810004107', 'Seed stream: seventh, not shown', interval '7 days', 3600,  'archive', 'ok.png',       true),
  ('99100042', '8810004201', '很久以前的一次超長實況：在遙遠北方的雪松林裡慢慢蓋一座小鎮，順便聊聊天和回顧整個賽季 A very long seed stream title about building a little town among the far northern cedars', interval '75 days', 7322, 'archive', 'missing.jpg', true),
  ('99100045', '8810004501', 'Seed stream: switched off one',   interval '3 days', 900,   'archive', 'ok.png',       true),
  ('99100045', '8810004502', 'Seed stream: switched off two',   interval '4 days', 900,   'archive', 'ok.png',       true),
  ('99100046', '8810004601', 'Seed stream: hidden link one',    interval '3 days', 900,   'archive', 'ok.png',       true),
  ('99100046', '8810004602', 'Seed stream: hidden link two',    interval '4 days', 900,   'archive', 'ok.png',       true)
) as v(account, id, title, age, seconds, kind, thumb, listed);
