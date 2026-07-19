// Babel config for the HePhos mobile app.
//
// This file did not exist before — Expo applies babel-preset-expo through its
// Metro config without one. It is required now because react-native-reanimated
// ships a mandatory babel plugin, and that plugin can only be registered here.
//
// Why reanimated is present at all: @shopify/react-native-skia declares it as an
// OPTIONAL peer dependency, but "optional" only means npm won't warn — Skia 2.x's
// render path requires it at runtime. Without it, the first Skia component to
// mount throws "react-native-reanimated is not installed!", which in a release
// bundle surfaced as Hermes heap corruption rather than a clean error.
//
// Plugin path: reanimated 4.x moved the plugin to react-native-worklets, and
// 'react-native-reanimated/plugin' is a one-line re-export of it. We reference the
// reanimated path because reanimated is a DIRECT dependency; react-native-worklets
// is only transitive, and pointing babel at a transitive package is fragile.
//
// The reanimated plugin MUST be listed LAST in `plugins`.

module.exports = function (api) {
  api.cache(true);

  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-reanimated/plugin'],
  };
};
