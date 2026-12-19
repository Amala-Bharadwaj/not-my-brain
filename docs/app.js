const NS = "http://www.w3.org/2000/svg";
const COLORS = { left: "#e0532f", right: "#11807f", others: "#b8861f", own: "#3b3a8f", ink: "#1c1a17", muted: "#8b8479" };
const KS = [0, 4, 10, 20, 30];
const pct = x => `${Math.round(x * 100)}%`;

let data, vols, thr, current, patternIdx = 0;

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function text(parent, x, y, s, attrs = {}) {
  const t = el("text", { x, y, ...attrs }, parent);
  t.textContent = s;
  return t;
}

function group(v) {
  const w = v.within >= thr, c = v.cross >= thr;
  if (w && c) return "both";
  if (w) return "own";
  if (c) return "others";
  return "neither";
}

const GROUPS = {
  both: { color: COLORS.ink, label: "Both work" },
  own: { color: COLORS.own, label: "Only trained on themselves" },
  others: { color: COLORS.others, label: "Only trained on others" },
  neither: { color: "#b9b2a6", label: "Neither beats chance" },
};

function drawHead() {
  const cv = document.getElementById("head");
  const ctx = cv.getContext("2d");
  const W = cv.width, cx = W / 2, cy = W / 2 + 8;
  const xy = data.xy;
  const maxN = Math.max(...xy.map(([x, y]) => Math.hypot(x, y)));
  const s = (W / 2 - 34) / maxN;
  const vals = current.pattern[patternIdx].map(Math.abs);
  ctx.clearRect(0, 0, W, W);

  const N = 120, step = (2 * maxN) / N;
  const img = ctx.createImageData(N, N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const px = -maxN + (j + 0.5) * step, py = maxN - (i + 0.5) * step;
      if (Math.hypot(px, py) > maxN) continue;
      let num = 0, den = 0;
      for (let k = 0; k < xy.length; k++) {
        const d2 = (xy[k][0] - px) ** 2 + (xy[k][1] - py) ** 2 + 1e-4;
        const w = 1 / (d2 * d2);
        num += w * vals[k];
        den += w;
      }
      const [r, g, b] = ramp(num / den);
      const o = (i * N + j) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  const off = document.createElement("canvas");
  off.width = off.height = N;
  off.getContext("2d").putImageData(img, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, maxN * s, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(off, cx - maxN * s, cy - maxN * s, 2 * maxN * s, 2 * maxN * s);
  ctx.restore();

  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 0.12 * s, cy - 0.99 * s);
  ctx.lineTo(cx, cy - 1.14 * s);
  ctx.lineTo(cx + 0.12 * s, cy - 0.99 * s);
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * 1.04 * s, cy, 0.06 * s, 0.16 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.font = "600 13px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  data.channels.forEach((name, k) => {
    const x = cx + xy[k][0] * s, y = cy - xy[k][1] * s;
    const key = name === "C3" || name === "C4" || name === "Cz";
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.arc(x, y, key ? 5 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    if (key) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#fbf8f2";
      ctx.strokeText(name, x, y - 10);
      ctx.fillText(name, x, y - 10);
    }
  });
  ctx.textAlign = "left";
  ctx.font = "12px JetBrains Mono, monospace";
  ctx.fillStyle = COLORS.muted;
  ctx.fillText("left", 8, cy + 4);
  ctx.textAlign = "right";
  ctx.fillText("right", W - 8, cy + 4);
}

function ramp(t) {
  const stops = [[251, 248, 242], [244, 196, 160], [224, 83, 47], [120, 30, 20]];
  const x = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2), f = x - i;
  return stops[i].map((a, k) => Math.round(a + (stops[i + 1][k] - a) * f));
}

function drawMu() {
  const svg = document.getElementById("mu");
  svg.innerHTML = "";
  const { left, right } = current.erd;
  const all = [...left, ...right, 0];
  const lo = Math.min(-1, ...all) * 1.15, hi = Math.max(0.5, ...all) * 1.15;
  const y = v => 20 + ((hi - v) / (hi - lo)) * 120;
  el("line", { x1: 40, x2: 450, y1: y(0), y2: y(0), stroke: COLORS.ink, "stroke-width": 1.5 }, svg);
  text(svg, 4, y(0) + 4, "0 dB");
  const groups = [["C3", "left hemisphere", 0, 90], ["C4", "right hemisphere", 1, 270]];
  for (const [name, hemi, idx, gx] of groups) {
    [["left", left[idx]], ["right", right[idx]]].forEach(([hand, v], j) => {
      const x = gx + j * 64;
      const top = Math.min(y(0), y(v)), h = Math.abs(y(v) - y(0));
      el("rect", { x, y: top, width: 52, height: Math.max(h, 1), fill: COLORS[hand], rx: 2 }, svg);
      text(svg, x + 26, v < 0 ? top + h + 14 : top - 5, `${v > 0 ? "+" : ""}${v.toFixed(1)}`, { "text-anchor": "middle" });
    });
    text(svg, gx + 58, 164, `${name}, ${hemi}`, { "text-anchor": "middle", "font-weight": 600 });
  }
  const lg = el("g", { transform: "translate(40,-34)" }, svg);
  el("rect", { x: 0, y: 0, width: 10, height: 10, fill: COLORS.left }, lg);
  text(lg, 14, 9, "imagine left fist");
  el("rect", { x: 170, y: 0, width: 10, height: 10, fill: COLORS.right }, lg);
  text(lg, 184, 9, "imagine right fist");

  const textbook = right[0] < left[0] && left[1] < right[1];
  const half = right[0] < left[0] || left[1] < right[1];
  const rose = [...left, ...right].every(v => v > 0);
  document.getElementById("mu-caption").textContent = textbook && rose
    ? `Volunteer ${current.id}'s mu rhythm got stronger, not quieter, during imagery. It rose less on the side opposite each imagined fist, so a left-right difference is still there.`
    : textbook
    ? `Volunteer ${current.id} shows the textbook pattern: each imagined fist quiets the mu rhythm more on the opposite side of the head.`
    : half
      ? `Volunteer ${current.id} shows the textbook crossover on one side only, so the two imagined fists look less different to the classifier.`
      : `Volunteer ${current.id} does not show the textbook crossover. Left and right imagery change the mu rhythm in a way the standard picture does not predict.`;
}

function drawAcc() {
  const box = document.getElementById("acc");
  const others = vols.length - 1;
  const rows = [
    [`Trained on their own ${current.n} trials`, current.within, COLORS.own],
    [`Trained on ${others} other people`, current.cross, COLORS.others],
  ];
  if (!box.children.length) {
    box.innerHTML = rows.map(() => `<div class="row"><span class="label"></span><span class="num"></span><div class="bar"><div class="fill"></div><div class="thr"></div></div></div>`).join("");
  }
  [...box.children].forEach((row, i) => {
    const [label, v, color] = rows[i];
    row.querySelector(".label").textContent = label;
    row.querySelector(".num").textContent = pct(v);
    row.querySelector(".num").style.color = color;
    const fill = row.querySelector(".fill");
    fill.style.background = color;
    fill.style.width = pct(v);
    row.querySelector(".thr").style.left = `${thr * 100}%`;
  });
  const g = group(current);
  const msg = {
    both: "Both work. For this brain, an interface built from other people is already usable.",
    own: "Only the personal interface works. Built from other people, it is no better than a coin flip for this brain.",
    others: "Other people's data beats this person's own trials. Their own recording is too short or too noisy to learn from alone.",
    neither: "Neither works. With this method and this much data, this person's two imagined fists cannot be told apart above chance.",
  }[g];
  const v = document.getElementById("verdict");
  v.textContent = msg;
  v.style.borderColor = GROUPS[g].color;
}

function drawCurve() {
  const svg = document.getElementById("curve");
  svg.innerHTML = "";
  const k = KS[+document.getElementById("k").value];
  const X = i => 50 + i * 95;
  const Y = v => 15 + ((1 - v) / 0.7) * 160;
  for (const v of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]) {
    el("line", { x1: 46, x2: 440, y1: Y(v), y2: Y(v), stroke: "rgba(28,26,23,0.08)" }, svg);
    text(svg, 6, Y(v) + 4, pct(v), { fill: COLORS.muted });
  }
  el("line", { x1: 46, x2: 440, y1: Y(0.5), y2: Y(0.5), stroke: COLORS.ink, "stroke-dasharray": "4 4" }, svg);
  text(svg, 438, Y(0.5) - 5, "coin flip", { "text-anchor": "end", fill: COLORS.muted });
  KS.forEach((kk, i) => text(svg, X(i), 196, `${kk}`, { "text-anchor": "middle", fill: COLORS.muted }));
  const series = [
    ["others + you", COLORS.others, KS.map((kk, i) => [i, current.mix[kk]])],
    ["you only", COLORS.own, KS.map((kk, i) => [i, current.own[kk]]).filter(([, v]) => v != null)],
  ];
  const ki = KS.indexOf(k);
  series.forEach(([name, color], j) => {
    el("line", { x1: 60 + j * 150, x2: 84 + j * 150, y1: -22, y2: -22, stroke: color, "stroke-width": 3 }, svg);
    text(svg, 90 + j * 150, -18, name, { fill: color, "font-weight": 600 });
  });
  for (const [name, color, pts] of series) {
    el("path", { d: pts.map(([i, v], j) => `${j ? "L" : "M"}${X(i)},${Y(v)}`).join(""), fill: "none", stroke: color, "stroke-width": 3 }, svg);
    for (const [i, v] of pts) el("circle", { cx: X(i), cy: Y(v), r: i === ki ? 7 : 4, fill: i === ki ? color : "#fbf8f2", stroke: color, "stroke-width": 2.5 }, svg);
  }
  el("line", { x1: X(ki), x2: X(ki), y1: 10, y2: 178, stroke: COLORS.ink, "stroke-width": 1, opacity: 0.35 }, svg);
  const mix = current.mix[k], own = current.own[k];
  document.getElementById("curve-caption").textContent = k === 0
    ? `With none of their own trials, the interface built from others scores ${pct(mix)} on this volunteer.`
    : `With ${k} of their own trials added to everyone else's, it scores ${pct(mix)}.` + (own != null ? ` Trained on those ${k} trials alone, ${pct(own)}.` : " Four trials are too few to train a personal model alone.");
}

function drawScatter(first) {
  const svg = document.getElementById("scatter");
  svg.innerHTML = "";
  const lo = 0.2, hi = 1.02;
  const X = v => 54 + ((v - lo) / (hi - lo)) * 450;
  const Y = v => 466 - ((v - lo) / (hi - lo)) * 450;
  el("rect", { x: X(lo), y: Y(hi), width: X(thr) - X(lo), height: Y(lo) - Y(hi), fill: "rgba(28,26,23,0.05)" }, svg);
  el("rect", { x: X(lo), y: Y(thr), width: X(hi) - X(lo), height: Y(lo) - Y(thr), fill: "rgba(28,26,23,0.05)" }, svg);
  for (const v of [0.2, 0.4, 0.6, 0.8, 1.0]) {
    text(svg, X(v), 488, pct(v), { "text-anchor": "middle", fill: COLORS.muted });
    text(svg, 46, Y(v) + 4, pct(v), { "text-anchor": "end", fill: COLORS.muted });
  }
  el("line", { x1: X(lo), y1: Y(lo), x2: X(hi), y2: Y(hi), stroke: COLORS.ink, "stroke-dasharray": "5 5", opacity: 0.5 }, svg);
  text(svg, X(0.97), Y(0.97) + 16, "equal", { "text-anchor": "end", fill: COLORS.muted });
  text(svg, 279, 512, `trained on ${vols.length - 1} other people`, { "text-anchor": "middle", "font-weight": 600 });
  text(svg, 0, 0, "trained on themselves", { "text-anchor": "middle", "font-weight": 600, transform: `translate(12,${Y(0.6)}) rotate(-90)` });
  text(svg, X(thr) - 4, Y(lo) - 8, "chance line", { fill: COLORS.muted, "text-anchor": "end" });
  const order = [...vols].sort((a, b) => a.within - b.within);
  order.forEach((v, i) => {
    const sel = v.id === current.id;
    const c = el("circle", { cx: X(v.cross), cy: Y(v.within), r: sel ? 9 : 5.5, fill: GROUPS[group(v)].color, opacity: sel ? 1 : 0.8, class: "dot", tabindex: -1 }, svg);
    const title = el("title", {}, c);
    title.textContent = `Volunteer ${v.id}: ${pct(v.within)} on themselves, ${pct(v.cross)} from others`;
    c.addEventListener("click", () => select(v.id));
    if (first && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      c.style.opacity = 0;
      setTimeout(() => (c.style.transition = "opacity 0.4s", c.style.opacity = sel ? 1 : 0.8), 300 + i * 12);
    }
  });
  const sv = current;
  const ring = el("circle", { cx: X(sv.cross), cy: Y(sv.within), r: 15, fill: "none", stroke: COLORS.left, "stroke-width": 2.5 }, svg);
  const lab = text(svg, X(sv.cross) + (sv.cross > 0.8 ? -20 : 20), Y(sv.within) + 5, `#${sv.id}`, { "font-weight": 600, fill: COLORS.left, "text-anchor": sv.cross > 0.8 ? "end" : "start", "paint-order": "stroke", stroke: "#fbf8f2", "stroke-width": 4 });
  ring.parentNode.appendChild(lab);
}

function drawCounts() {
  const n = { both: 0, own: 0, others: 0, neither: 0 };
  vols.forEach(v => n[group(v)]++);
  document.getElementById("counts").innerHTML = Object.entries(GROUPS)
    .map(([k, g]) => `<div style="border-left:5px solid ${g.color}"><b>${n[k]}</b>${g.label}</div>`).join("");
}

function select(id) {
  current = vols.find(v => v.id === id) || vols[0];
  document.getElementById("vol").value = current.id;
  history.replaceState(null, "", `#v=${current.id}`);
  drawHead();
  drawMu();
  drawAcc();
  drawCurve();
  drawScatter(false);
}

function step(d) {
  const i = vols.findIndex(v => v.id === current.id);
  select(vols[(i + d + vols.length) % vols.length].id);
}

async function main() {
  data = await (await fetch("data.json")).json();
  vols = data.volunteers;
  thr = data.summary.chance_threshold;
  document.getElementById("nvol").textContent = vols.length;
  document.querySelectorAll(".nothers").forEach(e => (e.textContent = vols.length - 1));
  const sel = document.getElementById("vol");
  sel.innerHTML = vols.map(v => `<option value="${v.id}">#${v.id}</option>`).join("");
  sel.addEventListener("change", e => select(+e.target.value));
  document.getElementById("prev").onclick = () => step(-1);
  document.getElementById("next").onclick = () => step(1);
  document.getElementById("random").onclick = () => select(vols[Math.floor(Math.random() * vols.length)].id);
  document.getElementById("k").addEventListener("input", drawCurve);
  document.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => {
    patternIdx = +b.dataset.p;
    document.querySelectorAll(".seg button").forEach(x => x.classList.toggle("on", x === b));
    drawHead();
  }));
  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft") step(-1);
  });
  const fromHash = +(location.hash.match(/v=(\d+)/) || [])[1];
  current = vols.find(v => v.id === fromHash) || vols.find(v => v.id === 53) || vols[0];
  sel.value = current.id;
  drawHead();
  drawMu();
  drawAcc();
  drawCurve();
  drawScatter(true);
  drawCounts();
}

main();
