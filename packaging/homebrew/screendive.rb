# Homebrew cask template, filled at release: the Release workflow sets `version`
# and `sha256` (the SHA-256 of ScreenDive-macOS.dmg as listed in SHA256SUMS) and
# attaches the filled screendive.rb to the release. The zero placeholder below
# never matches a real download, so an unfilled cask fails closed.
cask "screendive" do
  version "0.0.0"
  sha256 "0000000000000000000000000000000000000000000000000000000000000000"

  url "https://github.com/Zohin-X/screen-dive/releases/download/v#{version}/ScreenDive-macOS.dmg",
      verified: "github.com/Zohin-X/screen-dive/"
  name "Screen Dive"
  desc "Open-source voice and screen agent that clicks and types in your apps"
  homepage "https://zohin-x.github.io/screen-dive/"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on arch: :arm64
  depends_on macos: ">= :sonoma"

  app "ScreenDive.app"

  zap trash: [
    "~/.config/screendive",
    "~/.screendive",
    "~/Library/Application Support/ScreenDive",
    "~/Library/Logs/ScreenDive",
    "~/Library/Preferences/com.zohinx.screendive.plist",
  ]

  caveats <<~EOS
    Screen Dive is not notarized yet. The first time you open it, macOS blocks it:
    open System Settings > Privacy & Security and click Open Anyway.
  EOS
end
