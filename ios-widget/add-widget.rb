# Adds the "Quote of the day" widget extension (ios-widget/QuoteWidget) to the iOS project that
# `npx cap add ios` generated, and embeds it in the app. Run by audiohub-ios.yml from inkwell/:
#   ruby ios-widget/add-widget.rb ios/App/App.xcodeproj
# The workflow copies ios-widget/QuoteWidget to ios/App/QuoteWidget and
# ios-widget/App.entitlements to ios/App/App/App.entitlements first.
require 'xcodeproj'

project = Xcodeproj::Project.open(ARGV[0])
app = project.targets.find { |t| t.name == 'App' } or abort('No App target')
abort('QuoteWidget already added') if project.targets.any? { |t| t.name == 'QuoteWidget' }
deploy = app.build_configurations.map { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] }.compact.first || '15.0'

widget = project.new_target(:app_extension, 'QuoteWidget', :ios, deploy)
group = project.main_group.new_group('QuoteWidget', 'QuoteWidget')
widget.add_file_references([group.new_reference('QuoteWidget.swift')])
group.new_reference('Info.plist')
group.new_reference('QuoteWidget.entitlements')
# WidgetKit / SwiftUI are linked by Swift itself (no framework entries: they'd name one exact SDK).
widget.frameworks_build_phase.files.to_a.each { |f| f.file_ref&.remove_from_project; f.remove_from_project }

widget.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'app.inkwell.books.QuoteWidget'
  s['INFOPLIST_FILE'] = 'QuoteWidget/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['CODE_SIGN_ENTITLEMENTS'] = 'QuoteWidget/QuoteWidget.entitlements'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['MARKETING_VERSION'] ||= '1.0'
  s['CURRENT_PROJECT_VERSION'] ||= '1'
end

app.add_dependency(widget)
embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(widget.product_reference, true).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

# The app shares the quotes with the widget through the app group.
app.build_configurations.each do |c|
  c.build_settings['CODE_SIGN_ENTITLEMENTS'] ||= 'App/App.entitlements'
end
abort('The app already has its own entitlements file') unless app.build_configurations.all? { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] == 'App/App.entitlements' }

project.save
puts "QuoteWidget added (iOS #{deploy})"
