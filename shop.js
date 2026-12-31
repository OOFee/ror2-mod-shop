// Puts the download together in the browser: the installer, the mod file and the list of picks, in one zip.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Uncompressed zip. files: [{ name, bytes, run }]; names are plain English letters only.
function makeZip(files, now = new Date()) {
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const parts = [], list = [];
  let offset = 0;
  const record = fields => {
    const view = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
    let at = 0;
    for (const [size, value] of fields) { size === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true); at += size; }
    return new Uint8Array(view.buffer);
  };
  for (const { name, bytes, run } of files) {
    const label = new TextEncoder().encode(name);
    const shared = [[2, 0], [2, 0], [2, time], [2, date], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, label.length], [2, 0]];
    const head = record([[4, 0x04034b50], [2, 20], ...shared]);
    // Marked as made on Unix, so the Mac installer stays runnable.
    const mode = ((run ? 0o100755 : 0o100644) << 16) >>> 0;
    list.push(record([[4, 0x02014b50], [2, (3 << 8) | 20], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, mode], [4, offset]]), label);
    parts.push(head, label, bytes);
    offset += head.length + label.length + bytes.length;
  }
  const size = list.reduce((n, p) => n + p.length, 0);
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
  return new Blob([...parts, ...list, end], { type: "application/zip" });
}

function picksText(picks) {
  return ["# Mods ticked in the mod shop. One name per line.", ...picks, ""].join("\r\n");
}

async function buildDownload(stock, system, picks) {
  const folder = `RoR2 Mods v${stock.version}/`;
  const files = await Promise.all(stock.files.filter(f => !f.only || f.only === system).map(async f => {
    // The fingerprint keeps an old copy in the browser's memory from being mixed with new files.
    const answer = await fetch(`stock/${f.name.split("/").map(encodeURIComponent).join("/")}?${f.print}`);
    if (!answer.ok) throw new Error(`${f.name}: ${answer.status}`);
    return { name: folder + f.name, bytes: new Uint8Array(await answer.arrayBuffer()), run: f.name.endsWith(".command") };
  }));
  files.push({ name: folder + "files/picks.txt", bytes: new TextEncoder().encode(picksText(picks)) });
  return makeZip(files);
}

// iPads say they are Macs, but have a touch screen.
function guessSystem(nav) {
  const agent = nav.userAgent;
  if (/Android|iPhone|iPad|Mobile/.test(agent) || (/Macintosh/.test(agent) && nav.maxTouchPoints > 1)) return "phone";
  if (/Windows/.test(agent)) return "windows";
  if (/Macintosh/.test(agent)) return "mac";
  return "other";
}

if (typeof document !== "undefined") start();

async function start() {
  const $ = id => document.getElementById(id);
  const remember = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, value) { try { localStorage.setItem(key, value); } catch { /* private window */ } } };
  const say = text => { $("status").textContent = text; };
  let stock, mods;
  try {
    [stock, mods] = await Promise.all(["stock.json", "mods.json"].map(async f => {
      const answer = await fetch(f, { cache: "no-cache" });
      if (!answer.ok) throw new Error(f);
      return answer.json();
    }));
  } catch {
    say("The list of mods didn't load. Check your connection and reload the page.");
    return;
  }
  const last = (remember.get("picks") || "").split(",");
  for (const mod of mods) {
    const tile = $("tile").content.firstElementChild.cloneNode(true);
    if (mod.size) tile.classList.add(mod.size);
    const box = tile.querySelector("input");
    box.value = mod.pick;
    box.checked = last.includes(mod.pick);
    tile.querySelector(".name").textContent = mod.name;
    tile.querySelector(".text").textContent = mod.text;
    for (const part of ["but", "tag"]) {
      if (mod[part]) tile.querySelector(`.${part}`).textContent = mod[part]; else tile.querySelector(`.${part}`).remove();
    }
    const pictures = tile.querySelector(".icon");
    for (const state of ["on", "off"]) {
      const img = document.createElement("img");
      img.src = mod.svg ? `${mod.svg}-${state}.svg` : `icons/${mod.icon}-${state}.png`;
      img.alt = "";
      img.className = state;
      pictures.append(img);
    }
    $(mod.group).append(tile);
  }
  for (const spot of document.querySelectorAll("[data-version]")) spot.textContent = stock.version;

  const boxes = [...document.querySelectorAll(".mod input")];
  const system = () => document.querySelector("input[name=system]:checked")?.value;
  const groupBoxes = button => boxes.filter(b => $(button.dataset.all).contains(b));
  const picks = () => boxes.filter(b => b.checked).map(b => b.value);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let lastCount = 0, ready = false;

  // Swaps the words in one part of the button: old ones roll out, new ones roll in, and the space between eases to fit.
  const roll = (slot, text, up) => {
    const before = slot.querySelector("span:not(.old)");
    if ((before?.textContent ?? "") === text) return;
    const from = slot.getBoundingClientRect().width;
    // Fast ticking: whatever was still rolling finishes at once.
    for (const running of slot.getAnimations({ subtree: true })) running.cancel();
    slot.querySelectorAll(".old").forEach(o => o.remove());
    const next = document.createElement("span");
    next.textContent = text;
    slot.append(next);
    if (!before) { if (!ready || calm.matches) return; } else before.className = "old";
    const to = next.getBoundingClientRect().width;
    if (!ready || calm.matches) { before.remove(); return; }
    const timing = { duration: 280, easing: "cubic-bezier(.2,.8,.3,1)" };
    const away = up ? 100 : -100;
    slot.animate([{ width: `${from}px` }, { width: `${to}px` }], timing);
    next.animate([{ transform: `translateY(${away}%)` }, { transform: "none" }], timing);
    if (before) before.animate([{ transform: "none" }, { transform: `translateY(${-away}%)` }], timing).finished.then(() => before.remove(), () => {});
  };

  // Moves the highlight behind the chosen computer.
  const slide = () => {
    const chosen = document.querySelector("input[name=system]:checked")?.parentElement, mark = document.querySelector(".pick i");
    if (!chosen) return;
    if (!mark.offsetWidth || !ready) {
      mark.style.transition = "none";
      requestAnimationFrame(() => requestAnimationFrame(() => { mark.style.transition = ""; }));
    }
    mark.style.width = `${chosen.offsetWidth}px`;
    mark.style.transform = `translateX(${chosen.offsetLeft}px)`;
  };
  new ResizeObserver(slide).observe(document.querySelector(".pick"));

  const update = () => {
    const count = picks().length;
    remember.set("picks", picks().join(","));
    $("count").textContent = count ? `${count} of ${boxes.length} ticked` : "Nothing ticked";
    for (const button of document.querySelectorAll("[data-all]")) {
      const inside = groupBoxes(button), full = inside.every(b => b.checked);
      button.textContent = `${full ? "Untick" : "Tick"} these ${inside.length}`;
    }
    $("all").textContent = count === boxes.length ? "Untick all" : "Tick all";
    const what = count ? ` ${count} mod${count === 1 ? "" : "s"}` : "";
    const where = { windows: " for Windows", mac: " for Mac" }[system()] || "";
    $("download").setAttribute("aria-label", `Download${what}${where}`);
    roll($("roll-count"), what, count >= lastCount);
    roll($("roll-system"), where, system() === "mac");
    lastCount = count;
    slide();
    for (const guide of document.querySelectorAll("[data-guide]")) guide.hidden = guide.dataset.guide !== (system() || "windows");
  };
  const guess = guessSystem(navigator);
  const wanted = remember.get("system") || guess;
  const radio = document.querySelector(`input[name=system][value="${wanted}"]`);
  if (radio) radio.checked = true;
  if (guess === "phone") $("phone").hidden = false;

  document.addEventListener("change", e => {
    say("");
    if (e.target.name === "system") remember.set("system", e.target.value);
    update();
  });
  $("all").addEventListener("click", () => {
    const on = picks().length < boxes.length;
    for (const box of boxes) box.checked = on;
    say("");
    update();
  });
  for (const button of document.querySelectorAll("[data-all]")) button.addEventListener("click", () => {
    const inside = groupBoxes(button), on = !inside.every(b => b.checked);
    for (const box of inside) box.checked = on;
    say("");
    update();
  });
  $("download").addEventListener("click", async () => {
    if (!picks().length) { say("Tick at least one mod first."); return; }
    if (!system()) { say("Choose Windows or Mac first."); return; }
    $("download").disabled = true;
    say("Packing your mods...");
    try {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await buildDownload(stock, system(), picks()));
      link.download = `RoR2 Mods v${stock.version} ${system() === "mac" ? "Mac" : "Windows"}.zip`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      say("Downloaded. Now follow the install steps.");
      $("install").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
    } catch {
      say("The download didn't finish. Check your connection and try again.");
    }
    $("download").disabled = false;
  });
  update();
  ready = true;
}
