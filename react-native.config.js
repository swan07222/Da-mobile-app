// Keep builds without an AppKey free of the native SDK and its manifest permissions.
const exclude = { platforms: { android: null, ios: null } };
module.exports = {
  dependencies: require('./plugins/jpush-key')()
    ? {}
    : {
        'jpush-react-native': exclude,
        'jcore-react-native': exclude,
      },
};
