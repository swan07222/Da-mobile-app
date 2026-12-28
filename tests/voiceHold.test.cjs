const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

function fixture(overrides = {}) {
  let tick;
  const calls = [];
  const sent = [];
  const state = [];
  const { voiceHold, microphonePermission } = service(
    'chat/voiceHold',
    {},
    {
      setInterval: fn => {
        tick = fn;
        return 1;
      },
      clearInterval: () => {
        tick = undefined;
      },
    },
  );
  const rec = {
    uri: 'file:///voice.m4a',
    duration: 1400,
    prepareToRecordAsync: async () => calls.push('prepare'),
    record: () => calls.push('start'),
    getStatus: () => ({ isRecording: true, durationMillis: rec.duration }),
    stop: async () => calls.push('stop'),
    ...overrides.rec,
  };
  const hold = voiceHold(rec, {
    permission: () =>
      microphonePermission(
        overrides.check ?? (async () => ({ granted: true })),
        overrides.ask ??
          (async () => {
            throw Error('Unexpected microphone prompt');
          }),
      ),
    prompted: () => calls.push('prompted'),
    audioMode: async on => calls.push(on ? 'enable' : 'disable'),
    display: s => state.push(s),
    error: reason => calls.push(reason),
    discard: () => calls.push('discard'),
    ...overrides.ui,
  });
  const press = () => hold.press(200, (uri, ms) => sent.push({ uri, ms }));
  return { hold, press, rec, calls, sent, state, tick: () => tick?.() };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('a permission dialog consumes the first touch and never interrupts subsequent holds', async () => {
  let granted = false;
  let prompts = 0;
  const x = fixture({
    check: async () => ({ granted }),
    ask: async () => {
      prompts++;
      granted = true;
      x.hold.cancel();
      return { granted };
    },
  });
  await x.press();
  assert.deepEqual(x.calls, ['prompted']);
  for (let i = 0; i < 2; i++) {
    const done = x.press();
    await flush();
    x.tick();
    assert.equal(x.state.at(-1).ready, true);
    assert.equal(x.sent.length, i);
    x.hold.release();
    await done;
  }
  assert.equal(prompts, 1);
  assert.equal(x.sent.length, 2);
});

test('granting permission cannot start a recording until a fresh press, even without a cancel event', async () => {
  const x = fixture({ check: async () => ({ granted: false }), ask: async () => ({ granted: true }) });
  await x.press();
  assert.deepEqual(x.calls, ['prompted']);
  assert.equal(x.sent.length, 0);
});

test('a quick tap says to hold, but a tap that opened the permission dialog shows only the grant hint', async () => {
  const tap = fixture();
  const done = tap.press();
  tap.hold.release(200);
  await done;
  assert.deepEqual(
    tap.calls.filter(c => c === 'short' || c === 'start'),
    ['short'],
  );

  const x = fixture({ check: async () => ({ granted: false }), ask: async () => ({ granted: true }) });
  const prompt = x.press();
  x.hold.release(200);
  await prompt;
  assert.deepEqual(x.calls, ['prompted']);
});

test('holding starts recording and release sends the native duration exactly once', async () => {
  const x = fixture();
  const finished = x.press();
  await flush();
  assert.deepEqual(x.calls, ['enable', 'prepare', 'start']);
  assert.equal(x.sent.length, 0);
  x.tick();
  x.rec.duration = 1582;
  x.hold.release(205);
  x.hold.release();
  await finished;
  assert.deepEqual(x.sent, [{ uri: x.rec.uri, ms: 1582 }]);
  assert.deepEqual(x.calls.slice(-2), ['stop', 'disable']);
  assert.equal(x.state.at(-1), null);
});

test('slide up cancels, moving back restores send, and a fresh hold works', async () => {
  const x = fixture();
  let done = x.press();
  await flush();
  x.hold.move(125);
  assert.equal(x.state.at(-1).cancelling, true);
  x.hold.release(120);
  await done;
  assert.equal(x.sent.length, 0);
  assert.equal(x.calls.at(-1), 'discard');
  done = x.press();
  await flush();
  x.hold.move(90);
  x.hold.move(195);
  assert.equal(x.state.at(-1).cancelling, false);
  x.hold.release();
  await done;
  assert.equal(x.sent.length, 1);
});

for (const stage of ['permission', 'audio mode', 'preparation']) {
  test('lifting during ' + stage + ' prevents late microphone activation', async () => {
    const wait = Promise.withResolvers();
    const x = fixture({
      ui:
        stage === 'permission'
          ? { permission: () => wait.promise }
          : stage === 'audio mode'
            ? { audioMode: on => (on ? wait.promise : Promise.resolve()) }
            : {},
      rec: stage === 'preparation' ? { prepareToRecordAsync: () => wait.promise } : {},
    });
    const done = x.press();
    await flush();
    x.hold.release();
    wait.resolve(true);
    await done;
    assert.equal(x.calls.includes('start'), false);
    assert.equal(x.calls.filter(c => c === 'short').length, 1);
    assert.equal(x.calls.includes('stop'), stage === 'preparation');
    assert.equal(x.sent.length, 0);
    assert.equal(x.state.at(-1), null);
  });
}

for (const stage of ['permission', 'audio mode', 'preparation']) {
  test('leaving the chat during ' + stage + ' never turns the microphone on, and says nothing', async () => {
    const wait = Promise.withResolvers();
    const modes = [];
    const x = fixture({
      ui: {
        ...(stage === 'permission' ? { permission: () => wait.promise } : {}),
        audioMode: async on => {
          modes.push(on);
          if (on && stage === 'audio mode') await wait.promise;
        },
      },
      rec: stage === 'preparation' ? { prepareToRecordAsync: () => wait.promise } : {},
    });
    const done = x.press();
    await flush();
    x.hold.cancel();
    wait.resolve(true);
    await done;
    assert.deepEqual(modes, stage === 'permission' ? [] : [true, false], 'recording mode never stays on');
    assert.equal(x.calls.includes('stop'), stage === 'preparation');
    for (const c of ['start', 'short', 'failed']) assert.equal(x.calls.includes(c), false);
    assert.equal(x.sent.length, 0);
  });
}

test('a microphone that did not start sends no silent note', async () => {
  const x = fixture({ rec: { getStatus: () => ({ isRecording: false, durationMillis: 1500 }) } });
  const done = x.press();
  await flush();
  x.hold.release();
  await done;
  assert.equal(x.sent.length, 0);
  assert.deepEqual(x.calls.slice(-4), ['stop', 'disable', 'discard', 'failed']);
});

test('a system interruption during stop suppresses delivery and overlapping holds', async () => {
  const wait = Promise.withResolvers();
  const x = fixture({ rec: { stop: () => wait.promise } });
  const done = x.press();
  await flush();
  x.hold.release();
  await flush();
  await x.press();
  x.hold.cancel();
  wait.resolve();
  await done;
  assert.equal(x.calls.filter(c => c === 'start').length, 1);
  assert.equal(x.sent.length, 0);
  assert.equal(x.calls.at(-1), 'discard');
});

test('denied permission and failed stop never send a file', async () => {
  const denied = fixture({ ui: { permission: async () => false } });
  await denied.press();
  assert.deepEqual(denied.calls, ['denied']);
  const x = fixture({
    rec: {
      stop: async () => {
        throw Error('stop');
      },
    },
  });
  const done = x.press();
  await flush();
  x.hold.release();
  await done;
  assert.equal(x.sent.length, 0);
  assert.deepEqual(x.calls.slice(-3), ['disable', 'discard', 'failed']);
});

test('short, interrupted and cancelled recordings are discarded even at the limit', async () => {
  for (const action of ['short', 'interrupt', 'cancel at limit']) {
    const x = fixture();
    const done = x.press();
    await flush();
    if (action === 'interrupt') x.hold.cancel();
    else if (action === 'short') x.rec.duration = 799;
    else {
      x.hold.move(60);
      x.rec.duration = 300010;
      x.tick();
    }
    x.hold.release();
    await done;
    assert.equal(x.sent.length, 0);
    assert.ok(x.calls.includes('discard'));
    assert.equal(x.calls.includes('short'), action === 'short');
  }
});

test('five-minute cutoff sends a single capped message before the final lift', async () => {
  const x = fixture();
  const done = x.press();
  await flush();
  x.rec.duration = 300050;
  x.tick();
  await done;
  x.hold.release();
  assert.deepEqual(x.sent, [{ uri: x.rec.uri, ms: 300000 }]);
  assert.equal(x.calls.filter(c => c === 'stop').length, 1);
});

test('a refused microphone is said although its dialog ended the touch, and how to allow it once it is refused for good', async () => {
  for (const [canAskAgain, reason] of [
    [true, 'denied'],
    [false, 'blocked'],
  ]) {
    const x = fixture({
      check: async () => ({ granted: false }),
      ask: async () => {
        x.hold.cancel();
        return { granted: false, canAskAgain };
      },
    });
    await x.press();
    assert.deepEqual(x.calls, [reason]);
    assert.equal(x.sent.length, 0);
  }
});
