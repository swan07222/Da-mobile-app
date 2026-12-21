const test = require('node:test');
const assert = require('node:assert/strict');
const configure = require('../app.config');
const config = require('../app.json').expo;

test('Expo and Android autolinking agree on push, and the mobile build rejects server credentials', () => {
  const env = process.env;
  const native = require.resolve('../react-native.config');
  const linked = () => {
    delete require.cache[native];
    return require(native).dependencies;
  };
  try {
    process.env = { ...env, MODEL3D_JPUSH_APP_KEY: '', MODEL3D_JPUSH_MASTER_SECRET: '' };
    assert.equal(configure({ config }).extra.pushEnabled, undefined);
    for (const lib of ['jpush-react-native', 'jcore-react-native']) {
      assert.equal(linked()[lib].platforms.android, null);
    }
    process.env.MODEL3D_JPUSH_APP_KEY = '0'.repeat(24);
    const enabled = configure({ config });
    assert.equal(enabled.extra.pushEnabled, true);
    assert.equal(enabled.android.package, 'cn.model3d.mobile');
    assert.ok(enabled.android.blockedPermissions.includes('android.permission.READ_PHONE_STATE'));
    assert.ok(enabled.android.blockedPermissions.includes('android.permission.ACCESS_BACKGROUND_LOCATION'));
    assert.ok(enabled.android.blockedPermissions.includes('android.permission.QUERY_ALL_PACKAGES'));
    assert.ok(enabled.android.permissions.includes('android.permission.POST_NOTIFICATIONS'));
    assert.deepEqual(linked(), {});
    process.env.MODEL3D_JPUSH_MASTER_SECRET = 'test-only';
    assert.throws(() => configure({ config }), /server only/);
    assert.throws(linked, /server only/);
  } finally {
    process.env = env;
    delete require.cache[native];
  }
});

test('the version and Android versionCode come only from package.json', () => {
  const pkg = require('../package.json');
  assert.equal(config.version, undefined);
  assert.equal(config.android.versionCode, undefined);
  for (const key of ['', '0'.repeat(24)]) {
    const env = process.env;
    try {
      process.env = { ...env, MODEL3D_JPUSH_APP_KEY: key, MODEL3D_JPUSH_MASTER_SECRET: '' };
      const out = configure({ config });
      assert.equal(out.version, pkg.version);
      assert.equal(out.android.versionCode, pkg.androidVersionCode);
    } finally {
      process.env = env;
    }
  }
});
