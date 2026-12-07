Pod::Spec.new do |s|
  s.name = 'StrideCoachAudio'
  s.version = '0.1.0'
  s.summary = 'On-device speech availability and recording haptics for StrideOS'
  s.homepage = 'https://strideosfitness.com'
  s.license = { :type => 'MIT' }
  s.author = 'StrideOS'
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Speech'
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
