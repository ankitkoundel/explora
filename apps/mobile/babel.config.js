module.exports = function (api) {
  api.cache(true);
  const isProd = process.env.NODE_ENV === "production";
  return {
    presets: ["babel-preset-expo"],
    plugins: [
      // Remove raw console.* in production to save JS time (our logger stays gated separately)
      isProd && ["transform-remove-console", { exclude: ["error"] }],
      "react-native-reanimated/plugin", // must be last
    ].filter(Boolean),
  };
};
