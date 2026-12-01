const SVG_NS = "http://www.w3.org/2000/svg";
const NODE_RADIUS = 26;

const state = {
  nodes: [], // id target x y
  edges: [], // id from to
};

// classroom presets
const PRESETS = {
  classic4:  { targets: [1, 2, 3, 4], noLoops: false, connected: false },
  odd2:      { targets: [1, 2], noLoops: false, connected: false },
  disjoint4: { targets: [1, 1, 1, 1], noLoops: false, connected: true },
  star4:     { targets: [3, 1, 1, 1], noLoops: false, connected: true },
  noloop3:   { targets: [4, 1, 1], noLoops: true, connected: false },
};

// references
const board = document.getElementById("board");
const nodesLayer = document.getElementById("nodes-layer");
const edgesLayer = document.getElementById("edges-layer");
const dotCountInput = document.getElementById("dot-count");
const customDotsInput = document.getElementById("custom-dots");
const applyCustomBtn = document.getElementById("btn-apply-custom");
const presetSelect = document.getElementById("preset-select");
const toggleNoLoops = document.getElementById("toggle-no-loops");
const toggleConnected = document.getElementById("toggle-connected");
const impossibleBtn = document.getElementById("btn-impossible");
const clearBtn = document.getElementById("btn-clear");
const statusBanner = document.getElementById("status-banner");

const instructionsBox = document.getElementById("instructions-box");
const instructionsBtn = document.getElementById("btn-instructions");
const newPuzzleBtn = document.getElementById("btn-new-puzzle");
const instructionsModal = document.getElementById("instructions-modal");
const modalCancelBtn = document.getElementById("btn-modal-cancel");
const modalConfirmBtn = document.getElementById("btn-modal-confirm");

let nextEdgeId = 1;
let selectedNodeId = null;
let movingNodeId = null;
let instructionsVisible = false;
let hasCelebrated = false;

// svg elements helper
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val);
  }
  return el;
}

// fire confetti burst once per solve
function launchConfetti() {
  if (hasCelebrated || typeof confetti !== "function") return;
  hasCelebrated = true;
  confetti({
    particleCount: 90,
    spread: 70,
    origin: { y: 0.65 },
  });
}

// separate instructions box toggle
function setInstructionsVisible(visible) {
  instructionsVisible = visible;
  instructionsBox.classList.toggle("hidden", !visible);
  instructionsBtn.textContent = visible ? "Ok, I'm Good!" : "Need Help?";
  instructionsBtn.classList.toggle("active", visible);
}

// status bar always visible when there is a message
function setStatus(message, type = "") {
  statusBanner.textContent = message;
  statusBanner.className = type ? `status ${type}` : "status";
  board.classList.toggle("board-win", type === "win");
  board.classList.toggle("board-error", type === "error");
}

// hide status bar during normal play
function clearStatus() {
  statusBanner.textContent = "";
  statusBanner.className = "status hidden";
  board.classList.remove("board-win", "board-error");
}

// counts how many line endpoints currently touch a dot
function getDegree(nodeId) {
  let count = 0;
  for (const edge of state.edges) {
    if (edge.from === nodeId) count++;
    if (edge.to === nodeId) count++;
  }
  return count;
}

// check if we can travel from the first dot to every other dot
function isGraphConnected() {
  if (state.nodes.length <= 1) return true;

  const adj = new Map(state.nodes.map((n) => [n.id, []]));
  for (const edge of state.edges) {
    adj.get(edge.from).push(edge.to);
    adj.get(edge.to).push(edge.from);
  }

  const visited = new Set([state.nodes[0].id]);
  const queue = [state.nodes[0].id];

  while (queue.length > 0) {
    const curr = queue.shift();
    for (const neighbor of adj.get(curr)) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }

  return visited.size === state.nodes.length;
}

// evaluate solvability for any target array under active toggles
function evaluateTargets(targets) {
  const n = targets.length;
  const sum = targets.reduce((acc, k) => acc + k, 0);
  const maxK = Math.max(...targets);

  if (sum % 2 !== 0) {
    return {
      solvable: false,
      reason: `Correct! The sum of all dots (∑k = ${sum}) is odd, and each line adds 2 endpoints. Impossible.`,
    };
  }

  if (toggleNoLoops.checked && maxK > sum - maxK) {
    return {
      solvable: false,
      reason: `Correct! Dot ${maxK} needs more lines than all other dots combined (${sum - maxK}). Impossible without loops.`,
    };
  }

  if (toggleConnected.checked && n > 1) {
    if (targets.some((k) => k === 0)) {
      return {
        solvable: false,
        reason: "Correct! Dot labeled 0 cannot join the network. Impossible.",
      };
    }
    if (sum < 2 * (n - 1)) {
      return {
        solvable: false,
        reason: `Correct! ${n} dots need at least 2(N−1) = ${2 * (n - 1)} endpoints, but ∑k = ${sum}. Impossible.`,
      };
    }
  }

  return { solvable: true, reason: "" };
}

// check if current board has a valid solution
function checkSolvability() {
  return evaluateTargets(state.nodes.map((node) => node.target));
}

// check win state after any board change
function updateStatus() {
  const allMatched = state.nodes.every((n) => getDegree(n.id) === n.target);

  if (allMatched) {
    if (toggleConnected.checked && !isGraphConnected()) {
      setStatus(
        "All numbers match, but the graph is disjoint! Connect all dots into one network.",
        "warn"
      );
    } else {
      setStatus("Solved! Every dot matches its label.", "win");
      launchConfetti();
    }
    return;
  }

  clearStatus();
}

// build any board from an array of target numbers arranged in a circle
function initBoard(targets) {
  state.nodes = [];
  state.edges = [];
  selectedNodeId = null;
  hasCelebrated = false;

  const count = targets.length;
  const cx = 400;
  const cy = 250;
  const radius = count === 1 ? 0 : Math.min(180, 120 + count * 8);

  targets.forEach((target, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
    state.nodes.push({
      id: i,
      target,
      x: Math.round(cx + radius * Math.cos(angle)),
      y: Math.round(cy + radius * Math.sin(angle)),
    });
  });

  customDotsInput.value = targets.join(", ");
  render();
}

function initClassicBoard(n) {
  const count = Math.max(1, Math.min(10, n));
  const targets = Array.from({ length: count }, (_, i) => i + 1);
  dotCountInput.value = count;
  presetSelect.value = "";
  initBoard(targets);
}

// generate a random board thats mostly solvable under active rules
function generateRandomPuzzle() {
  const wantSolvable = Math.random() < 0.8;
  const prevKey = state.nodes.map((n) => n.target).join(",");

  for (let tries = 0; tries < 100; tries++) {
    const count = Math.floor(Math.random() * 5) + 3; // 3 to 7 dots
    const targets = Array.from(
      { length: count },
      () => Math.floor(Math.random() * 5) + 1 // values 1 to 5
    );

    if (targets.join(",") === prevKey) continue;
    if (evaluateTargets(targets).solvable === wantSolvable) {
      presetSelect.value = "";
      initBoard(targets);
      return;
    }
  }

  // fallback if random loop misses
  presetSelect.value = "";
  initBoard([1, 2, 3, 4]);
}

// convert mouse or touch position into 800x500 svg coordinates
function getSvgPoint(evt) {
  const rect = board.getBoundingClientRect();
  return {
    x: ((evt.clientX - rect.left) / rect.width) * 800,
    y: ((evt.clientY - rect.top) / rect.height) * 500,
  };
}

// find which dot is under x y if any
function findNodeAt(x, y) {
  return state.nodes.find((n) => Math.hypot(n.x - x, n.y - y) <= NODE_RADIUS + 8);
}

// build an svg path string for a normal edge or self loop
function buildEdgePath(edge, indexInGroup, groupSize) {
  const a = state.nodes.find((n) => n.id === Math.min(edge.from, edge.to));
  const b = state.nodes.find((n) => n.id === Math.max(edge.from, edge.to));
  const spreadIndex = indexInGroup - (groupSize - 1) / 2;

  if (a.id === b.id) {
    const baseAngle =
      a.x === 400 && a.y === 250
        ? -Math.PI / 2
        : Math.atan2(a.y - 250, a.x - 400);
    const angle = baseAngle + spreadIndex * 0.75;
    const dist = 95;
    const cp1x = a.x + Math.cos(angle - 0.55) * dist;
    const cp1y = a.y + Math.sin(angle - 0.55) * dist;
    const cp2x = a.x + Math.cos(angle + 0.55) * dist;
    const cp2y = a.y + Math.sin(angle + 0.55) * dist;
    return `M ${a.x} ${a.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${a.x} ${a.y}`;
  }

  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const curve = spreadIndex * 42;

  return `M ${a.x} ${a.y} Q ${mx + nx * curve} ${my + ny * curve} ${b.x} ${b.y}`;
}

// redraw the entire svg from state
function render() {
  nodesLayer.innerHTML = "";
  edgesLayer.innerHTML = "";

  const groups = new Map();
  for (const edge of state.edges) {
    const key = `${Math.min(edge.from, edge.to)}-${Math.max(edge.from, edge.to)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(edge);
  }

  for (const group of groups.values()) {
    group.forEach((edge, i) => {
      const d = buildEdgePath(edge, i, group.length);
      const g = svgEl("g", { class: "edge-group", "data-edge-id": edge.id });
      g.append(
        svgEl("path", { class: "edge-visible", d }),
        svgEl("path", { class: "edge-hit", d })
      );
      edgesLayer.appendChild(g);
    });
  }

  for (const node of state.nodes) {
    const degree = getDegree(node.id);
    const statusClass =
      degree === node.target ? "exact" :
      degree > node.target ? "over" : "under";

    const g = svgEl("g", {
      class: `node ${statusClass}`,
      "data-id": node.id,
    });

    // show selection halo if this dot is currently picked
    if (node.id === selectedNodeId) {
      g.appendChild(
        svgEl("circle", {
          class: "selection-ring",
          cx: node.x,
          cy: node.y,
          r: NODE_RADIUS + 7,
        })
      );
    }

    const circle = svgEl("circle", {
      cx: node.x,
      cy: node.y,
      r: NODE_RADIUS,
    });

    const label = svgEl("text", {
      x: node.x,
      y: node.y,
    });
    label.textContent = node.target;

    g.append(circle, label);
    nodesLayer.appendChild(g);
  }

  updateStatus();
}

// controls listeners
dotCountInput.addEventListener("change", () => {
  initClassicBoard(parseInt(dotCountInput.value, 10) || 4);
});

applyCustomBtn.addEventListener("click", () => {
  const parsed = customDotsInput.value
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((val) => parseInt(val, 10))
    .filter((num) => !Number.isNaN(num) && num >= 0 && num <= 12);

  if (parsed.length === 0 || parsed.length > 12) {
    setStatus("Enter between 1 and 12 numbers from 0 to 12 (e.g., 3, 1, 1, 1).", "error");
    return;
  }

  presetSelect.value = "";
  initBoard(parsed);
});

customDotsInput.addEventListener("keydown", (evt) => {
  if (evt.key === "Enter") applyCustomBtn.click();
});

presetSelect.addEventListener("change", () => {
  const preset = PRESETS[presetSelect.value];
  if (!preset) return;
  toggleNoLoops.checked = preset.noLoops;
  toggleConnected.checked = preset.connected;
  initBoard(preset.targets);
});

toggleNoLoops.addEventListener("change", () => {
  if (toggleNoLoops.checked) {
    state.edges = state.edges.filter((e) => e.from !== e.to);
  }
  selectedNodeId = null;
  hasCelebrated = false;
  render();
});

toggleConnected.addEventListener("change", () => {
  hasCelebrated = false;
  render();
});

impossibleBtn.addEventListener("click", () => {
  if (selectedNodeId !== null) {
    selectedNodeId = null;
    render();
  }
  const result = checkSolvability();
  if (!result.solvable) {
    setStatus(result.reason, "win");
    launchConfetti();
  } else {
    setStatus("Not impossible! A valid solution exists under these rules so keep trying!", "error");
  }
});

clearBtn.addEventListener("click", () => {
  state.edges = [];
  selectedNodeId = null;
  hasCelebrated = false;
  render();
});

newPuzzleBtn.addEventListener("click", generateRandomPuzzle);

// instructions toggle and confirmation modal listeners
instructionsBtn.addEventListener("click", () => {
  if (instructionsVisible) {
    setInstructionsVisible(false);
  } else {
    instructionsModal.classList.remove("hidden");
  }
});

modalCancelBtn.addEventListener("click", () => {
  instructionsModal.classList.add("hidden");
});

modalConfirmBtn.addEventListener("click", () => {
  instructionsModal.classList.add("hidden");
  setInstructionsVisible(true);
});

instructionsModal.addEventListener("click", (evt) => {
  if (evt.target === instructionsModal) {
    instructionsModal.classList.add("hidden");
  }
});

// prevent browser right click menu on the game board
board.addEventListener("contextmenu", (evt) => evt.preventDefault());

// board interaction listeners tap to select and connect right click drag to move
board.addEventListener("pointerdown", (evt) => {
  const pt = getSvgPoint(evt);
  const hitNode = findNodeAt(pt.x, pt.y);

  // right click on a dot enters move mode
  if (evt.button === 2) {
    if (hitNode) {
      movingNodeId = hitNode.id;
      board.style.cursor = "grabbing";
    }
    return;
  }

  // ignore non primary mouse buttons
  if (evt.button !== 0) return;

  // tap a dot to select connect or loop
  if (hitNode) {
    if (selectedNodeId === null) {
      selectedNodeId = hitNode.id;
      render();
      return;
    }

    const isLoop = selectedNodeId === hitNode.id;
    if (isLoop && toggleNoLoops.checked) {
      selectedNodeId = null;
      render();
      setStatus("Loops are disabled in No Loops mode!", "error");
      return;
    }

    state.edges.push({ id: nextEdgeId++, from: selectedNodeId, to: hitNode.id });
    selectedNodeId = null;
    hasCelebrated = false;
    render();
    return;
  }

  // tap an existing line to erase it
  const edgeEl = evt.target.closest(".edge-group");
  if (edgeEl) {
    const id = parseInt(edgeEl.dataset.edgeId, 10);
    state.edges = state.edges.filter((e) => e.id !== id);
    selectedNodeId = null;
    hasCelebrated = false;
    render();
    return;
  }

  // tap empty space to clear current selection
  if (selectedNodeId !== null) {
    selectedNodeId = null;
    render();
  }
});

board.addEventListener("pointermove", (evt) => {
  if (movingNodeId === null) return;
  const pt = getSvgPoint(evt);
  const node = state.nodes.find((n) => n.id === movingNodeId);
  node.x = Math.max(40, Math.min(760, Math.round(pt.x)));
  node.y = Math.max(40, Math.min(460, Math.round(pt.y)));
  render();
});

window.addEventListener("pointerup", () => {
  if (movingNodeId !== null) {
    movingNodeId = null;
    board.style.cursor = "";
  }
});

setInstructionsVisible(false);
initClassicBoard(4);