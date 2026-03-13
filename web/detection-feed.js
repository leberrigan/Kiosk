/**
 * DetectionFeed.js
 *
 * A self-contained detection feed widget.
 * Injects its own styles and renders into a container element you provide.
 *
 * Usage:
 *   const feed = new DetectionFeed("feed-container");
 *   feed.addHit(hit);
 *
 * Cards are keyed by mfgID (transmitter ID) so that an unmatched first hit
 * and its subsequent matched update both resolve to the same card.
 *
 * Expected hit shape (output of matchHitsToDeployments):
 *   {
 *     id:               string,   // transmitter mfgID — used as card key
 *     deploymentID:     string | number,
 *     ts:               number,   // unix timestamp (seconds)
 *     port:             number,   // antenna port
 *     sig:              number,   // signal strength dBm
 *     snr:              number,
 *     noise:            number,
 *     species:          string | null,
 *     scientific:       string | null,
 *     mfgID:            string | null,
 *     tagBI:            number | null,
 *     projectID:        string | null,
 *     frequency:        number | null,
 *     model:            string | null,
 *     estimatedInterval: number | null,
 *   }
 */

class DetectionFeed {

  constructor(containerId, options = {}) {
    this.container = document.getElementById(containerId);
    if (!this.container) throw new Error(`DetectionFeed: no element found with id "${containerId}"`);

    this.options = {
      speciesImages: {},
      darkMode: true,
      ...options,
    };

    this.entries   = new Map(); // keyed by mfgID (transmitter ID)
    this.totalHits = 0;

    this._injectStyles();
    this._buildChrome();

    setInterval(() => this._refreshElapsed(), 10000);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  addHit(hit) {
    // Key by transmitter ID so unmatched + matched hits share the same card
    const key      = hit.id ?? hit.mfgID ?? hit.deploymentID;
    const existing = this.entries.get(key);

    // Only upgrade deployment info — never overwrite a matched entry with an unmatched one
    const isMatched    = hit.deploymentID && hit.deploymentID !== 'UNMATCHED';
    const wasMatched   = existing?.matched ?? false;
    const useNewMatch  = isMatched || !wasMatched;

    this.entries.set(key, {
      matched: wasMatched || isMatched,
      deployment: useNewMatch ? {
        species:    hit.species ? (hit.mfgID == "732" ? "Beacon tag" : hit.species) : null,
        scientific: hit.scientific  ?? null,
        tagBI:      hit.tagBI       ?? hit.estimatedInterval ?? null,
        projectID:  hit.projectID   ?? null,
        mfgID:      hit.mfgID       ?? hit.id ?? null,
        model:      hit.model       ?? null,
        frequency:  hit.frequency   ?? null,
        startDate:  hit.tsStart     ?? null,
      } : existing.deployment,
      lastSeen:       new Date(hit.ts * 1e3),
      count:          (existing?.count ?? 0) + 1,
      antennaID:      hit.port,
      signalStrength: hit.sig   ?? -80,
      snr:            hit.snr   ?? null,
      noise:          hit.noise ?? null,
      dfreq:          hit.dfreq ?? null,
    });

    if (!isMatched || wasMatched) this.totalHits++;
    this._render(key, isMatched && !wasMatched); // flag if this hit resolved the deployment
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  _buildChrome() {
    this.container.classList.add("df-root");
    this.container.innerHTML = `
      <div class="df-header">
        <div>
          <h1 class="df-title">Detection Feed</h1>
          <p class="df-subtitle">LIVE · MOTUS WILDLIFE TRACKING</p>
        </div>
        <div class="df-stats">
          <div class="df-stat">
            <div class="df-stat-value" id="df-stat-tags">0</div>
            <div class="df-stat-label">TAGS ACTIVE</div>
          </div>
          <div class="df-stat">
            <div class="df-stat-value" id="df-stat-hits">0</div>
            <div class="df-stat-label">TOTAL HITS</div>
          </div>
        </div>
      </div>
      <div class="df-list" id="df-list">
        <div class="df-empty" id="df-empty">AWAITING DETECTIONS...</div>
      </div>
    `;

    this._list     = this.container.querySelector("#df-list");
    this._statTags = this.container.querySelector("#df-stat-tags");
    this._statHits = this.container.querySelector("#df-stat-hits");
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  _render(updatedKey, wasResolved = false) {
    this._statTags.textContent = this.entries.size;
    this._statHits.textContent = this.totalHits;

    const empty = this.container.querySelector("#df-empty");
    if (empty) empty.remove();

    const sorted = [...this.entries.entries()]
      .sort((a, b) => b[1].lastSeen - a[1].lastSeen);

    sorted.forEach(([key, entry], index) => {
      let card = this._list.querySelector(`[data-key="${key}"]`);

      if (!card) {
        card = this._createCard(key, entry);
        this._list.prepend(card);
      } else if (wasResolved && key === updatedKey) {
        // Full rebuild when a previously unmatched card gets its deployment resolved
        card.innerHTML = this._cardHTML(entry);
      } else {
        this._updateCard(card, entry);
      }

      const current = this._list.children[index];
      if (current !== card) this._list.insertBefore(card, current);

      if (key === updatedKey) {
        card.classList.remove("df-is-new");
        void card.offsetWidth;
        card.classList.add("df-is-new");
        setTimeout(() => card.classList.remove("df-is-new"), 1500);
      }
    });
  }

  _createCard(key, entry) {
    const card = document.createElement("div");
    card.className = "df-card";
    card.dataset.key = key;
    card.innerHTML = this._cardHTML(entry);
    return card;
  }

  // Lightweight update — only touches fields that change per-hit
  _updateCard(card, entry) {
    const count = card.querySelector(".df-tally-count");
    if (count) {
      count.textContent = entry.count;
      count.classList.toggle("df-high", entry.count > 10);
    }
    const clock = card.querySelector(".df-tally-clock");
    if (clock) clock.textContent = this._formatTime(entry.lastSeen);
    const elapsed = card.querySelector(".df-tally-elapsed");
    if (elapsed) elapsed.textContent = this._formatElapsed(entry.lastSeen);
    const bars = card.querySelector(".df-signal-bars");
    if (bars) bars.innerHTML = this._signalBarsHTML(entry.signalStrength);
    const antEl = card.querySelector("[data-field='antennaID']");
    if (antEl) antEl.textContent = entry.antennaID;
  }

  _cardHTML(entry) {
    const { deployment, lastSeen, count, antennaID, signalStrength, snr, noise, dfreq, matched } = entry;
    const isTest = !deployment?.species && typeof deployment?.startDate == "number";
    const isUnknown = !isTest && !deployment?.species;
    const imgSrc = deployment?.species
      ? (this.options.speciesImages[deployment.species] ?? null)
      : null;

    const speciesLabel = isTest ? "Test tag" : isUnknown ? "Unidentified tag" : deployment.species;

    const iconClasses = isTest ? "df-test" : isUnknown ? "df-unknown" : !imgSrc ? "mdi mdi-bird mdi-36px" : ""
    //const iconClasses = isTest ? "df-test mdi mdi-antenna mdi-36px" : isUnknown ? "df-unknown mdi mdi-help mdi-36px" : !imgSrc ? "mdi mdi-bird mdi-36px" : ""

    const deploymentDate = deployment?.startDate ? new Date(deployment.startDate*1e3).toISOString().replace("T"," ").replace("Z","") : "Unknown"

    const mfgID = deployment?.mfgID ? `
    <div>${deployment?.mfgID}</div>
    ${deployment?.tagBI ? "<div style='font-size:14pt;'>"+deployment?.tagBI.toFixed(1)+"s</div>":""}
    ` : false

    return `
      <div class="df-card-image ${iconClasses}">
        ${imgSrc
          ? `<img src="${imgSrc}" alt="${deployment.species}">` : ""}
        ${mfgID
            ? mfgID : ""}
      </div>
      <div class="df-card-body">
        <div class="df-card-title">
          <span class="df-species ${isTest ? "df-unidentified" : ""}">
            ${speciesLabel}
          </span>
          ${!isTest && deployment.scientific
            ? `<span class="df-scientific">${deployment.scientific}</span>`
            : ""}
        </div>
        <div class="df-meta">
          ${this._metaItems([
            ["Deployment date", deploymentDate]
          ])}
        </div>
        <div class="df-meta">
          ${this._metaItems([
            ["ID",       deployment?.mfgID],
            ["Interval", deployment?.tagBI != null ? `${Math.round(deployment.tagBI * 10)/10}s` : null],
            ["Nom. freq.",     deployment?.frequency != null ? `${deployment.frequency} MHz` : null],
            ["Project",  deployment?.projectID],
            ["Model",    deployment?.model],
          ])}
        </div>
        <div class="df-meta">
          ${this._metaItems([
            ["Antenna",  `<span data-field="antennaID">${antennaID}</span>`],
            ["SNR",      snr != null ? `${snr.toFixed(1)} dB` : null],
            ["Signal",      signalStrength != null ? `${signalStrength.toFixed(1)} dB` : null],
            ["Noise floor",      noise != null ? `${noise.toFixed(1)} dB` : null],
            ["Offset freq.",      dfreq != null ? `${dfreq} KHz` : null],
          ])}
        </div>
      </div>
      <div class="df-tally">
        <div>
          <div class="df-tally-count ${count > 10 ? "df-high" : ""}">${count}</div>
          <div class="df-tally-label">DETECTIONS</div>
        </div>
        <div class="df-tally-time">
          <div class="df-signal-bars">${this._signalBarsHTML(signalStrength)}</div>
          <span class="df-tally-clock">${this._formatTime(lastSeen)}</span>
          <span class="df-tally-elapsed">${this._formatElapsed(lastSeen)}</span>
        </div>
      </div>
    `;
  }

  _metaItems(pairs) {
    return pairs
      .filter(([, val]) => val != null && val !== false)
      .map(([label, val]) =>
        `<span class="df-meta-item"><span class="df-meta-label">${label}</span>${val}</span>`
      ).join("");
  }

  _signalBarsHTML(strength) {
    const level = strength > -70 ? 4 : strength > -80 ? 3 : strength > -90 ? 2 : 1;
    return [1, 2, 3, 4].map(i =>
      `<div class="df-bar ${i <= level ? "df-bar-active" : ""}" style="height:${i * 3 + 2}px"></div>`
    ).join("");
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  _refreshElapsed() {
    for (const [key, entry] of this.entries) {
      const card = this._list.querySelector(`[data-key="${key}"]`);
      if (card) {
        const el = card.querySelector(".df-tally-elapsed");
        if (el) el.textContent = this._formatElapsed(entry.lastSeen);
      }
    }
  }

  _formatTime(date) {
    return date.toLocaleTimeString("en-CA", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  _formatElapsed(date) {
    const s = Math.floor((Date.now() - date.getTime()) / 1000);
    if (s < 60)   return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    return `${Math.floor(s / 3600)}h ago`;
  }

  // ---------------------------------------------------------------------------
  // Styles — matches FlexDash light/dark aesthetic
  // ---------------------------------------------------------------------------

  _injectStyles() {
    if (document.getElementById("df-styles")) return;
    const style = document.createElement("style");
    style.id = "df-styles";
    style.textContent = `
      @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;500&family=Roboto+Mono:wght@400;500&display=swap');

      /* ── Root ── */
      .df-root {
        font-family: 'Roboto', sans-serif;
        font-size: 13px;
        padding: 20px 16px;
        box-sizing: border-box;
        color: var(--df-text, #cdd6e0);
        background: var(--df-bg, transparent);
      }
      .df-root *, .df-root *::before, .df-root *::after { box-sizing: border-box; }

      /* ── Theming via CSS vars — override from outside if needed ── */
      .df-root {
        --df-bg:           transparent;
        --df-text:         #cdd6e0;
        --df-text-dim:     rgba(180,200,220,0.45);
        --df-text-label:   rgba(140,170,200,0.4);
        --df-accent:       #4caf8a;        /* green — active values */
        --df-accent-blue:  #4a9eff;        /* blue — signal bars, borders */
        --df-warn:         #e6a817;        /* amber — unidentified */
        --df-card-bg:      rgba(18,30,52,0.75);
        --df-card-border:  rgba(74,158,255,0.12);
        --df-card-img-bg:  rgba(30,50,90,0.4);
        --df-separator:    rgba(74,158,255,0.1);
      }

      /* Light mode override — add class="df-root df-light" or set on a parent */
      .df-light .df-root, .df-root.df-light {
        --df-text:         #1a2638;
        --df-text-dim:     rgba(40,70,110,0.5);
        --df-text-label:   rgba(60,90,130,0.45);
        --df-accent:       #1f7a56;
        --df-accent-blue:  #2268c4;
        --df-warn:         #b07300;
        --df-card-bg:      rgba(240,245,255,0.85);
        --df-card-border:  rgba(60,110,200,0.15);
        --df-card-img-bg:  rgba(210,225,250,0.6);
        --df-separator:    rgba(60,110,200,0.1);
      }

      /* ── Header ── */
      .df-header {
        display: flex; justify-content: space-between; align-items: flex-start;
        margin-bottom: 16px; padding-bottom: 12px;
        border-bottom: 1px solid var(--df-separator);
      }
      .df-title {
        font-family: 'Roboto Mono', monospace;
        font-size: 13px; font-weight: 500; letter-spacing: 0.12em;
        text-transform: uppercase; margin: 0;
        color: var(--df-text);
      }
      .df-subtitle {
        margin-top: 4px; font-size: 9px;
        color: var(--df-text-label); letter-spacing: 0.16em;
      }

      /* ── Stats ── */
      .df-stats { display: flex; gap: 20px; }
      .df-stat  { text-align: right; }
      .df-stat-value {
        font-family: 'Roboto Mono', monospace;
        font-size: 20px; font-weight: 500;
        color: var(--df-accent); line-height: 1;
      }
      .df-stat-label {
        font-size: 8px; color: var(--df-text-label);
        margin-top: 2px; letter-spacing: 0.12em;
      }

      /* ── Feed list ── */
      .df-list  { display: flex; flex-direction: column; gap: 4px; }
      .df-empty {
        text-align: center; padding: 48px 20px;
        color: var(--df-text-dim); font-size: 10px;
        font-family: 'Roboto Mono', monospace; letter-spacing: 0.16em;
      }

      /* ── Cards ── */
      .df-card {
        display: flex; align-items: stretch;
        border-radius: 3px; overflow: hidden;
        border: 1px solid var(--df-card-border);
        background: var(--df-card-bg);
        transition: border-color 0.4s ease, background 0.4s ease;
      }
      .df-card.df-is-new {
        border-color: rgba(76,175,138,0.4);
        animation: df-slide-in 0.35s cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes df-slide-in {
        from { opacity: 0; transform: translateY(-8px); }
        to   { opacity: 1; transform: translateY(0); }
      }

      /* ── Card image ── */
      .df-card-image {
        width: 72px; min-width: 72px; position: relative; overflow: hidden;
        display: flex; align-items: center; justify-content: center;
        background: var(--df-card-img-bg);
        border-right: 1px solid var(--df-separator);
        font-size: 36px;
        flex-wrap:wrap;
      }
      .df-card-image.df-test { background: rgba(100,75,20,0.25); }
      .df-card-image.df-unknown { background: rgba(100, 20, 20, 0.25); }
      .df-card-image img {
        width: 100%; height: 100%; object-fit: cover;
        opacity: 0.8; filter: saturate(0.75);
      }
      .df-card-image::after {
        content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 28px;
        background: linear-gradient(transparent, rgba(10,18,38,0.7));
      }
      .df-placeholder { font-size: 24px; opacity: 0.5; }

      /* ── Card body ── */
      .df-card-body { flex: 1; padding: 8px 12px; min-width: 0; }
      .df-card-title { display: flex; align-items: baseline; gap: 8px; margin-bottom: 5px; }
      .df-species {
        font-size: 13px; font-weight: 500;
        color: var(--df-text);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .df-species.df-unidentified { color: var(--df-warn); }
      .df-scientific {
        font-size: 9px; color: var(--df-text-dim); font-style: italic;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }

      .df-meta { display: flex; flex-wrap: wrap; gap: 3px 14px; }
      .df-meta-item {
        font-family: 'Roboto Mono', monospace;
        font-size: 9px; color: var(--df-text-dim); letter-spacing: 0.03em;
      }
      .df-meta-label {
        color: var(--df-text-label);
        margin-right: 3px; text-transform: uppercase; font-size: 8px;
      }

      /* ── Tally ── */
      .df-tally {
        min-width: 80px; padding: 8px 12px;
        display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between;
        border-left: 1px solid var(--df-separator);
      }
      .df-tally-count {
        font-family: 'Roboto Mono', monospace;
        font-size: 22px; font-weight: 500; line-height: 1;
        color: var(--df-text-dim); transition: color 0.3s;
      }
      .df-tally-count.df-high { color: var(--df-accent); }
      .df-tally-label {
        font-size: 8px; color: var(--df-text-label);
        margin-top: 1px; letter-spacing: 0.1em;
        font-family: 'Roboto Mono', monospace;
      }
      .df-tally-time { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
      .df-tally-clock {
        font-family: 'Roboto Mono', monospace;
        font-size: 8px; color: var(--df-text-dim); letter-spacing: 0.04em;
      }
      .df-tally-elapsed {
        font-family: 'Roboto Mono', monospace;
        font-size: 8px; color: var(--df-accent); letter-spacing: 0.04em; opacity: 0.7;
      }

      /* ── Signal bars ── */
      .df-signal-bars { display: flex; align-items: flex-end; gap: 2px; height: 12px; margin-bottom: 2px; }
      .df-bar { width: 3px; border-radius: 1px; background: var(--df-separator); transition: background 0.3s; }
      .df-bar.df-bar-active { background: var(--df-accent-blue); }
    `;
    document.head.appendChild(style);
  }
}