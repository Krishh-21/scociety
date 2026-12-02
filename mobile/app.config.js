const { withAndroidManifest } = require("expo/config-plugins");

module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_JODO_LOCAL_PREVIEW !== "1") return config;
  if (process.env.EXPO_PUBLIC_JODO_API_ORIGIN !== "http://10.0.2.2:3196") {
    throw new Error("Local Android previews use the emulator host on port 3196.");
  }
  return withAndroidManifest({ ...config, name: "JODO Preview" }, (value) => {
    value.modResults.manifest.application[0].$["android:usesCleartextTraffic"] = "true";
    return value;
  });
};
