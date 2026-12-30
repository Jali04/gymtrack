Pod::Spec.new do |s|
  s.name             = 'Movement'
  s.version          = '1.0.0'
  s.summary          = 'Schritte und Läufe: Apple Health, Schrittzähler und GPS'
  s.homepage         = 'https://github.com/Jali04/gymtrack'
  s.license          = { :type => 'Proprietary' }
  s.author           = 'DSCPLN'
  s.platforms        = { :ios => '16.4' }
  s.swift_version    = '5.9'
  s.source           = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HealthKit', 'CoreMotion', 'CoreLocation', 'ActivityKit'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
