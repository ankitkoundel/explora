module.exports = function (api) {
  api.cache(true);
  const isProd = process.env.NODE_ENV === "production";
  return {
    presets: ["babel-preset-expo"],
    plugins: [
      // Remove raw console.* in production to save JS time (our logger stays gated separately)
      isProd && ["transform-remove-console", { exclude: ["error"] }],
      // NOTE (2026-08-30): "react-native-reanimated/plugin" was removed here
      // when the package itself was deleted — it was never imported anywhere;
      // the app's animations use React Native's built-in Animated. If
      // reanimated is ever ADDED for real, its babel plugin must return, last
      // in this list.
    ].filter(Boolean),
  };
};
