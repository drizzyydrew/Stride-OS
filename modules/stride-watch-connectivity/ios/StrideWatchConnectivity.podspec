require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'StrideWatchConnectivity'
  s.version        = package['version']
  s.summary        = 'Apple Watch live workout connectivity for StrideOS'
  s.description    = 'Expo native module for commanding the StrideOS watch app and receiving live Apple Watch workout metrics.'
  s.license        = { :type => 'MIT' }
  s.author         = 'StrideOS'
  s.homepage       = 'https://mooremovement.com'
  s.platform       = :ios, '16.4'
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'StrideLiveActivityCore'
  s.frameworks = 'WatchConnectivity', 'HealthKit'
  s.source_files = '**/*.{swift,h,m,mm}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
