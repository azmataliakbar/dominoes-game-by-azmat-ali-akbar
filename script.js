/* ============================================================
   DOMINOES — Double-Six HD Tabletop Edition
   script.js — Part 1 (Step 3)
   Engine • Tile Renderer • Board Chain • Placement
   ============================================================ */
(function () {
  "use strict";

  /* ----------------------------------------------------------
     1. CONSTANTS & STATE
     ---------------------------------------------------------- */
  const PIP_MAX = 6;

  /** Single source of truth. Step 4 extends this object. */
  const state = {
    settings: {
      opponent: "ai",        // "ai" | "human"
      aiLevel: "casual",     // "casual" | "strategic"
      ruleMode: "draw",      // "draw" | "block"
      targetScore: 50,       // 50 | 100 | 0 (endless)
      pipStyle: "colored",   // "colored" | "classic"
      sound: true
    },
    phase: "IDLE",           // IDLE | DEALING | PLAYING | ROUND_END | MATCH_END
    players: {
      0: { name: "Player 1", hand: [], score: 0, isAI: false },
      1: { name: "Player 2", hand: [], score: 0, isAI: true }
    },
    boneyard: [],
    board: {
      tiles: [],             // { tile, leftVal, rightVal, orientation }
      leftEnd: null,
      rightEnd: null,
      lastPlacedId: null
    },
    turn: 0,                 // player index whose turn it is
    starterReason: "",
    selectedTileId: null,
    pendingBothEnds: null,   // tile id awaiting Left/Right choice
    zoom: 1,
    pan: { x: 0, y: 0 },
    roundNumber: 0,
    busy: false              // locks input during animations/AI
  };

  /* ----------------------------------------------------------
     2. DOM REFERENCES
     ---------------------------------------------------------- */
  const $ = (sel) => document.querySelector(sel);

  const dom = {
    app: $("#app"),
    turnValue: $("#turnValue"),
    endLeft: $("#endLeft"),
    endRight: $("#endRight"),
    scoreP1: $("#scoreP1"),
    scoreP2: $("#scoreP2"),
    boneyardCount: $("#boneyardCount"),
    drawBadge: $("#drawBadge"),
    boardViewport: $("#boardViewport"),
    boardSurface: $("#boardSurface"),
    boardChain: $("#boardChain"),
    boardEmptyHint: $("#boardEmptyHint"),
    handRack: $("#handRack"),
    handOwner: $("#handOwner"),
    handCount: $("#handCount"),
    btnDraw: $("#btnDraw"),
    btnPass: $("#btnPass"),
    btnCancelSel: $("#btnCancelSel"),
    aiThinking: $("#aiThinking"),
    toast: $("#toast"),
    btnZoomIn: $("#btnZoomIn"),
    btnZoomOut: $("#btnZoomOut"),
    btnZoomFit: $("#btnZoomFit")
  };

  /* ----------------------------------------------------------
     3. UTILITIES
     ---------------------------------------------------------- */
  const uid = (() => {
    let n = 0;
    return () => `t${++n}`;
  })();

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function randInt(maxExclusive) {
    return Math.floor(Math.random() * maxExclusive);
  }

  /** Fisher-Yates shuffle (in place). */
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /** Sum of pips on a tile. */
  function tileTotal(tile) { return tile.a + tile.b; }

  /** Sum of pips in a hand. */
  function handTotal(hand) {
    return hand.reduce((sum, t) => sum + tileTotal(t), 0);
  }

  /* ----------------------------------------------------------
     4. TILE GENERATION
     ---------------------------------------------------------- */
  /**
   * Generate the 28 unique Double-Six tiles.
   * Each tile: { id, a, b, isDouble }
   * a <= b canonical order.
   */
  function generateTileSet() {
    const tiles = [];
    for (let a = 0; a <= PIP_MAX; a++) {
      for (let b = a; b <= PIP_MAX; b++) {
        tiles.push({
          id: uid(),
          a,
          b,
          isDouble: a === b
        });
      }
    }
    return tiles;
  }

  /* ----------------------------------------------------------
     5. DEALING & STARTER LOGIC
     ---------------------------------------------------------- */
  function dealRound() {
    const deck = shuffle(generateTileSet());

    state.players[0].hand = deck.splice(0, 7);
    state.players[1].hand = deck.splice(0, 7);
    state.boneyard = deck; // 14 tiles remain

    // Reset board
    state.board.tiles = [];
    state.board.leftEnd = null;
    state.board.rightEnd = null;
    state.board.lastPlacedId = null;

    state.selectedTileId = null;
    state.pendingBothEnds = null;
    state.roundNumber++;

    const starter = determineStarter();
    state.turn = starter.player;
    state.starterReason = starter.reason;
    state.phase = "PLAYING";

    return starter;
  }

  /**
   * Highest double (6|6 → 0|0) starts.
   * If no doubles, highest total pips starts.
   */
  function determineStarter() {
    const p0 = state.players[0].hand;
    const p1 = state.players[1].hand;

    const findHighestDouble = (hand) => {
      let best = null;
      for (const t of hand) {
        if (t.isDouble && (!best || t.a > best.a)) best = t;
      }
      return best;
    };

    const d0 = findHighestDouble(p0);
    const d1 = findHighestDouble(p1);

    if (d0 || d1) {
      if (d0 && d1) {
        if (d0.a === d1.a) {
          return { player: 0, reason: `Both hold ${d0.a}|${d0.a}; Player 1 starts by default.` };
        }
        if (d0.a > d1.a) {
          return { player: 0, reason: `Player 1 holds the highest double (${d0.a}|${d0.a}).` };
        }
        return { player: 1, reason: `Player 2 holds the highest double (${d1.a}|${d1.a}).` };
      }
      if (d0) return { player: 0, reason: `Player 1 holds the highest double (${d0.a}|${d0.a}).` };
      return { player: 1, reason: `Player 2 holds the highest double (${d1.a}|${d1.a}).` };
    }

    const t0 = handTotal(p0);
    const t1 = handTotal(p1);
    if (t0 === t1) {
      return { player: 0, reason: `No doubles; pip totals tied (${t0}); Player 1 starts by default.` };
    }
    if (t0 > t1) {
      return { player: 0, reason: `No doubles; Player 1 has the higher pip total (${t0} vs ${t1}).` };
    }
    return { player: 1, reason: `No doubles; Player 2 has the higher pip total (${t1} vs ${t0}).` };
  }

  /* ----------------------------------------------------------
     6. VECTOR HD TILE RENDERER (pure DOM, no images)
     ---------------------------------------------------------- */

  /** Pip layout per value (grid positions on 3×3). */
  const PIP_LAYOUT = {
    0: [],
    1: ["c"],
    2: ["tl", "br"],
    3: ["tl", "c", "br"],
    4: ["tl", "tr", "bl", "br"],
    5: ["tl", "tr", "c", "bl", "br"],
    6: ["tl", "tr", "ml", "mr", "bl", "br"]
  };

  /** Build one half (pips) of a tile. */
  function buildTileHalf(value) {
    const half = document.createElement("div");
    half.className = "tile-half";

    const positions = PIP_LAYOUT[value] || [];
    for (const pos of positions) {
      const pip = document.createElement("span");
      pip.className = `pip v${value} pos-${pos}`;
      half.appendChild(pip);
    }
    return half;
  }

  /**
   * Create a domino tile DOM element.
   * @param {object} tile  {id,a,b,isDouble}
   * @param {object} opts  { horizontal, onBoard, playable, selected, latest, interactive }
   */
  function createTileElement(tile, opts = {}) {
    const el = document.createElement("div");
    el.className = "tile";
    el.dataset.tileId = tile.id;

    if (opts.horizontal) el.classList.add("horizontal");
    if (tile.isDouble) el.classList.add("is-double");
    if (opts.onBoard) el.classList.add("on-board");
    if (opts.latest) el.classList.add("latest");
    if (opts.playable) el.classList.add("playable");
    if (opts.selected) el.classList.add("selected");
    if (opts.notPlayable) el.classList.add("not-playable");

    if (opts.interactive) {
      el.setAttribute("role", "option");
      el.setAttribute("tabindex", "0");
      el.setAttribute("aria-label", `Domino ${tile.a} ${tile.b}`);
    }

    const halfA = buildTileHalf(tile.a);
    const divider = document.createElement("div");
    divider.className = "tile-divider";
    const halfB = buildTileHalf(tile.b);

    // Horizontal orientation: order flips visually via flex-direction row
    el.appendChild(halfA);
    el.appendChild(divider);
    el.appendChild(halfB);

    return el;
  }

  /* ----------------------------------------------------------
     7. RENDERING — HUD, HAND, BOARD
     ---------------------------------------------------------- */

  function renderAll() {
    renderHUD();
    renderHand();
    renderBoard();
    updateActionButtons();
  }

  function renderHUD() {
    const p = state.players[state.turn];
    dom.turnValue.textContent = state.phase === "PLAYING" ? p.name : "—";
    dom.scoreP1.textContent = state.players[0].score;
    dom.scoreP2.textContent = state.players[1].score;
    dom.boneyardCount.textContent = state.boneyard.length;
    dom.drawBadge.textContent = state.boneyard.length;

    if (state.board.leftEnd === null) {
      dom.endLeft.textContent = "–";
      dom.endRight.textContent = "–";
    } else {
      dom.endLeft.textContent = state.board.leftEnd;
      dom.endRight.textContent = state.board.rightEnd;
    }
  }

  /** Which player's hand is visible on the rack right now. */
  function activeHandPlayerIndex() {
    // In 2-player pass & play, the local human always sees the current turn's hand
    // after the privacy curtain is dismissed. In AI mode, always Player 1 (human).
    if (state.settings.opponent === "human") return state.turn;
    return 0;
  }

  function renderHand() {
    const idx = activeHandPlayerIndex();
    const player = state.players[idx];
    dom.handOwner.textContent = player.name;
    dom.handCount.textContent = player.hand.length;

    dom.handRack.innerHTML = "";

    const isMyTurn = state.turn === idx && state.phase === "PLAYING";

    for (const tile of player.hand) {
      const playable = isMyTurn && isTilePlayable(tile);
      const selected = state.selectedTileId === tile.id;

      const el = createTileElement(tile, {
        interactive: true,
        playable: playable && !selected,
        selected,
        notPlayable: isMyTurn && !playable
      });

      el.addEventListener("click", () => onHandTileClick(tile));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onHandTileClick(tile);
        }
      });

      dom.handRack.appendChild(el);
    }
  }

  /* ----------------------------------------------------------
     8. PLAYABILITY & END MATCHING
     ---------------------------------------------------------- */

  /** Can a tile be played on the current board state? */
  function isTilePlayable(tile) {
    if (state.board.tiles.length === 0) return true; // first move: anything
    const { leftEnd, rightEnd } = state.board;
    return (
      tile.a === leftEnd || tile.b === leftEnd ||
      tile.a === rightEnd || tile.b === rightEnd
    );
  }

  /** Which ends does a tile match? Returns array subset of ["left","right"]. */
  function matchingEnds(tile) {
    if (state.board.tiles.length === 0) return ["first"];

    const { leftEnd, rightEnd } = state.board;
    const ends = [];
    const matchesLeft = tile.a === leftEnd || tile.b === leftEnd;
    const matchesRight = tile.a === rightEnd || tile.b === rightEnd;

    if (matchesLeft) ends.push("left");
    if (matchesRight) ends.push("right");
    return ends;
  }

  /* ----------------------------------------------------------
     9. PLACEMENT LOGIC
     ---------------------------------------------------------- */

  /**
   * Place a tile onto an end.
   * @param {object} tile
   * @param {"left"|"right"|"first"} end
   */
  function placeTile(tile, end) {
    const pIdx = state.turn;
    const player = state.players[pIdx];

    // Remove from hand
    const handIdx = player.hand.findIndex((t) => t.id === tile.id);
    if (handIdx === -1) return false;
    player.hand.splice(handIdx, 1);

    if (state.board.tiles.length === 0 || end === "first") {
      // First tile sets both ends
      state.board.tiles.push({
        tile,
        orientation: "horizontal",
        leftVal: tile.a,
        rightVal: tile.b
      });
      state.board.leftEnd = tile.a;
      state.board.rightEnd = tile.b;
    } else if (end === "left") {
      // Tile joins left end; the matching half faces inward
      const matchVal = tile.a === state.board.leftEnd ? tile.a : tile.b;
      const outerVal = tile.a === matchVal ? tile.b : tile.a;
      state.board.tiles.unshift({
        tile,
        orientation: "horizontal",
        leftVal: outerVal,
        rightVal: matchVal,
        placedOn: "left"
      });
      state.board.leftEnd = outerVal;
    } else if (end === "right") {
      const matchVal = tile.a === state.board.rightEnd ? tile.a : tile.b;
      const outerVal = tile.a === matchVal ? tile.b : tile.a;
      state.board.tiles.push({
        tile,
        orientation: "horizontal",
        leftVal: matchVal,
        rightVal: outerVal,
        placedOn: "right"
      });
      state.board.rightEnd = outerVal;
    }

    state.board.lastPlacedId = tile.id;
    state.selectedTileId = null;
    state.pendingBothEnds = null;

    return true;
  }

  /* ----------------------------------------------------------
     10. BOARD RENDERING (serpentine-safe, 270px-friendly)
     ---------------------------------------------------------- */

  function renderBoard() {
    dom.boardChain.innerHTML = "";

    if (state.board.tiles.length === 0) {
      dom.boardEmptyHint.hidden = false;
      dom.boardChain.appendChild(dom.boardEmptyHint);
      return;
    }

    dom.boardEmptyHint.hidden = true;

    for (const entry of state.board.tiles) {
      const isLatest = entry.tile.id === state.board.lastPlacedId;
      const el = createTileElement(entry.tile, {
        horizontal: true,
        onBoard: true,
        latest: isLatest
      });
      dom.boardChain.appendChild(el);
    }

    applyBoardTransform();
    renderDropZones();
  }

  /* ----------------------------------------------------------
     11. DROP ZONES (both-ends match)
     ---------------------------------------------------------- */
  function renderDropZones() {
    // Remove existing
    dom.boardViewport.querySelectorAll(".drop-zone").forEach((z) => z.remove());

    if (!state.pendingBothEnds) return;

    const tile = state.players[state.turn].hand.find(
      (t) => t.id === state.pendingBothEnds
    );
    if (!tile) return;

    const leftVal = state.board.leftEnd;
    const rightVal = state.board.rightEnd;

    const leftZone = makeDropZone("left", leftVal);
    const rightZone = makeDropZone("right", rightVal);

    dom.boardViewport.appendChild(leftZone);
    dom.boardViewport.appendChild(rightZone);
  }

  function makeDropZone(side, val) {
    const zone = document.createElement("button");
    zone.type = "button";
    zone.className = `drop-zone ${side}`;
    zone.setAttribute("aria-label", `Place on ${side} end matching ${val}`);
    zone.innerHTML = `<span>${side === "left" ? "◀ Left" : "Right ▶"}</span><span class="dz-value">${val}</span>`;
    zone.addEventListener("click", () => confirmBothEndsPlacement(side));
    return zone;
  }

  /* ----------------------------------------------------------
     12. HAND TILE CLICK FLOW
     ---------------------------------------------------------- */
  function onHandTileClick(tile) {
    if (state.busy || state.phase !== "PLAYING") return;

    const idx = activeHandPlayerIndex();
    if (state.turn !== idx) return;

    // Clicking a selected tile deselects it
    if (state.selectedTileId === tile.id) {
      state.selectedTileId = null;
      state.pendingBothEnds = null;
      renderHand();
      renderDropZones();
      updateActionButtons();
      return;
    }

    if (!isTilePlayable(tile)) {
      showToast("That tile doesn't match either end.");
      return;
    }

    const ends = matchingEnds(tile);

    if (ends.length === 1 || ends[0] === "first") {
      // Instant placement
      state.selectedTileId = tile.id;
      commitPlacement(tile, ends[0]);
      return;
    }

    // Matches both ends → show drop zones
    state.selectedTileId = tile.id;
    state.pendingBothEnds = tile.id;
    renderHand();
    renderDropZones();
    updateActionButtons();
  }

  function confirmBothEndsPlacement(side) {
    if (!state.pendingBothEnds) return;
    const tile = state.players[state.turn].hand.find(
      (t) => t.id === state.pendingBothEnds
    );
    if (!tile) return;
    commitPlacement(tile, side);
  }

  /** Shared commit path — Step 4 hooks turn advancement here. */
  function commitPlacement(tile, end) {
    state.busy = true;

    const ok = placeTile(tile, end);
    if (!ok) {
      state.busy = false;
      return;
    }

    renderAll();

    // Step 4 will call `afterPlacement()` to advance turn, check win, etc.
    if (typeof window.__afterPlacement === "function") {
      window.__afterPlacement();
    } else {
      state.busy = false;
    }
  }

  /* ----------------------------------------------------------
     13. ZOOM & PAN
     ---------------------------------------------------------- */
  function applyBoardTransform() {
    const z = state.zoom;
    dom.boardSurface.style.transform =
      `translate(${state.pan.x}px, ${state.pan.y}px) scale(${z})`;
  }

  function zoomBy(delta) {
    state.zoom = clamp(state.zoom + delta, 0.5, 2.5);
    applyBoardTransform();
  }

  function zoomFit() {
    state.zoom = 1;
    state.pan.x = 0;
    state.pan.y = 0;
    applyBoardTransform();
  }

  function setupBoardPanZoom() {
    dom.btnZoomIn.addEventListener("click", () => zoomBy(0.15));
    dom.btnZoomOut.addEventListener("click", () => zoomBy(-0.15));
    dom.btnZoomFit.addEventListener("click", zoomFit);

    // Mouse drag pan
    let dragging = false;
    let startX = 0, startY = 0;
    let origX = 0, origY = 0;

    dom.boardViewport.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".drop-zone")) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      origX = state.pan.x;
      origY = state.pan.y;
      dom.boardViewport.setPointerCapture(e.pointerId);
    });

    dom.boardViewport.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      state.pan.x = origX + (e.clientX - startX);
      state.pan.y = origY + (e.clientY - startY);
      applyBoardTransform();
    });

    const endDrag = () => { dragging = false; };
    dom.boardViewport.addEventListener("pointerup", endDrag);
    dom.boardViewport.addEventListener("pointercancel", endDrag);
  }

  /* ----------------------------------------------------------
     14. ACTION BUTTON STATE
     ---------------------------------------------------------- */
  function updateActionButtons() {
    const myTurn = state.turn === activeHandPlayerIndex() && state.phase === "PLAYING";

    dom.btnCancelSel.disabled = !state.selectedTileId;

    // Draw button: only in draw mode when player has no playable tile
    const hand = state.players[activeHandPlayerIndex()]?.hand || [];
    const hasPlayable = hand.some(isTilePlayable);
    const canDraw = myTurn && state.settings.ruleMode === "draw" &&
                    state.boneyard.length > 0 && !hasPlayable;
    dom.btnDraw.disabled = !canDraw;

    const canPass = myTurn && !hasPlayable &&
                    (state.settings.ruleMode === "block" || state.boneyard.length === 0);
    dom.btnPass.disabled = !canPass;
  }

  /* ----------------------------------------------------------
     15. TOAST
     ---------------------------------------------------------- */
  let toastTimer = null;
  function showToast(msg, ms = 2200) {
    dom.toast.textContent = msg;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { dom.toast.hidden = true; }, ms);
  }

  /* ----------------------------------------------------------
     16. PUBLIC HOOKS (Step 4 extends these)
     ---------------------------------------------------------- */
  const Game = {
    state,
    dom,
    generateTileSet,
    shuffle,
    dealRound,
    determineStarter,
    createTileElement,
    isTilePlayable,
    matchingEnds,
    placeTile,
    renderAll,
    renderHUD,
    renderHand,
    renderBoard,
    renderDropZones,
    showToast,
    commitPlacement,
    confirmBothEndsPlacement,
    activeHandPlayerIndex,
    handTotal,
    tileTotal,
    clamp,
    zoomFit
  };
  window.Game = Game;

  // Expose a mutable hook Step 4 will overwrite
  window.__afterPlacement = null;

  /* ----------------------------------------------------------
     17. BOOTSTRAP (Step 4 replaces with full init)
     ---------------------------------------------------------- */
  function bootstrap() {
    setupBoardPanZoom();

    dom.btnCancelSel.addEventListener("click", () => {
      state.selectedTileId = null;
      state.pendingBothEnds = null;
      renderHand();
      renderDropZones();
      updateActionButtons();
    });

    // Temporary: deal a round so the board/hand render in Step 3 demo
    if (state.phase === "IDLE") {
      dealRound();
      renderAll();
      showToast(state.starterReason, 3200);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }

})();


/* ============================================================
   DOMINOES — script.js — Part 2 (Step 4)
   Turn Controller • Draw/Block • AI • Privacy • Audio •
   Confetti • Modals • Persistence
   ============================================================ */
(function () {
  "use strict";

  // Pull shared references from Part 1
  const {
    state, dom,
    dealRound, isTilePlayable, matchingEnds, placeTile,
    renderAll, renderHUD, renderHand, renderBoard, renderDropZones,
    showToast, activeHandPlayerIndex, handTotal, tileTotal,
    createTileElement, clamp, zoomFit
  } = window.Game;

  /* ----------------------------------------------------------
     1. PERSISTENCE
     ---------------------------------------------------------- */
  const SAVE_KEY = "dominoes_save_v1";

  function saveState() {
    try {
      const payload = {
        settings: state.settings,
        scores: [state.players[0].score, state.players[1].score],
        roundNumber: state.roundNumber
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch (_) { /* storage unavailable — ignore */ }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;

      // Validate settings
      if (data.settings && typeof data.settings === "object") {
        const s = data.settings;
        if (s.opponent === "ai" || s.opponent === "human") state.settings.opponent = s.opponent;
        if (s.aiLevel === "casual" || s.aiLevel === "strategic") state.settings.aiLevel = s.aiLevel;
        if (s.ruleMode === "draw" || s.ruleMode === "block") state.settings.ruleMode = s.ruleMode;
        if ([0, 50, 100].includes(Number(s.targetScore))) state.settings.targetScore = Number(s.targetScore);
        if (s.pipStyle === "colored" || s.pipStyle === "classic") state.settings.pipStyle = s.pipStyle;
        if (typeof s.sound === "boolean") state.settings.sound = s.sound;
      }
      if (Array.isArray(data.scores) && data.scores.length === 2) {
        state.players[0].score = Number(data.scores[0]) || 0;
        state.players[1].score = Number(data.scores[1]) || 0;
      }
      if (Number.isFinite(data.roundNumber)) state.roundNumber = data.roundNumber;
    } catch (_) {
      // Corrupt data — fall back to defaults silently
      try { localStorage.removeItem(SAVE_KEY); } catch (_e) {}
    }
  }

  function resetMatch() {
    state.players[0].score = 0;
    state.players[1].score = 0;
    state.roundNumber = 0;
    saveState();
    renderHUD();
  }

  /* ----------------------------------------------------------
     2. WEB AUDIO SYNTHESIZER
     ---------------------------------------------------------- */
  const Audio = (() => {
    let ctx = null;
    let enabled = true;

    function ensureCtx() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (_) { return null; }
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, duration, type = "sine", gainPeak = 0.15) {
      if (!enabled) return;
      const c = ensureCtx();
      if (!c) return;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, c.currentTime);
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(gainPeak, c.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
      osc.connect(gain).connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + duration + 0.02);
    }

    function noise(duration = 0.08, gainPeak = 0.12, filterFreq = 1800) {
      if (!enabled) return;
      const c = ensureCtx();
      if (!c) return;
      const bufferSize = Math.floor(c.sampleRate * duration);
      const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const src = c.createBufferSource();
      src.buffer = buffer;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = filterFreq;
      const gain = c.createGain();
      gain.gain.setValueAtTime(gainPeak, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
      src.connect(filter).connect(gain).connect(c.destination);
      src.start();
    }

    return {
      setEnabled(v) { enabled = !!v; },
      isEnabled() { return enabled; },
      select() { tone(660, 0.06, "triangle", 0.08); },
      clack() { noise(0.09, 0.18, 2200); tone(180, 0.09, "triangle", 0.12); },
      draw() { noise(0.05, 0.1, 1200); tone(420, 0.05, "sine", 0.06); },
      shuffle() { noise(0.18, 0.12, 900); },
      pass() { tone(300, 0.12, "sine", 0.08); },
      win() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          setTimeout(() => tone(f, 0.35, "triangle", 0.14), i * 110);
        });
      },
      error() { tone(160, 0.15, "sawtooth", 0.08); }
    };
  })();

  /* ----------------------------------------------------------
     3. CONFETTI
     ---------------------------------------------------------- */
  function launchConfetti(count = 80) {
    const layer = document.createElement("div");
    layer.className = "confetti-layer";
    document.body.appendChild(layer);

    const colors = ["#e8c66a", "#c62828", "#1e5fbf", "#1e8e4e", "#d97706", "#6d28d9", "#f4e2a6"];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      piece.style.left = Math.random() * 100 + "vw";
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.animationDuration = (1.8 + Math.random() * 1.6) + "s";
      piece.style.animationDelay = (Math.random() * 0.4) + "s";
      piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      layer.appendChild(piece);
    }
    setTimeout(() => layer.remove(), 4200);
  }

  /* ----------------------------------------------------------
     4. TURN CONTROLLER
     ---------------------------------------------------------- */
  function isHumanTurn() {
    const p = state.players[state.turn];
    return !p.isAI;
  }

  function advanceTurn() {
    state.turn = state.turn === 0 ? 1 : 0;
    state.selectedTileId = null;
    state.pendingBothEnds = null;
    renderAll();

    if (state.settings.opponent === "human") {
      // Pass-and-play: show privacy curtain before next player acts
      showPrivacyCurtain(state.turn);
    } else if (state.players[state.turn].isAI) {
      scheduleAITurn();
    }
  }

  /** Hook called by Part 1 after every successful placement. */
  window.__afterPlacement = function () {
    Audio.clack();
    state.busy = false;
    renderAll();

    // Win check: empty hand
    const justPlayed = state.turn;
    if (state.players[justPlayed].hand.length === 0) {
      endRound("domino", justPlayed);
      return;
    }

    // Blocked check: neither player can play and boneyard is empty (draw) or block mode
    if (isBoardBlocked()) {
      endRound("blocked", null);
      return;
    }

    advanceTurn();
  };

  /* ----------------------------------------------------------
     5. DRAW / PASS / BLOCKED LOGIC
     ---------------------------------------------------------- */
  function playerHasPlayable(idx) {
    return state.players[idx].hand.some(isTilePlayable);
  }

  function isBoardBlocked() {
    // Board blocked when neither player has a playable tile
    // AND (block mode OR boneyard empty)
    const p0 = playerHasPlayable(0);
    const p1 = playerHasPlayable(1);
    if (p0 || p1) return false;
    if (state.settings.ruleMode === "block") return true;
    return state.boneyard.length === 0;
  }

  function handleDraw() {
    if (state.busy || state.phase !== "PLAYING") return;
    if (!isHumanTurn()) return;

    const idx = state.turn;
    if (playerHasPlayable(idx)) {
      showToast("You have a playable tile — place it first.");
      return;
    }
    if (state.boneyard.length === 0) {
      showToast("Boneyard is empty — pass your turn.");
      return;
    }

    const tile = state.boneyard.pop();
    state.players[idx].hand.push(tile);
    Audio.draw();
    renderAll();

    // Auto-pass if still no playable tile and boneyard now empty
    if (!playerHasPlayable(idx) && state.boneyard.length === 0) {
      showToast("No playable tile and boneyard is empty. Passing…");
      setTimeout(() => handlePass(), 700);
    } else if (!playerHasPlayable(idx)) {
      showToast("Still no match — draw again or pass if boneyard empty.");
    }
  }

  function handlePass() {
    if (state.busy || state.phase !== "PLAYING") return;
    if (!isHumanTurn()) return;
    if (playerHasPlayable(state.turn)) {
      showToast("You can still play — no need to pass.");
      return;
    }
    if (state.settings.ruleMode === "draw" && state.boneyard.length > 0) {
      showToast("Draw from the boneyard first.");
      return;
    }
    Audio.pass();
    showToast(`${state.players[state.turn].name} passes.`, 1400);

    if (isBoardBlocked()) {
      endRound("blocked", null);
      return;
    }
    advanceTurn();
  }

  /* ----------------------------------------------------------
     6. AI ENGINE
     ---------------------------------------------------------- */
  let aiTimer = null;

  function scheduleAITurn() {
    const idx = state.turn;
    if (!state.players[idx].isAI || state.phase !== "PLAYING") return;

    dom.aiThinking.hidden = false;
    state.busy = true;

    const delay = 600 + Math.floor(Math.random() * 300); // 600–900ms
    clearTimeout(aiTimer);
    aiTimer = setTimeout(() => {
      dom.aiThinking.hidden = true;
      state.busy = false;
      runAITurn();
    }, delay);
  }

  function runAITurn() {
    const idx = state.turn;
    const player = state.players[idx];
    if (state.phase !== "PLAYING") return;

    // No playable tile? Draw or pass.
    if (!playerHasPlayable(idx)) {
      if (state.settings.ruleMode === "draw" && state.boneyard.length > 0) {
        drawForAI(idx);
        return;
      }
      // Block mode or empty boneyard → pass
      Audio.pass();
      showToast(`${player.name} passes.`, 1200);
      if (isBoardBlocked()) {
        endRound("blocked", null);
        return;
      }
      advanceTurn();
      return;
    }

    // Choose move
    const move = chooseAIMove(idx);
    if (!move) {
      // Fallback: pass
      if (state.settings.ruleMode === "draw" && state.boneyard.length > 0) {
        drawForAI(idx);
        return;
      }
      advanceTurn();
      return;
    }

    // Execute move
    const { tile, end } = move;
    state.turn = idx;
    const ok = placeTile(tile, end);
    if (ok) {
      state.busy = true;
      renderAll();
      window.__afterPlacement();
    } else {
      advanceTurn();
    }
  }

  function drawForAI(idx) {
    const tile = state.boneyard.pop();
    state.players[idx].hand.push(tile);
    Audio.draw();
    renderAll();
    showToast(`${state.players[idx].name} draws a tile.`, 900);

    if (playerHasPlayable(idx) || state.boneyard.length === 0) {
      setTimeout(() => runAITurn(), 500);
    } else {
      setTimeout(() => drawForAI(idx), 400);
    }
  }

  /** Returns {tile, end} or null. */
  function chooseAIMove(idx) {
    const player = state.players[idx];
    const playable = player.hand.filter(isTilePlayable);
    if (playable.length === 0) return null;

    const isFirst = state.board.tiles.length === 0;

    if (state.settings.aiLevel === "casual") {
      const tile = playable[Math.floor(Math.random() * playable.length)];
      return pickEnd(tile, isFirst);
    }

    // Strategic AI
    const { leftEnd, rightEnd } = state.board;
    const opponentIdx = idx === 0 ? 1 : 0;
    const opponentHandCount = state.players[opponentIdx].hand.length;

    // Score each candidate move
    const candidates = [];

    for (const tile of playable) {
      if (isFirst) {
        candidates.push({ tile, end: "first", score: scoreTile(tile, "first") });
        continue;
      }
      const ends = matchingEnds(tile);
      for (const end of ends) {
        if (end === "first") continue;
        candidates.push({ tile, end, score: scoreTile(tile, end) });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0];
  }

  /** Heuristic tile/end scoring for Strategic AI. */
  function scoreTile(tile, end) {
    let score = 0;

    // Prefer high-pip tiles and doubles early (shed dead weight)
    score += tileTotal(tile) * 2;
    if (tile.isDouble) score += 6;

    // Prefer ends that keep the board flexible
    if (end !== "first") {
      const otherEnd = end === "left" ? state.board.rightEnd : state.board.leftEnd;
      const placedVal = tile.a === tile.b ? tile.a :
                        (end === "left" ? state.board.leftEnd : state.board.rightEnd);
      const newEnd = tile.a === placedVal ? tile.b : tile.a;

      // Keeping ends that appear in our own hand helps future plays
      const myHand = state.players[state.turn].hand;
      const ownMatches = myHand.filter(
        (t) => t.id !== tile.id && (t.a === newEnd || t.b === newEnd)
      ).length;
      score += ownMatches * 3;

      // Matching the other end's value creates a wider net (both ends same value is restrictive)
      if (newEnd === otherEnd) score -= 2;

      // Defensive: if opponent has few tiles, avoid giving them easy high-value ends
      const opponentCount = state.players[state.turn === 0 ? 1 : 0].hand.length;
      if (opponentCount <= 2) {
        // Prefer leaving ends that are rare in the remaining unseen pool
        const seenCount = countRemainingOf(newEnd);
        if (seenCount <= 2) score += 3;
        else score -= 1;
      }
    }

    return score;
  }

  /** Heuristic estimate of unseen tiles with a given value. */
  function countRemainingOf(value) {
    // Total tiles containing `value`: 6 tiles with other values + 1 double = 7
    // Subtract those already visible in hands or board (as a rough proxy).
    let seen = 0;
    state.players.forEach((p) => {
      p.hand.forEach((t) => { if (t.a === value || t.b === value) seen++; });
    });
    state.board.tiles.forEach((entry) => {
      const t = entry.tile;
      if (t.a === value || t.b === value) seen++;
    });
    return Math.max(0, 7 - seen);
  }

  /** Pick an end for casual AI. */
  function pickEnd(tile, isFirst) {
    if (isFirst) return { tile, end: "first" };
    const ends = matchingEnds(tile);
    const end = ends[Math.floor(Math.random() * ends.length)];
    return { tile, end: end === "first" ? "first" : end };
  }

  /* ----------------------------------------------------------
     7. ROUND END & SCORING
     ---------------------------------------------------------- */
  function endRound(reason, winnerIdx) {
    state.phase = "ROUND_END";
    clearTimeout(aiTimer);
    dom.aiThinking.hidden = true;

    const p1 = state.players[0];
    const p2 = state.players[1];
    const p1Total = handTotal(p1.hand);
    const p2Total = handTotal(p2.hand);

    let banner = "";
    let text = "";
    let awardedTo = null;

    if (reason === "domino") {
      // Winner emptied hand
      awardedTo = winnerIdx;
      const loserIdx = winnerIdx === 0 ? 1 : 0;
      const points = handTotal(state.players[loserIdx].hand);
      state.players[winnerIdx].score += points;
      banner = "DOMINO!";
      text = `${state.players[winnerIdx].name} emptied their hand and scores ${points} points.`;
    } else {
      // Blocked
      if (p1Total === p2Total) {
        banner = "BLOCKED — DRAW";
        text = `Both players tie at ${p1Total} pips. No points awarded.`;
      } else {
        const winner = p1Total < p2Total ? 0 : 1;
        const loser = winner === 0 ? 1 : 0;
        const points = handTotal(state.players[loser].hand);
        state.players[winner].score += points;
        awardedTo = winner;
        banner = "BLOCKED!";
        text = `${state.players[winner].name} has fewer pips and scores ${points} points.`;
      }
    }

    saveState();

    // Check match end
    const target = state.settings.targetScore;
    let matchOver = false;
    if (target > 0) {
      if (state.players[0].score >= target || state.players[1].score >= target) {
        matchOver = true;
      }
    }

    if (awardedTo !== null) {
      Audio.win();
      launchConfetti();
    }

    showSummaryModal({
      banner, text, p1Total, p2Total, matchOver, awardedTo
    });
  }

  /* ----------------------------------------------------------
     8. SUMMARY MODAL
     ---------------------------------------------------------- */
  function showSummaryModal(info) {
    const modal = document.getElementById("modalSummary");
    document.getElementById("summaryBanner").textContent = info.banner;
    document.getElementById("summaryText").textContent = info.text;
    document.getElementById("summaryP1Total").textContent = info.p1Total;
    document.getElementById("summaryP2Total").textContent = info.p2Total;
    document.getElementById("summaryScoreP1").textContent = state.players[0].score;
    document.getElementById("summaryScoreP2").textContent = state.players[1].score;

    // Populate remaining pips
    const p1El = document.getElementById("summaryP1Pips");
    const p2El = document.getElementById("summaryP2Pips");
    p1El.innerHTML = "";
    p2El.innerHTML = "";

    state.players[0].hand.forEach((t) => p1El.appendChild(createTileElement(t)));
    state.players[1].hand.forEach((t) => p2El.appendChild(createTileElement(t)));

    // Match-over handling
    const nextBtn = document.getElementById("btnNextRound");
    if (info.matchOver) {
      const winner = state.players[0].score > state.players[1].score ? 0 : 1;
      document.getElementById("summaryBanner").textContent = `🏆 ${state.players[winner].name} WINS THE MATCH!`;
      nextBtn.textContent = "New Match";
    } else {
      nextBtn.textContent = "Next Round";
    }

    modal.hidden = false;
  }

  /* ----------------------------------------------------------
     9. PRIVACY CURTAIN (Pass & Play)
     ---------------------------------------------------------- */
  function showPrivacyCurtain(nextPlayerIdx) {
    const curtain = document.getElementById("privacyCurtain");
    const title = document.getElementById("curtainTitle");
    title.textContent = `Pass device to ${state.players[nextPlayerIdx].name}`;
    curtain.hidden = false;

    // Hide actual hand content while curtain is up
    dom.handRack.innerHTML = "";
    dom.handOwner.textContent = state.players[nextPlayerIdx].name;
    dom.handCount.textContent = "—";
  }

  function hidePrivacyCurtain() {
    const curtain = document.getElementById("privacyCurtain");
    curtain.hidden = true;
    renderAll();

    if (state.players[state.turn].isAI) {
      scheduleAITurn();
    }
  }

  /* ----------------------------------------------------------
     10. MODAL HELPERS
     ---------------------------------------------------------- */
  function openModal(id) {
    const m = document.getElementById(id);
    if (m) m.hidden = false;
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.hidden = true;
  }

  /* ----------------------------------------------------------
     11. NEW GAME / SETTINGS
     ---------------------------------------------------------- */
  function applySettingsFromForm() {
    const form = document.getElementById("modalSettings");
    const opponent = form.querySelector('input[name="opponent"]:checked')?.value || "ai";
    const aiLevel = form.querySelector('input[name="aiLevel"]:checked')?.value || "casual";
    const ruleMode = form.querySelector('input[name="ruleMode"]:checked')?.value || "draw";
    const targetScore = Number(form.querySelector('input[name="targetScore"]:checked')?.value ?? 50);
    const pipStyle = form.querySelector('input[name="pipStyle"]:checked')?.value || "colored";

    state.settings.opponent = opponent;
    state.settings.aiLevel = aiLevel;
    state.settings.ruleMode = ruleMode;
    state.settings.targetScore = targetScore;
    state.settings.pipStyle = pipStyle;

    // Apply pip style to body
    document.body.classList.toggle("pip-style-classic", pipStyle === "classic");

    // AI flag
    state.players[0].isAI = false;
    state.players[1].isAI = opponent === "ai";

    // AI difficulty visibility
    const aiGroup = document.getElementById("aiDifficultyGroup");
    if (aiGroup) aiGroup.hidden = opponent !== "ai";

    saveState();
  }

  function startNewGame() {
    applySettingsFromForm();
    closeModal("modalSettings");
    closeModal("modalSummary");

    // Reset round-scoped state, keep scores unless reset was requested
    state.phase = "IDLE";
    state.selectedTileId = null;
    state.pendingBothEnds = null;

    Audio.shuffle();

    const starter = dealRound();
    renderAll();
    showToast(`Round ${state.roundNumber} — ${starter.reason}`, 3600);

    if (state.settings.opponent === "human") {
      showPrivacyCurtain(state.turn);
    } else if (state.players[state.turn].isAI) {
      scheduleAITurn();
    }
  }

  /* ----------------------------------------------------------
     12. EVENT WIRING
     ---------------------------------------------------------- */
  function wireEvents() {
    // Header buttons
    document.getElementById("btnSound").addEventListener("click", toggleSound);
    document.getElementById("btnRules").addEventListener("click", () => openModal("modalRules"));
    document.getElementById("btnNewGame").addEventListener("click", () => openModal("modalSettings"));
    document.getElementById("btnSettings").addEventListener("click", () => openModal("modalSettings"));

    // Modal close buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    // Close modal on backdrop click
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    });

    // Settings modal
    document.getElementById("btnStartGame").addEventListener("click", startNewGame);
    document.getElementById("btnResetMatch").addEventListener("click", () => {
      resetMatch();
      showToast("Match reset.");
    });

    // Opponent radio toggles AI difficulty visibility
    document.querySelectorAll('input[name="opponent"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        const aiGroup = document.getElementById("aiDifficultyGroup");
        if (aiGroup) aiGroup.hidden = radio.value !== "ai" || !radio.checked;
      });
    });

    // Summary modal
    document.getElementById("btnNextRound").addEventListener("click", () => {
      closeModal("modalSummary");
      // If match over, reset match scores first
      const target = state.settings.targetScore;
      if (target > 0 &&
          (state.players[0].score >= target || state.players[1].score >= target)) {
        resetMatch();
      }
      startNewGame();
    });
    document.getElementById("btnSummaryReset").addEventListener("click", () => {
      closeModal("modalSummary");
      resetMatch();
      startNewGame();
    });

    // Privacy curtain
    document.getElementById("btnRevealHand").addEventListener("click", hidePrivacyCurtain);

    // Action bar
    dom.btnDraw.addEventListener("click", handleDraw);
    dom.btnPass.addEventListener("click", handlePass);

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      // Ignore when typing in inputs
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "Escape") {
        // Close any open modal first
        const openModalEl = document.querySelector(".modal-backdrop:not([hidden])");
        if (openModalEl) { openModalEl.hidden = true; return; }
        // Cancel selection
        if (state.selectedTileId) {
          state.selectedTileId = null;
          state.pendingBothEnds = null;
          renderHand();
          renderDropZones();
        }
      } else if (e.key.toLowerCase() === "d") {
        if (!dom.btnDraw.disabled) handleDraw();
      } else if (e.key === "Enter") {
        if (state.pendingBothEnds) {
          // Default to left if Enter pressed
          window.Game.confirmBothEndsPlacement("left");
        }
      }
    });
  }

  function toggleSound() {
    state.settings.sound = !state.settings.sound;
    Audio.setEnabled(state.settings.sound);

    const btn = document.getElementById("btnSound");
    btn.setAttribute("aria-pressed", String(state.settings.sound));
    btn.querySelector(".ico-sound-on").hidden = !state.settings.sound;
    btn.querySelector(".ico-sound-off").hidden = state.settings.sound;

    saveState();
  }

  /* ----------------------------------------------------------
     13. BOOTSTRAP (replaces Part 1 bootstrap)
     ---------------------------------------------------------- */
  function boot() {
    // Load persisted settings/scores
    loadState();

    // Apply persisted settings to UI
    document.body.classList.toggle("pip-style-classic", state.settings.pipStyle === "classic");
    Audio.setEnabled(state.settings.sound);

    const soundBtn = document.getElementById("btnSound");
    soundBtn.setAttribute("aria-pressed", String(state.settings.sound));
    soundBtn.querySelector(".ico-sound-on").hidden = !state.settings.sound;
    soundBtn.querySelector(".ico-sound-off").hidden = state.settings.sound;

    // Set player AI flags
    state.players[0].isAI = false;
    state.players[1].isAI = state.settings.opponent === "ai";

    // Sync settings form radios with loaded settings
    const form = document.getElementById("modalSettings");
    const setRadio = (name, val) => {
      const r = form.querySelector(`input[name="${name}"][value="${val}"]`);
      if (r) r.checked = true;
    };
    setRadio("opponent", state.settings.opponent);
    setRadio("aiLevel", state.settings.aiLevel);
    setRadio("ruleMode", state.settings.ruleMode);
    setRadio("targetScore", String(state.settings.targetScore));
    setRadio("pipStyle", state.settings.pipStyle);

    const aiGroup = document.getElementById("aiDifficultyGroup");
    if (aiGroup) aiGroup.hidden = state.settings.opponent !== "ai";

    wireEvents();

    // Deal the first round
    Audio.shuffle();
    const starter = dealRound();
    renderAll();
    showToast(`Round ${state.roundNumber} — ${starter.reason}`, 3600);

    if (state.settings.opponent === "human") {
      showPrivacyCurtain(state.turn);
    } else if (state.players[state.turn].isAI) {
      scheduleAITurn();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

})();

/* ============================================================
   FINAL PATCH (Step 5 audit) — append to bottom of script.js
   Fixes:
   1) setupBoardPanZoom() + Cancel listener lost when boot()
      replaced Part 1's bootstrap().
   2) Pre-turn blocked-board check for the deal-time case.
   ============================================================ */
(function () {
  "use strict";

  const { state, dom, renderAll, renderHand, renderDropZones,
          showToast, activeHandPlayerIndex } = window.Game;

  /* ---- 1. Re-implement pan/zoom wiring (idempotent) ---- */
  function wireBoardPanZoom() {
    // Guard: don't double-bind if Part 1 already ran it in a context where
    // bootstrap wasn't replaced. We detect by checking a marker on the viewport.
    if (dom.boardViewport.dataset.panZoomWired === "1") return;
    dom.boardViewport.dataset.panZoomWired = "1";

    const zoomBy = (delta) => {
      state.zoom = Math.min(2.5, Math.max(0.5, state.zoom + delta));
      dom.boardSurface.style.transform =
        `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
    };
    const zoomFit = () => {
      state.zoom = 1; state.pan.x = 0; state.pan.y = 0;
      dom.boardSurface.style.transform = "translate(0px, 0px) scale(1)";
    };

    dom.btnZoomIn.addEventListener("click", () => zoomBy(0.15));
    dom.btnZoomOut.addEventListener("click", () => zoomBy(-0.15));
    dom.btnZoomFit.addEventListener("click", zoomFit);

    let dragging = false, startX = 0, startY = 0, origX = 0, origY = 0;
    dom.boardViewport.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".drop-zone")) return;
      dragging = true;
      startX = e.clientX; startY = e.clientY;
      origX = state.pan.x; origY = state.pan.y;
      try { dom.boardViewport.setPointerCapture(e.pointerId); } catch (_) {}
    });
    dom.boardViewport.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      state.pan.x = origX + (e.clientX - startX);
      state.pan.y = origY + (e.clientY - startY);
      dom.boardSurface.style.transform =
        `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
    });
    const endDrag = () => { dragging = false; };
    dom.boardViewport.addEventListener("pointerup", endDrag);
    dom.boardViewport.addEventListener("pointercancel", endDrag);
  }

  /* ---- 2. Re-implement Cancel-selection button ---- */
  function wireCancelButton() {
    if (dom.btnCancelSel.dataset.cancelWired === "1") return;
    dom.btnCancelSel.dataset.cancelWired = "1";
    dom.btnCancelSel.addEventListener("click", () => {
      state.selectedTileId = null;
      state.pendingBothEnds = null;
      renderHand();
      renderDropZones();
      if (typeof dom.btnCancelSel.blur === "function") dom.btnCancelSel.blur();
    });
  }

  /* ---- 3. Pre-turn blocked-board check (deal-time edge case) ----
     If the very first player to act has no playable tile AND the boneyard
     is empty (or Block mode is active and neither player can move), the
     round should end immediately instead of stranding the player. */
  function preTurnBlockCheck() {
    if (state.phase !== "PLAYING") return;

    const idx = activeHandPlayerIndex();
    const hand = state.players[idx].hand;
    const canPlay = hand.some(window.Game.isTilePlayable);

    // Only handle the first-move case here; after the board has a tile,
    // __afterPlacement already performs the blocked check.
    if (state.board.tiles.length > 0) return;

    if (canPlay) return;

    // First tile must be playable by ANY tile (empty board), so if
    // state.board.tiles.length === 0, canPlay would be true. This check
    // therefore only fires if we somehow enter with a non-empty board and
    // no playable tile — a defensive guard.
    if (state.settings.ruleMode === "block") {
      // Both hands must be unplayable for a true block
      const other = idx === 0 ? 1 : 0;
      const otherCanPlay = state.players[other].hand.some(window.Game.isTilePlayable);
      if (!otherCanPlay) {
        // Trigger round end via the public Game hook if available
        if (typeof window.__endRoundBlocked === "function") {
          window.__endRoundBlocked();
        } else {
          showToast("Board is blocked.", 1500);
        }
      }
    }
  }

  /* ---- 4. Expose boot augmentation hook ----
     Part 2's boot() runs on DOMContentLoaded (or immediately if already loaded).
     We schedule our wiring on the same microtask boundary so it runs right after. */
  function augment() {
    wireBoardPanZoom();
    wireCancelButton();
    // Run the defensive pre-turn check once after deal
    setTimeout(preTurnBlockCheck, 0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", augment);
  } else {
    // boot() already ran synchronously; augment now
    augment();
  }

  // Also expose a marker so you can confirm the patch applied
  window.__step5PatchApplied = true;

})();