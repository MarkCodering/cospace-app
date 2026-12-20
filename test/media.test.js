import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMedia, parseTime, mediaLabel } from '../shared/media.js';

const pick = (url) => {
  const m = parseMedia(url);
  return m && [m.kind, m.id, m.start];
};

test('YouTube links in all their shapes', () => {
  const id = 'aqz-KE-bpKQ';
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?feature=share&v=${id}&list=PL123`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `youtu.be/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
  ]) {
    assert.deepEqual(pick(url), ['youtube', id, 0], url);
  }
  assert.deepEqual(pick(`https://youtu.be/${id}?t=1h2m3s`), ['youtube', id, 3723]);
  assert.deepEqual(pick(`https://www.youtube.com/watch?v=${id}&t=90s`), ['youtube', id, 90]);
  assert.equal(parseMedia(`https://www.youtube.com/watch?v=${id}&t=90`).url, `https://www.youtube.com/watch?v=${id}`);
  assert.equal(parseMedia('https://www.youtube.com/watch?v=short'), null);
  assert.equal(parseMedia('https://www.youtube.com/@somebody'), null);
});

test('Vimeo, Twitch and plain files', () => {
  assert.deepEqual(pick('https://vimeo.com/76979871'), ['vimeo', '76979871', 0]);
  assert.deepEqual(pick('https://vimeo.com/channels/staffpicks/76979871'), ['vimeo', '76979871', 0]);
  assert.equal(parseMedia('https://vimeo.com/76979871/0a1b2c3d4e').h, '0a1b2c3d4e');
  assert.equal(parseMedia('https://player.vimeo.com/video/76979871?h=0A1B2C3D4E').url, 'https://vimeo.com/76979871/0a1b2c3d4e');

  const live = parseMedia('https://www.twitch.tv/SomeChannel');
  assert.deepEqual([live.kind, live.id, live.live], ['twitch', 'somechannel', true]);
  assert.deepEqual(pick('https://www.twitch.tv/videos/1234567890?t=1h'), ['twitch-vod', '1234567890', 3600]);
  assert.equal(parseMedia('https://www.twitch.tv/directory'), null);
  assert.equal(parseMedia('https://www.twitch.tv/somechannel/clip/Abc'), null);

  assert.deepEqual(pick('https://cdn.example.com/a/Movie%20Night.MP4?sig=1#t=30'), ['file', 'https://cdn.example.com/a/Movie%20Night.MP4?sig=1', 30]);
  assert.equal(mediaLabel(parseMedia('https://cdn.example.com/a/big_buck-bunny.webm')), 'big buck bunny');
});

test('anything else is turned away', () => {
  for (const bad of [null, 42, '', '   ', 'not a link', 'https://example.com/', 'https://example.com/video.mp4.exe', 'javascript:alert(1)//.mp4', 'data:video/mp4;base64,AAAA', 'file:///etc/passwd.mp4', 'https://user:pw@example.com/a.mp4', 'https://www.netflix.com/watch/80100172', `https://example.com/${'a'.repeat(700)}.mp4`]) {
    assert.equal(parseMedia(bad), null, String(bad));
  }
});

test('parseTime', () => {
  assert.equal(parseTime('75'), 75);
  assert.equal(parseTime('1m15s'), 75);
  assert.equal(parseTime('2h'), 7200);
  assert.equal(parseTime('soon'), 0);
  assert.equal(parseTime(undefined), 0);
});
