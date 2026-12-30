// Legt beim Erzeugen des Xcode-Projekts die Erweiterung an, die den
// Pausen-Countdown und den laufenden Lauf auf dem Sperrbildschirm und in der Dynamic Island zeichnet.
//
// Bewusst ohne App Group und ohne Push: Beides braucht zusätzliche
// Berechtigungen, die Testversion soll aber mit einer kostenlosen Apple-ID laufen.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withInfoPlist, withXcodeProject } = require('expo/config-plugins');
const plist = require('@expo/plist').default;

const TARGET = 'RestWidget';
const SOURCES = ['widget/RestWidget.swift', 'widget/RunWidget.swift', 'ios/RestAttributes.swift', '../movement/ios/RunAttributes.swift'];
const FILES = SOURCES.map((file) => path.basename(file));
const DEPLOYMENT_TARGET = '16.4';

const withFiles = (config) =>
  withDangerousMod(config, ['ios', (cfg) => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, TARGET);
    fs.mkdirSync(dir, { recursive: true });
    for (const file of SOURCES) fs.copyFileSync(path.join(__dirname, file), path.join(dir, path.basename(file)));
    fs.writeFileSync(path.join(dir, 'Info.plist'), plist.build({
      CFBundleDevelopmentRegion: '$(DEVELOPMENT_LANGUAGE)',
      CFBundleDisplayName: cfg.name,
      CFBundleExecutable: '$(EXECUTABLE_NAME)',
      CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
      CFBundleInfoDictionaryVersion: '6.0',
      CFBundleName: '$(PRODUCT_NAME)',
      CFBundlePackageType: '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
      // Müssen mit der App übereinstimmen, sonst lehnt Apple die App ab.
      CFBundleShortVersionString: cfg.version,
      CFBundleVersion: cfg.ios?.buildNumber ?? '1',
      NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
    }));
    return cfg;
  }]);

const withTarget = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    // addTarget speichert den Namen mit Anführungszeichen, CocoaPods danach ohne.
    if (project.pbxTargetByName(TARGET) || project.pbxTargetByName(`"${TARGET}"`)) return cfg;

    // Ohne diese Abschnitte legt addTarget die Abhängigkeit stillschweigend nicht an.
    const { objects } = project.hash.project;
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};

    const target = project.addTarget(TARGET, 'app_extension', TARGET, `${cfg.ios.bundleIdentifier}.rest`);
    const group = project.addPbxGroup([...FILES, 'Info.plist'], TARGET, TARGET);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    project.addBuildPhase(FILES, 'PBXSourcesBuildPhase', 'Sources', target.uuid);
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);

    const list = project.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList];
    for (const { value } of list.buildConfigurations) {
      Object.assign(project.pbxXCBuildConfigurationSection()[value].buildSettings, {
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        INFOPLIST_FILE: `${TARGET}/Info.plist`,
        IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1"',
      });
    }
    return cfg;
  });

module.exports = (config) =>
  withTarget(withFiles(withInfoPlist(config, (cfg) => {
    cfg.modResults.NSSupportsLiveActivities = true;
    return cfg;
  })));
