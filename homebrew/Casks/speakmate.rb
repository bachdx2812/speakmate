# Homebrew Cask for SpeakMate.
#
# Publish this file in a tap repo named `homebrew-speakmate` (or any
# `homebrew-<name>` repo) under `Casks/speakmate.rb`, then users install with:
#
#     brew tap <your-gh-user>/speakmate
#     brew install --cask speakmate
#
# `scripts/release.sh` builds the .dmg, computes the sha256, and prints the
# values to paste below (version + sha256). Replace USER with your GitHub user.

cask "speakmate" do
  version "0.1.0"
  sha256 "eb0cd46bfcf3b995c56f69fbb0d6e8cd6328b93d73c3bd4ccb79ca75204f0ac2"

  url "https://github.com/USER/speakmate/releases/download/v#{version}/SpeakMate_#{version}_aarch64.dmg"
  name "SpeakMate"
  desc "English/Japanese speaking practice — Azure pronunciation + Claude grammar scoring"
  homepage "https://github.com/USER/speakmate"

  depends_on macos: ">= :big_sur"

  app "SpeakMate.app"

  # The app is distributed outside the App Store. If it is not notarized,
  # macOS Gatekeeper quarantines it on first launch. This strips the
  # quarantine flag so it opens cleanly. (Harmless if the app is notarized.)
  postflight do
    system_command "/usr/bin/xattr",
                   args: ["-dr", "com.apple.quarantine", "#{appdir}/SpeakMate.app"],
                   sudo: false
  end

  zap trash: [
    "~/Library/Application Support/com.macos.speakmate",
    "~/Library/Caches/com.macos.speakmate",
    "~/Library/Preferences/com.macos.speakmate.plist",
    "~/Library/Saved Application State/com.macos.speakmate.savedState",
  ]
end
