# Shared by the APK and upgrade-probe builds.
ANDROID_BUILD_TOOLS_VERSION=35.0.0
ANDROID_PLATFORM_VERSION=35
ANDROID_MIN_API=26
if [[ -z ${ANDROID_BUILD_TOOLS:-} || -z ${ANDROID_PLATFORM_JAR:-} ]]; then
    : "${ANDROID_HOME:?Set ANDROID_HOME or set both ANDROID_BUILD_TOOLS and ANDROID_PLATFORM_JAR}"
fi
tools="${ANDROID_BUILD_TOOLS:-$ANDROID_HOME/build-tools/$ANDROID_BUILD_TOOLS_VERSION}"
platform="${ANDROID_PLATFORM_JAR:-$ANDROID_HOME/platforms/android-$ANDROID_PLATFORM_VERSION/android.jar}"
[[ -x "$tools/aapt2" && -r "$platform" ]] || {
    printf 'Android SDK components missing at %s or %s\n' "$tools" "$platform" >&2
    return 1
}
