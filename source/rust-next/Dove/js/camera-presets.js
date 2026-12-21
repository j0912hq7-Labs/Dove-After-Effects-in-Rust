/* 德芙 运镜 — the cards. A card names a move type and nudges its parameters; the engine's definitions
   (jsx/camera.jsx, sent with hello) give every parameter its range and default. */
(function (w) {
  'use strict';
  var curves = [
    {id:'gentle', name:'柔和', pts:[[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]]},
    {id:'silk', name:'丝滑', pts:[[0, 0], [0.32, 0.07], [0.68, 0.93], [1, 1]]},
    {id:'easeIn', name:'渐入', pts:[[0, 0], [0.5, 0.2], [0.85, 0.65], [1, 1]]},
    {id:'easeOut', name:'渐出', pts:[[0, 0], [0.15, 0.35], [0.5, 0.8], [1, 1]]},
    {id:'snap', name:'果断', pts:[[0, 0], [0.12, 0.55], [0.4, 0.92], [1, 1]]},
    {id:'linear', name:'匀速', pts:[[0, 0], [1, 1]]}
  ];
  var categories = [{id:'all', name:'全部'}, {id:'dolly', name:'推拉'}, {id:'pan', name:'平移'}, {id:'orbit', name:'环绕'}, {id:'lens', name:'变焦'}, {id:'hand', name:'手持'}];
  function m(cat, id, name, type, params, hint, fast) { return {id:id, name:name, cat:cat, type:type, params:params || {}, hint:hint || '', fast:!!fast}; }
  var moves = [
    m('dolly', 'push', '推近', 'push', {amount:50}, '推向主体，主体先靠近'),
    m('dolly', 'pull', '拉远', 'pull', {amount:50}, '从主体退开'),
    m('dolly', 'impact', '冲击推镜', 'impact', {amount:60, bounce:40, curve:4}, '瞬推回弹，卡点用', true),
    m('dolly', 'rotatePush', '旋转推进', 'rotatePush', {amount:50, roll:6}, '推近时略带旋转'),
    m('lens', 'dollyZoom', '希区柯克', 'dollyZoom', {amount:50}, '主体不动，世界拉伸'),
    m('lens', 'zoomIn', '变焦推近', 'zoom', {amount:50, side:0}, '镜头变焦，不走位'),
    m('lens', 'zoomOut', '变焦拉远', 'zoom', {amount:50, side:1}, '镜头变焦，不走位'),
    m('pan', 'panL', '左移', 'pan', {amount:50, angle:180}, '横移，远近层错开'),
    m('pan', 'panR', '右移', 'pan', {amount:50, angle:0}, '横移，远近层错开'),
    m('pan', 'riseUp', '上升', 'rise', {amount:50, side:0}, '升起并略俯视'),
    m('pan', 'riseDown', '下降', 'rise', {amount:50, side:1}, '下沉并略仰视'),
    m('orbit', 'orbitL', '环绕 · 左', 'orbit', {amount:50, side:0}, '绕着主体转'),
    m('orbit', 'orbitR', '环绕 · 右', 'orbit', {amount:50, side:1}, '绕着主体转'),
    m('hand', 'breathe', '呼吸漂移', 'breathe', {amount:50}, '很慢的漂浮'),
    m('hand', 'handheld', '3D 手持', 'handheld', {amount:40, freq:1.6}, '带透视的手持晃动'),
    m('pan', 'whipL', '甩镜 · 左', 'whip', {amount:60, side:0, curve:4}, '快速甩头，配合切换', true),
    m('pan', 'whipR', '甩镜 · 右', 'whip', {amount:60, side:1, curve:4}, '快速甩头，配合切换', true)
  ];
  function find(id) { for (var i = 0; i < moves.length; i++) if (moves[i].id === id) return moves[i]; return null; }
  // The milk-chocolate shot from the transition previews, split into real depth cards.
  var scene = {W:640, H:360, subject:[640 * 0.42, 360 * 0.55], shot:'a'};
  w.DoveCamPresets = {curves:curves, categories:categories, moves:moves, find:find, scene:scene};
})(window);
