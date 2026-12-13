const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const {join} = require('node:path');

test('native bridge restores layout and stores changes separately from the schedule', () => {
  const swift = readFileSync(join(__dirname, '../ios/Ritm/ScheduleWebView.swift'), 'utf8');
  const source = swift.match(/let bridge = """([\s\S]*?)"""/)[1]
    .replaceAll('\\(literal)', JSON.stringify(['[]', 'name-first']));
  const posts = [];
  const window = {webkit: {messageHandlers: {
    layoutStore: {postMessage: value => posts.push(['layout', value])},
    scheduleStore: {postMessage: value => posts.push(['schedule', value])},
    studyStore: {postMessage: value => posts.push(['study', value])},
    haptic: {postMessage: value => posts.push(['haptic', value])}
  }}};
  runInNewContext(source, {window});
  const bridge = window.ritmNative;
  assert.equal(bridge.getLayout(), 'name-first');
  assert.equal(bridge.getSchedule(), '[]');
  bridge.saveLayout('time-first');
  assert.equal(bridge.getLayout(), 'time-first');
  assert.equal(bridge.getSchedule(), '[]');
  assert.throws(() => bridge.saveLayout('invalid'), /Invalid layout/);
  assert.deepEqual(posts, [['layout', 'time-first']]);
  bridge.saveSchedule('[{"name":"Физика"}]');
  assert.equal(bridge.getLayout(), 'time-first');
  assert.equal(bridge.getSchedule(), '[{"name":"Физика"}]');
  assert.deepEqual(posts[1], ['schedule', '[{"name":"Физика"}]']);
  bridge.haptic();
  assert.deepEqual(posts[2], ['haptic', null]);
  assert.equal(bridge.getSchedule(), '[{"name":"Физика"}]');
  assert.equal(bridge.getStudy(), '{}');
  bridge.saveStudy('{"homework":[]}');
  assert.equal(bridge.getStudy(), '{"homework":[]}');
  assert.deepEqual(posts[3], ['study', '{"homework":[]}']);
  assert.equal(bridge.exportSchedule, undefined);
});
