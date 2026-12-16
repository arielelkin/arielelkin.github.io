// Lays a mosaic around each .group. The ground is one enneagrid tiling in four
// greys, running across the whole page. A row of coloured tesserae follows each
// group's contour (a superellipse), and the rhombs are cut to fit against it.
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", root = document.documentElement;
  var ROW = {
    red: ["#d42a1e", "#c4261b", "#dd4a3c", "#b92318"],
    yellow: ["#f2b211", "#e5a508", "#f5c03c", "#d99c05"],
    blue: ["#1d5a9c", "#174c86", "#2f6cae", "#235f9f"]
  };
  // Grey for each rhomb, by its angle: 1 is 40 degrees, 2 is 80, 3 is 60 and 4 is 20.
  var GREY = { 4: "#a9a9a9", 1: "#c6c6c6", 3: "#dadada", 2: "#ebebeb" };
  // Where each of the nine grids starts. No three lines may meet at a point.
  var SHIFT = [0.137, 0.291, 0.463, 0.082, 0.374, 0.219, 0.548, 0.331, 0.055];
  var svg, frame = 0, last = "";

  function random(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function path(p) {
    var d = "M";
    for (var i = 0; i < p.length; i++) d += (i ? "L" : "") + p[i][0].toFixed(1) + " " + p[i][1].toFixed(1);
    return d + "Z";
  }
  // Keep the part of polygon p where nx*x + ny*y <= c.
  function clip(p, nx, ny, c) {
    var out = [], n = p.length;
    for (var i = 0; i < n; i++) {
      var a = p[i], b = p[(i + 1) % n], da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        var u = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      }
    }
    return out;
  }
  function centroid(p) {
    var x = 0, y = 0, s = 0;
    for (var i = 0; i < p.length; i++) {
      var a = p[i], b = p[(i + 1) % p.length], k = a[0] * b[1] - b[0] * a[1];
      s += k; x += (a[0] + b[0]) * k; y += (a[1] + b[1]) * k;
    }
    return Math.abs(s) < 1e-6 ? null : { x: x / 3 / s, y: y / 3 / s, area: Math.abs(s) / 2 };
  }

  // Shrink a convex polygon by g on every side.
  function inset(p, g) {
    var c = centroid(p), out = p;
    if (!c) return [];
    p.forEach(function (a, i) {
      var b = p[(i + 1) % p.length], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y);
      if (!l) return;
      x /= l; y /= l;
      if (x * (c.x - a[0]) + y * (c.y - a[1]) > 0) { x = -x; y = -y; }
      out = clip(out, x, y, x * a[0] + y * a[1] - g);
    });
    return out;
  }

  // Closed superellipse |x/a|^n + |y/b|^n = 1, resampled evenly by length.
  function Shape(cx, cy, a, b, n, gap) {
    this.cx = cx; this.cy = cy; this.a = a; this.b = b; this.n = n; this.gap = gap;
    var raw = [], len = [0], N = 720, i, j = 0;
    for (i = 0; i <= N; i++) {
      var t = i / N * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
      raw.push([cx + a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), cy + b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]);
      if (i) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    }
    this.len = len[N]; this.pts = [];
    for (i = 0; i < 360; i++) {
      var w = this.len * i / 360;
      while (len[j + 1] < w) j++;
      var u = (w - len[j]) / (len[j + 1] - len[j] || 1);
      this.pts.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * u, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * u]);
    }
    // Outward normals
    this.nor = this.pts.map(function (p, k, q) {
      var e = q[(k + 358) % 360], f = q[(k + 2) % 360], x = f[0] - e[0], y = f[1] - e[1], l = Math.hypot(x, y);
      return [y / l, -x / l];
    });
  }
  // Is the point inside the contour grown by d?
  Shape.prototype.holds = function (x, y, d) {
    return Math.pow(Math.abs(x - this.cx) / (this.a + d), this.n) + Math.pow(Math.abs(y - this.cy) / (this.b + d), this.n) < 1;
  };
  // Signed distance from the contour (negative inside) and the nearest sample.
  Shape.prototype.near = function (x, y, reach) {
    if (Math.abs(x - this.cx) > this.a + reach || Math.abs(y - this.cy) > this.b + reach) return null;
    var m = Infinity, k = 0, P = this.pts;
    for (var i = 0; i < 360; i += 3) {
      var d = (P[i][0] - x) * (P[i][0] - x) + (P[i][1] - y) * (P[i][1] - y);
      if (d < m) { m = d; k = i; }
    }
    for (i = k - 2; i <= k + 2; i++) {
      var q = P[(i + 360) % 360], e = (q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y);
      if (e < m) { m = e; k = (i + 360) % 360; }
    }
    return { d: (x - P[k][0]) * this.nor[k][0] + (y - P[k][1]) * this.nor[k][1] < 0 ? -Math.sqrt(m) : Math.sqrt(m), k: k };
  };
  // Point at arc length w, pushed out by d.
  Shape.prototype.at = function (w, d) {
    var f = ((w / this.len * 360) % 360 + 360) % 360, i = Math.floor(f), j = (i + 1) % 360, u = f - i;
    var p = this.pts[i], q = this.pts[j], n = this.nor[i], m = this.nor[j];
    return [p[0] + (q[0] - p[0]) * u + (n[0] + (m[0] - n[0]) * u) * d, p[1] + (q[1] - p[1]) * u + (n[1] + (m[1] - n[1]) * u) * d];
  };

  // Every line of text and every image inside an element.
  function inkBoxes(el) {
    var out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node, range = document.createRange();
    while ((node = walk.nextNode())) {
      if (!node.textContent.trim()) continue;
      range.selectNodeContents(node);
      out.push.apply(out, range.getClientRects());
    }
    el.querySelectorAll("img").forEach(function (i) { out.push(i.getBoundingClientRect()); });
    return out;
  }
  // The roundest superellipse filling the element's box that still clears its contents.
  function contour(el, margin, gap) {
    var r = el.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, a = r.width / 2, b = r.height / 2;
    var far = inkBoxes(el).map(function (q) {
      return [(Math.max(cx - q.left, q.right - cx) + margin) / a, (Math.max(cy - q.top, q.bottom - cy) + margin) / b];
    });
    for (var n = 2.5; n < 14; n += 0.1) {
      if (far.every(function (q) { return Math.pow(q[0], n) + Math.pow(q[1], n) <= 1; })) break;
    }
    return new Shape(cx + scrollX, cy + scrollY, a, b, n, gap);
  }

  // De Bruijn's dual of nine grids of parallel lines, 40 degrees apart. Every
  // crossing of two lines becomes a rhomb with an angle of 20, 40, 60 or 80 degrees.
  function enneagrid(x0, y0, x1, y1, edge, visit) {
    var N = 9, e = [], i, j, k;
    for (i = 0; i < N; i++) e.push([Math.sin(2 * Math.PI * i / N), -Math.cos(2 * Math.PI * i / N)]);
    var scale = N / 2 * edge, ox = (x0 + x1) / 2, oy = y0;
    var lo = [(x0 - ox) / scale - 1, -1], hi = [(x1 - ox) / scale + 1, (y1 - oy) / scale + 1];
    var span = e.map(function (v, n) {
      var c = [lo[0] * v[0], hi[0] * v[0]].sort(up), d = [lo[1] * v[1], hi[1] * v[1]].sort(up);
      return [Math.ceil(c[0] + d[0] - SHIFT[n]), Math.floor(c[1] + d[1] - SHIFT[n])];
    });
    for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) {
      var det = e[i][0] * e[j][1] - e[i][1] * e[j][0], turn = Math.min(j - i, N - j + i);
      for (var a = span[i][0]; a <= span[i][1]; a++) for (var b = span[j][0]; b <= span[j][1]; b++) {
        var u = a + SHIFT[i], v = b + SHIFT[j];
        var x = (u * e[j][1] - v * e[i][1]) / det, y = (v * e[i][0] - u * e[j][0]) / det;
        if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1]) continue;
        var px = 0, py = 0;
        for (k = 0; k < N; k++) {
          var m = k === i ? a : k === j ? b : Math.ceil(x * e[k][0] + y * e[k][1] - SHIFT[k]);
          px += m * e[k][0]; py += m * e[k][1];
        }
        px = ox + px * edge; py = oy + py * edge;
        var A = [e[i][0] * edge, e[i][1] * edge], B = [e[j][0] * edge, e[j][1] * edge];
        visit([[px, py], [px + A[0], py + A[1]], [px + A[0] + B[0], py + A[1] + B[1]], [px + B[0], py + B[1]]], turn);
      }
    }
  }
  function up(a, b) { return a - b; }

  function ground(groups, heads, top, width, o) {
    var paths = {}, bottom = Math.max.apply(null, groups.map(function (s) { return s.cy + s.b; })) + o.depth;
    enneagrid(0, top, width, bottom, o.edge, function (p, turn) {
      var cx = (p[0][0] + p[2][0]) / 2, cy = (p[0][1] + p[2][1]) / 2, i;
      if (cx < -o.edge || cx > width + o.edge) return;
      // Whole rhombs only along the top, the bottom and around the headings.
      if (p.some(function (q) { return q[1] < top || q[1] > bottom; })) return;
      if (heads.some(function (h) { return p.concat([[cx, cy]]).some(function (q) { return h.holds(q[0], q[1], 0); }); })) return;
      p = inset(p, o.grout / 2);
      // Cut to fit against the coloured rows.
      for (i = 0; i < groups.length && p.length > 2; i++) {
        var g = groups[i];
        if (Math.abs(cx - g.cx) > g.a + o.edge * 3 || Math.abs(cy - g.cy) > g.b + o.edge * 3) continue;
        if (p.every(function (q) { return g.holds(q[0], q[1], g.gap); })) return;
        for (var pass = 0; pass < 3; pass++) {
          var worst = 0.15, at = -1;
          p.forEach(function (q) {
            var n = g.near(q[0], q[1], o.edge * 3);
            if (n && g.gap - n.d > worst) { worst = g.gap - n.d; at = n.k; }
          });
          if (at < 0) break;
          var n = g.nor[at], z = g.pts[at];
          p = clip(p, -n[0], -n[1], -(n[0] * z[0] + n[1] * z[1] + g.gap));
          if (p.length < 3) return;
        }
      }
      var c = p.length > 2 && centroid(p);
      if (!c || c.area < 6) return;
      paths[GREY[turn]] = (paths[GREY[turn]] || "") + path(p);
    });
    return paths;
  }

  function coloured(shape, colours, o, paths) {
    var rnd = random(Math.round(shape.len)), n = Math.round(shape.len / (o.tess * 1.12 + o.grout)), w = shape.len / n, cuts = [], i;
    for (i = 0; i < n; i++) cuts.push((i + (rnd() - 0.5) * 0.26) * w);
    cuts.push(cuts[0] + shape.len);
    for (i = 0; i < n; i++) {
      var a = cuts[i] + o.grout / 2, b = cuts[i + 1] - o.grout / 2, c = colours[Math.floor(rnd() * colours.length)];
      paths[c] = (paths[c] || "") + path([shape.at(a, o.tess), shape.at(b, o.tess), shape.at(b, 0), shape.at(a, 0)]);
    }
  }

  function draw() {
    frame = 0;
    var groups = [].slice.call(document.querySelectorAll(".groups[data-stone] > .group")).filter(function (g) { return g.offsetWidth; });
    if (!groups.length) return;
    var width = root.clientWidth, narrow = width <= 700;
    var o = narrow ? { tess: 8, grout: 1.2, edge: 20, depth: 60 } : { tess: 13, grout: 1.8, edge: 36, depth: 130 };
    var clear = [].slice.call(document.querySelectorAll("[data-clear]"));
    var sign = width + "|" + groups.concat(clear).map(function (g) {
      var r = g.getBoundingClientRect();
      return [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round).join();
    }).join("|");
    if (sign === last) return;
    last = sign;
    if (!svg) {
      svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", "mosaic");
      svg.setAttribute("aria-hidden", "true");
      document.body.appendChild(svg);
    }
    var paths = {}, shapes = groups.map(function (g) {
      var s = contour(g, narrow ? 7 : 12, o.tess + o.grout);
      s.row = ROW[g.parentNode.dataset.stone] || ROW.red;
      return s;
    });
    var heads = clear.map(function (h) {
      var r = h.getBoundingClientRect(), px = narrow ? 16 : 34, py = narrow ? 13 : 22;
      return new Shape((r.left + r.right) / 2 + scrollX, (r.top + r.bottom) / 2 + scrollY, r.width / 2 + px, r.height / 2 + py, 3, 0);
    });
    var intro = document.querySelector("[data-ground-below]");
    var stones = ground(shapes, heads, intro ? intro.getBoundingClientRect().bottom + scrollY + (narrow ? 10 : 30) : 0, width, o);
    shapes.forEach(function (s) { coloured(s, s.row, o, paths); });
    svg.setAttribute("width", width);
    svg.setAttribute("height", Math.ceil(Math.max.apply(null, shapes.map(function (s) { return s.cy + s.b; })) + o.depth));
    svg.innerHTML = [stones, paths].map(function (set) {
      return Object.keys(set).map(function (c) { return '<path fill="' + c + '" d="' + set[c] + '"/>'; }).join("");
    }).join("");
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(draw); }

  root.classList.add("mosaic-on");
  schedule();
  addEventListener("load", schedule);
  addEventListener("resize", schedule);
  if (document.fonts) document.fonts.ready.then(function () { last = ""; schedule(); });
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(schedule);
    document.querySelectorAll(".groups[data-stone] > .group").forEach(function (g) { ro.observe(g); });
    ro.observe(document.body);
  }
})();