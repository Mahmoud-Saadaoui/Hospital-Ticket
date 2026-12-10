// Application version (T53). package.json is the single source: a release
// bumps backend/package.json and frontend/package.json, adds a CHANGELOG
// section, and tags `v<version>`. CI refuses a tag that does not match.
const { version } = require("../package.json");

const APP_VERSION = version;

module.exports = { APP_VERSION };
