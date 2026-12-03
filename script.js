(() => {
	"use strict";

	/* CORE STORAGE KEYS AND DEFAULTS */
	const KEY_NAME = "beelzebub.callsign";
	const KEY_BOARD = "beelzebub.board.v1";
	const DEFAULT_NAME = "PILOT";
	const MAX_ROWS = 10;

	/* ---------- DEFAULT LEADERBOARD ENTRIES ---------- */
	const SEED = {
		arcade: [
			{ name: "NOVA", score: 550, date: "11/21/2026", won: true },
			{ name: "ACE", score: 520, date: "11/20/2026", won: true },
			{ name: "JUN", score: 210, date: "11/22/2026", won: false },
			{ name: "RAVEN", score: 150, date: "11/23/2026", won: false },
			{ name: "ZED", score: 90, date: "11/23/2026", won: false }
		],
		endless: [
			{ name: "ACE", score: 1240, date: "11/20/2026", won: false },
			{ name: "NOVA", score: 980, date: "11/21/2026", won: false },
			{ name: "JUN", score: 540, date: "11/22/2026", won: false },
			{ name: "RAVEN", score: 310, date: "11/23/2026", won: false }
		]
	};

	/* ---------- SAFE STORAGE ---------- */
	const store = {
		get(k) { try { return localStorage.getItem(k); } catch { return null; } },
		set(k, v) { try { localStorage.setItem(k, v); } catch { /* IGNORE UNAVAILABLE STORAGE */ } }
	};

	/* ---------- PILOT NAME ---------- */
	const cleanName = (raw) =>
		String(raw || "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 10);

	let pilot = cleanName(store.get(KEY_NAME)) || DEFAULT_NAME;
	const getName = () => pilot;

	function setName(raw) {
		pilot = cleanName(raw) || DEFAULT_NAME;
		store.set(KEY_NAME, cleanName(raw));
		renderAll();
	}

	/* ---------- LEADERBOARD DATA ---------- */
	function keepBestScores(entries) {
		const bestByName = new Map();
		entries.forEach(entry => {
			const best = bestByName.get(entry.name);
			if (!best || entry.score > best.score) bestByName.set(entry.name, entry);
		});
		return Array.from(bestByName.values()).sort((a, b) => b.score - a.score);
	}

	function loadBoard() {
		try {
			const data = JSON.parse(store.get(KEY_BOARD));
			if (data && Array.isArray(data.arcade) && Array.isArray(data.endless)) {
				data.arcade = keepBestScores(data.arcade);
				data.endless = keepBestScores(data.endless);
				return data;
			}
		} catch { /* FALL THROUGH TO SEED DATA */ }
		return JSON.parse(JSON.stringify(SEED));
	}
	let board = loadBoard();
	const saveBoard = () => store.set(KEY_BOARD, JSON.stringify(board));

	function bestFor(mode, name) {
		return board[mode].filter(e => e.name === name).reduce((m, e) => Math.max(m, e.score), 0);
	}

	/* ---------- LEADERBOARD AND HUD RENDERING ---------- */
	function cell(text, cls) {
		const td = document.createElement("td");
		if (cls) td.className = cls;
		td.textContent = text;
		return td;
	}

	function renderBoard(mode) {
		const body = document.getElementById("board-" + mode);
		if (!body) return;
		body.textContent = "";
		board[mode].slice(0, MAX_ROWS).forEach((e, i) => {
			const tr = document.createElement("tr");
			if (e.name === pilot) tr.className = "me";
			tr.append(
				cell(i + 1, "rank"),
				cell(e.name + (e.won ? " ★" : "")),
				cell(e.score, "score"),
				cell(e.date, "date")
			);
			body.appendChild(tr);
		});
	}

	function renderAll() {
		document.querySelectorAll(".pilot-name").forEach(el => (el.textContent = pilot));
		document.querySelectorAll(".best-arcade").forEach(el => (el.textContent = bestFor("arcade", pilot)));
		document.querySelectorAll(".best-endless").forEach(el => (el.textContent = bestFor("endless", pilot)));
		renderBoard("arcade");
		renderBoard("endless");
	}

	function submitScore(mode, score, won = false) {
		const entry = {
			name: pilot,
			score: Math.max(0, Math.round(score)),
			date: new Date().toLocaleDateString("en-US"),
			won: !!won
		};

		const existingEntry = board[mode]
			.filter(candidate => candidate.name === pilot)
			.reduce((best, candidate) => !best || candidate.score > best.score ? candidate : best, null);
		const savedEntry = existingEntry && existingEntry.score >= entry.score ? existingEntry : entry;
		board[mode] = board[mode].filter(candidate => candidate.name !== pilot || candidate === savedEntry);
		if (savedEntry === entry) board[mode].push(entry);
		board[mode].sort((a, b) => b.score - a.score);
		const idx = board[mode].indexOf(savedEntry);
		board[mode] = board[mode].slice(0, MAX_ROWS);
		saveBoard();
		renderAll();
		return idx >= 0 && idx < MAX_ROWS ? idx + 1 : 0;
	}

	function finishGame({ mode = "arcade", score = 0, enemies = 0, won = false, hullBonus = 0 } = {}) {
		const rank = submitScore(mode, score, won);
		const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
		const rankText = rank ? "LEADERBOARD RANK #" + rank : "OUTSIDE TOP " + MAX_ROWS;
		if (won) {
			set("winScore", score + (hullBonus ? " (HULL BONUS +" + hullBonus + ")" : ""));
			set("winEnemies", enemies);
			set("winRank", rankText);
		} else {
			set("loseScore", score);
			set("loseEnemies", enemies);
			set("loseRank", rankText);
		}
		location.hash = won ? "#win" : "#lose";
		return rank;
	}

	window.Beelzebub = { getName, setName, submitScore, finishGame };

	/* =====================================================================
	   RETRO SYNTH AUDIO
	   ===================================================================== */
	let soundOn = true;
	let audioCtx = null;
	let backgroundMusic = null;
	let currentMusicTrack = "main";
	let pendingMusicTrack = null;
	let musicUnlocked = false;
	const failedMusicTracks = new Set();

	function setBackgroundMusic(track) {
		currentMusicTrack = track;
		if (!soundOn || !backgroundMusic || !musicUnlocked) return;

		const source = track === "game" ? "Audio/ingame.mp3" : "Audio/main.mp3";
		if (backgroundMusic.getAttribute("src") !== source) {
			backgroundMusic.src = source;
			backgroundMusic.load();
		}

		if (failedMusicTracks.has(track)) return;

		if (backgroundMusic.paused) {
			if (pendingMusicTrack === track) return;
			pendingMusicTrack = track;
			const playback = backgroundMusic.play();
			if (playback) {
				playback.then(
					() => {
						if (pendingMusicTrack === track) pendingMusicTrack = null;
					},
					error => {
						if (pendingMusicTrack === track) pendingMusicTrack = null;
						if (currentMusicTrack !== track || error.name === "NotAllowedError" || error.name === "AbortError") return;
						failedMusicTracks.add(track);
						console.error("Background music could not be played.", error);
					}
				);
			} else {
				pendingMusicTrack = null;
			}
		}
	}

	function playTone(freq, duration, type = "square", volume = 0.08, endFreq = null) {
		if (!soundOn) return;
		try {
			const Ctx = window.AudioContext || window.webkitAudioContext;
			if (!audioCtx) audioCtx = new Ctx();
			if (audioCtx.state === "suspended") audioCtx.resume();

			const osc = audioCtx.createOscillator();
			const gain = audioCtx.createGain();
			osc.type = type;
			osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
			if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, audioCtx.currentTime + duration);

			gain.gain.setValueAtTime(volume, audioCtx.currentTime);
			gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

			osc.connect(gain);
			gain.connect(audioCtx.destination);
			osc.start();
			osc.stop(audioCtx.currentTime + duration);
		} catch { /* AUDIO BLOCKED BY THE BROWSER */ }
	}

	const sfx = {
		shoot: () => playTone(680, 0.12, "sawtooth", 0.07, 180),
		hit:   () => playTone(520, 0.16, "triangle", 0.1, 980),
		miss:  () => playTone(160, 0.18, "square", 0.07, 90),
		hurt:  () => playTone(120, 0.3, "sawtooth", 0.12, 45),
		powerup: () => { playTone(660, 0.12, "triangle", 0.1, 990); setTimeout(() => playTone(880, 0.16, "triangle", 0.1, 1320), 120); },
		gluttony: () => { playTone(220, 0.2, "sawtooth", 0.1, 660); setTimeout(() => playTone(440, 0.24, "square", 0.08, 110), 160); },
		win:   () => { playTone(523, 0.14, "triangle", 0.1); setTimeout(() => playTone(659, 0.14, "triangle", 0.1), 130); setTimeout(() => playTone(784, 0.28, "triangle", 0.1), 260); }
	};

	/* =====================================================================
	   GAME ENGINE
	   ===================================================================== */
	const ARCADE_GOAL = 30;
	const MAX_LIVES = 3;
	const RING_RADII = [0.225, 0.375, 0.465]; // A (close), B (mid), C (far)
	const RING_POINTS = [10, 15, 20];
	const RING_LETTERS = ["a", "b", "c"];
	const POWERUP_SPAWN_DELAY_MS = 4000;
	const SHIELD_SPAWN_INTERVAL_MS = 18000;
	const SHIELD_DURATION_MS = 5000;
	const GLUTTONY_KILL_REQUIREMENT = 10;
	const ENEMY_TYPES = [
		{ color: "red", cls: "enemy--demon", hex: "#ff3b3b" },
		{ color: "blue", cls: "enemy--normal", hex: "#3b8bff" },
		{ color: "yellow", cls: "enemy--alien", hex: "#ffe03b" },
		{ color: "green", cls: "enemy--green", hex: "#39ff14" }
	];

	const state = {
		mode: "arcade",
		running: false,
		paused: false,
		lives: 3,
		score: 0,
		destroyed: 0,
		gluttonyCharge: 0,
		sector: 8,
		ammo: "red",
		enemies: [],
		powerup: null,
		shieldPickup: null,
		shieldExpiresAt: null,
		nextId: 1,
		spawnTimer: null,
		moveTimer: null,
		powerupTimer: null,
		shieldSpawnTimer: null,
		shieldTimer: null,
		elapsedMs: 0,
		runStartedAt: null
	};

	const DIFFICULTY_RAMP_MS = 90000;
	const INITIAL_SPAWN_INTERVAL_MS = 7000;
	const MIN_SPAWN_INTERVAL_MS = 1800;
	const INITIAL_MOVE_INTERVAL_MS = 8000;
	const MIN_MOVE_INTERVAL_MS = 2200;

	let radarScreen, enemyLayer, playerShip;
	let livesEl, facingEl, scoreEl, barStatusEl, pauseStatsEl;
	let ammoSwitches, rangeBtns, joystickZone, joystickBase, joystickKnob;
	let gluttonyButton, gluttonyChargeEl;

	const sectorToAngle = (sector) => (sector - 1) * 45 + 22.5;
	const gameElapsedMs = () =>
		state.elapsedMs + (state.runStartedAt === null ? 0 : performance.now() - state.runStartedAt);
	const progressiveInterval = (initial, minimum) => {
		const progress = Math.min(gameElapsedMs() / DIFFICULTY_RAMP_MS, 1);
		return initial - (initial - minimum) * progress;
	};

	function getRadarPos(sector, ring) {
		const w = radarScreen.clientWidth || 300;
		const h = radarScreen.clientHeight || 300;
		const size = Math.min(w, h);
		const r = RING_RADII[ring] * size;
		const rad = (sectorToAngle(sector) - 90) * (Math.PI / 180);
		return {
			left: 50 + (Math.cos(rad) * r / w) * 100,
			top: 50 + (Math.sin(rad) * r / h) * 100,
			rPx: r
		};
	}

	function updateCoordinateLabels() {
		document.querySelectorAll(".radar-coordinate--taken").forEach(el => el.classList.remove("radar-coordinate--taken"));
		state.enemies.forEach(e => {
			const sel = `.radar-sector--${e.sector} .radar-coordinate--${RING_LETTERS[e.ring]}`;
			const label = document.querySelector(sel);
			if (label) label.classList.add("radar-coordinate--taken");
		});
	}

	function positionAllEnemies() {
		state.enemies.forEach(e => {
			const pos = getRadarPos(e.sector, e.ring);
			e.el.style.left = pos.left + "%";
			e.el.style.top = pos.top + "%";
		});
	}

	function positionAllPowerups() {
		[state.powerup, state.shieldPickup].forEach(powerup => {
			if (!powerup) return;
			const pos = getRadarPos(powerup.sector, powerup.ring);
			powerup.el.style.left = pos.left + "%";
			powerup.el.style.top = pos.top + "%";
		});
	}

	function updateHUD(statusMsg) {
		if (livesEl) livesEl.textContent = state.lives;
		if (facingEl) facingEl.textContent = "Sector " + state.sector;
		if (scoreEl) scoreEl.textContent = state.score;
		if (pauseStatsEl) pauseStatsEl.textContent = `SCORE: ${state.score} | HULL: ${state.lives}`;
		if (playerShip) {
			playerShip.style.transform = `translate(-50%, -50%) rotate(${sectorToAngle(state.sector)}deg)`;
		}
		if (barStatusEl && statusMsg !== undefined) {
			barStatusEl.textContent = statusMsg;
		}
	}

	function setSector(newSector) {
		const wrapped = ((newSector - 1) % 8 + 8) % 8 + 1;
		state.sector = wrapped;
		updateHUD();
	}

	function setAmmo(color) {
		state.ammo = color;
		ammoSwitches.forEach(sw => {
			sw.setAttribute("aria-pressed", String(sw.dataset.color === color));
		});
	}

	function updateGluttonyButton() {
		if (!gluttonyButton) return;
		const ready = state.gluttonyCharge >= GLUTTONY_KILL_REQUIREMENT;
		gluttonyButton.disabled = !ready;
		gluttonyButton.classList.toggle("gluttony-ready", ready);
		gluttonyButton.setAttribute(
			"aria-label",
			ready ? "Gluttony ultimate ready. Press F or activate button." :
				`Gluttony ultimate charge: ${state.gluttonyCharge} of ${GLUTTONY_KILL_REQUIREMENT}.`
		);
		if (gluttonyChargeEl) {
			gluttonyChargeEl.textContent = `${Math.min(state.gluttonyCharge, GLUTTONY_KILL_REQUIREMENT)}/${GLUTTONY_KILL_REQUIREMENT}`;
		}
	}

	/* ---------- LASER VISUAL ---------- */
	function fireLaserVisual(sector, ring, colorHex) {
		const pos = getRadarPos(sector, ring);
		const beam = document.createElement("div");
		beam.className = "laser-beam";
		beam.style.setProperty("--laser-color", colorHex);
		beam.style.height = pos.rPx + "px";
		beam.style.transform = `translate(-50%, -100%) rotate(${sectorToAngle(sector)}deg)`;
		enemyLayer.appendChild(beam);
		setTimeout(() => beam.remove(), 220);
	}

	/* ---------- SHOOTING LOGIC ---------- */
	function fireAt(ring) {
		if (!state.running || state.paused) return;

		const btn = document.querySelector(`.range-btn[data-ring="${ring}"]`);
		if (btn && btn.classList.contains("cooling")) return;
		if (btn) {
			btn.classList.add("cooling");
			setTimeout(() => btn.classList.remove("cooling"), 180);
		}

		const powerupTarget = state.powerup &&
			state.powerup.sector === state.sector &&
			state.powerup.ring === ring;
		const shieldTarget = state.shieldPickup &&
			state.shieldPickup.sector === state.sector &&
			state.shieldPickup.ring === ring;
		const typeObj = ENEMY_TYPES.find(t => t.color === state.ammo) || ENEMY_TYPES[0];
		const laserColor = shieldTarget ? "#3b8bff" : powerupTarget ? "#39ff14" : typeObj.hex;
		fireLaserVisual(state.sector, ring, laserColor);
		sfx.shoot();

		if (powerupTarget) {
			removePowerup(true);
			state.lives = Math.min(MAX_LIVES, state.lives + 1);
			sfx.powerup();
			updateHUD("HULL REGEN! +1 HULL");
			schedulePowerup();
			return;
		}
		if (shieldTarget) {
			removeShieldPickup(true);
			activateShield();
			sfx.powerup();
			updateHUD("SHIELD ACTIVE // 5 SEC");
			return;
		}

		const idx = state.enemies.findIndex(
			e => e.sector === state.sector && e.ring === ring && e.color === state.ammo
		);

		if (idx !== -1) {
			const target = state.enemies[idx];
			state.enemies.splice(idx, 1);
			target.el.classList.add("enemy--destroyed");
			setTimeout(() => target.el.remove(), 300);

			const pts = RING_POINTS[ring];
			state.score += pts;
			state.destroyed += 1;
			state.gluttonyCharge = Math.min(
				GLUTTONY_KILL_REQUIREMENT,
				state.gluttonyCharge + 2
			);
			updateGluttonyButton();
			sfx.hit();

			const goalText = state.mode === "arcade"
				? `HIT! +${pts} (${state.destroyed}/${ARCADE_GOAL})`
				: `HIT! +${pts} (KILLS: ${state.destroyed})`;
			updateHUD(goalText);
			updateCoordinateLabels();

			if (state.mode === "arcade" && state.destroyed >= ARCADE_GOAL) {
				endMatch(true);
			}
		} else {
			state.score = Math.max(0, state.score - 5);
			state.gluttonyCharge = 0;
			updateGluttonyButton();
			sfx.miss();
			updateHUD("MISS! -5 // STREAK RESET");
		}
	}

	function activateGluttony() {
		if (!state.running || state.paused || state.gluttonyCharge < GLUTTONY_KILL_REQUIREMENT || state.enemies.length === 0) return;

		const targets = state.enemies.splice(0);
		targets.forEach(enemy => {
			enemy.el.classList.add("enemy--destroyed");
			setTimeout(() => enemy.el.remove(), 300);
			state.score += RING_POINTS[enemy.ring];
			state.destroyed += 1;
		});
		state.gluttonyCharge = 0;
		updateGluttonyButton();
		updateCoordinateLabels();
		sfx.gluttony();
		updateHUD(`GLUTTONY! ${targets.length} ENEMIES DESTROYED`);

		if (state.mode === "arcade" && state.destroyed >= ARCADE_GOAL) {
			endMatch(true);
		}
	}

	/* ---------- ENEMY SPAWN AND MOVEMENT ---------- */
	function removePowerup(animate = false) {
		if (!state.powerup) return;
		const el = state.powerup.el;
		state.powerup = null;
		if (animate) {
			el.classList.add("powerup--collected");
			setTimeout(() => el.remove(), 220);
		} else {
			el.remove();
		}
	}

	function removeShieldPickup(animate = false) {
		if (!state.shieldPickup) return;
		const el = state.shieldPickup.el;
		state.shieldPickup = null;
		if (animate) {
			el.classList.add("powerup--collected");
			setTimeout(() => el.remove(), 220);
		} else {
			el.remove();
		}
	}

	function getFreePowerupCells() {
		const occupiedSectors = new Set(state.enemies.map(enemy => enemy.sector));
		if (state.powerup) occupiedSectors.add(state.powerup.sector);
		if (state.shieldPickup) occupiedSectors.add(state.shieldPickup.sector);

		const cells = [];
		for (let sector = 1; sector <= 8; sector += 1) {
			if (occupiedSectors.has(sector)) continue;
			for (let ring = 0; ring < RING_RADII.length; ring += 1) {
				cells.push({ sector, ring });
			}
		}
		return cells;
	}

	function spawnPowerup() {
		if (!state.running || state.paused || state.lives >= MAX_LIVES || state.powerup) return;
		clearTimeout(state.powerupTimer);
		state.powerupTimer = null;

		const freeCells = getFreePowerupCells();
		if (freeCells.length === 0) {
			schedulePowerup();
			return;
		}

		const { sector, ring } = freeCells[Math.floor(Math.random() * freeCells.length)];
		const el = document.createElement("div");
		el.className = "powerup";
		el.setAttribute("aria-label", "Green health power-up");
		el.dataset.sector = String(sector);
		el.dataset.ring = String(ring);
		const pos = getRadarPos(sector, ring);
		el.style.left = pos.left + "%";
		el.style.top = pos.top + "%";
		enemyLayer.appendChild(el);
		state.powerup = { sector, ring, el };
	}

	function spawnShieldPickup() {
		if (!state.running || state.paused || state.shieldPickup || state.shieldExpiresAt !== null) return;

		const freeCells = getFreePowerupCells();
		if (freeCells.length === 0) {
			scheduleShieldPickup();
			return;
		}

		const { sector, ring } = freeCells[Math.floor(Math.random() * freeCells.length)];
		const el = document.createElement("div");
		el.className = "powerup powerup--shield";
		el.setAttribute("aria-label", "Blue shield power-up");
		el.dataset.sector = String(sector);
		el.dataset.ring = String(ring);
		const pos = getRadarPos(sector, ring);
		el.style.left = pos.left + "%";
		el.style.top = pos.top + "%";
		enemyLayer.appendChild(el);
		state.shieldPickup = { sector, ring, el };
	}

	function schedulePowerup() {
		if (!state.running || state.paused || state.lives >= MAX_LIVES || state.powerup || state.powerupTimer) return;
		state.powerupTimer = setTimeout(() => {
			state.powerupTimer = null;
			if (!state.running || state.paused) return;
			spawnPowerup();
		}, POWERUP_SPAWN_DELAY_MS);
	}

	function scheduleShieldPickup() {
		if (!state.running || state.paused || state.shieldPickup || state.shieldExpiresAt !== null || state.shieldSpawnTimer) return;
		state.shieldSpawnTimer = setTimeout(() => {
			state.shieldSpawnTimer = null;
			if (!state.running || state.paused) return;
			spawnShieldPickup();
		}, SHIELD_SPAWN_INTERVAL_MS);
	}

	function scheduleShieldExpiry() {
		if (state.shieldExpiresAt === null) return;
		clearTimeout(state.shieldTimer);
		const remaining = state.shieldExpiresAt - gameElapsedMs();
		if (remaining <= 0) {
			expireShield();
			return;
		}
		state.shieldTimer = setTimeout(() => {
			state.shieldTimer = null;
			if (!state.running || state.paused) return;
			expireShield();
		}, remaining);
	}

	function activateShield() {
		state.shieldExpiresAt = gameElapsedMs() + SHIELD_DURATION_MS;
		if (playerShip) playerShip.classList.add("shield-active");
		scheduleShieldExpiry();
	}

	function expireShield() {
		state.shieldTimer = null;
		state.shieldExpiresAt = null;
		if (playerShip) playerShip.classList.remove("shield-active");
		updateHUD("SHIELD OFFLINE");
		scheduleShieldPickup();
	}

	function clearShield() {
		clearTimeout(state.shieldTimer);
		state.shieldTimer = null;
		state.shieldExpiresAt = null;
		if (playerShip) playerShip.classList.remove("shield-active");
	}

	function spawnEnemy() {
		if (!state.running || state.paused) return;

		const occupiedC = new Set(state.enemies.filter(e => e.ring === 2).map(e => e.sector));
		if (state.powerup) occupiedC.add(state.powerup.sector);
		if (state.shieldPickup) occupiedC.add(state.shieldPickup.sector);
		const freeSectors = [1, 2, 3, 4, 5, 6, 7, 8].filter(s => !occupiedC.has(s));
		if (freeSectors.length === 0) return;

		const sector = freeSectors[Math.floor(Math.random() * freeSectors.length)];
		const type = ENEMY_TYPES[Math.floor(Math.random() * ENEMY_TYPES.length)];

		const el = document.createElement("div");
		el.className = `enemy ${type.cls}`;
		const pos = getRadarPos(sector, 2);
		el.style.left = pos.left + "%";
		el.style.top = pos.top + "%";
		enemyLayer.appendChild(el);

		state.enemies.push({
			id: state.nextId++,
			sector,
			ring: 2,
			color: type.color,
			cls: type.cls,
			el
		});

		updateCoordinateLabels();
	}

	function advanceEnemies() {
		if (!state.running || state.paused) return;

		const surviving = [];
		let hullHit = false;
		let shieldBlocked = false;
		const shieldActive = state.shieldExpiresAt !== null && gameElapsedMs() < state.shieldExpiresAt;

		state.enemies.forEach(e => {
			if (e.ring > 0) {
				e.ring -= 1;
				const pos = getRadarPos(e.sector, e.ring);
				e.el.style.left = pos.left + "%";
				e.el.style.top = pos.top + "%";
				surviving.push(e);
			} else {
				e.el.style.left = "50%";
				e.el.style.top = "50%";
				e.el.classList.add(shieldActive ? "enemy--destroyed" : "enemy--hit-ship");
				setTimeout(() => e.el.remove(), 300);
				if (shieldActive) {
					shieldBlocked = true;
				} else {
					state.lives -= 1;
					hullHit = true;
				}
			}
		});

		state.enemies = surviving;
		updateCoordinateLabels();

		if (hullHit) {
			sfx.hurt();
			if (playerShip) {
				playerShip.style.filter = "drop-shadow(0 0 14px #ff3b3b)";
				setTimeout(() => { if (playerShip) playerShip.style.filter = ""; }, 260);
			}
			updateHUD("HULL BREACH! -1 HULL");
			if (state.lives > 0) spawnPowerup();
			if (state.lives <= 0) {
				endMatch(false);
			}
		} else if (shieldBlocked) {
			updateHUD("SHIELD BLOCKED HULL BREACH");
		}
	}

	function clearTimers() {
		clearTimeout(state.spawnTimer);
		clearTimeout(state.moveTimer);
		clearTimeout(state.powerupTimer);
		clearTimeout(state.shieldSpawnTimer);
		clearTimeout(state.shieldTimer);
		state.spawnTimer = null;
		state.moveTimer = null;
		state.powerupTimer = null;
		state.shieldSpawnTimer = null;
		state.shieldTimer = null;
	}

	function startTimers() {
		clearTimers();

		function scheduleSpawn() {
			if (!state.running || state.paused) return;
			state.spawnTimer = setTimeout(() => {
				state.spawnTimer = null;
				if (!state.running || state.paused) return;
				spawnEnemy();
				scheduleSpawn();
			}, progressiveInterval(INITIAL_SPAWN_INTERVAL_MS, MIN_SPAWN_INTERVAL_MS));
		}

		function scheduleMove() {
			if (!state.running || state.paused) return;
			state.moveTimer = setTimeout(() => {
				state.moveTimer = null;
				if (!state.running || state.paused) return;
				advanceEnemies();
				scheduleMove();
			}, progressiveInterval(INITIAL_MOVE_INTERVAL_MS, MIN_MOVE_INTERVAL_MS));
		}

		scheduleSpawn();
		scheduleMove();
		schedulePowerup();
		scheduleShieldPickup();
		scheduleShieldExpiry();
	}

	function startMatch(mode = state.mode) {
		clearTimers();
		state.mode = mode;
		state.running = true;
		state.paused = false;
		state.elapsedMs = 0;
		state.runStartedAt = performance.now();
		state.lives = MAX_LIVES;
		state.score = 0;
		state.destroyed = 0;
		state.gluttonyCharge = 0;
		state.sector = 8;
		state.enemies.forEach(e => e.el.remove());
		state.enemies = [];
		removePowerup();
		removeShieldPickup();
		clearShield();
		if (enemyLayer) enemyLayer.textContent = "";

		updateGluttonyButton();
		setAmmo("red");
		updateCoordinateLabels();
		updateHUD(mode === "arcade" ? `ARCADE // 0/${ARCADE_GOAL}` : "ENDLESS // SURVIVE");
		setBackgroundMusic("game");
		startTimers();
	}

	function pauseMatch() {
		if (!state.running) return;
		state.elapsedMs = gameElapsedMs();
		state.runStartedAt = null;
		state.paused = true;
		clearTimers();
		updateHUD("PAUSED");
	}

	function resumeMatch() {
		if (!state.running) return;
		state.paused = false;
		state.runStartedAt = performance.now();
		updateHUD(state.mode === "arcade" ? `ARCADE // ${state.destroyed}/${ARCADE_GOAL}` : "ENDLESS // SURVIVE");
		startTimers();
	}

	function stopMatch() {
		state.running = false;
		state.paused = false;
		state.runStartedAt = null;
		clearTimers();
		state.enemies.forEach(e => e.el.remove());
		state.enemies = [];
		removePowerup();
		removeShieldPickup();
		clearShield();
		updateCoordinateLabels();
		setBackgroundMusic("main");
	}

	function endMatch(won) {
		state.running = false;
		state.paused = false;
		state.runStartedAt = null;
		clearTimers();
		removePowerup();
		removeShieldPickup();
		clearShield();
		const hullBonus = won ? state.lives * 50 : 0;
		const finalScore = state.score + hullBonus;
		if (won) sfx.win();
		finishGame({
			mode: state.mode,
			score: finalScore,
			enemies: state.destroyed,
			won,
			hullBonus
		});
	}

	/* =====================================================================
	   PAGE, CONTROL, AND JOYSTICK WIRING
	   ===================================================================== */
	document.addEventListener("DOMContentLoaded", () => {
		const input = document.getElementById("nick");
		backgroundMusic = document.getElementById("backgroundMusic");
		backgroundMusic.volume = 0.35;
		radarScreen = document.getElementById("radarScreen");
		enemyLayer = document.getElementById("enemyLayer");
		playerShip = document.getElementById("playerShip");
		livesEl = document.getElementById("livesValue");
		facingEl = document.getElementById("facingValue");
		scoreEl = document.getElementById("scoreValue");
		barStatusEl = document.getElementById("barStatus");
		pauseStatsEl = document.querySelector("#pause .menu-hi:nth-of-type(2)");
		ammoSwitches = document.querySelectorAll(".ammo-switch");
		rangeBtns = document.querySelectorAll(".range-btn");
		joystickZone = document.getElementById("joystickZone");
		joystickBase = document.getElementById("joystickBase");
		joystickKnob = document.getElementById("joystickKnob");
		gluttonyButton = document.getElementById("gluttonyButton");
		gluttonyChargeEl = document.getElementById("gluttonyCharge");
		updateGluttonyButton();

		if (input) {
			input.value = pilot === DEFAULT_NAME && !cleanName(store.get(KEY_NAME)) ? "" : pilot;
			input.addEventListener("input", () => {
				const cleaned = input.value.toUpperCase().replace(/[^A-Z0-9 ]/g, "");
				if (input.value !== cleaned) input.value = cleaned;
				setName(cleaned);
			});
		}

		setBackgroundMusic("main");
		const retryBackgroundMusic = () => {
			musicUnlocked = true;
			setBackgroundMusic(currentMusicTrack);
		};
		document.addEventListener("pointerdown", retryBackgroundMusic);
		document.addEventListener("keydown", retryBackgroundMusic);

		window.addEventListener("hashchange", () => {
			if (["#game", "#pause", "#win", "#lose"].includes(location.hash)) {
				if (state.running) setBackgroundMusic("game");
			} else {
				stopMatch();
			}
		});

		document.querySelectorAll('#arcade a[href="#game"], #endless a[href="#game"]').forEach(btn => {
			btn.addEventListener("click", (e) => {
				if (!cleanName(store.get(KEY_NAME))) {
					e.preventDefault();
					location.hash = "#home";
					if (input) {
						input.focus();
						input.classList.add("nick-input--error");
						setTimeout(() => input.classList.remove("nick-input--error"), 1200);
					}
					return;
				}
				const mode = btn.closest("#endless") ? "endless" : "arcade";
				startMatch(mode);
			});
		});

		document.querySelectorAll('a[href="#pause"]').forEach(a => a.addEventListener("click", pauseMatch));

		const pauseBtns = document.querySelectorAll('#pause a[href="#game"]');
		if (pauseBtns[0]) pauseBtns[0].addEventListener("click", resumeMatch);
		if (pauseBtns[1]) pauseBtns[1].addEventListener("click", () => startMatch());

		document.querySelectorAll('#win a[href="#game"], #lose a[href="#game"]').forEach(btn => {
			btn.addEventListener("click", () => startMatch());
		});

		document.querySelectorAll('a[href="#home"], a[href="#leaderboard"]').forEach(btn => {
			btn.addEventListener("click", stopMatch);
		});

		const soundBtn = document.querySelector("#settingsBar button.bar-btn");
		if (soundBtn) {
			soundBtn.addEventListener("click", () => {
				soundOn = !soundOn;
				soundBtn.textContent = soundOn ? "SOUND: ON" : "SOUND: OFF";
				if (soundOn) setBackgroundMusic(currentMusicTrack);
				else if (backgroundMusic) backgroundMusic.pause();
			});
		}

		ammoSwitches.forEach(sw => {
			sw.addEventListener("click", () => setAmmo(sw.dataset.color));
		});

		rangeBtns.forEach(btn => {
			btn.addEventListener("click", () => fireAt(Number(btn.dataset.ring)));
		});
		if (gluttonyButton) gluttonyButton.addEventListener("click", activateGluttony);

		const rotLeft = document.getElementById("rotLeft");
		const rotRight = document.getElementById("rotRight");
		if (rotLeft) rotLeft.addEventListener("click", () => setSector(state.sector - 1));
		if (rotRight) rotRight.addEventListener("click", () => setSector(state.sector + 1));

		if (joystickZone && joystickBase && joystickKnob) {
			let dragging = false;

			const handlePointer = (e) => {
				const rect = joystickBase.getBoundingClientRect();
				const cx = rect.left + rect.width / 2;
				const cy = rect.top + rect.height / 2;
				const dx = e.clientX - cx;
				const dy = e.clientY - cy;
				const maxDist = rect.width * 0.36;
				const dist = Math.hypot(dx, dy);
				const clamped = Math.min(dist, maxDist);
				const angleRad = Math.atan2(dy, dx);

				const kx = Math.cos(angleRad) * clamped;
				const ky = Math.sin(angleRad) * clamped;
				joystickKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;

				if (dist > 10) {
					let deg = (angleRad * 180 / Math.PI) + 90;
					if (deg < 0) deg += 360;
					const sector = Math.floor(deg / 45) + 1;
					setSector(sector);
				}
			};

			joystickZone.addEventListener("pointerdown", (e) => {
				dragging = true;
				joystickBase.classList.add("active");
				joystickZone.setPointerCapture(e.pointerId);
				handlePointer(e);
			});

			joystickZone.addEventListener("pointermove", (e) => {
				if (dragging) handlePointer(e);
			});

			const endDrag = () => {
				dragging = false;
				joystickBase.classList.remove("active");
				joystickKnob.style.transform = "translate(-50%, -50%)";
			};
			joystickZone.addEventListener("pointerup", endDrag);
			joystickZone.addEventListener("pointercancel", endDrag);
		}

		const keysDown = new Set();

		function aimFromKeys() {
			const up = keysDown.has("ArrowUp") || keysDown.has("KeyW");
			const down = keysDown.has("ArrowDown") || keysDown.has("KeyS");
			const left = keysDown.has("ArrowLeft") || keysDown.has("KeyA");
			const right = keysDown.has("ArrowRight") || keysDown.has("KeyD");

			if (up && right) return setSector(1);
			if (down && right) return setSector(3);
			if (down && left) return setSector(5);
			if (up && left) return setSector(7);
			if (right) return setSector(2);
			if (down) return setSector(4);
			if (left) return setSector(6);
			if (up) return setSector(8);
		}

		window.addEventListener("keydown", (e) => {
			if (document.activeElement && document.activeElement.tagName === "INPUT") return;

			if (e.code === "KeyP" || e.code === "Escape") {
				if (state.running && !state.paused) {
					pauseMatch();
					location.hash = "#pause";
				} else if (state.running && state.paused && location.hash === "#pause") {
					resumeMatch();
					location.hash = "#game";
				}
				return;
			}

			if (!state.running || state.paused) return;

			if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
				e.preventDefault();
				keysDown.add(e.code);
				aimFromKeys();
			} else if (e.code === "Digit1") {
				setAmmo("red");
			} else if (e.code === "Digit2") {
				setAmmo("blue");
			} else if (e.code === "Digit3") {
				setAmmo("yellow");
			} else if (e.code === "Digit4") {
				setAmmo("green");
			} else if (e.code === "KeyF") {
				e.preventDefault();
				activateGluttony();
			} else if (e.code === "KeyZ") {
				fireAt(0);
			} else if (e.code === "KeyX") {
				fireAt(1);
			} else if (e.code === "KeyC") {
				fireAt(2);
			}
		});

		window.addEventListener("keyup", (e) => {
			keysDown.delete(e.code);
		});

		window.addEventListener("resize", () => {
			if (state.running) {
				positionAllEnemies();
				positionAllPowerups();
			}
		});

		updateHUD("STANDBY");
		renderAll();
	});
})();
