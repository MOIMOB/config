// CI check: sync and check against a throwaway Capacitor and Cordova app.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const bin = join(import.meta.dirname, 'bin.mjs');
const run = (cwd, ...args) => execFileSync(process.execPath, [bin, ...args], { cwd, stdio: 'pipe' }).toString();
const fails = (cwd, ...args) => assert.throws(() => run(cwd, ...args));

function app(files) {
  const dir = mkdtempSync(join(tmpdir(), 'app-version-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

// Capacitor
const cap = app({
  'package.json': '{ "version": "2.6.7" }',
  'android/app/build.gradle': 'versionCode 1\n        versionName "1.0.0"\n',
  'fastlane/metadata/android/en-US/changelogs/.keep': '',
});
fails(cap, 'check');
run(cap, 'sync');
assert.match(readFileSync(join(cap, 'android/app/build.gradle'), 'utf8'), /versionCode 206007\n\s+versionName "2.6.7"/);
fails(cap, 'check'); // the new changelog is empty
writeFileSync(join(cap, 'fastlane/metadata/android/en-US/changelogs/206007.txt'), 'Fixes');
run(cap, 'check');
run(cap, 'check', '--tag', 'v2.6.7');
fails(cap, 'check', '--tag', '2.6.8');
writeFileSync(join(cap, 'fastlane/metadata/android/en-US/changelogs/206007.txt'), 'x'.repeat(501));
fails(cap, 'check');

// Capacitor iOS: the project gets the version, Info.plist must reference it
const plist = (name, code) =>
  `<dict>\n\t<key>CFBundleShortVersionString</key>\n\t<string>${name}</string>\n\t<key>CFBundleVersion</key>\n\t<string>${code}</string>\n</dict>\n`;
const ios = app({
  'package.json': '{ "version": "2.7.1" }',
  'ios/App/App.xcodeproj/project.pbxproj':
    'CURRENT_PROJECT_VERSION = 206007;\nMARKETING_VERSION = 2.6.7;\nCURRENT_PROJECT_VERSION = 206007;\nMARKETING_VERSION = 2.6.7;\n',
  'ios/App/App/Info.plist': plist('2.6.5', '$(CURRENT_PROJECT_VERSION)'),
});
fails(ios, 'check');
run(ios, 'sync');
const pbxproj = readFileSync(join(ios, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
assert.equal(pbxproj.match(/MARKETING_VERSION = 2\.7\.1;/g)?.length, 2);
assert.equal(pbxproj.match(/CURRENT_PROJECT_VERSION = 206007;/g)?.length, 2); // fastlane's, left alone
assert.equal(
  readFileSync(join(ios, 'ios/App/App/Info.plist'), 'utf8'),
  plist('$(MARKETING_VERSION)', '$(CURRENT_PROJECT_VERSION)'),
);
run(ios, 'check');
writeFileSync(join(ios, 'ios/App/App/Info.plist'), plist('2.7.1', '$(CURRENT_PROJECT_VERSION)'));
fails(ios, 'check'); // a literal, even the right one, goes stale on the next bump
run(ios, 'sync');
writeFileSync(
  join(ios, 'ios/App/App.xcodeproj/project.pbxproj'),
  pbxproj.replace('MARKETING_VERSION = 2.7.1;', 'MARKETING_VERSION = 2.7.0;'),
);
fails(ios, 'check'); // one build configuration behind

// Cordova
const cordova = app({
  'package.json': '{ "version": "3.70.0" }',
  'config.xml': '<widget id="a" version="3.69.2">\n</widget>',
});
run(cordova, 'sync');
assert.match(readFileSync(join(cordova, 'config.xml'), 'utf8'), /version="3.70.0" android-versionCode="370000"/);
run(cordova, 'check');

fails(app({ 'package.json': '{ "version": "1.0.0-beta.1" }' }), 'check');
console.log('app-version OK');
