# Reads what the person has been playing in Apple Music, through MusicKit (see AppleMusicModule.swift).
Pod::Spec.new do |s|
  s.name           = 'AppleMusic'
  s.version        = '1.0.0'
  s.summary        = 'What the person has been playing in Apple Music'
  s.description    = 'What the person has been playing in Apple Music'
  s.license        = 'MIT'
  s.author         = 'Recordmendations'
  s.homepage       = 'https://github.com/fdsimms/recordmendations'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,swift}'
end
