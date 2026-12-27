const service = require('../service.cjs');

/** The app's real words in one language */
const wordsIn = languageCode =>
  service('i18n', {
    'expo-localization': { getLocales: () => [{ languageCode }] },
    './site-words': service('site-words', {}),
  });

module.exports = { wordsIn, english: wordsIn('en') };
