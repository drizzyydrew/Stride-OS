Pod::Spec.new do |s|
  s.name = 'StrideHealthRestore'
  s.version = '0.1.0'
  s.summary = 'iOS background execution for a user-initiated StrideOS Health restore'
  s.homepage = 'https://strideosfitness.com'
  s.license = { :type => 'MIT' }
  s.author = 'StrideOS'
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'BackgroundTasks', 'UIKit'
  s.source_files = '*.swift'
end
