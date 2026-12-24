/*
 * BxcMedia — JavaScript side of cordova-plugin-bxc-media.
 * Every method returns a Promise. Streams (events, visualizer, update download)
 * take a listener instead.
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
var exec = require('cordova/exec');

function call(action, args) {
    return new Promise(function (resolve, reject) {
        exec(resolve, reject, 'BxcMedia', action, args || []);
    });
}

var BxcMedia = {
    available: true,
    call: call,
    events: function (onEvent, onError) {
        exec(onEvent, onError || function () {}, 'BxcMedia', 'events', []);
    },
    vizStart: function (fps, onFrame) {
        exec(onFrame, function () {}, 'BxcMedia', 'vizStart', [fps]);
    },
    downloadUpdate: function (url, onStatus, onError) {
        exec(onStatus, onError, 'BxcMedia', 'downloadUpdate', [url]);
    }
};

[
    'setQueue', 'addItems', 'moveItem', 'removeItem', 'getQueue', 'play', 'pause', 'toggle', 'stop',
    'next', 'previous', 'seek', 'skipTo', 'setShuffle', 'setRepeat', 'setVolume', 'setSpeed', 'setFades',
    'setSleep', 'getState', 'setTicks', 'fxInfo', 'fxEnable', 'fxBand', 'fxPreset', 'fxBass', 'fxVirt',
    'setBalance', 'setPreamp', 'setTrackGain', 'vizStop', 'vizLatency', 'openVideo', 'pickFiles', 'pickFolder',
    'scanTree', 'listTrees', 'releaseUri', 'mediaStore', 'metadata', 'checkUris', 'readText', 'saveText',
    'copyBackground', 'deleteBackground', 'launcherWallpaper', 'storageInfo', 'clearArtCache', 'checkPermissions',
    'requestPermissions', 'appInfo', 'diagnostics', 'openUrl', 'batterySettings', 'appSettings',
    'updateWidgets', 'consumeIntent'
].forEach(function (name) {
    BxcMedia[name] = function () {
        return call(name, Array.prototype.slice.call(arguments));
    };
});

module.exports = BxcMedia;
