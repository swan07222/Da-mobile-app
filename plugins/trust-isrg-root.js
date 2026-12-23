// Android 7.0 (the oldest Android the app runs on) does not have the root certificate the platform's Let's Encrypt
// certificate chains to (ISRG Root X1; Android has it from 7.1.1, iPhones from iOS 10): without it those phones cannot
// connect at all. The app carries the root (assets/certs/isrg-root-x1.pem, exported from a trusted store) and trusts it
// besides the phone's own roots. Only the debug source set permits local HTTP for development.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const development = `  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="true">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">10.0.2.2</domain>
    <domain includeSubdomains="false">10.0.3.2</domain>
  </domain-config>
`;
const xml = (exceptions = '') => `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="@raw/isrg_root_x1" />
    </trust-anchors>
  </base-config>
${exceptions}</network-security-config>
`;

module.exports = config => {
  config = withDangerousMod(config, [
    'android',
    c => {
      const res = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      fs.mkdirSync(path.join(res, 'raw'), { recursive: true });
      fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
      fs.copyFileSync(
        path.join(c.modRequest.projectRoot, 'assets', 'certs', 'isrg-root-x1.pem'),
        path.join(res, 'raw', 'isrg_root_x1.pem'),
      );
      fs.writeFileSync(path.join(res, 'xml', 'network_security_config.xml'), xml());
      const debug = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'debug', 'res', 'xml');
      fs.mkdirSync(debug, { recursive: true });
      fs.writeFileSync(path.join(debug, 'network_security_config.xml'), xml(development));
      return c;
    },
  ]);
  return withAndroidManifest(config, c => {
    c.modResults.manifest.application[0].$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return c;
  });
};
