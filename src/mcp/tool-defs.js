"use strict";

const files = require("./files-tool-defs");
const web = require("./web-tool-defs");
const research = require("./research-tool-defs");
function getBuiltinToolDefs() {
  return [...files, ...web, ...research];
}
module.exports = { getBuiltinToolDefs };
