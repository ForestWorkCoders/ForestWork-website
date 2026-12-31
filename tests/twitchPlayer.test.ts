import { test } from 'node:test'
import assert from 'node:assert/strict'
import { twitchChannelName, twitchPlayerSrc, twitchVideoId } from '../app/utils/twitchPlayer.ts'

test('reads the id of a Twitch video URL', () => {
  assert.equal(twitchVideoId('https://www.twitch.tv/videos/2301234567'), '2301234567')
})

test('rejects every other URL shape', () => {
  for (const url of [
    'https://www.twitch.tv/videos/1?parent=evil.example',
    'https://www.twitch.tv/videos/1&autoplay=false',
    'https://evil.example/videos/1',
    'https://www.twitch.tv.evil.example/videos/1',
    'http://www.twitch.tv/videos/1',
    'https://www.twitch.tv/videos/abc',
    'https://www.twitch.tv/videos/',
    'https://www.twitch.tv/videos/1/extra',
    'https://www.twitch.tv/videos/1\n'
  ]) assert.equal(twitchVideoId(url), null, url)
})

test('builds the player URL with a v prefix and an encoded parent', () => {
  assert.equal(twitchPlayerSrc({ video: '123' }, 'example.com'), 'https://player.twitch.tv/?video=v123&parent=example.com&autoplay=true')
  assert.equal(new URL(twitchPlayerSrc({ video: '123' }, 'a&b=c')).searchParams.get('parent'), 'a&b=c')
  assert.match(twitchPlayerSrc({ video: '123' }, 'a&b=c'), /parent=a%26b%3Dc&/)
})

test('builds the player URL of a live channel', () => {
  assert.equal(twitchPlayerSrc({ channel: 'moss_live' }, 'example.com'), 'https://player.twitch.tv/?channel=moss_live&parent=example.com&autoplay=true')
})

test('takes the channel name from the login, else from the channel URL, and nothing else', () => {
  assert.equal(twitchChannelName({ login: 'moss_live', url: 'https://twitch.tv/other' }), 'moss_live')
  assert.equal(twitchChannelName({ login: null, url: 'https://twitch.tv/MossLive' }), 'MossLive')
  for (const url of ['https://twitch.tv/', 'https://twitch.tv/a%20b', 'https://twitch.tv/a?b=1', `https://twitch.tv/${'a'.repeat(26)}`]) {
    assert.equal(twitchChannelName({ login: null, url }), null, url)
  }
  assert.equal(twitchChannelName({ login: 'a&parent=evil', url: 'https://twitch.tv/fine' }), null)
})
