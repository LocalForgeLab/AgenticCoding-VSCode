"use strict";

let _globalStoragePath = "";
const _activeRequests = new Set();
function setGlobalStoragePath(p) {
  _globalStoragePath = p;
}
function getGlobalStoragePath() {
  return _globalStoragePath;
}
function trackRequest(req) {
  _activeRequests.add(req);
  req.on("close", () => _activeRequests.delete(req));
  req.on("error", () => _activeRequests.delete(req));
}
function terminate() {
  for (const req of _activeRequests) {
    try {
      req.destroy();
    } catch (_) {}
  }
  _activeRequests.clear();
}
module.exports = {
  setGlobalStoragePath,
  getGlobalStoragePath,
  trackRequest,
  terminate,
};
