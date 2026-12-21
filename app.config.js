const { version, versionCode } = require('./plugins/version');

module.exports = ({ config }) => {
  config = { ...config, version, android: { ...config.android, versionCode } };
  const appKey = require('./plugins/jpush-key')();
  if (!appKey) return config;
  return {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: [
        ...config.android.blockedPermissions,
        ...[
          'ACCESS_COARSE_LOCATION',
          'ACCESS_FINE_LOCATION',
          'ACCESS_BACKGROUND_LOCATION',
          'READ_PHONE_STATE',
          'QUERY_ALL_PACKAGES',
          'GET_TASKS',
          'ACCESS_WIFI_STATE',
          'WRITE_EXTERNAL_STORAGE',
          'READ_EXTERNAL_STORAGE',
        ].map(name => 'android.permission.' + name),
      ],
    },
    extra: { ...config.extra, pushEnabled: true },
    plugins: [
      ...config.plugins,
      './plugins/jpush-android',
      [
        'jpush-react-native',
        {
          appKey,
          channel: 'model3d',
          iosPushEnvironment: process.env.MODEL3D_JPUSH_PRODUCTION === '0' ? 'development' : 'production',
        },
      ],
    ],
  };
};
