/**
 * The page the stream is drawn in: frames onto a canvas, each said to be drawn so the next can
 * come, and touches turned into what they mean on the page being shown: a tap, or scrolling, which
 * carries on a little when the finger lets go, as a phone's own scrolling does. Positions are said in
 * that page's pixels, whatever size it is drawn at.
 */
export const STREAM_PAGE = `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:__BACKGROUND__;touch-action:none;
  -webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
canvas{display:block;width:100%;height:100%;object-fit:contain}
</style>
</head>
<body>
<canvas id="page"></canvas>
<script>
(function () {
  var TAP_SLOP = 8;
  var FLING_FROM = 0.15;
  var FLING_DECAY = 0.94;
  var SEND_EVERY = 33;

  var canvas = document.getElementById('page');
  var context = canvas.getContext('2d');
  var page = { width: 0, height: 0 };
  var next = null;
  var drawing = false;

  function say(message) {
    window.ReactNativeWebView.postMessage(JSON.stringify(message));
  }

  function draw() {
    if (drawing || !next) return;
    var frame = next;
    next = null;
    drawing = true;
    var image = new Image();
    function done() {
      drawing = false;
      say({ type: 'drawn', seq: frame.seq });
      draw();
    }
    image.onload = function () {
      if (canvas.width !== image.naturalWidth || canvas.height !== image.naturalHeight) {
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
      }
      context.drawImage(image, 0, 0);
      page = { width: frame.width, height: frame.height };
      done();
    };
    image.onerror = done;
    image.src = 'data:image/jpeg;base64,' + frame.data;
  }

  window.__stream = {
    draw: function (seq, data, width, height) {
      // One not yet drawn is passed over for this newer one, and the sender told it is done with.
      if (next) say({ type: 'drawn', seq: next.seq });
      next = { seq: seq, data: data, width: width, height: height };
      draw();
    },
  };

  // Where the picture sits on the screen: it keeps its shape, centred, if the two differ.
  function shown() {
    var box = canvas.getBoundingClientRect();
    if (!page.width || !page.height) return { x: 0, y: 0, scale: 1 };
    var scale = Math.min(box.width / page.width, box.height / page.height);
    return {
      x: box.left + (box.width - page.width * scale) / 2,
      y: box.top + (box.height - page.height * scale) / 2,
      scale: scale,
    };
  }

  function onPage(touch) {
    var place = shown();
    return {
      x: Math.round((touch.clientX - place.x) / place.scale),
      y: Math.round((touch.clientY - place.y) / place.scale),
      scale: place.scale,
    };
  }

  var start = null;
  var last = null;
  var pending = { dx: 0, dy: 0 };
  var sentAt = 0;
  var velocity = { x: 0, y: 0 };
  var fling = 0;

  function sendScroll(at) {
    var dx = Math.round(pending.dx);
    var dy = Math.round(pending.dy);
    if (!dx && !dy) return;
    pending.dx -= dx;
    pending.dy -= dy;
    sentAt = Date.now();
    say({ type: 'wheel', x: at.x, y: at.y, dx: dx, dy: dy });
  }

  function stopFling() {
    if (fling) cancelAnimationFrame(fling);
    fling = 0;
  }

  document.addEventListener('touchstart', function (event) {
    if (event.touches.length !== 1) { start = null; return; }
    event.preventDefault();
    stopFling();
    var touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, moved: false };
    last = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    velocity = { x: 0, y: 0 };
    pending = { dx: 0, dy: 0 };
  }, { passive: false });

  document.addEventListener('touchmove', function (event) {
    if (!start || event.touches.length !== 1) return;
    event.preventDefault();
    var touch = event.touches[0];
    if (!start.moved && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) < TAP_SLOP) return;
    start.moved = true;
    var at = onPage(touch);
    var now = Date.now();
    var elapsed = Math.max(1, now - last.time);
    // The finger moves the page with it, so scrolling goes the other way.
    var dx = (last.x - touch.clientX) / at.scale;
    var dy = (last.y - touch.clientY) / at.scale;
    pending.dx += dx;
    pending.dy += dy;
    velocity = { x: dx / elapsed, y: dy / elapsed };
    last = { x: touch.clientX, y: touch.clientY, time: now };
    if (now - sentAt >= SEND_EVERY) sendScroll(at);
  }, { passive: false });

  document.addEventListener('touchend', function (event) {
    if (!start) return;
    event.preventDefault();
    var touch = event.changedTouches[0];
    var at = onPage(touch);
    if (!start.moved) {
      if (at.x >= 0 && at.y >= 0 && at.x <= page.width && at.y <= page.height) {
        say({ type: 'tap', x: at.x, y: at.y });
      }
      start = null;
      return;
    }
    start = null;
    sendScroll(at);
    var previous = Date.now();
    function carryOn() {
      var now = Date.now();
      var elapsed = now - previous;
      previous = now;
      velocity.x *= Math.pow(FLING_DECAY, elapsed / 16);
      velocity.y *= Math.pow(FLING_DECAY, elapsed / 16);
      if (Math.hypot(velocity.x, velocity.y) < FLING_FROM) { fling = 0; return; }
      pending.dx += velocity.x * elapsed;
      pending.dy += velocity.y * elapsed;
      if (now - sentAt >= SEND_EVERY) sendScroll(at);
      fling = requestAnimationFrame(carryOn);
    }
    if (Math.hypot(velocity.x, velocity.y) >= FLING_FROM) fling = requestAnimationFrame(carryOn);
  }, { passive: false });

  document.addEventListener('touchcancel', function () { start = null; }, { passive: true });

  function sayLayout() {
    say({
      type: 'size',
      width: window.innerWidth,
      height: window.innerHeight,
      scale: window.devicePixelRatio || 1,
    });
  }
  window.addEventListener('resize', sayLayout);
  sayLayout();
})();
</script>
</body>
</html>`
