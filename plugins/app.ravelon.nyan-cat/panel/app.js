/* Nyan Cat Ravelon plugin panel.
 *
 * Original pixel-art sprite/starfield renderer, optional Web Audio chiptune
 * synthesizer (off by default, started only on user gesture), reduced-motion
 * handling, English/German localization and Ravelon bridge integration.
 * Runs inside Ravelon's strict no-network iframe sandbox.
 */
(function () {
  "use strict";

  var ravelon = window.ravelon || null;
  var STORAGE_KEY = "nyan.state.v1";

  // ---- Localization -----------------------------------------------------

  var MESSAGES = {
    en: {
      title: "Nyan Cat",
      langLabel: "Language",
      langAuto: "Auto",
      stageAria: "Nyan Cat pixel stage. Click or press Space to boop the cat.",
      timerCaption: "You have Nyaned for {time}",
      timerReduced: "Reduced motion",
      play: "Resume",
      pause: "Pause",
      soundOn: "Chiptune: On",
      soundOff: "Chiptune: Off",
      soundUnavailable: "Audio unavailable",
      boop: "Boop",
      stepPose: "Step pose",
      volumeLabel: "Chiptune volume",
      flavorHeading: "Pick a flavor",
      flavorHint: "Click the cat to boop",
      flightHeading: "Flight & motion",
      speedLabel: "Speed",
      motionLabel: "Motion",
      speedChill: "Chill",
      speedClassic: "Classic",
      speedTurbo: "Turbo",
      motionAuto: "Auto",
      motionFull: "Full",
      motionReduced: "Reduced",
      motionNoteSystem: "Following your system's reduced-motion setting. Use Step pose to inspect frames.",
      motionNoteManual: "Reduced motion is on: static scene without flashing or scrolling.",
      motionNoteFull: "Full pixel animation at your chosen cruise speed.",
      workspaceHeading: "Ravelon surfaces",
      crewTabsOne: "1 tab",
      crewTabsMany: "{count} tabs",
      crewNoteEmpty: "No open workspace tabs yet. Flying solo through space.",
      crewNoteActive: "{count} workspace tabs cruising alongside Nyan Cat ({kinds}).",
      crewUnavailable: "Open a workspace tab to see your cosmic crew.",
      statusToggleLabel: "Agent composer status",
      statusToggleDesc: "Show live flight time under the agent composer",
      bandShow: "Show break banner",
      bandClear: "Clear banner",
      cheer: "Celebrate",
      openAgents: "Open Agents",
      statsHeading: "Flight log",
      reset: "Reset",
      statBest: "Best flight",
      statTotal: "Total",
      statBoops: "Boops",
      composerStatus: "Nyan {flavor} · {time} · {boops} boops",
      composerStatusPaused: "Nyan {flavor} · paused ({time})",
      composerBand: "Nyan break: {flavor} flying for {time} ({boops} boops)",
      composerBandAction: "Open Nyan Cat",
      cheerToast: "Nyan {flavor} cruising for {time} ({boops} boops)!",
      flavorClassic: "Classic",
      flavorMatcha: "Matcha",
      flavorMidnight: "Midnight",
      flavorGb: "GB Pocket",
      flavorSunrise: "Sunrise",
    },
    de: {
      title: "Nyan Cat",
      langLabel: "Sprache",
      langAuto: "Automatisch",
      stageAria: "Nyan-Cat-Pixelbühne. Klicke oder drücke die Leertaste zum Antippen.",
      timerCaption: "Du fliegst seit {time}",
      timerReduced: "Reduzierte Bewegung",
      play: "Weiter",
      pause: "Pause",
      soundOn: "Chiptune: An",
      soundOff: "Chiptune: Aus",
      soundUnavailable: "Audio nicht verfügbar",
      boop: "Stupsen",
      stepPose: "Nächste Pose",
      volumeLabel: "Chiptune-Lautstärke",
      flavorHeading: "Sorte wählen",
      flavorHint: "Katze zum Stupsen anklicken",
      flightHeading: "Flug & Bewegung",
      speedLabel: "Tempo",
      motionLabel: "Bewegung",
      speedChill: "Gemütlich",
      speedClassic: "Klassisch",
      speedTurbo: "Turbo",
      motionAuto: "Auto",
      motionFull: "Voll",
      motionReduced: "Reduziert",
      motionNoteSystem: "Folgt der Systemeinstellung für reduzierte Bewegung. Mit Nächste Pose weiterblättern.",
      motionNoteManual: "Reduzierte Bewegung ist aktiv: ruhige Szene ohne Flackern oder Scrollen.",
      motionNoteFull: "Volle Pixel-Animation im gewählten Flugtempo.",
      workspaceHeading: "Ravelon-Flächen",
      crewTabsOne: "1 Tab",
      crewTabsMany: "{count} Tabs",
      crewNoteEmpty: "Noch keine offenen Arbeitsbereichs-Tabs. Soloflug durchs All.",
      crewNoteActive: "{count} Arbeitsbereichs-Tabs fliegen mit Nyan Cat ({kinds}).",
      crewUnavailable: "Öffne einen Tab im Arbeitsbereich für deine Flugbegleitung.",
      statusToggleLabel: "Agent-Statuszeile",
      statusToggleDesc: "Aktuelle Flugzeit unter dem Agent-Eingabefeld anzeigen",
      bandShow: "Pausenbanner zeigen",
      bandClear: "Banner ausblenden",
      cheer: "Feiern",
      openAgents: "Zu Agents",
      statsHeading: "Flugbuch",
      reset: "Zurücksetzen",
      statBest: "Bestflug",
      statTotal: "Gesamt",
      statBoops: "Stupser",
      composerStatus: "Nyan {flavor} · {time} · {boops} Stupser",
      composerStatusPaused: "Nyan {flavor} · pausiert ({time})",
      composerBand: "Nyan-Pause: {flavor} fliegt seit {time} ({boops} Stupser)",
      composerBandAction: "Nyan Cat öffnen",
      cheerToast: "Nyan {flavor} fliegt seit {time} ({boops} Stupser)!",
      flavorClassic: "Klassisch",
      flavorMatcha: "Matcha",
      flavorMidnight: "Mitternacht",
      flavorGb: "GB Pocket",
      flavorSunrise: "Sonnenaufgang",
    },
  };

  function detectLocale() {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
    for (var i = 0; i < list.length; i++) {
      var code = String(list[i] || "").toLowerCase();
      if (code.indexOf("de") === 0) return "de";
      if (code.indexOf("en") === 0) return "en";
    }
    return "en";
  }

  function activeLocale() {
    if (state.language === "en" || state.language === "de") return state.language;
    return detectLocale();
  }

  function t(key, vars) {
    var locale = activeLocale();
    var catalog = MESSAGES[locale] || MESSAGES.en;
    var template = catalog[key] !== undefined ? catalog[key] : MESSAGES.en[key] || key;
    if (!vars) return template;
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, function (_, name) {
      return vars[name] !== undefined ? String(vars[name]) : "";
    });
  }

  // ---- Flavors & Original Pixel Art -------------------------------------

  var FLAVORS = {
    classic: {
      id: "classic",
      labelKey: "flavorClassic",
      swatch: "#ff80cc",
      sky: "#0f2d63",
      skyAlt: "#143878",
      star: "#ffffff",
      starDim: "#9dc6ff",
      rainbow: ["#ff2e55", "#ff951c", "#ffe63b", "#39d964", "#2aa6ff", "#8a5cff"],
      outline: "#101018",
      crust: "#f2c48d",
      crustShade: "#d99d5b",
      frosting: "#ff8fd4",
      sprinkleA: "#e61c74",
      sprinkleB: "#fff480",
      fur: "#9ea6b5",
      furShade: "#7a8292",
      cheek: "#ff7aa8",
      eye: "#101018",
      glint: "#ffffff",
      heart: "#ff5c93",
    },
    matcha: {
      id: "matcha",
      labelKey: "flavorMatcha",
      swatch: "#7cd98e",
      sky: "#0d2b30",
      skyAlt: "#12383e",
      star: "#f4ffe8",
      starDim: "#8ad4be",
      rainbow: ["#ff9eb8", "#ffd4a3", "#f7f3a1", "#7ee08f", "#66d1c6", "#9cb8ff"],
      outline: "#121c18",
      crust: "#e6c999",
      crustShade: "#c49f68",
      frosting: "#85db8b",
      sprinkleA: "#ff8cb3",
      sprinkleB: "#fff6d6",
      fur: "#b3b8ae",
      furShade: "#8a9184",
      cheek: "#ff99b8",
      eye: "#121c18",
      glint: "#ffffff",
      heart: "#ff8cb3",
    },
    midnight: {
      id: "midnight",
      labelKey: "flavorMidnight",
      swatch: "#8f6eff",
      sky: "#090a1a",
      skyAlt: "#12132e",
      star: "#e8e4ff",
      starDim: "#7873c4",
      rainbow: ["#ff3b9a", "#c84bff", "#6e6eff", "#30d6ff", "#49f5c2", "#ffe26a"],
      outline: "#06060d",
      crust: "#4a436e",
      crustShade: "#332d52",
      frosting: "#8257ff",
      sprinkleA: "#38ecff",
      sprinkleB: "#ff66c4",
      fur: "#666c85",
      furShade: "#494f66",
      cheek: "#ff5cb8",
      eye: "#080814",
      glint: "#82f5ff",
      heart: "#38ecff",
    },
    gb: {
      id: "gb",
      labelKey: "flavorGb",
      swatch: "#8bac0f",
      sky: "#0f380f",
      skyAlt: "#174217",
      star: "#9bbc0f",
      starDim: "#306230",
      rainbow: ["#9bbc0f", "#8bac0f", "#9bbc0f", "#8bac0f", "#306230", "#8bac0f"],
      outline: "#0f380f",
      crust: "#8bac0f",
      crustShade: "#306230",
      frosting: "#9bbc0f",
      sprinkleA: "#0f380f",
      sprinkleB: "#306230",
      fur: "#8bac0f",
      furShade: "#306230",
      cheek: "#306230",
      eye: "#0f380f",
      glint: "#9bbc0f",
      heart: "#9bbc0f",
    },
    sunrise: {
      id: "sunrise",
      labelKey: "flavorSunrise",
      swatch: "#ff9d66",
      sky: "#291e47",
      skyAlt: "#3b285c",
      star: "#fff5d6",
      starDim: "#f2a7c1",
      rainbow: ["#ff5768", "#ff8c42", "#ffd15c", "#74db8f", "#5ec2ff", "#b88cff"],
      outline: "#1f1229",
      crust: "#f7cfa0",
      crustShade: "#db9f6b",
      frosting: "#ffad7a",
      sprinkleA: "#ff3d71",
      sprinkleB: "#fff3b0",
      fur: "#c4b6c9",
      furShade: "#998aa0",
      cheek: "#ff6e94",
      eye: "#1f1229",
      glint: "#ffffff",
      heart: "#ff5768",
    },
  };

  var FLAVOR_ORDER = ["classic", "matcha", "midnight", "gb", "sunrise"];

  var SPEEDS = {
    chill: { id: "chill", labelKey: "speedChill", mult: 0.65 },
    classic: { id: "classic", labelKey: "speedClassic", mult: 1.0 },
    turbo: { id: "turbo", labelKey: "speedTurbo", mult: 1.55 },
  };

  var SPEED_ORDER = ["chill", "classic", "turbo"];
  var MOTION_ORDER = ["auto", "full", "reduced"];

  // Original pastry body grid (20x15 pixels):
  // '.' transparent, 'k' outline, 'c' crust, 'd' crust shade, 'f' frosting, 'a'/'b' sprinkles
  var PASTRY_GRID = [
    "..kkkkkkkkkkkkkkkk..",
    ".kcccccccccccccccck.",
    "kccffffffffffffffcck",
    "kcfffafffffffbffffck",
    "kcffffffffffffffffck",
    "kcffffffbffffaffffck",
    "kcffafffffffffffffck",
    "kcfffffffffaffffffck",
    "kcffffbfffffffbfffck",
    "kcffffffffffffffffck",
    "kcffaffffffbffffffck",
    "kcffffffaffffffaffck",
    "kddffffffffffffffddk",
    ".kddddddddddddddddk.",
    "..kkkkkkkkkkkkkkkk..",
  ];

  // Original cat head grid (13x11 pixels) — normal eyes ('e' + 'w' glint)
  // 'k' outline, 'g' fur, 's' fur shade, 'p' cheek, 'e' eye, 'w' glint
  var HEAD_NORMAL = [
    ".kk.......kk.",
    "kggk.....kggk",
    "kgggk...kgggk",
    "kggggkkkggggk",
    "kgggggggggggk",
    "kggwegggweggk",
    "kggeegggeeggk",
    "kgppggkggppgk",
    ".kggkgggkggk.",
    "..ksssssssk..",
    "...kkkkkkk...",
  ];

  // Happy booped cat head ('^ ^' squinting eyes)
  var HEAD_HAPPY = [
    ".kk.......kk.",
    "kggk.....kggk",
    "kgggk...kgggk",
    "kggggkkkggggk",
    "kgggggggggggk",
    "kggkggggkgggk",
    "kgkgkggkgkggk",
    "kgppggkggppgk",
    ".kggkgggkggk.",
    "..ksssssssk..",
    "...kkkkkkk...",
  ];

  // 6-frame swishing tail offsets (x, y pairs relative to pastry left)
  var TAIL_FRAMES = [
    [
      [0, 6],
      [-1, 6],
      [-2, 5],
      [-3, 4],
      [-4, 4],
    ],
    [
      [0, 7],
      [-1, 7],
      [-2, 6],
      [-3, 6],
      [-4, 5],
    ],
    [
      [0, 7],
      [-1, 8],
      [-2, 8],
      [-3, 8],
      [-4, 7],
    ],
    [
      [0, 8],
      [-1, 8],
      [-2, 9],
      [-3, 9],
      [-4, 9],
    ],
    [
      [0, 7],
      [-1, 8],
      [-2, 8],
      [-3, 7],
      [-4, 7],
    ],
    [
      [0, 6],
      [-1, 7],
      [-2, 6],
      [-3, 5],
      [-4, 5],
    ],
  ];

  // 6-frame paw stride offsets (4 paws, each [dx, dy] relative to pastry bottom-left)
  var PAW_FRAMES = [
    [
      [1, 0],
      [6, 1],
      [13, 0],
      [17, 1],
    ],
    [
      [2, 1],
      [7, 0],
      [14, 1],
      [18, 0],
    ],
    [
      [3, 1],
      [8, 0],
      [15, 0],
      [19, 1],
    ],
    [
      [2, 0],
      [7, 1],
      [14, 1],
      [18, 0],
    ],
    [
      [1, 1],
      [6, 1],
      [13, 1],
      [17, 0],
    ],
    [
      [0, 0],
      [5, 0],
      [12, 0],
      [16, 1],
    ],
  ];

  // Original tiny 5x5 pixel heart for boops
  var HEART_GRID = [".h.h.", "hhhhh", "hhhhh", ".hhh.", "..h.."];

  // ---- Local Web Audio Chiptune Synthesizer (Default OFF) ---------------

  function createSynth() {
    var ctx = null;
    var master = null;
    var filter = null;
    var timer = null;
    var playing = false;
    var stepIndex = 0;
    var nextNoteTime = 0;
    var volume = 0.35;
    var tempoMult = 1.0;

    // Original bubbly 32-step major-key chiptune loop (MIDI note numbers; 0 = rest)
    // Upbeat pop-arcade feel inspired by classic Nyan chiptune energy.
    var LEAD = [
      78, 80, 75, 76, 71, 75, 76, 78,
      83, 80, 78, 76, 75, 78, 80, 78,
      78, 80, 83, 85, 83, 80, 78, 76,
      75, 76, 78, 80, 78, 75, 71, 0,
    ];
    var BASS = [
      47, 0, 59, 0, 52, 0, 64, 0,
      54, 0, 66, 0, 51, 0, 63, 0,
      49, 0, 61, 0, 52, 0, 64, 0,
      54, 0, 66, 0, 47, 54, 59, 0,
    ];
    var ARP = [
      0, 66, 0, 71, 0, 68, 0, 71,
      0, 71, 0, 75, 0, 66, 0, 71,
      0, 68, 0, 73, 0, 71, 0, 76,
      0, 70, 0, 73, 0, 66, 0, 71,
    ];

    function midiToHz(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    function ensureContext() {
      if (ctx) return true;
      var AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return false;
      ctx = new AudioCtor();
      filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 2600;
      master = ctx.createGain();
      master.gain.value = 0.0001;
      filter.connect(master);
      master.connect(ctx.destination);
      return true;
    }

    function scheduleTone(time, freq, duration, type, level) {
      if (!ctx || !filter || freq <= 0) return;
      var osc = ctx.createOscillator();
      var env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(level, time + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      osc.connect(env);
      env.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.015);
    }

    function scheduleKick(time) {
      if (!ctx || !filter) return;
      var osc = ctx.createOscillator();
      var env = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(140, time);
      osc.frequency.exponentialRampToValueAtTime(48, time + 0.065);
      env.gain.setValueAtTime(0.22, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);
      osc.connect(env);
      env.connect(filter);
      osc.start(time);
      osc.stop(time + 0.085);
    }

    function stepDuration() {
      var bpm = 138 * tempoMult;
      return 60 / bpm / 4;
    }

    function scheduler() {
      if (!playing || !ctx) return;
      var dur = stepDuration();
      while (nextNoteTime < ctx.currentTime + 0.14) {
        var idx = stepIndex % LEAD.length;
        if (LEAD[idx]) scheduleTone(nextNoteTime, midiToHz(LEAD[idx]), dur * 0.85, "square", 0.14);
        if (BASS[idx]) scheduleTone(nextNoteTime, midiToHz(BASS[idx]), dur * 0.9, "triangle", 0.18);
        if (ARP[idx]) scheduleTone(nextNoteTime, midiToHz(ARP[idx]), dur * 0.55, "square", 0.05);
        if (idx % 4 === 0) scheduleKick(nextNoteTime);
        nextNoteTime += dur;
        stepIndex = (stepIndex + 1) % LEAD.length;
      }
    }

    return {
      isSupported: function () {
        return !!(window.AudioContext || window.webkitAudioContext);
      },
      isPlaying: function () {
        return playing;
      },
      start: function () {
        if (!ensureContext()) return false;
        if (ctx.state === "suspended" && typeof ctx.resume === "function") {
          ctx.resume().catch(function () {});
        }
        playing = true;
        master.gain.setTargetAtTime(Math.max(0.0001, volume * 0.45), ctx.currentTime, 0.02);
        nextNoteTime = ctx.currentTime + 0.03;
        if (!timer) timer = setInterval(scheduler, 45);
        scheduler();
        return true;
      },
      stop: function () {
        playing = false;
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        if (ctx && master) {
          master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
        }
      },
      setVolume: function (next) {
        volume = Math.max(0, Math.min(1, next));
        if (playing && ctx && master) {
          master.gain.setTargetAtTime(Math.max(0.0001, volume * 0.45), ctx.currentTime, 0.02);
        }
      },
      setTempoMultiplier: function (mult) {
        tempoMult = Math.max(0.5, Math.min(2.0, mult));
      },
      playBoop: function () {
        if (!playing || !ctx || volume <= 0) return;
        var now = ctx.currentTime;
        scheduleTone(now, midiToHz(83), 0.055, "square", 0.16);
        scheduleTone(now + 0.05, midiToHz(90), 0.09, "square", 0.14);
      },
    };
  }

  // ---- State ------------------------------------------------------------

  var reducedMedia = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  var state = {
    flavor: "classic",
    speed: "classic",
    motionMode: "auto",
    language: "auto",
    volume: 35,
    paused: false,
    soundOn: false, // Always OFF by default on load.
    composerStatus: false,
    composerBandActive: false,
    sessionSeconds: 0,
    totalSeconds: 0,
    bestSeconds: 0,
    boops: 0,
    frame: 0,
    boopUntil: 0,
    tabs: [],
    tabsKnown: false,
  };

  var synth = createSynth();

  function isReducedMotion() {
    if (state.motionMode === "reduced") return true;
    if (state.motionMode === "full") return false;
    return !!(reducedMedia && reducedMedia.matches);
  }

  function formatDuration(seconds, showTenths) {
    var safe = Math.max(0, Number(seconds) || 0);
    if (safe < 60) {
      return showTenths ? safe.toFixed(1) + "s" : Math.floor(safe) + "s";
    }
    var mins = Math.floor(safe / 60);
    var secs = Math.floor(safe % 60);
    if (mins < 60) return mins + "m " + secs + "s";
    var hours = Math.floor(mins / 60);
    var remMins = mins % 60;
    return hours + "h " + remMins + "m";
  }

  // ---- Starfield & Particles --------------------------------------------

  var WIDTH = 160;
  var HEIGHT = 96;
  var CAT_X = 68;
  var CAT_Y = 39;

  var stars = [
    { x: 14, y: 12, phase: 0, speed: 0.48 },
    { x: 42, y: 24, phase: 2, speed: 0.36 },
    { x: 76, y: 10, phase: 4, speed: 0.54 },
    { x: 112, y: 18, phase: 1, speed: 0.42 },
    { x: 146, y: 14, phase: 3, speed: 0.58 },
    { x: 26, y: 74, phase: 5, speed: 0.44 },
    { x: 60, y: 84, phase: 1, speed: 0.52 },
    { x: 96, y: 78, phase: 3, speed: 0.38 },
    { x: 132, y: 72, phase: 0, speed: 0.48 },
    { x: 152, y: 56, phase: 2, speed: 0.5 },
    { x: 122, y: 34, phase: 4, speed: 0.34 },
    { x: 18, y: 52, phase: 2, speed: 0.4 },
    { x: 88, y: 22, phase: 5, speed: 0.46 },
    { x: 140, y: 86, phase: 1, speed: 0.35 },
  ];

  var particles = [];

  function spawnBurst(x, y, kind) {
    if (isReducedMotion()) {
      particles = [{ x: x, y: y - 6, vx: 0, vy: 0, ttl: 1.0, kind: kind }];
      return;
    }
    var count = kind === "heart" ? 5 : 6;
    for (var i = 0; i < count; i++) {
      var angle = (Math.PI * 2 * i) / count - Math.PI / 2;
      var spd = kind === "heart" ? 14 + (i % 3) * 6 : 18 + (i % 3) * 7;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - (kind === "heart" ? 8 : 0),
        ttl: 0.85,
        kind: kind,
      });
    }
    if (particles.length > 24) particles.splice(0, particles.length - 24);
  }

  // ---- Canvas Drawing ---------------------------------------------------

  var canvas = document.getElementById("stage");
  var ctx2d = canvas.getContext("2d");

  function drawStar(x, y, phase, palette) {
    var px = Math.round(x);
    var py = Math.round(y);
    var f = Math.floor(phase) % 6;
    ctx2d.fillStyle = f === 0 || f === 5 ? palette.starDim : palette.star;
    if (f === 0 || f === 5) {
      ctx2d.fillRect(px, py, 1, 1);
    } else if (f === 1) {
      ctx2d.fillRect(px, py - 1, 1, 3);
      ctx2d.fillRect(px - 1, py, 3, 1);
    } else if (f === 2) {
      ctx2d.fillRect(px, py - 2, 1, 1);
      ctx2d.fillRect(px, py + 2, 1, 1);
      ctx2d.fillRect(px - 2, py, 1, 1);
      ctx2d.fillRect(px + 2, py, 1, 1);
      ctx2d.fillRect(px, py, 1, 1);
    } else if (f === 3) {
      ctx2d.fillRect(px, py - 2, 1, 5);
      ctx2d.fillRect(px - 2, py, 5, 1);
    } else {
      ctx2d.fillRect(px, py - 2, 1, 1);
      ctx2d.fillRect(px, py + 2, 1, 1);
      ctx2d.fillRect(px - 2, py, 1, 1);
      ctx2d.fillRect(px + 2, py, 1, 1);
    }
  }

  function drawGrid(grid, ox, oy, map) {
    for (var row = 0; row < grid.length; row++) {
      var line = grid[row];
      for (var col = 0; col < line.length; col++) {
        var ch = line.charAt(col);
        var color = map[ch];
        if (!color) continue;
        ctx2d.fillStyle = color;
        ctx2d.fillRect(ox + col, oy + row, 1, 1);
      }
    }
  }

  function renderScene(nowMs) {
    var palette = FLAVORS[state.flavor] || FLAVORS.classic;
    var reduced = isReducedMotion();
    var f = state.frame % 6;

    // 1. Deep cosmic sky with subtle horizontal retro bands
    if (canvas.parentElement) canvas.parentElement.style.background = palette.sky;
    ctx2d.fillStyle = palette.sky;
    ctx2d.fillRect(0, 0, WIDTH, HEIGHT);
    ctx2d.fillStyle = palette.skyAlt;
    ctx2d.fillRect(0, 0, WIDTH, 14);
    ctx2d.fillRect(0, HEIGHT - 14, WIDTH, 14);

    // 2. Twinkling pixel stars
    for (var i = 0; i < stars.length; i++) {
      var star = stars[i];
      drawStar(star.x, star.y, reduced ? (i % 4) + 1 : star.phase, palette);
    }

    // 3. Stepped waving 6-band rainbow trail
    var bandHeight = 3;
    var trailTop = CAT_Y - 1;
    var segWidth = 8;
    var wavePhase = reduced ? 0 : Math.floor(f / 2) % 2;
    for (var sx = 0; sx < CAT_X + 6; sx += segWidth) {
      var colIdx = Math.floor(sx / segWidth);
      var dy = (colIdx + wavePhase) % 2 === 0 ? -1 : 1;
      for (var b = 0; b < palette.rainbow.length; b++) {
        ctx2d.fillStyle = palette.rainbow[b];
        ctx2d.fillRect(sx, trailTop + b * bandHeight + dy, Math.min(segWidth, CAT_X + 6 - sx), bandHeight);
      }
    }

    // 4. Nyan Cat bounce & animation offsets
    var bodyBob = reduced ? 0 : f === 1 || f === 2 || f === 5 ? -1 : 0;
    var headBob = reduced ? 0 : f === 2 || f === 3 ? 1 : 0;
    var px = CAT_X;
    var py = CAT_Y + bodyBob;

    // 4a. Swishing tail
    var tailPoints = TAIL_FRAMES[f];
    for (var tp = 0; tp < tailPoints.length; tp++) {
      var tx = px + tailPoints[tp][0];
      var ty = py + tailPoints[tp][1];
      ctx2d.fillStyle = palette.outline;
      ctx2d.fillRect(tx - 1, ty - 1, 4, 4);
    }
    for (var tf = 0; tf < tailPoints.length; tf++) {
      var tfx = px + tailPoints[tf][0];
      var tfy = py + tailPoints[tf][1];
      ctx2d.fillStyle = tf % 2 === 0 ? palette.fur : palette.furShade;
      ctx2d.fillRect(tfx, tfy, 2, 2);
    }

    // 4b. Four trotting paws
    var paws = PAW_FRAMES[f];
    for (var pw = 0; pw < paws.length; pw++) {
      var lx = px + paws[pw][0];
      var ly = py + 14 + paws[pw][1];
      ctx2d.fillStyle = palette.outline;
      ctx2d.fillRect(lx, ly, 4, 4);
      ctx2d.fillStyle = palette.fur;
      ctx2d.fillRect(lx + 1, ly, 2, 3);
    }

    // 4c. Frosted pastry body
    drawGrid(PASTRY_GRID, px, py, {
      k: palette.outline,
      c: palette.crust,
      d: palette.crustShade,
      f: palette.frosting,
      a: palette.sprinkleA,
      b: palette.sprinkleB,
    });

    // 4d. Cat head (normal or happy boop face)
    var happy = nowMs < state.boopUntil;
    drawGrid(happy ? HEAD_HAPPY : HEAD_NORMAL, px + 14, py + 2 + headBob, {
      k: palette.outline,
      g: palette.fur,
      s: palette.furShade,
      p: palette.cheek,
      e: palette.eye,
      w: palette.glint,
    });

    // 5. Interactive hearts & star bursts
    for (var p = 0; p < particles.length; p++) {
      var pt = particles[p];
      if (pt.kind === "heart") {
        drawGrid(HEART_GRID, Math.round(pt.x) - 2, Math.round(pt.y) - 2, { h: palette.heart });
      } else {
        ctx2d.fillStyle = palette.star;
        ctx2d.fillRect(Math.round(pt.x), Math.round(pt.y) - 1, 1, 3);
        ctx2d.fillRect(Math.round(pt.x) - 1, Math.round(pt.y), 3, 1);
      }
    }
  }

  // ---- Ravelon Bridge Integration ---------------------------------------

  var saveTimer = null;
  function scheduleSave() {
    if (!ravelon || !ravelon.storage) return;
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      var payload = JSON.stringify({
        flavor: state.flavor,
        speed: state.speed,
        motionMode: state.motionMode,
        language: state.language,
        volume: state.volume,
        composerStatus: state.composerStatus,
        totalSeconds: Math.floor(state.totalSeconds),
        bestSeconds: Math.floor(state.bestSeconds),
        boops: state.boops,
      });
      ravelon.storage.set(STORAGE_KEY, payload).catch(function () {});
    }, 1500);
  }

  var lastStatusSentAt = 0;
  function syncComposerStatus(force) {
    if (!ravelon || !ravelon.composer) return;
    if (!state.composerStatus) {
      if (force) ravelon.composer.status(null).catch(function () {});
      return;
    }
    var now = Date.now();
    if (!force && now - lastStatusSentAt < 10000) return;
    lastStatusSentAt = now;
    var flavorName = t(FLAVORS[state.flavor].labelKey);
    var line = t(state.paused ? "composerStatusPaused" : "composerStatus", {
      flavor: flavorName,
      time: formatDuration(state.sessionSeconds, false),
      boops: state.boops,
    });
    ravelon.composer.status(line.slice(0, 80)).catch(function () {});
  }

  function setComposerBand(show) {
    state.composerBandActive = !!show;
    updateBandButton();
    if (!ravelon || !ravelon.composer) return;
    if (!show) {
      ravelon.composer.band(null).catch(function () {});
      return;
    }
    var flavorName = t(FLAVORS[state.flavor].labelKey);
    var text = t("composerBand", {
      flavor: flavorName,
      time: formatDuration(state.sessionSeconds, false),
      boops: state.boops,
    });
    ravelon.composer
      .band(text.slice(0, 200), {
        label: t("composerBandAction").slice(0, 32),
        command: "open-panel",
      })
      .catch(function () {});
  }

  function refreshTabs() {
    if (!ravelon || typeof ravelon.workspaceTabs !== "function") {
      state.tabsKnown = false;
      updateCrew();
      return;
    }
    ravelon
      .workspaceTabs()
      .then(function (list) {
        state.tabs = Array.isArray(list) ? list : [];
        state.tabsKnown = true;
        updateCrew();
      })
      .catch(function () {
        state.tabsKnown = false;
        updateCrew();
      });
  }

  // ---- DOM Wiring -------------------------------------------------------

  var el = {
    heading: document.getElementById("heading"),
    flavorBadge: document.getElementById("flavor-badge"),
    langLabel: document.getElementById("lang-label"),
    langSelect: document.getElementById("lang-select"),
    langAuto: document.getElementById("lang-auto"),
    timerPill: document.getElementById("timer-pill"),
    motionPill: document.getElementById("motion-pill"),
    timerCaption: document.getElementById("timer-caption"),
    playBtn: document.getElementById("play-btn"),
    soundBtn: document.getElementById("sound-btn"),
    boopBtn: document.getElementById("boop-btn"),
    stepBtn: document.getElementById("step-btn"),
    volumeLabel: document.getElementById("volume-label"),
    volumeValue: document.getElementById("volume-value"),
    volumeRange: document.getElementById("volume-range"),
    flavorHeading: document.getElementById("flavor-heading"),
    flavorHint: document.getElementById("flavor-hint"),
    flavorGrid: document.getElementById("flavor-grid"),
    flightHeading: document.getElementById("flight-heading"),
    speedLabel: document.getElementById("speed-label"),
    speedGroup: document.getElementById("speed-group"),
    motionLabel: document.getElementById("motion-label"),
    motionGroup: document.getElementById("motion-group"),
    motionNote: document.getElementById("motion-note"),
    workspaceHeading: document.getElementById("workspace-heading"),
    crewCount: document.getElementById("crew-count"),
    crewNote: document.getElementById("crew-note"),
    statusToggleLabel: document.getElementById("status-toggle-label"),
    statusToggleDesc: document.getElementById("status-toggle-desc"),
    statusToggle: document.getElementById("status-toggle"),
    bandBtn: document.getElementById("band-btn"),
    cheerBtn: document.getElementById("cheer-btn"),
    agentsBtn: document.getElementById("agents-btn"),
    statsHeading: document.getElementById("stats-heading"),
    resetBtn: document.getElementById("reset-btn"),
    statBestLabel: document.getElementById("stat-best-label"),
    statBest: document.getElementById("stat-best"),
    statTotalLabel: document.getElementById("stat-total-label"),
    statTotal: document.getElementById("stat-total"),
    statBoopsLabel: document.getElementById("stat-boops-label"),
    statBoops: document.getElementById("stat-boops"),
  };

  function renderFlavorButtons() {
    var nodes = FLAVOR_ORDER.map(function (id) {
      var flavor = FLAVORS[id];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "flavor-btn";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", state.flavor === id ? "true" : "false");
      btn.dataset.flavor = id;

      var swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = flavor.swatch;

      var name = document.createElement("span");
      name.className = "flavor-name";
      name.textContent = t(flavor.labelKey);

      btn.appendChild(swatch);
      btn.appendChild(name);
      btn.addEventListener("click", function () {
        selectFlavor(id);
      });
      return btn;
    });
    el.flavorGrid.replaceChildren.apply(el.flavorGrid, nodes);
  }

  function renderSpeedButtons() {
    var nodes = SPEED_ORDER.map(function (id) {
      var spd = SPEEDS[id];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", state.speed === id ? "true" : "false");
      btn.dataset.speed = id;
      btn.textContent = t(spd.labelKey);
      btn.addEventListener("click", function () {
        selectSpeed(id);
      });
      return btn;
    });
    el.speedGroup.replaceChildren.apply(el.speedGroup, nodes);
  }

  function renderMotionButtons() {
    var keyMap = { auto: "motionAuto", full: "motionFull", reduced: "motionReduced" };
    var nodes = MOTION_ORDER.map(function (id) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", state.motionMode === id ? "true" : "false");
      btn.dataset.motion = id;
      btn.textContent = t(keyMap[id]);
      btn.addEventListener("click", function () {
        selectMotion(id);
      });
      return btn;
    });
    el.motionGroup.replaceChildren.apply(el.motionGroup, nodes);
  }

  function updateCrew() {
    if (!state.tabsKnown) {
      el.crewCount.textContent = t("crewTabsMany", { count: 0 });
      el.crewNote.textContent = t("crewUnavailable");
      return;
    }
    var count = state.tabs.length;
    el.crewCount.textContent = count === 1 ? t("crewTabsOne") : t("crewTabsMany", { count: count });
    if (count === 0) {
      el.crewNote.textContent = t("crewNoteEmpty");
      return;
    }
    var kinds = {};
    for (var i = 0; i < state.tabs.length; i++) {
      var k = String(state.tabs[i].kind || "terminal");
      kinds[k] = (kinds[k] || 0) + 1;
    }
    var summary = Object.keys(kinds)
      .sort()
      .map(function (k) {
        return kinds[k] + " " + k;
      })
      .join(", ");
    el.crewNote.textContent = t("crewNoteActive", { count: count, kinds: summary });
  }

  function updateBandButton() {
    el.bandBtn.textContent = t(state.composerBandActive ? "bandClear" : "bandShow");
    el.bandBtn.setAttribute("aria-pressed", state.composerBandActive ? "true" : "false");
    el.bandBtn.classList.toggle("active", state.composerBandActive);
  }

  function updateSoundUi() {
    var supported = synth.isSupported();
    el.soundBtn.disabled = !supported;
    el.soundBtn.setAttribute("aria-pressed", state.soundOn ? "true" : "false");
    el.soundBtn.classList.toggle("active", state.soundOn);
    el.soundBtn.textContent = !supported ? t("soundUnavailable") : t(state.soundOn ? "soundOn" : "soundOff");
    el.volumeRange.value = String(state.volume);
    el.volumeValue.textContent = state.volume + "%";
  }

  function updateTimerUi() {
    var showTenths = !isReducedMotion() && !state.paused;
    var formatted = formatDuration(state.sessionSeconds, showTenths);
    el.timerPill.textContent = formatted;
    el.timerCaption.textContent = t("timerCaption", { time: formatted });
    el.statBest.textContent = formatDuration(state.bestSeconds, false);
    el.statTotal.textContent = formatDuration(state.totalSeconds, false);
    el.statBoops.textContent = String(state.boops);
  }

  function updateMotionUi() {
    var reduced = isReducedMotion();
    document.documentElement.dataset.reducedMotion = reduced ? "true" : "false";
    el.motionPill.hidden = !reduced;
    el.motionPill.textContent = t("timerReduced");
    el.stepBtn.hidden = !reduced;
    if (state.motionMode === "auto" && reduced) {
      el.motionNote.textContent = t("motionNoteSystem");
    } else if (reduced) {
      el.motionNote.textContent = t("motionNoteManual");
    } else {
      el.motionNote.textContent = t("motionNoteFull");
    }
    renderMotionButtons();
  }

  function updateTranslations() {
    var locale = activeLocale();
    document.documentElement.lang = locale;
    document.title = t("title");
    el.heading.textContent = t("title");
    el.flavorBadge.textContent = t(FLAVORS[state.flavor].labelKey);
    el.langLabel.textContent = t("langLabel");
    el.langSelect.setAttribute("aria-label", t("langLabel"));
    el.langSelect.value = state.language;
    el.langAuto.textContent = t("langAuto");
    canvas.setAttribute("aria-label", t("stageAria"));

    el.playBtn.textContent = t(state.paused ? "play" : "pause");
    el.playBtn.setAttribute("aria-pressed", state.paused ? "false" : "true");
    el.boopBtn.textContent = t("boop");
    el.stepBtn.textContent = t("stepPose");
    el.volumeLabel.textContent = t("volumeLabel");
    el.flavorHeading.textContent = t("flavorHeading");
    el.flavorHint.textContent = t("flavorHint");
    el.flightHeading.textContent = t("flightHeading");
    el.speedLabel.textContent = t("speedLabel");
    el.motionLabel.textContent = t("motionLabel");
    el.workspaceHeading.textContent = t("workspaceHeading");
    el.statusToggleLabel.textContent = t("statusToggleLabel");
    el.statusToggleDesc.textContent = t("statusToggleDesc");
    el.statusToggle.setAttribute("aria-checked", state.composerStatus ? "true" : "false");
    el.cheerBtn.textContent = t("cheer");
    el.agentsBtn.textContent = t("openAgents");
    el.statsHeading.textContent = t("statsHeading");
    el.resetBtn.textContent = t("reset");
    el.statBestLabel.textContent = t("statBest");
    el.statTotalLabel.textContent = t("statTotal");
    el.statBoopsLabel.textContent = t("statBoops");

    renderFlavorButtons();
    renderSpeedButtons();
    updateMotionUi();
    updateSoundUi();
    updateBandButton();
    updateCrew();
    updateTimerUi();
  }

  // ---- Actions ----------------------------------------------------------

  function selectFlavor(id) {
    if (!FLAVORS[id]) return;
    state.flavor = id;
    el.flavorBadge.textContent = t(FLAVORS[id].labelKey);
    renderFlavorButtons();
    renderScene(performance.now());
    syncComposerStatus(true);
    if (state.composerBandActive) setComposerBand(true);
    scheduleSave();
  }

  function selectSpeed(id) {
    if (!SPEEDS[id]) return;
    state.speed = id;
    synth.setTempoMultiplier(SPEEDS[id].mult);
    renderSpeedButtons();
    scheduleSave();
  }

  function selectMotion(mode) {
    if (MOTION_ORDER.indexOf(mode) < 0) return;
    state.motionMode = mode;
    updateMotionUi();
    updateTimerUi();
    renderScene(performance.now());
    syncLoopMode();
    scheduleSave();
  }

  function togglePaused() {
    state.paused = !state.paused;
    el.playBtn.textContent = t(state.paused ? "play" : "pause");
    el.playBtn.setAttribute("aria-pressed", state.paused ? "false" : "true");
    if (state.paused && synth.isPlaying()) {
      synth.stop();
    } else if (!state.paused && state.soundOn) {
      synth.start();
    }
    syncComposerStatus(true);
    updateTimerUi();
  }

  function toggleSound() {
    if (!synth.isSupported()) return;
    if (state.soundOn) {
      state.soundOn = false;
      synth.stop();
    } else {
      state.soundOn = true;
      synth.setVolume(state.volume / 100);
      synth.setTempoMultiplier(SPEEDS[state.speed].mult);
      if (!state.paused) synth.start();
    }
    updateSoundUi();
  }

  function boopCat(x, y) {
    state.boops += 1;
    state.boopUntil = performance.now() + 900;
    spawnBurst(x !== undefined ? x : CAT_X + 20, y !== undefined ? y : CAT_Y + 6, "heart");
    synth.playBoop();
    updateTimerUi();
    renderScene(performance.now());
    syncComposerStatus(true);
    scheduleSave();
  }

  function stepPose() {
    state.frame = (state.frame + 1) % 6;
    renderScene(performance.now());
  }

  el.langSelect.addEventListener("change", function () {
    state.language = el.langSelect.value;
    updateTranslations();
    syncComposerStatus(true);
    if (state.composerBandActive) setComposerBand(true);
    scheduleSave();
  });

  el.playBtn.addEventListener("click", togglePaused);
  el.soundBtn.addEventListener("click", toggleSound);
  el.boopBtn.addEventListener("click", function () {
    boopCat();
  });
  el.stepBtn.addEventListener("click", stepPose);

  el.volumeRange.addEventListener("input", function () {
    state.volume = Number(el.volumeRange.value);
    el.volumeValue.textContent = state.volume + "%";
    synth.setVolume(state.volume / 100);
    scheduleSave();
  });

  el.statusToggle.addEventListener("click", function () {
    state.composerStatus = !state.composerStatus;
    el.statusToggle.setAttribute("aria-checked", state.composerStatus ? "true" : "false");
    syncComposerStatus(true);
    scheduleSave();
  });

  el.bandBtn.addEventListener("click", function () {
    setComposerBand(!state.composerBandActive);
  });

  el.cheerBtn.addEventListener("click", function () {
    boopCat();
    if (ravelon && typeof ravelon.notify === "function") {
      ravelon
        .notify(
          t("cheerToast", {
            flavor: t(FLAVORS[state.flavor].labelKey),
            time: formatDuration(state.sessionSeconds, false),
            boops: state.boops,
          }),
          "ok",
        )
        .catch(function () {});
    }
  });

  el.agentsBtn.addEventListener("click", function () {
    if (ravelon && typeof ravelon.runCommand === "function") {
      ravelon.runCommand("go-agents").catch(function () {});
    }
  });

  el.resetBtn.addEventListener("click", function () {
    state.sessionSeconds = 0;
    state.totalSeconds = 0;
    state.bestSeconds = 0;
    state.boops = 0;
    updateTimerUi();
    syncComposerStatus(true);
    scheduleSave();
  });

  canvas.addEventListener("click", function (event) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      boopCat();
      return;
    }
    var x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    var y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    var onCat = x >= CAT_X - 4 && x <= CAT_X + 34 && y >= CAT_Y - 4 && y <= CAT_Y + 24;
    if (onCat) {
      boopCat(x, y);
    } else {
      spawnBurst(x, y, "star");
      renderScene(performance.now());
    }
  });

  canvas.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      boopCat();
    }
  });

  if (reducedMedia && typeof reducedMedia.addEventListener === "function") {
    reducedMedia.addEventListener("change", function () {
      updateMotionUi();
      updateTimerUi();
      renderScene(performance.now());
      syncLoopMode();
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") {
      if (synth.isPlaying()) synth.stop();
    } else if (state.soundOn && !state.paused) {
      synth.start();
    }
  });

  window.addEventListener("pagehide", function () {
    synth.stop();
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (calmTimer !== null) {
      clearInterval(calmTimer);
      calmTimer = null;
    }
  });

  // ---- Animation & Calm Clock Loops -------------------------------------

  var lastTick = performance.now();
  var frameAccum = 0;
  var uiAccum = 0;
  var saveAccum = 0;
  var rafId = null;
  var calmTimer = null;

  function advanceClocks(dt) {
    if (state.paused) return;
    state.sessionSeconds += dt;
    state.totalSeconds += dt;
    if (state.sessionSeconds > state.bestSeconds) {
      state.bestSeconds = state.sessionSeconds;
    }
    saveAccum += dt;
    if (saveAccum >= 15) {
      saveAccum = 0;
      scheduleSave();
    }
    syncComposerStatus(false);
  }

  function stepAnimation(now) {
    rafId = null;
    if (isReducedMotion()) {
      syncLoopMode();
      return;
    }
    var dt = Math.min(0.1, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;

    advanceClocks(dt);

    var mult = SPEEDS[state.speed].mult;
    if (!state.paused) {
      frameAccum += dt * 11 * mult;
      if (frameAccum >= 1) {
        state.frame = (state.frame + Math.floor(frameAccum)) % 6;
        frameAccum = frameAccum % 1;
      }
      for (var i = 0; i < stars.length; i++) {
        var star = stars[i];
        star.x -= dt * 42 * star.speed * mult;
        if (star.x < -3) {
          star.x = WIDTH + 3;
          star.y = 8 + ((i * 19 + state.frame * 7) % (HEIGHT - 16));
        }
        star.phase = (star.phase + dt * 8 * mult) % 6;
      }
    }
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.ttl -= dt;
      if (pt.ttl <= 0) particles.splice(p, 1);
    }
    renderScene(now);
    uiAccum += dt;
    if (uiAccum >= 0.1) {
      uiAccum = 0;
      updateTimerUi();
    }

    rafId = requestAnimationFrame(stepAnimation);
  }

  function calmTick() {
    var now = performance.now();
    var dt = Math.min(2.0, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;
    advanceClocks(dt);
    if (particles.length && now >= state.boopUntil) {
      particles = [];
      renderScene(now);
    }
    updateTimerUi();
  }

  function syncLoopMode() {
    lastTick = performance.now();
    if (isReducedMotion()) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (calmTimer === null) {
        calmTimer = setInterval(calmTick, 1000);
      }
    } else {
      if (calmTimer !== null) {
        clearInterval(calmTimer);
        calmTimer = null;
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(stepAnimation);
      }
    }
  }

  // ---- Init & Saved State Hydration -------------------------------------

  function hydrate() {
    if (!ravelon || !ravelon.storage) return;
    ravelon.storage
      .get(STORAGE_KEY)
      .then(function (raw) {
        if (!raw) return;
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (FLAVORS[parsed.flavor]) state.flavor = parsed.flavor;
          if (SPEEDS[parsed.speed]) state.speed = parsed.speed;
          if (MOTION_ORDER.indexOf(parsed.motionMode) >= 0) state.motionMode = parsed.motionMode;
          if (parsed.language === "auto" || parsed.language === "en" || parsed.language === "de") {
            state.language = parsed.language;
          }
          if (typeof parsed.volume === "number" && parsed.volume >= 0 && parsed.volume <= 100) {
            state.volume = Math.round(parsed.volume / 5) * 5;
          }
          if (typeof parsed.composerStatus === "boolean") state.composerStatus = parsed.composerStatus;
          if (typeof parsed.totalSeconds === "number" && parsed.totalSeconds >= 0) state.totalSeconds = parsed.totalSeconds;
          if (typeof parsed.bestSeconds === "number" && parsed.bestSeconds >= 0) state.bestSeconds = parsed.bestSeconds;
          if (typeof parsed.boops === "number" && parsed.boops >= 0) state.boops = Math.floor(parsed.boops);
        }
        synth.setVolume(state.volume / 100);
        synth.setTempoMultiplier(SPEEDS[state.speed].mult);
        updateTranslations();
        renderScene(performance.now());
        syncLoopMode();
        if (state.composerStatus) syncComposerStatus(true);
      })
      .catch(function () {});
  }

  if (ravelon && typeof ravelon.on === "function") {
    ravelon.on("theme", function () {
      renderScene(performance.now());
    });
  }

  updateTranslations();
  renderScene(performance.now());
  hydrate();
  refreshTabs();
  setInterval(refreshTabs, 15000);
  syncLoopMode();
})();
