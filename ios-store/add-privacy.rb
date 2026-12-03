# Adds App/PrivacyInfo.xcprivacy (copied there by ios.yml) to the App target's resources.
#   ruby ios-store/add-privacy.rb ios/App/App.xcodeproj
require 'xcodeproj'

project = Xcodeproj::Project.open(ARGV[0])
app = project.targets.find { |t| t.name == 'App' } or abort('No App target')
group = project.main_group.children.find { |g| g.respond_to?(:path) && g.path == 'App' } || project.main_group
unless group.files.any? { |f| f.path == 'PrivacyInfo.xcprivacy' }
  app.resources_build_phase.add_file_reference(group.new_reference('PrivacyInfo.xcprivacy'))
  project.save
end
puts 'Privacy manifest added'
