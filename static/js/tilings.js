// Draws each group of .tile boxes as a tiling: the boxes' shared edges are
// replaced by rhombic, wavy or scalloped edges, the way a tiling artist deforms
// a square grid. On the homepage, lines of tesserae join one tiling to the next.
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var root = document.documentElement;
  var svg, frame = 0;

  function el(name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function r1(v) { return Math.round(v * 10) / 10; }

  // Snap nearly equal coordinates together so neighbouring boxes share edges.
  function snapper() {
    var seen = [];
    return function (v) {
      for (var i = 0; i < seen.length; i++) if (Math.abs(seen[i] - v) < 3) return seen[i];
      seen.push(v);
      return v;
    };
  }

  function geometry(group) {
    var sx = snapper(), sy = snapper(), boxes = [];
    Array.prototype.forEach.call(group.children, function (tile) {
      if (!tile.classList.contains("tile") || getComputedStyle(tile).visibility === "hidden") return;
      var r = tile.getBoundingClientRect();
      if (!r.width || !r.height) return;
      boxes.push({
        x0: sx(r.left + scrollX), y0: sy(r.top + scrollY),
        x1: sx(r.right + scrollX), y1: sy(r.bottom + scrollY)
      });
    });
    var corners = [];
    boxes.forEach(function (b) {
      corners.push([b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]);
    });
    // Split every side at the corners lying on it, then keep each piece once.
    var edges = {};
    function side(a, b) {
      var axis = a[0] === b[0] ? 1 : 0, cut = [a, b];
      corners.forEach(function (c) {
        if (c[1 - axis] === a[1 - axis] && c[axis] > a[axis] && c[axis] < b[axis]) cut.push(c);
      });
      cut.sort(function (p, q) { return p[axis] - q[axis]; });
      for (var i = 1; i < cut.length; i++) {
        var p = cut[i - 1], q = cut[i];
        if (p[axis] === q[axis]) continue;
        var key = p.join() + " " + q.join();
        if (!edges[key]) edges[key] = { a: p, b: q };
      }
    }
    boxes.forEach(function (b) {
      side([b.x0, b.y0], [b.x1, b.y0]); side([b.x0, b.y1], [b.x1, b.y1]);
      side([b.x0, b.y0], [b.x0, b.y1]); side([b.x1, b.y0], [b.x1, b.y1]);
    });
    var rows = [];
    boxes.forEach(function (b) {
      [b.y0, b.y1].forEach(function (y) { if (rows.indexOf(y) < 0) rows.push(y); });
    });
    rows.sort(function (p, q) { return p - q; });
    return {
      corners: corners,
      edges: Object.keys(edges).map(function (k) { return edges[k]; }),
      rows: rows,
      box: boxes.reduce(function (m, b) {
        return { x0: Math.min(m.x0, b.x0), y0: Math.min(m.y0, b.y0), x1: Math.max(m.x1, b.x1), y1: Math.max(m.y1, b.y1) };
      }, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity })
    };
  }

  // Each family maps a grid edge, given by its ends, to SVG path data.
  // Ends never move except in "rhomb", which shears whole rows of vertices,
  // so every family still closes up into a tiling.
  var families = {
    rhomb: function (g, unit) {
      var k = unit * 1.1;
      var shift = function (p) { return [p[0] + (g.rows.indexOf(p[1]) % 2 ? k : -k), p[1]]; };
      return {
        vertex: shift,
        edge: function (a, b) {
          var p = shift(a), q = shift(b);
          return "M" + r1(p[0]) + " " + r1(p[1]) + "L" + r1(q[0]) + " " + r1(q[1]);
        }
      };
    },
    wave: function (g, unit) {
      return {
        vertex: function (p) { return p; },
        edge: function (a, b) {
          var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
          var amp = Math.min(len * 0.22, unit * 3.2), nx = -dy / len * amp, ny = dx / len * amp;
          return "M" + a[0] + " " + a[1] +
            "C" + r1(a[0] + dx / 3 + nx) + " " + r1(a[1] + dy / 3 + ny) + " " +
            r1(a[0] + 2 * dx / 3 - nx) + " " + r1(a[1] + 2 * dy / 3 - ny) + " " + b[0] + " " + b[1];
        }
      };
    },
    scallop: function (g, unit) {
      return {
        vertex: function (p) { return p; },
        edge: function (a, b) {
          var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
          var bulge = Math.min(len * 0.1, unit * 1.3) * 2;
          // Horizontal edges bulge down, vertical edges bulge right: fish scales.
          var nx = dy ? bulge : 0, ny = dy ? 0 : bulge;
          return "M" + a[0] + " " + a[1] +
            "Q" + r1(a[0] + dx / 2 + nx) + " " + r1(a[1] + dy / 2 + ny) + " " + b[0] + " " + b[1];
        }
      };
    }
  };

  // A line of small square tesserae laid along a curve, as in opus vermiculatum.
  function tesserae(p0, p1, swing, colour, narrowSize) {
    var d = (p1[1] - p0[1]) * 0.42;
    var c0 = [p0[0] + swing, p0[1] + d], c1 = [p1[0] + swing, p1[1] - d];
    var at = function (t) {
      var u = 1 - t;
      return [0, 1].map(function (i) {
        return u * u * u * p0[i] + 3 * u * u * t * c0[i] + 3 * u * t * t * c1[i] + t * t * t * p1[i];
      });
    };
    var pts = [], length = 0, prev = p0;
    for (var i = 0; i <= 400; i++) {
      var p = at(i / 400);
      length += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      pts.push({ p: p, s: length });
      prev = p;
    }
    var g = el("g", { fill: colour }), size = narrowSize, step = narrowSize * 1.5;
    var count = Math.floor(length / step), j = 0;
    for (var n = 1; n < count; n++) {
      var want = n * length / count;
      while (pts[j + 1] && pts[j + 1].s < want) j++;
      var a = pts[Math.max(j - 1, 0)].p, b = pts[Math.min(j + 1, 400)].p, c = pts[j].p;
      var angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      g.appendChild(el("rect", {
        x: -size / 2, y: -size / 2, width: size, height: size,
        transform: "translate(" + r1(c[0]) + " " + r1(c[1]) + ") rotate(" + r1(angle) + ")"
      }));
    }
    return g;
  }

  function draw() {
    frame = 0;
    var groups = document.querySelectorAll(".tiles[data-tiling]");
    if (!groups.length) return;
    if (!svg) {
      svg = el("svg", { class: "tiling-lines", "aria-hidden": "true", focusable: "false" });
      document.body.appendChild(svg);
    }
    svg.textContent = "";
    svg.setAttribute("width", 0);
    svg.setAttribute("height", 0);
    var narrow = innerWidth <= 900, unit = narrow ? 9 : 20, ends = [];
    var lines = el("g", { fill: "none", stroke: "#161616", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" });
    svg.appendChild(lines);
    Array.prototype.forEach.call(groups, function (group) {
      var g = geometry(group), make = families[group.dataset.tiling];
      if (!make || !g.edges.length) return;
      var f = make(g, unit), d = "";
      g.edges.forEach(function (e) { d += f.edge(e.a, e.b); });
      lines.appendChild(el("path", { d: d }));
      // The outermost corners actually occupied on the top and bottom rows.
      var row = function (y) {
        var xs = g.corners.filter(function (c) { return c[1] === y; }).map(function (c) { return c[0]; });
        return [f.vertex([Math.min.apply(null, xs), y]), f.vertex([Math.max.apply(null, xs), y])];
      };
      ends.push({ group: group, top: row(g.box.y0), bottom: row(g.box.y1) });
    });
    // Join consecutive homepage tilings, weaving down the right then the left.
    var home = ends.filter(function (e) { return e.group.closest(".home-section"); });
    var margin = home.length ? home[0].group.getBoundingClientRect().left : 0;
    var swing = Math.max(Math.min(margin * 0.85, 60), 14);
    var colours = ["#d42a1e", "#1d5a9c", "#f2b211"];
    for (var i = 1; i < home.length; i++) {
      var side = (i - 1) % 2 ? 0 : 1;
      svg.insertBefore(tesserae(home[i - 1].bottom[side], home[i].top[side], side ? swing : -swing, colours[(i - 1) % 3], narrow ? 7 : 11), lines);
    }
    svg.setAttribute("width", document.documentElement.scrollWidth);
    svg.setAttribute("height", document.documentElement.scrollHeight);
    root.classList.add("tiled");
  }

  function schedule() { if (!frame) frame = requestAnimationFrame(draw); }

  root.classList.add("tiling");
  schedule();
  addEventListener("load", schedule);
  if (document.fonts) document.fonts.ready.then(schedule);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(schedule);
    document.querySelectorAll(".tiles[data-tiling], .tiles[data-tiling] > .tile").forEach(function (g) { ro.observe(g); });
    ro.observe(document.body);
  } else {
    addEventListener("resize", schedule);
  }
})();
